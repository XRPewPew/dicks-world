import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { WebSocket } from 'ws';

process.env.DB_PATH = ':memory:';

const { addMessage, getDiaryEntries, getDogState, getFlaggedMessages, updateDogState, updateMessage } = await import('./db.js');
const {
  DEFAULT_HEARTBEAT_INTERVAL_MS,
  FALLBACK_SOUL,
  MAX_HEARTBEAT_INTERVAL_MS,
  applyHeartbeatGuardrails,
  clampEnergy,
  decideFallbackHeartbeat,
  parseHeartbeatDecision,
  parseHeartbeatIntervalMs,
  readSoul,
  runHeartbeat,
  startHeartbeatScheduler,
  stripThinkAndFences,
} = await import('./heartbeat.js');
const { createAppServer } = await import('./index.js');

function createMockLogger() {
  const warnings = [];
  const errors = [];
  return {
    warnings,
    errors,
    warn(msg) {
      warnings.push(String(msg));
    },
    error(msg) {
      errors.push(String(msg));
    },
    log() {},
  };
}

describe('SOUL.md integration', () => {
  it('reads SOUL.md from repo root', () => {
    const logger = createMockLogger();
    const soul = readSoul({ logger });
    assert.match(soul, /Dick/i);
    assert.equal(logger.warnings.length, 0);
  });

  it('logs a warning and falls back to hardcoded summary when SOUL.md is missing', () => {
    const logger = createMockLogger();
    const missingPath = path.join(process.cwd(), 'NON_EXISTENT_SOUL.md');
    const soul = readSoul({ soulPath: missingPath, logger });
    assert.equal(soul, FALLBACK_SOUL);
    assert.equal(logger.warnings.length, 1);
    assert.match(logger.warnings[0], /SOUL\.md not found/i);
  });
});

describe('JSON parsing and <think> / code-fence stripping', () => {
  const validPayload = {
    nextLocation: 'window',
    posture: 'biped',
    action: 'Watching a suspicious delivery van',
    newMood: 'alert',
    diaryEntry: 'Stood by the window to inspect a parcel van. False alarm, no biscuits.',
    energyDelta: -5,
  };

  it('parses raw JSON matching the schema', () => {
    const parsed = parseHeartbeatDecision(JSON.stringify(validPayload));
    assert.deepEqual(parsed, validPayload);
  });

  it('strips <think>...</think> blocks and markdown code fences before JSON.parse', () => {
    const raw = `<think>
Let me think carefully about what Dick should do next.
He has plenty of energy, so maybe the window!
</think>
\`\`\`json
${JSON.stringify(validPayload, null, 2)}
\`\`\``;
    const cleaned = stripThinkAndFences(raw);
    assert.ok(!cleaned.includes('<think>'));
    assert.ok(!cleaned.includes('```'));

    const parsed = parseHeartbeatDecision(raw);
    assert.deepEqual(parsed, validPayload);
  });

  it('rejects invalid enums and out-of-range energyDelta', () => {
    assert.throws(
      () => parseHeartbeatDecision(JSON.stringify({ ...validPayload, nextLocation: 'kitchen' })),
      /Invalid nextLocation/,
    );
    assert.throws(
      () => parseHeartbeatDecision(JSON.stringify({ ...validPayload, posture: 'flying' })),
      /Invalid posture/,
    );
    assert.throws(
      () => parseHeartbeatDecision(JSON.stringify({ ...validPayload, energyDelta: 45 })),
      /energyDelta/,
    );
    assert.throws(
      () => parseHeartbeatDecision(JSON.stringify({ ...validPayload, energyDelta: -20 })),
      /energyDelta/,
    );
    assert.throws(
      () => parseHeartbeatDecision(JSON.stringify({ ...validPayload, energyDelta: 5.5 })),
      /energyDelta/,
    );
  });
});

