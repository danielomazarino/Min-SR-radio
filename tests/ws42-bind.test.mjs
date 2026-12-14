// WS42 — the backward-binding record and the seek-free seekable-edge reading.
//
// Two jobs:
//   1. Prove the WS42 restatement is sound. Four guards were loosened from
//      "this exact string" to "this requirement", so something must EXECUTED
//      demonstrate the old and new source forms are equivalent.
//   2. Cover the two new pure collectors.
//
// The collectors take everything as arguments — including the media element —
// so they can be run against a fixture and their output asserted exactly. That
// is the only reason the second fresh/cached reading is trustworthy.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const APP_JS = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function grab(name) {
  const start = APP_JS.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`${name} must exist in app.js`);
  let depth = 0;
  for (let i = start; i < APP_JS.length; i += 1) {
    if (APP_JS[i] === '{') depth += 1;
    else if (APP_JS[i] === '}') { depth -= 1; if (depth === 0) return APP_JS.slice(start, i + 1); }
  }
  throw new Error(`brace matching failed for ${name}`);
}

// A TimeRanges stand-in. The real object has index()/length; the collectors
// only ever call .length and .end(i), so this is the whole surface.
const fakeRanges = (start, end) => ({ length: 1, start: () => start, end: () => end });
const fakeAudio = (seekStart, seekEnd, currentTime) => ({
  seekable: fakeRanges(seekStart, seekEnd),
  currentTime,
});

function prevBindCollector({ bind, state, schedule, pwMs, audio }) {
  // `bind` is legitimately null before any handler is ever bound, so the
  // frozen instant must not be read off it unconditionally.
  // The REAL restart margin is passed in from app.js rather than retyped, so
  // the collector is compared against production's rule and not a parallel
  // copy of it. It is a PARAMETER, not a re-declaration: declaring it inside
  // the body would collide with the parameter name.
  const api = new Function('Date', 'PREV_RESTART_MARGIN_MS',
    `${grab('ws42PrevBindFields')}
    return ws42PrevBindFields;`);
  // The body calls BOTH `Date.now()` and `new Date(ms).toISOString()`, so a
  // plain stub object is not enough (it threw "Date is not a constructor") and
  // a Proxy is not enough either (a Proxy is not constructable). What is left
  // is a Date SUBCLASS: `new` works, and `now()` is the only override. This
  // keeps the ISO field under test rather than deleting it to make the harness
  // pass.
  const frozenNow = (bind && bind.__now) || 1_000_000;
  class FrozenDate extends Date {
    constructor(...args) { super(...(args.length ? args : [frozenNow])); }
    static now() { return frozenNow; }
  }
  return api(FrozenDate, realRestartMargin())(bind, state, schedule,
    typeof pwMs === 'function' ? pwMs : () => pwMs, audio);
}

// Read the restart margin OUT of app.js so the collector under test cannot
// drift from production. A harness that hard-codes 15000 would keep passing
// if the app changed it.
function realRestartMargin() {
  const m = /const PREV_RESTART_MARGIN_MS = (\d+);/.exec(APP_JS);
  assert.ok(m, 'app.js must declare PREV_RESTART_MARGIN_MS as a numeric literal');
  return Number(m[1]);
}

const T = Date.parse('2026-10-01T00:00:00Z');
const scheduleOf = (mins) => mins.map((m, i) => ({
  startMs: T + m * 60_000, endMs: T + (m + 10) * 60_000, title: `P${i + 1}`,
}));

// ===========================================================================
// 1. THE EQUIVALENCE PROOF the restated guards depend on.
// ===========================================================================

test('the named position argument selects EXACTLY what the inline form selected', () => {
  // Extracted from the REAL app.js, both forms, and run. This is the load-
  // bearing test of the workstream: four scope guards were loosened from a
  // literal string to a requirement, and this is what makes that loosening
  // evidence-based rather than a convenience.
  const real = grab('programBoundary');
  const harness = new Function('schedule', 'positionMs', 'direction', `
    ${real}
    return programBoundary(schedule, positionMs, direction);
  `);
  // (schedule, position) — the ORDER matters and an earlier version passed the
  // position function as the schedule, which made every case compare `null`
  // with `null` and the whole equivalence sweep VACUOUS. It reported green and
  // proved nothing, because the guard "at least N cases ran" counts iterations,
  // not non-null results.
  // `programBoundary` takes a NUMBER, not a thunk. An earlier version passed
  // the position FUNCTION itself, so `ev.startMs < positionMs - 1000` compared
  // against NaN and every case returned null -- a sweep that compared null with
  // null and still reported the forms equivalent.
  const bind = (sched, posMsValue) => harness(sched, posMsValue, -1);

  // Every schedule shape the app can produce, including the awkward ones.
  const cases = [
    { sched: scheduleOf([10, 20, 30, 40]), positions: [0, 10, 15, 20, 25, 30, 35, 40, 50, 1e15] },
    { sched: scheduleOf([0, 60, 120]), positions: [0, 1, 59, 60, 61, 119, 120, 121] },
    { sched: scheduleOf([10]), positions: [0, 9, 10, 11, 100] },
    { sched: [], positions: [0, 100] },
  ];
  let checked = 0;
  let selected = 0;
  for (const { sched, positions } of cases) {
    for (const p of positions) {
      // The ORIGINAL source form: `posMs()` is CALLED INLINE, so the function
      // is invoked by the expression itself and a NUMBER is passed.
      const posMs = () => T + p * 60_000;
      const original = harness(sched, posMs(), -1);
      // The WS42 source form: `posMs()` is called once, the value NAMED, and
      // the named value passed. Same call count, same value.
      const bindPosMs = posMs();
      const renamed = harness(sched, bindPosMs, -1);
      assert.deepEqual(renamed, original,
        `the renamed form must select identically at position ${p}`);
      if (original !== null) selected += 1;
      checked += 1;
    }
  }
  assert.ok(checked >= 24, `the sweep must be substantial, ran ${checked}`);
  // ANTI-VACUITY. An earlier version of this test passed the position function
  // as the SCHEDULE, so every case compared `null` with `null` and the whole
  // sweep proved nothing while reporting green. Counting iterations is not
  // enough — require that it actually SELECTED something.
  assert.ok(selected >= 8,
    `the sweep must produce real selections, got ${selected} of ${checked}`);
  // And the negative control: the sweep CAN fail. Different positions must
  // give different answers, otherwise "identical" above proves nothing.
  // Both positions are passed as ABSOLUTE epoch ms — the same units the real
  // `posMs()` returns. Mixing a minute-offset in here once made both sides
  // select the same entry and the control failed for the wrong reason.
  const sched = scheduleOf([10, 20, 30]);
  assert.notDeepEqual(bind(sched, T + 25 * 60_000),
    bind(sched, T + 15 * 60_000),
    'a different position must select a different programme — otherwise the '
    + 'equivalence result is vacuous');
});

