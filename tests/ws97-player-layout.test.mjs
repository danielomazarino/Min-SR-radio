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

test('WS97 2: the chevron is gone and the panel still has a reachable opener', () => {
  // THE FAILURE THIS CATCHES, and it is the expensive one: the control is
  // removed and the panel becomes unreachable, so the description preview, the
  // episode card and the artwork are all dead. This is AGENTS.md 7a -- a
  // removal must be paired with a proven surviving path.
  const code = stripComments(APP_JS);
  assert.ok(!code.includes('player-expand-btn'),
    'no .player-expand-btn may remain in app.js');
  assert.ok(!code.includes('expandBtn'),
    'no expandBtn variable may remain in app.js');
  assert.ok(!/player-expand-btn/.test(stripComments(STYLES_RAW)),
    'no .player-expand-btn rule may remain in styles.css -- it would be dead CSS '
    + 'that the next session mistakes for live');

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

  const scoped = rules('.player-header .player-quality');
  assert.equal(scoped.length, 1,
    'the header-scoped pill rule must exist exactly once -- it carries the '
    + 'right-hand push the chevron used to provide');
  assert.match(scoped[0], /margin-left:\s*auto/,
    'the pill must be pushed to the right edge of the header');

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
