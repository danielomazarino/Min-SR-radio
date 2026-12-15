/**
 * WS209 — the programme skip on iOS landed one edge-lag early.
 *
 * OWNER (2026-12-14): "skipping back on P3 to the hourly news showed a delay for
 * the news started of 29 seconds", then ~28 s on the reverted build. The SAME
 * number with either metadata anchor, because the seek never used one: the
 * anchored path reads `hlsInstance`, which iOS never creates, so every programme
 * skip fell through to the legacy equation, which takes the buffered edge as
 * "now" and therefore lands early. You hear the tail of the previous item and
 * the news "starts late".
 *
 * These drive the real functions: a native anchor must be produced from the
 * element's own start date, and the target must be its exact inverse.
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

function world({ startDate = null, hls = null } = {}) {
  // WS215: the seek anchor now goes through correctedStartDateMs(); the harness
  // supplies a "no skew measured" STREAM_CLOCK so these tests still assert the
  // raw inverse mapping.
  const factory = new Function('deps', `
    const { audioEl, hlsInstance, SEG_S, SR_ID3_OFFSET_S, STREAM_CLOCK, activeHlsMasterUrl } = deps;
    ${grab('startDateMsOf').replace(/^\s{2}/gm, '')}
    ${grab('streamSkewFor').replace(/^\s{2}/gm, '')}
    ${grab('correctedStartDateMs').replace(/^\s{2}/gm, '')}
    ${grab('seekAnchorForProgramme').replace(/^\s{2}/gm, '')}
    ${grab('seekTargetFromAnchor').replace(/^\s{2}/gm, '')}
    return { seekAnchorForProgramme, seekTargetFromAnchor };
  `);
  const el = {};
  if (startDate !== null) el.getStartDate = () => startDate;
  return factory({ audioEl: el, hlsInstance: hls, SEG_S: 6.4, SR_ID3_OFFSET_S: 0,
    STREAM_CLOCK: { masterUrl: null, skewMs: 0 }, activeHlsMasterUrl: () => null });
}

test('WS209: a native element supplies the anchor', () => {
  const startDateMs = 1700000000000;
  const w = world({ startDate: new Date(startDateMs) });
  const anchor = w.seekAnchorForProgramme();
  assert.deepEqual(anchor, { kind: 'startDate', startDateMs },
    'the element start date is the anchor, converted to milliseconds');
});

test('WS209: the seek target is the exact inverse of the metadata mapping', () => {
  const startDateMs = 1700000000000;
  const w = world({ startDate: new Date(startDateMs) });
  const anchor = w.seekAnchorForProgramme();
  // A programme that started 3600 s into the media timeline.
  const target = w.seekTargetFromAnchor(startDateMs + 3600 * 1000, anchor);
  assert.equal(target, 3600, 'media position = wall time minus the origin');
  // Asymmetric on purpose: a wrong implementation that forgets the origin, or
  // divides by the wrong unit, gives 1.7e9 or 1.7e6 here, never 3600.
  assert.equal(w.seekTargetFromAnchor(startDateMs, anchor), 0);
});

test('WS209: no start date and no hls.js means no anchor, never a guess', () => {
  const w = world({ startDate: null, hls: null });
  assert.equal(w.seekAnchorForProgramme(), null,
    'the legacy equation must be the fallback, not a fabricated anchor');
  assert.equal(w.seekTargetFromAnchor(1700000000000, null), null);
  // An Invalid Date is not a start date either.
  const bad = world({ startDate: new Date('nonsense') });
  assert.equal(bad.seekAnchorForProgramme(), null);
});

test('WS209: the programme skip still falls back to the legacy equation', () => {
  const at = src.indexOf('function seekToProgramTime(');
  const body = src.slice(at, src.indexOf('\n  function ', at + 10));
  assert.match(body, /const anchoredTarget = seekTargetFromAnchor\(startMs, anchor\);/);
  assert.match(body, /const legacyTarget = effectiveEndS - behindMs \/ 1000;/,
    'the legacy equation stays as the fallback');
  assert.match(body, /const target = anchoredTarget === null \? legacyTarget : anchoredTarget;/,
    'and the anchored target wins only when it exists');
});

test('WS210: the skip estimate uses the same anchor as the seek', () => {
  // OWNER, 2026-12-14: "back skipping back just works one programme back, so i
  // had to drag the slider manually and skip forward to the 22 news and then to
  // the 23 news."
  //
  // The skip now lands exactly ON a boundary. If the boundary lookups then
  // estimate the playhead from the buffered edge — which on iOS sits ~25 s
  // behind the wall clock — the estimate says "still before the boundary", so a
  // second press resolves the SAME boundary and nothing moves. The two buttons
  // appeared to ping-pong.
  const at = src.indexOf('const liveEdgeWallMs = () =>');
  assert.ok(at > -1, 'the skip seed must exist');
  const body = src.slice(at, at + 90);
  assert.match(body, /playheadWallMs44\(\)/,
    'the seed must use the shared anchor, not the raw edge');
  assert.equal(/seekableEnd - \(audioEl\.currentTime/.test(body), false,
    'and must not compute its own edge estimate');
  // The fallback is unchanged: playheadWallMs44 returns the edge formula when
  // there is no native start date, so nothing outside iOS changes.
  const fb = grab('playheadWallMs44');
  assert.match(fb, /const fallback = playheadWallMs\(\);/);
});

test('WS211: a real programme skip records where it actually landed', () => {
  // The P1 snapshot reported the anchors and the programme selection but not
  // the one number that settles a landing question. Without it, "the audio is
  // late" and "the seek landed short" produce the same report.
  const at = src.indexOf('function seekToProgramTime(');
  const body = src.slice(at, src.indexOf('\n  function ', at + 10));
  assert.match(body, /META_DIAG\.lastProgramSeek = \{/, 'the skip must be recorded');
  assert.match(body, /requestedTargetS: target,/, 'with the position it asked for');
  assert.match(body, /acceptedS: Number\.isFinite\(audioEl\.currentTime\)/,
    'and the position the player accepted');
  assert.match(body, /mode: anchoredTarget === null \? 'legacy' : 'anchored'/,
    'and which branch produced it');
  // And the copied text must show it, or the record is invisible.
  assert.match(src, /== LAST PROGRAMME SKIP/, 'the snapshot must print the section');
  assert.match(src, /LANDED SHORT BY \(s\)/, 'including the landing difference');
});
