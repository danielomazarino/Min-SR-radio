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
/**
 * ---- WS148 (owner, 2026-12-09): THE COPY TABLE ----
 *
 * Keyed by the Swedish string exactly as the app writes it. Generated against
 * `scripts/i18n-inventory.mjs`, which lists the corpus, and guarded by
 * `tests/ws148-copy-table.test.mjs`: a string in the app with no entry here
 * fails the suite, and an entry here that the app no longer uses fails it too.
 *
 * Swedish words for SR's own material stay as SR publishes them — programme
 * names, episode titles and the news headlines are not ours to translate.
 */
export const COPY_EN = {
  'Alla källor': 'All sources',
  'Antal nyheter': 'News items',
  'Antal nyheter att visa': 'News items to show',
  'Av': 'Off',
  'Avsnitt': 'Episodes',
  'Avsnitten kunde inte hämtas.': 'The episodes could not be fetched.',
  'Bakåt 15 sekunder': 'Back 15 seconds',
  'Borttaget': 'Removed',
  'Bra att veta': 'Good to know',
  'Börja om': 'Start over',
  'Datakällor & villkor': 'Data sources & terms',
  'Dela avsnitt': 'Share episode',
  'Det här är nytt': "What's new",
  'Diagnostik kopierad': 'Diagnostics copied',
  'Direkt': 'Live',
  'Du kan inte välja fler. Ta bort en först.': 'You cannot pick more. Remove one first.',
  'Filtrera avsnitt': 'Filter episodes',
  'Filtrera avsnitt…': 'Filter episodes…',
  'Flashar': 'Flashes',
  'Fortsätt spela': 'Keep playing',
  'Framåt 15 sekunder': 'Forward 15 seconds',
  'Föregående flash': 'Previous flash',
  'Försök igen': 'Try again',
  'Hämtar avsnitt…': 'Fetching episodes…',
  'Hämtar senaste avsnittet…': 'Fetching the latest episode…',
  'Hämtar tablå…': 'Fetching the schedule…',
  'Info och anpassningar': 'Info and settings',
  'Inga avsnitt hittades.': 'No episodes found.',
  'Inga avsnitt matchar filtret.': 'No episodes match the filter.',
  'Inga nyheter just nu.': 'No news right now.',
  'Inga poddar valda ännu. Lägg till en podd för att se dess senaste avsnitt.':
    'No podcasts chosen yet. Add one to see its latest episode.',
  'Inga träffar.': 'No matches.',
  'Inga valda ännu.': 'None chosen yet.',
  'Ingen avsnittslista hittades för det här programmet.':
    'No episode list was found for this programme.',
  'Ingen låtlista finns för det här programmet.': 'No playlist for this programme.',
  'Ingen programinformation hittades just nu.': 'No programme information found right now.',
  'Ingen tablå hittades för den här kanalen.': 'No schedule was found for this channel.',
  'Inget avsnitt med ljud hittades.': 'No episode with audio was found.',
  'Inget ljud för detta avsnitt.': 'No audio for this episode.',
  'Inte nu': 'Not now',
  'Kanaler': 'Channels',
  'Klicka här för val av program i listan som följer':
    'Tap here to choose programmes in the list below',
  'Klippet är inte tillgängligt.': 'The clip is not available.',
  'Kom igång': 'Get started',
  'Kontrollerar favoriter…': 'Checking favourites…',
  'Kopiera all diagnostik': 'Copy all diagnostics',
  'Kopiering misslyckades': 'Copy failed',
  'Kopiering misslyckades – texten visas och är markerad':
    'Copy failed – the text is shown and selected',
  'Kunde inte dela länken.': 'Could not share the link.',
  'Kunde inte hämta allt innehåll just nu.': 'Could not fetch all content right now.',
  'Kunde inte hämta avsnittet.': 'Could not fetch the episode.',
  'Kunde inte kontrollera poddarna just nu.': 'Could not check the podcasts right now.',
  'Kunde inte spela klippet.': 'Could not play the clip.',
  'Listan är full.': 'The list is full.',
  'Länk kopierad': 'Link copied',
  'Låtlista': 'Playlist',
  'Låtlista — igår + idag': 'Playlist — yesterday + today',
  'Mät tidsförskjutning': 'Measure time offset',
  'Mätvärden': 'Measurements',
  'Nyfikenhet: håll inne': 'Curiosity: press and hold',
  'Nyheter': 'News',
  'Nyhetskälla': 'News source',
  'Nyhetssändning — ingen avsnittslista.': 'News broadcast — no episode list.',
  'Nästa flash': 'Next flash',
  'Oktober – december 2026': 'October – December 2026',
  'Om Min Radio': 'About Min Radio',
  'Om avsnittet': 'About the episode',
  'Om nyheten': 'About the news item',
  'Podcastuppdatering': 'Podcast updates',
  'Poddar': 'Podcasts',
  'Programinformation': 'Programme information',
  'Programmet ligger utanför spolbart område (3 timmar).':
    'The programme is outside the seekable window (3 hours).',
  'Spara': 'Save',
  'Sparade avsnitt': 'Saved episodes',
  'Spela': 'Play',
  'Spelare': 'Player',
  'Spelas just nu': 'Playing now',
  'Spola i avsnittet': 'Seek in the episode',
  'Spola i direktinspelningen': 'Seek in the live recording',
  'Spolningen ligger utanför det spolbara området.':
    'The seek is outside the seekable window.',
  'Stäng': 'Close',
  'Stäng av viloläget': 'Turn off the sleep timer',
  'Stäng spelaren': 'Close the player',
  'Sveriges Radio': 'Sveriges Radio',
  'Sök bland favoriter': 'Search favourites',
  'Sök efter originalartikeln på sverigesradio.se →':
    'Find the original article on sverigesradio.se →',
  'Sök podd': 'Search podcasts',
  'Sök podd…': 'Search podcasts…',
  'Söker ljud…': 'Looking for audio…',
  'Ta bort från sparade': 'Remove from saved',
  'Tablå — igår + idag': 'Schedule — yesterday + today',
  'Tablån kunde inte hämtas just nu.': 'The schedule could not be fetched right now.',
  'Tablån kunde inte hämtas.': 'The schedule could not be fetched.',
  'Tekniskt (för den nyfikne)': 'Technical (for the curious)',
  'Test av tidsförskjutning': 'Time offset test',
  'Test och felsökning': 'Test and troubleshooting',
  'Testa nuvarande tidsberäkning': 'Test the current time calculation',
  'Testa ny tidsberäkning': 'Test the new time calculation',
  'Tester och tidsdiagnostik': 'Tests and time diagnostics',
  'Tests': 'Tests',
  'Till föregående programs start': 'To the start of the previous programme',
  'Till nästa programs start': 'To the start of the next programme',
  'Tillbaka': 'Back',
  'Tryck igen': 'Tap again',
  'Tryck på bokmärket vid ett avsnitt för att spara det här.':
    'Tap the bookmark on an episode to save it here.',
  'Vad du kan göra': 'What you can do',
  'Valda favoriter': 'Chosen favourites',
  'Viloläge': 'Sleep timer',
  'Visa programinformation': 'Show programme information',
  'Visa stor bild': 'Show large artwork',
  'Visa tidsdiagnostik': 'Show time diagnostics',
  'Väder': 'Weather',
  'Välj favoriter': 'Choose favourites',
  'Välj nyhetskällor': 'Choose news sources',
  'Välkommen! Välj dina favoritkanaler och poddar för att komma igång.':
    'Welcome! Choose your favourite channels and podcasts to get started.',
  'hoppar enligt den föreslagna formeln': 'seeks using the proposed formula',
  'hoppar enligt formeln som används idag': 'seeks using the formula in use today',
  'läser bara — påverkar inte uppspelningen': 'read-only — does not affect playback',
  'Ångra': 'Undo',

  // the five sentences that were multi-part chains until WS148
  'Appen har ingen egen server. Den är bara filer på GitHub Pages — som vilken webbsida som helst — och all logik körs i telefonens webbläsare.':
    'The app has no server of its own. It is just files on GitHub Pages — like any '
      + 'web page — and all the logic runs in your phone\'s browser.',
  'Här väljer du vilka kanaler och poddar som visas på hemskärmen, antal nyheter och nyhetskälla. Ordningen ändrar du i Valda favoriter.':
    'Here you choose which channels and podcasts appear on the home screen, how '
      + 'many news items and which news sources. You change the order in Chosen favourites.',
  'Håll inne en kanal i ungefär en halv sekund, så öppnas tablån med gårdagens och dagens program. På en podd visas i stället alla avsnitt, och en flash håller du inne för att öppna dess kort i stället för att spela den. Tryck utan att hålla inne för att bara lyssna.':
    'Press and hold a channel for about half a second and the schedule opens, with '
      + 'yesterday\'s and today\'s programmes. On a podcast you get all its episodes '
      + 'instead, and holding a news item opens its card rather than playing it. Tap '
      + 'without holding to just listen.',
  'Min Radio spelar Sveriges Radio, poddar och de senaste nyheterna — direktsänt, eller uppspolat tillbaka i sändningen. Den är gjord för att vara lätt att använda: få knappar, tydliga ikoner och inget konto. Appen körs precis som en webbsida, men går att lägga till på din phones startskärm och beter sig då som en vanlig app.':
    'Min Radio plays Sveriges Radio, podcasts and the latest news — live, or wound '
      + 'back into the broadcast. It is built to be easy to use: few buttons, clear '
      + 'icons and no account. The app runs like a web page, but can be added to your '
      + 'phone\'s home screen and then behaves like a normal app.',
  'Tryck på en knapp först. Resultaten hamnar nedanför, och du kan kopiera allt med Kopiera all diagnostik.':
    'Tap a button first. The results appear below, and you can copy everything with '
      + 'Copy all diagnostics.',
  'Kanaler från Sveriges Radio': 'Channels from Sveriges Radio',
  'Igår': 'Yesterday',
  'Idag': 'Today',
  'Inga sparade avsnitt': 'No saved episodes',
  'Inga sparade avsnitt för den här podden': 'No saved episodes for this podcast',
  'Min Radio': 'Min Radio',
  'Sök på två tecken eller färre.': 'Type two characters or more.',
  'Sök på två tecken för Sveriges Radio, tre eller fler för att även söka iTunes.':
    'Two characters search Sveriges Radio; three or more also search iTunes.',
  'Sök radiokanal': 'Search radio channels',
};

