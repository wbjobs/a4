import type { SimulationConfig, SimulationState } from '../../shared/types';
import type { AMRData, AMRGrid } from './amrSolver';

const DB_NAME = 'HeatSolverDB';
const DB_VERSION = 1;
const STORE_CHECKPOINTS = 'checkpoints';
const STORE_SETTINGS = 'settings';

interface StoredAMRData {
  temperature: number[];
  blockOffsets: [string, number][];
  totalSize: number;
  grid: AMRGrid;
}

export interface CheckpointData {
  id: string;
  config: SimulationConfig;
  state: SimulationState;
  temperatureField: number[];
  amrData?: StoredAMRData;
  sourceFunction: string;
  sourceAmplitude: number;
  createdAt: string;
  updatedAt: string;
}

export class CheckpointStorage {
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        if (!db.objectStoreNames.contains(STORE_CHECKPOINTS)) {
          const checkpointStore = db.createObjectStore(STORE_CHECKPOINTS, { keyPath: 'id' });
          checkpointStore.createIndex('createdAt', 'createdAt');
          checkpointStore.createIndex('updatedAt', 'updatedAt');
        }

        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
        }
      };
    });
  }

  async saveCheckpoint(
    id: string,
    config: SimulationConfig,
    state: SimulationState,
    temperatureField: Float32Array,
    amrData?: AMRData,
    sourceFunction?: string,
    sourceAmplitude?: number
  ): Promise<void> {
    if (!this.db) await this.init();

    const data: CheckpointData = {
      id,
      config,
      state: {
        ...state,
        temperatureField: null,
      },
      temperatureField: Array.from(temperatureField),
      amrData: amrData ? {
        temperature: Array.from(amrData.temperature),
        blockOffsets: Array.from(amrData.blockOffsets.entries()),
        totalSize: amrData.totalSize,
        grid: amrData.grid,
      } : undefined,
      sourceFunction: sourceFunction || config.sourceFunction,
      sourceAmplitude: sourceAmplitude || config.sourceAmplitude,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_CHECKPOINTS, 'readwrite');
      const store = transaction.objectStore(STORE_CHECKPOINTS);

      const request = store.get(id);
      request.onsuccess = () => {
        const existing = request.result;
        if (existing) {
          data.createdAt = existing.createdAt;
        }
        const putRequest = store.put(data);
        putRequest.onsuccess = () => resolve();
        putRequest.onerror = () => reject(putRequest.error);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getCheckpoint(id: string): Promise<CheckpointData | null> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_CHECKPOINTS, 'readonly');
      const store = transaction.objectStore(STORE_CHECKPOINTS);
      const request = store.get(id);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async getLatestCheckpoint(): Promise<CheckpointData | null> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_CHECKPOINTS, 'readonly');
      const store = transaction.objectStore(STORE_CHECKPOINTS);
      const index = store.index('updatedAt');
      const request = index.openCursor(null, 'prev');

      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
          resolve(cursor.value);
        } else {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getAllCheckpoints(): Promise<CheckpointData[]> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_CHECKPOINTS, 'readonly');
      const store = transaction.objectStore(STORE_CHECKPOINTS);
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteCheckpoint(id: string): Promise<void> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_CHECKPOINTS, 'readwrite');
      const store = transaction.objectStore(STORE_CHECKPOINTS);
      const request = store.delete(id);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async clearAllCheckpoints(): Promise<void> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_CHECKPOINTS, 'readwrite');
      const store = transaction.objectStore(STORE_CHECKPOINTS);
      const request = store.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async saveSetting(key: string, value: unknown): Promise<void> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_SETTINGS, 'readwrite');
      const store = transaction.objectStore(STORE_SETTINGS);
      const request = store.put({ key, value });

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getSetting(key: string): Promise<unknown | null> {
    if (!this.db) await this.init();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction(STORE_SETTINGS, 'readonly');
      const store = transaction.objectStore(STORE_SETTINGS);
      const request = store.get(key);

      request.onsuccess = () => resolve(request.result ? request.result.value : null);
      request.onerror = () => reject(request.error);
    });
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const checkpointStorage = new CheckpointStorage();
