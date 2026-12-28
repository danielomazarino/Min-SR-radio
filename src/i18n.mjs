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
  'GitHub-repository': 'GitHub repository',
  'Hämtar avsnitt…': 'Fetching episodes…',
  'Hämtar senaste avsnittet…': 'Fetching the latest episode…',
  'Hämtar tablå…': 'Fetching the schedule…',
  'Inställningar': 'Settings',
  'Visa nyheten': 'Show the news item',
  'Dela länk som öppnar appen': 'Share a link that opens the app',
  'Poddavsnittet hittades inte.': 'The podcast episode could not be found.',
  'Avsnittet hittades inte.': 'The episode could not be found.',
  'Kunde inte öppna länken.': 'The link could not be opened.',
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
  'Tekniskt': 'Technical',
  'Inställningarna sparas direkt när du trycker — Spara-knappen är borta och diagnostiken ligger sist under Tekniskt.':
    'Settings are saved the moment you tap — the Save button is gone and the diagnostics sit last under Technical.',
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
  'Igår': 'Yesterday',
  'Idag': 'Today',
  'Inga sparade avsnitt': 'No saved episodes',
  'Inga sparade avsnitt för den här podden': 'No saved episodes for this podcast',
  'Min Radio': 'Min Radio',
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


// ---- WS157 (owner, 2026-12-10): the Info page's whole list, in both languages ----
Object.assign(COPY_EN, {
  'Lyssna på kanaler': 'Listen to channels',
  'Tryck på en kanal för att starta, tryck igen för att stoppa. Du kan pausa, backa i sändningen, gå ±15 sekunder och hoppa mellan program.': 'Tap a channel to start, tap again to stop. You can pause, go back in the broadcast, move ±15 seconds and skip between programmes.',
  'Spela poddar': 'Playing podcasts',
  'Tryck på en podd så spelas det senaste avsnittet. Du kan pausa, spola och lyssna från början av avsnittet.': 'Tap a podcast and its latest episode plays. You can pause, seek and listen from the start of the episode.',
  'Läsa nyheter': 'Reading the news',
  'I kugghjulet väljer du flöden: Ekot, Radiosporten, Kulturnytt och Vetenskapsradion. Ett tryck spelar en flash; håll inne för att öppna dess kort med inledningen och en länk till hela texten hos Sveriges Radio.': 'In settings you choose the feeds: Ekot, Radiosporten, Kulturnytt and Vetenskapsradion. A tap plays a flash; press and hold to open its card with the lead and a link to the full text at Sveriges Radio.',
  'Se dagens program och alla avsnitt': 'Today\'s programmes and every episode',
  'Håll inne en kanal så visas tablån — gårdagens och dagens program för just den kanalen. Håll inne en podd i stället för att se alla avsnitt, med beskrivning och dela-knapp.': 'Press and hold a channel to see the schedule — yesterday\'s and today\'s programmes for that channel. Press and hold a podcast instead to see all its episodes, with the description and a share button.',
  'Låtlistor och låtsökning': 'Playlists and song search',
  'I ett kanal- eller programkort sitter låtlisteikonen högst upp — fylld när det finns låtar att visa. Öppna den för alla låtar som spelats, och sök varje låt på YouTube eller Spotify. Spelar du en låt finns samma två sökikoner i den utvikta spelaren.': 'In a channel or programme card the playlist icon sits at the top — filled when there are songs to show. Open it for every song played, and search each one on YouTube or Spotify. While a song is playing, the same two search icons are in the expanded player.',
  'Spara avsnitt och fortsätta': 'Saving episodes and continuing',
  'Bokmärk ett avsnitt för att hitta det under PODDAR. Appen minns också vad du lyssnade på och erbjuder Fortsätt när du öppnar den igen.': 'Bookmark an episode to find it under PODCASTS. The app also remembers what you were listening to and offers Continue when you open it again.',
  'Byta ut favoriter': 'Changing your favourites',
  'Tryck på kugghjulet. Du kan byta en kanal eller podd när som helst, du behöver aldrig börja om.': 'Tap the cog wheel. You can change a channel or podcast at any time; you never have to start over.',
  'Se vädret': 'The weather',
  'Temperaturen och platsen visas bredvid namnet. Godkänner du platsen följer vädret med när du flyttar på dig — appen frågar inte varje gång.': 'The temperature and the place sit beside the name. If you allow your location the weather follows you when you move — the app does not ask every time.',
  'Lyssna på kommersiella kanaler': 'Commercial channels',
  'Mix Megapol, Rockklassiker, NRJ och Radio Nostalgi finns i kanalsökningen, tillsammans med SR:s kanaler.': 'Mix Megapol, Rockklassiker, NRJ and Radio Nostalgi are in the channel search, along with SR\'s channels.',
  'Lyssna internationellt': 'Listening internationally',
  'BBC World Service, FIP (Frankrike) och NPR News (USA) finns också i kanalsökningen — sök på namnet.': 'BBC World Service, FIP (France) and NPR News (USA) are also in the channel search — search by name.',
  'Nyheter i följd': 'News in sequence',
  'Repetera-knappen bredvid rubriken spelar flasharna i följd. I spelaren hoppar du vidare mellan dem med pilarna.': 'The repeat button beside the heading plays the flashes in sequence. In the player you move between them with the arrows.',
  'Favoriter i valfri ordning': 'Favourites in any order',
  'Håll inne och dra för att sortera dina kanaler och poddar — ordningen gäller både i listan och på hemskärmen.': 'Press and hold and drag to sort your channels and podcasts — the order applies to the list and to the home screen.',
  'Ingen back-end': 'No back-end',
  'Appen hämtar sina kanaler, poddar och nyheter direkt från Sveriges Radios öppna API, och vädret från en öppen vädertjänst. Inget konto krävs, och det är därför appen kan installeras och fungera utan att någon driver en server för den.': 'The app fetches its channels, podcasts and news straight from Sveriges Radio\'s open API, and the weather from an open weather service. No account is needed, which is why the app can be installed and work without anyone running a server for it.',
  'Dina val stannar i telefonen': 'Your choices stay in the phone',
  'Favoriter, inställningar och väder sparas i telefonens egen webblagring. De skickas ingenstans.': 'Favourites, settings and weather are stored in the phone\'s own web storage. They are never sent anywhere.',
  'Jämte den egna appen': 'Alongside the official app',
  'Ljudet kommer direkt från SR:s servrar, och låtlistorna är SR:s egna. Appen är en fjärrkontroll — den har inget eget arkiv.': 'The audio comes straight from SR\'s servers, and the playlists are SR\'s own. The app is a remote control — it has no archive of its own.',
  'Allt du väljer sparas i telefonen och finns kvar nästa gång du öppnar appen.': 'Everything you choose is saved in the phone and is still there next time you open the app.',
  'Lägg till appen på startskärmen (iPhone: Dela → Lägg till på hemskärmen) så startar den som en app, fullskärm och utan adressrad.': 'Add the app to the home screen (iPhone: Share → Add to Home Screen) and it starts like an app, full screen and without an address bar.',
  'Ingen inloggning behövs, och inga kakor eller annonser.': 'No sign-in needed, and no cookies or ads.',
  'Besök och vad som spelas räknas med Umami Cloud — cookiefritt och utan personuppgifter (bara kanalens eller poddens namn).': 'Visits and what is played are counted with Umami Cloud — cookieless and without personal data (only the channel or podcast name).',
  'Garmin-klockan hämtar sin kö via ntfy.envs.net – avsnittens id, titel, poddnamn och ljudlänk skickas.': 'The Garmin watch fetches its queue via ntfy.envs.net – the episode IDs, title, podcast name and audio link are sent.',
  'Garmin-kö': 'Garmin queue',
  'Lägg till i Garmin-kön': 'Add to Garmin queue',
  'Skicka till Garmin-klockan': 'Send to Garmin watch',
  'Garmin-kön är full. Ta bort ett avsnitt först.': 'The Garmin queue is full. Remove an episode first.',
  'Ingen episod i Garmin-kön ännu. Lägg till en med klockikonen på ett avsnitt.': 'No episode in the Garmin queue yet. Add one with the watch icon on an episode.',
  'Skicka till klockan': 'Send to watch',
  'Kön synkas via ntfy.envs.net – avsnittens id, titel, poddnamn och ljudlänk, inget konto.': 'The queue syncs via ntfy.envs.net – the episode IDs, title, podcast name and audio link, no account.',
  'Ta bort från Garmin-kön': 'Remove from Garmin queue',
  'Borttaget från Garmin-kön': 'Removed from Garmin queue',
  'Kön är för stor för att skickas. Ta bort ett avsnitt först.': 'The queue is too large to send. Remove an episode first.',
  'Kön skickad till klockan – starta synken på klockan.': 'Queue sent to the watch – start the sync on the watch.',
  'Kön skickades. Några speltider saknas – synka och försök igen senare.': 'Queue sent. Some durations are unavailable – sync and try again later.',
  'Kunde inte skicka kön. Försök igen.': 'Could not send the queue. Try again.',
  'Kunde inte synka kön till klockan. Försök igen.': 'Could not sync the queue to the watch. Try again.',
  'Ett nyhetskort visar rubriken och inledningen; hela texten öppnar du hos Sveriges Radio.': 'A news card shows the heading and the lead; the full text opens at Sveriges Radio.',
  'Vädret frågar om platsen en gång; sedan följer det med när du flyttar på dig. Nekar du säger appen det i stället för att tyst visa fel.': 'The weather asks for your location once; after that it follows you when you move. If you decline, the app says so instead of quietly showing the wrong place.',
});

