import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MathUtils, PerspectiveCamera } from 'three';
import { Dick } from './Dick';
import { Hud } from './Hud';
import { Mailbox } from './Mailbox';
import { createMotion, placeAt, sendTo } from './motion';
import { NoteModal } from './NoteModal';
import { Room } from './Room';
import { useDogSync } from './useDogSync';
import { isStationId } from './world';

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

export function App() {
  const [motion] = useState(createMotion);
  const initializedRef = useRef(false);
  const { dogState, diary, connected } = useDogSync();
  const [noteOpen, setNoteOpen] = useState(false);
  const openNote = useCallback(() => setNoteOpen(true), []);
  const closeNote = useCallback(() => setNoteOpen(false), []);

  useEffect(() => {
    if (!dogState || !isStationId(dogState.location)) return;

    if (!initializedRef.current) {
      placeAt(motion, dogState.location, dogState.posture);
      initializedRef.current = true;
    } else if (motion.station !== dogState.location) {
      sendTo(motion, dogState.location);
    }
  }, [dogState, motion]);

  const posture = dogState?.posture ?? 'quadruped';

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
        <Mailbox onOpen={openNote} />
        <Dick motion={motion} mode={posture} />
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
      <Hud dogState={dogState} diary={diary} connected={connected} onLeaveNote={openNote} />
      {noteOpen && <NoteModal onClose={closeNote} />}
    </>
  );
}
