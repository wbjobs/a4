import { useEffect, useRef, useState } from 'react';
import { useSimulationStore } from '../store/simulationStore';
import { HeatConductionSolver } from '../utils/heatSolver';
import { AMRSolver } from '../utils/amrSolver';
import type { CheckpointData } from '../utils/checkpointStorage';
import Scene3D from '../components/Scene3D';
import ControlPanel from '../components/ControlPanel';
import InfoPanel from '../components/InfoPanel';
import HistoryBar from '../components/HistoryBar';
import { Play, RotateCcw, Save, Video, VideoOff, Pause, Layers, Database } from 'lucide-react';

export default function MainApp() {
  const {
    config,
    setSolver,
    setAMRSolver,
    updateFps,
    state,
    recording,
    updateRecordingState,
    checkForCheckpoint,
    loadCheckpoint,
    amr,
  } = useSimulationStore();
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const [showResumeDialog, setShowResumeDialog] = useState(false);
  const [pendingCheckpoint, setPendingCheckpoint] = useState<CheckpointData | null>(null);

  useEffect(() => {
    const newSolver = new HeatConductionSolver(config);
    const newAMRSolver = new AMRSolver(config);
    setSolver(newSolver);
    setAMRSolver(newAMRSolver);

    const initialData = newSolver.getStatistics();
    useSimulationStore.getState().updateTemperature({
      field: initialData.temperature,
      range: {
        min: initialData.minTemp,
        max: initialData.maxTemp,
        avg: initialData.avgTemp,
      },
    });

    checkForCheckpoint().then(() => {
      const { checkpoint } = useSimulationStore.getState();
      if (checkpoint.hasCheckpoint && checkpoint.lastCheckpoint) {
        setPendingCheckpoint(checkpoint.lastCheckpoint);
        setShowResumeDialog(true);
      }
    });

    return () => {
      newSolver.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let animationFrameId: number;
    let lastRecordingUpdate = 0;

    const measureFps = () => {
      frameCountRef.current++;
      const now = performance.now();

      if (now - lastTimeRef.current >= 1000) {
        updateFps(frameCountRef.current);
        frameCountRef.current = 0;
        lastTimeRef.current = now;
      }

      if (recording.isRecording && now - lastRecordingUpdate >= 500) {
        updateRecordingState();
        lastRecordingUpdate = now;
      }

      animationFrameId = requestAnimationFrame(measureFps);
    };

    animationFrameId = requestAnimationFrame(measureFps);
    return () => cancelAnimationFrame(animationFrameId);
  }, [updateFps, recording.isRecording, updateRecordingState]);

  const handleResume = async () => {
    if (pendingCheckpoint) {
      await loadCheckpoint();
    }
    setShowResumeDialog(false);
    setPendingCheckpoint(null);
  };

  const handleNewSimulation = () => {
    const { deleteCheckpoint, resetSimulation } = useSimulationStore.getState();
    deleteCheckpoint('current');
    resetSimulation();
    setShowResumeDialog(false);
    setPendingCheckpoint(null);
  };

  const formatTime = (ms: number): string => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950">
      {showResumeDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-800 border border-cyan-500/50 rounded-2xl p-6 max-w-md shadow-2xl shadow-cyan-500/20">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-full bg-cyan-500/20 flex items-center justify-center">
                <Database className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">检测到未完成的求解</h3>
                {pendingCheckpoint && (
                  <p className="text-sm text-slate-400">
                    上次保存: {new Date(pendingCheckpoint.updatedAt).toLocaleString()}
                    <br />
                    步数: {pendingCheckpoint.state.currentStep.toLocaleString()} | 时间: {pendingCheckpoint.state.currentTime.toFixed(3)}s
                  </p>
                )}
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleResume}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-white font-semibold rounded-xl transition-all"
              >
                <Play size={18} />
                继续求解
              </button>
              <button
                onClick={handleNewSimulation}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-slate-700 hover:bg-slate-600 text-white font-semibold rounded-xl transition-all"
              >
                <RotateCcw size={18} />
                重新开始
              </button>
            </div>
          </div>
        </div>
      )}

      {recording.isRecording && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-red-500/90 backdrop-blur-md px-6 py-3 rounded-full border border-red-400/50 flex items-center gap-4 shadow-lg shadow-red-500/30">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-white rounded-full animate-pulse" />
            <span className="text-white font-bold">录制中</span>
          </div>
          <div className="h-6 w-px bg-white/30" />
          <div className="text-white/90 text-sm font-mono">
            {formatTime(recording.elapsedTime)} | {formatSize(recording.recordedSize)}
          </div>
          {recording.isPaused ? (
            <button
              onClick={() => useSimulationStore.getState().resumeRecording()}
              className="p-1.5 bg-white/20 hover:bg-white/30 rounded-lg transition-colors"
              title="继续录制"
            >
              <Play size={16} className="text-white" />
            </button>
          ) : (
            <button
              onClick={() => useSimulationStore.getState().pauseRecording()}
              className="p-1.5 bg-white/20 hover:bg-white/30 rounded-lg transition-colors"
              title="暂停录制"
            >
              <Pause size={16} className="text-white" />
            </button>
          )}
          <button
            onClick={() => useSimulationStore.getState().stopRecording()}
            className="p-1.5 bg-white/20 hover:bg-white/30 rounded-lg transition-colors"
            title="停止并下载"
          >
            <VideoOff size={16} className="text-white" />
          </button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        <div className="w-80 flex-shrink-0 z-10">
          <ControlPanel />
        </div>

        <div className="flex-1 relative">
          <Scene3D className="w-full h-full" />

          {state.isRunning && !recording.isRecording && (
            <div className="absolute top-4 left-4 bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-xl border border-cyan-500/30">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                <span className="text-cyan-400 font-mono text-sm">
                  STEP {state.currentStep.toLocaleString()} | t = {state.currentTime.toFixed(4)}s
                </span>
                {amr.enabled && (
                  <>
                    <div className="w-px h-4 bg-slate-600" />
                    <div className="flex items-center gap-1">
                      <Layers size={12} className="text-purple-400" />
                      <span className="text-purple-400 font-mono text-xs">
                        AMR: {amr.refinedBlocks.length} 细化块
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="absolute top-4 right-4 flex gap-2">
            {!recording.isRecording && (
              <>
                <button
                  onClick={() => useSimulationStore.getState().saveCheckpoint()}
                  className="bg-slate-900/80 backdrop-blur-md p-2 rounded-xl border border-slate-700/50 hover:border-cyan-500/50 hover:bg-slate-800/80 transition-all"
                  title="保存检查点"
                >
                  <Save size={16} className="text-cyan-400" />
                </button>
                <button
                  onClick={() => {
                    const canvas = document.querySelector('canvas');
                    if (canvas) {
                      useSimulationStore.getState().startRecording(canvas);
                    }
                  }}
                  className="bg-slate-900/80 backdrop-blur-md p-2 rounded-xl border border-slate-700/50 hover:border-red-500/50 hover:bg-slate-800/80 transition-all"
                  title="开始录屏"
                >
                  <Video size={16} className="text-red-400" />
                </button>
              </>
            )}
            <div className="bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-xl border border-slate-700/50">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-slate-400">FPS</span>
                <span className={
                  state.fps > 50 ? 'text-green-400' : state.fps > 30 ? 'text-yellow-400' : 'text-red-400'
                }>
                  {state.fps.toFixed(0)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="w-72 flex-shrink-0 z-10">
          <InfoPanel />
        </div>
      </div>

      <div className="h-44 flex-shrink-0 z-10">
        <HistoryBar />
      </div>
    </div>
  );
}
