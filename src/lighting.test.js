import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatUtcTime,
  getLightingForUtcHours,
  getUtcHours,
  parseUtcOverride,
} from './lighting.ts';

describe('UTC day/night lighting cycle', () => {
  it('computes UTC hours from a Date', () => {
    const date = new Date('2026-06-15T14:30:00.000Z');
    assert.equal(getUtcHours(date), 14.5);
  });

  it('parses valid ?utc= query overrides and ignores invalid values', () => {
    assert.equal(parseUtcOverride('?utc=12:00'), 12);
    assert.equal(parseUtcOverride('?utc=6:30'), 6.5);
    assert.equal(parseUtcOverride('?foo=1&utc=18.5'), 18.5);
    assert.equal(parseUtcOverride('?utc=23:59:00'), 23 + 59 / 60);
    assert.equal(parseUtcOverride(''), null);
    assert.equal(parseUtcOverride('?utc=25:00'), null);
    assert.equal(parseUtcOverride('?utc=abc'), null);
    assert.equal(parseUtcOverride('?utc=-2'), null);
  });

  it('formats UTC hours as HH:MM UTC', () => {
    assert.equal(formatUtcTime(0), '00:00 UTC');
    assert.equal(formatUtcTime(6.5), '06:30 UTC');
    assert.equal(formatUtcTime(18.75), '18:45 UTC');
    assert.equal(formatUtcTime(24), '00:00 UTC');
  });

  it('produces distinct lighting states for day, dawn, dusk, and night', () => {
    const night = getLightingForUtcHours(0);
    const dawn = getLightingForUtcHours(6);
    const day = getLightingForUtcHours(12);
    const dusk = getLightingForUtcHours(18.5);

    assert.equal(night.phase, 'night');
    assert.equal(night.isDark, true);
    assert.equal(night.moonVisible, true);
    assert.equal(night.sunVisible, false);
    assert.ok(night.starOpacity > 0.8);

    assert.equal(dawn.phase, 'dawn');
    assert.equal(dawn.sunVisible, true);

    assert.equal(day.phase, 'day');
    assert.equal(day.isDark, false);
    assert.equal(day.sunVisible, true);
    assert.equal(day.moonVisible, false);
    assert.equal(day.starOpacity, 0);
    assert.equal(day.background, '#f6dfc3');

    assert.equal(dusk.phase, 'dusk');
    assert.equal(dusk.sunVisible, true);

    // Desk lamp glows stronger at night than at midday; ambient light is brighter at midday.
    assert.ok(night.lampIntensity > day.lampIntensity);
    assert.ok(night.lampEmissiveIntensity > day.lampEmissiveIntensity);
    assert.ok(day.dirIntensity > night.dirIntensity);
    assert.ok(day.hemiIntensity > night.hemiIntensity);
  });

  it('wraps smoothly across midnight without discontinuities', () => {
    const beforeMidnight = getLightingForUtcHours(23.99);
    const midnight = getLightingForUtcHours(0);
    const afterMidnight = getLightingForUtcHours(0.01);

    assert.ok(Math.abs(beforeMidnight.hemiIntensity - midnight.hemiIntensity) < 0.01);
    assert.ok(Math.abs(afterMidnight.hemiIntensity - midnight.hemiIntensity) < 0.01);
    assert.ok(Math.abs(beforeMidnight.lampIntensity - midnight.lampIntensity) < 0.05);
  });
});
