import { useState, useCallback, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Settings, Thermometer, Zap, Grid3X3, Clock, Check, X, AlertCircle, Layers, Database, Save } from 'lucide-react';
import { useSimulationStore } from '../store/simulationStore';
import { api } from '../services/api';
import { ALLOWED_FUNCTIONS, type SimulationConfig } from '../../shared/types';
import { cn } from '../lib/utils';

interface SliderInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  unit?: string;
  icon?: React.ReactNode;
}

function SliderInput({ label, value, min, max, step, onChange, unit, icon }: SliderInputProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <label className="flex items-center gap-1.5 text-slate-300 font-mono">
          {icon}
          {label}
        </label>
        <span className="text-cyan-400 font-bold">
          {value.toFixed(step < 1 ? 4 : 0)}
          {unit && <span className="text-slate-500 ml-1">{unit}</span>}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-slate-700/50 rounded-full appearance-none cursor-pointer
                   [&::-webkit-slider-thumb]:appearance-none
                   [&::-webkit-slider-thumb]:w-4
                   [&::-webkit-slider-thumb]:h-4
                   [&::-webkit-slider-thumb]:rounded-full
                   [&::-webkit-slider-thumb]:bg-cyan-400
                   [&::-webkit-slider-thumb]:shadow-[0_0_10px_rgba(34,211,238,0.5)]
                   [&::-webkit-slider-thumb]:cursor-pointer
                   [&::-webkit-slider-thumb]:transition-all
                   hover:[&::-webkit-slider-thumb]:scale-110"
      />
    </div>
  );
}

