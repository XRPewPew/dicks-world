export type DayPhase = 'night' | 'dawn' | 'day' | 'dusk';

export type Vec3 = [number, number, number];

export interface LightingState {
  utcHours: number;
  phase: DayPhase;
  phaseLabel: string;
  isDark: boolean;
  background: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  dirColor: string;
  dirIntensity: number;
  dirPosition: Vec3;
  windowSky: string;
  hillBack: string;
  hillFront: string;
  sunVisible: boolean;
  sunPosition: Vec3;
  sunColor: string;
  sunOpacity: number;
  moonVisible: boolean;
  moonPosition: Vec3;
  moonOpacity: number;
  starOpacity: number;
  lampIntensity: number;
  lampDistance: number;
  lampEmissiveIntensity: number;
}

interface Keyframe {
  hour: number;
  background: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  dirColor: string;
  dirIntensity: number;
  dirPosition: Vec3;
  windowSky: string;
  hillBack: string;
  hillFront: string;
  sunColor: string;
  starOpacity: number;
  lampIntensity: number;
  lampDistance: number;
  lampEmissiveIntensity: number;
}

const KEYFRAMES: readonly Keyframe[] = [
  {
    hour: 0,
    background: '#14192e',
    hemiSky: '#4b619e',
    hemiGround: '#1e2238',
    hemiIntensity: 0.48,
    dirColor: '#8fb2ff',
    dirIntensity: 0.55,
    dirPosition: [-3.5, 6.8, 4.5],
    windowSky: '#0f1733',
    hillBack: '#233b3b',
    hillFront: '#1a2d30',
    sunColor: '#ff9060',
    starOpacity: 0.95,
    lampIntensity: 7.5,
    lampDistance: 8.5,
    lampEmissiveIntensity: 1.9,
  },
  {
    hour: 4.5,
    background: '#222645',
    hemiSky: '#636fa8',
    hemiGround: '#2f2c44',
    hemiIntensity: 0.55,
    dirColor: '#9fb4f5',
    dirIntensity: 0.5,
    dirPosition: [2.5, 5.0, 4.5],
    windowSky: '#1c244a',
    hillBack: '#2f4542',
    hillFront: '#243736',
    sunColor: '#ff9466',
    starOpacity: 0.75,
    lampIntensity: 6.5,
    lampDistance: 8.0,
    lampEmissiveIntensity: 1.65,
  },
  {
    hour: 6,
    background: '#e6b19a',
    hemiSky: '#ffd2b8',
    hemiGround: '#82574c',
    hemiIntensity: 0.98,
    dirColor: '#ffad70',
    dirIntensity: 1.35,
    dirPosition: [6.5, 3.0, 4.5],
    windowSky: '#f2a88c',
    hillBack: '#658c58',
    hillFront: '#507547',
    sunColor: '#ffd08a',
    starOpacity: 0.1,
    lampIntensity: 3.6,
    lampDistance: 5.8,
    lampEmissiveIntensity: 1.05,
  },
  {
    hour: 8,
    background: '#f3d4b4',
    hemiSky: '#ffebd0',
    hemiGround: '#a4724e',
    hemiIntensity: 1.35,
    dirColor: '#ffddb0',
    dirIntensity: 1.8,
    dirPosition: [5.5, 5.6, 5.0],
    windowSky: '#b7dff0',
    hillBack: '#7ab068',
    hillFront: '#639b55',
    sunColor: '#ffeba6',
    starOpacity: 0,
    lampIntensity: 1.8,
    lampDistance: 4.5,
    lampEmissiveIntensity: 0.55,
  },
  {
    hour: 12,
    background: '#f6dfc3',
    hemiSky: '#fff4e0',
    hemiGround: '#b07a50',
    hemiIntensity: 1.5,
    dirColor: '#ffe3bd',
    dirIntensity: 2.0,
    dirPosition: [4.0, 7.0, 5.0],
    windowSky: '#a9dcf2',
    hillBack: '#7fb56b',
    hillFront: '#69a159',
    sunColor: '#fff0b0',
    starOpacity: 0,
    lampIntensity: 1.4,
    lampDistance: 4.0,
    lampEmissiveIntensity: 0.45,
  },
  {
    hour: 16.5,
    background: '#edc39c',
    hemiSky: '#ffe0b8',
    hemiGround: '#9c6745',
    hemiIntensity: 1.3,
    dirColor: '#ffc886',
    dirIntensity: 1.75,
    dirPosition: [-2.5, 5.0, 5.0],
    windowSky: '#d2c2d4',
    hillBack: '#769e5d',
    hillFront: '#5f864d',
    sunColor: '#ffd485',
    starOpacity: 0,
    lampIntensity: 2.4,
    lampDistance: 4.8,
    lampEmissiveIntensity: 0.75,
  },
  {
    hour: 18.5,
    background: '#b56e6a',
    hemiSky: '#ff9d78',
    hemiGround: '#664044',
    hemiIntensity: 0.88,
    dirColor: '#ff8a54',
    dirIntensity: 1.25,
    dirPosition: [-6.0, 2.8, 4.5],
    windowSky: '#e07a64',
    hillBack: '#596b4d',
    hillFront: '#465640',
    sunColor: '#ff9b5e',
    starOpacity: 0.2,
    lampIntensity: 4.8,
    lampDistance: 6.8,
    lampEmissiveIntensity: 1.35,
  },
  {
    hour: 20,
    background: '#322f52',
    hemiSky: '#686ca8',
    hemiGround: '#2c2944',
    hemiIntensity: 0.58,
    dirColor: '#90a6f0',
    dirIntensity: 0.55,
    dirPosition: [-5.0, 5.2, 4.5],
    windowSky: '#2a2a54',
    hillBack: '#314548',
    hillFront: '#25363b',
    sunColor: '#ff8050',
    starOpacity: 0.75,
    lampIntensity: 6.8,
    lampDistance: 8.0,
    lampEmissiveIntensity: 1.75,
  },
  {
    hour: 21.5,
    background: '#171c33',
    hemiSky: '#4e629e',
    hemiGround: '#1f233a',
    hemiIntensity: 0.48,
    dirColor: '#8fb2ff',
    dirIntensity: 0.55,
    dirPosition: [-4.0, 6.4, 4.5],
    windowSky: '#111938',
    hillBack: '#253c3d',
    hillFront: '#1b2e32',
    sunColor: '#ff8050',
    starOpacity: 0.92,
    lampIntensity: 7.4,
    lampDistance: 8.5,
    lampEmissiveIntensity: 1.88,
  },
];

