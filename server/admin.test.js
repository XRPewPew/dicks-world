import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.DB_PATH = ':memory:';

const { createAppServer } = await import('./index.js');

const adminRoutes = [
  ['GET', '/overview'],
  ['GET', '/messages'],
  ['PATCH', '/messages/1', { is_read: true }],
  ['DELETE', '/messages/1'],
  ['PUT', '/prompt-notes', { value: 'Admin test notes' }],
  ['POST', '/heartbeat'],
];

async function startTestServer(t, token) {
  const previousToken = process.env.ADMIN_API_TOKEN;
  t.after(() => {
    if (previousToken === undefined) delete process.env.ADMIN_API_TOKEN;
    else process.env.ADMIN_API_TOKEN = previousToken;
  });
  if (token === undefined) delete process.env.ADMIN_API_TOKEN;
  else process.env.ADMIN_API_TOKEN = token;

  const { server } = createAppServer({
    enableScheduler: false,
    heartbeatOptions: { apiKey: '' },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return (method, path, body, credentials = {}) =>
    fetch(baseUrl + path, {
      method,
      headers: { ...credentials, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
}

describe('/api/admin authentication', () => {
  for (const [label, token] of [['unset', undefined], ['whitespace-only', '  \t  ']]) {
    it(`fails closed when ADMIN_API_TOKEN is ${label}`, async (t) => {
      const request = await startTestServer(t, token);
      for (const [method, path, body] of adminRoutes) {
        const res = await request(method, '/api/admin' + path, body);
        assert.equal(res.status, 503, `${method} ${path}`);
        assert.deepEqual(await res.json(), { error: 'ADMIN_API_TOKEN is not configured.' });
      }
      const legacyHeartbeat = await request('POST', '/api/trigger-heartbeat');
      assert.equal(legacyHeartbeat.status, 200);
      await legacyHeartbeat.json();
    });
  }

  it('returns 401 for missing or wrong credentials when ADMIN_API_TOKEN is set', async (t) => {
    const request = await startTestServer(t, 'admin-test-token');
    for (const credentials of [{}, { Authorization: 'Bearer wrong-token' }]) {
      for (const [method, path, body] of adminRoutes) {
        const res = await request(method, '/api/admin' + path, body, credentials);
        assert.equal(res.status, 401, `${method} ${path}`);
        assert.deepEqual(await res.json(), { error: 'Unauthorized' });
      }
    }
  });

  it('allows reading and changing admin data with valid credentials', async (t) => {
    const token = 'admin-test-token';
    const request = await startTestServer(t, token);
    const admin = (method, path, body) =>
      request(method, '/api/admin' + path, body, { Authorization: `Bearer ${token}` });

    const submitted = await request('POST', '/api/messages', { sender: 'Visitor', body: 'Hello Dick' });
    assert.equal(submitted.status, 201);
    const message = await submitted.json();
    const messagePath = `/messages/${message.id}`;

    const overview = await request('GET', '/api/admin/overview', undefined, { 'x-api-key': token });
    assert.equal(overview.status, 200);
    assert.ok((await overview.json()).messages.some((row) => row.id === message.id));

    const updated = await admin('PATCH', messagePath, { is_read: true });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).is_read, true);

    const saved = await admin('PUT', '/prompt-notes', { value: 'Admin test notes' });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).prompt_notes, 'Admin test notes');

    const heartbeat = await admin('POST', '/heartbeat');
    assert.equal(heartbeat.status, 200);
    const result = await heartbeat.json();
    assert.match(result.prompt, /Admin test notes/);
    assert.ok(result.diary.some((entry) => entry.id === result.diaryEntry.id));

    assert.equal((await admin('DELETE', messagePath)).status, 204);
    const mailbox = await admin('GET', '/messages');
    assert.equal(mailbox.status, 200);
    assert.ok(!(await mailbox.json()).messages.some((row) => row.id === message.id));
  });
});
