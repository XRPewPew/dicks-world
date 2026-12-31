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
`);

function seed() {
  const existingState = db.prepare('SELECT id FROM dog_state WHERE id = 1').get();
  if (!existingState) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO dog_state (id, location, posture, action, mood, energy, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?)`,
    ).run('bed', 'quadruped', 'Lounging in his cozy bed', 'cozy', 78, now);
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
}

seed();

function validationError(message) {
  const err = new Error(message);
  err.status = 400;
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
