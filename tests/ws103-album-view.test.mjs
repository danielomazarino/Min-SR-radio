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
 * Handles BOTH forms, because this file uses both and a matcher keyed on
 * `function NAME(` silently returns nothing for the other one:
 *   function NAME(...) { ... }        a declaration
 *   const NAME = (...) => { ... }     an arrow-function const
 * `renderSongView` is the second form, and `openAlbumView` is nested inside
 * another function -- so the search is by NAME, not by column.
 */
function fnDecl(name) {
  const decl = CODE.indexOf(`function ${name}(`);
  const arrow = CODE.indexOf(`const ${name} = `);
  const start = decl !== -1 ? decl : arrow;
  assert.notEqual(start, -1, `${name} must exist, as a declaration or an arrow const`);
  // The BODY brace, not the first brace after the name. A destructuring
  // signature -- `function openAlbumView({ src, title, artist })` -- closes its
  // own brace before the body opens, so `indexOf('{')` lands on the parameter
  // list and the matcher returns a 46-character fragment. This is the trap
  // AGENTS.md records from WS84-WS89, and it fails SILENTLY: the slice is
  // non-empty, so every `assert.ok` on it reports a missing feature rather than
  // a broken extractor.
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

// ---------------------------------------------------------------------------
// WS103 — the album view, 2026-12-05
// ---------------------------------------------------------------------------
//
// OWNER: "implement the album view as proposed in the mock-up".
//
// The panel cover is 99.5px and the source image is already 600x600, so this is
// a bigger drawing of bytes already downloaded -- no extra request.

test('WS103 1: the panel cover opens the album view, and is a real button', () => {
  // THE FAILURE THIS CATCHES: a cover that looks tappable and does nothing, or
  // one that is only tappable by touch -- a div with a click handler is not
  // focusable and announces nothing, which is a defect on its own.
  const body = fnDecl('renderSongView');
  assert.ok(/openAlbumView\(/.test(body),
    'the panel cover must open the album view');
  assert.ok(/expand-img-tap/.test(body),
    'the cover must carry the tappable class, or the magnifier badge never shows');
  // BOTH covers must be buttons -- the programme cover and the song cover.
  // A first draft asserted `role: 'button'` once, and a mutation that stripped
  // the SONG cover's role still passed, because the PROGRAMME cover's role
  // satisfied the regex. Counting is what makes the guard able to fail.
  const roles = (body.match(/role: 'button'/g) || []).length;
  assert.equal(roles, 2,
    'BOTH the programme cover and the song cover must be buttons in the '
    + `accessibility tree; found ${roles}`);
  const tabs = (body.match(/tabindex: '0'/g) || []).length;
  assert.equal(tabs, 2,
    `both covers must be focusable, or a keyboard user cannot reach them; found ${tabs}`);
  const labels = (body.match(/'aria-label': `Visa stor bild/g) || []).length;
  assert.equal(labels, 2,
    `both covers must announce what they do; found ${labels}`);
  const keys = (body.match(/onkeydown:/g) || []).length;
  assert.equal(keys, 2,
    `both covers must handle Enter and Space, as any button does; found ${keys}`);
  assert.ok(/Enter/.test(body) && /' '/.test(body),
    'Enter AND Space must open it');
});

test('WS103 2: the album view has THREE ways out, and the artwork is not one', () => {
  // THE FAILURE THIS CATCHES: a full-screen surface with one exit is a trap.
  // And the opposite mistake -- letting a tap on the artwork close it -- is a
  // surprise, because tapping the cover is what OPENED it.
  const body = fnDecl('openAlbumView');
  assert.ok(/album-view-close/.test(body),
    'the ✕ button must exist');
  assert.ok(/closeBtn\.addEventListener\('click', close\)/.test(body),
    'the ✕ must close it');
  assert.ok(/e\.target === overlay/.test(body),
    'a tap on the BACKDROP must close it -- and the target check is what keeps '
    + 'a tap on the artwork from closing it');
  assert.ok(/Escape/.test(body),
    'Escape must close it');
  assert.ok(/document\.removeEventListener\('keydown', onKey\)/.test(body),
    'the keydown listener must be removed on close, or every open leaks one');
  // The artwork must NOT carry a close handler.
  assert.ok(!/img\.addEventListener\('click'/.test(body),
    'the artwork must not close the view -- tapping the cover is what opened it');
});

test('WS103 3 (RESTATED WS104, WS173): no image is no longer no view', () => {
  // THE FAILURE THIS CATCHES: a placeholder blown up to 334px, which is worse
  // than nothing.
  //
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05 ----------------------
  // WHAT IT USED TO SAY: `if (!src) return;` -- the view refused to open when
  // the `src` ARGUMENT was empty.
  //
  // WHY IT CHANGED: WS104 removed the arguments. The view now reads a RESOLVER
  // on every paint, because a snapshot went stale when the song changed -- the
  // defect the owner reported. The requirement is unchanged and is asserted at
  // least as strongly: the view must refuse to open when the resolver has no
  // image, AND it must close itself if the image goes away while it is open.
  const body = fnDecl('openAlbumView');
  assert.ok(/const first = resolveAlbumViewContent\(\)/.test(body),
    'the view must ask the resolver what to show, not receive a snapshot');
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-12, WS173 ---------------
  // WHAT IT USED TO SAY: "the album view must refuse to open without an image".
  //
  // WHY IT CHANGED: the owner asked for the opposite — "can we make the full
  // player open from all places also when no artwork is present". The refusal
  // made the grey ♪ box in the panel a dead wire (it has called openAlbumView()
  // since WS106) and left a channel with no image with no way into the view.
  //
  // THE PROPERTY THE OLD RULE PROTECTED IS KEPT, and stronger: a track with no
  // picture must NOT produce a blown-up image. The view draws its own box and a
  // ♪ note, so nothing is scaled up, and it still refuses only when there is no
  // track at all.
  assert.ok(/if \(!first\) return;/.test(body),
    'only "no track at all" may refuse the view now');
  assert.ok(!/!first\.src/.test(body),
    'the image must not be a precondition any more — that is the refusal the '
    + 'owner asked to remove');
  assert.match(body, /album-view-note/,
    'a track with no picture must get the view\'s own note, not an empty square');
  // ---- RESTATED AGAIN (AGENTS.md 7b), owner 2026-12-05, WS105 ----------
  // WHAT IT USED TO SAY: "if the image goes away while the view is open, it
  // must close rather than leave a stale cover under a new title."
  //
  // WHY IT CHANGED, and this is a SUPERSEDED requirement, not a weakened one.
  // The owner reported the consequence of that rule as a defect: "when a song
  // is ended the album view dies, and doesn't sustain flipping to the next song
  // or the radio channel or podcast cover." Closing on a gap IS the death he
  // described -- a song boundary is a moment, not an ending.
  //
  // THE PROPERTY IT PROTECTED IS KEPT, and is now asserted where it actually
  // lives. The old rule protected "never a stale cover under a new title". That
  // is now guaranteed by the RESOLVER, which returns the picture and the words
  // from the SAME source -- a song's cover with the song's title, or the
  // channel's image with the programme's name -- so the two cannot disagree.
  // WS105 1 and WS105 2 below assert exactly that, and they can fail.
  //
  // What is asserted here is the part that did NOT change: the view must still
  // refuse to OPEN with no image at all.
  assert.ok(!/close\(\);/.test(body.slice(body.indexOf('const paint = () => {'),
      body.indexOf('const close = () => {'))),
    'the paint must not close the view on a gap -- the owner reported that as '
    + 'the view dying at every song boundary');
});

test('WS103 4: the view is sized from the mock-up and capped by the viewport', () => {
  // THE FAILURE THIS CATCHES: a fixed 334px that overflows a 320px phone, or a
  // size that is not the one the owner approved.
  const art = rules('.album-view-art');
  assert.equal(art.length, 1, '.album-view-art must have exactly one rule');
  assert.match(art[0], /width:\s*min\(334px, calc\(100vw - 56px\)\)/,
    'the artwork must be 334px, capped by the viewport so a small phone shrinks '
    + 'it rather than overflowing');
  assert.match(art[0], /height:\s*min\(334px, calc\(100vw - 56px\)\)/,
    'and square, or the cover is distorted');
  assert.match(art[0], /object-fit:\s*cover/,
    'the image must fill the box without letterboxing');

  // It must sit ABOVE the player (30) and the sheet overlay (40), because it can
  // be opened from a card as well as from the panel.
  const view = rules('.album-view');
  assert.equal(view.length, 1, '.album-view must have exactly one rule');
  const z = view[0].match(/z-index:\s*(\d+)/);
  assert.ok(z, 'the album view must declare a z-index');
  assert.ok(Number(z[1]) > 40,
    `the album view must sit above the sheet overlay (40); got ${z[1]}`);
});

test('WS103 5 (RESTATED WS104): the second line is what the row itself would say', () => {
  // THE FAILURE THIS CATCHES: an episode's big view showing a title and an
  // EMPTY second line, which reads as unfinished. An episode has no artist, so
  // the podcast name is the honest second line -- the same thing the row shows.
  //
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05 ----------------------
  // WHAT IT USED TO SAY: the fallback lived in `renderSongView`, which built the
  // view's arguments.
  //
  // WHY IT CHANGED: WS104 moved the whole decision into ONE resolver,
  // `resolveAlbumViewContent()`, so the view and the panel cannot disagree. The
  // requirement is unchanged and is asserted where it now lives.
  const body = fnDecl('resolveAlbumViewContent');
  assert.ok(/cur\.subtitle \|\| cur\.programName/.test(body),
    'an episode must fall back to the podcast name for the second line');
});

// ---------------------------------------------------------------------------
// WS104 — the album view follows the song, and carries the player's lower part
// ---------------------------------------------------------------------------
//
// OWNER: "add the lower part of the normal player to the album views. only the
// part of the image, and make sure that albums covers are not stuck when the
// song is played. it should change to next cover".

test('WS104 1: the view reads a RESOLVER, not a snapshot', () => {
  // THE FAILURE THIS CATCHES, and it was mine: WS103 built the view from a
  // SNAPSHOT. `src`, `title` and `artist` were read once, at open time, and
  // written into the DOM. The panel underneath repainted on every song change,
  // but the album view was not part of that -- so it kept showing the cover of
  // whatever was playing when it was opened. MEASURED: repainting the panel
  // with the view open left the view's `src` byte-identical.
  const body = fnDecl('openAlbumView');
  assert.ok(/resolveAlbumViewContent()/.test(body),
    'the view must read the resolver, not receive values');
  assert.ok(!/function openAlbumView\(\{/.test(body),
    'the view must take NO arguments -- a parameter is a snapshot by definition');
  // The paint must re-read on every call, not only on open.
  // WS174 (owner, 2026-12-13: "so it is a sync issue"): the content write is now
  // its own function so the 250 ms beat can drive it too — one resolver, read
  // more often. Asserted on BOTH callers, so a refactor that keeps `paint()`
  // re-reading while the beat goes back to lagging cannot pass.
  assert.ok(/const paintContent = \(\) => \{[\s\S]*?resolveAlbumViewContent\(\)/.test(body),
    'the content paint must re-read the resolver every time it runs');
  assert.ok(/const paint = \(\) => \{\s*paintContent\(\);/.test(body),
    'the full paint must call the content paint');
  assert.ok(/paintContent\(\);\s*syncSeekClone\(\);/.test(body),
    'and the view\'s beat must refresh the content as well as the clock');
});

test('WS104 2: the view is driven by the ONE repaint hook', () => {
  // THE FAILURE THIS CATCHES: a second call site. The panel already has exactly
  // one repaint hook and every writer calls it; a separate call for the album
  // view would be a second thing to remember, and a future writer could update
  // one and forget the other.
  const hook = fnDecl('repaintExpandPanel');
  assert.ok(/albumViewRepaint/.test(hook),
    'repaintExpandPanel must drive the album view too, or the two surfaces can '
    + 'describe different songs');
  // And the view must register itself, or the hook has nothing to call.
  const body = fnDecl('openAlbumView');
  assert.ok(/albumViewRepaint = paint;/.test(body),
    'the view must register its paint with the shared hook');
  assert.ok(/albumViewRepaint = null;/.test(body),
    'and clear it on close, or a closed view keeps being repainted');
});

test('WS104 3: the lower part is a MIRROR of the player, not a second set', () => {
  // THE FAILURE THIS CATCHES: a second implementation of the transport. The
  // real one carries the DVR clamping, the programme-skip wiring and the
  // seek-drag gesture; a copy would be a second answer to all of it.
  const body = fnDecl('openAlbumView');
  assert.ok(/cloneNode\(true\)/.test(body),
    'the lower part must be CLONED from the player, so it cannot drift');
  assert.ok(/rb\.click()/.test(body),
    'every cloned button must forward to its real counterpart');
  assert.ok(/album-view-seek/.test(body),
    'the mirrored seek bar must be marked read-only -- the drag gesture lives '
    + 'on the real bar, and a second implementation is what this avoids');
  // The mirror must be rebuilt on every paint, because renderPlayer() replaces
  // the real nodes.
  assert.ok(/mirrorControls\(\);/.test(body),
    'the mirror must be rebuilt on every paint, or it points at detached nodes '
    + 'after a renderPlayer()');
});

test('WS104 4: the mirrored part is re-coloured for the dark surface', () => {
  // THE FAILURE THIS CATCHES: clones carry the player's classes, and the
  // player's colours are dark-on-light. On the album view's dark surface the
  // transport would be invisible.
  const host = rules('.album-view-controls');
  assert.equal(host.length, 1, '.album-view-controls must have exactly one rule');
  assert.match(host[0], /width:\s*min\(334px, calc\(100vw - 56px\)\)/,
    'the mirrored part must be the same width as the cover, or it looks detached');
  const main = rules('.album-view-controls .player-btn-main');
  assert.equal(main.length, 1, 'the mirrored play button must be re-coloured');
  assert.match(main[0], /background:/,
    'the play button must get a background that reads on the dark surface');
  // ---- RESTATED (AGENTS.md 7b), owner 2026-12-05, WS108 ----
  // WHAT IT USED TO SAY: the mirrored seek bar must be `pointer-events: none`,
  // i.e. it must NOT accept a drag.
  //
  // WHY IT CHANGED: the owner reported "the slider is not working in the full
  // album mode ... no movements at all". A control that looks live and refuses
  // input is worse than no control. WS104's reasoning -- that a second drag
  // implementation would be a second answer to the same question -- was right
  // about the IMPLEMENTATION and wrong about the FEATURE.
  //
  // THE PROPERTY IT PROTECTED IS KEPT AND IS NOW STRONGER. The requirement was
  // never "this bar is inert"; it was "there must be exactly ONE implementation
  // of the drag". That is still true, and is now asserted directly: the clone
  // must FORWARD its pointer events to the real bar rather than re-implement
  // the gesture. So the bar is live AND there is still one implementation.
  const seek = rules('.album-view-controls .album-view-seek');
  assert.equal(seek.length, 1, 'the mirrored seek bar must be marked');
  assert.match(seek[0], /pointer-events:\s*auto/,
    'the mirrored seek bar must accept a drag -- the owner reported that it did '
    + 'nothing at all');
  const body = fnDecl('openAlbumView');
  assert.ok(/realBar\.dispatchEvent\(ev\)/.test(body),
    'the clone must FORWARD to the real bar, so there is still exactly one '
    + 'implementation of the drag gesture');
  assert.ok(/syncSeekClone\(\)/.test(body),
    'the clone must be re-synced from the real bar, or it is a snapshot frozen '
    + 'at the moment the view opened');
});

// ============================================================================
// WS105 (owner, 2026-12-05): "when a song is ended the album view dies, and
// doesn't sustain flipping to the next song or the radio channel or podcast
// cover."
//
// THE DEFECT THESE GUARD, and it was introduced by WS104: the resolver returned
// `null` whenever the playing song had no resolved cover, and the paint treated
// `null` as "close the view". So the view vanished at every song boundary --
// exactly the moment the owner was watching it.
//
// MEASURED IN THE BROWSER before the fix: with the view open on a live channel,
// a song boundary closed it. After the fix, the same driven run kept it open and
// flipped the picture from the song's cover to the channel's, labelled with the
// programme. These guards assert the SHAPE that makes that possible; the
// behaviour was measured separately and is reported as browser-proven.
// ============================================================================

test('WS105 1: a song with no cover falls back to the channel image, not to null', () => {
  // THE FAILURE THIS CATCHES: `if (!src) return null;` inside the song branch.
  // That single line is the whole defect -- it turns "this song's cover has not
  // arrived yet" into "there is nothing to show", and the paint then closes.
  const body = fnDecl('resolveAlbumViewContent');
  assert.ok(!/if \(!src\) return null;/.test(body),
    'the song branch must NOT return null when the cover is missing -- that is '
    + 'the line that killed the view at every song boundary');
  // The fallback must be the channel/podcast image, which is always present.
  assert.ok(/cur\.artwork/.test(body),
    'the resolver must fall back to the channel / podcast image');
  // And the song branch must be gated on the cover EXISTING, so a song without
  // one falls THROUGH to the fallback rather than returning early.
  assert.ok(/song && song\.title && songCover/.test(body),
    'the song branch must require the cover, so a coverless song falls through '
    + 'to the channel image instead of ending the view');
});

test('WS105 2: the fallback labels the channel image with the PROGRAMME, never the song', () => {
  // THE FAILURE THIS CATCHES: reusing the song's title under the channel's
  // picture. That is R6 in a new place -- the right words under a stranger's
  // face -- and it is the one way this fallback could be worse than closing.
  const body = fnDecl('resolveAlbumViewContent');
  // The fallback return must be built from `cur`, not from `song`.
  // WS173: the branch no longer begins with a null return, so the slice starts
  // at the fallback's own comment-anchored title lines — the first statement
  // after the song branch's closing brace.
  const fallbackAt = body.indexOf('const title = isEpisode');
  assert.notEqual(fallbackAt, -1, 'the fallback branch must exist');
  const fallback = body.slice(fallbackAt);
  assert.ok(fallback.length > 0, 'the fallback branch must exist');
  assert.match(fallback.slice(fallback.indexOf('const title =')), /src: cur\.artwork \|\| null/,
    'the fallback picture must be the channel / podcast image, or none');
  // NOT a literal `title: song.title` check. A first version of this guard
  // asserted exactly that string, and the mutation `title: (song && song.title)
  // || title` sailed through it -- a guard that names one spelling of a mistake
  // only catches that spelling. The property is "the fallback does not consult
  // the song AT ALL", so that is what is asserted.
  assert.ok(!/\bsong\b/.test(fallback),
    'the fallback must not consult the song at all -- the picture is the '
    + 'channel\'s, so every word beside it must come from the channel too');
  assert.match(fallback.slice(fallback.indexOf('const title =')), /cur\.(title|_srProgramTitle)/,
    'the fallback must label the channel image with the programme / podcast name');
});

test('WS105 3: a gap in the data does not close the view', () => {
  // THE FAILURE THIS CATCHES: `if (!now || !now.src) { close(); return; }`.
  // A song boundary is a moment, not an ending: the next paint almost always
  // has something, and a surface that dismisses itself is a surface the owner
  // cannot trust to stay open. The view is closed by the USER only.
  const body = fnDecl('openAlbumView');
  const paintStart = body.indexOf('const paint = () => {');
  assert.notEqual(paintStart, -1, 'the paint function must exist');
  const paint = body.slice(paintStart, body.indexOf('const close = () => {'));
  assert.ok(!/close\(\);/.test(paint),
    'the paint must never close the view -- only the user closes it');
  // It must still do the useful work when there is nothing new to draw.
  // It must still do the useful work when there is nothing new to draw.
  // WS174: the no-track guard now only stops the CONTENT write; the mirror is
  // rebuilt by `paint()` unconditionally, which is the same property asserted
  // more tightly (it can no longer depend on the content branch running).
  const content = body.slice(body.indexOf('const paintContent = () => {'),
    body.indexOf('const paint = () => {'));
  assert.match(content, /if \(!now\) return;/,
    'a content paint with no track must not close, blank or write anything');
  assert.match(paint, /const paint = \(\) => \{\s*paintContent\(\);[\s\S]*?mirrorControls\(\);/,
    'the mirror must be rebuilt on every paint, whatever the content did');
  // WS173: and a track that HAS no picture must keep whatever was last drawn
  // rather than blanking the box — the ♪ note appears only for a view that has
  // never had a picture at all.
  assert.match(content, /else if \(!artImg\.getAttribute\('src'\) && !artNote\.isConnected\)/,
    'the note may only appear before any picture has arrived; a gap keeps the '
    + 'last picture, which is the WS105 rule');
});