describe('Hard guardrails (energy clamping and energy < 20 override)', () => {
  it('clamps energy between 0 and 100', () => {
    assert.equal(clampEnergy(-25), 0);
    assert.equal(clampEnergy(140), 100);
    assert.equal(clampEnergy(64.6), 65);

    const guarded = applyHeartbeatGuardrails(
      {
        nextLocation: 'bed',
        posture: 'quadruped',
        action: 'Sunbathing on the bed',
        newMood: 'cozy',
        diaryEntry: 'Soaked up the afternoon sunbeam.',
        energyDelta: 25,
      },
      { energy: 92 },
    );
    assert.equal(guarded.energy, 100);
    assert.equal(guarded.overridden, false);
  });

  it('overrides to bed + quadruped when current energy < 20', () => {
    const guarded = applyHeartbeatGuardrails(
      {
        nextLocation: 'window',
        posture: 'biped',
        action: 'Patrolling for squirrels',
        newMood: 'alert',
        diaryEntry: 'Checking the oak tree again.',
        energyDelta: -10,
      },
      { energy: 15 },
    );

    assert.equal(guarded.location, 'bed');
    assert.equal(guarded.posture, 'quadruped');
    assert.equal(guarded.overridden, true);
    assert.ok(guarded.energy > 15 && guarded.energy <= 100);
  });

  it('overrides to bed + quadruped when resulting energy < 20', () => {
    const guarded = applyHeartbeatGuardrails(
      {
        nextLocation: 'desk',
        posture: 'biped',
        action: 'Tinkering at the desk',
        newMood: 'focused',
        diaryEntry: 'Reorganizing my squeaky toy inventory.',
        energyDelta: -12,
      },
      { energy: 25 },
    );

    assert.equal(guarded.location, 'bed');
    assert.equal(guarded.posture, 'quadruped');
    assert.equal(guarded.overridden, true);
    assert.ok(guarded.energy >= 20 && guarded.energy <= 100);
  });
});

