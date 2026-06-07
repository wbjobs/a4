import { create } from 'zustand';
import type {
  SimulationConfig,
  SimulationState,
  VisualizationSettings,
  SimulationRecord,
  TemperatureRange,
} from '../../shared/types';
import { DEFAULT_CONFIG as defaultConfig, DEFAULT_VISUALIZATION as defaultVis } from '../../shared/types';
import type { HeatConductionSolver } from '../utils/heatSolver';
import type { AMRSolver, Block } from '../utils/amrSolver';
import { checkpointStorage, type CheckpointData } from '../utils/checkpointStorage';
import { ScreenRecorder } from '../utils/screenRecorder';

export interface AMRState {
  enabled: boolean;
  refinedBlocks: Block[];
  gridAdaptationCount: number;
}

export interface CheckpointState {
  hasCheckpoint: boolean;
  lastSavedAt: string | null;
  isAutoSaveEnabled: boolean;
  autoSaveInterval: number;
  lastCheckpoint: CheckpointData | null;
}

export interface RecordingState {
  isRecording: boolean;
  isPaused: boolean;
  startTime: number | null;
  elapsedTime: number;
  recordedSize: number;
}

interface SimulationStore {
  config: SimulationConfig;
  state: SimulationState;
  visualization: VisualizationSettings;
  solver: HeatConductionSolver | null;
  amrSolver: AMRSolver | null;
  history: SimulationRecord[];
  currentRecordId: string | null;
  functionValidation: {
    isValid: boolean;
    errors: string[];
    isChecking: boolean;
  };
  amr: AMRState;
  checkpoint: CheckpointState;
  recording: RecordingState;
  screenRecorder: ScreenRecorder | null;

  setConfig: (config: Partial<SimulationConfig>) => void;
  setVisualization: (settings: Partial<VisualizationSettings>) => void;
  setSolver: (solver: HeatConductionSolver | null) => void;
  setAMRSolver: (solver: AMRSolver | null) => void;
  setFunctionValidation: (validation: { isValid: boolean; errors: string[]; isChecking?: boolean }) => void;

  startSimulation: () => void;
  pauseSimulation: () => void;
  resetSimulation: () => void;
  stepSimulation: () => void;

  updateTemperature: (data: {
    field: Float32Array | null;
    range: TemperatureRange;
    step?: number;
    time?: number;
  }) => void;
  updateFps: (fps: number) => void;
  updatePerformance: (metrics: Partial<SimulationState['performanceMetrics']>) => void;

  setHistory: (records: SimulationRecord[]) => void;
  addHistoryRecord: (record: SimulationRecord) => void;
  setCurrentRecordId: (id: string | null) => void;

  setAMREnabled: (enabled: boolean) => void;
  updateAMRState: (state: Partial<AMRState>) => void;

  saveCheckpoint: () => Promise<void>;
  loadCheckpoint: (id?: string) => Promise<boolean>;
  deleteCheckpoint: (id: string) => Promise<void>;
  checkForCheckpoint: () => Promise<void>;
  setAutoSaveEnabled: (enabled: boolean) => void;
  setAutoSaveInterval: (interval: number) => void;

  startRecording: (canvas: HTMLCanvasElement) => Promise<void>;
  stopRecording: () => Promise<void>;
  pauseRecording: () => void;
  resumeRecording: () => void;
  cancelRecording: () => void;
  updateRecordingState: () => void;
}

const AUTO_SAVE_INTERVAL = 100;

