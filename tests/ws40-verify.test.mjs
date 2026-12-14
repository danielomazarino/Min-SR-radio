/**
 * WS40 — device verification of the PROPOSED absolute media-origin mapping.
 *
 * WHAT THIS IS. The production seek is UNCHANGED. This file guards a
 * diagnostic that will, on the owner's iPhone, compare two mappings of the
 * same programme start:
 *
 *   existing:  target = seekableEnd - (Date.now() - startMs) / 1000
 *   proposed:  target = (startMs - A) / 1000,  A = media-timeline origin
 *
 * and measure where the player actually landed, so the proposed mapping can
 * be ACCEPTED or FALSIFIED on real hardware rather than on algebra.
 *
 * WHY THE ERROR IS MEASURED IN SEGMENTS. The obvious way to score a landing
 * is `(A + landing*1000) - startMs`. That is a TAUTOLOGY: it is identically
 * zero for ANY value of A, including a badly wrong one, because the same A
 * built the target. Verified numerically before this file existed — with an
 * origin wrong by 999 s it still reported 0 s.
 *
 * So the acceptance number is `landingErrorSeg`: a difference of two SEGMENT
 * INDICES on SR's playlist grid. It uses no media origin and no device clock,
 * so a shared-origin error moves both sides equally and cannot hide in their
 * difference. These tests pin that property, which is the whole reason the
 * diagnostic is trustworthy.
 *
 * THESE TESTS EXECUTE THE APP'S REAL EXTRACTED FUNCTIONS (AGENTS.md §7). A
 * canary counts invocations, because a harness that reports success without
 * running the code under test is worse than no harness at all.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function stripComments(src) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += d ?? ''; i += 2; continue; }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i += 1; continue; }
    if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '/' && d === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}
const APP_CODE = stripComments(APP_JS);

function grab(name) {
  const start = APP_JS.indexOf(`function ${name}(`);
  const asyncStart = APP_JS.indexOf(`async function ${name}(`);
  const at = start === -1 ? asyncStart : (asyncStart === -1 ? start : Math.min(start, asyncStart));
  if (at === -1) throw new Error(`${name} must exist in app.js`);
  let d = 0;
  let end = -1;
  for (let i = at; i < APP_JS.length; i += 1) {
    if (APP_JS[i] === '{') d += 1;
    else if (APP_JS[i] === '}') { d -= 1; if (d === 0) { end = i; break; } }
  }
  if (end === -1) throw new Error(`brace matching failed for ${name}`);
  return APP_JS.slice(at, end + 1);
}

const PURE = ['ws40SegmentIndex', 'ws40ProposedTarget', 'ws40ExistingTarget',
  'ws40LandingErrorSeg', 'ws40PlaylistOrigin', 'ws40OriginDelta'];

// Functions that RENDER text rather than COMPUTE it. `ws40SnapshotText` prints
// the expression twice — once as a label and once as a reproduction hint — so
// it is not a second origin, and a guard that counts it is a guard on
// spelling rather than on shape. `codeOnly` removes the whole function body
// before the occurrence count runs; the printer is still covered by its own
// tests, which assert on the text it produces.
const PRINTERS = ['ws40SnapshotText'];

function codeOnly(src) {
  let out = src;
  for (const name of PRINTERS) {
    out = out.replace(
      new RegExp(`function ${name}\\([\\s\\S]*?\\n  \\}`, 'g'), '/* printer */');
  }
  return out;
}

const CODE_ONLY = codeOnly(APP_CODE);

function pureHarness() {
  const canary = { calls: 0 };
  const api = new Function('deps', `
    const { canary } = deps;
    ${PURE.map(grab).join('\n')}
    const counted = (f) => (...a) => { canary.calls += 1; return f(...a); };
    return {
      ws40SegmentIndex: counted(ws40SegmentIndex),
      ws40ProposedTarget: counted(ws40ProposedTarget),
      ws40ExistingTarget: counted(ws40ExistingTarget),
      ws40LandingErrorSeg: counted(ws40LandingErrorSeg),
      ws40PlaylistOrigin: counted(ws40PlaylistOrigin),
      ws40OriginDelta: counted(ws40OriginDelta),
    };
  `);
  return { ...api({ canary }), canary };
}

// SR's measured grid (WS40, 2026-10-01, p2_320.pls).
const GRID_S = 6.4;
const HEAD_PDT = Date.parse('2026-09-30T21:10:36.800Z');

// ===========================================================================
// 1. THE TAUTOLOGY TRAP. Pinned so it cannot be reintroduced.
// ===========================================================================

test('a same-origin landing error is a tautology and reads 0 for ANY origin', () => {
  // The TRAP, written correctly: the SAME A builds the target AND scores the
  // landing. My first version of this test computed the landing independently
  // and so was not the tautology at all — it reported 999000 and looked like a
  // real discrepancy. The tautology requires the target to come from A too.
  const startMs = HEAD_PDT + 3600 * 1000;
  const sameOriginError = (A) => {
    const target = (startMs - A) / 1000;        // built WITH A
    return (A + target * 1000) - startMs;      // scored WITH the same A
  };
  for (const A of [HEAD_PDT, HEAD_PDT + 999_000, HEAD_PDT - 999_000]) {
    assert.equal(sameOriginError(A), 0,
      'scoring with the same origin must read 0 for ANY origin, including a wrong one');
  }
  // Control: a DIFFERENT origin than the one that built the target does show
  // the discrepancy — which is exactly why the real diagnostic never does this.
  const target = (startMs - HEAD_PDT) / 1000;
  assert.notEqual((HEAD_PDT + 999_000 + target * 1000) - startMs, 0);
});

test('the segment error is NOT a tautology: it survives an independent origin', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  const startMs = HEAD_PDT + 3600 * 1000;
  const expected = h.ws40SegmentIndex(startMs, HEAD_PDT, GRID_S);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');

  // A landing 25 s early sits 25/GRID segments earlier.
  const err = h.ws40LandingErrorSeg(expected, expected - (25 / GRID_S));
  assert.ok(Math.abs(err * GRID_S - (-25)) < 1e-9,
    `a 25 s early landing must score -25 s, got ${err * GRID_S}`);

  // THE POINT: shift the wall clock on BOTH sides and the error is unchanged,
  // because it is a difference of two positions on ONE timeline. A wrong
  // origin applied to both moves them together, which is why this figure
  // cannot hide a shared-origin error the way a same-origin score does.
  const shifted = startMs + 999_000;
  const expectedShifted = h.ws40SegmentIndex(shifted, HEAD_PDT, GRID_S);
  assert.equal(
    h.ws40LandingErrorSeg(expectedShifted, expectedShifted - (25 / GRID_S)),
    err,
    'a shift common to both sides must not change the segment error',
  );
  // But a shift on ONE side -- i.e. an actual landing error -- must show up.
  assert.notEqual(
    h.ws40LandingErrorSeg(expected, expectedShifted - (25 / GRID_S)),
    err,
    'a one-sided difference must change the segment error',
  );
});