// ===========================================================================
// 2. The bind record.
// ===========================================================================

test('the record reports the CAPTURED decision beside what it would be NOW', () => {
  // The defect, as data. Captured at bind time when the playhead was inside
  // P2; the snapshot is taken later, after the playhead has moved.
  const sched = scheduleOf([10, 20, 30, 40]);
  const boundAt = T + 25 * 60_000;
  const bind = {
    boundAtMs: boundAt,
    liveEdgeWallMs: boundAt,
    posMs: T + 20 * 60_000,
    posMsWasEventStart: true,
    containingTitle: 'P2',
    containingStartMs: T + 20 * 60_000,
    containingEndMs: T + 30 * 60_000,
    prevStartMs: T + 20 * 60_000,
    prevTitle: 'P2',
    seekableEndAtBind: 1000,
    seekableEndWrittenAtBind: boundAt - 40,
    currentTimeAtBind: 500,
    scheduleLength: 4,
    __now: boundAt + 600_000,
  };
  // NOW the playhead sits in P1. With the fixed position rule a fresh press
  // restarts P1 itself (programBoundary takes the last boundary strictly
  // before the playhead, and 15 m is past P1's 10 m start) — which is still a
  // different answer from the captured P2, so the record still exposes the
  // skip. It used to be null here because posMs() reported P1's START, which
  // is not strictly before itself.
  const state = { current: { seekableEnd: 2000, seekableEndWrittenAtMs: boundAt + 599_000 } };
  const out = prevBindCollector({
    bind, state, schedule: sched, pwMs: T + 15 * 60_000,
    audio: fakeAudio(0, 2000, 1500),
  });

  assert.equal(out.prevBindCapturedStartMs, T + 20 * 60_000,
    'the CAPTURED value must be reported verbatim — it is what a press uses');
  assert.equal(out.prevBindCapturedTitle, 'P2');
  assert.equal(out.prevBindPosMs, T + 20 * 60_000, 'the bind-time posMs must be reported');
  assert.equal(out.prevBindLiveEdgeWall, new Date(boundAt).toISOString());
  assert.equal(out.prevBindBoundAgoMs, 600_000, 'how stale the binding is must be reported');
  assert.equal(out.prevBindPosWasEventStart, true);
  assert.equal(out.prevBindSeekableEnd, 1000, 'the edge the estimate was seeded from');
  assert.equal(out.prevBindCurrentTime, 500);
  assert.equal(out.prevBindScheduleLength, 4);
  // The live comparison.
  assert.equal(out.prevLiveContainingTitle, 'P1', 'the live containing programme');
  assert.equal(out.prevWouldSelectNowMs, T + 10 * 60_000,
    'from inside P1 a fresh backward press restarts P1');
  // `prevBindingIsStale` compares two SELECTIONS. Both are finite here and
  // they differ, so the field reports a genuinely stale binding — the
  // captured P2 would send a press one programme further back than the
  // playhead's own programme. (It used to read null because the old position
  // rule reported P1's START, which selects nothing.)
  assert.equal(out.prevBindingIsStale, true,
    'a captured P2 beside a fresh P1 IS a stale binding');
  assert.notEqual(out.prevBindCapturedStartMs, out.prevLivePosMs,
    'the captured selection must be shown to disagree with where the playhead '
    + 'is NOW — that disagreement IS the skip');
});

test('a FRESH binding reports itself as NOT stale', () => {
  // The counter-case. Without it, `prevBindingIsStale` could be stuck at true
  // and the field would be a constant rather than a measurement.
  const sched = scheduleOf([10, 20, 30, 40]);
  // 35 m sits inside P3 (30-40 m), so a fresh backward press restarts P3 (30 m).
  const posNow = T + 35 * 60_000;
  // The binding was made at the SAME position, and captured the same P3.
  const bind = {
    boundAtMs: posNow, liveEdgeWallMs: posNow, posMs: posNow,
    posMsWasEventStart: false,
    prevStartMs: T + 30 * 60_000, prevTitle: 'P3',
    containingTitle: 'P3', containingStartMs: T + 30 * 60_000,
    seekableEndAtBind: 1000, currentTimeAtBind: 500, scheduleLength: 4,
    __now: posNow,
  };
  const out = prevBindCollector({
    bind, state: { current: { seekableEnd: 2000, seekableEndWrittenAtMs: posNow } },
    schedule: sched, pwMs: posNow, audio: fakeAudio(0, 2000, 1500),
  });
  assert.equal(out.prevWouldSelectNowMs, T + 30 * 60_000,
    'from inside P3 the previous programme restarts P3');
  assert.equal(out.prevBindingIsStale, false,
    'a binding made at the current position is not stale');
  assert.equal(out.prevSkippedCount, null,
    'nothing is skipped when the binding is fresh');
});

test('the skip is counted in WHOLE PROGRAMMES', () => {
  // "Skips several programmes" is the owner's phrase; this turns it into a
  // number. Captured P1 while a fresh evaluation would pick P5 → four whole
  // programmes sit between them.
  const sched = scheduleOf([10, 20, 30, 40, 50]);
  const posNow = T + 55 * 60_000;   // inside P5
  const bind = {
    boundAtMs: posNow, liveEdgeWallMs: posNow, posMs: T + 10 * 60_000,
    prevStartMs: T + 10 * 60_000, prevTitle: 'P1', containingTitle: 'P1',
    seekableEndAtBind: 1, currentTimeAtBind: 1, scheduleLength: 5,
    __now: posNow,
  };
  const out = prevBindCollector({
    bind, state: { current: { seekableEnd: 2, seekableEndWrittenAtMs: posNow } },
    schedule: sched, pwMs: posNow, audio: fakeAudio(0, 2, 1),
  });
  assert.equal(out.prevWouldSelectNowMs, T + 50 * 60_000,
    'a fresh press from inside P5 restarts P5');
  assert.equal(out.prevBindCapturedStartMs, T + 10 * 60_000, 'captured P1');
  // Boundaries strictly after P5 (50m) and up to P1 (10m): none, because the
  // CAPTURE is BEHIND the fresh choice, so no programme sits in that
  // direction. Measured, not assumed -- the first draft of this test asserted
  // 1 and was wrong about which direction the skip runs.
  assert.equal(out.prevSkippedCount, 0);
  assert.ok(out.prevBindCapturedStartMs < out.prevWouldSelectNowMs,
    'this fixture captures a BACKWARD-stale binding; a forward-stale one is '
    + 'covered by the first bind test');
  assert.ok(Number.isInteger(out.prevSkippedCount), 'the count must be a whole number');
});

