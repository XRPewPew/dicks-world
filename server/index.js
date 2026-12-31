import './env.js';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  addDiaryEntry,
  addMessage,
  countMessages,
  deleteMessage,
  getAllDiaryEntries,
  getDiaryEntries,
  getDogState,
  getPromptNotes,
  listMessages,
  setPromptNotes,
  updateDogState,
  updateMessage,
} from './db.js';
import { buildHeartbeatPrompt, readSoul, runHeartbeat } from './heartbeat.js';

const port = Number(process.env.PORT) || 3001;
const adminApiToken = process.env.ADMIN_API_TOKEN?.trim() || '';
const dist = fileURLToPath(new URL('../dist', import.meta.url));

const app = express();
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function tokensMatch(provided, expected) {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function requireAdminToken(req, res, next) {
  if (!adminApiToken) return next();

  const authHeader = req.get('authorization');
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
  const provided = bearerMatch?.[1]?.trim() || req.get('x-api-key')?.trim() || '';

  if (!provided || !tokensMatch(provided, adminApiToken)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

function broadcast(payload) {
  const message = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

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

app.patch('/api/state', requireAdminToken, handleUpdateState);
app.put('/api/state', requireAdminToken, handleUpdateState);

app.get('/api/diary', (req, res) => {
  const limit = req.query.limit ?? 10;
  res.json({ entries: getDiaryEntries(limit) });
});

app.post('/api/diary', requireAdminToken, (req, res, next) => {
  try {
    const entry = addDiaryEntry(req.body);
    broadcast({ type: 'diary', entry });
    res.status(201).json(entry);
  } catch (err) {
    next(err);
  }
});

const MESSAGE_WINDOW_MS = 10 * 60 * 1000;
const MESSAGE_MAX_PER_WINDOW = 5;
const MESSAGE_TRACKER_MAX_KEYS = 2000;
const messageBuckets = new Map();

function rateLimitMessages(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const timestamps = (messageBuckets.get(key) || []).filter((ts) => now - ts < MESSAGE_WINDOW_MS);

  if (timestamps.length >= MESSAGE_MAX_PER_WINDOW) {
    return res.status(429).json({ error: 'Too many messages. Please try again later.' });
  }

  timestamps.push(now);
  messageBuckets.delete(key);
  messageBuckets.set(key, timestamps);

  if (messageBuckets.size > MESSAGE_TRACKER_MAX_KEYS) {
    const oldestKey = messageBuckets.keys().next().value;
    if (oldestKey !== undefined) messageBuckets.delete(oldestKey);
  }
  return next();
}

app.post('/api/messages', rateLimitMessages, (req, res, next) => {
  try {
    const message = addMessage(req.body);
    res.status(201).json(message);
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/overview', requireAdminToken, (_req, res) => {
  const notes = getPromptNotes();
  res.json({
    auth_required: Boolean(adminApiToken),
    soul: readSoul(),
    prompt_notes: notes.value,
    prompt_notes_updated_at: notes.updated_at,
    effective_prompt: buildHeartbeatPrompt(),
    state: getDogState(),
    diary: getAllDiaryEntries(100),
    messages: listMessages(),
    messages_total: countMessages(),
  });
});

app.put('/api/admin/prompt-notes', requireAdminToken, (req, res, next) => {
  try {
    const saved = setPromptNotes(req.body?.value);
    res.json({
      prompt_notes: saved.value,
      prompt_notes_updated_at: saved.updated_at,
      effective_prompt: buildHeartbeatPrompt(),
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/messages', requireAdminToken, (req, res) => {
  res.json({
    messages: listMessages(req.query.limit, req.query.offset),
    total: countMessages(),
  });
});

app.patch('/api/admin/messages/:id', requireAdminToken, (req, res, next) => {
  try {
    const message = updateMessage(req.params.id, req.body);
    res.json(message);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/admin/messages/:id', requireAdminToken, (req, res, next) => {
  try {
    deleteMessage(req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/heartbeat', requireAdminToken, (_req, res, next) => {
  try {
    const result = runHeartbeat();
    broadcast({ type: 'state', state: result.state });
    broadcast({ type: 'diary', entry: result.diaryEntry });
    res.json({
      ...result,
      diary: getAllDiaryEntries(100),
      messages: listMessages(),
      messages_total: countMessages(),
    });
  } catch (err) {
    next(err);
  }
});

app.use(express.static(dist));

app.get(['/admin', '/admin/{*splat}'], (_req, res) => {
  res.sendFile(path.join(dist, 'index.html'));
});

app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  res.status(status).json({ error: err.message || 'Internal server error' });
});

server.listen(port, () => {
  console.log(`Dick's World server listening on http://localhost:${port}`);
  if (!adminApiToken) {
    console.warn(
      'WARNING: ADMIN_API_TOKEN is unset — write endpoints and /api/admin/* are unauthenticated.',
    );
  }
});
