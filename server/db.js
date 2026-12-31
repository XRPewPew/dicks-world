import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

export const VALID_LOCATIONS = new Set(['bed', 'desk', 'window']);
export const VALID_POSTURES = new Set(['quadruped', 'biped']);

const defaultDbPath = fileURLToPath(new URL('../data/dicks-world.db', import.meta.url));
const dbPath = process.env.DB_PATH || defaultDbPath;

if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS dog_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    location TEXT NOT NULL,
    posture TEXT NOT NULL CHECK (posture IN ('quadruped', 'biped')),
    action TEXT NOT NULL,
    mood TEXT NOT NULL,
    energy INTEGER NOT NULL CHECK (energy >= 0 AND energy <= 100),
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS diary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry TEXT NOT NULL,
    mood TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT NOT NULL,
    body TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
    flagged_for_heartbeat INTEGER NOT NULL DEFAULT 0 CHECK (flagged_for_heartbeat IN (0, 1)),
    admin_reply TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

function seed() {
  const nowIso = new Date().toISOString();
  const existingState = db.prepare('SELECT id FROM dog_state WHERE id = 1').get();
  if (!existingState) {
    db.prepare(
      `INSERT INTO dog_state (id, location, posture, action, mood, energy, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?)`,
    ).run('bed', 'quadruped', 'Lounging in his cozy bed', 'cozy', 78, nowIso);
  }

  const diaryCount = db.prepare('SELECT COUNT(*) AS count FROM diary').get().count;
  if (diaryCount === 0) {
    const insertDiary = db.prepare(
      'INSERT INTO diary (entry, mood, created_at) VALUES (?, ?, ?)',
    );
    const now = Date.now();
    insertDiary.run(
      'Settled into the living room. The afternoon sun hits the bed at just the right angle.',
      'cozy',
      new Date(now - 3600_000).toISOString(),
    );
    insertDiary.run(
      'Stood up by the window to scan for squirrels. All quiet on the street so far.',
      'curious',
      new Date(now - 900_000).toISOString(),
    );
  }

  const existingPromptNotes = db
    .prepare("SELECT key FROM admin_settings WHERE key = 'prompt_notes'")
    .get();
  if (!existingPromptNotes) {
    db.prepare(
      "INSERT INTO admin_settings (key, value, updated_at) VALUES ('prompt_notes', '', ?)",
    ).run(nowIso);
  }

  const messagesSeeded = db
    .prepare("SELECT key FROM admin_settings WHERE key = 'messages_seeded'")
    .get();
  if (!messagesSeeded) {
    const now = Date.now();
    const insertMsg = db.prepare(
      `INSERT INTO messages (sender, body, is_read, flagged_for_heartbeat, admin_reply, created_at, updated_at)
       VALUES (?, ?, ?, ?, '', ?, ?)`,
    );
    const t1 = new Date(now - 1800_000).toISOString();
    const t2 = new Date(now - 600_000).toISOString();
    insertMsg.run('Neighbor Sam', 'Hey Dick! Left a biscuit by the porch.', 0, 1, t1, t1);
    insertMsg.run('Squirrel Watch', 'Saw a huge grey squirrel near the oak tree today.', 0, 0, t2, t2);
    db.prepare(
      "INSERT INTO admin_settings (key, value, updated_at) VALUES ('messages_seeded', '1', ?)",
    ).run(nowIso);
  }
}

seed();

