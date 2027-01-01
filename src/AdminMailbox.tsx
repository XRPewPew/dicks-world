import { useEffect, useState } from 'react';

const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved (Queued)',
  processed: 'Processed',
  rejected: 'Rejected',
} as const;

type Status = keyof typeof STATUS_LABELS;
type ModerationAction = 'approved' | 'rejected' | 'delete';

interface MailboxData {
  messages: {
    id: number;
    sender_name: string;
    body: string;
    status: Status;
    created_at: string;
    processed_at: string | null;
  }[];
  total: number;
  counts: Record<Status | 'all', number>;
}

interface AdminMailboxProps {
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
  revision: number;
  onUnauthorized: () => void;
}

const PAGE_SIZE = 200;
const REFRESH_MS = 5000;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function AdminMailbox({ apiFetch, revision, onUnauthorized }: AdminMailboxProps) {
  const [filter, setFilter] = useState<Status>('pending');
  const [offset, setOffset] = useState(0);
  const [mailbox, setMailbox] = useState<MailboxData | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let loading = false;

    async function loadMailbox() {
      if (loading) return;
      loading = true;
      try {
        const path = `/api/admin/messages?status=${filter}&limit=${PAGE_SIZE}&offset=${offset}`;
        const res = await apiFetch(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        if (!res.ok) throw new Error('Could not load the mailbox.');
        const data = (await res.json()) as MailboxData;
        if (controller.signal.aborted) return;
        setPendingCount(data.counts.pending);
        setLoadError('');
        if (offset > 0 && offset >= data.total) {
          setOffset(Math.max(0, Math.floor((data.total - 1) / PAGE_SIZE) * PAGE_SIZE));
          return;
        }
        setMailbox(data);
      } catch {
        if (!controller.signal.aborted) setLoadError('Could not load the mailbox.');
      } finally {
        loading = false;
      }
    }

    void loadMailbox();
    const timer = window.setInterval(loadMailbox, REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [apiFetch, busy, filter, offset, onUnauthorized, revision]);

  async function moderate(id: number, action: ModerationAction) {
    setBusy(true);
    setActionError('');
    try {
      const res = await apiFetch(`/api/admin/messages/${id}`, action === 'delete'
        ? { method: 'DELETE' }
        : { method: 'PATCH', body: JSON.stringify({ status: action }) });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Could not update this message.');
      setMailbox((data) => data && {
        ...data,
        messages: data.messages.filter((message) => message.id !== id),
        total: data.total - 1,
      });
      if (filter === 'pending') setPendingCount((count) => count === null ? count : Math.max(0, count - 1));
    } catch {
      setActionError('Could not update this message.');
    } finally {
      setBusy(false);
    }
  }

  function changeView(status: Status, nextOffset: number) {
    setMailbox(null);
    setLoadError('');
    setActionError('');
    setFilter(status);
    setOffset(nextOffset);
  }

  return (
    <section className="admin-card" aria-labelledby="mailbox-heading">
      <div className="admin-mailbox-header">
        <div className="admin-message-sender">
          <h2 id="mailbox-heading">Mailbox Moderation</h2>
          {pendingCount !== null && <span className="admin-badge" role="status">{pendingCount} pending</span>}
        </div>
        <div className="admin-filters" role="group" aria-label="Filter messages">
          {(Object.keys(STATUS_LABELS) as Status[]).map((status) => (
            <button key={status} type="button" className="admin-chip" aria-pressed={filter === status}
              disabled={busy} onClick={() => { if (status !== filter) changeView(status, 0); }}>
              {STATUS_LABELS[status]}
            </button>
          ))}
        </div>
      </div>

      {(loadError || actionError) && <p className="admin-error" role="alert">{actionError || loadError}</p>}
      {!mailbox && !loadError && <p className="admin-muted">Loading messages…</p>}
      {mailbox?.messages.length === 0 && <p className="admin-muted">No messages in this view.</p>}
      {mailbox && mailbox.messages.length > 0 && (
        <ul className="admin-message-list">
          {mailbox.messages.map((message) => (
            <li key={message.id} className={`admin-message status-${message.status}`}>
              <div className="admin-message-top">
                <div className="admin-message-sender">
                  <strong>{message.sender_name}</strong>
                  <span className="admin-badge">{STATUS_LABELS[message.status]}</span>
                </div>
                <time className="admin-timestamp" dateTime={message.created_at}>
                  {dateFormat.format(new Date(message.created_at))}
                </time>
              </div>
              <p className="admin-message-body">{message.body}</p>
              {message.processed_at && (
                <div className="admin-timestamp">
                  Processed <time dateTime={message.processed_at}>{dateFormat.format(new Date(message.processed_at))}</time>
                </div>
              )}
              <div className="admin-message-actions">
                {message.status !== 'approved' && (
                  <button type="button" className="admin-btn" disabled={busy}
                    onClick={() => moderate(message.id, 'approved')}>Approve</button>
                )}
                {message.status !== 'rejected' && (
                  <button type="button" className="admin-btn" disabled={busy}
                    onClick={() => moderate(message.id, 'rejected')}>Reject</button>
                )}
                <button type="button" className="admin-btn admin-btn-danger" disabled={busy}
                  onClick={() => moderate(message.id, 'delete')}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {mailbox && (offset > 0 || mailbox.total > PAGE_SIZE) && (
        <div className="admin-actions-row admin-mailbox-pages">
          <button type="button" className="admin-btn" disabled={busy || offset === 0}
            onClick={() => changeView(filter, offset - PAGE_SIZE)}>Newer messages</button>
          <button type="button" className="admin-btn" disabled={busy || offset + PAGE_SIZE >= mailbox.total}
            onClick={() => changeView(filter, offset + PAGE_SIZE)}>Older messages</button>
        </div>
      )}
    </section>
  );
}
