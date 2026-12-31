import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import { MathUtils, type Group } from 'three';
import { groundHeight, stepMotion, type Motion } from './motion';
import type { PostureMode } from './world';

const COAT = '#9a4f26';
const COAT_DARK = '#6b3218';
const TAN = '#dba066';
const BLACK = '#241a17';
const COLLAR = '#2f8f83';

const TORSO_LENGTH = 1.2;
const HIP_HEIGHT = 0.48;
const UPRIGHT_PITCH = MathUtils.degToRad(82);
const { lerp } = MathUtils;

type GroupRef = RefObject<Group | null>;

function useLeg() {
  return { joint: useRef<Group>(null), knee: useRef<Group>(null) };
}

type LegRefs = { joint: GroupRef; knee: GroupRef };

function poseLeg({ joint, knee }: LegRefs, swing: number, bend: number) {
  joint.current!.rotation.x = swing;
  knee.current!.rotation.x = bend;
}

function Leg({ refs, position }: { refs: LegRefs; position: [number, number, number] }) {
  return (
    <group ref={refs.joint} position={position}>
      <mesh castShadow position={[0, -0.1, 0]}>
        <capsuleGeometry args={[0.095, 0.14, 4, 10]} />
        <meshStandardMaterial color={COAT} flatShading />
      </mesh>
      <group ref={refs.knee} position={[0, -0.2, 0]}>
        <mesh castShadow position={[0, -0.09, 0]}>
          <capsuleGeometry args={[0.07, 0.12, 4, 10]} />
          <meshStandardMaterial color={TAN} flatShading />
        </mesh>
        <mesh castShadow position={[0, -0.18, 0.05]} scale={[1, 0.65, 1.4]}>
          <sphereGeometry args={[0.09, 10, 8]} />
          <meshStandardMaterial color={TAN} flatShading />
        </mesh>
      </group>
    </group>
  );
}

function Head({ refs }: { refs: { head: GroupRef; leftEar: GroupRef; rightEar: GroupRef } }) {
  return (
    <group ref={refs.head}>
      <mesh castShadow scale={[0.95, 0.95, 1.1]}>
        <sphereGeometry args={[0.23, 14, 10]} />
        <meshStandardMaterial color={COAT} flatShading />
      </mesh>
      <mesh castShadow position={[0, -0.06, 0.3]} rotation-x={Math.PI / 2}>
        <capsuleGeometry args={[0.105, 0.26, 4, 12]} />
        <meshStandardMaterial color={TAN} flatShading />
      </mesh>
      <mesh castShadow position={[0, -0.01, 0.54]}>
        <sphereGeometry args={[0.06, 10, 8]} />
        <meshStandardMaterial color={BLACK} roughness={0.3} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.115, 0.07, 0.2]}>
            <sphereGeometry args={[0.042, 12, 10]} />
            <meshStandardMaterial color={BLACK} roughness={0.2} />
          </mesh>
          <mesh position={[side * 0.122, 0.087, 0.237]}>
            <sphereGeometry args={[0.013, 8, 6]} />
            <meshBasicMaterial color="white" />
          </mesh>
          <mesh position={[side * 0.11, 0.145, 0.195]}>
            <sphereGeometry args={[0.03, 8, 6]} />
            <meshStandardMaterial color={TAN} flatShading />
          </mesh>
          <group ref={side < 0 ? refs.leftEar : refs.rightEar} position={[side * 0.19, 0.12, -0.03]}>
            <mesh castShadow position={[side * 0.03, -0.17, 0]} scale={[0.35, 1.25, 0.85]}>
              <sphereGeometry args={[0.16, 10, 8]} />
              <meshStandardMaterial color={COAT_DARK} flatShading />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

