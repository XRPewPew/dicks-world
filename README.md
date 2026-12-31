# dicks-world

Dick, an anthropomorphic sausage dog, and his low-poly living room.
React + Vite + Three.js (`@react-three/fiber`), served by a small Express server.

## Run

```sh
npm install
npm run dev     # app on http://localhost:5173, API on http://localhost:3001
```

Production:

```sh
npm run build
npm start       # app and API on http://localhost:3001 (override with PORT)
```

## Debug controls

- **Walk to**: sends Dick to the `bed`, `desk` or `window`.
- **Posture**: `auto` trots on all fours and stands up when he reaches the desk or
  window. `quadruped` and `biped` force that posture everywhere, including while walking.

## Layout

- `src/world.ts`: station positions and headings
- `src/motion.ts`: walking, turning and posture state
- `src/Dick.tsx`: Dick's model and animation
- `src/Room.tsx`: the room; pass art to `PosterFrame` to fill the wall poster
- `server/index.js`: serves `dist/` and `GET /api/health`
