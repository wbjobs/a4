import { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Line, Html } from '@react-three/drei';
import { EffectComposer, Bloom, ChromaticAberration, Noise } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useSimulationStore } from '../store/simulationStore';
import { COLOR_MAPS } from '../../shared/types';
import { temperatureToColor } from '../utils/heatSolver';
import type { VisualizationSettings } from '../../shared/types';

interface TemperatureFieldProps {
  data: Float32Array | null;
  nx: number;
  ny: number;
  nz: number;
  minTemp: number;
  maxTemp: number;
  settings: VisualizationSettings;
}

function TemperatureField({
  data,
  nx,
  ny,
  nz,
  minTemp,
  maxTemp,
  settings,
}: TemperatureFieldProps) {
  const instancedMeshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const colormap = COLOR_MAPS[settings.colormap] || COLOR_MAPS.turbo;

  const positions = useMemo(() => {
    const pos: [number, number, number][] = [];
    const scale = 2;
    const halfX = (nx - 1) / 2;
    const halfY = (ny - 1) / 2;
    const halfZ = (nz - 1) / 2;

    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          const skipBy = Math.max(1, Math.floor((nx * ny * nz) / 5000));
          const idx = i * ny * nz + j * nz + k;
          if (idx % skipBy !== 0 && idx !== 0) continue;

          pos.push([
            ((i - halfX) / halfX) * scale,
            ((j - halfY) / halfY) * scale,
            ((k - halfZ) / halfZ) * scale,
          ]);
        }
      }
    }
    return pos;
  }, [nx, ny, nz]);

  const dataIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          const skipBy = Math.max(1, Math.floor((nx * ny * nz) / 5000));
          const idx = i * ny * nz + j * nz + k;
          if (idx % skipBy !== 0 && idx !== 0) continue;
          indices.push(idx);
        }
      }
    }
    return indices;
  }, [nx, ny, nz]);

  useFrame(() => {
    if (!instancedMeshRef.current || !data) return;

    for (let idx = 0; idx < positions.length; idx++) {
      const dataIdx = dataIndices[idx];
      const temp = data[dataIdx] ?? 0;

      const [r, g, b] = temperatureToColor(temp, minTemp, maxTemp, colormap);
      color.setRGB(r, g, b);

      const [x, y, z] = positions[idx];

      if (settings.sliceEnabled) {
        const axis = settings.sliceAxis;
        const pos = axis === 'x' ? x : axis === 'y' ? y : z;
        const slicePos = (settings.slicePosition - 0.5) * 2;
        const threshold = 0.1;
        if (Math.abs(pos - slicePos) > threshold) {
          dummy.scale.setScalar(0);
        } else {
          const normalized = (temp - minTemp) / Math.max(1, maxTemp - minTemp);
          dummy.scale.setScalar(0.03 + normalized * 0.05);
        }
      } else {
        const normalized = (temp - minTemp) / Math.max(1, maxTemp - minTemp);
        dummy.scale.setScalar(0.025 + normalized * 0.045);
      }

      if (settings.isoSurfaceEnabled && !settings.sliceEnabled) {
        const normalized = (temp - minTemp) / Math.max(1, maxTemp - minTemp);
        const isoValue = (settings.isoSurfaceValue - minTemp) / Math.max(1, maxTemp - minTemp);
        if (Math.abs(normalized - isoValue) > 0.08) {
          dummy.scale.setScalar(0);
        }
      }

      dummy.position.set(x, y, z);
      dummy.updateMatrix();

      instancedMeshRef.current.setMatrixAt(idx, dummy.matrix);
      instancedMeshRef.current.setColorAt(idx, color);
    }

    instancedMeshRef.current.instanceMatrix.needsUpdate = true;
    if (instancedMeshRef.current.instanceColor) {
      instancedMeshRef.current.instanceColor.needsUpdate = true;
    }
  });

  const instanceCount = positions.length;

  return (
    <instancedMesh
      ref={instancedMeshRef}
      args={[undefined, undefined, instanceCount]}
    >
      <sphereGeometry args={[1, 8, 8]} />
      <meshStandardMaterial
        transparent
        opacity={settings.opacity}
        emissiveIntensity={0.5}
        roughness={0.2}
        metalness={0.8}
      />
    </instancedMesh>
  );
}

