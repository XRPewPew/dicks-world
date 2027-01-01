import { useState, type FormEvent } from 'react';

const NAME_LIMIT = 40;
const MESSAGE_LIMIT = 280;

export function MailboxDrawer({ open }: { open: boolean }) {
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!body.trim()) {
      setFeedback({ text: 'Please write a message first.', error: true });
      return;
    }

    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender_name: name, body }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Could not send your note. Please try again.');
      }
      setName('');
      setBody('');
      setFeedback({ text: "Your note is in Dick's mailbox waiting for review." });
    } catch (err) {
      setFeedback({
        text: err instanceof Error && !(err instanceof TypeError)
          ? err.message : 'Could not send your note. Please try again.',
        error: true,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="dick-mailbox-panel" className="mailbox-drawer" aria-labelledby="dick-mailbox-title" hidden={!open}>
      <h2 id="dick-mailbox-title">Write to Dick</h2>
      <form onSubmit={submit}>
        <fieldset disabled={submitting}>
          <label htmlFor="mailbox-name">Name (optional)</label>
          <input id="mailbox-name" name="sender_name" value={name} maxLength={NAME_LIMIT}
            onChange={(event) => setName(event.target.value)} />
          <label htmlFor="mailbox-body">Message</label>
          <textarea id="mailbox-body" name="body" value={body} rows={4} required maxLength={MESSAGE_LIMIT}
            aria-describedby="mailbox-counter" onChange={(event) => setBody(event.target.value)} />
          <div className="mailbox-actions">
            <button type="submit" className="hud-diary-toggle">{submitting ? 'Sending…' : 'Submit'}</button>
            <span id="mailbox-counter">{body.length} / {MESSAGE_LIMIT} characters</span>
          </div>
        </fieldset>
      </form>
      {feedback && (
        <p className={feedback.error ? 'mailbox-error' : 'mailbox-success'}
          role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>
      )}
    </section>
  );
}
