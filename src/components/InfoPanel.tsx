import { useMemo } from 'react';
import { Thermometer, Gauge, Zap, Clock, Layers, Eye, Palette } from 'lucide-react';
import { useSimulationStore } from '../store/simulationStore';
import { COLOR_MAPS, type VisualizationSettings } from '../../shared/types';
import { cn } from '../lib/utils';

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit?: string;
  color?: string;
  trend?: 'up' | 'down' | 'stable';
}

function StatCard({ icon, label, value, unit, color = 'text-cyan-400', trend }: StatCardProps) {
  return (
    <div className="bg-slate-800/40 rounded-xl p-3 border border-slate-700/50">
      <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
        {icon}
        {label}
      </div>
      <div className="flex items-baseline gap-1">
        <span className={cn('text-xl font-bold font-mono', color)}>
          {value}
        </span>
        {unit && <span className="text-[10px] text-slate-500">{unit}</span>}
        {trend && (
          <span className={cn(
            'text-[10px] ml-auto',
            trend === 'up' ? 'text-red-400' : trend === 'down' ? 'text-blue-400' : 'text-slate-500'
          )}>
            {trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→'}
          </span>
        )}
      </div>
    </div>
  );
}

function Colorbar({ min, max, colormap }: { min: number; max: number; colormap: string }) {
  const colors = COLOR_MAPS[colormap as keyof typeof COLOR_MAPS] || COLOR_MAPS.turbo;

  const gradient = useMemo(() => {
    return colors.map((c, i) => {
      const percent = (i / (colors.length - 1)) * 100;
      return `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}) ${percent}%`;
    }).join(', ');
  }, [colors]);

  return (
    <div className="space-y-2">
      <div className="flex justify-between text-[10px] font-mono text-slate-400">
        <span>{min.toFixed(1)}°</span>
        <span>{((min + max) / 2).toFixed(1)}°</span>
        <span>{max.toFixed(1)}°</span>
      </div>
      <div
        className="h-3 rounded-full"
        style={{ background: `linear-gradient(to right, ${gradient})` }}
      />
    </div>
  );
}

function VisualizationSettingsPanel() {
  const { visualization, setVisualization } = useSimulationStore();

  const handleChange = <K extends keyof VisualizationSettings>(
    key: K,
    value: VisualizationSettings[K]
  ) => {
    setVisualization({ [key]: value });
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="flex items-center gap-1.5 text-xs text-slate-300 font-mono mb-2">
          <Palette size={12} />
          颜色映射
        </label>
        <div className="grid grid-cols-5 gap-1">
          {(['turbo', 'jet', 'viridis', 'plasma', 'inferno'] as const).map((map) => (
            <button
              key={map}
              onClick={() => handleChange('colormap', map)}
              className={cn(
                "h-8 rounded-lg transition-all",
                visualization.colormap === map
                  ? "ring-2 ring-cyan-400 ring-offset-2 ring-offset-slate-900 scale-110"
                  : "opacity-60 hover:opacity-100"
              )}
              style={{
                background: `linear-gradient(to right, ${COLOR_MAPS[map].map(
                  (c) => `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`
                ).join(', ')})`
              }}
              title={map}
            />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-xs">
          <label className="flex items-center gap-1.5 text-slate-300 font-mono">
            <Eye size={12} />
            透明度
          </label>
          <span className="text-cyan-400 font-mono">{(visualization.opacity * 100).toFixed(0)}%</span>
        </div>
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.05}
          value={visualization.opacity}
          onChange={(e) => handleChange('opacity', parseFloat(e.target.value))}
          className="w-full h-1.5 bg-slate-700/50 rounded-full appearance-none cursor-pointer
                     [&::-webkit-slider-thumb]:appearance-none
                     [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                     [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-cyan-400
                     [&::-webkit-slider-thumb]:cursor-pointer"
        />
      </div>

      <div className="space-y-2">
        <label className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-slate-300 font-mono">
            <Layers size={12} />
            显示边界框
          </span>
          <input
            type="checkbox"
            checked={visualization.showBoundingBox}
            onChange={(e) => handleChange('showBoundingBox', e.target.checked)}
            className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-cyan-500 focus:ring-cyan-500"
          />
        </label>
        <label className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-slate-300 font-mono">
            <Layers size={12} />
            显示坐标轴
          </span>
          <input
            type="checkbox"
            checked={visualization.showAxes}
            onChange={(e) => handleChange('showAxes', e.target.checked)}
            className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-cyan-500 focus:ring-cyan-500"
          />
        </label>
      </div>

      <div className="pt-2 border-t border-slate-700/50">
        <label className="flex items-center justify-between text-xs mb-2">
          <span className="flex items-center gap-1.5 text-slate-300 font-mono">
            <Layers size={12} />
            切片视图
          </span>
          <input
            type="checkbox"
            checked={visualization.sliceEnabled}
            onChange={(e) => handleChange('sliceEnabled', e.target.checked)}
            className="w-4 h-4 rounded border-slate-600 bg-slate-700 text-cyan-500 focus:ring-cyan-500"
          />
        </label>
        {visualization.sliceEnabled && (
          <div className="space-y-2 pl-2">
            <div className="flex gap-1">
              {(['x', 'y', 'z'] as const).map((axis) => (
                <button
                  key={axis}
                  onClick={() => handleChange('sliceAxis', axis)}
                  className={cn(
                    "flex-1 py-1 px-2 text-xs font-mono rounded-lg transition-all",
                    visualization.sliceAxis === axis
                      ? "bg-cyan-500/30 text-cyan-300 border border-cyan-500/50"
                      : "bg-slate-700/50 text-slate-400 border border-transparent hover:bg-slate-700"
                  )}
                >
                  {axis.toUpperCase()}
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={visualization.slicePosition}
              onChange={(e) => handleChange('slicePosition', parseFloat(e.target.value))}
              className="w-full h-1.5 bg-slate-700/50 rounded-full appearance-none cursor-pointer
                         [&::-webkit-slider-thumb]:appearance-none
                         [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                         [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-cyan-400"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function InfoPanel() {
  const { state, visualization, config } = useSimulationStore();

  const tempTrend = useMemo(() => {
    if (state.temperatureRange.max > state.temperatureRange.min + 50) return 'up' as const;
    if (state.temperatureRange.max < state.temperatureRange.min + 10) return 'stable' as const;
    return 'up' as const;
  }, [state.temperatureRange]);

  return (
    <div className="h-full flex flex-col bg-slate-900/80 backdrop-blur-xl border-l border-cyan-500/20">
      <div className="p-4 border-b border-cyan-500/20">
        <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
          <Gauge size={16} className="text-cyan-400" />
          实时监控
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
          <h3 className="text-xs font-mono text-slate-400 mb-3 flex items-center gap-1.5">
            <Thermometer size={12} />
            温度色阶
          </h3>
          <Colorbar
            min={state.temperatureRange.min}
            max={state.temperatureRange.max}
            colormap={visualization.colormap}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <StatCard
            icon={<Thermometer size={12} className="text-blue-400" />}
            label="最低温度"
            value={state.temperatureRange.min.toFixed(1)}
            unit="°C"
            color="text-blue-400"
            trend="stable"
          />
          <StatCard
            icon={<Thermometer size={12} className="text-red-400" />}
            label="最高温度"
            value={state.temperatureRange.max.toFixed(1)}
            unit="°C"
            color="text-red-400"
            trend={tempTrend}
          />
          <StatCard
            icon={<Thermometer size={12} className="text-yellow-400" />}
            label="平均温度"
            value={state.temperatureRange.avg.toFixed(1)}
            unit="°C"
            color="text-yellow-400"
          />
          <StatCard
            icon={<Clock size={12} className="text-green-400" />}
            label="模拟时间"
            value={state.currentTime.toFixed(3)}
            unit="s"
            color="text-green-400"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <StatCard
            icon={<Zap size={12} className="text-purple-400" />}
            label="迭代步数"
            value={state.currentStep.toLocaleString()}
            color="text-purple-400"
          />
          <StatCard
            icon={<Gauge size={12} className="text-cyan-400" />}
            label="帧率"
            value={state.fps.toFixed(0)}
            unit="FPS"
            color={state.fps > 50 ? 'text-green-400' : state.fps > 30 ? 'text-yellow-400' : 'text-red-400'}
          />
        </div>

        <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
          <h3 className="text-xs font-mono text-slate-400 mb-3 flex items-center gap-1.5">
            <Zap size={12} />
            性能指标
          </h3>
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">计算耗时</span>
              <span className="text-cyan-400 font-mono">{state.performanceMetrics.computeTimeMs.toFixed(2)} ms</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">计算性能</span>
              <span className="text-green-400 font-mono">{state.performanceMetrics.gflops.toFixed(2)} GFLOPS</span>
            </div>
            <div className="w-full bg-slate-700/50 rounded-full h-1.5 mt-2">
              <div
                className="bg-gradient-to-r from-cyan-500 to-green-500 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, (state.performanceMetrics.gflops / 50) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/50">
          <h3 className="text-xs font-mono text-slate-400 mb-3 flex items-center gap-1.5">
            <Gauge size={12} />
            配置信息
          </h3>
          <div className="space-y-1 text-[10px] font-mono">
            <div className="flex justify-between">
              <span className="text-slate-500">网格</span>
              <span className="text-slate-300">{config.gridSize.x}×{config.gridSize.y}×{config.gridSize.z}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">α系数</span>
              <span className="text-slate-300">{config.thermalConductivity.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">时间步长</span>
              <span className="text-slate-300">{config.timeStep.toFixed(4)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">边界条件</span>
              <span className="text-cyan-400">{config.boundaryCondition}</span>
            </div>
          </div>
        </div>

        <VisualizationSettingsPanel />
      </div>

      <div className="p-3 border-t border-slate-700/50">
        <div className={cn(
          "flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-mono",
          state.isRunning && !state.isPaused
            ? "bg-green-500/20 text-green-400 border border-green-500/30"
            : state.isPaused
              ? "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30"
              : "bg-slate-800/50 text-slate-500 border border-slate-700/50"
        )}>
          <span className={cn(
            "w-2 h-2 rounded-full",
            state.isRunning && !state.isPaused ? "bg-green-400 animate-pulse" : "bg-current"
          )} />
          {state.isRunning && !state.isPaused ? "求解中..." : state.isPaused ? "已暂停" : "待开始"}
        </div>
      </div>
    </div>
  );
}