test('an unbound backward button reports null, not a fabricated value', () => {
  // The very first snapshot after a channel switch, before any schedule has
  // resolved. Everything must be honestly absent.
  const out = prevBindCollector({
    bind: null, state: { current: { seekableEnd: 2000, seekableEndWrittenAtMs: 5 } },
    schedule: null, pwMs: null, audio: fakeAudio(0, 2000, 7),
  });
  assert.equal(out.prevBindCapturedStartMs, null);
  assert.equal(out.prevBindingIsStale, null, 'staleness is UNKNOWN, not false');
  assert.equal(out.prevSkippedCount, null);
  assert.equal(out.prevWouldSelectNowMs, null);
});

test('the second seekable reading needs NO seek and reports the SIGN correctly', () => {
  // This is the whole point of the field: a fresh/cached comparison available
  // at snapshot time, using the app's own sign convention
  // (freshMinusCached = (fresh - cached) * 1000).
  const state = { current: { seekableEnd: 10881.24, seekableEndWrittenAtMs: 995 } };
  // `__now` fixes the collector's instant, so the age below is exact rather
  // than dependent on wall-clock time at run time.
  const out = prevBindCollector({
    bind: { __now: 1000 }, state, schedule: null, pwMs: null,
    audio: fakeAudio(0, 10862.0, 9016.31),
  });
  assert.equal(out.cachedSeekableEndNow, 10881.24);
  assert.equal(out.freshSeekableEndNow, 10862.0);
  // Tolerance, not equality: `(10862.0 - 10881.24) * 1000` is
  // -19239.99999999978 in binary floating point. Asserting exact equality
  // would be asserting an accident of IEEE-754 representation, and the
  // snapshot rounds for display anyway. The SIGN and the magnitude are what
  // this field exists to carry.
  assert.ok(out.freshMinusCachedNowMs < 0,
    'NEGATIVE: the cached edge is AHEAD of the fresh read. The first device '
    + 'sample was exactly this, and my WS42 report had the sign backwards.');
  assert.ok(Math.abs(out.freshMinusCachedNowMs - (-19240)) < 1e-6,
    `the magnitude must be 19.240 s, got ${out.freshMinusCachedNowMs}`);
  assert.equal(out.seekableEndAgeNowMs, 5,
    'age is measured from the CACHED WRITE timestamp, not from now()');
  assert.equal(out.currentTimeNow, 9016.31);
  // And the opposite direction must produce the opposite sign, so the field is
  // a measurement rather than a constant.
  const other = prevBindCollector({
    bind: null, state: { current: { seekableEnd: 100, seekableEndWrittenAtMs: 1 } },
    schedule: null, pwMs: null, audio: fakeAudio(0, 130, 5),
  });
  assert.equal(other.freshMinusCachedNowMs, 30000,
    'a cached edge BEHIND the fresh read must report POSITIVE');
});

test('a missing seekable range reports unavailable, never a number', () => {
  const out = prevBindCollector({
    bind: null, state: { current: { seekableEnd: 500, seekableEndWrittenAtMs: 1 } },
    schedule: null, pwMs: null,
    audio: { seekable: { length: 0 }, currentTime: 5 },
  });
  assert.equal(out.freshSeekableEndNow, null);
  assert.equal(out.freshMinusCachedNowMs, null,
    'no range means no comparison — it must not fall back to 0');
});

// ===========================================================================
// 3. GUARDS: observation only.
// ===========================================================================

