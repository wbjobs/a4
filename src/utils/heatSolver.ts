import { GPU } from 'gpu.js';
import type { SimulationConfig } from '../../shared/types';

interface StepKernel {
  (
    temperature: Float32Array,
    Q: Float32Array,
    nx: number, ny: number, nz: number,
    dx: number, dy: number, dz: number,
    alpha: number, dt: number
  ): { toArray(): number[] };
  destroy(): void;
}

export interface SolverResult {
  temperature: Float32Array;
  minTemp: number;
  maxTemp: number;
  avgTemp: number;
}

export interface SourceFunction {
  evaluate: (x: number, y: number, z: number, t: number) => number;
  expression: string;
  amplitude: number;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;

  if (d !== 0) {
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }

  return [h, s, v];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);

  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    case 5: return [v, p, q];
    default: return [v, t, p];
  }
}

export function createSourceFunction(expression: string, amplitude: number): SourceFunction {
  const safeExpression = expression
    .replace(/\^/g, '**')
    .replace(/pi/g, 'Math.PI')
    .replace(/\bE\b/g, 'Math.E')
    .replace(/\be\b/g, 'Math.E')
    .replace(/\bsin\b/g, 'Math.sin')
    .replace(/\bcos\b/g, 'Math.cos')
    .replace(/\btan\b/g, 'Math.tan')
    .replace(/\bexp\b/g, 'Math.exp')
    .replace(/\blog\b/g, 'Math.log')
    .replace(/\bsqrt\b/g, 'Math.sqrt')
    .replace(/\babs\b/g, 'Math.abs')
    .replace(/\bsinh\b/g, 'Math.sinh')
    .replace(/\bcosh\b/g, 'Math.cosh')
    .replace(/\btanh\b/g, 'Math.tanh')
    .replace(/\basin\b/g, 'Math.asin')
    .replace(/\bacos\b/g, 'Math.acos')
    .replace(/\batan\b/g, 'Math.atan')
    .replace(/\bfloor\b/g, 'Math.floor')
    .replace(/\bceil\b/g, 'Math.ceil')
    .replace(/\bsign\b/g, 'Math.sign')
    .replace(/\bmax\b/g, 'Math.max')
    .replace(/\bmin\b/g, 'Math.min');

  try {
    const fn = new Function('x', 'y', 'z', 't', `return ${amplitude} * (${safeExpression});`);
    return {
      expression,
      amplitude,
      evaluate: (x: number, y: number, z: number, t: number) => {
        try {
          return Number(fn(x, y, z, t)) || 0;
        } catch {
          return 0;
        }
      },
    };
  } catch {
    return {
      expression,
      amplitude,
      evaluate: () => 0,
    };
  }
}

export class HeatConductionSolver {
  private gpu: GPU;
  private config: SimulationConfig;
  private sourceFn: SourceFunction;

  private nx: number;
  private ny: number;
  private nz: number;
  private dx: number;
  private dy: number;
  private dz: number;

  private alpha: number;
  private dt: number;
  private dtStable: number;

  private temperatureCurrent: Float32Array;
  private temperatureNext: Float32Array;

  private stepKernel: StepKernel | null;
  private isGPUMode: boolean = true;
  private currentSourceExpression: string;
  private currentSourceAmplitude: number;

  public cflNumber: number = 0;
  public actualDt: number = 0;

  constructor(config: SimulationConfig) {
    this.gpu = new GPU();
    this.config = config;
    this.sourceFn = createSourceFunction(config.sourceFunction, config.sourceAmplitude);

    this.nx = config.gridSize.x;
    this.ny = config.gridSize.y;
    this.nz = config.gridSize.z;

    this.dx = 1.0 / (this.nx - 1);
    this.dy = 1.0 / (this.ny - 1);
    this.dz = 1.0 / (this.nz - 1);

    this.alpha = config.thermalConductivity / (config.density * config.specificHeat);
    this.dt = config.timeStep;
    this.dtStable = this.computeStableDt();

    const size = this.nx * this.ny * this.nz;
    this.temperatureCurrent = new Float32Array(size);
    this.temperatureNext = new Float32Array(size);

    this.currentSourceExpression = config.sourceFunction;
    this.currentSourceAmplitude = config.sourceAmplitude;

    this.initializeTemperature();
    this.createKernels();
  }

  public computeStableDt(): number {
    const { alpha, dx, dy, dz } = this;
    const stabilityLimit = 0.5;
    const denominator = alpha * (1 / (dx * dx) + 1 / (dy * dy) + 1 / (dz * dz));
    return denominator > 0 ? stabilityLimit / denominator : 1e-6;
  }

  public getCFLNumber(dt?: number): number {
    const { alpha, dx, dy, dz } = this;
    const currentDt = dt ?? this.dt;
    return alpha * currentDt * (1 / (dx * dx) + 1 / (dy * dy) + 1 / (dz * dz));
  }