export const useSimulationStore = create<SimulationStore>((set, get) => ({
  config: { ...defaultConfig },
  state: {
    temperatureField: null,
    currentStep: 0,
    currentTime: 0,
    isRunning: false,
    isPaused: false,
    temperatureRange: { min: 25, max: 25, avg: 25 },
    fps: 0,
    performanceMetrics: {
      gflops: 0,
      computeTimeMs: 0,
      renderTimeMs: 0,
    },
  },
  visualization: { ...defaultVis },
  solver: null,
  amrSolver: null,
  history: [],
  currentRecordId: null,
  functionValidation: {
    isValid: true,
    errors: [],
    isChecking: false,
  },
  amr: {
    enabled: false,
    refinedBlocks: [],
    gridAdaptationCount: 0,
  },
  checkpoint: {
    hasCheckpoint: false,
    lastSavedAt: null,
    isAutoSaveEnabled: true,
    autoSaveInterval: AUTO_SAVE_INTERVAL,
    lastCheckpoint: null,
  },
  recording: {
    isRecording: false,
    isPaused: false,
    startTime: null,
    elapsedTime: 0,
    recordedSize: 0,
  },
  screenRecorder: null,

  setConfig: (config) => set((state) => ({
    config: { ...state.config, ...config },
  })),

  setVisualization: (settings) => set((state) => ({
    visualization: { ...state.visualization, ...settings },
  })),

  setSolver: (solver) => set({ solver }),

  setAMRSolver: (amrSolver) => set({ amrSolver }),

  setFunctionValidation: (validation) => set((state) => ({
    functionValidation: { ...state.functionValidation, ...validation },
  })),

  startSimulation: () => set({
    state: { ...get().state, isRunning: true, isPaused: false },
  }),

  pauseSimulation: () => set({
    state: { ...get().state, isPaused: true },
  }),

  resetSimulation: async () => {
    const { solver, amrSolver } = get();
    if (solver) {
      solver.reset();
    }
    if (amrSolver) {
      amrSolver.reset();
    }

    try {
      await checkpointStorage.deleteCheckpoint('current');
    } catch (e) {
      console.warn('Failed to delete checkpoint:', e);
    }

    set({
      state: {
        temperatureField: null,
        currentStep: 0,
        currentTime: 0,
        isRunning: false,
        isPaused: false,
        temperatureRange: { min: 25, max: 25, avg: 25 },
        fps: 0,
        performanceMetrics: {
          gflops: 0,
          computeTimeMs: 0,
          renderTimeMs: 0,
        },
      },
      amr: {
        enabled: get().amr.enabled,
        refinedBlocks: [],
        gridAdaptationCount: 0,
      },
      checkpoint: {
        ...get().checkpoint,
        hasCheckpoint: false,
        lastSavedAt: null,
        lastCheckpoint: null,
      },
      currentRecordId: null,
    });
  },

  stepSimulation: async () => {
    const { solver, amrSolver, state, config, amr, checkpoint } = get();

    if (!solver && !amrSolver) return;

    const startTime = performance.now();
    let result: { temperature: Float32Array; minTemp: number; maxTemp: number; avgTemp: number };
    let temperatureField: Float32Array;

    if (amr.enabled && amrSolver) {
      const dt = solver ? solver.getAdjustedDt() : config.timeStep;
      const sourceFn = (x: number, y: number, z: number, t: number) => {
        return solver ? solver.getSourceFunction().evaluate(x, y, z, t) : 0;
      };
      temperatureField = amrSolver.step(sourceFn, state.currentTime, dt);
      const stats = amrSolver.getStatistics();
      result = {
        temperature: temperatureField,
        minTemp: stats.min,
        maxTemp: stats.max,
        avgTemp: stats.avg,
      };

      const refinedBlocks = amrSolver.getRefinedBlocks();
      if (refinedBlocks.length !== amr.refinedBlocks.length) {
        set({
          amr: {
            ...get().amr,
            refinedBlocks,
            gridAdaptationCount: get().amr.gridAdaptationCount + 1,
          },
        });
      }
    } else if (solver) {
      result = solver.step(state.currentTime);
      temperatureField = result.temperature;
    } else {
      return;
    }

    const computeTimeMs = performance.now() - startTime;

    const nx = config.gridSize.x;
    const ny = config.gridSize.y;
    const nz = config.gridSize.z;
    const operations = nx * ny * nz * 7;
    const gflops = (operations / (computeTimeMs / 1000)) / 1e9;

    const newStep = state.currentStep + 1;
    const actualDt = solver?.actualDt ?? config.timeStep;
    const newTime = state.currentTime + actualDt;

    set({
      state: {
        ...get().state,
        temperatureField,
        currentStep: newStep,
        currentTime: newTime,
        temperatureRange: {
          min: result.minTemp,
          max: result.maxTemp,
          avg: result.avgTemp,
        },
        performanceMetrics: {
          ...get().state.performanceMetrics,
          computeTimeMs,
          gflops,
        },
      },
    });

    if (checkpoint.isAutoSaveEnabled && newStep % checkpoint.autoSaveInterval === 0) {
      try {
        await get().saveCheckpoint();
      } catch (e) {
        console.warn('Auto-save failed:', e);
      }
    }
  },

  updateTemperature: (data) => set((state) => ({
    state: {
      ...state.state,
      temperatureField: data.field,
      temperatureRange: data.range,
      currentStep: data.step ?? state.state.currentStep,
      currentTime: data.time ?? state.state.currentTime,
    },
  })),

  updateFps: (fps) => set((state) => ({
    state: { ...state.state, fps },
  })),

  updatePerformance: (metrics) => set((state) => ({
    state: {
      ...state.state,
      performanceMetrics: { ...state.state.performanceMetrics, ...metrics },
    },
  })),

  setHistory: (records) => set({ history: records }),

  addHistoryRecord: (record) => set((state) => ({
    history: [record, ...state.history].slice(0, 50),
  })),

  setCurrentRecordId: (id) => set({ currentRecordId: id }),

  setAMREnabled: (enabled) => set({
    amr: {
      ...get().amr,
      enabled,
      refinedBlocks: [],
      gridAdaptationCount: 0,
    },
  }),

  updateAMRState: (state) => set((s) => ({
    amr: { ...s.amr, ...state },
  })),

  saveCheckpoint: async () => {
    const { config, state, amrSolver, amr } = get();
    if (!state.temperatureField) return;

    try {
      await checkpointStorage.init();

      const amrData = amr.enabled && amrSolver ? amrSolver.getAMRData() : undefined;

      await checkpointStorage.saveCheckpoint(
        'current',
        config,
        state,
        state.temperatureField,
        amrData,
        config.sourceFunction,
        config.sourceAmplitude
      );

      set({
        checkpoint: {
          ...get().checkpoint,
          hasCheckpoint: true,
          lastSavedAt: new Date().toISOString(),
        },
      });
    } catch (e) {
      console.error('Failed to save checkpoint:', e);
      throw e;
    }
  },

  loadCheckpoint: async (id?: string): Promise<boolean> => {
    try {
      await checkpointStorage.init();

      const checkpoint = id
        ? await checkpointStorage.getCheckpoint(id)
        : await checkpointStorage.getLatestCheckpoint();

      if (!checkpoint) return false;

      const temperatureField = new Float32Array(checkpoint.temperatureField);

      if (checkpoint.amrData) {
        const { amrSolver } = get();
        if (amrSolver) {
          amrSolver.loadAMRData({
            temperature: new Float32Array(checkpoint.amrData.temperature),
            blockOffsets: new Map(checkpoint.amrData.blockOffsets),
            totalSize: checkpoint.amrData.totalSize,
            grid: checkpoint.amrData.grid,
          });
        }
      }

      set({
        config: { ...checkpoint.config },
        state: {
          ...checkpoint.state,
          temperatureField,
        },
        amr: {
          ...get().amr,
          enabled: !!checkpoint.amrData,
          refinedBlocks: checkpoint.amrData?.grid.blocks.filter((b: Block) => b.refined) || [],
        },
        checkpoint: {
          ...get().checkpoint,
          hasCheckpoint: true,
          lastSavedAt: checkpoint.updatedAt,
          lastCheckpoint: checkpoint,
        },
      });

      return true;
    } catch (e) {
      console.error('Failed to load checkpoint:', e);
      return false;
    }
  },

  deleteCheckpoint: async (id: string): Promise<void> => {
    try {
      await checkpointStorage.deleteCheckpoint(id);
      const latest = await checkpointStorage.getLatestCheckpoint();
      set({
        checkpoint: {
          ...get().checkpoint,
          hasCheckpoint: !!latest,
          lastSavedAt: latest?.updatedAt || null,
          lastCheckpoint: latest,
        },
      });
    } catch (e) {
      console.error('Failed to delete checkpoint:', e);
    }
  },

  checkForCheckpoint: async (): Promise<void> => {
    try {
      await checkpointStorage.init();
      const latest = await checkpointStorage.getLatestCheckpoint();
      set({
        checkpoint: {
          ...get().checkpoint,
          hasCheckpoint: !!latest,
          lastSavedAt: latest?.updatedAt || null,
          lastCheckpoint: latest,
        },
      });
    } catch (e) {
      console.error('Failed to check for checkpoint:', e);
    }
  },

  setAutoSaveEnabled: (enabled: boolean) => set({
    checkpoint: { ...get().checkpoint, isAutoSaveEnabled: enabled },
  }),

  setAutoSaveInterval: (interval: number) => set({
    checkpoint: { ...get().checkpoint, autoSaveInterval: interval },
  }),

  startRecording: async (canvas: HTMLCanvasElement): Promise<void> => {
    const { screenRecorder } = get();

    if (screenRecorder && screenRecorder.getIsRecording()) {
      throw new Error('Recording is already in progress');
    }

    const recorder = screenRecorder || new ScreenRecorder({ fps: 30, bitrate: 8000000 });

    await recorder.start(canvas, (blob) => {
      import('../utils/screenRecorder').then(({ downloadBlob }) => {
        downloadBlob(blob, `heat-simulation-${Date.now()}.webm`);
      });
    });

    set({
      screenRecorder: recorder,
      recording: {
        isRecording: true,
        isPaused: false,
        startTime: Date.now(),
        elapsedTime: 0,
        recordedSize: 0,
      },
    });
  },

  stopRecording: async (): Promise<void> => {
    const { screenRecorder } = get();
    if (!screenRecorder) return;

    try {
      const blob = await screenRecorder.stop();
      const { downloadBlob } = await import('../utils/screenRecorder');
      downloadBlob(blob, `heat-simulation-${Date.now()}.webm`);
    } finally {
      screenRecorder.destroy();
      set({
        screenRecorder: null,
        recording: {
          isRecording: false,
          isPaused: false,
          startTime: null,
          elapsedTime: 0,
          recordedSize: 0,
        },
      });
    }
  },

  pauseRecording: (): void => {
    const { screenRecorder } = get();
    if (screenRecorder) {
      screenRecorder.pause();
      set({
        recording: { ...get().recording, isPaused: true },
      });
    }
  },

  resumeRecording: (): void => {
    const { screenRecorder } = get();
    if (screenRecorder) {
      screenRecorder.resume();
      set({
        recording: { ...get().recording, isPaused: false },
      });
    }
  },

  cancelRecording: (): void => {
    const { screenRecorder } = get();
    if (screenRecorder) {
      screenRecorder.cancel();
      screenRecorder.destroy();
      set({
        screenRecorder: null,
        recording: {
          isRecording: false,
          isPaused: false,
          startTime: null,
          elapsedTime: 0,
          recordedSize: 0,
        },
      });
    }
  },

  updateRecordingState: (): void => {
    const { screenRecorder, recording } = get();
    if (!screenRecorder || !recording.startTime) return;

    const elapsedTime = Date.now() - recording.startTime;
    const recordedSize = screenRecorder.getRecordedSize();

    set({
      recording: {
        ...recording,
        elapsedTime,
        recordedSize,
      },
    });
  },
}));
