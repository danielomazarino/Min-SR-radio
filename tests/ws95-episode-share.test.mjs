import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);

// ---------------------------------------------------------------------------
// WS95 — the episode share icon.
//
// OWNER, 2026-11-29: "build a episode sharing icon that works natively with
// sharing to apps on iphone and android on the episode card for both radio
// channels and podcasts."
//
// These tests assert BEHAVIOUR (AGENTS.md §2): the real functions are
// extracted from app.js and executed against a driven world. The card test
// runs the real openEpisodeInfoCard() with a stub openContextCard(), so what
// is asserted is what the card actually puts on screen — not that some text
// exists in the source.
// ---------------------------------------------------------------------------

function grab(name, src = APP) {
  const start = src.indexOf(`function ${name}(`);
  const asyncStart = src.indexOf(`async function ${name}(`);
  const from = asyncStart !== -1 && (start === -1 || asyncStart < start) ? asyncStart : start;
  assert.notEqual(from, -1, `${name} must exist in app.js`);
  // Brace-match from the BODY's opening brace, not from the signature: a
  // default parameter like `attrs = {}` would otherwise close the matcher at
  // the parameter list (the gotcha recorded in AGENTS.md §12).
  let i = src.indexOf('(', from);
  let p = 0;
  for (; i < src.length; i++) {
    if (src[i] === '(') p++;
    else if (src[i] === ')') { p--; if (p === 0) { i++; break; } }
  }
  while (i < src.length && src[i] !== '{') i++;
  let d = 0, end = i;
  for (; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  return src.slice(from, end + 1);
}

const SHARE_SVG_SRC = /const SHARE_SVG = ('(?:[^'\\]|\\.)*')/.exec(APP)?.[1];
assert.ok(SHARE_SVG_SRC, 'SHARE_SVG must exist in app.js');

/** A DOM stub just rich enough for el(), the header and one button. */
function makeDocument() {
  const node = (tag) => {
    const n = {
      tag,
      children: [],
      attrs: {},
      listeners: {},
      className: '',
      innerHTML: '',
      textContent: '',
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute(k, v) { n.attrs[k] = String(v); },
      getAttribute(k) { return n.attrs[k]; },
      appendChild(c) { n.children.push(c); return c; },
      insertBefore(c, ref) {
        const i = n.children.indexOf(ref);
        if (i === -1) n.children.push(c); else n.children.splice(i, 0, c);
        return c;
      },
      addEventListener(type, fn) { (n.listeners[type] ||= []).push(fn); },
      querySelector(sel) {
        const cls = sel.replace(/^\./, '');
        const walk = (x) => {
          for (const c of x.children) {
            if (typeof c.className === 'string' && c.className.split(/\s+/).includes(cls)) return c;
            const hit = walk(c);
            if (hit) return hit;
          }
          return null;
        };
        return walk(n);
      },
      remove() {},
    };
    return n;
  };
  return { createElement: node, createTextNode: (t) => ({ text: t, children: [] }), body: node('body') };
}

/**
 * The driven world. `share` is the stub navigator.share (or undefined to model
 * a platform without one); `shareRejects` makes it reject.
 */
