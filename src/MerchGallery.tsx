import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useMemo } from 'react';

function DachshundMark() {
  return (
    <g>
      <path d="M17 29 6 24 2 16l4 13 11 5m5-3 2 10h5l1-10m16 0 1 10h5l2-14" fill="#452719" />
      <path d="M15 26 25 22l21 2 5-8 9-3 5 6 8 2-2 7-12 2-7 5-29 1-8-4Z" fill="#71432e" />
      <path d="m58 23 14-2 1 1-2 6-12 2-7 5-25 1 18-5Z" fill="#d39562" />
      <path d="m51 16 8 1-2 13-6-1-2-5Z" fill="#452719" />
      <circle cx="63" cy="20" r="1.3" fill="#321b16" />
      <path d="m69 20 5 1-1 4-4-1Z" fill="#321b16" />
    </g>
  );
}

function TeeArt() {
  return (
    <>
      <path d="m69 22-29 10-28 34 30 23 16-17-2 66h101l-2-66 16 17 29-23-29-34-27-10Z" fill="#af503e" />
      <path d="m40 32 18 40-16 17-30-23Zm131 0-16 40 16 17 29-23ZM56 128h101v10H56Z" fill="#963b31" />
      <path d="M80 22c3 15 12 23 26 23s23-8 26-23Z" fill="#74352c" />
      <path d="M86 23c3 10 10 15 20 15s17-5 20-15Z" fill="#f2ce9d" />
      <circle cx="106" cy="84" r="27" fill="#f8daa9" />
      <g transform="translate(76 64) scale(.82)"><DachshundMark /></g>
    </>
  );
}

function MugArt() {
  return (
    <>
      <path d="M146 59h19c38 0 36 52 5 60l-23 3v-13l19-3c16-5 18-34-3-34h-17Z" fill="#2e5f64" />
      <path d="M51 48h108l-6 71c-2 16-23 24-48 24s-46-8-48-24Z" fill="#4d8184" />
      <path d="M127 61h29l-5 58c-2 9-12 17-28 21l3-25Z" fill="#386e74" />
      <ellipse cx="105" cy="48" rx="54" ry="17" fill="#82a5a0" />
      <ellipse cx="105" cy="48" rx="45" ry="11" fill="#654030" />
      <path d="M65 51c11-8 63-8 81 0-18 10-62 10-81 0Z" fill="#976242" />
      <circle cx="103" cy="99" r="26" fill="#f8daa9" />
      <g transform="translate(74 80) scale(.79)"><DachshundMark /></g>
    </>
  );
}

function ToteArt() {
  return (
    <>
      <path d="M80 68V43c0-33 51-33 51 0v25" fill="none" stroke="#98643e" strokeWidth="11" />
      <path d="M57 57h96l9 76-13 10H62l-13-10Z" fill="#d4a464" />
      <path d="m57 57 9 9v68l-4 9-13-10Zm96 0-9 9v68l5 9 13-10Z" fill="#b78049" />
      <path d="M66 66h78m-78 68h78" fill="none" stroke="#e9bf84" strokeWidth="2" />
      <circle cx="106" cy="101" r="25" fill="#f8daa9" />
      <g transform="translate(77 82) scale(.79)"><DachshundMark /></g>
    </>
  );
}

const MERCH = [
  { name: 'Sausage Club Tee', Art: TeeArt },
  { name: 'Morning Patrol Mug', Art: MugArt },
  { name: 'Treat Run Tote', Art: ToteArt },
];

export function MerchGallery({ isDark }: { isDark: boolean }) {
  const target = useThree((state) => state.gl.domElement.parentElement);
  const portal = useMemo(() => target && { current: target }, [target]);
  if (!portal) return null;

  return (
    <Html transform occlude portal={portal} distanceFactor={2} position={[0, 0, 0.045]} pointerEvents="none" zIndexRange={[8, 0]}>
      <div className={`merch-poster${isDark ? ' is-dark-scene' : ''}`}>
        <div className="merch-poster-heading">
          <span>DICK'S WORLD</span>
          <strong>Closet Picks</strong>
        </div>
        <div className="merch-poster-gallery">
          {MERCH.map(({ name, Art }, index) => (
            <div key={name} className="merch-poster-slide" style={{ animationDelay: `-${((MERCH.length - index) % MERCH.length) * 6}s` }}>
              <svg viewBox="0 0 212 156" aria-hidden="true">
                <ellipse cx="106" cy="143" rx="69" ry="7" fill="#b88356" opacity=".24" />
                <Art />
              </svg>
              <span>{name}</span>
            </div>
          ))}
        </div>
        <a
          href="https://ilovedick.fun"
          target="_blank"
          rel="noopener noreferrer"
          onContextMenu={(event) => event.stopPropagation()}
        >
          Shop Dick's Closet
        </a>
      </div>
    </Html>
  );
}
