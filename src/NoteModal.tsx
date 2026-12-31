import { useEffect, useRef, useState, type FormEvent } from 'react';

const NOTE_MAX = 140;
const NAME_MAX = 30;

type Status = { kind: 'idle' | 'sending' | 'sent' } | { kind: 'error'; text: string };

/** A small floating card rather than a blocking dialog, so the room stays interactive. */
export function NoteModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const messageRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messageRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus({ kind: 'sending' });
    try {
      const res = await fetch('/api/mailbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, sender_name: name }),
      });
      if (res.ok) {
        setStatus({ kind: 'sent' });
        return;
      }
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setStatus({ kind: 'error', text: data?.error ?? 'The mailbox is jammed. Try again.' });
    } catch {
      setStatus({ kind: 'error', text: 'Could not reach Dick. Check your connection.' });
    }
  }

  return (
    <div className="note-modal" role="dialog" aria-labelledby="note-modal-title">
      <header className="note-header">
        <h2 id="note-modal-title">Leave a Note</h2>
        <button type="button" className="note-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      {status.kind === 'sent' ? (
        <p className="note-status" role="status">
          Dropped in the mailbox. Dick will sniff it out soon.
        </p>
      ) : (
        <form className="note-form" onSubmit={handleSubmit}>
          <textarea
            ref={messageRef}
            aria-label="Your note to Dick"
            placeholder="A short note for Dick…"
            rows={3}
            maxLength={NOTE_MAX}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <input
            aria-label="Your name (optional)"
            placeholder="Your name (optional)"
            maxLength={NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {status.kind === 'error' && (
            <p className="note-status note-error" role="alert">
              {status.text}
            </p>
          )}
          <div className="note-actions">
            <span>
              {message.length}/{NOTE_MAX}
            </span>
            <button type="submit" disabled={status.kind === 'sending' || !message.trim()}>
              {status.kind === 'sending' ? 'Sending…' : 'Drop it in'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