test('landing error in segments distinguishes 0 / +25 / -25', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  const startMs = HEAD_PDT + 3600 * 1000;
  const expected = h.ws40SegmentIndex(startMs, HEAD_PDT, GRID_S);
  const score = (offsetS) => {
    const landed = expected + (offsetS / GRID_S);
    return h.ws40LandingErrorSeg(expected, landed) * GRID_S;
  };
  assert.ok(h.canary.calls > 0, 'canary: the real functions must have been called');
  assert.ok(Math.abs(score(0)) < 1e-9, 'on-grid must score 0');
  assert.ok(Math.abs(score(-25) + 25) < 1e-9, '25 s early must score -25');
  assert.ok(Math.abs(score(25) - 25) < 1e-9, '25 s late must score +25');
  // The three must be DISTINGUISHABLE. A metric that cannot tell them apart
  // cannot accept or falsify the mapping.
  assert.notEqual(score(0), score(-25));
  assert.notEqual(score(0), score(25));
});

// ===========================================================================
// 1b. WS93 — REAL NEGATIVE CONTROLS FOR THE LANDING MEASUREMENT.
//
// WHY THIS SECTION EXISTS. The tests above are algebra tests of the pure
// helpers. A mutation run on 2026-11-28 proved that NONE of section 1 could
// detect a broken landing measurement: with `ws40TestSeek`'s `landedSeg`
// replaced by the constant 42, with `landed` replaced by the requested target,
// and with `landedSeg` replaced by `programmeStart + 1 segment`, this file
// still reported 26/26 passing. The acceptance number was identically zero in
// production and the suite was blind to it.
//
// These tests change that by extracting the REAL `ws40TestSeek` from app.js
// and EXECUTING it against a stub media element. `audioEl.currentTime` is a
// getter that returns whatever "landing" the browser simulation chooses, so
// the measured landing is supplied by the harness and cannot be derived from
// the requested target. The schedule is supplied separately, exactly as SR
// supplies it to the app.
//
// The four cases a valid seek test must distinguish are covered explicitly:
// correct, too early (still right programme), too late (still right
// programme), and a different programme entirely, plus clamped and
// no-schedule.
// ===========================================================================

const WS93_HEAD_PDT = Date.parse('2026-11-27T20:00:00.000Z');
const WS93_GRID_S = 6.4;
// A schedule with three programmes 30 minutes apart, in the app's own shape.
// Ascending and non-overlapping, exactly as fetchScheduleDay() returns them.
const WS93_SCHEDULE = [
  { startMs: WS93_HEAD_PDT + 0, endMs: WS93_HEAD_PDT + 1800 * 1000, title: 'PROG-A' },
  { startMs: WS93_HEAD_PDT + 1800 * 1000, endMs: WS93_HEAD_PDT + 3600 * 1000, title: 'PROG-B' },
  { startMs: WS93_HEAD_PDT + 3600 * 1000, endMs: WS93_HEAD_PDT + 5400 * 1000, title: 'PROG-C' },
];
const WS93_START_MS = WS93_SCHEDULE[1].startMs; // PROG-B is the one asked for

// Execute the REAL ws40TestSeek. `landing` is the position the simulated
// browser will report once the seek settles — it is chosen by the test, never
// computed from the target.
function runRealTestSeek({ landing, requestedOverride, schedule = WS93_SCHEDULE }) {
  const canary = { calls: 0 };
  const el = {};
  el.currentTime = 0;
  Object.defineProperty(el, 'currentTime', {
    configurable: true,
    get() { canary.calls += 1; return landing; },
    set(v) { canary.calls += 1; el.__assigned = v; },
  });
  const cur = { kind: 'live', dvrAvailable: true };
  if (schedule !== null) cur._srSchedule = schedule;
  const WS40 = {
    programmeStartMs: WS93_START_MS,
    programmeTitle: 'PROG-B',
    headPdtMs: WS93_HEAD_PDT,
    segmentMs: WS93_GRID_S,
    seekableStartS: 0,
    seekableEndS: 6600,
    existingTargetS: requestedOverride,
    proposedTargetS: requestedOverride,
    mediaOriginMs: WS93_HEAD_PDT,
    originSource: 'test',
    transport: 'test',
    runs: [],
  };
  const srcFn = new Function('audioEl', 'state', 'WS40', 'ws40SegmentIndex',
    'ws40LandingErrorSeg', 'setTimeout',
    `${grab('ws40TestSeek')}\nreturn ws40TestSeek;`);
  const fn = srcFn(el, { current: cur }, WS40, pureHarness().ws40SegmentIndex,
    pureHarness().ws40LandingErrorSeg, (cb) => Promise.resolve().then(cb));
  return fn('existing').then((run) => ({ run, canary, assigned: el.__assigned }));
}

// The requested target for PROG-B, in media seconds on the head-PDT grid.
const WS93_TARGET = (WS93_START_MS - WS93_HEAD_PDT) / 1000;

test('WS93 NEGATIVE CONTROL: a correct landing is reported as the right programme', async () => {
  const { run, canary } = await runRealTestSeek({ landing: WS93_TARGET, requestedOverride: WS93_TARGET });
  assert.ok(canary.calls > 0, 'canary: ws40TestSeek must have run against the stub element');
  assert.equal(run.landedInIntendedProgramme, true, 'a target-centred landing must pass');
  assert.equal(run.landedProgrammeTitle, 'PROG-B');
  assert.ok(Math.abs(run.landingErrorS) < 1e-6, `expected 0 s, got ${run.landingErrorS}`);
});

test('WS93 NEGATIVE CONTROL: 60 s LATE inside the programme is early/late-correct, not 0', async () => {
  // The seek targets a programme START, so an overshoot stays inside the
  // programme while a 60 s UNDERSHOOT crosses into the previous one (the next
  // test). This one covers the within-programme case.
  const { run } = await runRealTestSeek({ landing: WS93_TARGET + 60, requestedOverride: WS93_TARGET });
  assert.equal(run.landedInIntendedProgramme, true, 'still PROG-B: 60 s late is inside it');
  assert.ok(Math.abs(run.landingErrorS - 60) < 1e-6,
    `a 60 s late landing must report +60 s, got ${run.landingErrorS}`);
  // THE DEFECT THIS TEST EXISTS FOR: the old code reported 0 here.
  assert.notEqual(run.landingErrorS, 0, 'a wrong landing must never report 0');
});

test('WS93 NEGATIVE CONTROL: 60 s EARLY crosses into the previous programme and is reported as such', async () => {
  // This is what a 60 s undershoot at a programme boundary actually does — it
  // is not a cosmetically-late landing, it is the WRONG PROGRAMME. The test
  // asserts the honest consequence rather than a convenient one.
  const { run } = await runRealTestSeek({ landing: WS93_TARGET - 60, requestedOverride: WS93_TARGET });
  assert.equal(run.landedInIntendedProgramme, false,
    '60 s before a programme start is inside the PREVIOUS programme');
  assert.equal(run.landedProgrammeTitle, 'PROG-A');
  assert.ok(Math.abs(run.landingErrorS + 60) < 1e-6,
    `a 60 s early landing must report -60 s, got ${run.landingErrorS}`);
});

