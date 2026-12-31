import { RoundedBox } from '@react-three/drei';
import type { ReactNode } from 'react';
import type { LightingState } from './lighting';
import { BED, BED_HEADING } from './world';

type Vec3 = [number, number, number];

const WINDOW_STARS: readonly { pos: [number, number]; radius: number }[] = [
  { pos: [-0.72, 0.68], radius: 0.022 },
  { pos: [-0.4, 0.42], radius: 0.018 },
  { pos: [-0.18, 0.75], radius: 0.024 },
  { pos: [0.16, 0.52], radius: 0.018 },
  { pos: [0.46, 0.72], radius: 0.022 },
  { pos: [0.76, 0.36], radius: 0.02 },
  { pos: [-0.62, 0.14], radius: 0.016 },
  { pos: [0.34, 0.18], radius: 0.016 },
  { pos: [-0.04, 0.28], radius: 0.018 },
];

const WOOD = '#a86f43';
const WOOD_DARK = '#7a4a2c';
const WALL = '#e9c9a6';
const TRIM = '#fff3df';

function Box({
  size,
  position,
  color,
  rotationY = 0,
}: {
  size: Vec3;
  position: Vec3;
  color: string;
  rotationY?: number;
}) {
  return (
    <mesh castShadow receiveShadow position={position} rotation-y={rotationY}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

function Shell() {
  return (
    <>
      {Array.from({ length: 10 }, (_, i) => (
        <Box
          key={i}
          size={[0.98, 0.2, 8]}
          position={[i - 4.5, -0.1, 0]}
          color={i % 2 ? '#c08a5a' : '#b88152'}
        />
      ))}
      <Box size={[0.2, 4.4, 8]} position={[-5.1, 2.1, 0]} color="#dfb893" />
      {/* Back wall, built around the window opening. */}
      <Box size={[5, 4.4, 0.2]} position={[-2.5, 2.1, -4.1]} color={WALL} />
      <Box size={[3, 4.4, 0.2]} position={[3.5, 2.1, -4.1]} color={WALL} />
      <Box size={[2, 1.3, 0.2]} position={[1, 0.55, -4.1]} color={WALL} />
      <Box size={[2, 1.2, 0.2]} position={[1, 3.7, -4.1]} color={WALL} />
      <Box size={[10, 0.22, 0.06]} position={[0, 0.11, -3.97]} color={TRIM} />
      <Box size={[0.06, 0.22, 8]} position={[-4.97, 0.11, 0]} color={TRIM} />
    </>
  );
}

function Window({ lighting }: { lighting: LightingState }) {
  return (
    <group name="window" position={[1, 2.15, -4]}>
      <mesh position={[0, 0, -0.6]}>
        <planeGeometry args={[4, 3.4]} />
        <meshBasicMaterial color={lighting.windowSky} />
      </mesh>
      {lighting.starOpacity > 0.01 &&
        WINDOW_STARS.map(({ pos, radius }, index) => (
          <mesh key={index} position={[pos[0], pos[1], -0.57]}>
            <circleGeometry args={[radius, 8]} />
            <meshBasicMaterial color="#f4f6ff" transparent opacity={lighting.starOpacity} />
          </mesh>
        ))}
      {lighting.sunVisible && lighting.sunOpacity > 0.01 && (
        <mesh position={lighting.sunPosition}>
          <circleGeometry args={[0.2, 20]} />
          <meshBasicMaterial color={lighting.sunColor} transparent opacity={lighting.sunOpacity} />
        </mesh>
      )}
      {lighting.moonVisible && lighting.moonOpacity > 0.01 && (
        <group position={lighting.moonPosition}>
          <mesh>
            <circleGeometry args={[0.17, 20]} />
            <meshBasicMaterial color="#eef3ff" transparent opacity={lighting.moonOpacity} />
          </mesh>
          <mesh position={[0.055, 0.04, 0.005]}>
            <circleGeometry args={[0.145, 20]} />
            <meshBasicMaterial color={lighting.windowSky} transparent opacity={lighting.moonOpacity} />
          </mesh>
        </group>
      )}
      <mesh position={[-0.6, -1.25, -0.5]}>
        <circleGeometry args={[0.95, 24]} />
        <meshBasicMaterial color={lighting.hillBack} />
      </mesh>
      <mesh position={[0.8, -1.4, -0.45]}>
        <circleGeometry args={[0.95, 24]} />
        <meshBasicMaterial color={lighting.hillFront} />
      </mesh>
      <Box size={[2.24, 0.12, 0.16]} position={[0, 1, 0]} color={TRIM} />
      <Box size={[2.4, 0.12, 0.34]} position={[0, -1, 0.08]} color={TRIM} />
      {[-1.06, 0, 1.06].map((x) => (
        <Box key={x} size={[x ? 0.12 : 0.06, 2, 0.12]} position={[x, 0, 0]} color={TRIM} />
      ))}
      <Box size={[2, 0.06, 0.1]} position={[0, 0.1, 0]} color={TRIM} />
      <Box size={[3.3, 0.06, 0.06]} position={[0, 1.25, 0.16]} color={WOOD_DARK} />
      {[-1.35, 1.35].map((x) => (
        <Box key={x} size={[0.5, 2.5, 0.1]} position={[x, 0, 0.14]} color="#c9604a" />
      ))}
    </group>
  );
}

function Desk({ lighting }: { lighting: LightingState }) {
  return (
    <group name="desk" position={[-4.3, 0, -0.6]}>
      <Box size={[1.1, 0.1, 2.3]} position={[0, 0.75, 0]} color={WOOD} />
      {[-0.45, 0.45].flatMap((x) =>
        [-1.03, 1.03].map((z) => (
          <Box key={`${x}${z}`} size={[0.1, 0.7, 0.1]} position={[x, 0.35, z]} color={WOOD_DARK} />
        )),
      )}
      <Box size={[0.5, 0.03, 0.75]} position={[0.12, 0.815, 0]} color="#f7efdc" rotationY={0.12} />
      <Box size={[0.05, 0.03, 0.4]} position={[0.2, 0.845, 0.1]} color="#e0a02f" rotationY={0.7} />
      <mesh castShadow position={[0.15, 0.9, 0.75]}>
        <cylinderGeometry args={[0.09, 0.08, 0.2, 14]} />
        <meshStandardMaterial color="#2f8f83" />
      </mesh>
      <group position={[-0.25, 0.8, -0.8]}>
        <mesh castShadow position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.16, 0.18, 0.06, 16]} />
          <meshStandardMaterial color={WOOD_DARK} />
        </mesh>
        <mesh castShadow position={[0, 0.3, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.5, 8]} />
          <meshStandardMaterial color={WOOD_DARK} />
        </mesh>
        <mesh position={[0, 0.62, 0]}>
          <coneGeometry args={[0.26, 0.3, 16, 1, true]} />
          <meshStandardMaterial
            color="#ffd98a"
            emissive="#ffb545"
            emissiveIntensity={lighting.lampEmissiveIntensity}
            side={2}
          />
        </mesh>
        <pointLight
          position={[0.1, 0.5, 0]}
          color="#ffc37a"
          intensity={lighting.lampIntensity}
          distance={lighting.lampDistance}
        />
      </group>
    </group>
  );
}

