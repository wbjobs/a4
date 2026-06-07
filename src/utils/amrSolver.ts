import type { SimulationConfig } from '../../shared/types';

export interface Block {
  i: number;
  j: number;
  k: number;
  level: number;
  refined: boolean;
  needsRefinement: boolean;
  needsCoarsening: boolean;
}

export interface AMRGrid {
  blocks: Block[];
  blockSize: number;
  numBlocksX: number;
  numBlocksY: number;
  numBlocksZ: number;
  levels: number;
}

export interface AMRData {
  temperature: Float32Array;
  blockOffsets: Map<string, number>;
  totalSize: number;
  grid: AMRGrid;
}

const BLOCK_SIZE = 8;
const REFINE_THRESHOLD = 5.0;
const COARSEN_THRESHOLD = 1.0;
const REFINE_INTERVAL = 50;

export class AMRSolver {
  private config: SimulationConfig;
  private grid: AMRGrid;
  private temperature: Float32Array;
  private blockOffsets: Map<string, number>;
  private totalSize: number;
  private stepCount: number = 0;

  private nx: number;
  private ny: number;
  private nz: number;
  private dx: number;
  private dy: number;
  private dz: number;
  private alpha: number;

  constructor(config: SimulationConfig) {
    this.config = config;
    this.nx = config.gridSize.x;
    this.ny = config.gridSize.y;
    this.nz = config.gridSize.z;
    this.dx = 1.0 / (this.nx - 1);
    this.dy = 1.0 / (this.ny - 1);
    this.dz = 1.0 / (this.nz - 1);
    this.alpha = config.thermalConductivity / (config.density * config.specificHeat);

    this.grid = this.initializeGrid();
    const data = this.allocateData();
    this.temperature = data.temperature;
    this.blockOffsets = data.blockOffsets;
    this.totalSize = data.totalSize;

    this.initializeTemperature();
  }

  private initializeGrid(): AMRGrid {
    const numBlocksX = Math.ceil(this.nx / BLOCK_SIZE);
    const numBlocksY = Math.ceil(this.ny / BLOCK_SIZE);
    const numBlocksZ = Math.ceil(this.nz / BLOCK_SIZE);

    const blocks: Block[] = [];

    for (let i = 0; i < numBlocksX; i++) {
      for (let j = 0; j < numBlocksY; j++) {
        for (let k = 0; k < numBlocksZ; k++) {
          blocks.push({
            i, j, k,
            level: 0,
            refined: false,
            needsRefinement: false,
            needsCoarsening: false,
          });
        }
      }
    }

    return {
      blocks,
      blockSize: BLOCK_SIZE,
      numBlocksX,
      numBlocksY,
      numBlocksZ,
      levels: 2,
    };
  }

  private allocateData(): AMRData {
    const blockOffsets = new Map<string, number>();
    let offset = 0;

    for (const block of this.grid.blocks) {
      const key = `${block.i},${block.j},${block.k}`;
      const size = block.refined ? (BLOCK_SIZE * 2) ** 3 : BLOCK_SIZE ** 3;
      blockOffsets.set(key, offset);
      offset += size;
    }

    return {
      temperature: new Float32Array(offset),
      blockOffsets,
      totalSize: offset,
      grid: this.grid,
    };
  }

  private initializeTemperature(): void {
    const T0 = this.config.initialTemperature;
    for (let i = 0; i < this.temperature.length; i++) {
      this.temperature[i] = T0;
    }
  }

  public computeGradientMagnitude(): Float32Array {
    const gradient = new Float32Array(this.nx * this.ny * this.nz);

    for (let i = 1; i < this.nx - 1; i++) {
      for (let j = 1; j < this.ny - 1; j++) {
        for (let k = 1; k < this.nz - 1; k++) {
          const idx = i * this.ny * this.nz + j * this.nz + k;
          const uniformTemp = this.getUniformTemperature();

          const dTdx = (uniformTemp[(i + 1) * this.ny * this.nz + j * this.nz + k] -
                        uniformTemp[(i - 1) * this.ny * this.nz + j * this.nz + k]) / (2 * this.dx);
          const dTdy = (uniformTemp[i * this.ny * this.nz + (j + 1) * this.nz + k] -
                        uniformTemp[i * this.ny * this.nz + (j - 1) * this.nz + k]) / (2 * this.dy);
          const dTdz = (uniformTemp[i * this.ny * this.nz + j * this.nz + (k + 1)] -
                        uniformTemp[i * this.ny * this.nz + j * this.nz + (k - 1)]) / (2 * this.dz);

          gradient[idx] = Math.sqrt(dTdx * dTdx + dTdy * dTdy + dTdz * dTdz);
        }
      }
    }

    return gradient;
  }

