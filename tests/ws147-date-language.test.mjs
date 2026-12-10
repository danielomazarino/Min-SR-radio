/**
 * WS147 — dates in both languages.
 *
 * OWNER: "Start the English workstream — dates first, then the copy table."
 *
 * These drive the REAL module (`src/i18n.mjs`), not a copy of it, and every
 * assertion pins `nowMs`: the day boundaries this code gets wrong are midnight
 * and yesterday's last minute, and a test that reads the wall clock would pass
 * or fail depending on when it runs.
 *
 * The dates are built from local `new Date(y, m, d, h, min)` rather than an ISO
 * string, because the formatters use local calendar parts — an ISO literal would
 * shift the day for anyone not in UTC and make the boundaries untestable.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateShort, clockShort, dayLabel, timeLabel, dateWithYear,
  MONTHS_SHORT, setLang, lang, LANGS,
} from '../src/i18n.mjs';

const at = (y, m, d, h = 0, min = 0) => new Date(y, m, d, h, min).getTime();

test('WS147: the short date follows the language, and keeps the app style', () => {
  const tenth = at(2026, 11, 10);
  assert.equal(dateShort(tenth, 'sv'), '10 dec.', 'Swedish keeps its trailing period');
  assert.equal(dateShort(tenth, 'en'), '10 Dec', 'English does not, and capitalises');
  // Both tables are read by MONTH INDEX, so a copied table that is one month
  // short would shift every date after April — this names two far-apart months.
  assert.equal(dateShort(at(2026, 0, 3), 'sv'), '3 jan.');
  assert.equal(dateShort(at(2026, 0, 3), 'en'), '3 Jan');
  assert.equal(dateShort(at(2026, 6, 1), 'en'), '1 Jul');
  assert.equal(MONTHS_SHORT.sv.length, 12);
  assert.equal(MONTHS_SHORT.en.length, 12);
});

test('WS147: today and yesterday are relative words, in the app language', () => {
  const now = at(2026, 11, 10, 14, 5);
  assert.equal(dayLabel(at(2026, 11, 10, 0, 0), 'sv', now), 'idag',
    'midnight today is still today — the clock part must not decide this');
  assert.equal(dayLabel(at(2026, 11, 10, 23, 59), 'sv', now), 'idag');
  assert.equal(dayLabel(at(2026, 11, 9, 23, 59), 'sv', now), 'igår',
    'yesterday\'s last minute is yesterday, not "today"');
  assert.equal(dayLabel(at(2026, 11, 8), 'sv', now), '8 dec.');
  assert.equal(dayLabel(at(2026, 11, 9), 'en', now), 'yesterday');
  assert.equal(dayLabel(at(2026, 11, 10), 'en', now), 'today');
  assert.equal(dayLabel(at(2026, 11, 8), 'en', now), '8 Dec');
});

test('WS147: the clock is zero-padded and locale-free', () => {
  assert.equal(clockShort(at(2026, 11, 10, 9, 5)), '09:05');
  assert.equal(clockShort(at(2026, 11, 10, 14, 0)), '14:00');
  // Same clock in both languages: only the day words change.
  const now = at(2026, 11, 10, 14, 5);
  assert.equal(timeLabel(at(2026, 11, 10, 9, 5), 'sv', now), 'idag 09:05');
  assert.equal(timeLabel(at(2026, 11, 10, 9, 5), 'en', now), 'today 09:05');
  assert.equal(timeLabel(at(2026, 11, 9, 9, 5), 'en', now), 'yesterday 09:05');
  assert.equal(timeLabel(at(2026, 10, 30, 9, 5), 'en', now), '30 Nov 09:05');
});

test('WS147: the year appears only when it is not this year', () => {
  const now = at(2026, 11, 10);
  assert.equal(dateWithYear(at(2026, 11, 10), 'sv', now), '10 dec.');
  assert.equal(dateWithYear(at(2025, 11, 10), 'sv', now), '10 dec. 2025',
    'a row from last year must not read as this year\'s');
  assert.equal(dateWithYear(at(2025, 11, 10), 'en', now), '10 Dec 2025');
});

test('WS147: nonsense input stays empty instead of printing NaN', () => {
  assert.equal(dateShort(NaN, 'sv'), '');
  assert.equal(dayLabel(undefined, 'en'), '');
  assert.equal(dateWithYear(null, 'sv'), null);
});

test('WS147: an unknown language falls back to Swedish, never to nothing', () => {
  assert.equal(setLang('de'), 'sv');
  assert.equal(lang(), 'sv');
  assert.equal(setLang('sv'), 'sv', 'setLang returns the language it resolved');
  assert.equal(dateShort(at(2026, 11, 10), 'fr'), '10 dec.', 'the pick() fallback');
  assert.deepEqual(LANGS, ['sv', 'en']);
});