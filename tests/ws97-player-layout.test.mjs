import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * Every declaration block whose selector list is EXACTLY `selector`.
 *
 * Deliberately returns an ARRAY: this stylesheet has genuinely carried the same
 * selector twice, and a helper that silently answered from the first match has
 * cost a workstream before. A caller that needs one rule must assert the count.
 */
function rules(selector) {
  const src = stripComments(STYLES_RAW);
  const out = [];
  const needle = `\n${selector} {`;
  let i = src.indexOf(needle);
  while (i !== -1) {
    const open = src.indexOf('{', i);
    const close = src.indexOf('}', open);
    if (open === -1 || close === -1) break;
    out.push(src.slice(open + 1, close));
    i = src.indexOf(needle, close);
  }
  return out;
}

// ---------------------------------------------------------------------------
// WS97 — the owner's player redesign, 2026-12-05
// ---------------------------------------------------------------------------
//
// OWNER, verbatim:
//   "go for 44 px. move the close botton top right and make the spotify and
//    youtube buttons 36 px. remove the chevron and move the codec pill to the
//    right. all on both radio channels and podcasts."
//
// Every assertion below names the user-visible failure it guards. The suite for
// this repo asserts on SOURCE TEXT, so it can prove a declaration exists; it
// cannot prove the screen looks right. AGENTS.md section 2 is the reason each
// test says which gesture would break.

test('WS97 1: five transport marks are 44px and fit the 390px row', () => {
  // THE FAILURE THIS CATCHES: the owner asked for bigger buttons. A silent
  // revert to 36 would restore the small targets they complained about, and a
  // silent step past 44 would clip the fifth button off the right edge.
  const step = rules('.dvr-step-btn');
  const prog = rules('.dvr-program-btn');
  assert.equal(step.length, 1, '.dvr-step-btn must have exactly one rule');
  assert.equal(prog.length, 1, '.dvr-program-btn must have exactly one rule');
  assert.match(step[0], /width:\s*44px/, 'step buttons must be 44px wide (owner: "go for 44 px")');
  assert.match(step[0], /height:\s*44px/, 'step buttons must be 44px tall');
  assert.match(prog[0], /width:\s*44px/, 'programme-skip buttons must match the step buttons at 44px');

  // The RING is the tap target (WS78), so it must be the full 44 and not a
  // smaller decoration inside it.
  const stepRing = rules('.dvr-step-btn::before');
  assert.equal(stepRing.length, 1, 'the step ring must have exactly one rule');
  assert.match(stepRing[0], /width:\s*44px/, 'the step ring must span the 44px button');
  const ringOffset = stepRing[0].match(/margin:\s*-(\d+)px 0 0 -(\d+)px/);
  assert.ok(ringOffset, 'the step ring must be centred by an explicit offset');
  assert.equal(Number(ringOffset[1]), 22,
    'a 44px ring is centred on a 44px button by exactly 22px; anything else is '
    + 'the optical misalignment the owner has reported before');
  assert.equal(ringOffset[1], ringOffset[2],
    'the ring offset must be equal on both axes or the circle sits off-centre');

  // FIT. 5 marks + 4 gaps must fit the 302px the row leaves at 390px.
  const controls = rules('.player-controls');
  assert.equal(controls.length, 1, '.player-controls must have exactly one rule');
  const gap = Number((controls[0].match(/gap:\s*(\d+)px/) || [])[1]);
  assert.ok(Number.isFinite(gap), '.player-controls must declare an explicit gap');
  const needed = (5 * 44) + (4 * gap);
  assert.ok(needed <= 302,
    `5x44px + 4x${gap}px = ${needed}px must fit the 302px available at 390px `
    + '(measured in the driven DOM: 358px row - 44px thumb - 12px row gap)');
});

test('WS97 2 (RESTATED WS100): the chevron is back and the panel has TWO openers', () => {
  // THE FAILURE THIS CATCHES, and it is the expensive one: the control is
  // removed and the panel becomes unreachable, so the description preview, the
  // episode card and the artwork are all dead. This is AGENTS.md 7a -- a
  // removal must be paired with a proven surviving path.
  //
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05 ----------------------
  // WHAT IT USED TO SAY: no `.player-expand-btn` and no `expandBtn` may remain
  // in app.js, and no `.player-expand-btn` rule may remain in styles.css.
  //
  // WHY IT CHANGED: the owner asked for the chevron back -- "bring back the
  // chevron for opening and closing the extended player". The property this
  // test exists for is REACHABILITY, and it is now asserted at least as
  // strongly: the chevron must exist in BOTH layers (a button with no rule
  // silently stops being sized; a rule with no button is dead CSS), it must
  // carry a handler that actually toggles the panel, AND the swipe must still
  // work. Two openers, both proven.
  const code = stripComments(APP_JS);
  assert.ok(code.includes('player-expand-btn'),
    'the chevron must exist in app.js again (WS100)');
  assert.ok(code.includes('expandBtn'),
    'the expandBtn variable must exist again (WS100)');
  assert.ok(/player-expand-btn/.test(stripComments(STYLES_RAW)),
    'the chevron must have a live rule in styles.css -- a button with no rule '
    + 'silently stops being sized');
  const chevDecl = code.slice(
    code.indexOf("const expandBtn = el('button', {"),
    code.indexOf('});', code.indexOf("const expandBtn = el('button', {")) + 3,
  );
  assert.ok(chevDecl.length > 0, 'the chevron must still be built');
  assert.match(chevDecl, /expandPanelToggle\(\)/,
    'the chevron must actually toggle the panel -- a button that looks right and '
    + 'does nothing is the failure this guards');
  assert.match(chevDecl, /setExpandManual\(true\)/,
    'a tap is MANUAL intent, exactly like the swipe; without it the next song '
    + 'repaint auto-folds a panel the owner just opened');

  // Opener 1: the swipe. It must set manual intent AND call the builder -- the
  // two halves are separate, and only calling one leaves the panel folded by
  // the auto-fold on the next paint.
  const gesture = code.match(/onExpand:\s*\(\)\s*=>\s*\{([\s\S]{0,200}?)\}/);
  assert.ok(gesture, 'the swipe-up gesture must still exist');
  assert.match(gesture[1], /setExpandManual\(true\)/,
    'a swipe is MANUAL intent; without it the auto-fold re-closes the panel');
  assert.match(gesture[1], /expandPanelToggle\(\)/,
    'the gesture must actually toggle the panel, not only record intent');

  // Opener 2: the description preview / episode card, which is now the visible
  // affordance for the panel.
  assert.ok(/openNowPlayingInfoCard/.test(code),
    'the info card opener must survive; it is what reaches the description');
  assert.ok(code.includes("classList.toggle('expand-open', open)"),
    'setExpandOpen must write the open state onto the player, which is the only '
    + 'observable hook left now that aria-expanded is gone');
});