function makeWorld({ share = true, shareRejects = null } = {}) {
  const shared = [];
  const copied = [];
  const toasts = [];
  const navigatorStub = share
    ? {
      share: (data) => {
        shared.push(data);
        return shareRejects ? Promise.reject(shareRejects) : Promise.resolve();
      },
      clipboard: { writeText: (t) => { copied.push(t); return Promise.resolve(); } },
    }
    : { clipboard: { writeText: (t) => { copied.push(t); return Promise.resolve(); } } };

  const factory = new Function('deps', 'navigator', `
    const { document, showToast } = deps;
    ${grab('el')}
    ${grab('episodeSharePayload')}
    const SHARE_SVG = ${SHARE_SVG_SRC};
    ${grab('buildShareButton')}
    // WS185: the card carries a SECOND share (a link that opens this app on the
    // episode), so the harness must supply its three pieces and the origin the
    // link is built from.
    const location = { origin: 'https://example.test', pathname: '/Min-SR-radio/', search: '' };
    const APP_SHARE_SVG = '';
    ${grab('appEpisodeLink')}
    ${grab('appSharePayload')}
    ${grab('buildAppShareButton')}

    ${grab('shareEpisode')}
    ${grab('descriptionParagraphs')}
    const formatTime = () => '12:34';
    // WS133: the card's date line picks this for an episode (date only) and
    // formatTime for a live programme. Distinct strings, so the test can tell
    // which branch ran.
    const formatDay = () => '1 jan';
    const fmtDur = (s) => String(s) + ' min';
    const playTrack = () => {};
    let card = null;
    const openContextCard = (cfg) => { card = cfg; };
    ${grab('openEpisodeInfoCard')}
    return { openEpisodeInfoCard, episodeSharePayload, shareEpisode, buildShareButton,
      card: () => card };
  `);
  const world = factory({ document: makeDocument(), showToast: (m) => toasts.push(m) }, navigatorStub);
  return { shared, copied, toasts, ...world };
}

/** Build a card and hand back its header, with the body rendered into it. */
function openCard(world, ep, pod, playArgs = null) {
  world.openEpisodeInfoCard(ep, pod, playArgs);
  const cfg = world.card();
  assert.ok(cfg, 'openEpisodeInfoCard must open a context card');
  const doc = makeDocument();
  const header = doc.createElement('div');
  header.className = 'sheet-header';
  const head = doc.createElement('div');
  head.className = 'card-head';
  const close = doc.createElement('button');
  close.className = 'sheet-close';
  header.appendChild(head);
  header.appendChild(close);
  const body = doc.createElement('div');
  body.className = 'card-body';
  cfg.buildBody(body, () => {}, header);
  return { header, close, body };
}

const SR_EP = {
  title: 'Ekot 17:45',
  description: 'Nyheter.',
  publishDateUtc: Date.parse('2026-11-29T16:45:00Z'),
  duration: 900,
  artwork: null,
  url: 'https://www.sverigesradio.se/avsnitt/2893229',
};
const POD = { name: 'Ekot nyhetssändning' };

// ---------------------------------------------------------------------------

test('WS95: the share icon hands the episode\'s own link to the native sheet', async () => {
  const world = makeWorld();
  const { header } = openCard(world, SR_EP, POD);

  const btn = header.children.find((c) => c.className === 'pod-share-btn');
  assert.ok(btn, 'the episode card must put a share button in its header');
  // LEFT of the close button, the slot family the favourite star uses.
  assert.equal(header.children.indexOf(btn), header.children.length - 2);
  assert.equal(btn.attrs['aria-label'], 'Dela avsnitt');
  assert.match(btn.innerHTML, /<svg/);

  btn.listeners.click[0]();
  await Promise.resolve();

  assert.equal(world.shared.length, 1, 'navigator.share must be called exactly once');
  assert.deepEqual(world.shared[0], {
    title: 'Ekot 17:45',
    text: 'Ekot 17:45 – Ekot nyhetssändning',
    url: 'https://www.sverigesradio.se/avsnitt/2893229',
  });
  // The native sheet was used: nothing copied, nothing toasted.
  assert.deepEqual(world.copied, []);
  assert.deepEqual(world.toasts, []);
});

test('WS95: an episode with no address gets no share icon', () => {
  const world = makeWorld();
  const { header } = openCard(world, { ...SR_EP, url: null }, POD);
  assert.equal(header.children.some((c) => c.className === 'pod-share-btn'), false,
    'a share that cannot name the episode must not be offered');
  assert.equal(world.episodeSharePayload({ ...SR_EP, url: '' }, POD), null);
  assert.equal(world.episodeSharePayload({ title: 'x' }, POD), null);
});