  private getUniformTemperature(): Float32Array {
    const uniform = new Float32Array(this.nx * this.ny * this.nz);

    for (let i = 0; i < this.nx; i++) {
      for (let j = 0; j < this.ny; j++) {
        for (let k = 0; k < this.nz; k++) {
          uniform[i * this.ny * this.nz + j * this.nz + k] = this.getTemperatureAt(i, j, k);
        }
      }
    }

    return uniform;
  }

  private getTemperatureAt(i: number, j: number, k: number): number {
    const blockI = Math.floor(i / BLOCK_SIZE);
    const blockJ = Math.floor(j / BLOCK_SIZE);
    const blockK = Math.floor(k / BLOCK_SIZE);
    const key = `${blockI},${blockJ},${blockK}`;
    const offset = this.blockOffsets.get(key);

    if (offset === undefined) return this.config.initialTemperature;

    const block = this.grid.blocks.find(b => b.i === blockI && b.j === blockJ && b.k === blockK);
    if (!block) return this.config.initialTemperature;

    const localI = i - blockI * BLOCK_SIZE;
    const localJ = j - blockJ * BLOCK_SIZE;
    const localK = k - blockK * BLOCK_SIZE;

    if (block.refined) {
      const fineSize = BLOCK_SIZE * 2;
      const fineI = localI * 2;
      const fineJ = localJ * 2;
      const fineK = localK * 2;
      return this.temperature[offset + fineI * fineSize * fineSize + fineJ * fineSize + fineK];
    } else {
      return this.temperature[offset + localI * BLOCK_SIZE * BLOCK_SIZE + localJ * BLOCK_SIZE + localK];
    }
  }

  public adaptGrid(): boolean {
    const gradient = this.computeGradientMagnitude();
    let changed = false;

    for (const block of this.grid.blocks) {
      let maxGrad = 0;
      const startI = block.i * BLOCK_SIZE;
      const startJ = block.j * BLOCK_SIZE;
      const startK = block.k * BLOCK_SIZE;
      const endI = Math.min(startI + BLOCK_SIZE, this.nx);
      const endJ = Math.min(startJ + BLOCK_SIZE, this.ny);
      const endK = Math.min(startK + BLOCK_SIZE, this.nz);

      for (let i = startI; i < endI; i++) {
        for (let j = startJ; j < endJ; j++) {
          for (let k = startK; k < endK; k++) {
            const g = gradient[i * this.ny * this.nz + j * this.nz + k];
            if (g > maxGrad) maxGrad = g;
          }
        }
      }

      if (!block.refined && maxGrad > REFINE_THRESHOLD) {
        block.needsRefinement = true;
        changed = true;
      } else if (block.refined && maxGrad < COARSEN_THRESHOLD) {
        block.needsCoarsening = true;
        changed = true;
      }
    }

    if (changed) {
      this.applyAdaptation();
    }

    return changed;
  }

  private applyAdaptation(): void {
    const oldTemp = this.temperature.slice();
    const oldOffsets = new Map(this.blockOffsets);

    for (const block of this.grid.blocks) {
      if (block.needsRefinement && !block.refined) {
        block.refined = true;
        block.level = 1;
        block.needsRefinement = false;
      } else if (block.needsCoarsening && block.refined) {
        block.refined = false;
        block.level = 0;
        block.needsCoarsening = false;
      }
    }

    const data = this.allocateData();
    this.temperature = data.temperature;
    this.blockOffsets = data.blockOffsets;
    this.totalSize = data.totalSize;

    this.interpolateFromOld(oldTemp, oldOffsets);
    this.initializeTemperature();
  }

  private interpolateFromOld(oldTemp: Float32Array, oldOffsets: Map<string, number>): void {
    for (const block of this.grid.blocks) {
      const key = `${block.i},${block.j},${block.k}`;
      const oldOffset = oldOffsets.get(key);
      const newOffset = this.blockOffsets.get(key);

      if (oldOffset === undefined || newOffset === undefined) continue;

      const wasRefined = this.getOldRefinedState(block, oldOffsets);

      if (wasRefined && !block.refined) {
        this.coarsenBlock(oldTemp, oldOffset, newOffset);
      } else if (!wasRefined && block.refined) {
        this.refineBlock(oldTemp, oldOffset, newOffset);
      } else {
        const size = block.refined ? (BLOCK_SIZE * 2) ** 3 : BLOCK_SIZE ** 3;
        this.temperature.set(oldTemp.slice(oldOffset, oldOffset + size), newOffset);
      }
    }
  }

