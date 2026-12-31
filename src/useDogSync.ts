import { useEffect, useState } from 'react';
import type { Posture } from './world';

export interface DogState {
  id: number;
  location: string;
  posture: Posture;
  action: string;
  mood: string;
  energy: number;
  updated_at: string;
}

export interface DiaryEntry {
  id: number;
  entry: string;
  mood: string;
  created_at: string;
}

type ServerMessage =
  | { type: 'state'; state: DogState }
  | { type: 'diary'; entry: DiaryEntry }
  | { type: 'diary_list'; entries: DiaryEntry[] };

const DIARY_LIMIT = 10;
const RECONNECT_MS = 2000;

export function useDogSync() {
  const [dogState, setDogState] = useState<DogState | null>(null);
  const [diary, setDiary] = useState<DiaryEntry[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    async function fetchInitial() {
      try {
        const [stateRes, diaryRes] = await Promise.all([
          fetch('/api/state'),
          fetch(`/api/diary?limit=${DIARY_LIMIT}`),
        ]);
        if (!active) return;

        if (stateRes.ok) {
          const state = (await stateRes.json()) as DogState;
          setDogState((prev) => prev ?? state);
        }
        if (diaryRes.ok) {
          const data = (await diaryRes.json()) as { entries: DiaryEntry[] };
          if (Array.isArray(data.entries)) {
            setDiary(data.entries.slice(0, DIARY_LIMIT));
          }
        }
      } catch {
        // WebSocket reconnect loop will retry live sync
      }
    }

    function connect() {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      socket = ws;

      ws.addEventListener('open', () => {
        if (active) setConnected(true);
      });

      ws.addEventListener('message', (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          if (msg.type === 'state' && msg.state) {
            setDogState(msg.state);
          } else if (msg.type === 'diary_list' && Array.isArray(msg.entries)) {
            setDiary(msg.entries.slice(0, DIARY_LIMIT));
          } else if (msg.type === 'diary' && msg.entry) {
            setDiary((prev) => {
              const deduped = prev.filter((item) => item.id !== msg.entry.id);
              return [msg.entry, ...deduped].slice(0, DIARY_LIMIT);
            });
          }
        } catch {
          // Ignore malformed frames
        }
      });

      ws.addEventListener('close', () => {
        if (!active) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, RECONNECT_MS);
      });

      ws.addEventListener('error', () => {
        ws.close();
      });
    }

    fetchInitial();
    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  return { dogState, diary, connected };
}