  public getAdjustedDt(): number {
    this.dtStable = this.computeStableDt();
    const cfl = this.getCFLNumber(this.dt);
    
    if (cfl > 0.5) {
      const adjustedDt = Math.min(this.dt, this.dtStable * 0.8);
      this.cflNumber = this.getCFLNumber(adjustedDt);
      this.actualDt = adjustedDt;
      return adjustedDt;
    }
    
    this.cflNumber = cfl;
    this.actualDt = this.dt;
    return this.dt;
  }

  private initializeTemperature(): void {
    const T0 = this.config.initialTemperature;
    for (let i = 0; i < this.temperatureCurrent.length; i++) {
      this.temperatureCurrent[i] = T0;
      this.temperatureNext[i] = T0;
    }
  }

  private createKernels(): void {
    try {
      const { nx, ny, nz } = this;

      this.gpu.addFunction(function idx(i: number, j: number, k: number, ny: number, nz: number): number {
        return i * ny * nz + j * nz + k;
      });

      this.stepKernel = this.gpu.createKernel(function(
        T: Float32Array,
        Q: Float32Array,
        nx: number,
        ny: number,
        nz: number,
        dx: number,
        dy: number,
        dz: number,
        alpha: number,
        dt: number
      ): number {
        const i = Math.floor(this.thread.x / (ny * nz));
        const j = Math.floor((this.thread.x % (ny * nz)) / nz);
        const k = this.thread.x % nz;

        if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1 || k === 0 || k === nz - 1) {
          return 25.0;
        }

        const T_ijk = T[this.thread.x];
        const T_ip1 = T[this.thread.x + ny * nz];
        const T_im1 = T[this.thread.x - ny * nz];
        const T_jp1 = T[this.thread.x + nz];
        const T_jm1 = T[this.thread.x - nz];
        const T_kp1 = T[this.thread.x + 1];
        const T_km1 = T[this.thread.x - 1];

        const d2Tdx2 = (T_ip1 - 2 * T_ijk + T_im1) / (dx * dx);
        const d2Tdy2 = (T_jp1 - 2 * T_ijk + T_jm1) / (dy * dy);
        const d2Tdz2 = (T_kp1 - 2 * T_ijk + T_km1) / (dz * dz);

        const Q_ijk = Q[this.thread.x];
        const laplacian = d2Tdx2 + d2Tdy2 + d2Tdz2;
        const result = T_ijk + dt * (alpha * laplacian + Q_ijk);
        
        return Math.max(-1000, Math.min(10000, result));
      }, {
        output: [nx * ny * nz],
        pipeline: true,
        precision: 'single',
      }) as unknown as StepKernel;

      this.isGPUMode = true;
    } catch (error) {
      console.warn('GPU kernel creation failed, falling back to CPU mode:', error);
      this.isGPUMode = false;
    }
  }

  private computeSourceField(currentTime: number): Float32Array {
    const { nx, ny, nz } = this;
    const Q = new Float32Array(nx * ny * nz);
    
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          const idx = i * ny * nz + j * nz + k;
          const x = i / (nx - 1);
          const y = j / (ny - 1);
          const z = k / (nz - 1);
          Q[idx] = this.sourceFn.evaluate(x, y, z, currentTime);
        }
      }
    }
    
    return Q;
  }

  private stepCPU(currentTime: number, useDt?: number): void {
    const { nx, ny, nz, dx, dy, dz, alpha } = this;
    const dt = useDt ?? this.dt;

    const Q = this.computeSourceField(currentTime);

    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          const idx = i * ny * nz + j * nz + k;

          if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1 || k === 0 || k === nz - 1) {
            if (this.config.boundaryCondition === 'dirichlet') {
              this.temperatureNext[idx] = 25.0;
            } else {
              this.temperatureNext[idx] = this.temperatureCurrent[idx];
            }
            continue;
          }

          const T_ijk = this.temperatureCurrent[idx];
          const T_ip1 = this.temperatureCurrent[idx + ny * nz];
          const T_im1 = this.temperatureCurrent[idx - ny * nz];
          const T_jp1 = this.temperatureCurrent[idx + nz];
          const T_jm1 = this.temperatureCurrent[idx - nz];
          const T_kp1 = this.temperatureCurrent[idx + 1];
          const T_km1 = this.temperatureCurrent[idx - 1];

          const d2Tdx2 = (T_ip1 - 2 * T_ijk + T_im1) / (dx * dx);
          const d2Tdy2 = (T_jp1 - 2 * T_ijk + T_jm1) / (dy * dy);
          const d2Tdz2 = (T_kp1 - 2 * T_ijk + T_km1) / (dz * dz);

          const Q_ijk = Q[idx];
          const result = T_ijk + dt * (alpha * (d2Tdx2 + d2Tdy2 + d2Tdz2) + Q_ijk);
          
          this.temperatureNext[idx] = Math.max(-1000, Math.min(10000, result));
        }
      }
    }

    const temp = this.temperatureCurrent;
    this.temperatureCurrent = this.temperatureNext;
    this.temperatureNext = temp;
  }

  public step(currentTime: number): SolverResult {
    const adjustedDt = this.getAdjustedDt();

    if (this.isGPUMode && this.stepKernel) {
      try {
        const Q = this.computeSourceField(currentTime);

        const resultTex = (this.stepKernel as unknown as (...args: unknown[]) => { toArray(): number[] })(
          this.temperatureCurrent,
          Q,
          this.nx,
          this.ny,
          this.nz,
          this.dx,
          this.dy,
          this.dz,
          this.alpha,
          adjustedDt
        );

        const resultArr = new Float32Array(resultTex.toArray());

        const temp = this.temperatureCurrent;
        this.temperatureCurrent = resultArr;
        this.temperatureNext = temp;
      } catch (error) {
        console.warn('GPU step failed, falling back to CPU:', error);
        this.isGPUMode = false;
        this.stepCPU(currentTime, adjustedDt);
      }
    } else {
      this.stepCPU(currentTime, adjustedDt);
    }

    return this.getStatistics();
  }

  public getStatistics(): SolverResult {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let validCount = 0;
    const n = this.temperatureCurrent.length;

    for (let i = 0; i < n; i++) {
      const v = this.temperatureCurrent[i];
      if (!isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      validCount++;
    }

    if (validCount === 0) {
      min = this.config.initialTemperature;
      max = this.config.initialTemperature;
      sum = this.config.initialTemperature * n;
      validCount = n;
    }

    if (!isFinite(min)) min = this.config.initialTemperature;
    if (!isFinite(max)) max = this.config.initialTemperature;

    return {
      temperature: this.temperatureCurrent,
      minTemp: min,
      maxTemp: max,
      avgTemp: sum / validCount,
    };
  }

  public getTemperature(): Float32Array {
    return this.temperatureCurrent;
  }

  public getConfig(): SimulationConfig {
    return this.config;
  }

  public updateSourceFunction(expression: string, amplitude: number): void {
    this.config.sourceFunction = expression;
    this.config.sourceAmplitude = amplitude;
    this.sourceFn = createSourceFunction(expression, amplitude);
    this.currentSourceExpression = expression;
    this.currentSourceAmplitude = amplitude;
  }

  public getSourceFunction(): SourceFunction {
    return this.sourceFn;
  }

  public updateConfig(config: Partial<SimulationConfig>): void {
    const needsReinit = config.gridSize &&
      (config.gridSize.x !== this.nx || config.gridSize.y !== this.ny || config.gridSize.z !== this.nz);

    Object.assign(this.config, config);

    if (needsReinit) {
      this.nx = this.config.gridSize.x;
      this.ny = this.config.gridSize.y;
      this.nz = this.config.gridSize.z;
      this.dx = 1.0 / (this.nx - 1);
      this.dy = 1.0 / (this.ny - 1);
      this.dz = 1.0 / (this.nz - 1);

      const size = this.nx * this.ny * this.nz;
      this.temperatureCurrent = new Float32Array(size);
      this.temperatureNext = new Float32Array(size);
      this.initializeTemperature();
      this.createKernels();
    }

    if (config.thermalConductivity !== undefined || config.density !== undefined || config.specificHeat !== undefined) {
      this.alpha = this.config.thermalConductivity / (this.config.density * this.config.specificHeat);
    }

    if (config.timeStep !== undefined) {
      this.dt = config.timeStep;
    }

    if (config.sourceFunction !== undefined || config.sourceAmplitude !== undefined) {
      this.sourceFn = createSourceFunction(this.config.sourceFunction, this.config.sourceAmplitude);
      this.currentSourceExpression = this.config.sourceFunction;
      this.currentSourceAmplitude = this.config.sourceAmplitude;
    }
  }

  public reset(): void {
    this.initializeTemperature();
  }

  public destroy(): void {
    if (this.stepKernel) {
      try {
        (this.stepKernel as unknown as { destroy: () => void }).destroy();
      } catch {
        // ignore
      }
    }
    try {
      this.gpu.destroy();
    } catch {
      // ignore
    }
  }
}

export function temperatureToColor(
  temp: number,
  minTemp: number,
  maxTemp: number,
  colormap: [number, number, number][]
): [number, number, number] {
  if (maxTemp <= minTemp) {
    return colormap[colormap.length - 1];
  }

  const normalized = Math.max(0, Math.min(1, (temp - minTemp) / (maxTemp - minTemp)));
  const idx = normalized * (colormap.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.min(lower + 1, colormap.length - 1);
  const t = idx - lower;

  const c1 = colormap[lower];
  const c2 = colormap[upper];

  const [h1, s1, v1] = rgbToHsv(c1[0], c1[1], c1[2]);
  const [h2, s2, v2] = rgbToHsv(c2[0], c2[1], c2[2]);

  let h: number;
  if (Math.abs(h2 - h1) > 0.5) {
    if (h1 > h2) {
      h = (h1 + (h2 + 1 - h1) * t) % 1;
    } else {
      h = (h1 + 1 + (h2 - (h1 + 1)) * t) % 1;
    }
  } else {
    h = h1 + (h2 - h1) * t;
  }

  const s = s1 + (s2 - s1) * t;
  const v = v1 + (v2 - v1) * t;

  return hsvToRgb(h, s, v);
}
