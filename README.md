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
- `POST /api/messages`: submits a note (`sender_name` optional, max 40 characters; `body` required, max 280 characters) to Dick's mailbox for review; limited to 3 submissions per IP per 10 minutes
- `POST /api/trigger-heartbeat`: manually runs one autonomous heartbeat tick (protected by `ADMIN_API_TOKEN`)
- `WS /ws`: pushes initial state and recent diary entries on connect and broadcasts `{ type: "state", state }` and `{ type: "diary", entry }` updates to all viewers

## Admin Console (`/admin`)

Password-protected via `ADMIN_API_TOKEN` in `.env` (see `.env.example`), backing `/api/admin/*` endpoints:

- **Prompt Tweaks**: view read-only `SOUL.md` and edit SQLite-persisted `prompt_notes` appended on every heartbeat
- **Mailbox Moderation**: review pending visitor notes, approve or reject them, and permanently delete spam. Only approved notes are queued for Dick's heartbeat; handled notes move to Processed.
- **Controls**: trigger a heartbeat immediately (`POST /api/admin/heartbeat`) and inspect Dick's latest state and raw diary log

All `/api/admin/*` endpoints require `ADMIN_API_TOKEN` via `Authorization: Bearer <token>` or `x-api-key: <token>`. If the token is unset or blank, these endpoints return `503` and the admin console remains locked.

The same token protects `PATCH/PUT /api/state`, `POST /api/diary`, and `POST /api/trigger-heartbeat` when configured. When unset for local development, those non-admin writes remain allowed with a startup warning; public read endpoints and `/ws` remain public.

## Layout

- `src/world.ts`: station positions and headings (`bed`, `desk`, `window`)
- `src/motion.ts`: walking, turning, placement, and posture state
- `src/Dick.tsx`: Dick's model and animation
- `src/Room.tsx`: the room and its framed wall poster
- `src/MerchGallery.tsx`: the wall poster's rotating Dick merch illustrations and shop link
- `src/useDogSync.ts`: initial fetch and WebSocket sync hook
- `src/Hud.tsx`: status HUD (mood, energy bar, action, Diary and Write to Dick panels, merch footer)
- `server/db.js`: SQLite schema, seeding, and queries
- `server/index.js`: Express API, WebSocket server, and static `dist/` hosting
