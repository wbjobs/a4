import { create } from 'zustand';
import type {
  SimulationConfig,
  SimulationState,
  VisualizationSettings,
  SimulationRecord,
  TemperatureRange,
  DEFAULT_CONFIG,
  DEFAULT_VISUALIZATION,
} from '../../shared/types';
import { DEFAULT_CONFIG as defaultConfig, DEFAULT_VISUALIZATION as defaultVis } from '../../shared/types';
import type { HeatConductionSolver } from '../utils/heatSolver';

interface SimulationStore {
  config: SimulationConfig;
  state: SimulationState;
  visualization: VisualizationSettings;
  solver: HeatConductionSolver | null;
  history: SimulationRecord[];
  currentRecordId: string | null;
  functionValidation: {
    isValid: boolean;
    errors: string[];
    isChecking: boolean;
  };

  setConfig: (config: Partial<SimulationConfig>) => void;
  setVisualization: (settings: Partial<VisualizationSettings>) => void;
  setSolver: (solver: HeatConductionSolver | null) => void;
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
}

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
  history: [],
  currentRecordId: null,
  functionValidation: {
    isValid: true,
    errors: [],
    isChecking: false,
  },

  setConfig: (config) => set((state) => ({
    config: { ...state.config, ...config },
  })),

  setVisualization: (settings) => set((state) => ({
    visualization: { ...state.visualization, ...settings },
  })),

  setSolver: (solver) => set({ solver }),

  setFunctionValidation: (validation) => set((state) => ({
    functionValidation: { ...state.functionValidation, ...validation },
  })),

  startSimulation: () => set({
    state: { ...get().state, isRunning: true, isPaused: false },
  }),

  pauseSimulation: () => set({
    state: { ...get().state, isPaused: true },
  }),

  resetSimulation: () => {
    const { solver } = get();
    if (solver) {
      solver.reset();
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
      currentRecordId: null,
    });
  },

  stepSimulation: () => {
    const { solver, state, config } = get();
    if (!solver) return;

    const startTime = performance.now();
    const result = solver.step(state.currentTime);
    const computeTimeMs = performance.now() - startTime;

    const nx = config.gridSize.x;
    const ny = config.gridSize.y;
    const nz = config.gridSize.z;
    const operations = nx * ny * nz * 7;
    const gflops = (operations / (computeTimeMs / 1000)) / 1e9;

    set({
      state: {
        ...get().state,
        temperatureField: result.temperature,
        currentStep: state.currentStep + 1,
        currentTime: state.currentTime + config.timeStep,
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
}));
