import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CODE = stripComments(APP_JS);
const CSS = stripComments(STYLES_RAW);

/**
 * Extract a function by brace matching, from the real source.
 *
 * Handles BOTH forms. A matcher keyed on `function NAME(` silently returns
 * nothing for an arrow const, and a brace-to-brace slice is a BLOCK, not an
 * expression -- `new Function('return (' + block + ')')` then parses as an
 * object literal and throws. Both traps are recorded in AGENTS.md.
 */
function fnDecl(name) {
  const decl = CODE.indexOf(`function ${name}(`);
  const arrow = CODE.indexOf(`const ${name} = `);
  const start = decl !== -1 ? decl : arrow;
  assert.notEqual(start, -1, `${name} must exist, as a declaration or an arrow const`);
  const sigEnd = CODE.indexOf(')', start);
  assert.notEqual(sigEnd, -1, `${name} must have a parameter list`);
  const open = CODE.indexOf('{', sigEnd);
  assert.notEqual(open, -1, `${name} must have a body`);
  let depth = 0;
  for (let i = open; i < CODE.length; i++) {
    if (CODE[i] === '{') depth++;
    else if (CODE[i] === '}') { depth--; if (depth === 0) return CODE.slice(start, i + 1); }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

/** Every declaration block whose selector list is EXACTLY `selector`. */
function rules(selector) {
  const out = [];
  const needle = `\n${selector} {`;
  let i = CSS.indexOf(needle);
  while (i !== -1) {
    const open = CSS.indexOf('{', i);
    const close = CSS.indexOf('}', open);
    if (open === -1 || close === -1) break;
    out.push(CSS.slice(open + 1, close));
    i = CSS.indexOf(needle, close);
  }
  return out;
}

// ============================================================================
// WS106 (owner, 2026-12-05). Four reports, four causes.
//
// OWNER: "the solution is flaky and some songs stick when the song info it gone
// when playing in the normal player. 2. the slider doesn't work. 3. the skip
// buttons are flicking with the +- 15s buttons are clicked on. 4. there are a
// lot of album covers on p3 not showing up and when clicking on the grey note
// the album view doesn't open at all. why both source issues. are there so few
// album covers available, is the p3 service flaky, or do we have bugs."
//
// The answer to his question, measured: 100 real P3 songs from SR's own
// playlist history, run through this app's own matcher. 79 resolved before,
// 90 after. The remaining 10 are genuinely absent from iTunes (0 results) or
// are a different song. So: not few covers, not a flaky service -- bugs.
// ============================================================================

test('WS106 1: the grey note opens the album view', () => {
  // THE FAILURE THIS CATCHES: the placeholder built with `aria-hidden` and no
  // handler. The image branch beside it was tappable and this one was not, so
  // the grey note could never open anything -- a missing wire, not a design.
  const body = fnDecl('albumPlaceholder');
  assert.ok(/openAlbumView\(\)/.test(body),
    'the placeholder must open the album view, or a song with no cover has no '
    + 'way to show the channel image the resolver can already supply');
  assert.ok(/role: 'button'/.test(body),
    'the placeholder is now a control, so it must be announced as one');
  assert.ok(!/aria-hidden/.test(body),
    'a control that screen readers cannot see is not a control');
  // And BOTH call sites must use it -- the no-song branch and the song branch.
  // Counting is what makes this able to fail: asserting the helper exists once
  // would pass with one of the two branches still inert.
  const uses = (CODE.match(/albumPlaceholder\(\)/g) || []).length;
  assert.equal(uses, 3,
    'both cover branches must use the helper (1 definition + 2 call sites), '
    + 'or one of them is still an inert grey box');
  assert.ok(!/expand-img-placeholder', 'aria-hidden': 'true'/.test(CODE),
    'no inert placeholder may remain');
});

test('WS106 2: the title matcher tolerates spelling, not meaning', () => {
  // THE FAILURE THIS CATCHES: the four measured losses, each a spelling
  // difference the old comparison treated as a different title.
  const src = fnDecl('artworkTitleMatches');
  const m = new Function('return (' + src + ')')();
  // POSITIVE CANARY: the extracted function must actually run. A harness that
  // silently does nothing reports every case as a pass.
  assert.equal(m('Blue Moon', 'Blue Moon'), true, 'CANARY: the matcher must run');

  // The four measured losses. Each MUST now match.
  assert.equal(m('Bolero', 'Boléro'), true, 'an accent is not a different title');
  assert.equal(m('V.I.P', 'VIP'), true, 'dots are not a different title');
  assert.equal(m('Torparrock', 'Torpar-Rock'), true, 'a hyphen is not a different title');
  assert.equal(m('Illegal Hit (Joshua Idehen & Saturday, Monday Remake)', 'Illegal Hit (Edit)'),
    true, 'a version note in brackets is not part of the title');

  // THE PROPERTY THAT MUST NOT LOOSEN. WS102 exists because a stranger's cover
  // was shown under a real title. These must still be REJECTED.
  assert.equal(m('The Hag With The Money / The Orphan', "The Port Hole of the Kelp / Miss McLeod's"),
    false, 'a stranger\'s cover must still be rejected');
  assert.equal(m('Blue Moon', 'Blue Moon (Live)'), true,
    'a live version of the right song is still the right song');
  assert.equal(m('Jolene', 'Jolene (Live)'), true, 'same, for a second title');
  assert.equal(m('Hela Huset', 'Hela Huset (feat. X)'), true, 'a feature credit is not a title');

  // A title must match ITSELF. This is the property the first version of this
  // fix broke, and the existing WS102 guard caught it: stripping the bracket
  // from the result only made a bracketed title fail against itself.
  for (const t of [
    "Don't Think Twice, It's Alright (Live At The American Legion Post 82)",
    'Illegal Hit (Joshua Idehen & Saturday, Monday Remake)',
    'Song (feat. Someone)',
  ]) {
    assert.equal(m(t, t), true, `a title must match itself: "${t}"`);
  }
});

test('WS106 3: a ±15 s step does not rebuild the player', () => {
  // THE FAILURE THIS CATCHES: `renderPlayer()` at the end of seekBy(). It wipes
  // the player subtree, and the programme-skip buttons are built HIDDEN and
  // only reappear once the schedule resolves -- so every ±15 s press made them
  // vanish and come back. That is the flicker the owner reported.
  const body = fnDecl('seekBy');
  assert.ok(!/renderPlayer\(\);/.test(body),
    'seekBy must not rebuild the player -- that is the flicker');
  assert.ok(/paintModePill\(\);/.test(body),
    'the mode pill must still be repainted, because a step can cross the live '
    + 'edge and the pill is the surface that says so');
  // The seek itself must be untouched.
  assert.ok(/audioEl\.currentTime = target;/.test(body), 'the seek must remain');
  assert.ok(/updateSeekableState\(\);/.test(body),
    'the seekable state must still be refreshed');
  // And the pill painter must exist and write the same two things the build
  // does, or the pill drifts from the player's own idea of the position.
  const pill = fnDecl('paintModePill');
  assert.ok(/dvrOffsetLabel/.test(pill) && /'LIVE'/.test(pill),
    'the pill painter must write both states');
  assert.ok(/classList\.toggle\('behind'/.test(pill),
    'the pill painter must maintain the `behind` class too, not only the text');
});

test('WS106 4: a finger that strays does not end the slider drag', () => {
  // THE FAILURE THIS CATCHES: `pointerleave` calling endDrag(). The bar is
  // 22 px tall, so a real finger sliding sideways leaves it almost at once and
  // the drag was cut short -- the owner's "the slider doesn't work".
  const body = fnDecl('renderPlayer');
  const leave = body.slice(body.indexOf("bar.addEventListener('pointerleave'"));
  assert.ok(leave.length > 0, 'the pointerleave handler must still be findable');
  const handler = leave.slice(0, leave.indexOf('});') + 3);
  assert.ok(!/endDrag\(/.test(handler),
    'pointerleave must NOT end the drag -- a finger that strays off a 22 px bar '
    + 'is still dragging');
  // The safety net that pointerleave used to provide must still exist: a drag
  // that stops moving is force-released by the watchdog.
  assert.ok(/stuckGuard/.test(body) && /endDrag\(null\)/.test(body),
    'the stuck-drag watchdog must survive, or an iOS drag that never ends '
    + 'leaves the slider dead');
  // ---- THE REAL CAUSE, found by driving the gesture ----
  // A finger that dips DOWN before it slides LEFT was classified 'y' on its
  // first significant move and the drag was ABORTED. On a 22 px bar that is the
  // common case, and it is why the owner said the slider "doesn't work".
  // MEASURED: a 10 px dip then a slide now seeks (-7041 s); before, the dip
  // aborted it. A genuine vertical swipe still aborts and commits no seek.
  assert.ok(/if \(dx >= dy\) \{\s*\n\s*dragAxis = 'x';/.test(body),
    'a horizontal-dominant move must decide the axis as x');
  assert.ok(/dy > 24 && dy > dx \* 1\.5/.test(body),
    'only a CLEARLY vertical gesture may abort the drag -- a small dip must '
    + 'leave the axis undecided, not kill the seek');
  // The abort must still exist, or swipe-to-close stops working from the bar.
  // The abort must still exist, or swipe-to-close stops working from the bar.
  // Asserted on the BEHAVIOUR of the branch, not on a comment: the first
  // version of this line matched the words "Abort WITHOUT committing" in the
  // explanatory comment, which would have passed with the branch deleted.
  assert.ok(/dy > 24 && dy > dx \* 1\.5\) \{[\s\S]{0,400}?dragging = false;/.test(body),
    'the clearly-vertical branch must still abort the drag, or a swipe that '
    + 'starts on the bar seeks to the finger position instead of closing the '
    + 'player');
  // And the touch target must be bigger than the visible bar.
  const overlay = rules('.seek-bar::after');
  assert.equal(overlay.length, 1, 'the touch overlay must exist');
  assert.match(overlay[0], /top:\s*-12px/, 'the overlay must extend above the bar');
  assert.match(overlay[0], /bottom:\s*-12px/, 'and below it');
  assert.ok(!/background/.test(overlay[0]),
    'the overlay must be invisible -- it widens the target, it does not redraw '
    + 'the track');
});

test('WS106 5: the compact song line and the panel ask the SAME question', () => {
  // THE FAILURE THIS CATCHES: two expressions for "what is playing". The line
  // read the timeline directly; the panel read the resolver, which carries an
  // on-air fallback and a currency guard. When the timeline had no entry
  // covering the playhead the line went blank while the panel kept the song --
  // the owner's "some songs stick when the song info it gone".
  const body = fnDecl('paintNowPlaying');
  assert.ok(/resolvePlayheadMeta\(\)/.test(body),
    'the compact line must read the ONE resolver, so it cannot disagree with '
    + 'the panel');
  assert.ok(!/pickByPosition\(nowPlaying\.timeline, playheadWallMs\(\)\)/.test(body),
    'the compact line must not keep its own copy of the position rule');
  // The resolver must be called ONCE and reused, not twice.
  const calls = (body.match(/resolvePlayheadMeta\(\)/g) || []).length;
  assert.equal(calls, 1, 'the resolver must be called once and its result reused');
});

test('WS106 6: the seek repaint path asks the same question too', () => {
  // THE FAILURE THIS CATCHES: the THIRD copy of the rule. `resolveMetadataFor-
  // Position` decided "what is playing" with its own `pickByPosition` call AND
  // its own change-detection against `_srPaintedTitle`. MEASURED in the
  // browser: seeking back to 9 minutes into the window left the compact line
  // reading "Bolero" while the panel correctly read "Musikhjälpen / P3" --
  // because the timeline hit was empty, the comparison saw "nothing changed",
  // and the line was never repainted. That is the owner's "songs stick".
  //
  // Three copies of one rule is the AGENTS.md section 3 pattern, and this is
  // the one that was still live after the first two were unified.
  // Searched in APP_JS, not CODE: `stripComments` removes the very comment
  // this anchor is. (A guard that searches the comment-stripped source for a
  // comment finds nothing and reports a missing feature rather than a broken
  // extractor -- the trap AGENTS.md records.)
  const start = APP_JS.indexOf('// Song: the timeline entry containing the playhead.');
  assert.notEqual(start, -1, 'the seek repaint block must exist');
  const block = APP_JS.slice(start, start + 1600);
  assert.ok(/const head = resolvePlayheadMeta\(\);/.test(block),
    'the seek repaint must ask the ONE resolver, so it cannot disagree with '
    + 'the panel about what is playing');
  assert.ok(!/pickByPosition\(nowPlaying\.timeline, atMs\)/.test(block),
    'the seek repaint must not keep its own copy of the position rule');
  // The change-detection must track the value that is DISPLAYED. Comparing a
  // parallel value is what made the line stick.
  assert.ok(/const title = head && head\.song \? \(head\.song\.title \|\| ''\) : '';/.test(block),
    'the painted title must come from the resolver, not from a separate lookup');
});

// ============================================================================
// WS107 (owner, 2026-12-05): "build 57a09ef gives zero artcovers right now when
// looking at 10-15 items during 3 hours back in time so there is some real bug
// there."
//
// He was right, and there were TWO bugs, neither of them in the artwork code.
// ============================================================================

test('WS107 1: the seek path does not reference a variable it no longer has', () => {
  // THE FAILURE THIS CATCHES: WS106 replaced the seek path's own
  // `pickByPosition` lookup with the shared resolver and deleted the
  // `const hit = ...` line, but left the artwork code below reading `hit`. So
  // every call threw a ReferenceError at the first `hit` reference and the
  // cover lookup never ran -- zero covers for every historical song.
  //
  // WHY NO EXISTING TEST CAUGHT IT: the guards assert on SOURCE TEXT, and the
  // text still contained the resolver call they look for. A dangling identifier
  // is a RUNTIME error in a function no test executes. This guard is the
  // cheapest possible substitute: it asserts the identifier is not there.
  const start = APP_JS.indexOf('function resolveMetadataForPosition');
  const end = APP_JS.indexOf('async function resolveProgramTitle', start);
  assert.ok(start !== -1 && end > start, 'the seek path must exist');
  const body = APP_JS.slice(start, end);
  // Strip comments first: the explanatory note legitimately mentions `hit`.
  const live = stripComments(body);
  assert.ok(!/\bhit\b/.test(live),
    'the seek path must not reference `hit` -- it no longer exists there, and a '
    + 'dangling identifier throws before the cover lookup can run');
  assert.ok(/const song = head && head\.song \? head\.song : null;/.test(live),
    'the seek path must take the song from the resolver it already called');
});

test('WS107 2: the drag updates the DVR state, so the pill stops saying LIVE', () => {
  // THE FAILURE THIS CATCHES: `seekToWindowFraction` moved `currentTime` and
  // nothing else. MEASURED: after a drag to 19 minutes behind live the pill
  // still read "LIVE", so `resolvePlayheadMeta()` took the live-edge branch and
  // asked for the ON-AIR song's cover at a playhead 19 minutes away from it.
  // That is the second half of "zero artcovers when looking back".
  const body = fnDecl('seekToWindowFraction');
  assert.ok(/updateSeekableState\(\);/.test(body),
    'the drag must recompute atLiveEdge / distanceFromLiveEdge, or every '
    + 'surface that reads them describes the wrong moment');
  assert.ok(/paintModePill\(\);/.test(body),
    'the pill must be repainted, because it is the surface that says where the '
    + 'playhead is');
  // It must NOT rebuild the player: WS106 removed exactly that from seekBy().
  assert.ok(!/renderPlayer\(\);/.test(body),
    'the drag must not rebuild the player -- updateSeekableState() already '
    + 're-renders when the DVR state genuinely flips');
});

test('WS107 3: the timeline is filled from SR\'s published day playlist', () => {
  // THE FAILURE THIS CATCHES: the timeline was built ONLY from the 45 s poll,
  // so it held a few minutes of listening. MEASURED: driving 12 positions
  // across the 3 h DVR window, 10 of 12 had NO TITLE AT ALL -- there was no
  // song to look a cover up for. The covers were never the problem.
  //
  // MEASURED on P3: one request to getplaylistbychannelid returns 100 songs
  // spanning 12.1 hours, which covers the whole 3 h window.
  const body = fnDecl('fetchDayPlaylist');
  assert.ok(/getplaylistbychannelid/.test(body),
    'the day playlist is the only source that describes the PAST; `rightnow` '
    + 'only ever describes now');
  assert.ok(/size=100/.test(body), 'one page covers the whole DVR window');
  assert.ok(/localDateStr\(\)/.test(body),
    'the date must be the LOCAL day, or after local midnight the request asks '
    + 'for yesterday');
  // It must merge through the SAME dedupe rule as the poll, or the two sources
  // double up and `pickByPosition` sees duplicates.
  assert.ok(/nowPlaying\.timeline\.some\(\(e\) => e\.startMs === startMs\)/.test(body),
    'entries must be deduped by start time, exactly as the poll does');
  // And it must be reachable: a fetch nobody calls is the WS21/WS26 defect.
  assert.ok(/fetchDayPlaylist\(cur\.id, seq\)/.test(CODE),
    'the day fetch must be CALLED from the poll, or it is dead code');
  // The cap must be large enough to hold a day, or the merge is pointless.
  const cap = /const NOW_PLAYING_TIMELINE_MAX = (\d+);/.exec(CODE);
  assert.ok(cap && Number(cap[1]) >= 200,
    'the timeline cap must hold a day of songs, not a few minutes');
});

// ============================================================================
// WS108 (owner, 2026-12-05): "the slider is not working in the full album mode.
// it is stale where the album view is opening in time. no movements at all."
// And: "the timing of the sound and the song time stamps is off on p3."
// ============================================================================

test('WS108 1: the album view slider is live AND forwards to the real bar', () => {
  // THE FAILURE THIS CATCHES: WS104 marked the mirrored bar `pointer-events:
  // none` and called it a mirror. The owner reported "no movements at all" --
  // and he was right: a control that looks live and refuses input is worse than
  // no control.
  //
  // The second half is the staleness: `cloneNode(true)` copies the fill width
  // and thumb position AT THAT INSTANT, and nothing updated them, so the
  // picture froze at the moment the view opened.
  const body = fnDecl('openAlbumView');
  assert.ok(/realBar\.dispatchEvent\(ev\)/.test(body),
    'the clone must FORWARD its pointer events to the real bar, so there is '
    + 'still exactly one implementation of the drag gesture');
  // NOT a bare `syncSeekClone()` match: that is satisfied by the call inside
  // `mirrorControls()`, so removing the call from `paint()` still passed. The
  // requirement is that the PAINT re-syncs, because a paint is what follows a
  // `timeupdate` -- which is the case the owner reported as stale.
  const paintStart = body.indexOf('const paint = () => {');
  assert.notEqual(paintStart, -1, 'the paint function must exist');
  const paintBody = body.slice(paintStart, body.indexOf('const close = () => {'));
  assert.ok(/syncSeekClone\(\);/.test(paintBody),
    'the PAINT must re-sync the clone, or the mirror freezes at the moment the '
    + 'view opened -- the owner\'s "stale where the album view is opening in time"');
  // The sync must read the REAL bar's inline styles, which is what its own
  // paint() writes -- one source of truth, copied.
  const sync = fnDecl('syncSeekClone');
  assert.ok(/seek-fill/.test(sync) && /seek-thumb/.test(sync),
    'the sync must copy both the fill and the thumb');
  assert.ok(/\.style\.width/.test(sync) && /\.style\.left/.test(sync),
    'the sync must copy the real bar\'s inline styles, not recompute a position');
  // And the CSS must let the pointer through.
  const seek = rules('.album-view-controls .album-view-seek');
  assert.equal(seek.length, 1, 'the mirrored seek bar must be marked');
  assert.match(seek[0], /pointer-events:\s*auto/,
    'the mirrored bar must accept a drag');
});

test('WS108 2: the pill does not claim LIVE while the stream is behind', () => {
  // THE FAILURE THIS CATCHES: `atLiveEdge` compared the playhead to the
  // BUFFERED edge only. MEASURED: on P3 that edge sits ~24 s behind the wall
  // clock (SR's own published song timestamps confirm it), so a playhead parked
  // on it is already ~24 s late -- and calling that LIVE made the panel show the
  // on-air song ~24 s before the owner heard it. That is his "the timing of the
  // sound and the song time stamps is off".
  const dvr = fnDecl('updateSeekableState');
  assert.ok(/LIVE_EDGE_TOLERANCE_S \+ STREAM_EDGE_DELAY_S/.test(dvr),
    'the classification must account for the stream\'s own delay, or LIVE means '
    + '"at the end of the buffer" rather than "hearing the live edge"');
  // The delay must be a NAMED, MEASURED constant -- not a literal in the
  // comparison, and not a number chosen to make a report go away.
  const decl = /const STREAM_EDGE_DELAY_S = (\d+);/.exec(CODE);
  assert.ok(decl, 'the stream delay must be a named constant');
  assert.ok(Number(decl[1]) >= 10 && Number(decl[1]) <= 60,
    'the delay must be in the measured range (15-25 s), not an arbitrary value');
  // It must NOT be applied to any timestamp: nothing is shifted, only the claim
  // is made honest.
  assert.ok(!/playheadWallMs[\s\S]{0,200}STREAM_EDGE_DELAY_S/.test(CODE),
    'the delay must not be added to the playhead arithmetic -- it widens the '
    + 'LIVE window, it does not move the playhead');
});

// ============================================================================
// WS109 (owner, 2026-12-05): "the programme skip buttons on the album view
// disappeared when i had clicked multiple times on the +15 s button."
// And: "the album cover ... shows randomly ... i can't be sure found artcovers
// are shown at all times."
// ============================================================================

test('WS109 1: the transport row never changes shape', () => {
  // THE FAILURE THIS CATCHES: pressing +15 s repeatedly walks the playhead to
  // the live edge, and the `display: 'none'` branch then REMOVED the forward
  // programme-skip button. `syncNext` runs on every `timeupdate`, so the row
  // changed shape under the owner's finger.
  //
  // MEASURED before the fix: 1 of 2 skip buttons visible, and the forward one
  // flickering as the playhead drifted.
  const body = fnDecl('renderPlayer');
  const skip = body.slice(body.indexOf('const syncNext = () => {'));
  assert.ok(skip.length > 0, 'syncNext must exist');
  assert.ok(!/nextProgramBtn\.style\.display = 'none'/.test(skip),
    'the forward button must never be removed from the row -- that is the '
    + 'regression the owner reported');
  assert.ok(/nextProgramBtn\.disabled = true/.test(skip),
    'it must be DISABLED when it has no action, so it still does nothing');
  // Scoped to the goLive branch: `disabled = false` also appears in the
  // programme branch, so a function-wide check passed when the mutation
  // removed it from the branch that actually needs it.
  const goLiveBranch = skip.slice(skip.indexOf("goLive._srMode = 'direct'"),
    skip.indexOf('} else {', skip.indexOf("goLive._srMode = 'direct'")));
  assert.ok(goLiveBranch.length > 0, 'the goLive branch must exist');
  assert.ok(/nextProgramBtn\.disabled = false/.test(goLiveBranch),
    'the forward button must be RE-ENABLED in the goLive branch, or it stays '
    + 'dead after the playhead leaves the live edge');
  // The backward button must be present from the start, not revealed later.
  // Asserted on the CONSTRUCTION, not on the whole function: a mutation that
  // merely moved the reveal line still passed the function-wide check.
  const prevDecl = body.slice(body.indexOf('const prevProgramBtn = isDvr'),
    body.indexOf('const playPause = el('));
  assert.ok(prevDecl.length > 0, 'the backward button declaration must exist');
  // Asserted POSITIVELY: the declaration must not carry a `style` at all, and
  // the reveal must be unconditional. A negative check for `display:'none'`
  // passed when the mutation simply DELETED the style line, which is the same
  // defect by another route.
  assert.ok(!/style:/.test(prevDecl),
    'the backward button must not be BUILT with an inline style, or the row '
    + 'gains a button once the schedule resolves');
  assert.ok(/prevProgramBtn\.style\.display = '';\s*\n\s*if \(prevEvAtBind\)/.test(body),
    'the reveal must be UNCONDITIONAL, before the prevEvAtBind check');
  assert.ok(/prevProgramBtn\.disabled = true/.test(body),
    'it must be disabled when there is no preceding programme');

  // ---- THE FORWARD BUTTON, SAME DEFECT, FOUND IN THE BROWSER ----
  // MEASURED after the first version of this fix: pressing +15 s to the live
  // edge still left the forward button at `display: none`, because it was
  // BUILT hidden and `syncNext` -- the only thing that reveals it -- was
  // called only when `prevEvAtBind` was truthy. On a channel with no preceding
  // programme it therefore never ran, and the row was missing the button for
  // the whole session. The source-text guard above passed throughout.
  const nextDecl = body.slice(body.indexOf('const nextProgramBtn = isDvr'),
    body.indexOf('const fwdBtn = el('));
  assert.ok(nextDecl.length > 0, 'the forward button declaration must exist');
  assert.ok(!/style:/.test(nextDecl),
    'the forward button must not be BUILT with an inline style, or it stays '
    + 'hidden on any channel where syncNext is never called');
  assert.ok(/disabled: true/.test(nextDecl),
    'and it must start DISABLED, so it cannot be pressed before it has an action');
  // The unconditional first run. `if (prevEvAtBind) syncNext();` is the exact
  // shape that left the button dead.
  assert.ok(!/if \(prevEvAtBind\) syncNext\(\);/.test(body),
    'syncNext must run unconditionally once, or the forward button has no '
    + 'state on a channel with no preceding programme');
  // Anchored on CODE, not on a comment: `fnDecl` returns the comment-stripped
  // source, so a comment-anchored pattern can never match.
  assert.ok(/\bsyncNext\(\);\s*metaDiagCountAdd\('timeupdate'\)/.test(body),
    'syncNext must be called once before the timeupdate listener is attached');
});

test('WS109 2: the day playlist is retried, not attempted once', () => {
  // THE FAILURE THIS CATCHES: the cache was set BEFORE the await, so a single
  // attempt that was SUPERSEDED (the seq guard fires on every channel tap and
  // every seek) or that FAILED marked the day as done forever. The timeline
  // then stayed empty for the session, every historical position resolved no
  // song, and no cover could be looked up -- the owner's "found covers are not
  // shown at all times".
  //
  // MEASURED: after a reload the request IS made; on a later channel tap it is
  // NOT, because the first attempt had poisoned the cache.
  const body = fnDecl('fetchDayPlaylist');
  // ---- WS110 SUPERSEDES THE LITERAL EXPRESSIONS, NOT THE PROPERTY ----
  // WS110 made this function fetch a LIST of days (today, plus yesterday when
  // the DVR window crosses midnight), so the key is now built per day and the
  // old `set(key, true)` / `add(key)` / `delete(key)` literals no longer
  // appear. The property is unchanged and is asserted on the SHAPE instead:
  // the success marker must still come after the supersede check, and the
  // in-flight guard must still be released on every path.
  const cacheSet = body.indexOf('dayPlaylistCache.set(');
  const seqCheck = body.indexOf('if (seq !== nowPlayingSeq) return;');
  assert.ok(cacheSet > seqCheck && seqCheck !== -1,
    'the day must be marked fetched only AFTER the response is accepted, or a '
    + 'superseded attempt blocks every retry');
  // A separate in-flight guard, released on every path.
  assert.ok(/dayPlaylistInFlight\.add\(/.test(body),
    'a second poll must not race the same request');
  assert.ok(/finally\s*\{[\s\S]{0,600}?dayPlaylistInFlight\.delete\(/.test(body),
    'the in-flight guard must be released in `finally`, or one failure wedges '
    + 'the key and the day is never fetched');
  // WS110: EVERY pending day is released, not just the first. Releasing one
  // would wedge yesterday for the rest of the session -- the same defect one
  // level down.
  assert.ok(/for \(const d of pending\) dayPlaylistInFlight\.delete\(/.test(body),
    'every pending day must be released, not only the first');
});

test('WS110: the day playlist covers YESTERDAY when the DVR window crosses midnight', () => {
  // THE FAILURE THIS CATCHES, and the owner found it, not me.
  // OWNER: "i don't think it is degrading. it is likely you who have not
  // checked how the api handles midnight cet time in to a new date. you need
  // to handle the current date and yesterday smoothly."
  //
  // MEASURED at 00:39 CET: the DVR window ran 21:15 (Dec 5) -> 00:39 (Dec 6),
  // 204 minutes of which 165 are YESTERDAY. The function asked for
  // `localDateStr()` -- today only -- so it fetched the 39 minutes after
  // midnight and nothing else. Every position before midnight resolved no
  // song, and therefore no cover. That is the owner's "covers show randomly".
  //
  // The user-visible failure if this regresses: scrub back before midnight and
  // the panel goes blank, with no cover, for the whole first three hours of
  // every day.
  const body = fnDecl('fetchDayPlaylist');
  assert.ok(/localDateStrOffset\(1\)/.test(body),
    'yesterday must be requested, or every position before midnight resolves '
    + 'no song and no cover');
  assert.ok(/dvrWindowCrossesMidnight\(\)/.test(body),
    'yesterday must be requested CONDITIONALLY, so the daytime path still '
    + 'costs exactly one request');
  // The predicate itself must compare the window START to now, not the clock.
  const pred = fnDecl('dvrWindowCrossesMidnight');
  assert.ok(/seekableEnd/.test(pred),
    'the predicate must read the real DVR window, not the wall clock alone');
  assert.ok(/getDate\(\) !== now\.getDate\(\)/.test(pred),
    'it must compare the window start day against today');
  // Both days merge through the SAME dedupe rule, so a song cannot appear
  // twice just because two day-responses carried it.
  assert.ok(/nowPlaying\.timeline\.some\(\(e\) => e\.startMs === startMs\)/.test(body),
    'the two days must dedupe by start time, or a song near midnight is '
    + 'pushed twice and the timeline gains a duplicate');
});

test('WS110 2: the midnight gate is REACHABLE, not merely correct', () => {
  // THE FAILURE THIS CATCHES, and it is the WS21/WS26 trap a third time.
  // `dvrWindowCrossesMidnight()` reads `seekableEnd`. On the play path that
  // value is STILL NULL when the poll first runs: `renderPlayer` does not call
  // `updateSeekableState()` and no `timeupdate` has fired yet. So the
  // predicate answered "no" and yesterday was never requested.
  //
  // MEASURED in the browser after the first version of this fix: only
  // `date=2026-12-06` was fetched, while the DVR window ran from 21:39 on
  // Dec 5. The fix was correct and never executed.
  //
  // A test that only asserts the predicate EXISTS passes in exactly that
  // state. This one asserts the CALL SITE that runs once the window is known.
  const upd = fnDecl('updateSeekableState');
  assert.ok(/fetchDayPlaylist\(/.test(upd),
    'the day fetch must be re-run from updateSeekableState, or the midnight '
    + 'gate reads a null window and yesterday is never requested');
  // And it must sit inside the same once-per-(channel,date) guard as the
  // schedule re-evaluation, or a 4 Hz listener refetches four times a second.
  const gateIdx = upd.indexOf('lastWindowGateKey !== key');
  const callIdx = upd.indexOf('fetchDayPlaylist(');
  assert.ok(gateIdx !== -1 && callIdx > gateIdx,
    'the refetch must be inside the lastWindowGateKey guard, not on every tick');
});

// ============================================================================
// WS111 (owner, 2026-12-06): "implement the musicbrainz as a fallback only"
// ============================================================================

test('WS111 1: MusicBrainz runs ONLY after iTunes has missed', () => {
  // THE FAILURE THIS CATCHES: a fallback that runs first, or in parallel, or
  // that replaces an iTunes hit. The owner said "fallback only" and that is a
  // behavioural requirement, not a preference: iTunes is faster, has better
  // pop coverage, and is already measured at 90/100 on P3.
  const body = fnDecl('refreshNowPlayingArtwork');
  const mbCall = body.indexOf('lookupMusicBrainzCover(');
  assert.notEqual(mbCall, -1, 'the fallback must be called');
  // It must sit inside a guard on `big` being empty.
  const before = body.slice(0, mbCall);
  const guard = before.lastIndexOf('if (!big');
  assert.notEqual(guard, -1,
    'the fallback must be guarded by `if (!big`, or it runs even when iTunes '
    + 'already found the cover');
  // And the iTunes loop must come BEFORE it.
  const itunes = body.indexOf('itunes.apple.com');
  assert.ok(itunes !== -1 && itunes < mbCall,
    'iTunes must be tried first; the fallback is a fallback');
  // Episodes are excluded: a podcast track list is already covered by iTunes
  // at 73%, and MusicBrainz's pop coverage is weaker.
  assert.ok(/kind !== 'episode'/.test(before.slice(guard)),
    'the fallback must be skipped for episodes');
});

test('WS111 2: the MusicBrainz request carries a User-Agent', () => {
  // THE FAILURE THIS CATCHES, and it is the one that made the first version
  // silently useless. MEASURED: without a User-Agent MusicBrainz answers
  // **403** for every query; with one it answers 200. A 403 is not "not
  // found", so the fallback looked correct in the code and never worked.
  const body = fnDecl('mbFetchJson');
  assert.ok(/User-Agent/.test(body),
    'the request must send a User-Agent, or MusicBrainz answers 403 and the '
    + 'fallback silently never works');
  assert.ok(/MB_USER_AGENT/.test(body),
    'the User-Agent must be the named constant, not an inline literal');
  const decl = CODE.slice(CODE.indexOf('const MB_USER_AGENT'), CODE.indexOf('const MB_USER_AGENT') + 200);
  assert.ok(/MinRadio/.test(decl) && /https?:\/\//.test(decl),
    'MusicBrainz terms require the UA to identify the app AND give a contact URL');
});

test('WS111 3: MusicBrainz calls are serialised with a minimum gap', () => {
  // THE FAILURE THIS CATCHES: firing the fallback in parallel. MEASURED:
  // four back-to-back requests returned 503, 503, 503, 200. A fallback that
  // fires 503s is worse than none -- it spends the user's time and returns
  // nothing.
  const body = fnDecl('mbEnqueue');
  // Asserted POSITIVELY on the chaining expression. A bare `/mbQueueTail/`
  // check passed when the mutation replaced the chain with
  // `Promise.resolve().then(...)` -- the identifier still appeared in the
  // assignment below it, so the guard could not fail.
  assert.ok(/const run = mbQueueTail\.then\(/.test(body),
    'calls must be CHAINED behind the queue tail, not fired in parallel');
  assert.ok(/MB_MIN_GAP_MS/.test(body),
    'the queue must enforce a minimum gap between requests');
  assert.ok(/mbQueueTail = run\.catch/.test(body),
    'the queue tail must swallow rejections, or one failure wedges every '
    + 'later lookup for the session');
  const gap = CODE.slice(CODE.indexOf('const MB_MIN_GAP_MS'), CODE.indexOf('const MB_MIN_GAP_MS') + 60);
  const ms = Number((/=\s*(\d+)/.exec(gap) || [])[1]);
  assert.ok(ms >= 1000,
    'the gap must be at least 1 s; measured 503s at 1.1 s, so it is 1.6 s');
});

test('WS111 4: a 503 is retried, not treated as "no cover"', () => {
  // THE FAILURE THIS CATCHES: giving up on the first 503. MEASURED: the
  // limiter is intermittent -- the same query returned 503 then 200 two and a
  // half seconds later. Treating 503 as a miss would report "no cover exists"
  // when the truth is "we asked too fast".
  const body = fnDecl('mbFetchJson');
  // Asserted on the RETURN VALUE, not on the comparison. A mutation that kept
  // `r.status === 503` but returned `{ json: null }` still passed a check for
  // the comparison alone -- the retry was gone and the guard could not see it.
  assert.ok(/if \(r\.status === 503\) return \{ retry: true \};/.test(body),
    '503 must set the retry flag, not be reported as a miss');
  assert.ok(/MB_RETRY_AFTER_MS/.test(body),
    'the retry must wait before trying again');
  assert.ok(/if \(!first\.retry\) return first\.json;/.test(body),
    'a non-503 result must be returned without a second request');
  assert.ok(/const second = await attempt\(\);/.test(body),
    'the request must actually be attempted a second time');
});

test('WS111 5: the cover is taken from a release that HAS one', () => {
  // THE FAILURE THIS CATCHES: trusting the first release. MEASURED: a release
  // with no cover answers 404, and the first release is often a single with no
  // artwork. The list must be walked.
  const body = fnDecl('lookupMusicBrainzCover');
  assert.ok(/for \(const rel of \(rec\.releases \|\| \[\]\)\.slice\(0, 3\)\)/.test(body),
    'the release list must be walked, not just the first entry');
  assert.ok(/head\.ok/.test(body),
    'a release must be checked for a cover before its URL is used');
  // The SAME title rule iTunes uses, so the two sources cannot disagree.
  assert.ok(/artworkTitleMatches\(song\.title, x\.title\)/.test(body),
    'the fallback must use the same title matcher as iTunes');
  assert.ok(/x\.score >= 90/.test(body),
    'a low-confidence MusicBrainz match must be rejected');
});
