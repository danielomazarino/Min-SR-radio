/**
 * WS205 — getStartDate() returns a Date, and the experiment wanted milliseconds.
 *
 * THE DEFECT, found by review rather than by the suite: `playheadWallMs44()`
 * passed `audioEl.getStartDate()` straight into `ws44PlayheadWallMs()`, which
 * validates its argument with `Number.isFinite`. A Date object is never finite,
 * so every call since WS44 fell through to the fallback and the native timebase
 * was never exercised — the experiment could not have produced a result.
 *
 * The failure this must catch is exactly that shape: a value handed on without
 * conversion, which fails silently and looks like "the candidate equals the
 * old anchor".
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

/** Run the real playheadWallMs44 against a fake element and transport. */
function candidate({ startDate, hasMethod = true, transport = 'native-hls', currentTime = 100, throws = false }) {
  const body = grab('playheadWallMs44').replace(/^\s{2}/gm, '');
  const ws44 = grab('ws44PlayheadWallMs').replace(/^\s{2}/gm, '');
  const convert = grab('startDateMsOf').replace(/^\s{2}/gm, '');
  // WS215: the anchor now goes through correctedStartDateMs(), which subtracts
  // this channel's measured skew. Extracted from app.js; the harness supplies a
  // "no skew measured" STREAM_CLOCK, so these tests still assert the raw
  // conversion.
  const factory = new Function('deps', `
    const { audioEl, ws40Transport, playheadWallMs, WS44_CANARY, STREAM_CLOCK, activeHlsMasterUrl } = deps;
    ${grab('streamSkewFor').replace(/^\s{2}/gm, '')}
    ${grab('correctedStartDateMs').replace(/^\s{2}/gm, '')}
    ${convert}
    ${ws44}
    ${body}
    return { playheadWallMs44 };
  `);
  const el = { currentTime };
  if (hasMethod) {
    el.getStartDate = () => {
      if (throws) throw new Error('nope');
      return startDate;
    };
  }
  const w = factory({
    audioEl: el,
    ws40Transport: () => transport,
    playheadWallMs: () => 1000,   // the fallback, distinguishable from any real answer
    WS44_CANARY: null,
    STREAM_CLOCK: { masterUrl: null, skewMs: 0 },
    activeHlsMasterUrl: () => null,
  });
  return w.playheadWallMs44();
}

test('WS205: a Date from getStartDate is converted, not handed on', () => {
  // 1970 + 1 700 000 s is far from the fallback (1000), so a fallback cannot
  // masquerade as a correct answer.
  const startDate = new Date(1700000000000);
  assert.equal(candidate({ startDate, currentTime: 100 }), 1700000000000 + 100000,
    'the candidate must be startDate.getTime() + currentTime * 1000');
});

test('WS205: an unusable start date falls back rather than inventing a time', () => {
  assert.equal(candidate({ startDate: null }), 1000, 'null means fallback');
  assert.equal(candidate({ startDate: undefined }), 1000, 'undefined means fallback');
  assert.equal(candidate({ startDate: new Date('nonsense') }), 1000,
    'an Invalid Date must not become NaN or 1970');
  assert.equal(candidate({ startDate: {}, currentTime: 100 }), 1000,
    'an object that is not a Date must fall back');
  assert.equal(candidate({ startDate: new Date(1700000000000), throws: true }), 1000,
    'a throwing method must fall back');
  assert.equal(candidate({ startDate: new Date(1700000000000), hasMethod: false }), 1000,
    'a missing method must fall back');
});

test('WS205: the non-native transport never uses the native timebase', () => {
  // hls.js feeds MSE; getStartDate() would describe the wrong timeline there.
  assert.equal(candidate({ startDate: new Date(1700000000000), transport: 'hls' }), 1000,
    'hls.js must keep its own anchor');
});

test('WS205: the candidate is measured in the snapshot, production is not switched', () => {
  // The split is the whole point: measure first, switch only on evidence.
  assert.match(src, /candidateWallMs,/, 'the snapshot must carry the candidate');
  assert.match(src, /candidate minus production anchor \(ms\)/,
    'and the copied text must show the difference');
  const meta = src.slice(src.indexOf('function resolveMetadataForPosition('));
  const body = meta.slice(0, meta.indexOf('\n  function '))
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  assert.match(body, /const atMs = playheadWallMs\(\);/,
    'production metadata keeps the edge anchor until the device validates the candidate');
});
