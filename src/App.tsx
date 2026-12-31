import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useState } from 'react';
import { MathUtils, PerspectiveCamera } from 'three';
import { Dick } from './Dick';
import { createMotion, sendTo, type Motion } from './motion';
import { Room } from './Room';
import { STATION_IDS, type PostureMode, type StationId } from './world';

const POSTURE_MODES: PostureMode[] = ['auto', 'quadruped', 'biped'];

function describe({ station, arrived, posture }: Motion) {
  const activity = !station ? 'idle' : arrived ? `at ${station}` : `walking to ${station}`;
  return `${activity} · ${posture}`;
}

const CAMERA_FOV = 42;
const MIN_ROOM_ASPECT = 1.35;

/** Widens the vertical FOV on narrow screens so the full room width stays in view. */
function FitRoomWidth() {
  const camera = useThree((state) => state.camera);
  const aspect = useThree((state) => state.size.width / state.size.height);

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const halfHeight = Math.tan(MathUtils.degToRad(CAMERA_FOV / 2));
    const widen = Math.max(1, MIN_ROOM_ASPECT / aspect);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(halfHeight * widen));
    camera.updateProjectionMatrix();
  }, [camera, aspect]);

  return null;
}

function StatusReporter({ motion, onChange }: { motion: Motion; onChange: (s: string) => void }) {
  useFrame(() => onChange(describe(motion)));
  return null;
}

export function App() {
  const [motion] = useState(createMotion);
  const [target, setTarget] = useState<StationId | null>(null);
  const [mode, setMode] = useState<PostureMode>('auto');
  const [status, setStatus] = useState(() => describe(motion));

  return (
    <>
      <Canvas shadows dpr={[1, 2]} camera={{ position: [2.6, 4.6, 9.2], fov: CAMERA_FOV }}>
        <color attach="background" args={['#f6dfc3']} />
        <hemisphereLight args={['#fff4e0', '#b07a50', 1.5]} />
        <directionalLight
          castShadow
          position={[4, 7, 5]}
          intensity={2}
          color="#ffe3bd"
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.03}
          shadow-camera-left={-7}
          shadow-camera-right={7}
          shadow-camera-top={7}
          shadow-camera-bottom={-7}
        />
        <FitRoomWidth />
        <Room />
        <Dick motion={motion} mode={mode} />
        <StatusReporter motion={motion} onChange={setStatus} />
        <OrbitControls
          makeDefault
          target={[-0.3, 1.1, -0.6]}
          enablePan={false}
          minDistance={4}
          maxDistance={14}
          minPolarAngle={0.5}
          maxPolarAngle={1.5}
          minAzimuthAngle={-0.5}
          maxAzimuthAngle={1.3}
        />
      </Canvas>

      <h1>Dick's World</h1>
      <section className="debug" aria-label="Debug controls">
        <div role="group" aria-label="Walk to">
          <span>Walk to</span>
          {STATION_IDS.map((id) => (
            <button
              key={id}
              aria-pressed={target === id}
              onClick={() => {
                sendTo(motion, id);
                setTarget(id);
              }}
            >
              {id}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Posture">
          <span>Posture</span>
          {POSTURE_MODES.map((option) => (
            <button key={option} aria-pressed={mode === option} onClick={() => setMode(option)}>
              {option}
            </button>
          ))}
        </div>
        <output>{status}</output>
      </section>
    </>
  );
}