describe('LLM heartbeat execution and deterministic fallback brain', () => {
  it('calls OpenAI-compatible /chat/completions and persists state + diary', async () => {
    updateDogState({ location: 'bed', posture: 'quadruped', energy: 80, mood: 'cozy', action: 'Resting' });
    const logger = createMockLogger();

    let capturedUrl = '';
    let capturedBody = null;
    const mockFetch = async (url, init) => {
      capturedUrl = url;
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: `<think>Time to check the street.</think>{"nextLocation":"window","posture":"biped","action":"Scanning for squirrels","newMood":"curious","diaryEntry":"Stood up at the window to inspect the street. Very quiet today.","energyDelta":-6}`,
                },
              },
            ],
          };
        },
      };
    };

    const result = await runHeartbeat({
      apiKey: 'test-key',
      baseUrl: 'https://openrouter.ai/api/v1/',
      model: 'qwen/qwen3.8-27b:free',
      fetchImpl: mockFetch,
      logger,
    });

    assert.equal(capturedUrl, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(capturedBody.model, 'qwen/qwen3.8-27b:free');
    assert.equal(capturedBody.messages.length, 2);
    assert.match(capturedBody.messages[1].content, /Last 5 Diary Entries/);
    assert.equal(result.source, 'llm');
    assert.equal(result.state.location, 'window');
    assert.equal(result.state.posture, 'biped');
    assert.equal(result.state.energy, 74);
    assert.equal(getDogState().location, 'window');
    assert.equal(getDiaryEntries(1)[0].entry, result.diaryEntry.entry);
  });

  it('falls back to deterministic rule-based brain when LLM_API_KEY is missing', async () => {
    updateDogState({ location: 'bed', posture: 'quadruped', energy: 70, mood: 'cozy', action: 'Resting' });
    const logger = createMockLogger();

    const result = await runHeartbeat({
      apiKey: '',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'qwen/qwen3.8-27b:free',
      logger,
    });

    assert.equal(result.source, 'fallback');
    assert.equal(result.state.location, 'desk');
    assert.equal(result.state.posture, 'biped');
  });

  it('falls back gracefully when LLM request fails or returns invalid JSON', async () => {
    updateDogState({ location: 'desk', posture: 'biped', energy: 65, mood: 'focused', action: 'Writing' });
    const logger = createMockLogger();

    const failingFetch = async () => {
      throw new Error('ECONNREFUSED');
    };

    const result = await runHeartbeat({
      apiKey: 'test-key',
      baseUrl: 'http://localhost:1234/v1',
      model: 'local-model',
      fetchImpl: failingFetch,
      logger,
    });

    assert.equal(result.source, 'fallback');
    assert.equal(result.state.location, 'window');
    assert.equal(logger.warnings.length, 1);
    assert.match(logger.warnings[0], /ECONNREFUSED/);

    const fallbackLowEnergy = decideFallbackHeartbeat({ location: 'window', energy: 12 }, []);
    assert.equal(fallbackLowEnergy.nextLocation, 'bed');
    assert.equal(fallbackLowEnergy.posture, 'quadruped');
  });

  it('keeps flagged mail queued when a low-energy heartbeat rests instead of reading mail', async () => {
    const msg = addMessage({ sender: 'Alice', body: 'Check the porch for treats!' });
    updateMessage(msg.id, { flagged_for_heartbeat: true });
    updateDogState({ location: 'window', posture: 'biped', energy: 10, mood: 'tired', action: 'Patrolling' });

    const result = await runHeartbeat({
      apiKey: '',
      logger: createMockLogger(),
    });

    assert.equal(result.overridden, true);
    assert.equal(result.state.location, 'bed');
    assert.equal(result.state.posture, 'quadruped');
    assert.deepEqual(result.processedMessageIds, []);
    assert.ok(getFlaggedMessages().some((m) => m.id === msg.id));

    updateMessage(msg.id, { flagged_for_heartbeat: false });
  });

  it('preserves newly updated admin replies flagged while an LLM heartbeat is in flight', async () => {
    for (const existing of getFlaggedMessages()) {
      updateMessage(existing.id, { flagged_for_heartbeat: false });
    }
    const msg = addMessage({ sender: 'Bob', body: 'Hello Dick!' });
    updateMessage(msg.id, { flagged_for_heartbeat: true });
    updateDogState({ location: 'bed', posture: 'quadruped', energy: 80, mood: 'cozy', action: 'Resting' });

    const mockFetch = async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      updateMessage(msg.id, {
        admin_reply: 'Tell Bob thanks for the bone!',
        flagged_for_heartbeat: true,
      });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    nextLocation: 'desk',
                    posture: 'biped',
                    action: 'Reading mail from Bob',
                    newMood: 'intrigued',
                    diaryEntry: 'Read a note from Bob at the desk.',
                    energyDelta: -5,
                  }),
                },
              },
            ],
          };
        },
      };
    };

    const result = await runHeartbeat({
      apiKey: 'test-key',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'qwen/qwen3.8-27b:free',
      fetchImpl: mockFetch,
      logger: createMockLogger(),
    });

    assert.deepEqual(result.processedMessageIds, []);
    const stillFlagged = getFlaggedMessages().find((m) => m.id === msg.id);
    assert.ok(stillFlagged);
    assert.equal(stillFlagged.admin_reply, 'Tell Bob thanks for the bone!');

    const readOnlyFetch = async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      updateMessage(msg.id, { is_read: true });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    nextLocation: 'desk',
                    posture: 'biped',
                    action: 'Replying to Bob at the desk',
                    newMood: 'happy',
                    diaryEntry: 'Thanked Bob for the bone at the desk.',
                    energyDelta: -5,
                  }),
                },
              },
            ],
          };
        },
      };
    };

    const secondResult = await runHeartbeat({
      apiKey: 'test-key',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'qwen/qwen3.8-27b:free',
      fetchImpl: readOnlyFetch,
      logger: createMockLogger(),
    });

    assert.deepEqual(secondResult.processedMessageIds, [msg.id]);
    assert.equal(
      getFlaggedMessages().find((m) => m.id === msg.id),
      undefined,
    );
  });
});