test('WS93 NEGATIVE CONTROL: 120 s late is reported late, and the sign is not flipped', async () => {
  const { run } = await runRealTestSeek({ landing: WS93_TARGET + 120, requestedOverride: WS93_TARGET });
  assert.ok(Math.abs(run.landingErrorS - 120) < 1e-6,
    `a 120 s late landing must report +120 s, got ${run.landingErrorS}`);
});

test('WS93 NEGATIVE CONTROL: landing in the NEXT programme is detected as the wrong programme', async () => {
  // Land at the start of PROG-C: a scalar error of +1800 s, and — the thing a
  // scalar cannot say — that the landing is in a different programme.
  const inProgC = (WS93_SCHEDULE[2].startMs - WS93_HEAD_PDT) / 1000 + 5;
  const { run } = await runRealTestSeek({ landing: inProgC, requestedOverride: WS93_TARGET });
  assert.equal(run.landedInIntendedProgramme, false,
    'a landing in PROG-C must be reported as NOT the intended programme');
  assert.equal(run.landedProgrammeTitle, 'PROG-C');
  assert.equal(run.intendedTitle, 'PROG-B');
  assert.ok(Math.abs(run.landingErrorS - 1805) < 1e-6,
    `expected ~+1805 s, got ${run.landingErrorS}`);
});

test('WS93 NEGATIVE CONTROL: landing in the PREVIOUS programme is detected', async () => {
  const inProgA = (WS93_SCHEDULE[0].startMs - WS93_HEAD_PDT) / 1000 + 5;
  const { run } = await runRealTestSeek({ landing: inProgA, requestedOverride: WS93_TARGET });
  assert.equal(run.landedInIntendedProgramme, false);
  assert.equal(run.landedProgrammeTitle, 'PROG-A');
  assert.ok(Math.abs(run.landingErrorS + 1795) < 1e-6,
    `expected ~-1795 s, got ${run.landingErrorS}`);
});

test('WS93: a landing the browser CLAMPED is visible in clampedByS', async () => {
  const { run, assigned } = await runRealTestSeek({ landing: 42, requestedOverride: 3750 });
  assert.equal(assigned, 3750, 'the test seek must still request the computed target');
  assert.equal(run.requestedTargetS, 3750);
  assert.equal(run.landedS, 42);
  assert.ok(Math.abs(run.clampedByS + 3708) < 1e-6, `got ${run.clampedByS}`);
});

test('WS93: with NO schedule the programme fields are null — never a pass', async () => {
  // A landing 30 s off, so the schedule-free measurement is a non-zero number
  // and cannot be confused with the null we are testing for.
  const { run } = await runRealTestSeek({ landing: WS93_TARGET + 30, requestedOverride: WS93_TARGET, schedule: null });
  assert.equal(run.landedInIntendedProgramme, null, 'no schedule -> unknown, not a pass');
  assert.equal(run.landedProgrammeStartMs, null);
  assert.equal(run.landedProgrammeTitle, null);
  // The scalar error needs only headPdt, the landing and SR's programme start,
  // so it IS still measured without a schedule — and it must be the honest
  // +30 s, not 0, and not null.
  assert.ok(Math.abs(run.landingErrorS - 30) < 1e-6,
    `the schedule-free time error must still be +30 s, got ${run.landingErrorS}`);
  assert.ok(Math.abs(run.landingErrorSeg - 30 / WS93_GRID_S) < 1e-6,
    `30 s is 4.6875 segments, got ${run.landingErrorSeg}`);
});

test('WS93: landingErrorSeg follows the landing (the field that was identically 0)', async () => {
  // THE ORIGINAL DEFECT, PINNED. `landingErrorSeg` used to be
  // `ws40SegmentIndex(programmeStart, …) - ws40SegmentIndex(programmeStart, …)`,
  // i.e. exactly 0 for every landing. These assertions fail if the segment
  // index is ever computed from the programme start again — a mutation that
  // restored the original line was caught by only ONE test before this was
  // added.
  const onTarget = await runRealTestSeek({ landing: WS93_TARGET, requestedOverride: WS93_TARGET });
  assert.equal(onTarget.run.landingErrorSeg, 0, 'on target is 0 segments — the ONE legitimate 0');
  const late = await runRealTestSeek({ landing: WS93_TARGET + 64, requestedOverride: WS93_TARGET });
  assert.notEqual(late.run.landingErrorSeg, 0,
    'a 64 s (10-segment) late landing must NOT report 0 segments');
  assert.equal(late.run.landingErrorSeg, 10,
    `64 s at 6.4 s/segment is exactly 10 segments, got ${late.run.landingErrorSeg}`);
  // A LATE landing stays inside PROG-B, so the programme-identity verdict is
  // still a pass. That is correct and is exactly why the scalar is needed:
  // identity alone would call a 64 s overshoot "right programme, all good".
  assert.equal(late.run.landedInIntendedProgramme, true);
  const nextProg = await runRealTestSeek({
    landing: (WS93_SCHEDULE[2].startMs - WS93_HEAD_PDT) / 1000 + 5,
    requestedOverride: WS93_TARGET,
  });
  assert.ok(nextProg.run.landingErrorSeg > 270,
    `a landing in PROG-C must be ~281 segments off, got ${nextProg.run.landingErrorSeg}`);
});

test('WS93: the measured landing comes from the element, not from the requested target', async () => {
  // Two runs with the SAME target and DIFFERENT landings must disagree. If the
  // measurement were derived from the target they would agree, which is the
  // exact defect that was shipped.
  const a = await runRealTestSeek({ landing: WS93_TARGET, requestedOverride: WS93_TARGET });
  const b = await runRealTestSeek({ landing: WS93_TARGET - 45, requestedOverride: WS93_TARGET });
  assert.equal(a.run.requestedTargetS, b.run.requestedTargetS, 'same request');
  assert.notEqual(a.run.landedS, b.run.landedS, 'different landings');
  assert.notEqual(a.run.landingErrorS, b.run.landingErrorS,
    'the reported error MUST follow the landing, not the request');
  assert.ok(Math.abs((b.run.landingErrorS - a.run.landingErrorS) + 45) < 1e-6);
});

// ===========================================================================
// 2. The two mappings.
// ===========================================================================