export function Dick({ motion, mode }: { motion: Motion; mode: PostureMode }) {
  const root = useRef<Group>(null);
  const hips = useRef<Group>(null);
  const lean = useRef<Group>(null);
  const torso = useRef<Group>(null);
  const tail = useRef<Group>(null);
  const neck = useRef<Group>(null);
  const head = useRef<Group>(null);
  const leftEar = useRef<Group>(null);
  const rightEar = useRef<Group>(null);
  const frontLeft = useLeg();
  const frontRight = useLeg();
  const hindLeft = useLeg();
  const hindRight = useLeg();

  useFrame(({ clock }, delta) => {
    stepMotion(motion, mode, Math.min(delta, 0.1));

    const time = clock.elapsedTime;
    const { upright, stride, gaitPhase: phase } = motion;
    const pitch = upright * UPRIGHT_PITCH;
    const bounce = Math.abs(Math.sin(phase)) * 0.035 * stride;
    const breath = Math.sin(time * 2.2) * 0.008;

    root.current!.position.set(motion.x, groundHeight(motion.x, motion.z), motion.z);
    root.current!.rotation.y = motion.heading;

    hips.current!.position.set(0, HIP_HEIGHT + bounce, lerp(-TORSO_LENGTH / 2, 0, upright));
    lean.current!.rotation.z =
      Math.sin(phase) * lerp(0.025, 0.13, upright) * stride + Math.sin(time * 1.7) * 0.025 * upright;
    torso.current!.rotation.x = -pitch + breath;

    // Diagonal pairs move together on all fours; hind legs alternate in both postures.
    const swing = lerp(0.55, 0.42, upright) * stride;
    const stepLeg = (leg: LegRefs, p: number) =>
      poseLeg(leg, Math.sin(p) * swing, Math.max(0, -Math.cos(p)) * 0.9 * stride);
    stepLeg(hindLeft, phase);
    stepLeg(hindRight, phase + Math.PI);

    const poseFrontLeg = (leg: LegRefs, p: number, gesture: number) =>
      poseLeg(
        leg,
        lerp(Math.sin(p) * swing, 0.15 + gesture * 0.3, upright),
        lerp(Math.max(0, -Math.cos(p)) * 0.9 * stride, 0.55 + gesture * 0.25, upright),
      );
    poseFrontLeg(frontLeft, phase + Math.PI, Math.sin(time * 3.1));
    poseFrontLeg(frontRight, phase, Math.sin(time * 2.3 + 1.4));

    // The neck rises from his back on all fours, but continues the spine when upright.
    neck.current!.position.set(0, lerp(0.12, -0.01, upright), TORSO_LENGTH + lerp(0.03, 0.2, upright));
    neck.current!.rotation.x = lerp(0.45, Math.PI / 2, upright);
    head.current!.position.set(0, lerp(0.3, -0.06, upright), TORSO_LENGTH + lerp(0.12, 0.46, upright));
    head.current!.rotation.set(
      pitch + Math.sin(time * 1.3) * 0.05 + Math.sin(phase * 2) * 0.03 * stride,
      Math.sin(time * 0.7) * 0.22 * (1 - stride),
      Math.sin(time * 0.9) * 0.06,
    );
    const flap = Math.abs(Math.sin(phase)) * 0.3 * stride + Math.sin(time * 1.8) * 0.03;
    leftEar.current!.rotation.z = -0.12 - flap;
    rightEar.current!.rotation.z = 0.12 + flap;

    tail.current!.rotation.y = Math.sin(time * 11) * 0.55;
  });

  return (
    <group ref={root}>
      <group ref={hips}>
        <Leg refs={hindLeft} position={[0.16, -0.06, 0]} />
        <Leg refs={hindRight} position={[-0.16, -0.06, 0]} />

        <group ref={tail} position={[0, 0.1, -0.17]}>
          <mesh castShadow position={[0, 0.15, -0.2]} rotation-x={-0.9}>
            <coneGeometry args={[0.055, 0.52, 8]} />
            <meshStandardMaterial color={COAT_DARK} flatShading />
          </mesh>
        </group>

        <group ref={lean}>
          <group ref={torso}>
            <mesh castShadow position={[0, 0, TORSO_LENGTH / 2]} rotation-x={Math.PI / 2}>
              <capsuleGeometry args={[0.24, TORSO_LENGTH, 6, 16]} />
              <meshStandardMaterial color={COAT} flatShading />
            </mesh>
            <mesh position={[0, -0.05, TORSO_LENGTH / 2 + 0.1]} rotation-x={Math.PI / 2}>
              <capsuleGeometry args={[0.2, TORSO_LENGTH - 0.2, 6, 16]} />
              <meshStandardMaterial color={TAN} flatShading />
            </mesh>
            <group ref={neck}>
              <mesh castShadow>
                <capsuleGeometry args={[0.15, 0.2, 4, 12]} />
                <meshStandardMaterial color={COAT} flatShading />
              </mesh>
              <mesh castShadow position={[0, 0.04, 0]} rotation-x={Math.PI / 2}>
                <torusGeometry args={[0.155, 0.032, 8, 20]} />
                <meshStandardMaterial color={COLLAR} />
              </mesh>
              <mesh castShadow position={[0, -0.03, 0.18]} rotation-x={Math.PI / 2}>
                <cylinderGeometry args={[0.05, 0.05, 0.015, 14]} />
                <meshStandardMaterial color="#f0c04a" metalness={0.4} roughness={0.35} />
              </mesh>
            </group>

            <Leg refs={frontLeft} position={[0.16, -0.06, TORSO_LENGTH - 0.05]} />
            <Leg refs={frontRight} position={[-0.16, -0.06, TORSO_LENGTH - 0.05]} />
            <Head refs={{ head, leftEar, rightEar }} />
          </group>
        </group>
      </group>
    </group>
  );
}