test('WS97 3: the close button is the top-right control and keeps its handler', () => {
  // THE FAILURE THIS CATCHES: moving a button is where a handler is dropped. It
  // would still look right and do nothing, and the owner closes the player with
  // it.
  const code = stripComments(APP_JS);
  const closeDecl = code.slice(
    code.indexOf("const closeBtn = el('button', {"),
    code.indexOf("});", code.indexOf("const closeBtn = el('button', {")) + 3,
  );
  assert.ok(closeDecl.length > 0, 'the close button must still be built');
  assert.match(closeDecl, /'aria-label': 'Stäng spelaren'/,
    'the close button must keep its accessible name');
  assert.match(closeDecl, /onclick: stopAndClosePlayer/,
    'the close button must keep its handler');

  // It must be the LAST child of the header, which is what "top right" means in
  // a single flex line.
  const header = code.slice(
    code.indexOf('const headerLine = el('),
    code.indexOf('$player.appendChild(headerLine);'),
  );
  assert.ok(header.length > 0, 'the header must still be built');
  assert.match(header, /,\s*closeBtn\s*\)\s*;/,
    'closeBtn must be appended LAST so it holds the top-right corner');
});

test('WS97 4: the codec pill lives in the header and is pushed right', () => {
  // THE FAILURE THIS CATCHES: the pill is the only piece of the old meta column
  // that survives. Left in the row it takes transport width; left un-pushed it
  // collides with the programme name. It must be a non-shrinking flex item that
  // carries the auto-margin the deleted chevron used to provide.
  const pill = rules('.player-quality');
  assert.equal(pill.length, 1, '.player-quality must have exactly one rule');
  assert.match(pill[0], /flex:\s*none/,
    'the pill must not shrink -- a long programme name would deform it');
  assert.match(pill[0], /display:\s*inline-block/,
    'the pill must stay an inline-block box so it keeps its pill shape');
  assert.ok(!/display:\s*block/.test(pill[0]),
    'the WS16 display:block row-2 declaration described a row that no longer '
    + 'exists; it must not linger');

  // ---- CORRECTED (AGENTS.md 7b), owner 2026-12-05, with the mock-up ----
  // WHAT IT SAID AN HOUR AGO: the chevron takes the auto-margin and the pill
  // gives it up.
  //
  // WHY IT CHANGED: the owner's mock-up reads "Fun! MP3 <chevron> <close>" --
  // the pill is LEFT of the chevron, so the pill is the first member of the
  // right-hand group and it keeps the auto-margin. The pill still moves left
  // (the chevron takes the slot it used to hold against the close), which is
  // the actual instruction; which side of the pill the chevron sits on was
  // never specified and I got it backwards.
  const scoped = rules('.player-header .player-quality');
  assert.equal(scoped.length, 1,
    'the header-scoped pill rule must exist exactly once -- it carries the '
    + 'right-hand push');
  assert.match(scoped[0], /margin-left:\s*auto/,
    'the pill must be pushed to the right edge of the header -- it is the first '
    + 'member of the right-hand group, left of the chevron');
  const chevScoped = rules('.player-header .player-expand-btn');
  assert.ok(chevScoped.length >= 1,
    'the header-scoped chevron rule must exist (WS100)');
  assert.ok(!chevScoped.some((r) => /margin-left:\s*auto/.test(r)),
    'the chevron must NOT carry the auto-margin -- it sits between the pill and '
    + 'the close, so an auto margin on it would strand the pill');

  // The pill must be built in the header, not in the transport row.
  const code = stripComments(APP_JS);
  const header = code.slice(
    code.indexOf('const headerLine = el('),
    code.indexOf('$player.appendChild(headerLine);'),
  );
  assert.match(header, /\bquality\b/, 'the pill must be a header child');
});

test('WS97 5: the transport row is transport-only and spreads to the edges', () => {
  // THE FAILURE THIS CATCHES: the meta column left the row, so the controls are
  // `flex: none` and would pack to the LEFT, leaving the row visibly off-centre
  // against the thumb and the frame above it. Measured in the driven DOM: the
  // five marks were 268px inside 302px of space.
  const code = stripComments(APP_JS);
  // The transport row is built with exactly two children: the thumb and the
  // controls. A third node would be the deleted meta column coming back.
  const rowBuild = code.match(/el\('div',\s*\{\s*class:\s*'player-row'\s*\}\s*,([^)]*)\)/);
  assert.ok(rowBuild, 'the transport row builder must exist');
  const kids = rowBuild[1].split(',').map((x) => x.trim()).filter(Boolean);
  assert.deepEqual(kids, ['thumb', 'controls'],
    'the transport row must hold ONLY the thumb and the controls (WS97); got '
    + kids.join(' + '));

  const row = rules('.player-row');
  assert.equal(row.length, 1, '.player-row must have exactly one rule');
  assert.match(row[0], /justify-content:\s*space-between/,
    'the transport group must be spread to the right edge, or it hugs the thumb');

  // The MINIMISED bar still builds .player-meta, so its rules must survive.
  // Deleting them would break the bar while the suite stayed green on the full
  // player -- the two halves share these classes.
  assert.ok(code.includes("class: 'player-meta'"),
    'the minimised bar still builds .player-meta, so the class must survive');
  assert.ok(rules('.player-meta').length >= 1,
    'the .player-meta CSS must survive for the minimised bar');
});

