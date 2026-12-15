/**
 * WS215 — per-channel clock skew, measured at runtime.
 *
 * OWNER (2026-12-15): "we need a working dynamic solution for multiple channels."
 *
 * MEASURED from the server: four of SR's five HLS channels declare a playlist
 * edge ~30 s ahead of the wall clock (p1 +29.5, p2 +28..34, p2sm +31.5,
 * p4gbg +30.4) while P3 reads -4..-10. A live edge cannot be 30 s in the
 * future, so those streams' date stamps run ahead and the anchor built from
 * them (getStartDate) lands early. P1's hourly news was measured ~30 s off.
 *
 * The correction is DERIVED per channel from the playlist it is playing, never
 * a stored constant, and is zero for a normal stream or when unmeasured.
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

function rule(edgeWallMs, nowMs, segmentDurationS) {
  const body = grab('streamClockSkew').replace(/^\s{2}/gm, '');
  const fn = new Function(`${body}\nreturn streamClockSkew;`)();
  return fn(edgeWallMs, nowMs, segmentDurationS);
}

test('WS215: a stream whose edge is ~30 s ahead is corrected by that amount', () => {
  // The P1 measurement: edge +29.5 s relative to now, 6.4 s segments.
  const v = rule(1_000_000 + 29_500, 1_000_000, 6.4);
  assert.equal(v.rawMs, 29_500);
  assert.equal(v.thresholdMs, 12_800, 'two segments');
  assert.equal(v.skewMs, 29_500, 'the whole measured skew is subtracted');
});

test('WS215: a normal stream is not touched', () => {
  // P3 measured -4..-10 s; a live playlist may also sit up to one segment
  // ahead legitimately. Neither is a skew.
  assert.equal(rule(1_000_000 - 4_000, 1_000_000, 6.4).skewMs, 0, 'P3, behind');
  assert.equal(rule(1_000_000 - 9_800, 1_000_000, 6.4).skewMs, 0, 'P3, further behind');
  assert.equal(rule(1_000_000 + 5_000, 1_000_000, 6.4).skewMs, 0, 'one segment ahead is normal');
  assert.equal(rule(1_000_000 + 12_000, 1_000_000, 6.4).skewMs, 0, 'just under two segments');
});

test('WS215: unreadable inputs produce no correction', () => {
  assert.equal(rule(NaN, 1_000_000, 6.4), null, 'no edge reading');
  assert.equal(rule(1_000_000, NaN, 6.4), null, 'no clock');
  // A missing segment duration falls back to 6.4 s, not to "no threshold".
  assert.equal(rule(1_000_000 + 13_000, 1_000_000, undefined).thresholdMs, 12_800);
});

function anchor({ startDateMs, clockUrl, clock }) {
  const factory = new Function('deps', `
    const { audioEl, STREAM_CLOCK, activeHlsMasterUrl } = deps;
    ${grab('startDateMsOf').replace(/^\s{2}/gm, '')}
    ${grab('streamSkewFor').replace(/^\s{2}/gm, '')}
    ${grab('correctedStartDateMs').replace(/^\s{2}/gm, '')}
    return { correctedStartDateMs };
  `);
  const el = { getStartDate: () => new Date(startDateMs) };
  return factory({ audioEl: el, STREAM_CLOCK: clock, activeHlsMasterUrl: () => clockUrl });
}

test('WS215: the correction is applied to the playing channel only', () => {
  const startDateMs = 1_800_000_000_000;
  const measured = { masterUrl: 'https://cdn/p1.m3u8', skewMs: 29_500 };
  // Playing P1: subtract the measured skew.
  assert.equal(anchor({ startDateMs, clockUrl: 'https://cdn/p1.m3u8', clock: measured })
    .correctedStartDateMs(), startDateMs - 29_500);
  // Switched to P3: the P1 reading must NOT be applied to another channel.
  assert.equal(anchor({ startDateMs, clockUrl: 'https://cdn/p3.m3u8', clock: measured })
    .correctedStartDateMs(), startDateMs,
    'a skew measured for one channel must never leak to another');
  // No reading yet: zero.
  assert.equal(anchor({ startDateMs, clockUrl: 'https://cdn/p1.m3u8', clock: { masterUrl: null, skewMs: 0 } })
    .correctedStartDateMs(), startDateMs);
  // No usable element date: null, so the caller falls back to the edge anchor.
  const noDate = new Function('deps', `
    const { audioEl, STREAM_CLOCK, activeHlsMasterUrl } = deps;
    ${grab('startDateMsOf').replace(/^\s{2}/gm, '')}
    ${grab('streamSkewFor').replace(/^\s{2}/gm, '')}
    ${grab('correctedStartDateMs').replace(/^\s{2}/gm, '')}
    return { correctedStartDateMs };
  `)({ audioEl: {}, STREAM_CLOCK: measured, activeHlsMasterUrl: () => measured.masterUrl });
  assert.equal(noDate.correctedStartDateMs(), null);
});

test('WS215: both the seek and the skip estimate read the corrected anchor', () => {
  // The two places that consumed startDateMsOf directly now go through the
  // correction. A correction applied to one and not the other would put the
  // playhead and the skip on different clocks — the WS210 defect again.
  const playhead = grab('playheadWallMs44');
  assert.match(playhead, /startDateMs = correctedStartDateMs\(\);/);
  const seek = grab('seekAnchorForProgramme');
  assert.match(seek, /const startDateMs = correctedStartDateMs\(\);/);
  // The measurement is triggered when a live HLS channel is playing.
  assert.match(src, /if \(cur && cur\.kind === 'live' && cur\.transport === 'hls'\) refreshStreamSkew\(\);/);
  // And the copied diagnostics show the skew it measured.
  assert.match(src, /== STREAM CLOCK SKEW/);
});
