import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';

process.env.DB_PATH = ':memory:';

const { createAppServer } = await import('./index.js');

const adminRoutes = [
  ['GET', '/overview'],
  ['GET', '/messages'],
  ['PATCH', '/messages/1', { status: 'approved' }],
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

  const request = (method, path, body, credentials = {}) =>
    fetch(baseUrl + path, {
      method,
      headers: { ...credentials, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
    });
  request.baseUrl = baseUrl;
  return request;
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

    const submitted = await request('POST', '/api/messages', { sender_name: 'Visitor', body: 'Hello Dick' });
    assert.equal(submitted.status, 201);
    assert.deepEqual(await submitted.json(), { ok: true, message: "Delivered to Dick's mailbox for review." });
    const pending = await admin('GET', '/messages');
    const pendingData = await pending.json();
    const message = pendingData.messages.find((row) => row.body === 'Hello Dick');
    assert.equal(message.sender_name, 'Visitor');
    assert.equal(message.status, 'pending');
    assert.equal(message.processed_at, null);
    assert.equal(new Date(message.created_at).toISOString(), message.created_at);
    const messagePath = `/messages/${message.id}`;

    const overview = await request('GET', '/api/admin/overview', undefined, { 'x-api-key': token });
    assert.equal(overview.status, 200);
    const overviewData = await overview.json();
    assert.ok(overviewData.messages.some((row) => row.id === message.id));
    assert.deepEqual(overviewData.message_counts, pendingData.counts);

    const updated = await admin('PATCH', messagePath, { status: 'approved' });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).status, 'approved');
    const queued = await (await admin('GET', '/messages?status=approved')).json();
    assert.deepEqual(queued.messages.map((row) => row.id), [message.id]);
    assert.equal(queued.total, 1);
    assert.equal(queued.counts.pending, pendingData.counts.pending - 1);

    const saved = await admin('PUT', '/prompt-notes', { value: 'Admin test notes' });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).prompt_notes, 'Admin test notes');

    const heartbeat = await admin('POST', '/heartbeat');
    assert.equal(heartbeat.status, 200);
    const result = await heartbeat.json();
    assert.match(result.prompt, /Admin test notes/);
    assert.ok(result.diary.some((entry) => entry.id === result.diaryEntry.id));
    assert.deepEqual(result.processedMessageIds, [message.id]);
    assert.equal(result.message_counts.processed, 1);
    const processed = await (await admin('GET', '/messages?status=processed')).json();
    assert.deepEqual(processed.messages, result.messages.filter((row) => row.status === 'processed'));
    assert.equal(processed.messages[0].processed_at, result.triggeredAt);

    const rejected = await admin('PATCH', messagePath, { status: 'rejected' });
    assert.equal((await rejected.json()).status, 'rejected');
    const filtered = await (await admin('GET', '/messages?status=rejected')).json();
    assert.equal(filtered.total, 1);
    assert.equal(filtered.messages[0].id, message.id);
    assert.equal(filtered.messages[0].processed_at, null);

    assert.equal((await admin('DELETE', messagePath)).status, 204);
    const mailbox = await admin('GET', '/messages?status=all');
    assert.equal(mailbox.status, 200);
    const all = await mailbox.json();
    assert.ok(!all.messages.some((row) => row.id === message.id));
    assert.equal(all.total, all.counts.all);
    assert.equal(all.counts.rejected, 0);
    assert.equal((await admin('PATCH', messagePath, { status: 'approved' })).status, 404);
    assert.equal((await admin('DELETE', messagePath)).status, 404);
    assert.equal((await admin('GET', '/messages?status=bogus')).status, 400);
    assert.equal((await admin('PATCH', '/messages/1', { status: 'processed' })).status, 400);
    assert.equal((await admin('PATCH', '/messages/1', {})).status, 400);
  });
});

describe('POST /api/messages', () => {
  it('validates sanitized input and stores only pending messages', async (t) => {
    const token = 'admin-test-token';
    const request = await startTestServer(t, token);
    for (const body of [
      {}, { body: 123 }, { body: '  <b></b>  ' }, { body: 'x'.repeat(281) },
      { body: 'Hi', sender_name: 'x'.repeat(41) }, { body: 'Hi', sender_name: true },
    ]) {
      const res = await request('POST', '/api/messages', body);
      assert.equal(res.status, 400);
      assert.ok((await res.json()).error);
    }

    const name = 'n'.repeat(40);
    const note = 'm'.repeat(280);
    for (const payload of [
      { body: 'Anonymous test', status: 'approved' },
      { sender_name: ' <i></i> ', body: 'Blank name test' },
      { sender_name: ` <i>${name}</i> `, body: ` <b title=">">${note}</b> ` },
    ]) {
      assert.equal((await request('POST', '/api/messages', payload)).status, 201);
    }

    const pending = await request('GET', '/api/admin/messages', undefined, { 'x-api-key': token });
    const { messages } = await pending.json();
    const byBody = new Map(messages.map((message) => [message.body, message]));
    assert.equal(byBody.get('Anonymous test').sender_name, 'Anonymous');
    assert.equal(byBody.get('Blank name test').sender_name, 'Anonymous');
    assert.equal(byBody.get(note).sender_name, name);
    assert.ok(messages.every((message) => message.status === 'pending' && message.processed_at === null));
    assert.equal((await request('GET', '/api/messages')).status, 404);
  });

  it('limits submissions per IP and resets after ten minutes', async (t) => {
    const request = await startTestServer(t, 'admin-test-token');
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    for (let index = 0; index < 3; index++) {
      assert.equal((await request('POST', '/api/messages', { body: 'First IP' })).status, 201);
    }
    now += 10 * 60 * 1000 - 1;
    const blocked = await request('POST', '/api/messages', { body: 'First IP' }, {
      'X-Forwarded-For': '192.0.2.1',
    });
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).error, /try again later/i);

    const secondIpStatus = await new Promise((resolve, reject) => {
      const body = JSON.stringify({ body: 'Second IP' });
      const req = http.request(request.baseUrl + '/api/messages', {
        method: 'POST',
        localAddress: '127.0.0.2',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end(body);
    });
    assert.equal(secondIpStatus, 201);
    now++;
    assert.equal((await request('POST', '/api/messages', { body: 'First IP' })).status, 201);
  });
});