  private getOldRefinedState(block: Block, oldOffsets: Map<string, number>): boolean {
    const key = `${block.i},${block.j},${block.k}`;
    const offset = oldOffsets.get(key);
    if (offset === undefined) return false;

    const nextKey = this.getNextBlockKey(block);
    const nextOffset = oldOffsets.get(nextKey);
    if (nextOffset !== undefined) {
      return (nextOffset - offset) === (BLOCK_SIZE * 2) ** 3;
    }
    return false;
  }

  private getNextBlockKey(block: Block): string {
    let nextI = block.i + 1;
    let nextJ = block.j;
    let nextK = block.k;

    if (nextI >= this.grid.numBlocksX) {
      nextI = 0;
      nextJ++;
      if (nextJ >= this.grid.numBlocksY) {
        nextJ = 0;
        nextK++;
      }
    }

    return `${nextI},${nextJ},${nextK}`;
  }

  private refineBlock(oldTemp: Float32Array, oldOffset: number, newOffset: number): void {
    const fineSize = BLOCK_SIZE * 2;

    for (let i = 0; i < BLOCK_SIZE; i++) {
      for (let j = 0; j < BLOCK_SIZE; j++) {
        for (let k = 0; k < BLOCK_SIZE; k++) {
          const coarseIdx = oldOffset + i * BLOCK_SIZE * BLOCK_SIZE + j * BLOCK_SIZE + k;
          const value = oldTemp[coarseIdx];

          for (let di = 0; di < 2; di++) {
            for (let dj = 0; dj < 2; dj++) {
              for (let dk = 0; dk < 2; dk++) {
                const fineI = i * 2 + di;
                const fineJ = j * 2 + dj;
                const fineK = k * 2 + dk;
                const fineIdx = newOffset + fineI * fineSize * fineSize + fineJ * fineSize + fineK;
                this.temperature[fineIdx] = value;
              }
            }
          }
        }
      }
    }
  }

  private coarsenBlock(oldTemp: Float32Array, oldOffset: number, newOffset: number): void {
    const fineSize = BLOCK_SIZE * 2;

    for (let i = 0; i < BLOCK_SIZE; i++) {
      for (let j = 0; j < BLOCK_SIZE; j++) {
        for (let k = 0; k < BLOCK_SIZE; k++) {
          let sum = 0;
          let count = 0;

          for (let di = 0; di < 2; di++) {
            for (let dj = 0; dj < 2; dj++) {
              for (let dk = 0; dk < 2; dk++) {
                const fineI = i * 2 + di;
                const fineJ = j * 2 + dj;
                const fineK = k * 2 + dk;
                const fineIdx = oldOffset + fineI * fineSize * fineSize + fineJ * fineSize + fineK;
                sum += oldTemp[fineIdx];
                count++;
              }
            }
          }

          const coarseIdx = newOffset + i * BLOCK_SIZE * BLOCK_SIZE + j * BLOCK_SIZE + k;
          this.temperature[coarseIdx] = sum / count;
        }
      }
    }
  }

