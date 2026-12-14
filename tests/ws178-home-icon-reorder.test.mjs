// WS178 (owner, 2026-12-13): "longpress on the headers kanaler and poddar make
// the icons wiggle like they do on ios ... then build so that the user can
// reorganise the sort order from the home screen directly and make sure that it
// syncs with the settings order".
//
// The failure this must catch is a home-screen order stored somewhere the
// settings list does not read: the icons would look rearranged until the next
// render, then snap back. Both surfaces must write and read the ONE order key.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function body(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} must exist`);
  const sigEnd = src.indexOf(') {', start);
  const open = src.indexOf('{', sigEnd);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`${name} body did not close`);
}
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

test('a long-press on either section heading arms the reorder mode', () => {
  const build = strip(body('buildIconSection'));
  assert.match(build, /addLongPress\(heading, \(\) => startHomeReorder\(kind, sec, scroller, heading\)\)/,
    'the HEADING is the handle — the icons keep their tap-to-play and '
    + 'long-press-to-open-card meanings until the mode is armed');
  // ---- SUPERSEDED 2026-12-13 (WS180, owner) -------------------------
  // WHAT IT USED TO SAY: "there must be a way out that is not a hidden gesture"
  // (asserted by the presence of a Klar button).
  // OWNER: "i also realised that the klar buttons are not needed. this as the
  // rearranged radio channels i did sticked without pushing klar when i clicked
  // elsewhere in the app." The mode now ends on an outside tap, and carries no
  // chrome of its own — asserted here, the same strength in the other direction.
  const start = body('startHomeReorder');
  assert.doesNotMatch(start, /reorder-done|reorder-bar/,
    'no done button and no bar: the owner showed the mode does not need one');
  assert.match(start, /document\.addEventListener\('pointerdown', onDocDown, true\)/,
    'and an outside tap must end the mode, or the row stays a rearrangement surface');
  // ---- WS181 (owner, 2026-12-14): "add so that tapping on the bluemarked
  // kanaler or poddar makes the 'klar move'". A marked heading invites a tap.
  assert.match(start, /heading\.addEventListener\('click', onHeadingTap\)/,
    'a tap on the blue-marked heading must end the mode');
  assert.match(start, /heading\.removeEventListener\('click', onHeadingTap\)/,
    'and the listener must leave with the mode, or a later tap on a normal '
    + 'heading would do nothing but still be bound');
  const tap = start.slice(start.indexOf('const onHeadingTap'), start.indexOf('heading.addEventListener'));
  assert.match(tap, /podcast-section-actions/,
    'a tap on the heading\'s own buttons must not be read as "I am finished"');
});

test('the mode takes the taps, so the icon handlers stay untouched', () => {
  const start = body('startHomeReorder');
  assert.match(start, /class: 'reorder-shield'/,
    'a transparent layer over the row is what stops a tap in the row from '
    + 'playing or opening a card while rearranging');
  // The suite extracts the icon's onclick and executes it with a fixed argument
  // list; a guard inside it that reads `sec` broke two guards (measured). The
  // shield exists so that guard is not needed.
  const build = strip(body('buildIconSection'));
  const click = build.slice(build.indexOf('onclick: () => {'), build.indexOf('onclick: () => {') + 400);
  assert.doesNotMatch(click, /reordering/,
    'the icon click handler must not consult the reorder state — the shield '
    + 'already prevents it from being reached');
});

test('the drop writes the ONE order key both surfaces read', () => {
  const start = body('startHomeReorder');
  assert.match(start, /persistHomeRowOrder\(kind, order\)/,
    'letting go must write the order, or the row snaps back on the next render');
  const persist = body('persistHomeRowOrder');
  assert.match(persist, /persistPodcastRowOrder\(order\)/,
    'podcasts go into the same key the settings sheet reads');
  assert.match(persist, /persistChannelRowOrder\(order\)/,
    'and so do channels');
  // Provider stores keep their own members, in the dragged relative order: the
  // settings sheet reads BOTH, so a stale slice would undo half the drag.
  assert.match(persist, /saveExternalPodcasts\(/,
    'external podcasts must follow the drag in their own store');
  assert.match(persist, /saveBauerFavorites\(/,
    'Bauer channels too');
  assert.match(persist, /saveIntlFavorites\(/,
    'and international channels');
});

test('the wiggle is the iOS idiom, and it stops when the mode does', () => {
  assert.match(css, /@keyframes sr-wiggle/,
    'the row must actually jiggle, or the mode is invisible');
  assert.match(css, /\.section\.reordering \.stream-icon\.wiggle \{[^}]*animation: sr-wiggle/,
    'and only while rearranging');
  const start = body('startHomeReorder');
  assert.match(start, /classList\.remove\('wiggle', 'dragging'\)/,
    'the animation must be removed on exit, not left running');
});

// ---- WS180/WS183 (owner): "strange handling of poddar ... remove the
// unnecessary pills"; then "i find the removal you did of ios and also android
// automatic blue marking to be an issue ... scan though the whole app and remove
// the blue marking in all places" — the other way around: the marking goes.

test('nothing confirms a reorder: no pill, no toast', () => {
  const start = body('startHomeReorder');
  assert.doesNotMatch(strip(start), /showToast\(/,
    'the drop is silent — the owner called the confirmations disturbing');
  assert.doesNotMatch(strip(src).match(/function buildIconSection[\s\S]{0,4000}/)?.[0] || '',
    /reorder-done/,
    'and the home row grows no button for it');
});

test('no surface of the app can be marked, not just the home rows', () => {
  // WS183 (owner, 2026-12-14): the suppression is app-wide, "not only on the
  // header longpresses but throughout the whole app where longpress is opening
  // cards or functionalities". A section-scoped rule would leave every other
  // long-press surface (cards, tablå rows, the player) marking text.
  // The file has one `body` rule for typography and a second for this; the
  // property is that SOME body rule carries both declarations.
  const rootRules = [...css.matchAll(/\nbody \{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(rootRules.length, 'the root must carry a rule');
  const root = rootRules.find((r) => /user-select:\s*none/.test(r));
  assert.ok(root, 'long-press is a gesture here, never a request to select text');
  assert.match(root, /-webkit-touch-callout:\s*none/,
    'iOS needs the callout suppressed too, or its Copy / Look Up menu still opens');
  // Reading matter opts back in, so an article can still be copied.
  const readable = css.match(/\.article-reader,\s*\n\.epi-info-desc[^{]*\{([^}]*)\}/);
  assert.ok(readable, 'article and description text must opt back into selection');
  assert.match(readable[1], /user-select:\s*text/);
  // ---- RESTATED 2026-12-14 (WS187, owner): "the header doesn't become blue".
  // The owner asked for exactly ONE painted mark back — the FLASHAR heading while
  // its fold-down panel is open. The platform marking stays suppressed, and no
  // other surface may grow a tint.
  const tints = [...css.matchAll(/rgba\(10, 132, 255[^;]*;/g)].length;
  assert.equal(tints, 1, 'exactly one painted mark may exist, and it is the flashes heading');
  assert.match(css, /\.section-title\.armed \{[^}]*rgba\(10, 132, 255/,
    'and it belongs to the armed heading class');
});

test('arming the row paints nothing on the heading', () => {
  // WS183: the blue tint I painted for the armed heading is gone; the mode shows
  // itself through the jiggle alone. (The owner first asked for the tint, then
  // for every marking to be removed — this asserts the final decision.)
  assert.doesNotMatch(css, /\.section\.reordering \.section-title \{/,
    'no painted mark may remain on an armed heading');
});
