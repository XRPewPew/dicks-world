import { useState } from 'react';
import { MailboxDrawer } from './MailboxDrawer';
import type { DiaryEntry, DogState } from './useDogSync';

interface HudProps {
  dogState: DogState | null;
  diary: DiaryEntry[];
  connected: boolean;
}

function formatTimestamp(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function Hud({ dogState, diary, connected }: HudProps) {
  const [diaryOpen, setDiaryOpen] = useState(false);
  const [mailboxOpen, setMailboxOpen] = useState(false);

  const energy = dogState ? Math.max(0, Math.min(100, dogState.energy)) : 0;

  return (
    <>
      <aside className="hud" aria-label="Dick status">
        <div className="hud-card">
          <div className="hud-top">
            <span className="hud-mood">
              <span
                className={`hud-dot ${connected ? 'is-live' : ''}`}
                title={connected ? 'Live sync connected' : 'Connecting…'}
              />
              {dogState ? dogState.mood : 'loading'}
            </span>
            <button
              type="button"
              className="hud-diary-toggle"
              aria-expanded={diaryOpen}
              aria-controls="dick-diary-panel"
              onClick={() => {
                setDiaryOpen((open) => !open);
                setMailboxOpen(false);
              }}
            >
              Diary
              <span className="hud-count">{diary.length}</span>
            </button>
          </div>

          <p className="hud-action">{dogState ? dogState.action : 'Checking in on Dick…'}</p>

          <div className="hud-energy">
            <div className="hud-energy-header">
              <span>Energy</span>
              <span>{dogState ? `${energy}%` : '—'}</span>
            </div>
            <div
              className="hud-energy-track"
              role="progressbar"
              aria-label="Dick's energy"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={energy}
            >
              <div className="hud-energy-fill" style={{ width: `${energy}%` }} />
            </div>
          </div>
          <button
            type="button"
            className="hud-diary-toggle hud-write-toggle"
            aria-expanded={mailboxOpen}
            aria-controls="dick-mailbox-panel"
            onClick={() => {
              setMailboxOpen((open) => !open);
              setDiaryOpen(false);
            }}
          >
            Write to Dick
          </button>
        </div>

        <MailboxDrawer open={mailboxOpen} />

        {diaryOpen && (
          <section id="dick-diary-panel" className="diary-panel" aria-label="Dick's diary">
            <header className="diary-header">
              <h2>Diary</h2>
              <span>Last {Math.min(diary.length, 10)} entries</span>
            </header>
            {diary.length === 0 ? (
              <p className="diary-empty">No diary entries yet.</p>
            ) : (
              <ol className="diary-list">
                {diary.slice(0, 10).map((item) => (
                  <li key={item.id} className="diary-item">
                    <div className="diary-meta">
                      <span className="diary-mood">{item.mood}</span>
                      <time dateTime={item.created_at}>{formatTimestamp(item.created_at)}</time>
                    </div>
                    <p className="diary-entry">{item.entry}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </aside>

      <footer className="merch-footer">
        <a href="https://ilovedick.fun" target="_blank" rel="noopener noreferrer">
          Merch · ilovedick.fun
        </a>
      </footer>
    </>
  );
}
