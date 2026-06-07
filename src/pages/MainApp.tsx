import { useEffect, useRef } from 'react';
import { useSimulationStore } from '../store/simulationStore';
import { HeatConductionSolver } from '../utils/heatSolver';
import Scene3D from '../components/Scene3D';
import ControlPanel from '../components/ControlPanel';
import InfoPanel from '../components/InfoPanel';
import HistoryBar from '../components/HistoryBar';

export default function MainApp() {
  const { config, solver, setSolver, updateFps, state } = useSimulationStore();
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());

  useEffect(() => {
    const newSolver = new HeatConductionSolver(config);
    setSolver(newSolver);

    const initialData = newSolver.getStatistics();
    useSimulationStore.getState().updateTemperature({
      field: initialData.temperature,
      range: {
        min: initialData.minTemp,
        max: initialData.maxTemp,
        avg: initialData.avgTemp,
      },
    });

    return () => {
      newSolver.destroy();
    };
  }, []);

  useEffect(() => {
    let animationFrameId: number;

    const measureFps = () => {
      frameCountRef.current++;
      const now = performance.now();

      if (now - lastTimeRef.current >= 1000) {
        updateFps(frameCountRef.current);
        frameCountRef.current = 0;
        lastTimeRef.current = now;
      }

      animationFrameId = requestAnimationFrame(measureFps);
    };

    animationFrameId = requestAnimationFrame(measureFps);
    return () => cancelAnimationFrame(animationFrameId);
  }, [updateFps]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950">
      <div className="flex-1 flex overflow-hidden">
        <div className="w-80 flex-shrink-0 z-10">
          <ControlPanel />
        </div>

        <div className="flex-1 relative">
          <Scene3D className="w-full h-full" />

          {state.isRunning && (
            <div className="absolute top-4 left-4 bg-slate-900/80 backdrop-blur-md px-4 py-2 rounded-xl border border-cyan-500/30">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
                <span className="text-cyan-400 font-mono text-sm">
                  STEP {state.currentStep.toLocaleString()} | t = {state.currentTime.toFixed(4)}s
                </span>
              </div>
            </div>
          )}

          <div className="absolute top-4 right-4 bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-xl border border-slate-700/50">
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
