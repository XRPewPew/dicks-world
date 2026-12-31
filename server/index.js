import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { addDiaryEntry, getDiaryEntries, getDogState, updateDogState } from './db.js';

const port = Number(process.env.PORT) || 3001;
const dist = fileURLToPath(new URL('../dist', import.meta.url));

const app = express();
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(payload) {
  const message = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

wss.on('error', (err) => {
  console.error('WebSocket server error:', err.message);
});

wss.on('connection', (ws) => {
  ws.on('error', (err) => {
    console.error('WebSocket client error:', err.message);
  });
  ws.send(JSON.stringify({ type: 'state', state: getDogState() }));
  ws.send(JSON.stringify({ type: 'diary_list', entries: getDiaryEntries(10) }));
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/state', (_req, res) => {
  res.json(getDogState());
});

function handleUpdateState(req, res, next) {
  try {
    const state = updateDogState(req.body);
    broadcast({ type: 'state', state });
    res.json(state);
  } catch (err) {
    next(err);
  }
}

app.patch('/api/state', handleUpdateState);
app.put('/api/state', handleUpdateState);

app.get('/api/diary', (req, res) => {
  const limit = req.query.limit ?? 10;
  res.json({ entries: getDiaryEntries(limit) });
});

app.post('/api/diary', (req, res, next) => {
  try {
    const entry = addDiaryEntry(req.body);
    broadcast({ type: 'diary', entry });
    res.status(201).json(entry);
  } catch (err) {
    next(err);
  }
});

app.use(express.static(dist));

app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  res.status(status).json({ error: err.message || 'Internal server error' });
});

server.listen(port, () => {
  console.log(`Dick's World server listening on http://localhost:${port}`);
});
