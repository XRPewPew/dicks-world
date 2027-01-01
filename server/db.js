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

const createMessagesTable = `
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_name TEXT NOT NULL DEFAULT 'Anonymous',
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'processed')),
    created_at TEXT NOT NULL,
    processed_at TEXT
  );
`;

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

  ${createMessagesTable}
`);

db.transaction(() => {
  const columns = db.pragma('table_info(messages)').map((column) => column.name);
  if (columns.includes('sender_name')) return;

  const sequence = db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'messages'").get();
  db.exec(`
    ALTER TABLE messages RENAME TO legacy_messages;
    ${createMessagesTable}
    INSERT INTO messages (id, sender_name, body, status, created_at)
    SELECT id, COALESCE(NULLIF(SUBSTR(TRIM(sender), 1, 40), ''), 'Anonymous'), body,
           CASE WHEN flagged_for_heartbeat = 1 THEN 'approved' ELSE 'pending' END, created_at
    FROM legacy_messages;
    DROP TABLE legacy_messages;
  `);
  if (sequence) {
    db.prepare("DELETE FROM sqlite_sequence WHERE name = 'messages'").run();
    db.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES ('messages', ?)").run(sequence.seq);
  }
}).immediate();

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
      'INSERT INTO messages (sender_name, body, created_at) VALUES (?, ?, ?)',
    );
    const t1 = new Date(now - 1800_000).toISOString();
    const t2 = new Date(now - 600_000).toISOString();
    insertMsg.run('Neighbor Sam', 'Hey Dick! Left a biscuit by the porch.', t1);
    insertMsg.run('Squirrel Watch', 'Saw a huge grey squirrel near the oak tree today.', t2);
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

const MESSAGE_STATUSES = ['pending', 'approved', 'rejected', 'processed'];

const selectMessagesStmt = db.prepare(
  `SELECT * FROM messages
   WHERE ? = 'all' OR status = ?
   ORDER BY created_at DESC, id DESC
   LIMIT ? OFFSET ?`,
);

const countMessagesStmt = db.prepare('SELECT status, COUNT(*) AS count FROM messages GROUP BY status');

const selectApprovedMessagesStmt = db.prepare(
  `SELECT * FROM messages
   WHERE status = 'approved'
   ORDER BY created_at ASC, id ASC
   LIMIT 3`,
);

const insertMessageStmt = db.prepare(
  'INSERT INTO messages (sender_name, body, created_at) VALUES (?, ?, ?) RETURNING *',
);

const updateMessageStmt = db.prepare(
  'UPDATE messages SET status = ?, processed_at = NULL WHERE id = ? RETURNING *',
);

const deleteMessageStmt = db.prepare('DELETE FROM messages WHERE id = ?');

export function listMessages(status = 'pending', limit = 200, offset = 0) {
  if (status !== 'all' && !MESSAGE_STATUSES.includes(status)) {
    throw validationError('Invalid message status filter');
  }
  const parsedLimit = Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 200;
  const clampedLimit = Math.max(1, Math.min(500, parsedLimit));
  const parsedOffset = Number.isFinite(Number(offset)) ? Math.floor(Number(offset)) : 0;
  const clampedOffset = Math.max(0, parsedOffset);
  const counts = { pending: 0, approved: 0, rejected: 0, processed: 0, all: 0 };
  for (const { status, count } of countMessagesStmt.all()) {
    counts[status] = count;
    counts.all += count;
  }
  return {
    messages: selectMessagesStmt.all(status, status, clampedLimit, clampedOffset),
    total: counts[status],
    counts,
  };
}

export function getApprovedMessages() {
  return selectApprovedMessagesStmt.all();
}

function stripHtml(value) {
  return value.replace(/<!--[\s\S]*?-->|<\/?[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi, '').trim();
}

export function addMessage(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw validationError('Request body must be a JSON object');
  }
  if (payload.sender_name !== undefined && typeof payload.sender_name !== 'string') {
    throw validationError('Name must be text (max 40 characters).');
  }
  const senderName = stripHtml(payload.sender_name ?? '') || 'Anonymous';
  const body = typeof payload.body === 'string' ? stripHtml(payload.body) : '';
  if (senderName.length > 40) {
    throw validationError('Name must be 40 characters or fewer.');
  }
  if (!body || body.length > 280) {
    throw validationError('Message must be between 1 and 280 characters.');
  }
  return insertMessageStmt.get(senderName, body, new Date().toISOString());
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
  if (patch.status !== 'approved' && patch.status !== 'rejected') {
    throw validationError('Status must be approved or rejected');
  }
  const updated = updateMessageStmt.get(patch.status, id);
  if (!updated) {
    throw notFoundError('Message not found');
  }
  return updated;
}

export function deleteMessage(rawId) {
  const id = parseMessageId(rawId);
  const result = deleteMessageStmt.run(id);
  if (result.changes === 0) {
    throw notFoundError('Message not found');
  }
}

const markProcessedStmt = db.prepare(
  "UPDATE messages SET status = 'processed', processed_at = ? WHERE id = ? AND status = 'approved'",
);

export const markMessagesProcessed = db.transaction((ids, nowIso) =>
  ids.filter((id) => markProcessedStmt.run(nowIso, id).changes > 0),
);
