import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AdminMailbox } from './AdminMailbox';
import type { DiaryEntry, DogState } from './useDogSync';

interface VisitorMessage {
  id: number;
  sender: string;
  body: string;
  is_read: boolean;
  flagged_for_heartbeat: boolean;
  admin_reply: string;
  created_at: string;
  updated_at: string;
}

interface AdminOverview {
  auth_required: boolean;
  soul: string;
  prompt_notes: string;
  prompt_notes_updated_at: string;
  effective_prompt: string;
  state: DogState;
  diary: DiaryEntry[];
  messages: VisitorMessage[];
  messages_total: number;
}

type InboxFilter = 'all' | 'unread' | 'flagged';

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
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [busyMessageId, setBusyMessageId] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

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
        setReplyDrafts(
          Object.fromEntries(data.messages.map((m) => [m.id, m.admin_reply])),
        );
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
        messages: VisitorMessage[];
        messages_total: number;
        processedMessageIds: number[];
        prompt: string;
      };
      const processed = new Set(data.processedMessageIds ?? []);
      setOverview((prev) => {
        if (!prev) return prev;
        const existingUpdated = prev.messages.map((m) =>
          processed.has(m.id) ? { ...m, flagged_for_heartbeat: false, is_read: true } : m,
        );
        const existingIds = new Set(existingUpdated.map((m) => m.id));
        const newlyArrived = data.messages.filter((m) => !existingIds.has(m.id));
        return {
          ...prev,
          state: data.state,
          diary: data.diary,
          messages: [...newlyArrived, ...existingUpdated],
          messages_total: data.messages_total,
          effective_prompt: data.prompt,
        };
      });
      setNotice(
        `Heartbeat ran — Dick is now ${data.state.mood} at ${data.state.location} (${data.state.energy}% energy).`,
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Heartbeat failed');
    } finally {
      setTriggering(false);
    }
  }

  async function patchMessage(
    id: number,
    patch: Partial<Pick<VisitorMessage, 'is_read' | 'flagged_for_heartbeat' | 'admin_reply'>>,
  ) {
    setBusyMessageId(id);
    setNotice('');
    try {
      const res = await apiFetch(`/api/admin/messages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (!res.ok) throw new Error('Failed to update message');
      const updated = (await res.json()) as VisitorMessage;
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) => (m.id === id ? updated : m)),
            }
          : prev,
      );
      if (patch.admin_reply !== undefined) {
        setReplyDrafts((prev) => ({ ...prev, [id]: updated.admin_reply }));
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyMessageId(null);
    }
  }

  async function handleDeleteMessage(id: number) {
    setBusyMessageId(id);
    setNotice('');
    try {
      const res = await apiFetch(`/api/admin/messages/${id}`, { method: 'DELETE' });
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (!res.ok) throw new Error('Failed to delete message');
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.filter((m) => m.id !== id),
              messages_total: Math.max(0, prev.messages_total - 1),
            }
          : prev,
      );
      setNotice('Message deleted.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyMessageId(null);
    }
  }

  async function handleLoadMoreMessages() {
    if (!overview) return;
    setLoadingMore(true);
    try {
      const res = await apiFetch(
        `/api/admin/messages?limit=200&offset=${overview.messages.length}`,
      );
      if (res.status === 401) {
        handleSignOut();
        return;
      }
      if (!res.ok) throw new Error('Failed to load older messages');
      const data = (await res.json()) as { messages: VisitorMessage[]; total: number };
      setOverview((prev) => {
        if (!prev) return prev;
        const existingIds = new Set(prev.messages.map((m) => m.id));
        const extra = data.messages.filter((m) => !existingIds.has(m.id));
        return {
          ...prev,
          messages: [...prev.messages, ...extra],
          messages_total: data.total,
        };
      });
      setReplyDrafts((prev) => {
        const next = { ...prev };
        for (const m of data.messages) {
          if (next[m.id] === undefined) next[m.id] = m.admin_reply;
        }
        return next;
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to load messages');
    } finally {
      setLoadingMore(false);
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

  const unreadCount = overview.messages.filter((m) => !m.is_read).length;
  const flaggedCount = overview.messages.filter((m) => m.flagged_for_heartbeat).length;
  const visibleMessages = overview.messages.filter((m) => {
    if (filter === 'unread') return !m.is_read;
    if (filter === 'flagged') return m.flagged_for_heartbeat;
    return true;
  });

  return (
    <main className="admin-page">
      <div className="admin-shell">
        <header className="admin-header">
          <div>
            <h1>Dick's World · Admin</h1>
            <p className="admin-muted">
              {overview.auth_required
                ? 'Protected by ADMIN_API_TOKEN'
                : 'Local dev mode (ADMIN_API_TOKEN unset)'}
            </p>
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
            {overview.auth_required && (
              <button type="button" className="admin-btn" onClick={handleSignOut}>
                Sign out
              </button>
            )}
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

        <AdminMailbox apiFetch={apiFetch} refreshKey={overview} onUnauthorized={handleSignOut} />

        <section className="admin-card" aria-label="Visitor inbox">
          <div className="admin-inbox-header">
            <h2>Inbox / Mailbox</h2>
            <div className="admin-filters" role="group" aria-label="Filter messages">
              <button
                type="button"
                className="admin-chip"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                All ({overview.messages.length})
              </button>
              <button
                type="button"
                className="admin-chip"
                aria-pressed={filter === 'unread'}
                onClick={() => setFilter('unread')}
              >
                Unread ({unreadCount})
              </button>
              <button
                type="button"
                className="admin-chip"
                aria-pressed={filter === 'flagged'}
                onClick={() => setFilter('flagged')}
              >
                Flagged ({flaggedCount})
              </button>
            </div>
          </div>

          {visibleMessages.length === 0 ? (
            <p className="admin-muted">No messages in this view.</p>
          ) : (
            <ul className="admin-message-list">
              {visibleMessages.map((msg) => {
                const busy = busyMessageId === msg.id;
                const draft = replyDrafts[msg.id] ?? '';
                return (
                  <li
                    key={msg.id}
                    className={`admin-message ${msg.is_read ? 'is-read' : 'is-unread'}`}
                  >
                    <div className="admin-message-top">
                      <div className="admin-message-sender">
                        <strong>{msg.sender}</strong>
                        <span className="admin-badge">
                          {msg.is_read ? 'Read' : 'Unread'}
                        </span>
                        {msg.flagged_for_heartbeat && (
                          <span className="admin-badge admin-badge-flag">
                            Next heartbeat
                          </span>
                        )}
                      </div>
                      <time className="admin-timestamp" dateTime={msg.created_at}>
                        {formatTime(msg.created_at)}
                      </time>
                    </div>

                    <p className="admin-message-body">{msg.body}</p>

                    <div className="admin-reply-row">
                      <input
                        type="text"
                        className="admin-input"
                        value={draft}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                        }
                        placeholder="Optional reply or note for Dick's next heartbeat…"
                      />
                      <button
                        type="button"
                        className="admin-btn"
                        disabled={busy}
                        onClick={() =>
                          patchMessage(msg.id, {
                            admin_reply: draft,
                            flagged_for_heartbeat: true,
                          })
                        }
                      >
                        Reply &amp; Flag
                      </button>
                    </div>

                    <div className="admin-message-actions">
                      <button
                        type="button"
                        className="admin-btn"
                        disabled={busy}
                        onClick={() => patchMessage(msg.id, { is_read: !msg.is_read })}
                      >
                        {msg.is_read ? 'Mark unread' : 'Mark as read'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn"
                        disabled={busy}
                        onClick={() =>
                          patchMessage(msg.id, {
                            flagged_for_heartbeat: !msg.flagged_for_heartbeat,
                          })
                        }
                      >
                        {msg.flagged_for_heartbeat
                          ? 'Unflag heartbeat'
                          : 'Flag for heartbeat'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-danger"
                        disabled={busy}
                        onClick={() => handleDeleteMessage(msg.id)}
                      >
                        Delete spam
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {overview.messages.length < overview.messages_total && (
            <div className="admin-actions-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="admin-btn"
                disabled={loadingMore}
                onClick={handleLoadMoreMessages}
              >
                {loadingMore
                  ? 'Loading…'
                  : `Load older messages (${overview.messages_total - overview.messages.length} remaining)`}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
