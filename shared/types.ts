export interface GridSize {
  x: number;
  y: number;
  z: number;
}

export interface SimulationConfig {
  id?: string;
  name: string;
  gridSize: GridSize;
  timeStep: number;
  thermalConductivity: number;
  density: number;
  specificHeat: number;
  initialTemperature: number;
  boundaryCondition: 'dirichlet' | 'neumann' | 'periodic';
  sourceFunction: string;
  sourceAmplitude: number;
  createdAt?: string;
}

export interface TemperatureRange {
  min: number;
  max: number;
  avg: number;
}

export interface SimulationRecord {
  id: string;
  config: SimulationConfig;
  startTime: string;
  endTime?: string;
  totalSteps: number;
  finalTemperatureRange: TemperatureRange;
  status: 'running' | 'completed' | 'paused' | 'error';
}

export interface SimulationRecordCreate {
  config: SimulationConfig;
  startTime?: string;
  status?: 'running' | 'completed' | 'paused' | 'error';
}

export interface SimulationRecordUpdate {
  endTime?: string;
  totalSteps?: number;
  finalTemperatureRange?: TemperatureRange;
  status?: 'running' | 'completed' | 'paused' | 'error';
}

export interface FunctionValidateRequest {
  expression: string;
  variables: string[];
  allowedFunctions: string[];
}

export interface FunctionValidateResponse {
  valid: boolean;
  errors: string[];
  parsedExpression?: string;
  variableUsages?: Record<string, boolean>;
  simplifiedExpression?: string;
}

export interface HistoryQueryParams {
  page?: number;
  pageSize?: number;
  startDate?: string;
  endDate?: string;
  status?: string;
  search?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ConfigTemplate {
  id: string;
  name: string;
  description?: string;
  configData: Record<string, unknown>;
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface SimulationState {
  temperatureField: Float32Array | null;
  currentStep: number;
  currentTime: number;
  isRunning: boolean;
  isPaused: boolean;
  temperatureRange: TemperatureRange;
  fps: number;
  performanceMetrics: {
    gflops: number;
    computeTimeMs: number;
    renderTimeMs: number;
  };
}

export interface VisualizationSettings {
  colormap: 'jet' | 'viridis' | 'plasma' | 'inferno' | 'turbo';
  opacity: number;
  showWireframe: boolean;
  showBoundingBox: boolean;
  showAxes: boolean;
  sliceEnabled: boolean;
  sliceAxis: 'x' | 'y' | 'z';
  slicePosition: number;
  isoSurfaceEnabled: boolean;
  isoSurfaceValue: number;
  particleCount: number;
}

export const DEFAULT_CONFIG: SimulationConfig = {
  name: '默认配置',
  gridSize: { x: 32, y: 32, z: 32 },
  timeStep: 0.001,
  thermalConductivity: 1.0,
  density: 1.0,
  specificHeat: 1.0,
  initialTemperature: 25.0,
  boundaryCondition: 'dirichlet',
  sourceFunction: 'sin(pi*x) * cos(pi*y)',
  sourceAmplitude: 100.0,
};

export const DEFAULT_VISUALIZATION: VisualizationSettings = {
  colormap: 'turbo',
  opacity: 0.8,
  showWireframe: false,
  showBoundingBox: true,
  showAxes: true,
  sliceEnabled: false,
  sliceAxis: 'z',
  slicePosition: 0.5,
  isoSurfaceEnabled: false,
  isoSurfaceValue: 50,
  particleCount: 200,
};

export const ALLOWED_FUNCTIONS = [
  'sin', 'cos', 'tan', 'exp', 'log', 'sqrt', 'abs',
  'sinh', 'cosh', 'tanh', 'asin', 'acos', 'atan',
  'pi', 'E', 'floor', 'ceil', 'sign', 'max', 'min'
];

export const COLOR_MAPS: Record<string, [number, number, number][]> = {
  turbo: [
    [0.189, 0.071, 0.232],
    [0.214, 0.375, 0.945],
    [0.103, 0.667, 0.945],
    [0.094, 0.906, 0.812],
    [0.314, 0.984, 0.439],
    [0.655, 0.984, 0.314],
    [0.859, 0.914, 0.102],
    [0.984, 0.773, 0.024],
    [0.957, 0.545, 0.020],
    [0.878, 0.318, 0.067],
    [0.773, 0.106, 0.114],
  ],
  jet: [
    [0.0, 0.0, 0.5],
    [0.0, 0.0, 1.0],
    [0.0, 0.5, 1.0],
    [0.0, 1.0, 1.0],
    [0.5, 1.0, 0.5],
    [1.0, 1.0, 0.0],
    [1.0, 0.5, 0.0],
    [1.0, 0.0, 0.0],
    [0.5, 0.0, 0.0],
  ],
  viridis: [
    [0.267, 0.004, 0.329],
    [0.282, 0.140, 0.458],
    [0.253, 0.265, 0.530],
    [0.206, 0.371, 0.553],
    [0.163, 0.471, 0.558],
    [0.127, 0.567, 0.551],
    [0.135, 0.659, 0.518],
    [0.266, 0.749, 0.441],
    [0.477, 0.821, 0.318],
    [0.741, 0.873, 0.150],
    [0.993, 0.906, 0.144],
  ],
  plasma: [
    [0.050, 0.029, 0.527],
    [0.188, 0.028, 0.683],
    [0.326, 0.006, 0.749],
    [0.458, 0.024, 0.738],
    [0.578, 0.096, 0.679],
    [0.686, 0.196, 0.589],
    [0.779, 0.308, 0.481],
    [0.856, 0.431, 0.368],
    [0.919, 0.566, 0.249],
    [0.967, 0.714, 0.130],
    [0.994, 0.875, 0.038],
  ],
  inferno: [
    [0.001, 0.001, 0.004],
    [0.042, 0.017, 0.108],
    [0.115, 0.028, 0.231],
    [0.211, 0.032, 0.341],
    [0.316, 0.072, 0.381],
    [0.418, 0.138, 0.367],
    [0.525, 0.223, 0.311],
    [0.633, 0.327, 0.228],
    [0.745, 0.453, 0.128],
    [0.858, 0.604, 0.040],
    [0.964, 0.782, 0.079],
  ],
};