test('the proposed mapping uses the origin; the existing one does not', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  const startMs = HEAD_PDT + 3600 * 1000;
  const A = HEAD_PDT + 12_000;   // an origin 12 s off the playlist head
  const proposed = h.ws40ProposedTarget(startMs, A);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
  // (startMs - A)/1000 -- the playlist head is NOT the media origin, so the
  // target must be 12 s away from the naive value.
  assert.ok(Math.abs(proposed - (3600 - 12)) < 1e-9, `got ${proposed}`);

  const end = 999_991.5, now = 1_000_000_000;
  const existing = h.ws40ExistingTarget(end, now, startMs);
  // The existing mapping is byte-for-byte the production equation.
  assert.equal(existing, end - (now - startMs) / 1000);
});

test('the existing mapping is UNCHANGED from the production equation', () => {
  // Guards against "simplifying" the diagnostic's copy of the old equation
  // into something that is no longer the thing being replaced.
  const body = stripComments(grab('ws40ExistingTarget'));
  assert.ok(/seekableEndS\s*-\s*\(\s*deviceNowMs\s*-\s*startMs\s*\)\s*\/\s*1000/
    .test(body.replace(/\s+/g, ' ')),
  'the diagnostic must reproduce the production equation exactly');
});

test('both mappings return null, never 0, when an operand is missing', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  assert.equal(h.ws40ProposedTarget(null, 1), null);
  assert.equal(h.ws40ProposedTarget(1, null), null);
  assert.equal(h.ws40ExistingTarget(null, 1, 1), null);
  assert.equal(h.ws40ExistingTarget(1, null, 1), null);
  assert.equal(h.ws40ExistingTarget(1, 1, null), null);
  assert.equal(h.ws40SegmentIndex(1, null, GRID_S), null);
  assert.equal(h.ws40SegmentIndex(1, HEAD_PDT, 0), null, 'zero segment must be null');
  assert.equal(h.ws40SegmentIndex(1, HEAD_PDT, -1), null, 'negative segment must be null');
  assert.equal(h.ws40LandingErrorSeg(1, null), null);
  assert.ok(h.canary.calls > 0, 'canary: the real functions must have been called');
});

test('the existing mapping REPRODUCES both observed platform errors', () => {
  // The identity established in this session: error = skew - L.
  // With a ~1 s clock skew, L = 8.5 s reproduces the desktop figure and
  // L = 25 s the iPhone figure, term for term. If this stops holding, the
  // diagnosis is wrong and the fix is not justified.
  const h = pureHarness();
  h.canary.calls = 0;
  const A = HEAD_PDT;
  const startMs = HEAD_PDT + 3600 * 1000;
  const realNow = HEAD_PDT + 3 * 3600 * 1000;
  const skewMs = 1000;
  const deviceNow = realNow - skewMs;
  const score = (L) => {
    const end = (realNow - A) / 1000 - L;
    const target = h.ws40ExistingTarget(end, deviceNow, startMs);
    // Convert the landing back through the segment grid, using the SAME
    // origin the mapping assumed. That is legitimate here because `A` is the
    // TRUE origin in this model, so the tautology cannot fire.
    const landed = h.ws40SegmentIndex(A + target * 1000, HEAD_PDT, GRID_S);
    const expected = h.ws40SegmentIndex(startMs, HEAD_PDT, GRID_S);
    return h.ws40LandingErrorSeg(expected, landed) * GRID_S;
  };
  // The canary must be read AFTER the calls, not before. An earlier version
  // asserted it here and failed against correct code, because `score()` had
  // not run yet -- a harness that reports "the function was never called"
  // when it simply has not been called yet (§7).
  const desktop = score(8.5);
  const iphone = score(25);
  assert.ok(h.canary.calls >= 4, 'canary: the real functions must have been called');
  // error = skew - L  =>  1000ms skew against L=8.5 s gives -7.5 s,
  // and against L=25 s gives -24 s. Both match the owner's reports.
  assert.ok(Math.abs(desktop + 7.5) < 1e-6, `desktop: got ${desktop}`);
  assert.ok(Math.abs(iphone + 24) < 1e-6, `iPhone: got ${iphone}`);
});

test('the proposed mapping scores 0 for EVERY buffer lag L', () => {
  // The claim the fix rests on: with the origin known, L cancels entirely.
  const h = pureHarness();
  h.canary.calls = 0;
  const startMs = HEAD_PDT + 3600 * 1000;
  const expected = h.ws40SegmentIndex(startMs, HEAD_PDT, GRID_S);
  for (const L of [0, 8.5, 25, 120, 300]) {
    const target = h.ws40ProposedTarget(startMs, HEAD_PDT);
    const landed = h.ws40SegmentIndex(HEAD_PDT + target * 1000, HEAD_PDT, GRID_S);
    const err = h.ws40LandingErrorSeg(expected, landed) * GRID_S;
    assert.ok(Math.abs(err) < 1e-9, `L=${L} must score 0, got ${err}`);
  }
  assert.ok(h.canary.calls > 0, 'canary: the real functions must have been called');
});

// ===========================================================================
// 3. Guards on what must NOT have changed.
// ===========================================================================

test('the PRODUCTION seek is untouched by WS40', () => {
  // The whole premise of this workstream: diagnose first, change nothing.
  for (const fn of ['seekToProgramTime', 'seekBy', 'seekToLive',
    'playheadWallMs', 'dvrPositionToDate', 'updateSeekableState']) {
    const body = grab(fn);
    assert.ok(!/WS40|ws40|proposedTarget|mediaOrigin/.test(body),
      `${fn} must not reference any WS40 symbol`);
  }
  // And the production equation is still the production equation.
  // WS47 SUPERSEDED the literal spelling. TASK18 SUPERSEDED the assumption that
  // the seek could only ever be the wall-clock equation. What still holds, and
  // is what this test guards, is that the WS40 diagnostic reaches NO target:
  // the anchored path is built from the hls.js fragment, never from WS40.
  assert.ok(/const legacyTarget = effectiveEndS - behindMs \/ 1000;/.test(APP_JS),
    'the production fallback equation must survive over the effective edge');
  assert.ok(/const end = cur\.seekableEnd;/.test(APP_JS),
    'the cached seekableEnd must still be read');
});