function validationError(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function notFoundError(message) {
  const err = new Error(message);
  err.status = 404;
  return err;
}

const selectStateStmt = db.prepare(
  'SELECT id, location, posture, action, mood, energy, updated_at FROM dog_state WHERE id = 1',
);

const updateStateStmt = db.prepare(
  `UPDATE dog_state
   SET location = @location,
       posture = @posture,
       action = @action,
       mood = @mood,
       energy = @energy,
       updated_at = @updated_at
   WHERE id = 1`,
);

const selectDiaryStmt = db.prepare(
  'SELECT id, entry, mood, created_at FROM diary ORDER BY created_at DESC, id DESC LIMIT ?',
);

const insertDiaryStmt = db.prepare(
  'INSERT INTO diary (entry, mood, created_at) VALUES (?, ?, ?)',
);

const selectDiaryByIdStmt = db.prepare(
  'SELECT id, entry, mood, created_at FROM diary WHERE id = ?',
);

export function getDogState() {
  return selectStateStmt.get();
}

const STATE_FIELDS = ['location', 'posture', 'action', 'mood', 'energy'];

export function updateDogState(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw validationError('Request body must be a JSON object');
  }
  if (!STATE_FIELDS.some((field) => patch[field] !== undefined)) {
    throw validationError(
      `Request body must include at least one of: ${STATE_FIELDS.join(', ')}`,
    );
  }

  const current = getDogState();
  const next = {
    location: patch.location !== undefined ? patch.location : current.location,
    posture: patch.posture !== undefined ? patch.posture : current.posture,
    action: patch.action !== undefined ? patch.action : current.action,
    mood: patch.mood !== undefined ? patch.mood : current.mood,
    energy: patch.energy !== undefined ? patch.energy : current.energy,
    updated_at: new Date().toISOString(),
  };

  if (typeof next.location !== 'string' || !VALID_LOCATIONS.has(next.location)) {
    throw validationError(`Invalid location. Expected one of: ${[...VALID_LOCATIONS].join(', ')}`);
  }
  if (typeof next.posture !== 'string' || !VALID_POSTURES.has(next.posture)) {
    throw validationError(`Invalid posture. Expected one of: ${[...VALID_POSTURES].join(', ')}`);
  }
  if (typeof next.action !== 'string' || !next.action.trim()) {
    throw validationError('action must be a non-empty string');
  }
  if (typeof next.mood !== 'string' || !next.mood.trim()) {
    throw validationError('mood must be a non-empty string');
  }
  if (
    typeof next.energy !== 'number' ||
    !Number.isFinite(next.energy) ||
    next.energy < 0 ||
    next.energy > 100
  ) {
    throw validationError('energy must be a number between 0 and 100');
  }

  next.action = next.action.trim();
  next.mood = next.mood.trim();
  next.energy = Math.round(next.energy);

  updateStateStmt.run(next);
  return getDogState();
}

export function getDiaryEntries(limit = 10) {
  const parsed = Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 10;
  const clamped = Math.max(1, Math.min(50, parsed));
  return selectDiaryStmt.all(clamped);
}

export function addDiaryEntry(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw validationError('Request body must be a JSON object');
  }

  const entry = typeof body.entry === 'string' ? body.entry.trim() : '';
  if (!entry) {
    throw validationError('entry must be a non-empty string');
  }

  const current = getDogState();
  const mood =
    typeof body.mood === 'string' && body.mood.trim() ? body.mood.trim() : current.mood;
  const createdAt = new Date().toISOString();

  const result = insertDiaryStmt.run(entry, mood, createdAt);
  return selectDiaryByIdStmt.get(result.lastInsertRowid);
}

const selectSettingStmt = db.prepare(
  'SELECT key, value, updated_at FROM admin_settings WHERE key = ?',
);