test('WS95: an iTunes episode shares its Apple Podcasts page, not the series', () => {
  // The real feed mapping, so a dropped field is caught here rather than on
  // the owner's phone.
  const factory = new Function('deps', `
    const { document } = deps;
    ${grab('safeStr')}
    ${grab('extArtwork')}
    ${grab('mapExtEpisode')}
    ${grab('el')}
    ${grab('episodeSharePayload')}
    return { mapExtEpisode, episodeSharePayload };
  `);
  const { mapExtEpisode, episodeSharePayload } = factory({ document: makeDocument() });
  const ep = mapExtEpisode({
    trackName: 'Ekot 17:45',
    episodeUrl: 'https://example.test/a.mp3',
    trackViewUrl: 'https://podcasts.apple.com/se/podcast/ekot/id251955878?i=1000804699042&uo=4',
    artworkUrl600: 'https://example.test/600x600bb.jpg',
    trackTimeMillis: 900000,
    releaseDate: '2026-11-29T16:45:00Z',
  });
  assert.equal(ep.link, 'https://podcasts.apple.com/se/podcast/ekot/id251955878?i=1000804699042&uo=4');
  const payload = episodeSharePayload({ title: ep.title, url: ep.link }, POD);
  assert.equal(payload.url, ep.link);
  assert.equal(payload.title, 'Ekot 17:45');
});

test('WS95: a cancelled share sheet is silent', async () => {
  const world = makeWorld({ shareRejects: Object.assign(new Error('cancelled'), { name: 'AbortError' }) });
  await world.shareEpisode({ title: 't', text: 't', url: 'https://example.test/e' });
  assert.deepEqual(world.copied, [], 'cancelling must not fall back to copying');
  assert.deepEqual(world.toasts, [], 'cancelling must not toast an error');
});

test('WS95: without a native sheet the link is copied instead', async () => {
  const world = makeWorld({ share: false });
  await world.shareEpisode({ title: 't', text: 't', url: 'https://example.test/e' });
  assert.deepEqual(world.copied, ['https://example.test/e']);
  assert.deepEqual(world.toasts, ['Länk kopierad']);
});

test('WS95: a share the platform rejects still leaves the user a copy', async () => {
  const world = makeWorld({ shareRejects: Object.assign(new Error('nope'), { name: 'NotAllowedError' }) });
  await world.shareEpisode({ title: 't', text: 't', url: 'https://example.test/e' });
  assert.deepEqual(world.copied, ['https://example.test/e']);
  assert.deepEqual(world.toasts, ['Länk kopierad']);
});

test('WS133: a podcast episode card shows the DATE only; a live programme keeps its clock', () => {
  // OWNER, 2026-12-08: "to save space remove the podcast publishing time and
  // just keep the date". Driven: the card's own meta line is read back, and
  // the two formatters return DIFFERENT strings in this harness ('1 jan' vs
  // '12:34'), so the assertion tells which branch actually ran. That the date
  // formatter itself carries no clock is proven in the WS133 test in
  // ws84-episode-card-star-sport.test.mjs, which executes the real one.
  const find = (n, cls, out = []) => {
    for (const c of n.children || []) {
      if (typeof c.className === 'string' && c.className.split(/\s+/).includes(cls)) out.push(c);
      find(c, cls, out);
    }
    return out;
  };

  const episode = openCard(makeWorld(), SR_EP, POD);
  const epMeta = find(episode.body, 'epi-info-meta')[0];
  assert.ok(epMeta, 'the card must show a date line');
  assert.match(epMeta.textContent, /1 jan/, 'an episode must use the date-only label');
  assert.doesNotMatch(epMeta.textContent, /12:34/, 'an episode must not show a publish time');

  // A live programme passes no url (WS95) and keeps the clock.
  const programme = openCard(makeWorld(), { ...SR_EP, url: null }, POD);
  const progMeta = find(programme.body, 'epi-info-meta')[0];
  assert.ok(progMeta, 'the programme card must show a date line');
  assert.match(progMeta.textContent, /12:34/, 'a live programme keeps its start time');
});
