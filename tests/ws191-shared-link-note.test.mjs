/**
 * WS191 — the shared-link note, and the one question it asks.
 *
 * OWNER (2026-12-14): "implement what blings easy coding and business value",
 * after a verification pass found no iOS mechanism that opens an installed
 * home-screen web app from a tapped HTTPS link.
 *
 * The user-visible failure this guards is a FALSE SENTENCE on the owner's phone:
 * "you are opening a shared link in the browser" printed inside the installed
 * app, where it is not true. The second is the opposite: the note never
 * appearing for the recipient it was written for.
 *
 * So the gate is DRIVEN, not pattern-matched. `isStandalonePresentation()` is
 * self-contained (it reads only `window`), so it is extracted from app.js and
 * run against a fake window in each presentation. Retyping its logic here would
 * let the two drift, which is the mistake this repository records most often.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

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

/** Run the real predicate against a fake window. */
function presentation({ displayMode = 'browser', iosFlag = undefined } = {}) {
  const body = grab('isStandalonePresentation').replace(/^\s{2}/gm, '');
  const fn = new Function('window', `${body}\nreturn isStandalonePresentation();`);
  const fake = {
    matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' && displayMode === 'standalone' }),
    navigator: iosFlag === undefined ? {} : { standalone: iosFlag },
  };
  return fn(fake);
}

test('WS191: the presentation test answers for both platforms', () => {
  // The two states the note's sentence depends on.
  assert.equal(presentation({ displayMode: 'browser' }), false,
    'a browser tab is not the installed app');
  assert.equal(presentation({ displayMode: 'standalone' }), true,
    'the installed app is standalone');
  // iOS's own flag, which the media query alone does not cover.
  assert.equal(presentation({ displayMode: 'browser', iosFlag: true }), true,
    'navigator.standalone on iOS means installed, even without the media query');
  assert.equal(presentation({ displayMode: 'browser', iosFlag: false }), false,
    'and false must stay false');
  // A browser that throws on matchMedia (older/odd engines) must not show the
  // note rather than crash the card.
  const body = grab('isStandalonePresentation').replace(/^\s{2}/gm, '');
  const fn = new Function('window', `${body}\nreturn isStandalonePresentation();`);
  assert.equal(fn({ matchMedia: () => { throw new Error('nope'); }, navigator: {} }), false,
    'an unreadable environment must fall back to browser, never to a crash');
});

test('WS191: the note is gated on BOTH the shared link and the browser', () => {
  const card = grab('openEpisodeInfoCard');
  // The flag alone would print the note on every episode card opened by hand;
  // the presentation test alone would print it inside the installed app.
  assert.match(card,
    /if \(fromSharedLink && !isStandalonePresentation\(\)\) \{/,
    'the note must require a shared link AND a browser presentation');
  const gateAt = card.indexOf('if (fromSharedLink && !isStandalonePresentation()) {');
  const noteAt = card.indexOf('Du öppnar en delad länk i webbläsaren', gateAt);
  const bodyAt = card.indexOf('body.appendChild(info)', gateAt);
  assert.ok(noteAt > gateAt && bodyAt > noteAt,
    'and the sentence must be INSIDE that gate, in the card body');
  // Only the shared-link path may claim the card came from a link.
  const open = src.slice(src.indexOf('async function openAppEpisodeLink('));
  assert.match(open.slice(0, open.indexOf('\n  }')),
    /openEpisodeInfoCard\(args\.info, pod, args\.playArgs, undefined, true\)/,
    'the shared-link path must be the one that passes the flag');
  // ---- RESTATED 2026-12-14 (WS192): the flag now has TWO legitimate homes ----
  // The SR branch and the iTunes branch both open a card named by a shared link.
  // What must stay true is narrower and stronger than a count: no caller
  // OUTSIDE openAppEpisodeLink may mark a card as shared, or a card the owner
  // opened by hand would claim it came from a link.
  const otherCallers = [...src.matchAll(/openEpisodeInfoCard\(/g)].length;
  assert.ok(otherCallers >= 2, 'the card still has its ordinary callers');
  const flagged = [...src.matchAll(/openEpisodeInfoCard\([^;]*?true\)/g)].map((m) => m.index);
  assert.ok(flagged.length >= 1, 'the shared-link path must mark the card');
  const openStart = src.indexOf('async function openAppEpisodeLink(');
  const openEnd = src.indexOf('\n  }', openStart);
  for (const at of flagged) {
    assert.ok(at > openStart && at < openEnd,
      'only openAppEpisodeLink may open a card as shared');
  }
});
