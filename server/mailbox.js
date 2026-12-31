import crypto from 'node:crypto';
import { db } from './db.js';

export const NOTE_MAX_LENGTH = 140;
export const NAME_MAX_LENGTH = 30;
export const NOTE_STATUSES = new Set(['pending', 'read', 'dismissed']);
export const RATE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const RATE_LIMIT_MESSAGE =
  "Easy, pal. Dick only fetches one note a day from you — his legs are four inches long. Try again tomorrow.";

db.exec(`
  CREATE TABLE IF NOT EXISTS visitor_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_name TEXT NOT NULL DEFAULT 'Anonymous',
    message TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'read', 'dismissed')),
    created_at TEXT NOT NULL
  );

  -- Kept apart from the notes so deleting spam does not reset the sender's daily limit.
  CREATE TABLE IF NOT EXISTS mailbox_limits (
    ip_hash TEXT PRIMARY KEY,
    last_sent_at TEXT NOT NULL
  );
`);

// A per-database secret, so stored hashes cannot be reversed by hashing every IPv4 address.
db.prepare(
  "INSERT OR IGNORE INTO admin_settings (key, value, updated_at) VALUES ('mailbox_ip_salt', ?, ?)",
).run(crypto.randomBytes(32).toString('hex'), new Date().toISOString());
const ipSalt = db.prepare("SELECT value FROM admin_settings WHERE key = 'mailbox_ip_salt'").get().value;

export function hashIp(ip) {
  return crypto.createHmac('sha256', ipSalt).update(String(ip)).digest('hex');
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/** Strips markup and control characters and collapses the text to a single line. */
export function sanitizeText(value) {
  let text = value;
  let previous;
  do {
    previous = text;
    text = text
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[a-z!/?][^>]*>?/gi, ' ');
  } while (text !== previous);

  return text
    .replace(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanField(value, label, maxLength) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw httpError(400, `${label} must be a string`);
  const text = sanitizeText(value);
  if ([...text].length > maxLength) {
    throw httpError(400, `${label} must be at most ${maxLength} characters`);
  }
  return text;
}

const selectLimit = db.prepare('SELECT last_sent_at FROM mailbox_limits WHERE ip_hash = ?');
const upsertLimit = db.prepare(
  `INSERT INTO mailbox_limits (ip_hash, last_sent_at) VALUES (?, ?)
   ON CONFLICT(ip_hash) DO UPDATE SET last_sent_at = excluded.last_sent_at`,
);
const insertNote = db.prepare(
  'INSERT INTO visitor_messages (sender_name, message, ip_hash, created_at) VALUES (?, ?, ?, ?)',
);

export const addVisitorNote = db.transaction((payload, ip, now = Date.now()) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw httpError(400, 'Request body must be a JSON object');
  }
  const message = cleanField(payload.message, 'message', NOTE_MAX_LENGTH);
  if (!message) throw httpError(400, 'message must not be empty');
  const senderName = cleanField(payload.sender_name, 'sender_name', NAME_MAX_LENGTH) || 'Anonymous';

  const ipHash = hashIp(ip);
  const last = selectLimit.get(ipHash);
  if (last) {
    const retryAfterMs = Date.parse(last.last_sent_at) + RATE_LIMIT_WINDOW_MS - now;
    if (retryAfterMs > 0) {
      const err = httpError(429, RATE_LIMIT_MESSAGE);
      err.retryAfter = Math.ceil(retryAfterMs / 1000);
      throw err;
    }
  }

  const createdAt = new Date(now).toISOString();
  const { lastInsertRowid } = insertNote.run(senderName, message, ipHash, createdAt);
  upsertLimit.run(ipHash, createdAt);
  return { id: Number(lastInsertRowid), sender_name: senderName, message, status: 'pending', created_at: createdAt };
});

// ip_hash is deliberately left out of everything that leaves this module.
const NOTE_COLUMNS = 'id, sender_name, message, status, created_at';
const selectNotes = db.prepare(
  `SELECT ${NOTE_COLUMNS} FROM visitor_messages ORDER BY id DESC LIMIT ? OFFSET ?`,
);
const countNotes = db.prepare('SELECT COUNT(*) AS count FROM visitor_messages');
const selectPending = db.prepare(
  `SELECT ${NOTE_COLUMNS} FROM visitor_messages WHERE status = 'pending' ORDER BY id ASC LIMIT ?`,
);
const selectNote = db.prepare(`SELECT ${NOTE_COLUMNS} FROM visitor_messages WHERE id = ?`);
const updateStatus = db.prepare('UPDATE visitor_messages SET status = ? WHERE id = ?');
const markRead = db.prepare(
  "UPDATE visitor_messages SET status = 'read' WHERE id = ? AND status = 'pending'",
);
const deleteNote = db.prepare('DELETE FROM visitor_messages WHERE id = ?');

export function listVisitorNotes(limit, offset) {
  const size = Math.max(1, Math.min(500, Math.floor(Number(limit)) || 200));
  const skip = Math.max(0, Math.floor(Number(offset)) || 0);
  return { notes: selectNotes.all(size, skip), total: countNotes.get().count };
}

export function getPendingVisitorNotes(limit = 3) {
  return selectPending.all(limit);
}

export function markVisitorNotesRead(ids) {
  return ids.filter((id) => markRead.run(id).changes > 0);
}

export function setVisitorNoteStatus(rawId, status) {
  if (!NOTE_STATUSES.has(status)) {
    throw httpError(400, `status must be one of: ${[...NOTE_STATUSES].join(', ')}`);
  }
  if (updateStatus.run(status, Number(rawId)).changes === 0) throw httpError(404, 'Note not found');
  return selectNote.get(Number(rawId));
}

export function deleteVisitorNote(rawId) {
  if (deleteNote.run(Number(rawId)).changes === 0) throw httpError(404, 'Note not found');
}