test('WS97 6: the song links are a 36px column, Spotify under YouTube', () => {
  // THE FAILURE THIS CATCHES: the pair is what the owner stacked to win text
  // width. A revert to a row costs 76px instead of 36 and pushes the
  // description out. And a box smaller than 36 would shrink the glyph the owner
  // asked to enlarge.
  const links = rules('.song-links');
  assert.equal(links.length, 1, '.song-links must have exactly one rule');
  assert.match(links[0], /flex-direction:\s*column/,
    'Spotify must sit UNDER YouTube -- that is the whole point of the stack');
  assert.match(links[0], /align-items:\s*center/,
    'a stacked pair is centred as a unit');
  assert.match(links[0], /margin-left:\s*auto/,
    'the pair must stay pinned to the right edge, which IS the E2 mechanism');
  assert.ok(!/padding-left/.test(links[0]),
    'a column must not reserve horizontal chrome; the 11px floor was for the row');

  // The provider ORDER is what the owner described by name.
  const code = stripComments(APP_JS);
  // The builder is an arrow-function const nested in renderSongView, so slice
  // from where `song-links` is created back to its enclosing function head.
  const anchor = code.indexOf("el('div', { class: 'song-links' }");
  assert.ok(anchor !== -1, 'the song-links container must still be built');
  const builder = code.slice(anchor, code.indexOf('};', anchor));
  const spotifyAt = builder.indexOf('spotify ?');
  const youtubeAt = builder.indexOf('youTube ?');
  assert.ok(spotifyAt !== -1 && youtubeAt !== -1,
    'both providers must still be built');
  assert.ok(spotifyAt > youtubeAt,
    'Spotify must be appended AFTER YouTube so it renders BELOW it');

  // 36px: 24px glyph + 6px padding, the same 2/3 glyph-to-box ratio as the
  // ringed transport marks.
  const link = rules('.song-link');
  assert.equal(link.length, 1, '.song-link must have exactly one rule');
  const pad = Number((link[0].match(/padding:\s*(\d+)px/) || [])[1]);
  assert.equal(pad, 6,
    'a 24px glyph with 6px padding is the 36px box the owner asked for');
});

test('WS97 7: the sleep button is back in the flex flow, with no pixel nudge', () => {
  // THE FAILURE THIS CATCHES: the sleep button was absolutely positioned only
  // because the header text column competed for width. That column is gone, so
  // an overlay plus its `calc(50% - 4.5px)` vertical correction is now a
  // hardcoded half-pixel nudge for a centring problem that no longer exists --
  // AGENTS.md 5 forbids exactly that.
  // The rule is header-scoped: `.player-header .player-sleep-btn`.
  const sleep = rules('.player-header .player-sleep-btn');
  assert.equal(sleep.length, 1, '.player-header .player-sleep-btn must have exactly one rule');
  const joined = sleep.join('\n');
  assert.ok(!/position:\s*absolute/.test(joined),
    'the sleep button must be a flex child again, not an overlay');
  assert.ok(!/calc\(50% - 4\.5px\)/.test(joined),
    'the 4.5px overlay correction must be gone with the overlay it corrected');
});
// ---------------------------------------------------------------------------
// WS98 (owner, 2026-12-05, after seeing WS97 on the iPhone)
// ---------------------------------------------------------------------------
//
// OWNER, verbatim:
//   "i thouht we said the close button should move up to the explanded, but
//    don't change is now. the bigger uttons need more pixels under them for the
//    song title and pill for time behind live to not look cramped. also above
//    the bigger buttons it looks cramped up to the buttons, pills and program
//    name. the small circle drag icon is also not centered so make it fully
//    coloured so it looks centered. adapt for both channels and podcasts."
//
// Note the first sentence is a DECISION TO LEAVE the close button in the header.
// It is recorded here so a later session does not "restore" the move to the
// expanded panel on the strength of the earlier mock-up.

test('WS98 1: the transport row owns vertical air above and below the 44px marks', () => {
  // THE FAILURE THIS CATCHES, and it is the owner's exact words. MEASURED on the
  // built bundle before this change: the header ended at y=728 and the row began
  // at y=728 -- a 0px gap -- and the row ended at 772 while the song row began at
  // 772, again 0px. The air had come from the meta column WS97 deleted.
  //
  // A guard on "there is some padding" would pass on 1px, so the assertion pins
  // the value to the app's OWN vertical rhythm token rather than to a number
  // invented here: --player-row-gap is 11px and is what separates the expand
  // panel's rows.
  const row = rules('.player-row');
  assert.equal(row.length, 1, '.player-row must have exactly one rule');
  const pad = row[0].match(/padding:\s*(\d+)px\s+0/);
  assert.ok(pad, '.player-row must declare vertical padding and zero horizontal '
    + 'padding -- the horizontal budget is 44*5 + 4 gaps and must not be spent');
  const rhythm = STYLES_RAW.match(/--player-row-gap:\s*(\d+)px/);
  assert.ok(rhythm, '--player-row-gap must still be defined');
  assert.equal(Number(pad[1]), Number(rhythm[1]),
    `the row's vertical padding (${pad[1]}px) must equal the app's own vertical `
    + `rhythm token --player-row-gap (${rhythm[1]}px), not a number chosen here`);
  assert.ok(Number(pad[1]) >= 8,
    'the owner reported the buttons "look cramped"; a sub-8px pad cannot fix that');
  // Horizontal padding must be 0 or the five 44px marks stop fitting at 390px.
  assert.match(pad[0], /^padding:\s*\d+px\s+0$/,
    'horizontal padding must stay 0 -- the row budget is fully spent on the marks');
});

test('WS98 2: both slider dots are centred by construction and fully coloured', () => {
  // THE FAILURE THIS CATCHES: the dot drifting off the ring centre again, which
  // the owner has now reported twice in this file's history (WS80 "not fully
  // centered", WS98 "also not centered"). MEASURED before the fix, from a 3x
  // screenshot of the built app with the track hidden: owned dot centre was 3px
  // above and 3px right of the ring centre, exactly (it is now 0.0 / 0.0).
  //
  // The cause was `inset: 4px` on a border-box element with a 2px border, so the
  // guard pins the REPLACEMENT rather than the absence: both dots must be placed
  // by a centre, which is the only formulation that cannot be asymmetric.
  const dvr = rules('.dvr-bar .seek-thumb::after');
  const ep = rules('.episode-seek-bar .seek-thumb::after');
  assert.equal(dvr.length, 1, 'the DVR dot must have exactly one rule');
  assert.equal(ep.length, 1, 'the podcast dot must have exactly one rule');
  for (const [name, body] of [['DVR', dvr[0]], ['podcast', ep[0]]]) {
    assert.ok(!/inset:/.test(body),
      `${name} dot: the inset formulation must be gone -- it produced the offset`);
    assert.match(body, /top:\s*50%/, `${name} dot must be centred vertically`);
    assert.match(body, /left:\s*50%/, `${name} dot must be centred horizontally`);
    const w = Number((body.match(/width:\s*([\d.]+)px/) || [])[1]);
    const h = Number((body.match(/height:\s*([\d.]+)px/) || [])[1]);
    assert.equal(w, h, `${name} dot must be square or it renders as an ellipse`);
    const m = body.match(/margin:\s*-?([\d.]+)px\s+0\s+0\s+-?([\d.]+)px/);
    assert.ok(m, `${name} dot must be offset by a shorthand margin onto that centre`);
    assert.equal(Number(m[1]), w / 2, `${name} dot top margin must be half its height`);
    assert.equal(Number(m[2]), w / 2, `${name} dot left margin must be half its width`);
    // FULLY COLOURED, the owner's own remedy: no --surface halo inside the disc.
    assert.match(body, /background:\s*var\(--accent\)/, `${name} dot must be accent-filled`);
    assert.ok(!/border:\s*[1-9]/.test(body),
      `${name} dot must carry no visible border -- the white halo is what made the `
      + 'offset legible; the owner asked for "fully coloured"');
  }
  // The base rule both sliders fall back to must be solid too.
  const base = rules('.seek-thumb');
  assert.equal(base.length, 1, '.seek-thumb must have exactly one rule');
  assert.ok(!/border:\s*[1-9]/.test(base[0]),
    'the base thumb must carry no visible border either, or one slider keeps a halo');
});