const upsertSettingStmt = db.prepare(
  `INSERT INTO admin_settings (key, value, updated_at)
   VALUES (?, ?, ?)
   ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
);

export function getPromptNotes() {
  const row = selectSettingStmt.get('prompt_notes');
  return row ? { value: row.value, updated_at: row.updated_at } : { value: '', updated_at: '' };
}

export function setPromptNotes(value) {
  if (typeof value !== 'string') {
    throw validationError('prompt_notes value must be a string');
  }
  const updatedAt = new Date().toISOString();
  upsertSettingStmt.run('prompt_notes', value, updatedAt);
  return { value, updated_at: updatedAt };
}

export function getAllDiaryEntries(limit = 100) {
  const parsed = Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 100;
  const clamped = Math.max(1, Math.min(200, parsed));
  return selectDiaryStmt.all(clamped);
}

function serializeMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    sender: row.sender,
    body: row.body,
    is_read: Boolean(row.is_read),
    flagged_for_heartbeat: Boolean(row.flagged_for_heartbeat),
    admin_reply: row.admin_reply,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const selectMessagesStmt = db.prepare(
  `SELECT id, sender, body, is_read, flagged_for_heartbeat, admin_reply, created_at, updated_at
   FROM messages
   ORDER BY created_at DESC, id DESC
   LIMIT ? OFFSET ?`,
);

const countMessagesStmt = db.prepare('SELECT COUNT(*) AS count FROM messages');

const selectFlaggedMessagesStmt = db.prepare(
  `SELECT id, sender, body, is_read, flagged_for_heartbeat, admin_reply, created_at, updated_at
   FROM messages
   WHERE flagged_for_heartbeat = 1
   ORDER BY created_at ASC, id ASC`,
);

const selectMessageByIdStmt = db.prepare(
  `SELECT id, sender, body, is_read, flagged_for_heartbeat, admin_reply, created_at, updated_at
   FROM messages
   WHERE id = ?`,
);

const insertMessageStmt = db.prepare(
  `INSERT INTO messages (sender, body, is_read, flagged_for_heartbeat, admin_reply, created_at, updated_at)
   VALUES (?, ?, 0, 0, '', ?, ?)`,
);

const updateMessageStmt = db.prepare(
  `UPDATE messages
   SET is_read = @is_read,
       flagged_for_heartbeat = @flagged_for_heartbeat,
       admin_reply = @admin_reply,
       updated_at = @updated_at
   WHERE id = @id`,
);

const deleteMessageStmt = db.prepare('DELETE FROM messages WHERE id = ?');

export function listMessages(limit = 200, offset = 0) {
  const parsedLimit = Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 200;
  const clampedLimit = Math.max(1, Math.min(500, parsedLimit));
  const parsedOffset = Number.isFinite(Number(offset)) ? Math.floor(Number(offset)) : 0;
  const clampedOffset = Math.max(0, parsedOffset);
  return selectMessagesStmt.all(clampedLimit, clampedOffset).map(serializeMessage);
}

export function countMessages() {
  return countMessagesStmt.get().count;
}

export function getFlaggedMessages() {
  return selectFlaggedMessagesStmt.all().map(serializeMessage);
}

export function addMessage(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw validationError('Request body must be a JSON object');
  }
  const sender = typeof payload.sender === 'string' ? payload.sender.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  if (!sender || sender.length > 80) {
    throw validationError('sender must be a non-empty string (max 80 chars)');
  }
  if (!body || body.length > 1000) {
    throw validationError('body must be a non-empty string (max 1000 chars)');
  }
  const now = new Date().toISOString();
  const result = insertMessageStmt.run(sender, body, now, now);
  return serializeMessage(selectMessageByIdStmt.get(result.lastInsertRowid));
}

function parseMessageId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw validationError('Invalid message id');
  }
  return id;
}

export function updateMessage(rawId, patch) {
  const id = parseMessageId(rawId);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw validationError('Request body must be a JSON object');
  }
  const existing = selectMessageByIdStmt.get(id);
  if (!existing) {
    throw notFoundError('Message not found');
  }

  const hasField =
    patch.is_read !== undefined ||
    patch.flagged_for_heartbeat !== undefined ||
    patch.admin_reply !== undefined;
  if (!hasField) {
    throw validationError(
      'Request body must include at least one of: is_read, flagged_for_heartbeat, admin_reply',
    );
  }

  let isRead = existing.is_read;
  if (patch.is_read !== undefined) {
    if (typeof patch.is_read !== 'boolean') {
      throw validationError('is_read must be a boolean');
    }
    isRead = patch.is_read ? 1 : 0;
  }

  let flagged = existing.flagged_for_heartbeat;
  if (patch.flagged_for_heartbeat !== undefined) {
    if (typeof patch.flagged_for_heartbeat !== 'boolean') {
      throw validationError('flagged_for_heartbeat must be a boolean');
    }
    flagged = patch.flagged_for_heartbeat ? 1 : 0;
  }

  let adminReply = existing.admin_reply;
  if (patch.admin_reply !== undefined) {
    if (typeof patch.admin_reply !== 'string' || patch.admin_reply.length > 1000) {
      throw validationError('admin_reply must be a string (max 1000 chars)');
    }
    adminReply = patch.admin_reply.trim();
  }

  const updatedAt = new Date().toISOString();
  updateMessageStmt.run({
    id,
    is_read: isRead,
    flagged_for_heartbeat: flagged,
    admin_reply: adminReply,
    updated_at: updatedAt,
  });
  return serializeMessage(selectMessageByIdStmt.get(id));
}

export function deleteMessage(rawId) {
  const id = parseMessageId(rawId);
  const result = deleteMessageStmt.run(id);
  if (result.changes === 0) {
    throw notFoundError('Message not found');
  }
}

const markHandledStmt = db.prepare(
  'UPDATE messages SET flagged_for_heartbeat = 0, is_read = 1, updated_at = ? WHERE id = ?',
);

const markHandledIfUnchangedStmt = db.prepare(
  'UPDATE messages SET flagged_for_heartbeat = 0, is_read = 1, updated_at = ? WHERE id = ? AND flagged_for_heartbeat = 1 AND admin_reply = ?',
);

export function markMessagesHandled(items) {
  if (!items.length) return [];
  const now = new Date().toISOString();
  const handledIds = [];
  const tx = db.transaction((entries) => {
    for (const entry of entries) {
      if (entry && typeof entry === 'object') {
        const result = markHandledIfUnchangedStmt.run(now, entry.id, entry.admin_reply);
        if (result.changes > 0) handledIds.push(entry.id);
      } else {
        const result = markHandledStmt.run(now, entry);
        if (result.changes > 0) handledIds.push(entry);
      }
    }
  });
  tx(items);
  return handledIds;
}
