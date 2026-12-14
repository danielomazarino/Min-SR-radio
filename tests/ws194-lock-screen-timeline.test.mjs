/**
 * WS194 — the lock screen's timeline.
 *
 * OWNER (2026-12-14): "the lock screen player doesn't sync at all times with the
 * timing of the pwa player. the song attached is mid programme but the timing
 * restarts from the beginning of the lock screen."
 *
 * The failure this must catch, stated so a wrong implementation fails it: the
 * app published `duration: Infinity` for a live channel. The spec requires a
 * finite positive duration, so the platform rejected the call and fell back to
 * the audio element's own timeline, which starts at the beginning of the loaded
 * playlist — hence 0:00 on the lock screen while the panel was mid programme.
 *
 * The position state is DRIVEN here, not pattern-matched: the real
 * syncMediaPosition() is extracted from app.js and run against stubs, so the
 * arithmetic is checked on asymmetric inputs rather than asserted as source
 * text. This cannot run on a real DVR stream in Node (the stream is
 * device-only), which is why the input is constructed rather than played.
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

/** Run the real function against stubs and return what it published. */
function publish({ kind, currentTime, duration, window, rate = 1 }) {
  const calls = [];
  const cur = { kind };
  if (window) { cur.seekableStart = window.start; cur.seekableEnd = window.end; }
  else { cur.seekableStart = null; cur.seekableEnd = null; }
  const body = grab('syncMediaPosition').replace(/^\s{2}/gm, '');
  const record = { publishes: 0, lastPublished: null, lastError: null, lastSkip: null };
  const session = { playbackState: null, setPositionState: (p) => calls.push(p) };
  const factory = new Function('deps', `
    const { mediaSession, state, audioEl, updateSeekableState, META_DIAG } = deps;
    ${body}
    return { syncMediaPosition, session: mediaSession };
  `);
  const world = factory({
    mediaSession: session,
    state: { current: cur },
    META_DIAG: { positionState: record },
    audioEl: { currentTime, duration, playbackRate: rate, paused: false },
    // The real one writes the two fields; here the fields are already set, so
    // this only proves the function asks that writer to refresh them.
    updateSeekableState: () => { world.refreshed = true; },
  });
  world.syncMediaPosition();
  return { published: calls, refreshed: !!world.refreshed, record, session: world.session };
}

test('WS194: a live channel publishes the DVR window, not Infinity', () => {
  // A one-hour window whose start is not zero, so an implementation that forgets
  // to subtract the start fails: 1600 must publish as 600, not 1600.
  const { published } = publish({
    kind: 'live', currentTime: 1600, duration: Infinity,
    window: { start: 1000, end: 4600 },
  });
  assert.equal(published.length, 1, 'exactly one position state must be published');
  const p = published[0];
  assert.equal(p.duration, 3600, 'the duration is the window length, and it is FINITE');
  assert.equal(p.position, 600, 'the position is measured from the window start');
  assert.ok(Number.isFinite(p.duration), 'Infinity is what the platform rejected');
  assert.equal(p.playbackRate, 1);
});

test('WS194: a live playhead is clamped inside its window', () => {
  // At the live edge the bar sits at the end; a stale element clock can read past
  // it, and a position outside its own duration is rejected by the platform.
  const atEdge = publish({ kind: 'live', currentTime: 4600, window: { start: 1000, end: 4600 } });
  assert.equal(atEdge.published[0].position, 3600);
  const past = publish({ kind: 'live', currentTime: 5000, window: { start: 1000, end: 4600 } });
  assert.equal(past.published[0].position, 3600, 'never beyond the duration');
  const before = publish({ kind: 'live', currentTime: 900, window: { start: 1000, end: 4600 } });
  assert.equal(before.published[0].position, 0, 'and never below zero');
});

test('WS194: an unknown window publishes nothing at all', () => {
  // The first seconds of a connection have no window. Publishing a guess would
  // assert a timeline that is about to change, and the platform would keep it.
  const { published, record } = publish({ kind: 'live', currentTime: 42, window: null });
  assert.equal(published.length, 0, 'nothing may be published without a window');
  assert.equal(record.lastSkip && record.lastSkip.reason, 'no-dvr-window',
    'and the skip is recorded, so a device pass can tell "never published" from '
    + '"published and ignored"');
  const zero = publish({ kind: 'live', currentTime: 42, window: { start: 100, end: 100 } });
  assert.equal(zero.published.length, 0, 'a zero-length window is not a timeline');
});