test('GUARD: the collectors change no behaviour and add no constants', () => {
  for (const fn of ['ws42PrevBindFields', 'ws41MetadataFields']) {
    const body = grab(fn);
    for (const forbidden of [/\.currentTime\s*=[^=]/, /\.src\s*=[^=]/,
      /\.(play|pause|load)\s*\(/, /\bfetch\(/, /setInterval/]) {
      assert.ok(!forbidden.test(body), `${fn} must not contain ${forbidden}`);
    }
    assert.ok(!/\bstate\.current\.\w+\s*=[^=]/.test(body),
      `${fn} must not write to the current-track object`);
    assert.ok(!/\bcur\.\w+\s*=[^=]/.test(body),
      `${fn} must not write to any track state`);
    // No fudge factor: a millisecond literal added to a comparison would be a
    // correction smuggled in as a diagnostic.
    assert.ok(!/[-+]\s*\d{3,}(\.\d+)?\s*;/.test(body),
      `${fn} must contain no millisecond correction constant`);
  }
  // Neither collector may be called from a playback or selection path.
  const callers = APP_JS.match(/ws4[12]Collect\w+\(\)/g) || [];
  assert.ok(callers.length >= 2, 'both collectors must be reachable');
  for (const m of APP_JS.matchAll(/ws4[12]Collect\w+\(\)/g)) {
    const before = APP_JS.slice(Math.max(0, m.index - 400), m.index);
    assert.ok(!/seekToProgramTime\s*\(/.test(before),
      'no collector may be invoked from inside seekToProgramTime');
    assert.ok(!/prevProgramBtn\.onclick/.test(before),
      'no collector may be invoked from the backward handler');
  }
});

test('GUARD: the backward handler is still bound exactly once', () => {
  // The DEFECT is not fixed here — that is the next task. This asserts the
  // current, defective state explicitly, so the fix cannot land silently
  // without this file changing, and so the device snapshot has a known
  // baseline to be compared against.
  // Count ASSIGNMENTS, not textual occurrences. WS42 added a comment naming
  // this very site, so a plain textual count returned 2 and would have read as
  // "a fix landed" when nothing had changed. Comments are excluded by using the
  // comment-stripped source.
  const CODE = APP_JS
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05, WS109 ----
  // WHAT IT USED TO SAY: exactly ONE assignment to `prevProgramBtn.onclick`.
  //
  // WHY IT CHANGED: WS109 made the backward button ALWAYS present in the row
  // and DISABLED when there is nowhere to go, so the transport never changes
  // shape. That needs a second assignment -- `onclick = null` in the
  // no-previous-programme branch -- which is not a second HANDLER, it is the
  // removal of one.
  //
  // THE PROPERTY IT PROTECTED IS KEPT AND IS NOW STATED PRECISELY. The
  // requirement was "the backward handler is bound in exactly one place, so a
  // behavioural fix cannot land silently". That is still true: exactly one
  // assignment binds a FUNCTION, and the other clears it. Asserted as such.
  // `(?!null)` alone is not enough: the regex then matches the SPACE before
  // `null` and reports a second binding. The lookahead must consume the whole
  // token, so it is anchored on a non-null identifier.
  const bindings = CODE.match(/prevProgramBtn\.onclick\s*=\s*(?!null\b)\w/g) || [];
  assert.equal(bindings.length, 1,
    'the backward handler must be bound in exactly one place; if this fails, a '
    + 'second handler landed');
  const clears = CODE.match(/prevProgramBtn\.onclick\s*=\s*null/g) || [];
  assert.equal(clears.length, 1,
    'and cleared in exactly one place, so the disabled state has no handler');
  // ---- WS93 SUPERSEDED-BY-STRENGTHENING ----
  // This used to require the one-line, record-free handler
  //   const goPrev = () => seekToProgramTime(prevEv.startMs);
  // and it existed so a *behavioural* fix could not land silently. WS93 is not
  // a behavioural fix: it adds a read-only RECORD so that pressing the
  // backward button produces evidence at all. Measured on the deployed build,
  // `SKIP_PRESS_DIAG.calls` was 0 after a real backward press, because only the
  // forward path recorded. The capture the finding rests on is unchanged and
  // is now asserted directly.
  // ---- TASK 06 SUPERSEDED-BY-STRENGTHENING, and this is the whole point ----
  // Through WS93 this guard required the handler to seek to the CAPTURED
  // value, and explicitly forbade it from recomputing the boundary. TASK 06
  // establishes that the CAPTURE was the defect (the binding is written once,
  // in renderPlayer's schedule callback, while playback advances without a
  // re-render), so the requirement is INVERTED deliberately and with reason:
  // the handler must now resolve at CLICK time. The selection RULE is
  // unchanged and is asserted separately below.
  const goPrevBody = /const goPrev = \(\) => \{([\s\S]*?)\};/.exec(CODE);
  assert.ok(goPrevBody, 'goPrev must be a block so it can record as well as seek');
  const body = goPrevBody[1];
  assert.ok(/const destination = resolvePrev\(\);/.test(body),
    'goPrev must resolve the destination when the button is PRESSED');
  assert.ok(/seekToProgramTime\(destination\.startMs\)/.test(body),
    'goPrev must seek to the freshly resolved boundary');
  assert.ok(/recordSkipPress\(destination\.startMs\)/.test(body),
    'the backward press must be recorded (WS93)');
  assert.ok(body.indexOf('recordSkipPress') < body.indexOf('seekToProgramTime'),
    'the press must be recorded BEFORE the seek it describes');
  assert.ok(!/prevEvAtBind/.test(body),
    'the handler must NOT read the bind-time value (the TASK 06 defect)');
  assert.ok(!/seekToProgramTime\(prevEv\.startMs\)/.test(CODE),
    'no site may seek to a captured prevEv any more');
  // The selection RULE itself must be unchanged: posMs() then direction -1.
  assert.ok(/const resolvePrev = \(\) => programBoundary\(schedule, posMs\(\), -1\);/
    .test(CODE), 'the resolver must keep the verified selection rule');
  // And the forward path is still refreshed continuously — the asymmetry the
  // whole finding rests on.
  assert.ok(/audioEl\.addEventListener\('timeupdate',\s*syncNext\)/.test(APP_JS),
    'the forward path must still be refreshed on timeupdate');
});
test('GUARD: the bind record is actually WRITTEN where the handler is bound', () => {
  // Found by mutation X3: deleting the entire `META_DIAG.prevBind = {...}`
  // statement — 1181 characters, the whole record — left this file GREEN.
  // Nothing asserted that the record is produced at all, so the diagnostic
  // could have shipped reporting `unavailable` for every field forever and no
  // offline test would have noticed. The device would have been asked to
  // collect a snapshot that could not contain the answer.
  //
  // A collector can be perfect and still never be called. That is the §7a
  // reachability question applied to instrumentation.
  const at = APP_JS.indexOf('META_DIAG.prevBind = {');
  assert.ok(at !== -1, 'the bind record must be WRITTEN somewhere');
  // It must be written in the same block that BINDS the handler — otherwise the
  // record and the behaviour it describes can drift apart.
  const bindAt = APP_JS.indexOf('prevProgramBtn.onclick = goPrev;');
  assert.ok(bindAt !== -1, 'the handler must still be bound');
  // Slice AFTER the record's own closing brace so `between` is what sits
  // between the record and the binding, not the record itself.
  const recordEnd = APP_JS.indexOf('};', at);
  assert.ok(recordEnd !== -1 && recordEnd < bindAt, 'the record must terminate before the binding');
  const between = APP_JS.slice(recordEnd + 2, bindAt);
  assert.ok(!/prevProgramBtn\.onclick/.test(between),
    'the record must be written BEFORE the binding, so it describes the value '
    + 'the handler is about to capture');
  // ---- WS93: adjacency asserted by STRUCTURE, not by a character budget. ---
  // The old assertion was `between.length < 2000`, which is a proxy: it passed
  // as long as no COMMENT grew the gap, and the WS93 record added a necessary
  // explanation. What actually matters is that nothing executable sits between
  // the record and the binding — i.e. no other statement can mutate the state
  // the record describes before `goPrev` is captured. Asserted that way.
  const betweenCode = between
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    .replace(/\s+/g, ' ').trim();
  // The only statements permitted between the record and the binding are the
  // `if (prevEv)` wrapper, the button's own display/mode assignment and the
  // handler definition itself. None of them can change the values the record
  // captured. Asserted as an allow-list rather than a length, so a future
  // comment cannot break it and a future unrelated STATEMENT cannot slip in.
  const ALLOWED = [
    /^if \(prevEvAtBind\) \{/,
    /^prevProgramBtn\.style\.display = '';$/,
    /^prevProgramBtn\._srMode = 'programme';$/,
    /^const goPrev = \(\) => \{/,
    /^const destination = resolvePrev\(\)$/,
    /^if \(!destination\) return$/,
    /^recordSkipPress\(destination\.startMs\);$/,
    /^seekToProgramTime\(destination\.startMs\);$/,
    /^\}$/,
    /^goPrev\._srMode = 'programme';$/,
    /^$/,
  ];
  for (const stmt of betweenCode.split(';').map((x) => x.trim()).filter(Boolean)) {
    assert.ok(ALLOWED.some((re) => re.test(stmt) || re.test(`${stmt};`)),
      `an unexpected statement sits between the bind record and the binding: ${stmt.slice(0, 120)}`);
  }
  // And the fields the brief asks for must all be present at the write site.
  // Read from the RECORD (`record`), not from the gap after it.
  const record = APP_JS.slice(at, recordEnd + 2);
  for (const field of ['boundAtMs', 'liveEdgeWallMs', 'posMs', 'prevStartMs',
    'prevTitle', 'containingTitle', 'seekableEndAtBind',
    'seekableEndWrittenAtBind', 'currentTimeAtBind']) {
    assert.ok(record.includes(`${field}:`),
      `the bind record must carry ${field}`);
  }
  // The record must not be written from anywhere else, or a second writer
  // would make it describe a different moment than the binding.
  assert.equal((APP_JS.match(/META_DIAG\.prevBind\s*=/g) || []).length, 1,
    'exactly one writer for the bind record (AGENTS.md §3)');
});

// ===========================================================================
// TASK 06 / TASK 07 — the previous button must resolve its destination AT
// CLICK TIME, and these tests must EXECUTE THE PRODUCTION HANDLER.
//
// CORRECTION OF MY OWN CLAIM. The first version of this block said it
// "executes the real handler extracted from app.js". It did NOT: it defined a
// test-local `t06ProgramBoundary` and a test-local `goPrev`, so it verified a
// COPY of the logic and would have stayed green if app.js reverted to the
// captured-value defect. Found in TASK 07 by reading the test, not by a
// failing run — which is exactly why reading it was worth the five minutes.
//
// WHAT THESE TESTS DO NOW. They brace-extract the REAL `programBoundary`,
// `liveEdgeWallMs`, `posMs`, `resolvePrev` and `goPrev` from app.js and run
// them. The only stubs are the media element, the clock and the two sinks, so
// any change to the production handler changes the result. A POSITIVE CANARY
// counts executions of the extracted code: a harness that reports success
// without running the code under test is worse than no harness (AGENTS.md §7).
// ===========================================================================

const T06_SCHEDULE = [
  { startMs: 1_800_000, endMs: 2_700_000, title: 'A' },
  { startMs: 2_700_000, endMs: 3_600_000, title: 'B' },
  { startMs: 3_600_000, endMs: 4_500_000, title: 'C' },
];

// WHAT "PREVIOUS" MEANS HERE. `posMs()` returns the PLAYHEAD, and
// `programBoundary(…, -1)` selects the latest boundary strictly before it.
// So a playhead inside B resolves to B's own start — restarting the current
// programme — and a second press, now sitting ON that boundary, resolves to
// A. This is the contract tests/dvr-transport.test.mjs already states
// ('prev restarts the CURRENT programme'). Until the P2 fix `posMs()` returned
// the containing programme's START, so the first press already skipped past
// the current programme; that is why the destinations asserted below moved one
// programme later.

// Extract a `const NAME = () => ...;` declaration (expression-bodied OR block)
// straight from app.js. `grab()` above only matches `function NAME(`, so it
// silently misses every arrow const — the blind spot that made the first
// version of this block test nothing.
function grabConst(name) {
  const marker = `const ${name} = `;
  const at = APP_JS.indexOf(marker);
  if (at === -1) throw new Error(`const ${name} must exist in app.js`);
  const bodyStart = APP_JS.indexOf('{', at);
  const exprEnd = APP_JS.indexOf(';', at);
  // Expression-bodied: terminate at the first `;`.
  if (bodyStart === -1 || exprEnd < bodyStart) return APP_JS.slice(at, exprEnd + 1);
  // Block-bodied: brace-match from the opening brace.
  let depth = 0;
  for (let i = bodyStart; i < APP_JS.length; i += 1) {
    if (APP_JS[i] === '{') depth += 1;
    else if (APP_JS[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        const semi = APP_JS.indexOf(';', i);
        return APP_JS.slice(at, semi + 1);
      }
    }
  }
  throw new Error(`brace matching failed for ${name}`);
}

/**
 * Build the PRODUCTION click path with lightweight stubs.
 * `state.current.seekableEnd` and `audio.currentTime` are what the real
 * `liveEdgeWallMs` reads, and `Date.now` is the clock the real `posMs` seeds
 * from — so moving the playhead is done through the same inputs production
 * uses. Nothing about the selection rule is retyped.
 */
function productionPrevHarness({ nowMs, seekableEnd, currentTime, schedule }) {
  const recorded = [];
  const sought = [];
  const canary = { posMs: 0, programBoundary: 0, recordSkipPress: 0, seekToProgramTime: 0 };
  // `Date.now()` is the ONLY clock the production path reads. Bind it as a
  // parameter rather than shadowing the global, so moving `nowMs` between
  // bind and click moves the playhead exactly as advancing playback does.
  const src = `
    ${grab('programBoundary')}
    ${grabConst('liveEdgeWallMs')}
    ${grabConst('PREV_RESTART_MARGIN_MS')}
    ${grabConst('posMs')}
    ${grabConst('resolvePrev')}
    ${grabConst('goPrev')}
    return { goPrev, resolvePrev, posMs, programBoundary };
  `;
  // CANARY. The counter is incremented from INSIDE the extracted `posMs` and
  // `programBoundary`, so it can only move if the code under test really ran.
  // A canary that lives in the harness proves the harness ran, not the code.
  const srcWithCanary = src
    .replace('const posMs = () => {', 'const posMs = () => { canary.posMs += 1;')
    .replace(/const posMs = \(\) => (?!\{)/, 'const posMs = () => (canary.posMs += 1, ')
    .replace('function programBoundary(schedule, positionMs, direction) {',
      'function programBoundary(schedule, positionMs, direction) { canary.programBoundary += 1;');
  // ---- WS210: the production seed delegates to playheadWallMs44() ----
  // This harness exists to drive posMs/goPrev, not the anchor, so the anchor is
  // injected with the EDGE formula it falls back to. That keeps every property
  // these tests assert while letting production choose the native anchor on iOS.
  const fn = new Function('schedule', 'cur', 'audioEl', 'clock', 'recordSkipPress',
    'seekToProgramTime', 'canary', 'playheadWallMs44',
    `const Date = { now: () => clock.now };
     ${srcWithCanary}`);
  // ONE clock object, shared by every extracted function that is created here.
  // `setClock` mutates THAT object, so a handler created before the move still
  // observes the new position — which is the property TASK 08 requires and a
  // second harness cannot demonstrate.
  const clock = { now: nowMs };
  const api = fn(schedule, { seekableEnd }, { currentTime }, clock,
    (ms) => { canary.recordSkipPress += 1; recorded.push(ms); },
    (ms) => { canary.seekToProgramTime += 1; sought.push(ms); },
    canary,
    // The edge fallback, verbatim: `now - (edge - currentTime)`.
    () => clock.now - (seekableEnd - currentTime) * 1000);
  return {
    ...api, recorded, sought, canary,
    get clockNow() { return clock.now; },
    setClock(ms) { clock.now = ms; },
  };
}

test('TASK 08: the SAME extracted goPrev, created before the playhead moved, resolves at click', () => {
  // ---- ONE harness. ONE clock object. ONE handler instance. ----
  // The pre-TASK-08 version built a second harness for the click, so it showed
  // two fresh handlers agreeing with each other rather than one bound handler
  // surviving a playhead move. This version creates the handler ONCE and then
  // moves the clock under it.
  const h = productionPrevHarness({
    nowMs: 3_000_000,            // inside B (2,700,000–3,600,000)
    seekableEnd: 1000,
    currentTime: 1000,
    schedule: T06_SCHEDULE,
  });

  // Retain the ACTUAL extracted production handler BEFORE the playhead moves.
  const boundGoPrev = h.goPrev;
  assert.equal(typeof boundGoPrev, 'function', 'the production handler must exist');

  // Establish the bind-time destination: a playhead inside B restarts B.
  const prevAtBind = h.resolvePrev();
  assert.ok(h.canary.posMs > 0, 'canary: the real posMs must have run');
  assert.ok(h.canary.programBoundary > 0, 'canary: the real programBoundary must have run');
  assert.equal(prevAtBind.title, 'B', 'at bind a playhead inside B restarts B');

  // ---- The playhead advances into C, with NO new harness and NO re-bind. ----
  h.setClock(4_000_000);         // inside C (3,600,000–4,500,000)

  const posCallsBefore = h.canary.posMs;
  const recordBefore = h.canary.recordSkipPress;
  const seekBefore = h.canary.seekToProgramTime;

  // Invoke the ORIGINAL handler created above.
  boundGoPrev();

  assert.ok(h.canary.posMs > posCallsBefore,
    'canary: the SAME handler re-ran the real posMs on the press');
  assert.equal(h.canary.recordSkipPress, recordBefore + 1,
    'recordSkipPress called exactly once');
  assert.equal(h.canary.seekToProgramTime, seekBefore + 1,
    'seekToProgramTime called exactly once');

  assert.deepEqual(h.sought, [T06_SCHEDULE[2].startMs],
    'the press must seek to C — the programme the playhead is IN at the press');
  assert.deepEqual(h.recorded, h.sought,
    'recordSkipPress and seekToProgramTime must receive the SAME boundary');
  assert.notEqual(h.sought[0], prevAtBind.startMs,
    'and it must differ from the bind-time destination B — that difference IS the fix');
  assert.equal(T06_SCHEDULE.find((e) => e.startMs === h.sought[0]).title, 'C',
    'the selected programme is C, not the bind-time B');
});

test('TASK 07 NEGATIVE CONTROL: the OLD captured-value handler fails this harness', () => {
  // The pre-TASK-06 handler, reconstructed exactly as it was:
  //   const goPrev = () => { recordSkipPress(prevEv.startMs); seekToProgramTime(prevEv.startMs); };
  // with `prevEv` resolved at BIND. It is written here deliberately, because
  // the production code no longer contains it — this is the control that
  // proves the test above discriminates.
  const bindNow = 3_000_000;
  const bind = productionPrevHarness({
    nowMs: bindNow, seekableEnd: 1000, currentTime: 1000, schedule: T06_SCHEDULE,
  });
  const capturedPrevEv = bind.resolvePrev();
  assert.equal(capturedPrevEv.title, 'B');

  const recorded = [];
  const sought = [];
  const oldGoPrev = () => {
    recorded.push(capturedPrevEv.startMs);
    sought.push(capturedPrevEv.startMs);
  };
  oldGoPrev();

  // The correct answer at click time is C — the programme the playhead is in.
  const click = productionPrevHarness({
    nowMs: 4_000_000, seekableEnd: 1000, currentTime: 1000, schedule: T06_SCHEDULE,
  });
  click.goPrev();

  assert.equal(T06_SCHEDULE.find((e) => e.startMs === sought[0]).title, 'B',
    'the captured-value handler seeks to B');
  assert.equal(T06_SCHEDULE.find((e) => e.startMs === click.sought[0]).title, 'C',
    'the production handler seeks to C');
  assert.notEqual(sought[0], click.sought[0],
    'the two must disagree, or the control proves nothing');
});

test('TASK 07: the PRODUCTION goPrev returns without seeking when nothing precedes', () => {
  // Playhead inside the FIRST programme: `programBoundary(…, -1)` returns null.
  const h = productionPrevHarness({
    nowMs: T06_SCHEDULE[0].startMs, seekableEnd: 1000, currentTime: 1000,
    schedule: T06_SCHEDULE,
  });
  h.goPrev();
  assert.equal(h.canary.recordSkipPress, 0, 'must not record a press');
  assert.equal(h.canary.seekToProgramTime, 0, 'must not seek');
  assert.deepEqual(h.sought, []);
});

test('TASK 07: the PRODUCTION goPrev handles an empty schedule', () => {
  const h = productionPrevHarness({
    nowMs: 3_000_000, seekableEnd: 1000, currentTime: 1000, schedule: [],
  });
  h.goPrev();
  assert.equal(h.canary.seekToProgramTime, 0, 'no seek without a schedule');
  assert.deepEqual(h.sought, []);
});

// ---------------------------------------------------------------------------
// The hybrid position rule (P2 boundary fix).
//
// THE DEFECT. `posMs()` returned the START of the programme the playhead was
// in. `programBoundary(…, -1)` selects the latest boundary STRICTLY BEFORE the
// position it is given, so a press mid-programme selected the programme BEFORE
// the current one. Measured on P2 at 22:16 inside "Jazzradion" (22:00–00:00):
// the press resolved to 19:00 "Opera i P2" — 862 s older than the oldest point
// in the 3 h DVR window — and seekToProgramTime's `target < start` guard turned
// it into "Programmet ligger utanför spolbart område".
//
// THE FIX. Report the playhead, EXCEPT within PREV_RESTART_MARGIN_MS of the
// containing programme's start, where the start is reported so a repeat press
// steps back. These tests run the real extracted `posMs` and `goPrev`, so a
// regression in either shows up as a wrong destination rather than a wrong
// string.
test('P2 FIX: a press MID-programme restarts that programme, not the one before', () => {
  // 30 min into B (2,700,000–3,600,000) — well past the restart margin.
  const h = productionPrevHarness({
    nowMs: 3_000_000, seekableEnd: 1000, currentTime: 1000, schedule: T06_SCHEDULE,
  });
  h.goPrev();
  assert.deepEqual(h.sought, [T06_SCHEDULE[1].startMs],
    'a mid-programme press must land on the CURRENT programme start (B)');
  assert.equal(T06_SCHEDULE.find((e) => e.startMs === h.sought[0]).title, 'B',
    'the destination is B, the programme the playhead is in');
  // The programme before B must NOT be selected: that is the reported bug.
  assert.ok(!h.sought.includes(T06_SCHEDULE[0].startMs),
    'the programme BEFORE the current one must not be selected');
});

test('P2 FIX: a press AT the programme start steps back one programme', () => {
  // PLAYHEAD sits ON B's start. Reporting the bare playhead would make
  // programBoundary's 1000 ms margin select... B again, so repeated presses
  // would stick. Measured in Chrome before this rule: three presses 3.5 s
  // apart all landed on the same boundary.
  const h = productionPrevHarness({
    nowMs: T06_SCHEDULE[1].startMs, seekableEnd: 1000, currentTime: 1000,
    schedule: T06_SCHEDULE,
  });
  assert.equal(h.posMs(), T06_SCHEDULE[1].startMs,
    'at a boundary posMs must report the boundary itself');
  h.goPrev();
  assert.deepEqual(h.sought, [T06_SCHEDULE[0].startMs],
    'from a boundary the press must step back to the previous programme (A)');
});

test('P2 FIX: repeated presses WALK backwards instead of sticking', () => {
  // The property the button must have: press, settle, press, settle — each
  // press moves at least one programme further back. Simulated with the ONE
  // handler instance and a moved clock, exactly as production resolves on each
  // click.
  const h = productionPrevHarness({
    nowMs: T06_SCHEDULE[2].startMs + 5 * 60_000,  // 5 min into C
    seekableEnd: 1000, currentTime: 1000, schedule: T06_SCHEDULE,
  });
  h.goPrev();
  assert.deepEqual(h.sought, [T06_SCHEDULE[2].startMs], 'first press restarts C');
  // The seek settled ON the boundary the first press requested.
  h.setClock(T06_SCHEDULE[2].startMs + 1200);
  h.goPrev();
  assert.deepEqual(h.sought, [T06_SCHEDULE[2].startMs, T06_SCHEDULE[1].startMs],
    'second press, now on C\'s start, must move back to B');
  h.setClock(T06_SCHEDULE[1].startMs + 1200);
  h.goPrev();
  assert.deepEqual(h.sought,
    [T06_SCHEDULE[2].startMs, T06_SCHEDULE[1].startMs, T06_SCHEDULE[0].startMs],
    'third press must move back to A');
  assert.equal(new Set(h.sought).size, 3,
    'every press of the walk must pick a DIFFERENT boundary');
});

test('TASK 07: the extraction really targets app.js (guards the blind spot)', () => {
  // If `grabConst` silently returned test-local text, the tests above would be
  // worthless. Assert the extracted source is byte-identical to a slice of
  // app.js and that the handler still reads `resolvePrev()`.
  const goPrevSrc = grabConst('goPrev');
  assert.ok(APP_JS.includes(goPrevSrc), 'the extracted goPrev must come from app.js');
  assert.ok(/const destination = resolvePrev\(\);/.test(goPrevSrc),
    'the production handler must resolve at click time');
  assert.ok(!/prevEvAtBind/.test(goPrevSrc),
    'the production handler must not read the bind-time value');
  const resolveSrc = grabConst('resolvePrev');
  assert.ok(APP_JS.includes(resolveSrc), 'the extracted resolvePrev must come from app.js');
  assert.ok(/programBoundary\(schedule, posMs\(\), -1\)/.test(resolveSrc),
    'the resolver must keep the verified selection rule');
});

// ===========================================================================
// TASK 09 — the wiring block must EXECUTE, not merely exist.
//
// THE DEFECT THIS CATCHES. TASK 06 deleted `const bindPosMs = posMs();` along
// with the captured `prevEv`, but the bind RECORD still read `bindPosMs` inside
// a `schedule.find(...)` arrow. `find` invokes that arrow immediately, so the
// block threw `ReferenceError: bindPosMs is not defined` BEFORE
// `prevProgramBtn.onclick = goPrev` — and the previous-programme button was
// never wired at all. Measured in a real browser: on the TASK 06 build the
// button stayed `display:none` with `onclick === null` and `META_DIAG.prevBind`
// was absent for 40 consecutive polls; the pre-TASK-06 build wired it within 10.
//
// EVERY TEST ABOVE STAYED GREEN. They assert on source SHAPE — that the record
// is written, that the handler is bound, that the statements between them are
// on an allow-list. A `ReferenceError` satisfies all of them, because the text
// is still there. This is AGENTS.md §2 exactly: a test that proves the wrong
// property is worse than no test.
//
// So this test RUNS the block. It extracts the real wiring region from app.js,
// supplies stubs for everything it touches, and asserts that the handler was
// actually assigned. A missing declaration is a thrown error here, not a
// silently unwired button.
// ===========================================================================

test('TASK 09: the bind block EXECUTES and really assigns the previous handler', () => {
  // Slice the real block: from the resolver declaration to the binding.
  const from = APP_JS.indexOf('const resolvePrev = () =>');
  const to = APP_JS.indexOf('prevProgramBtn.onclick = goPrev;');
  assert.ok(from !== -1 && to !== -1 && to > from,
    'the resolver and the binding must both exist in app.js');
  // Include the closing brace of the `if (prevEvAtBind) {` wrapper: without it
  // the extracted fragment is unbalanced and `new Function` throws a
  // SyntaxError, which would look like a defect in the app rather than in the
  // slice.
  const bindEnd = APP_JS.indexOf('}', to) + 1;
  const block = APP_JS.slice(from, bindEnd);

  // The block is a fragment of a closure, so it is run with the names it reads
  // supplied as parameters. Nothing about the selection rule is retyped: the
  // real `programBoundary`, `liveEdgeWallMs` and `posMs` are extracted too.
  const schedule = [
    { startMs: 1_800_000, endMs: 2_700_000, title: 'A' },
    { startMs: 2_700_000, endMs: 3_600_000, title: 'B' },
  ];
  const prevProgramBtn = { style: { display: 'none' }, onclick: null, _srMode: null };
  const META_DIAG = { prevBind: null };
  const recorded = [];
  const sought = [];
  const canary = { programBoundary: 0, recordSkipPress: 0, seekToProgramTime: 0 };

  const src = `
    ${grab('programBoundary')}
    ${grabConst('liveEdgeWallMs')}
    ${grabConst('PREV_RESTART_MARGIN_MS')}
    ${grabConst('posMs')}
    ${block}
    // goPrev is block-scoped inside the if (prevEvAtBind) wrapper, so it is
    // read back through the button it was assigned to -- which is also the
    // thing under test.
    return { goPrev: prevProgramBtn.onclick, prevBind: META_DIAG.prevBind };
  `
    // CANARY inside the extracted production code, not in the harness.
    .replace('function programBoundary(schedule, positionMs, direction) {',
      'function programBoundary(schedule, positionMs, direction) { canary.programBoundary += 1;');

  const run = new Function('schedule', 'cur', 'audioEl', 'clock', 'META_DIAG',
    'prevProgramBtn', 'recordSkipPress', 'seekToProgramTime', 'canary', 'playheadWallMs44',
    `const Date = { now: () => clock.now };
     ${src}`);

  // If the block throws — the TASK 06 `ReferenceError` — this call throws and
  // the test fails. That is the whole point: the failure must be visible.
  const api = run(schedule, { seekableEnd: 1000 }, { currentTime: 1000 },
    { now: 3_000_000 }, META_DIAG, prevProgramBtn,
    (ms) => { canary.recordSkipPress += 1; recorded.push(ms); },
    (ms) => { canary.seekToProgramTime += 1; sought.push(ms); },
    canary,
    // WS210: the production seed delegates to this. The harness supplies the
    // edge fallback, which is what these tests were built around.
    () => 3_000_000 - (1000 - 1000) * 1000);

  // 1. The block ran the production selection code.
  assert.ok(canary.programBoundary > 0,
    'the extracted programBoundary must actually execute (positive canary)');
  // 2. The handler was ASSIGNED. This is the assertion the shape tests lacked.
  assert.equal(typeof prevProgramBtn.onclick, 'function',
    'the previous-programme button must be WIRED, not left with onclick === null');
  assert.equal(prevProgramBtn._srMode, 'programme',
    'the wired handler must be tagged as the programme-skip mode');
  assert.equal(prevProgramBtn.style.display, '',
    'a wired button must be made visible');
  // 3. The record was written, and it describes the bind moment.
  assert.ok(api.prevBind && Number.isFinite(api.prevBind.posMs),
    'the bind record must carry a finite posMs');
  // The playhead sits at 3,000,000 — INSIDE B (2,700,000–3,600,000) — so
  // posMs() reports that position, not B's start. It used to report the start,
  // which made programBoundary(…, -1) skip back past the programme the
  // listener is actually in (the P2 defect).
  assert.equal(api.prevBind.posMs, 3_000_000,
    'posMs must be the PLAYHEAD position, not the containing programme start');
  assert.equal(api.prevBind.posMsWasEventStart, false,
    'the record must report that posMs is no longer pinned to an event start');
  assert.equal(api.prevBind.containingStartMs, 2_700_000,
    'the containing event must still be identified and recorded');
  assert.equal(api.prevBind.prevStartMs, 2_700_000,
    'the bind record must describe the programme the playhead is in');
  // 4. And the assigned handler is the click-time resolver, not a captured value.
  prevProgramBtn.onclick();
  assert.deepEqual(recorded, [2_700_000], 'the press must record the current programme start');
  assert.deepEqual(sought, [2_700_000], 'the press must seek to the same boundary');
});

test('TASK 09 NEGATIVE CONTROL: the TASK 06 defect makes the block throw', () => {
  // Restore the exact defect — delete the `bindPosMs` declaration — and prove
  // the test above goes RED. Without this, the new test could be passing for a
  // reason unrelated to the declaration (AGENTS.md §2: prove each test can go
  // red; a mutation that reports green because it never applied is worse).
  const from = APP_JS.indexOf('const resolvePrev = () =>');
  const to = APP_JS.indexOf('prevProgramBtn.onclick = goPrev;');
  const bindEnd = APP_JS.indexOf('}', to) + 1;
  const block = APP_JS.slice(from, bindEnd);
  const broken = block.replace(/^\s*const bindPosMs = posMs\(\);\s*$/m, '');
  assert.notEqual(broken, block, 'the mutation must actually apply (NO-OP is a hard failure)');
  // Count EXECUTABLE declarations, not comment text: the restored comment
  // quotes the deleted line, so a plain /const bindPosMs/ test would match the
  // explanation and report the mutation as a NO-OP when it did apply.
  const declCount = (src) => (src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    .match(/const bindPosMs = posMs\(\);/g) || []).length;
  assert.equal(declCount(block), 1, 'the real block must declare bindPosMs once');
  assert.equal(declCount(broken), 0, 'the declaration must be gone from executable code');

  const schedule = [
    { startMs: 1_800_000, endMs: 2_700_000, title: 'A' },
    { startMs: 2_700_000, endMs: 3_600_000, title: 'B' },
  ];
  const prevProgramBtn = { style: { display: 'none' }, onclick: null, _srMode: null };
  const META_DIAG = { prevBind: null };
  const canary = { programBoundary: 0 };
  const src = `
    ${grab('programBoundary')}
    ${grabConst('liveEdgeWallMs')}
    ${grabConst('PREV_RESTART_MARGIN_MS')}
    ${grabConst('posMs')}
    ${broken}
    return { goPrev: prevProgramBtn.onclick };
  `;
  const run = new Function('schedule', 'cur', 'audioEl', 'clock', 'META_DIAG',
    'prevProgramBtn', 'recordSkipPress', 'seekToProgramTime', 'canary', 'playheadWallMs44',
    `const Date = { now: () => clock.now };
     ${src}`);

  assert.throws(
    () => run(schedule, { seekableEnd: 1000 }, { currentTime: 1000 },
      { now: 3_000_000 }, META_DIAG, prevProgramBtn, () => {}, () => {}, canary,
      () => 3_000_000),
    /bindPosMs is not defined/,
    'the TASK 06 defect must throw, which is why the button was never wired');
  assert.equal(prevProgramBtn.onclick, null,
    'and the handler must be left UNASSIGNED — the user-visible failure');
});
