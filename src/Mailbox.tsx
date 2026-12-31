import { useCursor } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useState } from 'react';

const POST = '#7a4a2c';
const BODY = '#2f8f83';

/** Low-poly post-box beside the window. */
export function Mailbox({ onOpen }: { onOpen: () => void }) {
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  const glow = hovered ? 0.12 : 0;

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    // A drag that orbits the camera also ends in a click; ignore those.
    if (event.delta <= 6) onOpen();
  };

  return (
    <group
      name="mailbox"
      position={[2.95, 0, -3.35]}
      rotation-y={-0.35}
      scale={hovered ? 1.06 : 1}
      onClick={handleClick}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh castShadow position={[0, 0.45, 0]}>
        <boxGeometry args={[0.14, 0.9, 0.14]} />
        <meshStandardMaterial color={POST} flatShading />
      </mesh>
      <mesh castShadow position={[0, 1.03, 0]}>
        <boxGeometry args={[0.5, 0.28, 0.7]} />
        <meshStandardMaterial color={BODY} emissive="#ffd98a" emissiveIntensity={glow} flatShading />
      </mesh>
      {/* Domed lid: half a low-poly cylinder lying along the box. */}
      <mesh castShadow position={[0, 1.17, 0]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.25, 0.25, 0.7, 8, 1, false, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color={BODY} emissive="#ffd98a" emissiveIntensity={glow} flatShading />
      </mesh>
      {/* Letter slot and flag. */}
      <mesh position={[0, 1.12, 0.356]}>
        <boxGeometry args={[0.28, 0.04, 0.012]} />
        <meshStandardMaterial color="#241a17" />
      </mesh>
      <mesh castShadow position={[0.27, 1.24, -0.12]}>
        <boxGeometry args={[0.035, 0.36, 0.035]} />
        <meshStandardMaterial color="#b5493a" />
      </mesh>
      <mesh castShadow position={[0.27, 1.38, -0.02]}>
        <boxGeometry args={[0.035, 0.13, 0.2]} />
        <meshStandardMaterial color="#b5493a" emissive="#b5493a" emissiveIntensity={glow} />
      </mesh>
    </group>
  );
}
