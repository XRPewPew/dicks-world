import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  addDiaryEntry,
  getDogState,
  getFlaggedMessages,
  getPromptNotes,
  markMessagesHandled,
  updateDogState,
} from './db.js';

const soulPath = fileURLToPath(new URL('../SOUL.md', import.meta.url));

export function readSoul() {
  try {
    return fs.readFileSync(soulPath, 'utf8');
  } catch {
    return '';
  }
}

export function buildHeartbeatPrompt() {
  const soul = readSoul().trim();
  const notes = getPromptNotes().value.trim();
  const flagged = getFlaggedMessages();

  const sections = [soul];
  if (notes) {
    sections.push(`## Live Prompt Notes\n${notes}`);
  }
  if (flagged.length > 0) {
    const lines = flagged.map((m) => {
      const replyPart = m.admin_reply ? ` (Admin note: ${m.admin_reply})` : '';
      return `- From ${m.sender}: "${m.body}"${replyPart}`;
    });
    sections.push(`## Flagged Visitor Messages\n${lines.join('\n')}`);
  }
  return sections.filter(Boolean).join('\n\n');
}

const ROUTINE = [
  {
    location: 'desk',
    posture: 'biped',
    mood: 'focused',
    action: 'Tapping out thoughts at the desk',
    energyDelta: -8,
    entry: 'Stood up at the desk to jot down a few observations before I forget.',
  },
  {
    location: 'window',
    posture: 'biped',
    mood: 'curious',
    action: 'Keeping watch by the window',
    energyDelta: -6,
    entry: 'Checked the street from the window. One suspicious leaf, zero squirrels.',
  },
  {
    location: 'bed',
    posture: 'quadruped',
    mood: 'cozy',
    action: 'Recharging in the sunbeam on his bed',
    energyDelta: 18,
    entry: 'Curled back into the bed to soak up the warm spot and recharge.',
  },
];

export function runHeartbeat() {
  const current = getDogState();
  const prompt = buildHeartbeatPrompt();
  const flagged = getFlaggedMessages();

  let nextStep;
  if (flagged.length > 0) {
    const first = flagged[0];
    nextStep = {
      location: 'desk',
      posture: 'biped',
      mood: 'intrigued',
      action: `Reading mail from ${first.sender}`,
      energy: Math.max(0, Math.min(100, current.energy - 5)),
      entry: `Checked the mailbox at the desk and read a note from ${first.sender}.`,
    };
  } else if (current.energy <= 25) {
    const rest = ROUTINE[2];
    nextStep = {
      location: rest.location,
      posture: rest.posture,
      mood: rest.mood,
      action: rest.action,
      energy: Math.min(100, current.energy + rest.energyDelta),
      entry: rest.entry,
    };
  } else {
    const idx = ROUTINE.findIndex((item) => item.location === current.location);
    const chosen = ROUTINE[(idx + 1) % ROUTINE.length];
    nextStep = {
      location: chosen.location,
      posture: chosen.posture,
      mood: chosen.mood,
      action: chosen.action,
      energy: Math.max(0, Math.min(100, current.energy + chosen.energyDelta)),
      entry: chosen.entry,
    };
  }

  const state = updateDogState({
    location: nextStep.location,
    posture: nextStep.posture,
    mood: nextStep.mood,
    action: nextStep.action,
    energy: nextStep.energy,
  });

  const diaryEntry = addDiaryEntry({
    entry: nextStep.entry,
    mood: nextStep.mood,
  });

  const processedMessageIds = flagged.length > 0 ? [flagged[0].id] : [];
  if (processedMessageIds.length > 0) {
    markMessagesHandled(processedMessageIds);
  }

  return {
    state,
    diaryEntry,
    processedMessageIds,
    prompt,
    triggeredAt: state.updated_at,
  };
}
