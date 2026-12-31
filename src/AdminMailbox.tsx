import { useCallback, useEffect, useState } from 'react';

interface VisitorNote {
  id: number;
  sender_name: string;
  message: string;
  status: 'pending' | 'read' | 'dismissed';
  created_at: string;
}

interface Props {
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Changes whenever the console reloads or a heartbeat runs. */
  refreshKey: unknown;
  onUnauthorized: () => void;
}

export function AdminMailbox({ apiFetch, refreshKey, onUnauthorized }: Props) {
  const [notes, setNotes] = useState<VisitorNote[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(100);
  const [error, setError] = useState('');

  const request = useCallback(
    async (url: string, init?: RequestInit) => {
      const res = await apiFetch(url, init);
      if (res.status === 401) onUnauthorized();
      if (!res.ok) throw new Error(`Mailbox request failed (${res.status})`);
      return res;
    },
    [apiFetch, onUnauthorized],
  );

  const load = useCallback(async () => {
    try {
      const res = await request(`/api/admin/mailbox?limit=${limit}`);
      const data = (await res.json()) as { notes: VisitorNote[]; total: number };
      setNotes(data.notes);
      setTotal(data.total);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the mailbox');
    }
  }, [request, limit]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function act(id: number, init: RequestInit) {
    try {
      await request(`/api/admin/mailbox/${id}`, init);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mailbox action failed');
    }
  }

  const pending = notes.filter((note) => note.status === 'pending').length;

  return (
    <section className="admin-card" aria-label="Visitor mailbox">
      <div className="admin-inbox-header">
        <h2>Visitor Mailbox</h2>
        <span className="admin-muted">
          {pending} pending · {total} total
        </span>
      </div>
      <p className="admin-muted">
        Dick reads up to 3 pending notes per heartbeat. Dismiss one to keep it from him.
      </p>
      {error && <p className="admin-error">{error}</p>}
      {notes.length === 0 ? (
        <p className="admin-muted">No notes yet.</p>
      ) : (
        <ul className="admin-message-list" style={{ marginTop: 12 }}>
          {notes.map((note) => (
            <li
              key={note.id}
              className={`admin-message ${note.status === 'pending' ? 'is-unread' : ''}`}
            >
              <div className="admin-message-top">
                <div className="admin-message-sender">
                  <strong>{note.sender_name}</strong>
                  <span className="admin-badge">{note.status}</span>
                </div>
                <time className="admin-timestamp" dateTime={note.created_at}>
                  {new Date(note.created_at).toLocaleString()}
                </time>
              </div>
              <p className="admin-message-body">{note.message}</p>
              <div className="admin-message-actions">
                <button
                  type="button"
                  className="admin-btn"
                  onClick={() =>
                    act(note.id, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        status: note.status === 'pending' ? 'dismissed' : 'pending',
                      }),
                    })
                  }
                >
                  {note.status === 'pending' ? 'Dismiss' : 'Mark pending'}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-danger"
                  onClick={() => act(note.id, { method: 'DELETE' })}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {notes.length < total && limit < 500 && (
        <button type="button" className="admin-btn" onClick={() => setLimit(500)}>
          Show more
        </button>
      )}
    </section>
  );
}
