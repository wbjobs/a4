import { GPU } from 'gpu.js';
import type { SimulationConfig } from '../../shared/types';

export interface SolverResult {
  temperature: Float32Array;
  minTemp: number;
  maxTemp: number;
  avgTemp: number;
}

export interface SourceFunction {
  evaluate: (x: number, y: number, z: number, t: number) => number;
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

  private temperatureCurrent: Float32Array;
  private temperatureNext: Float32Array;

  private stepKernel: any;
  private isGPUMode: boolean = true;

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

    const size = this.nx * this.ny * this.nz;
    this.temperatureCurrent = new Float32Array(size);
    this.temperatureNext = new Float32Array(size);

    this.initializeTemperature();
    this.createKernels();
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
      const { nx, ny, nz, dx, dy, dz, alpha, dt } = this;

      this.gpu.addFunction(function idx(i: number, j: number, k: number, ny: number, nz: number): number {
        return i * ny * nz + j * nz + k;
      });

      const kernel = this.gpu.createKernel(function(
        T: Float32Array,
        nx: number,
        ny: number,
        nz: number,
        dx: number,
        dy: number,
        dz: number,
        alpha: number,
        dt: number,
        sourceAmplitude: number,
        currentTime: number
      ): number {
        const i = Math.floor(this.thread.x / (ny * nz));
        const j = Math.floor((this.thread.x % (ny * nz)) / nz);
        const k = this.thread.x % nz;

        if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1 || k === 0 || k === nz - 1) {
          return 25.0;
        }

        const x = i / (nx - 1);
        const y = j / (ny - 1);
        const z = k / (nz - 1);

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

        const r2 = (x - 0.5) * (x - 0.5) + (y - 0.5) * (y - 0.5) + (z - 0.5) * (z - 0.5);
        const source = sourceAmplitude * Math.exp(-r2 / 0.05) * Math.exp(-currentTime);

        return T_ijk + dt * (alpha * (d2Tdx2 + d2Tdy2 + d2Tdz2) + source);
      }, {
        output: [this.nx * this.ny * this.nz],
        pipeline: true,
        precision: 'single',
      });

      this.stepKernel = kernel;
      this.isGPUMode = true;
    } catch (error) {
      console.warn('GPU kernel creation failed, falling back to CPU mode:', error);
      this.isGPUMode = false;
    }
  }

  private stepCPU(currentTime: number): void {
    const { nx, ny, nz, dx, dy, dz, alpha, dt } = this;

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

          const x = i / (nx - 1);
          const y = j / (ny - 1);
          const z = k / (nz - 1);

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

          const source = this.sourceFn.evaluate(x, y, z, currentTime);

          this.temperatureNext[idx] = T_ijk + dt * (alpha * (d2Tdx2 + d2Tdy2 + d2Tdz2) + source);
        }
      }
    }

    const temp = this.temperatureCurrent;
    this.temperatureCurrent = this.temperatureNext;
    this.temperatureNext = temp;
  }

  public step(currentTime: number): SolverResult {
    if (this.isGPUMode && this.stepKernel) {
      try {
        const resultTex = this.stepKernel(
          this.temperatureCurrent,
          this.nx,
          this.ny,
          this.nz,
          this.dx,
          this.dy,
          this.dz,
          this.alpha,
          this.dt,
          this.config.sourceAmplitude,
          currentTime
        );

        const resultArr = new Float32Array(resultTex.toArray());

        const temp = this.temperatureCurrent;
        this.temperatureCurrent = resultArr;
        this.temperatureNext = temp;
      } catch (error) {
        console.warn('GPU step failed, falling back to CPU:', error);
        this.isGPUMode = false;
        this.stepCPU(currentTime);
      }
    } else {
      this.stepCPU(currentTime);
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
    }
  }

  public reset(): void {
    this.initializeTemperature();
  }

  public destroy(): void {
    if (this.stepKernel) {
      try {
        this.stepKernel.destroy();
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
    return colormap[0];
  }

  const normalized = Math.max(0, Math.min(1, (temp - minTemp) / (maxTemp - minTemp)));
  const idx = normalized * (colormap.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.min(lower + 1, colormap.length - 1);
  const t = idx - lower;

  const c1 = colormap[lower];
  const c2 = colormap[upper];

  return [
    c1[0] + (c2[0] - c1[0]) * t,
    c1[1] + (c2[1] - c1[1]) * t,
    c1[2] + (c2[2] - c1[2]) * t,
  ];
}