// ---- WS157: the diagnostics strings the pair/list slots surfaced ----
Object.assign(COPY_EN, {
  'Kunde inte läsa strömmens klocka': "Could not read the stream's clock",
  'Läser strömmens egen klocka.': "Reading the stream's own clock.",
  'Mäter…': 'Measuring…',
  'Startar mätning…': 'Starting measurement…',
  'Ingen mätning — det här är inte noll.': 'No measurement — this is not zero.',
  'Öppna panelen igen för att mäta.': 'Open the panel again to measure.',
});

// ---- WS157: the What's-new bullets, surfaced by the single-item list slot ----
Object.assign(COPY_EN, {
  'Appen minns vad du lyssnade på och erbjuder Fortsätt när du öppnar den igen.':
    'The app remembers what you were listening to and offers Continue when you open it again.',
  'Dela ett avsnitt med telefonens egen delningsmeny.':
    "Share an episode with the phone's own share sheet.",
  'Favoritstjärna på alla kort, och välj Ekot eller Radiosporten som nyhetskälla.':
    'A favourite star on every card, and choose Ekot or Radiosporten as your news source.',
  'Hoppa mellan flashar med de nya knapparna i flashspelaren.':
    'Skip between flashes with the new buttons in the flash player.',
  'Internationella kanaler och Bauer-stationerna i kanalraden.':
    'International channels and the Bauer stations in the channel row.',
  'Långtryck på ett program eller avsnitt öppnar ett kort med beskrivningen.':
    'Press and hold a programme or episode to open a card with its description.',
  'Låtlistor: se alla låtar som spelats i ett program eller på en kanal, med sökning på YouTube och Spotify.':
    'Playlists: see every song played in a programme or channel, with YouTube and Spotify search.',
  'Nyheter i följd, med en egen knapp ovanför listan.':
    'News in sequence, with its own button above the list.',
  'Sparade avsnitt: bokmärk ett avsnitt och hitta det igen under PODDAR.':
    'Saved episodes: bookmark an episode and find it again under PODCASTS.',
  'Större spelarknappar med tydliga ±15 sekunder och hopp mellan program.':
    'Larger player buttons with clear ±15 seconds and jumps between programmes.',
  'Sök bland poddavsnitt direkt i listan.':
    'Search podcast episodes directly in the list.',
  'Vädret följer dig när du flyttar på dig, utan att fråga varje gång.':
    'The weather follows you when you move, without asking every time.',
  'Vädret i sidhuvudet.': 'The weather in the header.',
});