describe('POST /api/trigger-heartbeat auth and WebSocket broadcast', () => {
  async function startTestServer(options = {}) {
    const logger = createMockLogger();
    const instance = createAppServer({
      enableScheduler: false,
      heartbeatOptions: { apiKey: '' },
      logger,
      ...options,
    });

    await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
    const { port } = instance.server.address();
    return {
      ...instance,
      baseUrl: `http://127.0.0.1:${port}`,
      wsUrl: `ws://127.0.0.1:${port}/ws`,
      close: () => new Promise((resolve) => instance.server.close(resolve)),
    };
  }

  it('enforces ADMIN_API_TOKEN via Bearer or x-api-key and broadcasts updates over WebSocket', async () => {
    const srv = await startTestServer({ adminApiToken: 'super-secret-token' });
    try {
      const noAuth = await fetch(`${srv.baseUrl}/api/trigger-heartbeat`, { method: 'POST' });
      assert.equal(noAuth.status, 401);

      const badAuth = await fetch(`${srv.baseUrl}/api/trigger-heartbeat`, {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
      });
      assert.equal(badAuth.status, 401);

      const received = [];
      const ws = new WebSocket(srv.wsUrl);
      await new Promise((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
      ws.on('message', (data) => {
        received.push(JSON.parse(data.toString()));
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      received.length = 0;

      const bearerRes = await fetch(`${srv.baseUrl}/api/trigger-heartbeat`, {
        method: 'POST',
        headers: { Authorization: 'Bearer super-secret-token' },
      });
      assert.equal(bearerRes.status, 200);
      const bearerBody = await bearerRes.json();
      assert.ok(bearerBody.state);
      assert.ok(bearerBody.diaryEntry);

      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.ok(received.some((m) => m.type === 'state'));
      assert.ok(received.some((m) => m.type === 'diary'));
      ws.close();

      const apiKeyRes = await fetch(`${srv.baseUrl}/api/trigger-heartbeat`, {
        method: 'POST',
        headers: { 'x-api-key': 'super-secret-token' },
      });
      assert.equal(apiKeyRes.status, 200);
    } finally {
      await srv.close();
    }
  });

  it('allows POST /api/trigger-heartbeat when ADMIN_API_TOKEN is unset in local dev', async () => {
    const srv = await startTestServer({ adminApiToken: '' });
    try {
      const res = await fetch(`${srv.baseUrl}/api/trigger-heartbeat`, { method: 'POST' });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(body.state);
      assert.ok(body.diaryEntry);
    } finally {
      await srv.close();
    }
  });

  it('serializes concurrent heartbeats so manual triggers do not overwrite scheduled progress', async () => {
    updateDogState({ location: 'bed', posture: 'quadruped', energy: 80, mood: 'cozy', action: 'Resting' });

    let callCount = 0;
    const slowFetch = async () => {
      const myCall = ++callCount;
      await new Promise((resolve) => setTimeout(resolve, myCall === 1 ? 60 : 10));
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    nextLocation: myCall === 1 ? 'desk' : 'window',
                    posture: 'biped',
                    action: `Action ${myCall}`,
                    newMood: 'focused',
                    diaryEntry: `Completed heartbeat ${myCall}.`,
                    energyDelta: -10,
                  }),
                },
              },
            ],
          };
        },
      };
    };

    const srv = await startTestServer({
      adminApiToken: '',
      heartbeatOptions: {
        apiKey: 'test-key',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'qwen/qwen3.8-27b:free',
        fetchImpl: slowFetch,
      },
    });

    try {
      const scheduledPromise = srv.executeAndBroadcastHeartbeat();
      const manualPromise = fetch(`${srv.baseUrl}/api/trigger-heartbeat`, { method: 'POST' }).then(
        (r) => r.json(),
      );

      const [first, second] = await Promise.all([scheduledPromise, manualPromise]);
      assert.equal(first.state.energy, 70);
      assert.equal(second.state.energy, 60);
      assert.equal(getDogState().energy, 60);
    } finally {
      await srv.close();
    }
  });
});

describe('Heartbeat scheduler configuration', () => {
  it('parses HEARTBEAT_INTERVAL_MS with 300000ms default and clamps to Node timer limit', () => {
    assert.equal(parseHeartbeatIntervalMs(undefined), DEFAULT_HEARTBEAT_INTERVAL_MS);
    assert.equal(parseHeartbeatIntervalMs('not-a-number'), DEFAULT_HEARTBEAT_INTERVAL_MS);
    assert.equal(parseHeartbeatIntervalMs('-100'), DEFAULT_HEARTBEAT_INTERVAL_MS);
    assert.equal(parseHeartbeatIntervalMs('60000'), 60000);
    assert.equal(parseHeartbeatIntervalMs(String(30 * 24 * 60 * 60 * 1000)), MAX_HEARTBEAT_INTERVAL_MS);
  });

  it('fires scheduled ticks and stops cleanly', async () => {
    let ticks = 0;
    const scheduler = startHeartbeatScheduler({
      intervalMs: 25,
      onTick: async () => {
        ticks += 1;
      },
      logger: createMockLogger(),
    });
    await new Promise((resolve) => setTimeout(resolve, 70));
    scheduler.stop();
    assert.ok(ticks >= 1);
  });
});