function BoundingBox({ visible }: { visible: boolean }) {
  if (!visible) return null;

  const size = 2.1;
  const half = size / 2;

  const points: [number, number, number][] = [
    [-half, -half, -half], [half, -half, -half],
    [half, -half, -half], [half, half, -half],
    [half, half, -half], [-half, half, -half],
    [-half, half, -half], [-half, -half, -half],

    [-half, -half, half], [half, -half, half],
    [half, -half, half], [half, half, half],
    [half, half, half], [-half, half, half],
    [-half, half, half], [-half, -half, half],

    [-half, -half, -half], [-half, -half, half],
    [half, -half, -half], [half, -half, half],
    [half, half, -half], [half, half, half],
    [-half, half, -half], [-half, half, half],
  ];

  return (
    <group>
      {points.map((p, i) => (
        <Line
          key={i}
          points={[p.slice(0, 3) as [number, number, number]]}
          color="#22D3EE"
          lineWidth={1}
          transparent
          opacity={0.6}
        />
      ))}
      {[
        [[half, -half, -half], 'X'],
        [[-half, half, -half], 'Y'],
        [[-half, -half, half], 'Z'],
      ].map(([pos, label], i) => (
        <Html
          key={i}
          position={pos as [number, number, number]}
          center
          distanceFactor={10}
        >
          <div className="text-cyan-400 font-bold text-xs font-mono bg-slate-900/80 px-2 py-1 rounded">
            {label}
          </div>
        </Html>
      ))}
    </group>
  );
}

function AxesHelper({ visible }: { visible: boolean }) {
  if (!visible) return null;

  const length = 1.2;
  return (
    <group>
      <Line points={[[0, 0, 0], [length, 0, 0]]} color="#ef4444" lineWidth={2} />
      <Line points={[[0, 0, 0], [0, length, 0]]} color="#22c55e" lineWidth={2} />
      <Line points={[[0, 0, 0], [0, 0, length]]} color="#3b82f6" lineWidth={2} />
    </group>
  );
}

function SlicePlane({ settings }: { settings: VisualizationSettings }) {
  if (!settings.sliceEnabled) return null;

  const size = 2.2;
  const pos = (settings.slicePosition - 0.5) * 2;

  let position: [number, number, number] = [0, 0, 0];
  let rotation: [number, number, number] = [0, 0, 0];

  if (settings.sliceAxis === 'x') {
    position = [pos, 0, 0];
    rotation = [0, Math.PI / 2, 0];
  } else if (settings.sliceAxis === 'y') {
    position = [0, pos, 0];
    rotation = [Math.PI / 2, 0, 0];
  } else {
    position = [0, 0, pos];
    rotation = [0, 0, 0];
  }

  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial
        color="#22D3EE"
        transparent
        opacity={0.15}
        side={THREE.DoubleSide}
      />
      <meshBasicMaterial
        color="#22D3EE"
        wireframe
        transparent
        opacity={0.3}
      />
    </mesh>
  );
}

function SceneContent() {
  const { config, state, visualization } = useSimulationStore();

  return (
    <>
      <ambientLight intensity={0.3} />
      <pointLight position={[5, 5, 5]} intensity={1} color="#ff6b6b" />
      <pointLight position={[-5, -5, 5]} intensity={0.6} color="#4ecdc4" />
      <pointLight position={[5, -5, -5]} intensity={0.4} color="#ffe66d" />
      <pointLight position={[-5, 5, -5]} intensity={0.4} color="#95e1d3" />
      <directionalLight position={[3, 5, 3]} intensity={0.8} castShadow />

      <Stars radius={100} depth={50} count={3000} factor={4} saturation={0} fade speed={0.5} />

      <TemperatureField
        data={state.temperatureField}
        nx={config.gridSize.x}
        ny={config.gridSize.y}
        nz={config.gridSize.z}
        minTemp={state.temperatureRange.min}
        maxTemp={state.temperatureRange.max}
        settings={visualization}
      />

      <BoundingBox visible={visualization.showBoundingBox} />
      <AxesHelper visible={visualization.showAxes} />
      <SlicePlane settings={visualization} />

      <EffectComposer>
        <Bloom
          intensity={0.8}
          luminanceThreshold={0.4}
          luminanceSmoothing={0.9}
          mipmapBlur
        />
        <ChromaticAberration 
          offset={new THREE.Vector2(0.0008, 0.0008)}
          radialModulation={false}
          modulationOffset={0}
        />
        <Noise opacity={0.03} />
      </EffectComposer>

      <OrbitControls
        enableDamping
        dampingFactor={0.05}
        minDistance={3}
        maxDistance={15}
        makeDefault
      />
    </>
  );
}

interface Scene3DProps {
  className?: string;
}

export default function Scene3D({ className }: Scene3DProps) {
  return (
    <Canvas
      className={className}
      camera={{ position: [5, 5, 8], fov: 50 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      dpr={[1, 2]}
    >
      <color attach="background" args={['#0F172A']} />
      <fog attach="fog" args={['#0F172A', 10, 30]} />
      <SceneContent />
    </Canvas>
  );
}
