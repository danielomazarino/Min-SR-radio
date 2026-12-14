// WS185 (owner, 2026-12-14): "create a sharing icon specifically for this pwa app
// that shares a card that opens in the pwa app or web player for the github page
// as a complement to the sharing button that is sharing the general podcast link.
// to be clear i want the existing icon to stay as is".
//
// Two shares, two questions: the existing one hands over the episode's own page,
// the new one hands over a link that opens THIS app on that episode. These tests
// execute the real link builder and assert the card offers both, in that order.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function grabRaw(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} must exist`);
  let i = src.indexOf('(', start), p = 0;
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
  return src.slice(start, end + 1);
}

function world(origin = 'https://danielomazarino.github.io', pathname = '/Min-SR-radio/') {
  const fn = new Function('location', `
    ${grabRaw('appEpisodeLink')}
    ${grabRaw('appSharePayload')}
    return { appEpisodeLink, appSharePayload };
  `);
  return fn({ origin, pathname, search: '' });
}

test('the app link names the episode on THIS app, at whatever host serves it', () => {
  const w = world();
  assert.equal(w.appEpisodeLink('sr', 2519, 2894056),
    'https://danielomazarino.github.io/Min-SR-radio/?ep=sr:2519:2894056',
    'the link must open the app itself on that episode');
  // Local dev and any other host: built from the page's own origin and path.
  const local = world('http://127.0.0.1:3000', '/');
  assert.equal(local.appEpisodeLink('sr', 2519, 2894056), 'http://127.0.0.1:3000/?ep=sr:2519:2894056');
  assert.equal(w.appEpisodeLink('sr', 2519, null), null,
    'an episode without an id has no app link — never a link to the show as a whole');
});

test('the payload carries the episode name and the app URL, not the SR page', () => {
  const w = world();
  const share = { title: 'Adventsljusen', text: 'Adventsljusen – Andliga sånger', url: 'https://www.sverigesradio.se/avsnitt/123' };
  const payload = w.appSharePayload(share, 'sr', 2447, 123);
  assert.equal(payload.title, 'Adventsljusen');
  assert.equal(payload.url, 'https://danielomazarino.github.io/Min-SR-radio/?ep=sr:2447:123');
  assert.notEqual(payload.url, share.url, 'the two shares must not hand over the same address');
});

test('the card offers both shares, the existing one untouched and to the right', () => {
  const card = src.slice(src.indexOf('function openEpisodeInfoCard('));
  const appAt = card.indexOf('buildAppShareButton(appShare)');
  const oldAt = card.indexOf('row.insertBefore(buildShareButton(share), closeBtn)');
  assert.ok(appAt > -1, 'the app share must be built on the episode card');
  assert.ok(oldAt > -1 && appAt < oldAt,
    'the app share is inserted FIRST into the controls row, so the existing share '
    + 'keeps its place to its right');
  // The existing button and its payload are unchanged.
  assert.match(src, /function buildShareButton\(payload\) \{[^}]*'aria-label': 'Dela avsnitt'/,
    'the existing share keeps its label and behaviour');
});

test('a shared link opens that episode in the app and cleans the address', () => {
  // ---- RESTATED 2026-12-14 (WS188, owner): the link is read BEFORE any early
  // return. MEASURED: a fresh browser session (no favourites) showed the welcome
  // screen and returned, so the card never appeared.
  const bootAt = src.indexOf('async function boot(');
  const readAt = src.indexOf('const sharedLink = readAppEpisodeLink();', bootAt);
  const welcomeAt = src.indexOf("Välkommen! Välj dina favoritkanaler", bootAt);
  const renderHomeAt = src.indexOf('renderHome();', bootAt);
  assert.ok(readAt > -1, 'boot must read the link');
  assert.ok(readAt < welcomeAt,
    'the read must come BEFORE the welcome early-return, or a fresh session '
    + 'never reaches it');
  assert.ok(readAt < renderHomeAt, 'and before the first home render');
  assert.match(src.slice(readAt, readAt + 120), /openAppEpisodeLink\(sharedLink\)/,
    'and it must open the card it names');
  const open = src.slice(src.indexOf('async function openAppEpisodeLink('));
  assert.match(open, /history\.replaceState\(\{\}, '', `\$\{location\.pathname\}/,
    'the query must be removed first, so a reload does not reopen a dismissed card');
  assert.match(open, /srEpisodeCardArgs\(ep, pod\)/,
    'and the card must be built by the one row builder, not a second description '
    + 'of the same episode');
});