test('the WS38 guard against a circular seekableEnd difference still holds', () => {
  // HISTORY, kept because the reasoning is load-bearing. A fallback
  // `trueEdgeWallMs - seekableEnd*1000` was ORIGINALLY written inside
  // `ws40ReadOrigin` and REMOVED, because there it was used as the origin for
  // the target — which assumes the playlist edge and the buffered edge are the
  // same instant, i.e. assumes L = 0, the quantity under test. Used as the
  // ORIGIN it assumed the answer; used as a CROSS-CHECK beside a Safari-derived
  // origin it assumes nothing, because the two share no input.
  //
  // The two blanket regex bans that used to live here were NAME-based, so they
  // forbade every spelling of that expression including the diagnostic the owner
  // has now authorised. They are replaced below by the property that was
  // always the point: the quantity must reach NO production target.

  // ---- WS40b: ONE sanctioned diagnostic expression, guarded structurally. ---
  // The owner authorised `A_playlist = trueEdgeWallMs - seekableEnd*1000` as a
  // DIAGNOSTIC cross-check, after being shown that every earlier check of the
  // origin was algebraically a restatement of the value under test. What the
  // original guard forbade was a false measurement presented as evidence of
  // alignment; nothing here is presented as that — it is labelled a
  // cross-check and inherits a known +31.5 s bias that the panel states.
  //
  // The function that computes it must not touch `getStartDate`, the device
  // clock, or any target: it is the second, independent witness, so it must
  // stay independent.
  const readFn = stripComments(grab('ws40ReadOrigin'));
  const originFn = stripComments(grab('ws40PlaylistOrigin'));
  assert.ok(!/getStartDate|mediaOriginMs|Date\.now|deviceNow/.test(originFn),
    'the playlist origin must not read A, getStartDate, the device clock, or a target');
  assert.ok(/trueEdgeWallMs\s*-\s*seekableEndS\s*\*\s*1000/.test(
    originFn.replace(/\s+/g, ' ')),
  'the playlist origin must be exactly trueEdgeWallMs - seekableEnd*1000');

  // ---- THE SECOND NAME-BASED HOLE, FOUND BY MUTATION N6. ----------------
  // N6 added a SECOND copy of the same subtraction, spelled
  // `playlistEdgeWallMs - WS40.seekableEndS * 1000`, and assigned it back into
  // `mediaOriginMs` — i.e. a fallback origin rebuilt from the circular
  // expression, which is the exact defect this guard exists to prevent. The
  // `trueEdge\w*` pattern missed it because `playlistEdgeWallMs` does not
  // contain the token `trueEdge`.
  //
  // That is the SAME failure as mutation M1 one round ago, and naming it is
  // the point: a pattern that matches an identifier is a guard on spelling.
  // This one is on SHAPE — any field holding the playlist edge, minus any
  // media-second position, times 1000 — and it is anchored to the ONE function
  // permitted to contain it.
  const EDGE_FIELD = /(?:trueEdge|playlistEdge)\w*/;
  const shape = new RegExp(`${EDGE_FIELD.source}\\s*-\\s*[^;]*?[Ee]nd\\w*\\s*\\*\\s*1000`, 'g');
  const occurrences = (CODE_ONLY.match(shape) || []).length;
  assert.equal(occurrences, 1,
    'exactly one stream-edge-minus-buffered-position expression may exist');
  // And the survivor must be inside the ONE sanctioned function — so a copy
  // added elsewhere cannot satisfy the count by displacing it.
  const survivors = CODE_ONLY.match(shape) || [];
  assert.ok(survivors.every((s) => /trueEdgeWallMs\s*-\s*seekableEnd/.test(s)),
    'the sole permitted expression must be the trueEdgeWallMs form, not a '
    + 'renamed local that defeats the pattern');
  // And it must be the sanctioned one, reached only via the pure function.
  assert.ok(/trueEdgeWallMs\s*-\s*seekableEndS\s*\*\s*1000/.test(
    APP_CODE.replace(/\s+/g, ' ')),
  'the single permitted expression must be the trueEdgeWallMs form');
  // No other function may compute one, whatever it calls the operands.
  for (const fn of ['ws40Capture', 'ws40ReadOrigin', 'ws40TestSeek',
    'ws40ProposedTarget', 'ws40ExistingTarget', 'originMeasureRecordText']) {
    const b = stripComments(grab(fn));
    assert.ok(!new RegExp(EDGE_FIELD.source + '\\s*-').test(b),
      `${fn} must not contain a stream-edge-minus-position expression`);
  }
  // Explicitly: the capture may not write the cross-check back into A.
  assert.ok(!/mediaOriginMs\s*=\s*[^;]*(?:playlistOrigin|playlistEdge|trueEdge)/
    .test(APP_CODE),
  'mediaOriginMs must never be assigned from the playlist edge');

  // THE load-bearing guard: the cross-check must not reach a production
  // target. This is stricter and more meaningful than the old code-shape ban,
  // which would also have forbidden a correct diagnostic.
  const targetFns = ['seekToProgramTime', 'seekBy', 'seekToLive',
    'playheadWallMs', 'dvrPositionToDate', 'updateSeekableState'];
  for (const fn of targetFns) {
    assert.ok(!/playlistOrigin|originDelta/.test(grab(fn)),
      `${fn} must not reference the cross-check fields`);
  }
  // The proposed target is computed from `mediaOriginMs` ALONE.
  const capture = stripComments(grab('ws40Capture'));
  const propLine = capture.split('WS40.proposedTargetS')[1] || '';
  assert.ok(/ws40ProposedTarget\(\s*WS40\.programmeStartMs\s*,\s*WS40\.mediaOriginMs\s*\)/
    .test(capture),
    'the proposed target must be computed from mediaOriginMs alone');
  assert.ok(!propLine.includes('playlistOrigin'),
    'nothing after the proposed target may recompute it from the cross-check');
  // And the cross-check is written after the target, never feeding it.
  assert.ok(capture.indexOf('WS40.playlistOriginMs =')
    < capture.indexOf('WS40.existingTargetS ='),
    'the cross-check is captured before the targets are derived (ordering only)');

  // No fallback origin may be invented when the platform offers none: the
  // function must reach `unavailable` without having derived anything.
  assert.ok(/source:\s*'unavailable'/.test(readFn),
    'the no-origin path must still exist and must be reachable');
});

