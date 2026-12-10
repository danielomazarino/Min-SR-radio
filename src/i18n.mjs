/**
 * WS147 — the app's language, starting with DATES.
 *
 * OWNER (2026-12-09): "Start the English workstream — dates first, then the
 * copy table."
 *
 * WHY DATES FIRST. When English mode was measured (WS145) it left 920 strings
 * untranslated; most of them were not copy at all but generated dates — "1 jan.",
 * "10 dec." for every day and month, produced by the app's three formatters.
 * Translating a table of sentences before those were language-aware would have
 * meant inventing hundreds of table entries for strings the table should never
 * have to hold.
 *
 * HOSTING CONSTRAINT (owner, same message): the app is static files on GitHub
 * Pages. There is no server to look a translation up in, so every word ships in
 * the bundle — which is why this module is a plain data table rather than a
 * fetch, and why it stays small enough to be one.
 *
 * FORMATTING IS DONE BY HAND, not with `toLocaleDateString`. The app already has
 * one date style, and the locale APIs would give a second one that varies with
 * the device's ICU data — a date that reads "10 dec." on one phone and
 * "10 december" on another is exactly the kind of drift the app's own style was
 * written to avoid. Tables keep both languages deterministic and testable in
 * Node.
 */

export const LANG_KEY = 'minradio.lang.v1';
export const LANGS = ['sv', 'en'];
export const DEFAULT_LANG = 'sv';

/** Read the saved language. Unknown or unreadable values fall back to Swedish. */
export function loadLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return LANGS.includes(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function saveLang(language) {
  const v = LANGS.includes(language) ? language : DEFAULT_LANG;
  try { localStorage.setItem(LANG_KEY, v); } catch { /* private mode */ }
  return v;
}

let current = DEFAULT_LANG;

export function setLang(language) {
  current = LANGS.includes(language) ? language : DEFAULT_LANG;
  return current;
}

export function lang() {
  return current;
}

/** Short month names, in the app's own style: three letters, lower case. */
export const MONTHS_SHORT = {
  sv: ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

export const WORDS = {
  sv: { today: 'idag', yesterday: 'igår' },
  en: { today: 'today', yesterday: 'yesterday' },
};

const pick = (language) => (LANGS.includes(language) ? language : DEFAULT_LANG);

/** The day number and short month, e.g. "10 dec." / "10 Dec". */
export function dateShort(ms, language) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const l = pick(language);
  return `${d.getDate()} ${MONTHS_SHORT[l][d.getMonth()]}${l === 'sv' ? '.' : ''}`;
}

/** HH:MM with no locale involved, so both languages show the same clock. */
export function clockShort(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** True when `ms` falls on the same calendar day as `nowMs`. */
function sameDay(ms, nowMs) {
  const a = new Date(ms);
  const b = new Date(nowMs);
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function isYesterday(ms, nowMs) {
  const y = new Date(nowMs);
  y.setDate(y.getDate() - 1);
  return sameDay(ms, y.getTime());
}

/**
 * A date with no clock: "idag", "igår", or the short date. `nowMs` is a
 * parameter, not a hidden `Date.now()`, so a test can pin the day at the
 * boundaries (midnight, new year) instead of hoping it runs on the right one.
 */
export function dayLabel(ms, language, nowMs = Date.now()) {
  if (!Number.isFinite(ms)) return '';
  const l = pick(language);
  if (sameDay(ms, nowMs)) return WORDS[l].today;
  if (isYesterday(ms, nowMs)) return WORDS[l].yesterday;
  return dateShort(ms, language);
}

/** A date AND a clock: "idag 14:05", "igår 14:05", "10 dec. 14:05". */
export function timeLabel(ms, language, nowMs = Date.now()) {
  if (!Number.isFinite(ms)) return '';
  const l = pick(language);
  let day;
  if (sameDay(ms, nowMs)) day = WORDS[l].today;
  else if (isYesterday(ms, nowMs)) day = WORDS[l].yesterday;
  else day = dateShort(ms, language);
  return `${day} ${clockShort(ms)}`;
}

/**
 * The freshness card's label: the short date, plus the year only when it is not
 * this year — so an old row cannot read as this year's.
 */
export function dateWithYear(ms, language, nowMs = Date.now()) {
  const label = dateShort(ms, language);
  if (!label) return null;
  const d = new Date(ms);
  const thisYear = new Date(nowMs).getFullYear();
  return d.getFullYear() === thisYear ? label : `${label} ${d.getFullYear()}`;
}