test('WS98 3: the grab pill is accent-coloured at rest, and centred', () => {
  // THE FAILURE THIS CATCHES: the owner read the pill as off-centre because it
  // was a low-contrast `--border` smudge, not because it was mispositioned.
  // MEASURED: 40px wide, `margin: 0 auto`, and the zone it sits in is centred on
  // the panel to 0.00px. So the fix is colour, and the guard must therefore pin
  // the COLOUR while keeping the centring mechanism honest -- an agent that
  // "fixed" this with a pixel offset would pass a colour-only assertion.
  const grab = rules('.sheet-grab');
  assert.equal(grab.length, 1, '.sheet-grab must have exactly one rule');
  assert.match(grab[0], /background:\s*var\(--accent\)/,
    'the grab pill must be accent-coloured at rest, so both ends are legible');
  assert.ok(!/background:\s*var\(--border\)/.test(grab[0]),
    'the low-contrast --border fill is what made the pill read as off-centre');
  assert.match(grab[0], /margin:\s*0 auto/,
    'the pill must be centred by auto margins, not by a pixel offset');
  assert.ok(!/margin-left:\s*-?[1-9]/.test(grab[0]),
    'no nudge may be introduced -- the geometry was already centred at 0.00px');
});

// ---------------------------------------------------------------------------
// WS99 (owner, 2026-12-05): "the slider dot is still not centered", reported on
// the iPhone AND in Chrome on the desktop, after WS98 had "fixed" it.
// ---------------------------------------------------------------------------
//
// The owner was right both times. WS98 centred the dot on the THUMB, which is
// correct, and then measured the result through the DOM and believed it. The
// residual offset was not in the dot's rule at all:
//
//   getComputedStyle(thumb, '::before').boxSizing === 'content-box'
//   getComputedStyle(thumb).boxSizing            === 'border-box'
//
// A `*` selector matches ELEMENTS ONLY. It never matched `::before` or `::after`,
// so every pseudo-element in this stylesheet was content-box, and every rule that
// sized one with `width` + `border` painted border-width WIDER than declared
// while the `margin: -half` centring it was computed from the declared number.
// The 22px slider ring with its 1.5px border painted 25px and sat 1.5px right and
// down; it drifted away from the dot, which is centred on the 22px thumb.