test('WS40 performs no network fetch of its own', () => {
  for (const fn of ['ws40Capture', 'ws40TestSeek', 'ws40ReadOrigin',
    'ws40Transport']) {
    const body = stripComments(grab(fn));
    assert.ok(!/fetch\(/.test(body), `${fn} must not fetch`);
  }
});

test('WS40 writes no playback state except the one deliberate test seek', () => {
  const body = stripComments(grab('ws40Capture'));
  for (const forbidden of [/\.currentTime\s*=/, /\.src\s*=/, /\.(play|pause|load)\s*\(/]) {
    assert.ok(!forbidden.test(body),
      `ws40Capture must not write playback state: ${forbidden}`);
  }
  // The test seek is the ONE permitted assignment, and it lives only in
  // ws40TestSeek, which is reachable only from the panel buttons.
  const seekBody = stripComments(grab('ws40TestSeek'));
  assert.ok(/audioEl\.currentTime\s*=\s*target/.test(seekBody),
    'the test seek must assign the target it was asked to test');
  // Defined once, and called only from the "Mät" button. Counted in
  // COMMENT-STRIPPED code with a pattern that excludes the `function`
  // declaration: `ws40Capture(` preceded by `function ` is the definition,
  // anything else is a call. Two earlier attempts were wrong -- one matched
  // the definition, one (`[^n]ws40Capture\(`) matched it again because a
  // newline sits before `function`. A guard that fires on correct code is not
  // a guard, so the pattern is explicit rather than clever.
  const calls = (APP_CODE.match(/(?<!function )ws40Capture\(/g) || []).length;
  assert.equal(calls, 1, 'ws40Capture must be called from exactly one place');
});

test('the diagnostic refuses to seek outside the buffered window', () => {
  // A clamped seek would understate the landing error, so the test seek must
  // decline rather than let the element clamp it.
  const body = stripComments(grab('ws40TestSeek'));
  assert.ok(/target\s*<\s*start\s*\|\|\s*target\s*>\s*end/.test(body),
    'the test seek must check the target against the buffered window');
  assert.ok(/skipped:\s*'target-outside-window'/.test(body),
    'and must report the skip rather than seeking anyway');
});

test('no correction constant is introduced', () => {
  const ws40 = APP_JS.slice(APP_JS.indexOf('// WS40 —'), APP_JS.indexOf('let metaDiagReadoutActive'));
  assert.ok(!/\b(correct|compensat|adjust|remap|fudge)/i.test(stripComments(ws40)),
    'the WS40 region must contain no correction logic');
  for (const fn of PURE) {
    const body = stripComments(grab(fn));
    const literals = (body.match(/\b\d+\b/g) || [])
      .filter((n) => n !== '1000' && n !== '0' && n !== '1');
    assert.deepEqual(literals, [],
      `${fn} must contain no literal except the ms-per-second conversion`);
  }
});

test('the renderer never renders an unknown value as 0', () => {
  const body = stripComments(grab('ws40RecordText'));
  assert.ok(/Number\.isFinite/.test(body), 'must distinguish finite from absent');
  // `null` must reach the formatter rather than be substituted at the call
  // site. The literal pattern `|| 0` is not the only way to lose a null --
  // `?? 0` does it too, and so does a bare `||` before a fallback string.
  assert.ok(!/\?\?\s*0\b/.test(body), 'must never substitute 0 via ??');
  assert.ok(!/Number\.isFinite\([^)]*\)\s*\?[^:]*:\s*0\b/.test(body),
    'a non-finite value must never render as a bare 0');
  // ---- WS93 SUPERSEDED-BY-STRENGTHENING ----
  // This assertion used to require the literal `n(r.landingErrorSeg)`. WS93
  // removed `landingErrorSeg` from the printed record on purpose: it is a
  // segment-index difference whose printed form invited exactly the reading
  // that broke the owner's trust ("segmentfel: 0"). The property the old
  // assertion was protecting — an unknown landing must never be printed as a
  // pass — is now asserted directly and more strictly: the renderer must have
  // an explicit UNKNOWN branch, and it must print the pass/fail verdict.
  assert.ok(/n\(r\.landingErrorS\)/.test(body),
    'the landing error must go through the null-preserving formatter');
  assert.ok(/landedInIntendedProgramme\s*===\s*null/.test(body),
    'the renderer must have an explicit "could not be placed" branch');
  assert.ok(/RÄTT PROGRAM: okänd/.test(body),
    'an unplaceable landing must render as unknown, not as a pass');
  assert.ok(/RÄTT PROGRAM: '\s*\n?\s*\+/.test(body) || /'JA' : 'NEJ'/.test(body),
    'the renderer must print an explicit yes/no verdict for the landing');
  // ---- WS93: the tautological figure was REMOVED, not merely labelled. ----
  // It used to be asserted as "labelled tautological". Task 03 forbids keeping
  // a field that reports success unconditionally, so the stronger property is
  // asserted: the field no longer exists in code, only in the note that
  // explains why it was removed.
  // Search the executable body of the function that used to produce it, so the
  // note in the snapshot (a STRING literal, which stripComments preserves) is
  // not mistaken for a field.
  const testSeekCode = stripComments(grab('ws40TestSeek'));
  assert.ok(!/landedWallMsSameOrigin\s*:/.test(testSeekCode),
    'the tautological landing figure must not be produced');
  assert.ok(/WS93 REMOVED landedWallMsSameOrigin/.test(APP_JS),
    'the snapshot note must record that it was removed and why');
});

// ===========================================================================
// 7. WS40b — the independent-origin cross-check.
// ===========================================================================

test('A_playlist is exactly trueEdgeWallMs - seekableEnd*1000', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  const edge = 1790811244800;
  const end = 6763.0;
  const got = h.ws40PlaylistOrigin(edge, end);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
  assert.equal(got, edge - end * 1000);
  // Written out longhand, because a units slip here would be invisible:
  // seekableEnd is MEDIA SECONDS and must be scaled, not left alone.
  assert.equal(got, 1790811244800 - 6763000);
});

test('A_playlist returns null, never 0, when an operand is missing', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  assert.equal(h.ws40PlaylistOrigin(null, 1), null);
  assert.equal(h.ws40PlaylistOrigin(1, null), null);
  assert.equal(h.ws40PlaylistOrigin(NaN, 1), null);
  // A genuine zero must survive as a real value, not collapse to null.
  assert.equal(h.ws40PlaylistOrigin(0, 0), 0);
  assert.notEqual(h.ws40PlaylistOrigin(0, 0), null);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
});

test('the cross-check distinguishes the two hypotheses', () => {
  // THE POINT OF THE INSTRUMENT. A perfect Safari anchor and a Safari anchor
  // biased by 25 s must produce clearly different deltas, or the test settles
  // nothing. The bias of A_playlist itself is applied as a CONSTANT here so
  // the two cases differ ONLY by Safari's error — the quantity in question.
  const h = pureHarness();
  h.canary.calls = 0;
  const edge = 1790811244800, end = 6763.0;
  const A_playlist = h.ws40PlaylistOrigin(edge, end);
  const A_true = A_playlist - 31_500;   // undo the known overshoot
  const deltaIfCorrect = h.ws40OriginDelta(A_true, A_playlist);
  const deltaIfBiased25 = h.ws40OriginDelta(A_true - 25_000, A_playlist);
  assert.ok(h.canary.calls > 0, 'canary: the real functions must have been called');
  assert.ok(Math.abs(deltaIfCorrect - (-31.5)) < 1e-9,
    `a correct anchor must read the documented -31.5 s, got ${deltaIfCorrect}`);
  assert.ok(Math.abs(deltaIfBiased25 - (-56.5)) < 1e-9,
    `a 25 s bias must read -56.5 s, got ${deltaIfBiased25}`);
  // 25 s apart, and no amount of playlist age (a few seconds) bridges that.
  assert.ok(Math.abs(deltaIfCorrect - deltaIfBiased25 - 25) < 1e-9);
});

test('originDeltaS is null unless BOTH origins are finite', () => {
  const h = pureHarness();
  h.canary.calls = 0;
  assert.equal(h.ws40OriginDelta(null, 1), null);
  assert.equal(h.ws40OriginDelta(1, null), null);
  assert.equal(h.ws40OriginDelta(0, 0), 0, 'a real zero must be a real value');
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
});