// ---- WS159 (owner, 2026-12-10): the English change reaches the What's-new card ----
Object.assign(COPY_EN, {
  'Engelska: appens texter, datum och knappar finns nu på engelska — byt språk med EN/SV-knappen i kugghjulet.':
    'English: the app\'s text, dates and buttons are now available in English — switch language with the EN/SV button in the settings.',
  'Inställningskortet har korten funktioner i sidhuvudet: sök, dina favoriter och språk, och en kort introduktion.':
    'The settings card now carries the card\'s functions in its header — search, your favourites and language — plus a short introduction.',
});

// ---- WS160 (owner, 2026-12-10): the artwork line, and the month labels ----
Object.assign(COPY_EN, {
  'Tryck på bilden i spelaren för att visa den i fullskärm — det gäller även en flash med bild.':
    'Tap the artwork in the player to view it full screen — this works for a flash with a picture too.',
  'December 2026': 'December 2026',
  'November 2026': 'November 2026',
  'Oktober 2026': 'October 2026',
});

// ---- WS230 (owner, 2026-12-15): What's new, December bullets ----
Object.assign(COPY_EN, {
  'Poddar till Garmin-klockan: öppna ett avsnitts kort och tryck på klockikonen för att lägga det i Garmin-kön. I kön kan du svepa bort avsnitt och skicka hela listan till klockan igen — sedan synkar du i klockans mediaspelare. Fungerar på moderna Garmin-klockor med musikappar.':
    'Podcasts to your Garmin watch: open an episode card and tap the watch icon to add it to the Garmin queue. In the queue you can swipe episodes away and send the whole list to the watch again — then sync from the watch’s media player. Works on modern Garmin watches with music apps.',
  'Dela en länk som öppnar appen direkt på avsnittet — knappen bredvid den vanliga delningsknappen. Den som saknar appen öppnar avsnittet ändå, och står det att du är i webbläsaren förklarar kortet var dina egna favoriter finns.':
    "Share a link that opens the app on the episode — the button beside the usual share. Someone without the app opens the episode anyway, and if it says you are in the browser, the card explains where your own favourites are.",
  'Långtryck på rubriken KANALER eller PODDAR för att flytta ikonerna direkt på hemskärmen — eller tryck på den runda knappen med kugghjul och pilar bredvid rubriken för att öppna sorteringskortet, där du kan söka och lägga till nya kanaler och poddar. Ordningen gäller även i Inställningar.':
    "Long-press the CHANNELS or PODCASTS heading to move the icons on the home screen — or tap the round button with the cog and arrows beside the heading to open the reorder card, where you can search and add new channels and podcasts. The order also applies in Settings.",
  'P2 Musik har fått en egen ikon, så att den skiljs från P2.':
    "P2 Musik has its own icon now, so it is no longer identical to P2.",
});

// ---- WS222 / WS229 (owner, 2026-12-15): the reorder pill / card ----
Object.assign(COPY_EN, {
  'Ändra ordning': 'Reorder',
  'Radiokanaler': 'Radio channels',
});

// ---- WS191 (owner, 2026-12-14): the shared-link note ----
Object.assign(COPY_EN, {
  'Du öppnar en delad länk i webbläsaren. Öppna Min Radio från hemskärmen för dina egna favoriter och sparade avsnitt.':
    "You are opening a shared link in the browser. Open Min Radio from your Home Screen for your own favourites and saved episodes.",
});

// ---- WS161 (owner, 2026-12-10): playback speed ----
Object.assign(COPY_EN, {
  'Uppspelningshastighet': 'Playback speed',
  'Uppspelningshastighet för poddar och inspelade program: 0,8 till 1,2 — knappen bredvid viloläget.':
    'Playback speed for podcasts and recorded programmes: 0,8 to 1,2 — the button beside the sleep timer.',
  'Gäller poddar och inspelade program': 'Applies to podcasts and recorded programmes',
});