test('WS99 1: the box-sizing reset covers pseudo-elements, not just elements', () => {
  // THE FAILURE THIS CATCHES, exactly as it happened: a `*` rule that reads like
  // a global reset while silently omitting every ::before and ::after. The
  // symptom is a 1-3px misalignment on every ringed mark in the app, which reads
  // as "not centred" and is easy to dismiss as a rendering artefact -- it was
  // dismissed once already.
  const reset = rules('*, *::before, *::after');
  assert.equal(reset.length, 1,
    'the reset must be the grouped selector `*, *::before, *::after`; a bare `*` '
    + 'does NOT match pseudo-elements and leaves every ring content-box (WS99)');
  assert.match(reset[0], /box-sizing:\s*border-box/,
    'pseudo-elements must be border-box too, so a declared width means the painted width');
  // And the bare-`*`-only form must be gone, or the app carries two contradictory
  // resets and the next reader believes the wrong one.
  assert.ok(!/^\*\s*\{\s*box-sizing/m.test(stripComments(STYLES_RAW)),
    'the old bare `* { box-sizing }` rule must not survive alongside the grouped one');
});

test('WS99 2: every bordered ring centres itself by half of what it PAINTS', () => {
  // THE FAILURE THIS CATCHES: a `margin: -half` that is half of the declared
  // width rather than half of the painted box. Under border-box these are the
  // same number; under content-box they differ by the border, and the ring lands
  // off-centre. This asserts the relationship, so it holds whichever box model
  // applies -- it is the property that was wrong, not a literal.
  const rings = [
    ['.seek-thumb::before', 'the slider dot\'s ring'],
    ['.dvr-step-btn::before', 'the +/-15s circle'],
    ['.dvr-program-btn::before', 'the skip rounded rectangle'],
  ];
  for (const [sel, what] of rings) {
    const r = rules(sel);
    assert.equal(r.length, 1, `${what} (${sel}) must have exactly one rule`);
    const w = Number((r[0].match(/width:\s*([\d.]+)px/) || [])[1]);
    const border = Number((r[0].match(/border:\s*([\d.]+)px\s+solid/) || [])[1] || 0);
    const m = r[0].match(/margin:\s*-?([\d.]+)px 0 0 -?([\d.]+)px/);
    assert.ok(m, `${what} must be centred by a shorthand negative margin`);
    // The box model that APPLIES to this rule: its own declaration wins over the
    // reset, so read the rule first. An earlier version of this guard read only
    // the global reset and reported green when the ring rule carried
    // `box-sizing: content-box` -- a mutation caught it, and a guard that cannot
    // see the override is the WS99 defect wearing a test's clothes.
    const declared = (r[0].match(/box-sizing:\s*(border-box|content-box)/) || [])[1];
    const reset = (rules('*, *::before, *::after')[0] || '');
    const borderBox = declared
      ? declared === 'border-box'
      : /box-sizing:\s*border-box/.test(reset);
    assert.ok(!declared || declared === 'border-box',
      `${what} must not opt out of border-box: a content-box ring paints `
      + `${border}px wider than it declares on every side, which is the exact `
      + 'asymmetry the owner reported (WS99)');
    const painted = borderBox ? w : w + border * 2;
    assert.equal(Number(m[1]), painted / 2,
      `${what}: the top margin (${m[1]}px) must be half the PAINTED size `
      + `(${painted}px = ${w}px width ${borderBox ? 'incl.' : '+'} ${border}px border). `
      + 'A margin derived from the declared width is the WS99 defect.');
    assert.equal(m[1], m[2], `${what}: both axes must use the same half`);
  }
});

test('WS99 3: the slider dot and its ring share ONE centre', () => {
  // THE FAILURE THIS CATCHES: they are two separate elements, so they can drift
  // apart even when each one looks right on its own -- which is precisely what
  // the owner kept seeing. The dot is centred on the 22px thumb; the ring must
  // therefore also be 22px across after borders, not 25px.
  const thumb = rules('.dvr-bar .seek-thumb');
  assert.equal(thumb.length, 1, 'the DVR thumb must have exactly one rule');
  const thumbW = Number((thumb[0].match(/width:\s*([\d.]+)px/) || [])[1]);
  const ring = rules('.seek-thumb::before');
  const ringW = Number((ring[0].match(/width:\s*([\d.]+)px/) || [])[1]);
  assert.equal(ringW, thumbW,
    `the ring (${ringW}px) and the thumb it circles (${thumbW}px) must be the same `
    + 'size, and border-box is what makes the declared width the painted width');

  // The dot must be a solid accent disc: the owner asked for "fully coloured" and
  // the --surface halo is what made any residual offset visible.
  for (const sel of ['.dvr-bar .seek-thumb::after', '.episode-seek-bar .seek-thumb::after']) {
    const d = rules(sel);
    assert.equal(d.length, 1, `${sel} must have exactly one rule`);
    assert.ok(!/border:\s*[1-9]/.test(d[0]),
      `${sel} must carry no border -- "fully coloured" is the owner's remedy`);
  }
});

// ---------------------------------------------------------------------------
// WS100 — the owner's six-item refinement, 2026-12-05
// ---------------------------------------------------------------------------
//
// OWNER, verbatim:
//   "1. the ring for the slider is now for the first time okey. so now you must
//    look at the 15s +- ones where the arrows looks like the are positioned low
//    compared to the outser ring of the button. this is because the radius of
//    the arrow is not having the exact same circle centre as the outer ring.
//    please fix. 2. bring back the chevron for opening and closing the extended
//    player, and move the sound quality pill left. 3. make a click on the
//    program or podcast title open the card for episodes or the tableau for
//    radio channels. 4. make the program or podcast icon in the normal player
//    one size bigger so the icon match the player icons in size. 5. make the
//    distance between the player icons one or two pixels bigger to make is less
//    likely to click the wrong button. 6. on the top of the extended card the
//    horizontal mark is too cramped to the text 'SPELAS JUST NU' in both the
//    podcast and radio channel player. move it up one two pixels with evenly
//    empty space to the card border and the text 'SPELAS JUST NU'."

test('WS100 1: the ±15 s arc is concentric with its ring, at the source', () => {
  // THE FAILURE THIS CATCHES: the owner's own diagnosis -- "the radius of the
  // arrow is not having the exact same circle centre as the outer ring". The
  // arc was drawn 1.03 viewBox units low (centre y=13.03 vs the ring's 12.00),
  // and three workstreams tried to fix it by nudging the whole glyph, which
  // moves the ink's BOUNDING BOX and not the arc's centre. The owner reported
  // it three times and was right every time.
  //
  // The fix is in the PATH, so the guard reads the path. A nudge cannot satisfy
  // it, which is the point.
  const code = stripComments(APP_JS);
  const paths = [...code.matchAll(/<path d="(M12 4V0[^"]*)"/g)].map((m) => m[1]);
  assert.equal(paths.length, 2,
    'both ±15 s glyphs must be readable from app.js -- one back, one forward');
  for (const d of paths) {
    // The ring is a square pseudo-element centred on the button, so its centre
    // is the viewBox centre (12, 12) of a 24-unit box. The arc must therefore
    // be symmetric about y=12: it starts at y=6 and sweeps to y=18.
    assert.ok(/V6/.test(d),
      'the arc must start at y=6, so it is symmetric about the ring centre y=12');
    assert.ok(/6 6/.test(d),
      'the arc must sweep through y=6 and y=18, symmetric about y=12 -- this is '
      + 'the property the owner diagnosed, and a nudge cannot produce it');
    assert.ok(/V0/.test(d),
      'the arrowhead must reach the top of the viewBox, so the glyph is not '
      + 'shifted down inside its own box');
  }
  // And no compensating transform may exist, in either layer.
  const rule = rules('.player .dvr-step-btn svg');
  assert.equal(rule.length, 1, 'the ±15 s glyph rule must exist exactly once');
  assert.match(rule[0], /transform:\s*none/,
    'the glyph must carry NO compensating transform -- the arc is centred at the '
    + 'source now, and a nudge is what hid the real defect for three workstreams');
  assert.ok(!/translateY/.test(rule[0]),
    'no translateY nudge may return: it moves the ink BOUNDING BOX, which is not '
    + "the arc's circle centre, so it cannot make the arrow concentric");
});

test('WS100 2: the header order is programme · pill · chevron · close', () => {
  // THE FAILURE THIS CATCHES: the chevron and the pill swapped, which is what I
  // shipped first and the owner caught against his own mock-up. The mock-up
  // reads "Fun! MP3 <chevron> <close>" -- the pill is LEFT of the chevron.
  const code = stripComments(APP_JS);
  const header = code.slice(
    code.indexOf("el('div', { class: 'player-header' }"),
    code.indexOf('$player.appendChild(headerLine);'),
  );
  assert.ok(header.length > 0, 'the header must still be built');
  const iTitle = header.indexOf('titleBtn');
  const iPill = header.indexOf('quality');
  const iChev = header.indexOf('expandBtn');
  const iClose = header.indexOf('closeBtn');
  assert.ok(iTitle !== -1 && iPill !== -1 && iChev !== -1 && iClose !== -1,
    'the header must carry the title, the pill, the chevron and the close');
  assert.ok(iTitle < iPill,
    'the title must come before the pill');
  assert.ok(iPill < iChev,
    "the pill must come BEFORE the chevron -- the owner's mock-up reads "
    + '"Fun! MP3 <chevron> <close>"');
  assert.ok(iChev < iClose,
    'the chevron must come before the close, so the close keeps the top-right corner');

  // The auto-margin belongs to the FIRST member of the right-hand group, which
  // is the pill. On the chevron it would strand the pill against the text.
  const pill = rules('.player-header .player-quality');
  assert.equal(pill.length, 1, 'the header-scoped pill rule must exist exactly once');
  assert.match(pill[0], /margin-left:\s*auto/,
    'the pill must carry the auto-margin -- it is the first member of the '
    + 'right-hand group, so it is what pushes the group to the far right');
  const chev = rules('.player-header .player-expand-btn');
  assert.ok(chev.length >= 1, 'the header-scoped chevron rule must exist');
  assert.ok(!chev.some((r) => /margin-left:\s*auto/.test(r)),
    'the chevron must NOT carry the auto-margin -- it sits between the pill and '
    + 'the close, so an auto margin on it would strand the pill');
});

test('WS100 2b: the chevron is the ONE writer of the open state, and it is visible', () => {
  // THE FAILURE THIS CATCHES: a chevron that looks right and does nothing, or
  // one whose state is not observable. Both are silent.
  const code = stripComments(APP_JS);
  const chevDecl = code.slice(
    code.indexOf("const expandBtn = el('button', {"),
    code.indexOf('});', code.indexOf("const expandBtn = el('button', {")) + 3,
  );
  assert.ok(chevDecl.length > 0, 'the chevron must be built');
  assert.match(chevDecl, /expandPanelToggle\(\)/,
    'the chevron must actually toggle the panel');
  assert.match(chevDecl, /setExpandManual\(true\)/,
    'a tap is MANUAL intent; without it the next song repaint auto-folds a panel '
    + 'the owner just opened');

  // setExpandOpen is the single writer, and it must drive the chevron's state.
  const helperStart = code.indexOf('function setExpandOpen(open)');
  const helper = code.slice(helperStart, code.indexOf('\n  }', helperStart) + 4);
  assert.match(helper, /querySelector\('\.player-expand-btn'\)/,
    'setExpandOpen must query the chevron -- it is how the open state is observable');
  assert.match(helper, /setAttribute\('aria-expanded'/,
    'the chevron must publish aria-expanded, or a screen reader cannot tell the '
    + 'panel is open');
  assert.match(helper, /classList\.toggle\('open', open\)/,
    'the chevron must carry the `open` class, which is what rotates the glyph');
  assert.match(helper, /classList\.toggle\('expand-open', open\)/,
    'the player must still carry `expand-open` -- the CSS and diagnostics read it');

  // The rotation must exist, or the state is invisible.
  const rot = rules('.player-expand-btn.open');
  assert.equal(rot.length, 1, 'the chevron rotation rule must exist exactly once');
  assert.match(rot[0], /transform:\s*rotate\(180deg\)/,
    'the chevron must rotate when the panel is open');
});

test('WS100 3: tapping the title opens the tablå or the episode card', () => {
  // THE FAILURE THIS CATCHES: the title looks tappable and does nothing, or it
  // opens the WRONG card -- a podcast title opening a channel tablå.
  const code = stripComments(APP_JS);
  const titleDecl = code.slice(
    code.indexOf('const titleBtn = el('),
    code.indexOf('});', code.indexOf('const titleBtn = el(')) + 3,
  );
  assert.ok(titleDecl.length > 0, 'the title must be built as its own element');
  assert.match(titleDecl, /el\('button'/,
    'the title must be a <button>, not a div with a click handler -- a tappable '
    + 'element that is not focusable and announces nothing is a defect on its own');
  assert.match(titleDecl, /class: 'player-sub/,
    'the title must keep .player-sub, or paintProgramTitle stops finding it');
  assert.match(titleDecl, /onclick: openTitleCard/,
    'the title must open the card');

  // The resolver must branch on the KIND of what is playing, not on the text.
  const fn = code.slice(
    code.indexOf('function openTitleCard('),
    code.indexOf('function openNowPlayingInfoCard('),
  );
  assert.ok(fn.length > 0, 'openTitleCard must exist');
  assert.match(fn, /cur\.kind === 'episode'/,
    'the card must be chosen by the KIND of what is playing, not by the title text');
  assert.match(fn, /openPodcastCard\(/,
    'a podcast title must open the episode list');
  assert.match(fn, /openChannelCard\(/,
    'a radio channel title must open the tablå');
  // Both openers must be real, or the branch calls nothing.
  assert.ok(code.includes('function openPodcastCard('),
    'openPodcastCard must exist -- the podcast branch calls it');
  assert.ok(code.includes('function openChannelCard('),
    'openChannelCard must exist -- the radio branch calls it');
});

test('WS100 3b: every episode play path carries the programme id', () => {
  // THE FAILURE THIS CATCHES: the title tap works on a live channel and does
  // nothing on a podcast, because the programme id only existed on
  // `audioEl._podProgramId` -- the wrong place to read "what is playing" from.
  // A podcast with no id cannot open its episode list.
  const code = stripComments(APP_JS);
  const fn = code.slice(
    code.indexOf('function openTitleCard('),
    code.indexOf('function openNowPlayingInfoCard('),
  );
  assert.match(fn, /programId/,
    'openTitleCard must read the programme id from the track');
  assert.match(fn, /provider/,
    'openTitleCard must read the provider, or an external podcast opens the SR card');

  // Every path that builds an episode track must set it. Counted, not spot-
  // checked: a new play path that forgets it is exactly the regression.
  //
  // NEWS BROADCASTS ARE EXCLUDED, and that is a real distinction, not a
  // convenience: a news item is an `episode`-kind track with no programme, so it
  // has no episode list to open and `openTitleCard` guards it with
  // `isNewsBroadcast`. Requiring an id there would be requiring a lie.
  const marks = [...code.matchAll(/kind: 'episode'/g)].map((m) => m.index);
  assert.ok(marks.length >= 6,
    `at least six episode play paths must exist; found ${marks.length}`);
  const missing = [];
  for (let i = 0; i < marks.length; i++) {
    const seg = code.slice(marks[i], marks[i + 1] ?? marks[i] + 1500);
    if (/isNewsBroadcast:\s*true/.test(seg)) continue;
    if (!/programId/.test(seg)) missing.push(code.slice(marks[i], marks[i] + 60));
  }
  assert.deepEqual(missing, [],
    'every non-news episode play path must carry programId, or the title tap '
    + 'silently does nothing on that path. Missing on: ' + missing.join(' | '));
});

test('WS100 4: the cover matches the transport buttons, and the gap widens', () => {
  // THE FAILURE THIS CATCHES: the owner asked for the cover to match the buttons
  // in size and for 1-2px more separation. Both are single numbers, and both
  // have a FIT consequence that must be checked, not assumed.
  const playerRules = rules('.player');
  assert.equal(playerRules.length, 1, '.player must have exactly one rule');
  const playerBlock = playerRules[0];
  assert.match(playerBlock, /--player-art:\s*48px/,
    'the cover must be 48px so it matches the 44px transport buttons (WS100)');
  assert.match(playerBlock, /--player-col:\s*calc\(var\(--player-art\) \+ var\(--player-gap\)\)/,
    'the text column must stay DERIVED from art width + gap, so growing the '
    + 'cover re-indents the header, the song line and the seek row automatically');

  const controls = rules('.player-controls');
  assert.equal(controls.length, 1, '.player-controls must have exactly one rule');
  const gap = controls[0].match(/gap:\s*(\d+)px/);
  assert.ok(gap, '.player-controls must declare an explicit gap');
  assert.equal(gap[1], '14',
    'the transport gap must be 14px -- the owner asked for 1-2px more separation '
    + 'between the buttons');

  // The FIT consequence, as arithmetic rather than a magic ceiling. The row is
  // `thumb + controls` (WS97), so the artwork and the row gap are part of it.
  const art = Number(STYLES_RAW.match(/--player-art:\s*(\d+)px/)[1]);
  const rowGap = Number(STYLES_RAW.match(/--player-gap:\s*(\d+)px/)[1]);
  const widest = 5 * 44 + 4 * Number(gap[1]) + art + rowGap;
  assert.ok(widest <= 358,
    `the widest five-button DVR row must fit 358px at 390px; got ${widest}px`);
});

test('WS100 6: the panel grab pill has even air above and below', () => {
  // THE FAILURE THIS CATCHES: the owner's "the horizontal mark is too cramped to
  // the text 'SPELAS JUST NU'". The pill is the panel's grab handle; it needs
  // equal space to the card border and to the text below it.
  const zone = rules('.expand-grab-zone');
  assert.equal(zone.length, 1,
    'the grab zone must have exactly one rule -- a second would shadow the first '
    + 'for any forward search');
  const pad = zone[0].match(/padding:\s*(\d+)px\s+0/);
  assert.ok(pad, 'the grab zone must declare a vertical-only padding shorthand');
  assert.ok(Number(pad[1]) >= 8,
    `the grab pill needs at least 8px of air above and below; got ${pad[1]}px`);
});

test('WS100 6b: the stylesheet has no stray top-level brace', () => {
  // THE FAILURE THIS CATCHES, and it is the nastiest one in this workstream: a
  // stray `}` at top level is SILENTLY DISCARDED by the CSS parser, and the rule
  // that follows it is parsed as a nested block and thrown away. `.expand-grab-zone`
  // was in the source, in the built bundle and in the served CSS -- and did
  // nothing. Only getComputedStyle revealed it. A source-text test cannot see
  // this, so the guard is on the BRACE BALANCE of the whole file.
  const src = stripComments(STYLES_RAW);
  let depth = 0;
  let line = 1;
  let firstNegative = null;
  for (const ch of src) {
    if (ch === '\n') line++;
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth < 0 && firstNegative === null) firstNegative = line;
    }
  }
  assert.equal(firstNegative, null,
    `a stray top-level '}' at line ${firstNegative} silently discards the rule `
    + 'that follows it -- the CSS parses, the rule does nothing, and no source '
    + 'test can see it');
  assert.equal(depth, 0,
    `the stylesheet must be brace-balanced; ended at depth ${depth}`);
});

// ---------------------------------------------------------------------------
// WS101 — the owner's four-item follow-up, 2026-12-05
// ---------------------------------------------------------------------------
//
// OWNER, verbatim:
//   "1. The grab pill has too many pixels above itself to the card borderline.
//    remove some for the balance i told i want to achieve with same amount of
//    pixels below the grab pill as above it. ... check for both players, radio
//    channels and podcasts. 2. on the card attached i see that an old close
//    button is not replaced by the correctly centered one. replace the old
//    wrongly designed one with the newer and centered one. 3. when i clicked on
//    the live playing p2 program title in the normal player it correctly opened
//    the tabley ... when this program plays and i open it i would expect it to
//    show the episode info ... The new way i describe shows instead a text in
//    swedish saying that there is no info. 4. in the image i don't see the
//    sound quality pill. please check howcome it is not showing."

test('WS101 1: the grab pill has equal air above and below', () => {
  // THE FAILURE THIS CATCHES: the pill sits 28px from the card border and 8px
  // from the label. MEASURED before the fix, at 390px with the panel open:
  //   card border 414.5 · pill 442.5 (28px above) · label 455.5 (8px below)
  //
  // The 8/8 the grab zone's own padding produces was already correct; the extra
  // 20px was `.player`'s own `padding-top: 20px`, which the panel inherits
  // because it is the player's first child. The fix cancels it on the player
  // ONLY while the panel is open, so the closed player keeps its air.
  const open = rules('.player.expand-open');
  assert.equal(open.length, 1,
    'the open-panel state must have exactly one rule -- it is what cancels the '
    + 'player padding that made the pill 28px from the border');
  assert.match(open[0], /padding-top:\s*0/,
    'the player must drop its own top padding while the panel is open, or the '
    + 'grab pill sits 20px further from the card border than from the label');

  // The closed player must KEEP its padding -- removing it there would move
  // every row up, which the owner did not ask for.
  const player = rules('.player');
  assert.equal(player.length, 1, '.player must have exactly one rule');
  assert.match(player[0], /padding:\s*20px 16px/,
    'the closed player must keep its 20px top padding');

  // And the grab zone's own padding is what produces the 8px on both sides.
  const zone = rules('.expand-grab-zone');
  assert.equal(zone.length, 1, 'the grab zone must have exactly one rule');
  assert.match(zone[0], /padding:\s*8px 0/,
    'the grab zone must keep 8px above and below the pill');
});

test('WS101 2: the card close is the PLAYER\'s SVG, not a text glyph', () => {
  // THE FAILURE THIS CATCHES: the card drew the TEXT character `✕` while the
  // player drew an SVG cross. A text glyph is centred by its FONT metrics, not
  // by the box, so it sits a fraction off-centre and its stroke weight does not
  // match -- which is exactly what the owner photographed.
  const code = stripComments(APP_JS);
  const card = code.slice(
    code.indexOf('function openContextCard('),
    code.indexOf('function openContextCard(') + 3000,
  );
  assert.ok(card.length > 0, 'openContextCard must exist');
  assert.ok(!/class: 'sheet-close'[^}]*text: '✕'/.test(card),
    'the card close must NOT be the text glyph `✕` -- it is centred by font '
    + 'metrics, not by the box, which is the off-centre the owner reported');
  assert.match(card, /class: 'sheet-close'[^}]*html: '<svg/,
    'the card close must be an SVG, the same drawing the player uses');

  // The two must be the SAME path, or they are two different crosses again.
  const paths = [...code.matchAll(/<path d="(M19 6\.41[^"]*)"/g)].map((m) => m[1]);
  assert.ok(paths.length >= 2,
    'the player and the card must both draw the cross from the same path');
  assert.equal(new Set(paths).size, 1,
    'the player and the card must use ONE cross path, not two variants');

  // And the SVG must be sized, or it renders at its 300x150 default and blows
  // the 32px circle apart.
  const svg = rules('.sheet-close svg');
  assert.equal(svg.length, 1, 'the card close SVG must have exactly one rule');
  assert.match(svg[0], /width:\s*16px/,
    'the card close SVG must be 16px, the same size the player uses');
});

test('WS101 3: a past programme carries the PROGRAMME id, not the channel id', () => {
  // THE FAILURE THIS CATCHES, in the owner's words: "when this program plays and
  // i open it i would expect it to show the episode info ... The new way i
  // describe shows instead a text in swedish saying that there is no info."
  //
  // THE CAUSE: the tablå play paths set `programId: channel.id`, which is the
  // CHANNEL (P2 = 163), not the PROGRAMME. `openTitleCard` then asked SR for the
  // episode list of channel 163, which has none, and the card correctly said
  // "Inga avsnitt hittades."
  //
  // The schedule row already carries the right id -- `ev.programId`, parsed from
  // `ev.program.id` in fetchSchedule -- so the guard is that the play paths use
  // it and do NOT use the channel id as the primary source.
  const code = stripComments(APP_JS);
  const wrong = [...code.matchAll(/programId:\s*channel\.id/g)];
  assert.deepEqual(wrong, [],
    'no play path may set programId from channel.id -- that is the CHANNEL, and '
    + 'asking SR for its episode list is what produced "Inga avsnitt hittades."');

  const right = [...code.matchAll(/programId:\s*ev\.programId/g)];
  assert.ok(right.length >= 2,
    'both tablå play paths must carry the PROGRAMME id from the schedule row; '
    + `found ${right.length}`);

  // The schedule parser must actually produce that field, or the fix reads
  // undefined and silently falls back to the channel id again.
  assert.match(code, /programId:\s*ev\.program\?\.id\s*\?\?\s*null/,
    'fetchSchedule must parse the programme id off the schedule row -- without '
    + 'it the play paths have nothing correct to carry');
});

test('WS101 4: a past programme still gets a quality pill', () => {
  // THE FAILURE THIS CATCHES: the pill was MISSING on exactly the screen the
  // owner photographed. MEASURED against api.sr.se: a past programme played
  // from the tablå does not use the live HLS stream -- its audio comes from
  // `broadcast.broadcastfiles[0].url`, and every one of those is `.m4a`:
  //   Notturno (P2, 2026-12-04) -> .../notturno_20261204_0000_192.m4a
  // `.m4a` matched no branch, so streamFormatLabel returned null, qualityLabel
  // returned null, and renderPlayer built NO pill at all.
  // The region is COMMENT-STRIPPED on purpose, and that is the whole point of
  // this guard's shape: the first draft read the raw source, matched `.m4a`
  // inside the explanatory comment above the branch, and reported GREEN with
  // the branch deleted. A mutation caught it. A guard that a comment can satisfy
  // is not a guard.
  const code = stripComments(APP_JS);
  const fn = code.slice(
    code.indexOf('function streamFormatLabel('),
    code.indexOf('function fetchStreamBitrate('),
  );
  assert.ok(fn.length > 0, 'streamFormatLabel must exist');
  assert.ok(!/\/\*/.test(fn),
    'the region must be comment-free, or a comment can satisfy the assertions '
    + 'below -- which is exactly how the first draft of this guard went green '
    + 'with the fix deleted');
  assert.match(fn, /u\.includes\('\.m4a'\)/,
    'streamFormatLabel must recognise `.m4a` in CODE -- it is what SR serves for '
    + 'every past programme, and without it the pill is not built at all');
  assert.match(fn, /return 'AAC'/,
    '`.m4a` is an MPEG-4 audio container carrying AAC -- a format fact, not a '
    + 'guess from a filename');

  // The bitrate must NOT be invented: the API exposes no bitrate field for
  // these files, so the pill shows the codec alone.
  assert.ok(!/m4a[^\n]*bitrate/i.test(fn),
    'no bitrate may be invented for `.m4a` -- the API carries none');
});

// ---------------------------------------------------------------------------
// WS126 — the fold drag must not interleave the expanded panel with the rows
// ---------------------------------------------------------------------------
//
// OWNER, 2026-12-07: "i dragged the extended player in an attempt to move to
// normal mode", with a screenshot of the panel's description mixed into the
// player's header and controls.
//
// MEASURED in the driven browser: the fold gesture sets `translateY(d)` on the
// `.player-expand` panel. The panel is the player's first child, so every later
// row paints ABOVE it, and the panel had no background of its own -- two layers
// with no opaque surface between them. This test is a SOURCE-TEXT guard for the
// declarations that make the panel one opaque layer; it cannot prove the drag
// looks right. That was driven and photographed in the browser instead.
test('WS126: the expanded panel is an opaque layer above the player rows', () => {
  const r = rules('.player-expand');
  assert.equal(r.length, 1, '.player-expand must have exactly one rule');
  assert.match(r[0], /position:\s*relative/,
    'the panel must be a positioned layer, or the later rows paint over it');
  assert.match(r[0], /z-index:\s*1/,
    'the panel must stack above the header/controls it is dragged across');
  assert.match(r[0], /background:\s*var\(--surface\)/,
    'the panel must be opaque, or the rows show through the description');
});
