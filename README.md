# dicks-world

Dick, an anthropomorphic sausage dog, and his low-poly living room.
React + Vite + Three.js (`@react-three/fiber`), backed by Express, SQLite (`better-sqlite3`), and WebSockets (`ws`).

## Run

```sh
npm install
npm run dev     # app on http://localhost:5173, API + WS on http://localhost:3001
```

Production:

```sh
npm run build
npm start       # app, API, and WS on http://localhost:3001 (override with PORT, DB_PATH)
```

## API & Live Sync

- `GET /api/health`: health check
- `GET /api/state`: returns Dick's current persisted state (`location`, `posture`, `action`, `mood`, `energy`, `updated_at`)
- `PATCH /api/state` (or `PUT /api/state`): updates any subset of state fields, persists to SQLite, and broadcasts live over `/ws`
- `GET /api/diary`: returns the latest diary entries (default `limit=10`)
- `POST /api/diary`: appends a diary entry (`entry`, optional `mood`) and broadcasts it over `/ws`
- `WS /ws`: pushes initial state and recent diary entries on connect and broadcasts `{ type: "state", state }` and `{ type: "diary", entry }` updates to all viewers

Set `ADMIN_API_TOKEN` in `.env` (see `.env.example`) to protect write endpoints (`PATCH/PUT /api/state`, `POST /api/diary`) via `Authorization: Bearer <token>` or `x-api-key: <token>`. When unset in local dev, writes are allowed with a startup warning; `GET` endpoints and `/ws` are always public.

## Layout

- `src/world.ts`: station positions and headings (`bed`, `desk`, `window`)
- `src/motion.ts`: walking, turning, placement, and posture state
- `src/Dick.tsx`: Dick's model and animation
- `src/Room.tsx`: the room; pass art to `PosterFrame` to fill the wall poster
- `src/useDogSync.ts`: initial fetch and WebSocket sync hook
- `src/Hud.tsx`: status HUD (mood, energy bar, action, toggleable Diary panel, merch footer)
- `server/db.js`: SQLite schema (`dog_state`, `diary`), seeding, and queries
- `server/index.js`: Express API, WebSocket server, and static `dist/` hosting
