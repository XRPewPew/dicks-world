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
import {
  buildHeartbeatPrompt,
  parseHeartbeatIntervalMs,
  readSoul,
  runHeartbeat,
  startHeartbeatScheduler,
} from './heartbeat.js';
import {
  addVisitorNote,
  deleteVisitorNote,
  listVisitorNotes,
  setVisitorNoteStatus,
} from './mailbox.js';

const dist = fileURLToPath(new URL('../dist', import.meta.url));

function tokensMatch(provided, expected) {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAdminAuthMiddleware(adminApiToken) {
  const expectedToken = typeof adminApiToken === 'string' ? adminApiToken.trim() : '';

  return function requireAdminToken(req, res, next) {
    if (!expectedToken) return next();

    const authHeader = req.get('authorization');
    const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
    const provided = bearerMatch?.[1]?.trim() || req.get('x-api-key')?.trim() || '';

    if (!provided || !tokensMatch(provided, expectedToken)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    return next();
  };
}

export function createAppServer({
  adminApiToken = process.env.ADMIN_API_TOKEN?.trim() || '',
  heartbeatIntervalMs = parseHeartbeatIntervalMs(),
  enableScheduler = true,
  heartbeatOptions = {},
  // Railway's edge sets X-Real-IP; anywhere else the header is caller-controlled.
  trustProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_ID),
  logger = console,
} = {}) {
  const normalizedAdminToken = typeof adminApiToken === 'string' ? adminApiToken.trim() : '';
  const requireAdminToken = createAdminAuthMiddleware(normalizedAdminToken);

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

  let heartbeatInFlight = false;
  let heartbeatQueue = Promise.resolve();

  function executeAndBroadcastHeartbeat(overrides = {}) {
    const run = async () => {
      heartbeatInFlight = true;
      try {
        const result = await runHeartbeat({
          ...heartbeatOptions,
          ...overrides,
          logger,
        });
        broadcast({ type: 'state', state: result.state });
        broadcast({ type: 'diary', entry: result.diaryEntry });
        return result;
      } finally {
        heartbeatInFlight = false;
      }
    };

    const next = heartbeatQueue.then(run, run);
    heartbeatQueue = next.catch(() => {});
    return next;
  }

  wss.on('connection', (ws) => {
    ws.on('error', (err) => {
      logger.error('WebSocket client error:', err.message);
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

  app.post('/api/mailbox', (req, res, next) => {
    try {
      const ip = (trustProxy && req.get('x-real-ip')) || req.socket.remoteAddress || 'unknown';
      res.status(201).json(addVisitorNote(req.body, ip));
    } catch (err) {
      if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
      next(err);
    }
  });

  app.get('/api/admin/mailbox', requireAdminToken, (req, res) => {
    res.json(listVisitorNotes(req.query.limit, req.query.offset));
  });

  app.patch('/api/admin/mailbox/:id', requireAdminToken, (req, res, next) => {
    try {
      res.json(setVisitorNoteStatus(req.params.id, req.body?.status));
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/mailbox/:id', requireAdminToken, (req, res, next) => {
    try {
      deleteVisitorNote(req.params.id);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/trigger-heartbeat', requireAdminToken, async (_req, res, next) => {
    try {
      const result = await executeAndBroadcastHeartbeat();
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/overview', requireAdminToken, (_req, res) => {
    const notes = getPromptNotes();
    res.json({
      auth_required: Boolean(normalizedAdminToken),
      soul: readSoul({ logger }),
      prompt_notes: notes.value,
      prompt_notes_updated_at: notes.updated_at,
      effective_prompt: buildHeartbeatPrompt({ logger }),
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
        effective_prompt: buildHeartbeatPrompt({ logger }),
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

  app.post('/api/admin/heartbeat', requireAdminToken, async (_req, res, next) => {
    try {
      const result = await executeAndBroadcastHeartbeat();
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

  const scheduler = enableScheduler
    ? startHeartbeatScheduler({
        intervalMs: heartbeatIntervalMs,
        onTick: () => {
          if (heartbeatInFlight) {
            logger.warn(
              'Skipping scheduled heartbeat tick because a heartbeat is already running.',
            );
            return Promise.resolve();
          }
          return executeAndBroadcastHeartbeat();
        },
        logger,
      })
    : null;

  server.on('close', () => {
    scheduler?.stop();
    wss.close();
  });

  return {
    app,
    server,
    wss,
    scheduler,
    adminApiToken: normalizedAdminToken,
    broadcast,
    executeAndBroadcastHeartbeat,
  };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const port = Number(process.env.PORT) || 3001;
  const { server, scheduler, adminApiToken } = createAppServer();

  server.listen(port, () => {
    console.log(`Dick's World server listening on http://localhost:${port}`);
    if (scheduler) {
      console.log(`Autonomous heartbeat scheduled every ${scheduler.intervalMs}ms`);
    }
    if (!adminApiToken) {
      console.warn(
        'WARNING: ADMIN_API_TOKEN is unset — write endpoints, /api/trigger-heartbeat, and /api/admin/* are unauthenticated.',
      );
    }
  });
}