function normalizeHours(hours: number): number {
  const mod = hours % 24;
  return mod < 0 ? mod + 24 : mod;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function lerpHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(lerp(ar, br, t), lerp(ag, bg, t), lerp(ab, bb, t));
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function getPhase(hour: number): { phase: DayPhase; label: string } {
  if (hour >= 5 && hour < 7.5) return { phase: 'dawn', label: 'Dawn' };
  if (hour >= 7.5 && hour < 17.5) return { phase: 'day', label: 'Day' };
  if (hour >= 17.5 && hour < 20.5) return { phase: 'dusk', label: 'Dusk' };
  return { phase: 'night', label: 'Night' };
}

function isDarkBackground(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

export function getUtcHours(date: Date = new Date()): number {
  return (
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600 +
    date.getUTCMilliseconds() / 3_600_000
  );
}

/**
 * Parses an optional `?utc=` query parameter (e.g. `?utc=12:00`, `?utc=18:30`, `?utc=6.5`)
 * so QA and previews can inspect any UTC time deterministically.
 */
export function parseUtcOverride(search: string): number | null {
  const params = new URLSearchParams(search);
  const raw = params.get('utc')?.trim();
  if (!raw) return null;

  const hhmm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (hhmm) {
    const h = Number(hhmm[1]);
    const m = Number(hhmm[2]);
    const s = hhmm[3] ? Number(hhmm[3]) : 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && s >= 0 && s <= 59) {
      return h + m / 60 + s / 3600;
    }
    return null;
  }

  const decimal = Number(raw);
  if (Number.isFinite(decimal) && decimal >= 0 && decimal < 24) {
    return decimal;
  }

  return null;
}

export function formatUtcTime(utcHours: number): string {
  const normalized = normalizeHours(utcHours);
  const totalMinutes = Math.floor(normalized * 60 + 1e-6) % (24 * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} UTC`;
}

export function getLightingForUtcHours(rawHours: number): LightingState {
  const hour = normalizeHours(rawHours);

  let prev = KEYFRAMES[KEYFRAMES.length - 1];
  let next = KEYFRAMES[0];
  let span = 24 - prev.hour + next.hour;
  let elapsed = hour >= prev.hour ? hour - prev.hour : 24 - prev.hour + hour;

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (hour >= a.hour && hour < b.hour) {
      prev = a;
      next = b;
      span = b.hour - a.hour;
      elapsed = hour - a.hour;
      break;
    }
  }

  const t = smoothstep(span > 0 ? elapsed / span : 0);
  const background = lerpHex(prev.background, next.background, t);
  const { phase, label: phaseLabel } = getPhase(hour);

  // Sun arcs across the window from 05:15 to 19:15 UTC.
  const sunStart = 5.25;
  const sunEnd = 19.25;
  const sunT = (hour - sunStart) / (sunEnd - sunStart);
  const sunVisible = sunT > 0 && sunT < 1;
  const sunArc = sunVisible ? Math.sin(sunT * Math.PI) : 0;
  const sunOpacity = sunVisible ? smoothstep(Math.min(sunT / 0.08, (1 - sunT) / 0.08)) : 0;
  const sunPosition: Vec3 = [lerp(-0.75, 0.75, Math.max(0, Math.min(1, sunT))), -0.35 + sunArc * 0.9, -0.55];

  // Moon arcs across the window from 19:00 to 05:30 UTC.
  const moonStart = 19.0;
  const moonDuration = 10.5;
  const moonElapsed = hour >= moonStart ? hour - moonStart : hour + 24 - moonStart;
  const moonT = moonElapsed / moonDuration;
  const moonVisible = moonT > 0 && moonT < 1;
  const moonArc = moonVisible ? Math.sin(moonT * Math.PI) : 0;
  const moonOpacity = moonVisible ? smoothstep(Math.min(moonT / 0.1, (1 - moonT) / 0.1)) : 0;
  const moonPosition: Vec3 = [lerp(-0.7, 0.7, Math.max(0, Math.min(1, moonT))), -0.3 + moonArc * 0.85, -0.55];

  return {
    utcHours: hour,
    phase,
    phaseLabel,
    isDark: isDarkBackground(background),
    background,
    hemiSky: lerpHex(prev.hemiSky, next.hemiSky, t),
    hemiGround: lerpHex(prev.hemiGround, next.hemiGround, t),
    hemiIntensity: lerp(prev.hemiIntensity, next.hemiIntensity, t),
    dirColor: lerpHex(prev.dirColor, next.dirColor, t),
    dirIntensity: lerp(prev.dirIntensity, next.dirIntensity, t),
    dirPosition: lerpVec3(prev.dirPosition, next.dirPosition, t),
    windowSky: lerpHex(prev.windowSky, next.windowSky, t),
    hillBack: lerpHex(prev.hillBack, next.hillBack, t),
    hillFront: lerpHex(prev.hillFront, next.hillFront, t),
    sunVisible,
    sunPosition,
    sunColor: lerpHex(prev.sunColor, next.sunColor, t),
    sunOpacity,
    moonVisible,
    moonPosition,
    moonOpacity,
    starOpacity: lerp(prev.starOpacity, next.starOpacity, t),
    lampIntensity: lerp(prev.lampIntensity, next.lampIntensity, t),
    lampDistance: lerp(prev.lampDistance, next.lampDistance, t),
    lampEmissiveIntensity: lerp(prev.lampEmissiveIntensity, next.lampEmissiveIntensity, t),
  };
}