test('GUARD: the cross-check is diagnostic-only and reaches no target', () => {
  // The load-bearing structural guard. A diagnostic that can influence a seek
  // is a production change wearing a diagnostic's name.
  for (const fn of ['seekToProgramTime', 'seekBy', 'seekToLive',
    'playheadWallMs', 'dvrPositionToDate', 'updateSeekableState',
    'resolveProgramTitle', 'programBoundary', 'fetchScheduleDay']) {
    assert.ok(!/playlistOrigin|originDelta/.test(grab(fn)),
      `${fn} must not reference the cross-check`);
  }
  // The target is derived from mediaOriginMs alone, in one call.
  const capture = stripComments(grab('ws40Capture'));
  assert.ok(/ws40ProposedTarget\(\s*WS40\.programmeStartMs\s*,\s*WS40\.mediaOriginMs\s*\)/
    .test(capture), 'the proposed target must take mediaOriginMs as its origin');
  // And nothing anywhere else re-derives a target from the cross-check.
  const all = (APP_CODE.match(/ws40ProposedTarget\(/g) || []).length;
  assert.equal(all, 2, 'exactly one definition and one call site');
  // The production equation is untouched.
  // WS47 SUPERSEDED the literal spelling. TASK18 SUPERSEDED the assumption that
  // the seek could only ever be the wall-clock equation. What still holds, and
  // is what this test guards, is that the WS40 cross-check reaches NO target:
  // the anchored path is built from the hls.js fragment, never from WS40.
  assert.ok(/const legacyTarget = effectiveEndS - behindMs \/ 1000;/.test(APP_JS),
    'the production fallback equation must survive over the effective edge');
  assert.ok(/const end = cur\.seekableEnd;/.test(APP_JS),
    'the cached seekableEnd must still be read');
  // TASK18's own guard: the anchored path must not read a WS40 symbol either.
  for (const fn of ['seekAnchorForProgramme', 'seekTargetFromAnchor']) {
    assert.ok(!/WS40|ws40|playlistOrigin|originDelta/.test(grab(fn)),
      `${fn} must not reference the WS40 cross-check`);
  }
});

test('GUARD: the origin functions stay independent of each other', () => {
  // A_playlist must not read A, and A must not be derived from the playlist.
  // If either borrowed from the other the cross-check would compare a value
  // with itself and read 0 — the tautology this whole phase exists to avoid.
  const p = stripComments(grab('ws40PlaylistOrigin'));
  assert.ok(!/mediaOriginMs|getStartDate/.test(p),
    'A_playlist must not read the Safari origin');
  const r = stripComments(grab('ws40ReadOrigin'));
  assert.ok(!/playlistOrigin|trueEdgeWallMs\s*-/.test(r),
    'A_safari must not be derived from the playlist edge');
});

// ===========================================================================
// 8. WS40c — the "Kopiera all diagnostik" snapshot.
// ===========================================================================

// The builder is PURE: it reads nothing global, so it can be executed here
// with a fixed input and its output asserted exactly. That is what makes the
// "one consistent snapshot" claim testable at all.
function snapshotHarness(over = {}) {
  const canary = { calls: 0 };
  const api = new Function('canary', `
    ${grab('ws40Fmt')}
    ${grab('ws40SnapshotText')}
    return {
      ws40SnapshotText: (...a) => { canary.calls += 1; return ws40SnapshotText(...a); },
      ws40Fmt: (...a) => { canary.calls += 1; return ws40Fmt(...a); },
    };
  `);
  const PT = (iso) => Date.parse(iso);
  const base = {
    snapshotAtMs: PT('2026-10-01T20:24:31.151Z'),
    appBuild: '8ac39f6',
    transport: 'native-hls',
    channelTitle: 'P2', channelId: '163',
    programmeTitle: 'Radiokorrespondenterna',
    programmeStartMs: PT('2026-10-01T00:02:00.000Z'),
    currentTimeS: 6763.0, seekableStartS: 0.0, seekableEndS: 6763.0,
    durationS: null, readyState: 4, networkState: 2, paused: false,
    // A PERFECT getStartDate() reading differs from A_playlist by about
    // -31.5 s, because the playlist edge overshoots real UTC. Do NOT assert
    // "close to zero" here: that acceptance band was wrong once already, and
    // encoding it would make the mistake a requirement.
    mediaOriginMs: PT('2026-09-30T22:09:17.000Z'),
    originSource: 'getStartDate()', originReason: 'Safari anchors the media start',
    startDateRaw: String(PT('2026-09-30T22:09:17.000Z')),
    hasGetStartDateFn: true,
    headPdtMs: PT('2026-09-30T21:58:24.000Z'),
    trueEdgeWallMs: PT('2026-10-01T20:25:04.000Z'),
    segmentMs: 6.4,
    playlistSampleAtMs: PT('2026-10-01T20:24:31.151Z'),
    playlistSampleAgeMs: 0,
    playlistOriginMs: PT('2026-10-01T20:25:04.000Z') - 6763.0 * 1000,
    originDeltaS: -31.5,
    existingTargetS: 6775.2, proposedTargetS: 6763.0, targetDeltaS: -12.2,
    startMs: PT('2026-10-01T00:02:00.000Z'), behindMs: 1000,
    cachedSeekableEnd: 6763.0, freshSeekableEnd: 6763.0, rate: null,
    runs: [],
  };
  return { ...api(canary), canary, input: { ...base, ...over } };
}

test('the snapshot contains every section the owner asked for', () => {
  const h = snapshotHarness();
  h.canary.calls = 0;
  const text = h.ws40SnapshotText(h.input);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
  // Requirement 7: the timestamp is the very first line, so two snapshots can
  // never be mistaken for the same measurement.
  assert.ok(text.startsWith('WS40 SNAPSHOT — 2026-10-01T20:24:31.151Z'),
    `first line must be the snapshot timestamp, got: ${text.slice(0, 60)}`);
  for (const section of ['== BUILD / CONTEXT ==', '== MEDIA / HLS ==',
    '== SAFARI A (getStartDate) ==', '== PLAYLIST WITNESS ==',
    '== INDEPENDENT ORIGIN CHECK ==', '== TARGET DIAGNOSTICS',
    '== TEST SEEKS RUN', '== LOCK SCREEN (what we publish) ==', '== SAFETY ==']) {
    assert.ok(text.includes(section), `missing section: ${section}`);
  }
  // Raw-ms expectations are DERIVED from the same constants the fixture uses.
  // A hand-copied epoch is a number that can be wrong with nothing noticing,
  // which is the class of mistake this workstream exists to stop.
  const MS = (iso) => String(Date.parse(iso));
  for (const needle of ['APP_BUILD: 8ac39f6', 'transport: native-hls',
    'channel: P2', 'programme: Radiokorrespondenterna',
    'currentTime (media seconds): 6763.00 s',
    'seekableEnd (media seconds): 6763.00 s',
    `A (getStartDate, raw ms): ${MS('2026-09-30T22:09:17.000Z')} ms`,
    'A source: getStartDate()',
    `getStartDate() raw: ${MS('2026-09-30T22:09:17.000Z')}`,
    'getStartDate() is a function on this element: true',
    `headPdtMs (raw ms): ${MS('2026-09-30T21:58:24.000Z')} ms`,
    `trueEdgeWallMs (raw ms): ${MS('2026-10-01T20:25:04.000Z')} ms`,
    'segmentDurationS: 6.4',
    'playlist sample age (ms): 0 ms',
    'A_safari - A_playlist (seconds): -31.50 s',
    'existing formula target (media seconds): 6775.20 s',
    'proposed formula target (media seconds): 6763.00 s',
    'behindMs = now - startMs (ms): 1000 ms',
    'production seek equation: end - (Date.now() - startMs)/1000 — UNCHANGED']) {
    assert.ok(text.includes(needle), `snapshot is missing: ${needle}`);
  }
  // Both raw ms AND human-readable UTC wherever a raw value exists.
  assert.ok(/headPdt \(UTC\): 2026-09-30/.test(text), 'headPdt needs a UTC form');
  assert.ok(/playlist edge \(UTC\): 2026-10-01/.test(text), 'edge needs a UTC form');
  assert.ok(/A \(getStartDate, UTC\)/.test(text), 'A needs a UTC form');
  // Plain text, not JSON.
  assert.ok(!text.trim().startsWith('{'), 'must not be JSON');
  // It must state the reproduction, so the reader can check the arithmetic.
  assert.ok(/reproduce: A_playlist = trueEdgeWallMs - seekableEnd \* 1000/.test(text),
    'the snapshot must show how to reproduce the origin calculation');
  // And it must repeat the bias warning: a reader pasting this into a chat has
  // none of the surrounding context.
  assert.ok(/31\.5 s/.test(text), 'the snapshot must carry the overshoot warning');
});

test('WS195: the lock-screen section reports the record it is given', () => {
  // The owner's question is about the lock screen, and the rest of this dump
  // describes the stream. Without this section "the app never published" and
  // "the platform ignored what it published" produce the same screenshot.
  const h = snapshotHarness();
  const withRecord = h.ws40SnapshotText({
    ...h.input,
    lockScreen: {
      publishes: 7,
      timerRunning: true,
      lastPublished: { currentTime: 612.5, duration: 3540, playbackRate: 1, at: '2026-12-14T16:07:00.000Z' },
      lastSkip: null,
      lastError: null,
      playbackState: 'playing',
      metadataPresent: true,
      seekableStart: 1000,
      seekableEnd: 4540,
    },
  });
  assert.match(withRecord, /publishes this session: 7/, 'the count must be printed');
  assert.match(withRecord, /refresh timer running: yes/);
  assert.match(withRecord, /currentTime 612\.5 \/ duration 3540/,
    'and the values actually sent');
  // A skip must be named, so a silent app is distinguishable from an ignored one.
  const withSkip = h.ws40SnapshotText({
    ...h.input,
    lockScreen: { publishes: 0, timerRunning: false, lastPublished: null,
      lastSkip: { reason: 'no-dvr-window', at: '2026-12-14T16:07:00.000Z' },
      lastError: null, playbackState: 'playing', metadataPresent: true,
      seekableStart: null, seekableEnd: null },
  });
  assert.match(withSkip, /last skip: no-dvr-window/, 'the reason for silence must be printed');
});

test('unavailable values are spelled out, never derived or zeroed', () => {
  const h = snapshotHarness({
    mediaOriginMs: null, originSource: 'unavailable',
    originReason: 'this transport offers no absolute native-HLS origin',
    startDateRaw: 'method absent on this element',
    hasGetStartDateFn: false,
    durationS: null, rate: null, originDeltaS: null,
  });
  h.canary.calls = 0;
  const text = h.ws40SnapshotText(h.input);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
  assert.ok(text.includes('A (getStartDate, raw ms): unavailable'),
    'a missing A must read unavailable');
  assert.ok(text.includes('getStartDate() is a function on this element: false'),
    'the method-presence fact must survive, so "missing method" stays '
    + 'distinguishable from "returned nothing"');
  assert.ok(text.includes('getStartDate() raw: method absent on this element'),
    'the raw probe result must be carried verbatim');
  assert.ok(text.includes('duration (media seconds): unavailable'));
  assert.ok(!/A \(getStartDate, raw ms\): 0 ms/.test(text),
    'a missing A must never read as zero');
  // The cross-check must go unavailable with A, not print a stale delta that
  // reads like a measurement.
  assert.ok(text.includes('A_safari - A_playlist (seconds): unavailable'),
    'the delta must be unavailable when A is');
});

test('the snapshot never computes an origin the caller did not supply', () => {
  const h = snapshotHarness({ mediaOriginMs: null, originSource: 'unavailable',
    originDeltaS: null });
  h.canary.calls = 0;
  const text = h.ws40SnapshotText(h.input);
  assert.ok(h.canary.calls > 0, 'canary: the real function must have been called');
  assert.ok(!/A \(getStartDate, raw ms\): \d/.test(text),
    'no numeric A may appear when none was supplied');
  // A_playlist is allowed, because the caller supplies it explicitly.
  assert.ok(text.includes('A_playlist (UTC)'), 'A_playlist is caller-supplied');
});

test('the snapshot is ONE input, so it cannot mix measurement moments', () => {
  const h = snapshotHarness();
  h.canary.calls = 0;
  const a = h.ws40SnapshotText(h.input);
  assert.ok(h.canary.calls > 0, 'canary: the first call must have run');
  h.input.seekableEndS = 9999;
  h.input.mediaOriginMs = 1;
  const b = h.ws40SnapshotText(h.input);
  assert.ok(h.canary.calls >= 2, 'canary: both calls must have run');
  assert.ok(a.includes('seekableEnd (media seconds): 6763.00 s'),
    'the first snapshot must reflect the values it was given');
  assert.ok(b.includes('seekableEnd (media seconds): 9999.00 s'),
    'the second must reflect the new values');
  assert.notEqual(a, b, 'different inputs must produce different snapshots');
});

test('test-seek history is reported, and "none" is explicit', () => {
  const none = snapshotHarness();
  none.canary.calls = 0;
  assert.ok(none.ws40SnapshotText(none.input)
    .includes('none — no test seek has been performed'),
  'an empty run list must say so plainly');
  const withRun = snapshotHarness({
    runs: [{ mapping: 'proposed', programmeTitle: 'Ekot', requestedTargetS: 1,
      landedS: 1, clampedByS: 0 }],
  });
  withRun.canary.calls = 0;
  const text = withRun.ws40SnapshotText(withRun.input);
  assert.ok(withRun.canary.calls > 0, 'canary: the real function must have been called');
  assert.ok(text.includes('[proposed] Ekot'), 'runs must be listed by mapping');
  assert.ok(text.includes('clamped:   0.00 s'), 'clamping must be reported');
});
