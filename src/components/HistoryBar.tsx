import { useEffect, useCallback } from 'react';
import { History, Play, Trash2, Clock, Thermometer } from 'lucide-react';
import { useSimulationStore } from '../store/simulationStore';
import { api } from '../services/api';
import type { SimulationRecord } from '../../shared/types';
import { cn } from '../lib/utils';

interface HistoryCardProps {
  record: SimulationRecord;
  isActive: boolean;
  onLoad: () => void;
  onDelete: () => void;
}

function HistoryCard({ record, isActive, onLoad, onDelete }: HistoryCardProps) {
  const date = new Date(record.startTime);
  const timeStr = date.toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const statusColors = {
    running: 'bg-green-500/30 text-green-400 border-green-500/30',
    completed: 'bg-blue-500/30 text-blue-400 border-blue-500/30',
    paused: 'bg-yellow-500/30 text-yellow-400 border-yellow-500/30',
    error: 'bg-red-500/30 text-red-400 border-red-500/30',
  };

  return (
    <div
      className={cn(
        "flex-shrink-0 w-72 bg-slate-800/60 backdrop-blur-xl rounded-xl border overflow-hidden transition-all duration-300",
        isActive
          ? "border-cyan-400/60 shadow-lg shadow-cyan-500/20 scale-105"
          : "border-slate-700/50 hover:border-slate-600 hover:scale-102"
      )}
    >
      <div className="p-3 border-b border-slate-700/50">
        <div className="flex items-start justify-between">
          <div>
            <h4 className="text-sm font-medium text-slate-200 truncate max-w-[150px]">
              {record.config.name || '未命名模拟'}
            </h4>
            <div className="flex items-center gap-1 mt-1 text-[10px] text-slate-500 font-mono">
              <Clock size={10} />
              {timeStr}
            </div>
          </div>
          <span className={cn(
            "px-2 py-0.5 rounded-full text-[10px] font-mono border",
            statusColors[record.status as keyof typeof statusColors] || statusColors.completed
          )}>
            {record.status}
          </span>
        </div>
      </div>

      <div className="p-3 space-y-2">
        <div className="grid grid-cols-3 gap-1 text-[10px] font-mono">
          <div className="bg-slate-700/30 rounded-lg p-1.5 text-center">
            <div className="text-blue-400">{record.finalTemperatureRange.min.toFixed(0)}°</div>
            <div className="text-slate-500 text-[8px]">最低</div>
          </div>
          <div className="bg-slate-700/30 rounded-lg p-1.5 text-center">
            <div className="text-red-400">{record.finalTemperatureRange.max.toFixed(0)}°</div>
            <div className="text-slate-500 text-[8px]">最高</div>
          </div>
          <div className="bg-slate-700/30 rounded-lg p-1.5 text-center">
            <div className="text-yellow-400">{record.finalTemperatureRange.avg.toFixed(0)}°</div>
            <div className="text-slate-500 text-[8px]">平均</div>
          </div>
        </div>

        <div className="text-[9px] font-mono text-slate-500 bg-slate-700/30 rounded-lg p-2 truncate">
          f = {record.config.sourceFunction}
        </div>

        <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
          <span className="flex items-center gap-1">
            <Thermometer size={10} />
            {record.config.gridSize.x}×{record.config.gridSize.y}×{record.config.gridSize.z}
          </span>
          <span>{record.totalSteps.toLocaleString()} 步</span>
        </div>
      </div>

      <div className="px-3 pb-3 flex gap-2">
        <button
          onClick={onLoad}
          className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-medium
                     bg-cyan-500/20 text-cyan-400 border border-cyan-500/30
                     hover:bg-cyan-500/30 transition-all active:scale-95"
        >
          <Play size={12} />
          加载
        </button>
        <button
          onClick={onDelete}
          className="p-1.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20
                     hover:bg-red-500/20 transition-all active:scale-95"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

export default function HistoryBar() {
  const {
    history,
    currentRecordId,
    setHistory,
    setConfig,
    setCurrentRecordId,
    resetSimulation,
    solver,
    setSolver,
  } = useSimulationStore();

  const loadHistory = useCallback(async () => {
    try {
      const result = await api.getSimulationHistory({ pageSize: 20 });
      setHistory(result.items);
    } catch {
      // ignore
    }
  }, [setHistory]);

  useEffect(() => {
    loadHistory();
    const interval = setInterval(loadHistory, 30000);
    return () => clearInterval(interval);
  }, [loadHistory]);

  const handleLoad = useCallback((record: SimulationRecord) => {
    setConfig(record.config);
    setCurrentRecordId(record.id);
    resetSimulation();

    if (solver) {
      solver.destroy();
    }

    const { HeatConductionSolver } = require('../utils/heatSolver');
    const newSolver = new HeatConductionSolver(record.config);
    setSolver(newSolver);
  }, [setConfig, setCurrentRecordId, resetSimulation, solver, setSolver]);

  const handleDelete = useCallback(async (id: string) => {
    try {
      await api.deleteSimulationRecord(id);
      setHistory(history.filter((h) => h.id !== id));
      if (currentRecordId === id) {
        setCurrentRecordId(null);
      }
    } catch {
      // ignore
    }
  }, [history, currentRecordId, setHistory, setCurrentRecordId]);

  return (
    <div className="h-full flex flex-col bg-slate-900/80 backdrop-blur-xl border-t border-cyan-500/20">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-700/50">
        <h3 className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <History size={14} className="text-cyan-400" />
          求解历史
        </h3>
        <span className="text-[10px] text-slate-500 font-mono">
          {history.length} 条记录
        </span>
      </div>

      <div className="flex-1 overflow-x-auto overflow-y-hidden">
        <div className="flex gap-3 p-3 h-full items-start">
          {history.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-slate-500 text-sm font-mono">
              <div className="text-center">
                <History size={32} className="mx-auto mb-2 opacity-30" />
                <div>暂无求解记录</div>
                <div className="text-xs text-slate-600 mt-1">开始一次新的求解以生成记录</div>
              </div>
            </div>
          ) : (
            history.map((record) => (
              <HistoryCard
                key={record.id}
                record={record}
                isActive={currentRecordId === record.id}
                onLoad={() => handleLoad(record)}
                onDelete={() => handleDelete(record.id)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
