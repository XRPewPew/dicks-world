import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import Database from 'better-sqlite3';

it('migrates legacy moderation state and preserves message IDs across restarts', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dicks-world-mailbox-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, 'world.db');
  const legacy = new Database(dbPath);
  legacy.exec(`
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      flagged_for_heartbeat INTEGER NOT NULL DEFAULT 0,
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const createdAt = '2025-01-01T00:00:00.000Z';
  const insert = legacy.prepare(`
    INSERT INTO messages (id, sender, body, flagged_for_heartbeat, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insert.run(10, '   ', 'Unreviewed legacy note', 0, createdAt, createdAt);
  insert.run(11, 'a'.repeat(80), 'Queued legacy note', 1, createdAt, createdAt);
  insert.run(42, 'Deleted', 'Deleted legacy note', 0, createdAt, createdAt);
  legacy.prepare('DELETE FROM messages WHERE id = 42').run();
  legacy.close();

  const env = { ...process.env, DB_PATH: dbPath };
  const dbUrl = JSON.stringify(new URL('./db.js', import.meta.url).href);
  const run = (code) => execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    env,
    encoding: 'utf8',
  });
  run(`await import(${dbUrl});`);
  const snapshot = JSON.parse(run(`
    const { addMessage, listMessages } = await import(${dbUrl});
    console.log(JSON.stringify({ ...listMessages('all'), newMessage: addMessage({ body: 'After migration' }) }));
  `));
  assert.deepEqual(snapshot.messages.find((message) => message.id === 10), {
    id: 10, sender_name: 'Anonymous', body: 'Unreviewed legacy note', status: 'pending',
    created_at: createdAt, processed_at: null,
  });
  assert.deepEqual(snapshot.messages.find((message) => message.id === 11), {
    id: 11, sender_name: 'a'.repeat(40), body: 'Queued legacy note', status: 'approved',
    created_at: createdAt, processed_at: null,
  });
  assert.deepEqual(snapshot.counts, { pending: 3, approved: 1, rejected: 0, processed: 0, all: 4 });
  assert.equal(snapshot.newMessage.id, 45);
  assert.equal(snapshot.newMessage.status, 'pending');
});