/** Translate one Swedish string. Unknown text is returned unchanged. */
const TR_PATTERNS = [
  [/^Kanaler \((\d+) valda\)$/, (m) => `Channels (${m[1]} chosen)`],
  [/^Poddar \((\d+) valda\)$/, (m) => `Podcasts (${m[1]} chosen)`],
  // WS149: the sentences the guard found while closing the template gap.
  [/^Fortsätt från (.+)$/, (m) => `Continue from ${m[1]}`],
  [/^(.+) — du stannade vid (.+)\.$/, (m) => `${m[1]} — you stopped at ${m[2]}.`],
  [/^Aktivt: spelaren stängs om ca (.+) min\.$/, (m) => `Active: the player closes in about ${m[1]} min.`],
  [/^(.+) minuter$/, (m) => `${m[1]} minutes`],
  [/^(.+) · Utvecklad av (.+)$/, (m) => `${m[1]} · Developed by ${m[2]}`],
];

/**
 * The sentences with a value inside them, and the probe the guard uses.
 *
 * A template like `Kanaler (${n} valda)` cannot be a table key — the table has
 * no `n`. It is translated by a RULE instead, so the guard has to be able to ask
 * "is there a rule for this sentence?". It substitutes 1 for every `${…}` and
 * runs the rule's regex, which is exactly how `tr()` will see the rendered text.
 */
export function trPatterns() {
  return TR_PATTERNS.map(([re]) => re);
}

export function coveredByRule(template) {
  const probe = String(template).replace(/\$\{[^}]*\}/g, '1');
  return TR_PATTERNS.some(([re]) => re.test(probe));
}

export function tr(sv) {
  if (lang() !== 'en') return sv;
  if (typeof sv !== 'string') return sv;
  if (COPY_EN[sv] !== undefined) return COPY_EN[sv];
  for (const [re, fn] of TR_PATTERNS) {
    const m = re.exec(sv);
    if (m) return fn(m);
  }
  return sv;
}

/** The table's keys, for the guard that keeps it in step with the app. */
export function copyKeys() {
  return Object.keys(COPY_EN);
}

