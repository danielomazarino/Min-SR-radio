/**
 * WS192 — two defects the owner reported together, 2026-12-14.
 *
 * 1. "the other link i sent ?ep=itunes:1438343085:1000806492131 ... didn't work
 *    on android and my own iphone for some strange reason."
 *    MEASURED cause: the iTunes branch of openAppEpisodeLink required the SHOW
 *    to be in the recipient's own saved catalogue. A recipient never has the
 *    sender's saves, so the link failed for everyone but the sender.
 *
 * 2. "you need to make the card open lower down as i can't see when opened so
 *    high app that it is his pwa app as no channels or podcasts are visible."
 *    A shared-link card opens over the welcome screen, and the WS62 short-list
 *    floor stretched it to the full band height with a large empty area below.
 *
 * The user-visible failures: a toast instead of the episode, and a card that
 * hides the very app it is introducing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

function grab(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`${name} is not balanced`);
}

test('WS192: an iTunes link resolves its episode from the id, not from saves', () => {
  const open = grab('openAppEpisodeLink');
  // The show is resolvable from its iTunes id alone; extEpisodes() already does
  // exactly that, so the branch must ask it rather than the local store.
  assert.match(open, /const eps = await extEpisodes\(link\.programId, EXT_EPISODE_LIMIT_CARD\)/,
    'the branch must fetch the show\'s episodes by id');
  assert.match(open, /eps\.find\(\(e\) => e\.id === link\.episodeId\)/,
    'and pick the episode the link names');
  // The failure path must come AFTER the lookup, or the lookup is decoration.
  const lookupAt = open.indexOf('extEpisodes(link.programId');
  const toastAt = open.indexOf("showToast('Poddavsnittet hittades inte.')");
  assert.ok(lookupAt > -1 && toastAt > lookupAt,
    'the "not found" toast may only fire once the lookup has failed');
  // The saved catalogue must no longer be able to end the branch on its own.
  assert.doesNotMatch(open, /if \(!pod\.name\) \{ showToast\('Poddavsnittet hittades inte\.'\); return; \}/,
    'an empty local catalogue must not be able to fail the link');
  // And the card it opens is the EPISODE card, like the SR branch.
  assert.match(open, /openEpisodeInfoCard\(args\.info, pod, args\.playArgs, undefined, true\)/,
    'the resolved episode opens its own card, marked as shared');
});

test('WS192: the row and the link describe an external episode once', () => {
  // Two copies of the track shape would let the list row and the shared link
  // disagree about what the same episode is.
  const card = grab('openExternalPodcastCard');
  assert.match(card, /const \{ playArgs, info \} = extEpisodeCardArgs\(ep, pod\);/,
    'the row must build through the shared builder');
  assert.doesNotMatch(card, /provider: 'itunes'/,
    'and must not carry a second copy of the track literal');
  const open = grab('openAppEpisodeLink');
  assert.match(open, /const args = extEpisodeCardArgs\(ep, pod\);/,
    'the link must use the same builder');
  // The builder is self-contained: it takes the episode and the show only.
  const builder = grab('extEpisodeCardArgs');
  assert.match(builder, /return \{ playArgs, info \};/);
  assert.match(builder, /showName|pod\.image/, 'artwork falls back to the show');
});

test('WS192: a shared-link card is content-sized, so the app stays visible', () => {
  const card = grab('openEpisodeInfoCard');
  assert.match(card, /compact: !!fromSharedLink,/,
    'the shared card must relax the short-list floor');
  // The floor is the WS62 rule; the compact class is the ONE existing relaxation
  // (WS119c). Reusing it is why this needed no second height rule.
  assert.match(css, /\.sheet\.context-card\.card-compact \{\s*min-height: 0;/,
    'the compact class must still drop the floor');
  // An ordinary card keeps the floor: this change is scoped to shared links.
  assert.match(css, /min-height: calc\(100dvh - var\(--band-y\)\)/,
    'the short-list floor must remain for cards the owner opens by hand');
});