function Bed() {
  const arc = Math.PI * 1.1;
  const bolsterRadius = BED.radius - 0.05;
  return (
    <group name="bed" position={[BED.center[0], 0, BED.center[1]]} rotation-y={BED_HEADING}>
      <mesh castShadow receiveShadow position={[0, BED.height / 2, 0]}>
        <cylinderGeometry args={[BED.radius - 0.08, BED.radius, BED.height, 28]} />
        <meshStandardMaterial color="#f3dcb8" flatShading />
      </mesh>
      {/* The bolster wraps the back and leaves +Z open for Dick to walk in. */}
      <group rotation-y={(Math.PI - arc) / 2} position={[0, 0.22, 0]}>
        <mesh castShadow receiveShadow rotation-x={-Math.PI / 2}>
          <torusGeometry args={[bolsterRadius, 0.2, 10, 28, arc]} />
          <meshStandardMaterial color="#4f7d8c" flatShading />
        </mesh>
        {[0, arc].map((angle) => (
          <mesh
            key={angle}
            castShadow
            position={[Math.cos(angle) * bolsterRadius, 0, -Math.sin(angle) * bolsterRadius]}
          >
            <sphereGeometry args={[0.2, 12, 10]} />
            <meshStandardMaterial color="#4f7d8c" flatShading />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Rug() {
  return (
    <group name="rug" position={[-1, 0, 0.7]} scale={[1.3, 1, 1]}>
      {[
        [1.7, '#b5493a'],
        [1.45, '#f1d6a8'],
        [1.25, '#c9604a'],
        [0.6, '#f1d6a8'],
      ].map(([radius, color], i) => (
        <mesh key={radius} receiveShadow position={[0, 0.006 + i * 0.006, 0]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[radius as number, 40]} />
          <meshStandardMaterial color={color} />
        </mesh>
      ))}
    </group>
  );
}

/** Pass a plane as `children` to hang brand art; the opening is 1.2 x 1.6. */
function PosterFrame({ children }: { children?: ReactNode }) {
  return (
    <group name="poster" position={[-2.3, 2.5, -3.97]}>
      <Box size={[1.4, 1.8, 0.06]} position={[0, 0, 0]} color={WOOD_DARK} />
      <mesh receiveShadow position={[0, 0, 0.035]}>
        <planeGeometry args={[1.2, 1.6]} />
        <meshStandardMaterial color="#f4e6cd" />
      </mesh>
      <group position={[0, 0, 0.04]}>{children}</group>
    </group>
  );
}

function Plant() {
  return (
    <group position={[4.2, 0, -3.2]}>
      <mesh castShadow position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.36, 0.26, 0.6, 10]} />
        <meshStandardMaterial color="#d27a4c" flatShading />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <group key={i} rotation-y={(i * Math.PI * 2) / 5} position={[0, 0.6, 0]}>
          <mesh castShadow position={[0, 0.5, 0.25]} rotation-x={0.45} scale={[0.5, 1, 0.2]}>
            <icosahedronGeometry args={[0.6, 0]} />
            <meshStandardMaterial color={i % 2 ? '#4f8a56' : '#629d62'} flatShading />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function Room({ lighting }: { lighting: LightingState }) {
  return (
    <>
      <Shell />
      <Window lighting={lighting} />
      <Desk lighting={lighting} />
      <Bed />
      <Rug />
      <PosterFrame />
      <Plant />
      <RoundedBox castShadow args={[0.7, 0.5, 0.22]} radius={0.09} position={[3.9, 0.5, 0.5]} rotation-y={-0.75}>
        <meshStandardMaterial color="#e0a02f" />
      </RoundedBox>
    </>
  );
}
