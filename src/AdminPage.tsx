import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AdminMailbox } from './AdminMailbox';
import type { DiaryEntry, DogState } from './useDogSync';

interface AdminOverview {
  soul: string;
  prompt_notes: string;
  prompt_notes_updated_at: string;
  effective_prompt: string;
  state: DogState;
  diary: DiaryEntry[];
}

const TOKEN_KEY = 'dicks-world-admin-token';

function formatTime(iso: string) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function AdminPage() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [tokenInput, setTokenInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [promptDraft, setPromptDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [notice, setNotice] = useState('');
  const [mailboxRevision, setMailboxRevision] = useState(0);

  const apiFetch = useCallback(
    (url: string, init: RequestInit = {}, overrideToken?: string) => {
      const activeToken = overrideToken !== undefined ? overrideToken : token;
      const headers = new Headers(init.headers);
      if (activeToken) {
        headers.set('Authorization', `Bearer ${activeToken}`);
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, { ...init, headers });
    },
    [token],
  );

  const loadOverview = useCallback(
    async (overrideToken?: string) => {
      setLoading(true);
      setAuthError('');
      try {
        const res = await apiFetch('/api/admin/overview', {}, overrideToken);
        if (res.status === 503) {
          setNeedsAuth(true);
          setOverview(null);
          const data = await res.json().catch(() => null);
          setAuthError(data?.error || 'Admin console unavailable (503).');
          return false;
        }
        if (res.status === 401) {
          setNeedsAuth(true);
          setOverview(null);
          if (overrideToken) {
            setAuthError('Invalid ADMIN_API_TOKEN.');
          }
          return false;
        }
        if (!res.ok) {
          throw new Error(`Request failed (${res.status})`);
        }
        const data = (await res.json()) as AdminOverview;
        setOverview(data);
        setPromptDraft(data.prompt_notes);
        setMailboxRevision((revision) => revision + 1);
        setNeedsAuth(false);
        return true;
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to reach server');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [apiFetch],
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setAuthError('Enter your ADMIN_API_TOKEN.');
      return;
    }
    const ok = await loadOverview(trimmed);
    if (ok) {
      sessionStorage.setItem(TOKEN_KEY, trimmed);
      setToken(trimmed);
      setTokenInput('');
    }
  }

  const handleSignOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken('');
    setOverview(null);
    setNeedsAuth(true);
    setNotice('');
  }, []);

  async function handleSavePromptNotes(e: FormEvent) {
    e.preventDefault();
    setSavingNotes(true);
    setNotice('');
    try {
      const res = await apiFetch('/api/admin/prompt-notes', {
        method: 'PUT',
        body: JSON.stringify({ value: promptDraft }),
      });
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (!res.ok) throw new Error('Failed to save prompt notes');
      const saved = (await res.json()) as {
        prompt_notes: string;
        prompt_notes_updated_at: string;
        effective_prompt: string;
      };
      setOverview((prev) => (prev ? { ...prev, ...saved } : prev));
      setNotice('Saved prompt_notes to SQLite.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleTriggerHeartbeat() {
    setTriggering(true);
    setNotice('');
    try {
      const res = await apiFetch('/api/admin/heartbeat', { method: 'POST' });
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (!res.ok) throw new Error('Heartbeat trigger failed');
      const data = (await res.json()) as {
        state: DogState;
        diary: DiaryEntry[];
        prompt: string;
      };
      setOverview((prev) => (prev
        ? { ...prev, state: data.state, diary: data.diary, effective_prompt: data.prompt }
        : prev));
      setMailboxRevision((revision) => revision + 1);
      setNotice(
        `Heartbeat ran — Dick is now ${data.state.mood} at ${data.state.location} (${data.state.energy}% energy).`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Heartbeat failed');
    } finally {
      setTriggering(false);
    }
  }

  if (loading && !overview && !needsAuth) {
    return (
      <main className="admin-page">
        <div className="admin-auth-card">
          <h1>Dick's World · Admin</h1>
          <p className="admin-muted">Loading admin console…</p>
        </div>
      </main>
    );
  }

  if (needsAuth || !overview) {
    return (
      <main className="admin-page">
        <form className="admin-auth-card" onSubmit={handleLogin}>
          <h1>Dick's World · Admin</h1>
          <p className="admin-muted">Enter your `ADMIN_API_TOKEN` to unlock controls.</p>
          <label className="admin-label" htmlFor="admin-token-input">
            Admin Token
          </label>
          <input
            id="admin-token-input"
            type="password"
            className="admin-input"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="ADMIN_API_TOKEN"
            autoComplete="current-password"
            autoFocus
          />
          {authError && <p className="admin-error">{authError}</p>}
          <div className="admin-actions-row">
            <button type="submit" className="admin-btn admin-btn-primary">
              Unlock
            </button>
            <a href="/" className="admin-link">
              Back to living room
            </a>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <h1>Dick's World · Admin</h1>
            <p className="admin-muted">Protected by ADMIN_API_TOKEN</p>
          </div>
          <div className="admin-header-actions">
            <button
              type="button"
              className="admin-btn admin-btn-primary"
              disabled={triggering}
              onClick={handleTriggerHeartbeat}
            >
              {triggering ? 'Running Heartbeat…' : 'Trigger Heartbeat Now'}
            </button>
            <button type="button" className="admin-btn" onClick={() => loadOverview()}>
              Refresh
            </button>
            <a href="/" className="admin-btn">
              Living Room
            </a>
            <button type="button" className="admin-btn" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        </header>

        {notice && (
          <div className="admin-notice" role="status">
            {notice}
          </div>
        )}

        <div className="admin-grid">
          <section className="admin-card" aria-label="Latest state and raw diary">
            <h2>Latest State</h2>
            <dl className="admin-state-grid">
              <div>
                <dt>Location</dt>
                <dd>{overview.state.location}</dd>
              </div>
              <div>
                <dt>Posture</dt>
                <dd>{overview.state.posture}</dd>
              </div>
              <div>
                <dt>Mood</dt>
                <dd>{overview.state.mood}</dd>
              </div>
              <div>
                <dt>Energy</dt>
                <dd>{overview.state.energy}%</dd>
              </div>
              <div className="admin-state-wide">
                <dt>Action</dt>
                <dd>{overview.state.action}</dd>
              </div>
              <div className="admin-state-wide">
                <dt>Updated</dt>
                <dd>{formatTime(overview.state.updated_at)}</dd>
              </div>
            </dl>

            <h3 className="admin-subheading">Raw Diary Log ({overview.diary.length})</h3>
            <pre className="admin-pre admin-diary-log">
              {overview.diary.length === 0
                ? '(no diary entries)'
                : overview.diary
                    .map(
                      (entry) =>
                        `[#${entry.id}] ${entry.created_at} (${entry.mood})\n${entry.entry}`,
                    )
                    .join('\n\n')}
            </pre>
          </section>

          <section className="admin-card" aria-label="Prompt tweaks">
            <h2>Prompt Tweaks</h2>
            <p className="admin-muted">
              `SOUL.md` is read-only. `prompt_notes` is stored in SQLite and appended on every
              heartbeat.
            </p>

            <h3 className="admin-subheading">SOUL.md (read-only core)</h3>
            <pre className="admin-pre admin-soul">{overview.soul || '(SOUL.md not found)'}</pre>

            <form onSubmit={handleSavePromptNotes} className="admin-form">
              <div className="admin-label-row">
                <label className="admin-label" htmlFor="prompt-notes-input">
                  Live `prompt_notes`
                </label>
                <span className="admin-timestamp">
                  Saved: {formatTime(overview.prompt_notes_updated_at)}
                </span>
              </div>
              <textarea
                id="prompt-notes-input"
                className="admin-textarea"
                rows={5}
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                placeholder="e.g. Dick is currently obsessed with the red delivery van outside and feeling extra dramatic."
              />
              <div className="admin-actions-row">
                <button
                  type="submit"
                  className="admin-btn admin-btn-primary"
                  disabled={savingNotes}
                >
                  {savingNotes ? 'Saving…' : 'Save Prompt Notes'}
                </button>
              </div>
            </form>
          </section>
        </div>

        <AdminMailbox apiFetch={apiFetch} revision={mailboxRevision} onUnauthorized={handleSignOut} />
      </div>
    </main>
  );
}