export default function ControlPanel() {
  const {
    config,
    state,
    amr,
    checkpoint,
    setConfig,
    functionValidation,
    setFunctionValidation,
    startSimulation,
    pauseSimulation,
    resetSimulation,
    stepSimulation,
    solver,
    addHistoryRecord,
    setCurrentRecordId,
    setAMREnabled,
    saveCheckpoint,
    setAutoSaveEnabled,
    setAutoSaveInterval,
  } = useSimulationStore();

  const [sourceFunction, setSourceFunction] = useState(config.sourceFunction);
  const [simulationSpeed, setSimulationSpeed] = useState(1);
  const [expandedSection, setExpandedSection] = useState<'physics' | 'grid' | 'source' | 'visual' | 'advanced' | null>('source');
  const debounceTimer = useRef<ReturnType<typeof setTimeout>>();

  const validateFunction = useCallback(async (expr: string) => {
    setFunctionValidation({ isValid: true, errors: [], isChecking: true });

    try {
      const result = await api.validateFunction({
        expression: expr,
        variables: ['x', 'y', 'z', 't'],
        allowedFunctions: ALLOWED_FUNCTIONS,
      });

      setFunctionValidation({
        isValid: result.valid,
        errors: result.errors,
        isChecking: false,
      });

      if (result.valid && result.parsedExpression) {
        setConfig({ sourceFunction: result.parsedExpression });
        if (solver) {
          solver.updateSourceFunction(result.parsedExpression, config.sourceAmplitude);
        }
      }
    } catch {
      setFunctionValidation({
        isValid: true,
        errors: ['无法连接到验证服务，使用本地解析'],
        isChecking: false,
      });
      setConfig({ sourceFunction: expr });
      if (solver) {
        solver.updateSourceFunction(expr, config.sourceAmplitude);
      }
    }
  }, [config.sourceAmplitude, setConfig, setFunctionValidation, solver]);

  useEffect(() => {
    if (sourceFunction !== config.sourceFunction) {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = setTimeout(() => {
        validateFunction(sourceFunction);
      }, 500);
    }

    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [sourceFunction, config.sourceFunction, validateFunction]);

  useEffect(() => {
    if (!state.isRunning || state.isPaused) return;

    const runStep = () => {
      for (let i = 0; i < simulationSpeed; i++) {
        stepSimulation();
      }
    };

    const intervalId = setInterval(runStep, 16);
    return () => clearInterval(intervalId);
  }, [state.isRunning, state.isPaused, simulationSpeed, stepSimulation]);

  const handleStart = async () => {
    if (!functionValidation.isValid) return;

    startSimulation();

    try {
      const record = await api.createSimulationRecord({
        config: { ...config, name: config.name || `模拟 ${new Date().toLocaleString()}` },
        status: 'running',
      });
      setCurrentRecordId(record.id);
      addHistoryRecord(record);
    } catch {
      // ignore
    }
  };

  const handlePause = async () => {
    pauseSimulation();
    if (useSimulationStore.getState().currentRecordId) {
      try {
        await api.updateSimulationRecord(useSimulationStore.getState().currentRecordId!, {
          status: 'paused',
          totalSteps: state.currentStep,
          finalTemperatureRange: {
            min: state.temperatureRange.min,
            max: state.temperatureRange.max,
            avg: state.temperatureRange.avg,
          },
        });
      } catch {
        // ignore
      }
    }
  };

  const handleReset = async () => {
    const recordId = useSimulationStore.getState().currentRecordId;
    if (recordId) {
      try {
        await api.updateSimulationRecord(recordId, {
          status: 'completed',
          totalSteps: state.currentStep,
          endTime: new Date().toISOString(),
          finalTemperatureRange: {
            min: state.temperatureRange.min,
            max: state.temperatureRange.max,
            avg: state.temperatureRange.avg,
          },
        });
      } catch {
        // ignore
      }
    }
    resetSimulation();
  };

  const handleConfigChange = <K extends keyof SimulationConfig>(key: K, value: SimulationConfig[K]) => {
    setConfig({ [key]: value });
    if (solver) {
      solver.updateConfig({ [key]: value });
    }
  };

  const sections = [
    {
      id: 'source' as const,
      title: '热源函数',
      icon: <Zap size={14} />,
      content: (
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs text-slate-300 font-mono">
              <Zap size={12} />
              热源表达式 f(x, y, z, t)
            </label>
            <div className="relative">
              <textarea
                value={sourceFunction}
                onChange={(e) => setSourceFunction(e.target.value)}
                className={cn(
                  "w-full h-20 px-3 py-2 bg-slate-800/80 border rounded-lg font-mono text-sm resize-none",
                  "focus:outline-none focus:ring-2 transition-all",
                  functionValidation.isChecking
                    ? "border-yellow-500/50 focus:ring-yellow-500/30"
                    : functionValidation.isValid
                      ? "border-cyan-500/30 focus:border-cyan-400 focus:ring-cyan-400/30 text-cyan-100"
                      : "border-red-500/50 focus:border-red-400 focus:ring-red-400/30 text-red-100"
                )}
                placeholder="sin(pi*x) * cos(pi*y)"
                spellCheck={false}
              />
              <div className="absolute right-2 top-2">
                {functionValidation.isChecking ? (
                  <div className="w-5 h-5 border-2 border-yellow-400 border-t-transparent rounded-full animate-spin" />
                ) : functionValidation.isValid ? (
                  <Check size={18} className="text-green-400" />
                ) : (
                  <X size={18} className="text-red-400" />
                )}
              </div>
            </div>
            {functionValidation.errors.length > 0 && (
              <div className="flex items-start gap-2 text-xs text-red-400 bg-red-900/20 p-2 rounded-lg">
                <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
                <div>
                  {functionValidation.errors.map((err, i) => (
                    <div key={i}>{err}</div>
                  ))}
                </div>
              </div>
            )}
            <div className="text-[10px] text-slate-500 font-mono">
              可用函数: {ALLOWED_FUNCTIONS.join(', ')}
            </div>
          </div>

          <SliderInput
            label="热源强度"
            value={config.sourceAmplitude}
            min={0}
            max={500}
            step={1}
            unit="K"
            icon={<Thermometer size={12} />}
            onChange={(v) => handleConfigChange('sourceAmplitude', v)}
          />
        </div>
      ),
    },
    {
      id: 'physics' as const,
      title: '物理参数',
      icon: <Settings size={14} />,
      content: (
        <div className="space-y-4">
          <SliderInput
            label="热传导系数 α"
            value={config.thermalConductivity}
            min={0.01}
            max={10}
            step={0.01}
            unit="W/m·K"
            icon={<Thermometer size={12} />}
            onChange={(v) => handleConfigChange('thermalConductivity', v)}
          />
          <SliderInput
            label="密度 ρ"
            value={config.density}
            min={0.1}
            max={10}
            step={0.1}
            unit="kg/m³"
            icon={<Grid3X3 size={12} />}
            onChange={(v) => handleConfigChange('density', v)}
          />
          <SliderInput
            label="比热容 c"
            value={config.specificHeat}
            min={0.1}
            max={10}
            step={0.1}
            unit="J/kg·K"
            icon={<Thermometer size={12} />}
            onChange={(v) => handleConfigChange('specificHeat', v)}
          />
          <SliderInput
            label="初始温度"
            value={config.initialTemperature}
            min={0}
            max={100}
            step={0.5}
            unit="°C"
            icon={<Thermometer size={12} />}
            onChange={(v) => handleConfigChange('initialTemperature', v)}
          />
          <SliderInput
            label="时间步长 Δt"
            value={config.timeStep}
            min={0.0001}
            max={0.01}
            step={0.0001}
            unit="s"
            icon={<Clock size={12} />}
            onChange={(v) => handleConfigChange('timeStep', v)}
          />
        </div>
      ),
    },
    {
      id: 'grid' as const,
      title: '网格设置',
      icon: <Grid3X3 size={14} />,
      content: (
        <div className="space-y-4">
          <SliderInput
            label="X 分辨率"
            value={config.gridSize.x}
            min={8}
            max={64}
            step={4}
            onChange={(v) => handleConfigChange('gridSize', { ...config.gridSize, x: v })}
          />
          <SliderInput
            label="Y 分辨率"
            value={config.gridSize.y}
            min={8}
            max={64}
            step={4}
            onChange={(v) => handleConfigChange('gridSize', { ...config.gridSize, y: v })}
          />
          <SliderInput
            label="Z 分辨率"
            value={config.gridSize.z}
            min={8}
            max={64}
            step={4}
            onChange={(v) => handleConfigChange('gridSize', { ...config.gridSize, z: v })}
          />
          <div className="pt-2 border-t border-slate-700/50">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">总网格点</span>
              <span className="text-cyan-400 font-bold font-mono">
                {(config.gridSize.x * config.gridSize.y * config.gridSize.z).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'advanced' as const,
      title: '高级设置',
      icon: <Settings size={14} />,
      content: (
        <div className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-slate-300 font-mono">
                <Layers size={12} className="text-purple-400" />
                自适应网格细化 (AMR)
              </label>
              <button
                onClick={() => setAMREnabled(!amr.enabled)}
                className={cn(
                  "relative w-11 h-6 rounded-full transition-colors duration-300",
                  amr.enabled ? "bg-purple-500" : "bg-slate-600"
                )}
              >
                <div
                  className={cn(
                    "absolute top-1 w-4 h-4 bg-white rounded-full transition-transform duration-300 shadow-lg",
                    amr.enabled ? "translate-x-6" : "translate-x-1"
                  )}
                />
              </button>
            </div>
            {amr.enabled && (
              <div className="text-[10px] text-slate-400 bg-purple-900/20 p-2 rounded-lg font-mono">
                <div>已细化块数: <span className="text-purple-400">{amr.refinedBlocks.length}</span></div>
                <div>网格调整次数: <span className="text-purple-400">{amr.gridAdaptationCount}</span></div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-700/50 pt-4">
            <div className="flex items-center justify-between mb-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 font-mono">
                <Database size={12} className="text-green-400" />
                自动保存检查点
              </label>
              <button
                onClick={() => setAutoSaveEnabled(!checkpoint.isAutoSaveEnabled)}
                className={cn(
                  "relative w-11 h-6 rounded-full transition-colors duration-300",
                  checkpoint.isAutoSaveEnabled ? "bg-green-500" : "bg-slate-600"
                )}
              >
                <div
                  className={cn(
                    "absolute top-1 w-4 h-4 bg-white rounded-full transition-transform duration-300 shadow-lg",
                    checkpoint.isAutoSaveEnabled ? "translate-x-6" : "translate-x-1"
                  )}
                />
              </button>
            </div>

            {checkpoint.isAutoSaveEnabled && (
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] text-slate-400 font-mono">保存间隔 (步)</label>
                  <input
                    type="range"
                    min={10}
                    max={500}
                    step={10}
                    value={checkpoint.autoSaveInterval}
                    onChange={(e) => setAutoSaveInterval(parseInt(e.target.value))}
                    className="w-full h-1.5 bg-slate-700/50 rounded-full appearance-none cursor-pointer
                               [&::-webkit-slider-thumb]:appearance-none
                               [&::-webkit-slider-thumb]:w-3
                               [&::-webkit-slider-thumb]:h-3
                               [&::-webkit-slider-thumb]:rounded-full
                               [&::-webkit-slider-thumb]:bg-green-400
                               [&::-webkit-slider-thumb]:cursor-pointer"
                  />
                  <div className="text-[10px] text-green-400 font-mono text-right">
                    每 {checkpoint.autoSaveInterval} 步
                  </div>
                </div>
              </div>
            )}

            {checkpoint.lastSavedAt && (
              <div className="text-[10px] text-slate-400 bg-green-900/20 p-2 rounded-lg font-mono mt-2">
                上次保存: {new Date(checkpoint.lastSavedAt).toLocaleTimeString()}
              </div>
            )}
          </div>

          <div className="border-t border-slate-700/50 pt-4">
            <button
              onClick={saveCheckpoint}
              disabled={!state.temperatureField}
              className={cn(
                "w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-sm font-bold transition-all",
                state.temperatureField
                  ? "bg-gradient-to-r from-cyan-500/20 to-blue-500/20 border border-cyan-500/50 text-cyan-300 hover:from-cyan-500/30 hover:to-blue-500/30"
                  : "bg-slate-700/50 border border-slate-600 text-slate-500 cursor-not-allowed"
              )}
            >
              <Save size={14} />
              手动保存检查点
            </button>
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="h-full flex flex-col bg-slate-900/80 backdrop-blur-xl border-r border-cyan-500/20">
      <div className="p-4 border-b border-cyan-500/20">
        <h1 className="text-xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500"
            style={{ fontFamily: "'Orbitron', sans-serif", letterSpacing: '0.05em' }}>
          热传导求解器
        </h1>
        <p className="text-[10px] text-slate-500 mt-1 font-mono">3D HEAT CONDUCTION SOLVER</p>
      </div>

      <div className="p-4 border-b border-slate-700/50">
        <div className="flex gap-2">
          {!state.isRunning || state.isPaused ? (
            <button
              onClick={handleStart}
              disabled={!functionValidation.isValid}
              className={cn(
                "flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold text-sm",
                "transition-all duration-300",
                functionValidation.isValid
                  ? "bg-gradient-to-r from-cyan-500 to-blue-500 text-white shadow-lg shadow-cyan-500/30 hover:shadow-cyan-500/50 hover:scale-105 active:scale-95"
                  : "bg-slate-700 text-slate-500 cursor-not-allowed"
              )}
            >
              <Play size={16} fill="currentColor" />
              开始求解
            </button>
          ) : (
            <button
              onClick={handlePause}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold text-sm
                         bg-gradient-to-r from-yellow-500 to-orange-500 text-white
                         shadow-lg shadow-yellow-500/30 hover:shadow-yellow-500/50
                         transition-all hover:scale-105 active:scale-95"
            >
              <Pause size={16} fill="currentColor" />
              暂停
            </button>
          )}
          <button
            onClick={handleReset}
            className="p-2.5 rounded-xl bg-slate-800 text-slate-300 border border-slate-600
                       hover:bg-slate-700 hover:text-white hover:border-cyan-500/50
                       transition-all active:scale-95"
            title="重置"
          >
            <RotateCcw size={18} />
          </button>
        </div>

        <div className="mt-3">
          <SliderInput
            label="求解速度"
            value={simulationSpeed}
            min={1}
            max={10}
            step={1}
            unit="x"
            onChange={setSimulationSpeed}
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {sections.map((section) => (
          <div
            key={section.id}
            className="bg-slate-800/40 rounded-xl border border-slate-700/50 overflow-hidden"
          >
            <button
              onClick={() => setExpandedSection(expandedSection === section.id ? null : section.id)}
              className="w-full flex items-center justify-between p-3 hover:bg-slate-700/30 transition-colors"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-slate-200">
                {section.icon}
                {section.title}
              </span>
              <div className={cn(
                "w-5 h-5 flex items-center justify-center rounded-full bg-slate-700/50 transition-all",
                expandedSection === section.id && "rotate-180 bg-cyan-500/30"
              )}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
            </button>
            {expandedSection === section.id && (
              <div className="p-3 pt-0 border-t border-slate-700/30">
                {section.content}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-slate-700/50 text-center">
        <div className="text-[10px] text-slate-500 font-mono">
          GPU-ACCELERATED FDM SOLVER
        </div>
      </div>
    </div>
  );
}
