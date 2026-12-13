// WS171 (owner, 2026-12-12): "the player is stale and doesn't pickup in the
// right place when i come back to the app with the stream still playing".
//
// The user-visible failure: open the big cover view on a podcast, leave the app
// playing, come back — the big view still shows the clock and slider of the
// moment it was opened, because its controls are a COPY of the player's row and
// that copy was only refreshed by `paint()`, which fires on a track change. A
// podcast has none, so the copy never moved.
//
// The second half is the panel's own clock: it follows `timeupdate`, and the
// first tick after a resume can be a second away, so the app shows the position
// it had before the app went away. It now re-runs the row's own updater the
// moment the app becomes visible.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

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

test('the big view re-copies the player clock on a beat, not only on a repaint', () => {
  const view = body('openAlbumView');
  // The mirror's own refresh must exist as a timer that ends with the view.
  const timer = view.match(/const syncTimer = setInterval\(\(\) => \{[\s\S]*?\}, ALBUM_SYNC_MS\);/);
  assert.ok(timer, 'the view must tick its mirror, or a podcast freezes it at open time');
  assert.match(timer[0], /syncSeekClone\(\)/,
    'each tick must copy the REAL row, which is the single source of the position');
  // WS174 (owner, 2026-12-13: "so it is a sync issue"): the words and picture
  // must follow the same beat. They were written only by the repaint hook, so a
  // panel rebuilt by any other path left the open view describing the previous
  // moment — the owner tapped a playing song's cover and got the channel logo.
  assert.match(timer[0], /paintContent\(\)/,
    'the beat must refresh the title/artist/picture too, or the view can lag the '
    + 'panel by a whole song');
  // A tick that never stops is a leak on every open/close pair.
  const close = view.slice(view.indexOf('const close = () => {'));
  assert.match(close.slice(0, 400), /clearInterval\(syncTimer\)/,
    'closing the view must stop its tick');
  // A hidden app has nothing to paint, and the weather guards' anchor line must
  // stay unique — that collision was measured (three red tests on correct code).
  assert.match(timer[0], /document\.visibilityState === 'hidden'/,
    'the tick must skip a hidden app without reusing the weather sentinel line');
});

test('returning to the app re-runs the seek row\'s own updater at once', () => {
  const handler = src.slice(src.indexOf("document.addEventListener('visibilitychange'"));
  const first = handler.slice(0, handler.indexOf('});') + 3);
  assert.match(first, /audioEl\._srUpd/,
    'the panel clock must be re-synced on resume, or it shows the position from '
    + 'before the app went away until the next timeupdate');
  assert.match(first, /if \(!document\.hidden && typeof audioEl\._srUpd === 'function'\) audioEl\._srUpd\(\);/,
    'the sync must only run when the app is visible, and only through the row\'s '
    + 'own updater (one source, no second opinion)');
});