  public step(sourceFn: (x: number, y: number, z: number, t: number) => number, currentTime: number, dt: number): Float32Array {
    this.stepCount++;

    if (this.stepCount % REFINE_INTERVAL === 0) {
      this.adaptGrid();
    }

    const uniformTemp = this.getUniformTemperature();
    const nextTemp = new Float32Array(uniformTemp.length);
    const { nx, ny, nz, dx, dy, dz, alpha } = this;

    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          const idx = i * ny * nz + j * nz + k;

          if (i === 0 || i === nx - 1 || j === 0 || j === ny - 1 || k === 0 || k === nz - 1) {
            nextTemp[idx] = 25.0;
            continue;
          }

          const T_ijk = uniformTemp[idx];
          const T_ip1 = uniformTemp[idx + ny * nz];
          const T_im1 = uniformTemp[idx - ny * nz];
          const T_jp1 = uniformTemp[idx + nz];
          const T_jm1 = uniformTemp[idx - nz];
          const T_kp1 = uniformTemp[idx + 1];
          const T_km1 = uniformTemp[idx - 1];

          const d2Tdx2 = (T_ip1 - 2 * T_ijk + T_im1) / (dx * dx);
          const d2Tdy2 = (T_jp1 - 2 * T_ijk + T_jm1) / (dy * dy);
          const d2Tdz2 = (T_kp1 - 2 * T_ijk + T_km1) / (dz * dz);

          const x = i / (nx - 1);
          const y = j / (ny - 1);
          const z = k / (nz - 1);
          const Q = sourceFn(x, y, z, currentTime);

          const result = T_ijk + dt * (alpha * (d2Tdx2 + d2Tdy2 + d2Tdz2) + Q);
          nextTemp[idx] = Math.max(-1000, Math.min(10000, result));
        }
      }
    }

    this.updateFromUniform(nextTemp);

    return nextTemp;
  }

  private updateFromUniform(uniformTemp: Float32Array): void {
    for (const block of this.grid.blocks) {
      const key = `${block.i},${block.j},${block.k}`;
      const offset = this.blockOffsets.get(key);
      if (offset === undefined) continue;

      const startI = block.i * BLOCK_SIZE;
      const startJ = block.j * BLOCK_SIZE;
      const startK = block.k * BLOCK_SIZE;
      const endI = Math.min(startI + BLOCK_SIZE, this.nx);
      const endJ = Math.min(startJ + BLOCK_SIZE, this.ny);
      const endK = Math.min(startK + BLOCK_SIZE, this.nz);

      if (block.refined) {
        const fineSize = BLOCK_SIZE * 2;
        for (let i = startI; i < endI; i++) {
          for (let j = startJ; j < endJ; j++) {
            for (let k = startK; k < endK; k++) {
              const localI = (i - startI) * 2;
              const localJ = (j - startJ) * 2;
              const localK = (k - startK) * 2;
              const uniformIdx = i * this.ny * this.nz + j * this.nz + k;
              const amrIdx = offset + localI * fineSize * fineSize + localJ * fineSize + localK;
              this.temperature[amrIdx] = uniformTemp[uniformIdx];
            }
          }
        }
      } else {
        for (let i = startI; i < endI; i++) {
          for (let j = startJ; j < endJ; j++) {
            for (let k = startK; k < endK; k++) {
              const localI = i - startI;
              const localJ = j - startJ;
              const localK = k - startK;
              const uniformIdx = i * this.ny * this.nz + j * this.nz + k;
              const amrIdx = offset + localI * BLOCK_SIZE * BLOCK_SIZE + localJ * BLOCK_SIZE + localK;
              this.temperature[amrIdx] = uniformTemp[uniformIdx];
            }
          }
        }
      }
    }
  }

  public getTemperature(): Float32Array {
    return this.getUniformTemperature();
  }

  public getRefinedBlocks(): Block[] {
    return this.grid.blocks.filter(b => b.refined);
  }

  public getStatistics(): { min: number; max: number; avg: number } {
    const temp = this.getUniformTemperature();
    let min = Infinity, max = -Infinity, sum = 0;
    let validCount = 0;

    for (const v of temp) {
      if (!isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      validCount++;
    }

    return {
      min: isFinite(min) ? min : 25,
      max: isFinite(max) ? max : 25,
      avg: validCount > 0 ? sum / validCount : 25,
    };
  }

  public reset(): void {
    this.initializeTemperature();
    this.stepCount = 0;
    for (const block of this.grid.blocks) {
      block.refined = false;
      block.level = 0;
      block.needsRefinement = false;
      block.needsCoarsening = false;
    }
    const data = this.allocateData();
    this.temperature = data.temperature;
    this.blockOffsets = data.blockOffsets;
    this.totalSize = data.totalSize;
  }

  public getAMRData(): AMRData {
    return {
      temperature: this.temperature.slice(),
      blockOffsets: new Map(this.blockOffsets),
      totalSize: this.totalSize,
      grid: JSON.parse(JSON.stringify(this.grid)),
    };
  }

  public loadAMRData(data: AMRData): void {
    this.temperature = data.temperature.slice();
    this.blockOffsets = new Map(data.blockOffsets);
    this.totalSize = data.totalSize;
    this.grid = data.grid;
  }

  public getConfig(): SimulationConfig {
    return this.config;
  }
}