test('WS195: every publish is recorded for the device pass', () => {
  // The lock screen is invisible from inside the app: a refused publish looks
  // exactly like a successful one. The record is what makes the next device
  // report read evidence instead of a theory.
  const { record } = publish({
    kind: 'live', currentTime: 1600, window: { start: 1000, end: 4600 },
  });
  assert.equal(record.publishes, 1, 'the publish must be counted');
  assert.equal(record.lastPublished.duration, 3600);
  assert.equal(record.lastPublished.position, 600);
  assert.ok(typeof record.lastPublished.at === 'string', 'and timestamped');
});

test('WS194: an episode still reports its own length', () => {
  const { published } = publish({ kind: 'episode', currentTime: 300, duration: 1200 });
  assert.equal(published[0].duration, 1200);
  assert.equal(published[0].position, 300);
  // An episode whose metadata has not loaded yet has no length to report.
  const early = publish({ kind: 'episode', currentTime: 3, duration: Infinity });
  assert.equal(early.published.length, 0, 'no length yet means no claim');
});

test('WS199: no handler may move the playhead on the system\'s request', () => {
  // ---- RESTATED 2026-12-14 (WS199): SUPERSEDED, not weakened ----
  // WS194 added a `seekto` handler so a published timeline would be draggable.
  // Three device reports later the scrubber has never tracked, and the owner
  // reported the lock screen "goes back to zero by itself" a moment after
  // showing the right time. A handler that can move the playhead, on a request
  // we cannot see or verify, is worse than no handler: a stray seek would
  // restart the audio mid-programme.
  //
  // The property is now asserted from the other side, and it is the one that
  // matters: NOTHING may seek the audio on the system's behalf.
  assert.equal(src.includes("setActionHandler('seekto'"), false,
    'no seekto handler may exist while the lock screen cannot be verified');
  const handlers = [...src.matchAll(/setActionHandler\('([a-z]+)'/g)].map((m) => m[1]);
  assert.ok(handlers.includes('play') && handlers.includes('pause'),
    'the transport handlers stay: they are how the lock screen controls playback');
  assert.ok(!handlers.includes('seekto'), 'and only those');
});

test('WS195: the Settings page shows the lock-screen record as text', () => {
  // The owner reads this on the phone, so the format is checked on values that
  // differ from each other: a rounded position, a finite duration, a skip and a
  // refusal must each be distinguishable from "nothing happened".
  const body = grab('lockScreenStatusText').replace(/^\s{2}/gm, '');
  const fn = new Function(`${body}\nreturn lockScreenStatusText;`)();
  const sent = fn({
    publishes: 7,
    timerRunning: true,
    lastPublished: { position: 612.5, duration: 3540, playbackRate: 1, at: '2026-12-14T16:07:00.000Z' },
    lastSkip: null,
    lastError: null,
    playbackState: 'playing',
    metadataPresent: true,
    seekableStart: 1000,
    seekableEnd: 4540,
  });
  assert.match(sent, /publicerat: 7/, 'the publish count must be visible');
  assert.match(sent, /uppdateringstimer: ja/);
  assert.match(sent, /senast skickat: position 613 s av 3540 s kl 16:07:00/,
    'the position, the duration and when it was sent');
  assert.match(sent, /senast överhoppat: inget/);
  assert.match(sent, /senast avvisat: inget/);
  assert.match(sent, /DVR-fönster: 1000 s – 4540 s/);

  const skipped = fn({
    publishes: 0, timerRunning: false, lastPublished: null,
    lastSkip: { reason: 'no-dvr-window', at: '2026-12-14T16:07:00.000Z' },
    lastError: null, playbackState: 'playing', metadataPresent: true,
    seekableStart: null, seekableEnd: null,
  });
  assert.match(skipped, /senast överhoppat: no-dvr-window kl 16:07:00/,
    'a silent app must name WHY it was silent');
  assert.match(skipped, /senast skickat: inget/);
  assert.match(skipped, /DVR-fönster: — – —/, 'and must not invent a window');

  const refused = fn({
    publishes: 3, timerRunning: true, lastPublished: null, lastSkip: null,
    lastError: { name: 'TypeError', message: 'duration is not finite', at: '2026-12-14T16:07:00.000Z' },
    playbackState: 'playing', metadataPresent: true, seekableStart: 0, seekableEnd: 10,
  });
  assert.match(refused, /senast avvisat: TypeError: duration is not finite/,
    'a refusal must be quoted, not summarised');
});

test('WS195: the panel and the clipboard read the SAME record', () => {
  // Two descriptions of one reading would be the repo's most expensive defect:
  // the panel could look right while the copied text said something else.
  const about = src.slice(src.indexOf('function openAbout('));
  assert.match(about, /lockBox\.textContent = lockScreenStatusText\(lockScreenRecord\(\)\)/,
    'the Settings readout must be built from the shared record');
  assert.match(about, /const text = lockScreenStatusText\(lockScreenRecord\(\)\);\n      lockBox\.textContent = text;/,
    'and the copy button must copy that same reading');
  assert.match(src, /lockScreen: lockScreenRecord\(\),/,
    'the big diagnostics copy must use the same record too');
});

test('WS199: a publish does not poke the session state', () => {
  // ---- RESTATED 2026-12-14 (WS199): SUPERSEDED, not weakened ----
  // WS198 re-asserted `playbackState` on every publish to ask the system to
  // re-read its timeline. The owner then reported the time appearing and being
  // taken away again ("some tenth of a second later the player goes back to
  // zero by itself"), which is exactly the churn a repeated refresh produces.
  // It did not make the clock track, so it is gone.
  //
  // The property asserted now: publishing a position must not touch the session
  // state. The state is set where it belongs — on the real play/pause events, in
  // updateMediaSession().
  const { published, session } = publish({
    kind: 'episode', currentTime: 1807, duration: 3540,
  });
  assert.equal(published.length, 1, 'the position is still published');
  assert.equal(session.playbackState, null,
    'but the publish must not re-assert the playback state');
});

test('WS198: the playhead drives the publish, throttled to once a second', () => {
  // timeupdate fires about four times a second; setPositionState does not need
  // that, and a clock that reads whole seconds cannot use it.
  let clock = 1000;
  let calls = 0;
  const body = grab('syncMediaPositionOnTick').replace(/^\s{2}/gm, '');
  const factory = new Function('deps', `
    const { Date, syncMediaPosition } = deps;
    let lastPositionPublishAt = 0;
    ${body.replace('let lastPositionPublishAt = 0;', '')}
    return { syncMediaPositionOnTick };
  `);
  const world = factory({
    Date: { now: () => clock },
    syncMediaPosition: () => { calls += 1; },
  });
  world.syncMediaPositionOnTick();
  assert.equal(calls, 1, 'the first tick publishes');
  clock += 400; world.syncMediaPositionOnTick();
  clock += 400; world.syncMediaPositionOnTick();
  assert.equal(calls, 1, 'ticks inside the second are dropped');
  clock += 300; world.syncMediaPositionOnTick();
  assert.equal(calls, 2, 'and the next second publishes again');
});

test('WS203: the position state carries `position`, which is what the API reads', () => {
  // THE DEFECT. MediaPositionState has three members: duration, playbackRate and
  // position. This app sent `currentTime`, which is not one of them, and an
  // unknown dictionary member is SILENTLY IGNORED — so every publish told the
  // system how long the media was and never where the playhead was. The system
  // then showed its own clock from zero, and four mechanisms were "tested" and
  // "failed" against a call that never carried a position at all.
  //
  // Every test in this file used to assert `currentTime` too, which is why they
  // all passed while the app was broken: they proved the shape of the object the
  // app BUILT, not the name the API reads.
  const fn = grab('syncMediaPosition');
  assert.match(fn, /position: Math\.min/, 'the object must carry `position`');
  assert.equal(/currentTime:/.test(fn), false,
    'and must never carry `currentTime`, which the API ignores');
  // The call itself must receive that object.
  assert.match(fn, /mediaSession\.setPositionState\(posState\)/);
});
