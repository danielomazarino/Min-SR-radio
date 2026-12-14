import { test } from 'node:test';
// WS150: card copy is translated through tr(); `new Function` sandboxes have no
// module scope, so the extracted code resolves it on the global object.
globalThis.tr = (sv) => sv;
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const CSS_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);
const CSS = stripComments(CSS_RAW);

// ---------------------------------------------------------------------------
// WS117 — cards STACK, they do not replace.
//
// OWNER, 2026-12-06, relaying the tester: "he can't go back to the full tableu
// card after pressing on the filter button. you only added a card close button.
// the tester says it is the same issue when he longpressing a podcast episode to
// read the episode info card, there he can't go back either to the tableu."
//
// THE DEFECT, measured in the driven browser before the change: every card
// opener ended with `$sheetRoot.textContent = ''`, so opening a second card
// DESTROYED the first one's DOM. There was nothing to go back to.
//
// These tests EXECUTE the real `openContextCard` and the real `closeAllCards`
// against a DOM stub (AGENTS.md §2/§7). A source-text assertion could not tell
// "the parent was hidden" from "the parent was destroyed and a lookalike was
// rebuilt" — and that distinction IS the fix. The stub therefore keeps node
// identity, so a rebuild would be visible as a different object.
// ---------------------------------------------------------------------------

/** Extract a function by brace matching, handling `async` and arrow consts. */
function grab(name, src = APP) {
  const decl = src.indexOf(`function ${name}(`);
  const asyncDecl = src.indexOf(`async function ${name}(`);
  const arrow = src.indexOf(`const ${name} = `);
  let from = -1;
  if (asyncDecl !== -1) from = asyncDecl;
  else if (decl !== -1) from = decl;
  else if (arrow !== -1) from = arrow;
  assert.notEqual(from, -1, `${name} must exist in app.js`);
  let i = src.indexOf('(', from);
  let p = 0;
  for (; i < src.length; i++) {
    if (src[i] === '(') p++;
    else if (src[i] === ')') { p--; if (p === 0) { i++; break; } }
  }
  while (i < src.length && src[i] !== '{') i++;
  let d = 0, end = i;
  for (; i < src.length; i++) {
    if (src[i] === '{') d++;
    else if (src[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  return src.slice(from, end + 1);
}

// ---------------------------------------------------------------------------
// A DOM stub that keeps NODE IDENTITY.
//
// This is the whole point: the fix is "the parent's nodes are never touched",
// so the stub must be able to answer "is this the same object as before?".
// A stub that rebuilt nodes on every read would make the fix untestable.
// ---------------------------------------------------------------------------

function makeStyle() {
  // The real code writes BOTH ways: `style.setProperty('--card-grab-h', ...)`
  // for custom properties, and `document.body.style.overflow = 'hidden'` for
  // the scroll lock. A stub with only setProperty would report the lock as
  // never taken, which is a false failure about a real behaviour.
  const props = new Map();
  const target = {
    setProperty: (k, v) => props.set(k, v),
    getPropertyValue: (k) => props.get(k) || '',
    _props: props,
  };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      return props.get(k);
    },
    set(t, k, v) {
      if (k in t) { t[k] = v; return true; }
      props.set(k, v);
      return true;
    },
  });
}

function makeDocument() {
  const node = (tag) => {
    const n = {
      tag, children: [], attrs: {}, listeners: {}, className: '', innerHTML: '',
      hidden: false, value: '', disabled: false, parentElement: null,
      style: makeStyle(),
      // Geometry: the real card measures these. Non-zero so the WS117
      // "skip the write while hidden" guard does not swallow every call.
      offsetHeight: 51,
      offsetParent: {},
      classList: {
        _s: new Set(),
        add(c) { this._s.add(c); },
        remove(c) { this._s.delete(c); },
        contains(c) { return this._s.has(c); },
      },
      setAttribute(k, v) {
        n.attrs[k] = String(v);
        if (k === 'disabled') n.disabled = true;
        if (k === 'hidden') n.hidden = true;
      },
      getAttribute(k) { return n.attrs[k]; },
      appendChild(c) {
        if (c.parentElement) c.remove();
        n.children.push(c);
        c.parentElement = n;
        return c;
      },
      insertBefore(c, ref) {
        const i = n.children.indexOf(ref);
        if (i === -1) n.children.push(c); else n.children.splice(i, 0, c);
        c.parentElement = n;
        return c;
      },
      remove() {
        if (n.parentElement) {
          const i = n.parentElement.children.indexOf(n);
          if (i !== -1) n.parentElement.children.splice(i, 1);
          n.parentElement = null;
        }
      },
      addEventListener(t, fn) { (n.listeners[t] ||= []).push(fn); },
      removeEventListener(t, fn) {
        const l = n.listeners[t];
        if (!l) return;
        const i = l.indexOf(fn);
        if (i !== -1) l.splice(i, 1);
      },
      fire(t, ev = {}) {
        const assigned = n['on' + t];
        const e = { target: n, stopPropagation() {}, preventDefault() {}, ...ev };
        if (typeof assigned === 'function') assigned(e);
        for (const fn of [...(n.listeners[t] || [])]) fn(e);
      },
      // Selector support for the two forms the card code actually uses:
      // `.class` (the header helpers) and a bare tag name (`button`, used to
      // assert the header's control ORDER). A class-only stub would silently
      // return nothing for 'button' and the order test would pass vacuously.
      querySelector(sel) {
        const hit = n.querySelectorAll(sel);
        return hit.length ? hit[0] : null;
      },
      querySelectorAll(sel) {
        const isClass = sel.startsWith('.');
        const want = isClass ? sel.slice(1) : sel.toLowerCase();
        const out = [];
        const walk = (x) => {
          for (const c of x.children || []) {
            const ok = isClass
              ? (typeof c.className === 'string' && c.className.split(/\s+/).includes(want))
              : String(c.tag).toLowerCase() === want;
            if (ok) out.push(c);
            walk(c);
          }
        };
        walk(n);
        return out;
      },
    };
    Object.defineProperty(n, 'textContent', {
      get() { return n._text || ''; },
      set(v) { n._text = v; if (v === '') n.children.length = 0; },
    });
    Object.defineProperty(n, 'firstChild', {
      get() { return n.children[0] || null; },
    });
    return n;
  };
  const doc = {
    createElement: node,
    createTextNode: (t) => ({ text: t, children: [] }),
    body: node('body'),
    documentElement: node('html'),
    listeners: {},
    addEventListener(t, fn) { (doc.listeners[t] ||= []).push(fn); },
    removeEventListener(t, fn) {
      const l = doc.listeners[t];
      if (!l) return;
      const i = l.indexOf(fn);
      if (i !== -1) l.splice(i, 1);
    },
    fire(t, ev = {}) {
      for (const fn of [...(doc.listeners[t] || [])]) fn({ key: undefined, ...ev });
    },
  };
  return doc;
}

/**
 * Build a world with the REAL openContextCard, the REAL closeAllCards and the
 * REAL cardStack, over a DOM stub.
 *
 * `enableSwipeToClose` is stubbed: it is a gesture binding, it is not what this
 * change is about, and driving synthetic touch sequences through it would test
 * the gesture code rather than the stack.
 */
function makeCardWorld() {
  const doc = makeDocument();
  const sheetRoot = doc.createElement('div');
  const win = {
    innerWidth: 390,
    innerHeight: 844,
    listeners: {},
    addEventListener(t, fn) { (win.listeners[t] ||= []).push(fn); },
    removeEventListener(t, fn) {
      const l = win.listeners[t];
      if (!l) return;
      const i = l.indexOf(fn);
      if (i !== -1) l.splice(i, 1);
    },
  };
  const factory = new Function('deps', `
    const { document, window, getComputedStyle, $sheetRoot, enableSwipeToClose,
            loadSavedEpisodes, removeSavedEpisode, showToast, playTrack,
            formatTime, fmtDur, safeStr, episodeSharePayload,
            buildShareButton } = deps;
    ${grab('el')}
    const cardStack = [];
    // WS140: openContextCard now pushes and pops through these two, so the
    // harness must supply them exactly as the app does -- one push site and one
    // pop site for EVERY surface that joins the stack.
    ${grab('pushCardEntry')}
    ${grab('popCardEntry')}
    ${grab('closeAllCards')}
    ${grab('mountTopLevelSurface')}
    ${grab('openContextCard')}
    ${grab('savedEpisodesForPod')}
    ${grab('groupSavedByPodcast')}
    ${grab('openSavedEpisodesCard')}
    // WS185: the episode card now also offers the app link, so the harness
    // supplies that share's three pieces and a fixed origin.
    const location = { origin: 'https://example.test', pathname: '/Min-SR-radio/', search: '' };
    const APP_SHARE_SVG = '';
    ${grab('appEpisodeLink')}
    ${grab('appSharePayload')}
    ${grab('buildAppShareButton')}
    ${grab('openEpisodeInfoCard')}
    ${grab('savedRow')}
    ${grab('descriptionParagraphs')}
    const SAVED_EPISODES_KEY = 'minradio.savedepisodes.v1';
    const SAVED_EPISODES_MAX = 200;
    const BOOKMARK_FILLED_SVG = '<svg></svg>';
    const BOOKMARK_OUTLINE_SVG = '<svg></svg>';
    return { openContextCard, closeAllCards, mountTopLevelSurface, cardStack,
             openSavedEpisodesCard, openEpisodeInfoCard };
  `);
  const world = factory({
    document: doc,
    window: win,
    getComputedStyle: () => ({ getPropertyValue: () => '0px' }),
    $sheetRoot: sheetRoot,
    enableSwipeToClose: () => {},
    // Dependencies of the two card openers under test. Each is a stub because
    // the property being asserted is "the card is PUSHED", not "the episode
    // list renders" -- that is WS114's and WS96's job.
    loadSavedEpisodes: () => [],
    removeSavedEpisode: () => true,
    showToast: () => {},
    playTrack: () => {},
    formatTime: () => null,
    fmtDur: () => null,
    safeStr: (v, n) => (typeof v === 'string' ? v.slice(0, n) : ''),
    episodeSharePayload: () => null,
    buildShareButton: () => null,
  });
  world._doc = doc;
  world._root = sheetRoot;
  world._win = win;
  return world;
}

/** Open a card and return the overlay node it mounted. */
function open(world, title) {
  world.openContextCard({
    title,
    subtitle: 'test',
    image: null,
    buildBody: (body) => { body.appendChild(world._doc.createElement('div')); },
  });
  return world._root.children[world._root.children.length - 1];
}

const titleOf = (overlay) => {
  const t = overlay.querySelector('.sheet-title');
  return t ? t.textContent : null;
};

// ---------------------------------------------------------------------------
// 1. The parent SURVIVES
// ---------------------------------------------------------------------------

test('WS117 1: a card opened from a card keeps the parent in the DOM', () => {
  // THE DEFECT. Before the fix the parent was wiped, so this assertion is the
  // one that would have failed: `root.children.length` was 1 after opening the
  // child, and the parent node was detached.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  assert.equal(w._root.children.length, 1, 'the first card is mounted');

  const child = open(w, 'Sparade avsnitt');
  assert.equal(w._root.children.length, 2,
    'the child must be ADDED, not replace the parent');
  assert.equal(w._root.children[0], parent,
    'the parent must still be the same node, in the same position');
  assert.equal(w._root.children[1], child, 'the child sits on top');
});

test('WS117 2: the parent is HIDDEN while the child is open, not merely behind it', () => {
  // Two cards painted on top of each other would be worse than the defect.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  assert.equal(parent.hidden, false, 'the first card is visible');

  open(w, 'Sparade avsnitt');
  assert.equal(parent.hidden, true,
    'the parent must be hidden, or both cards paint at once');
});

test('WS117 3: the parent keeps its own content while the child is open', () => {
  // The property that makes "back" exact rather than a re-fetch: the parent's
  // nodes are untouched. A rebuild would produce a different node object.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  const parentBody = parent.querySelector('.card-body');
  const marker = w._doc.createElement('span');
  marker.textContent = 'filter-text-kärlek';
  parentBody.appendChild(marker);

  open(w, 'Sparade avsnitt');

  assert.equal(parent.querySelector('.card-body'), parentBody,
    'the parent body must be the SAME node');
  assert.ok(parentBody.children.includes(marker),
    'the parent content must be untouched, so a filter box keeps its text');
});

// ---------------------------------------------------------------------------
// 2. The back control
// ---------------------------------------------------------------------------

test('WS117 4: a card opened from a card HAS a back control', () => {
  const w = makeCardWorld();
  open(w, 'P3 Soul');
  const child = open(w, 'Sparade avsnitt');
  const back = child.querySelector('.sheet-back');
  assert.ok(back, 'the child must offer a way back to the card it came from');
  assert.equal(back.getAttribute('aria-label'), 'Tillbaka',
    'the back control must be labelled for a screen reader');
});

test('WS117 5: a TOP-LEVEL card has the same left arrow, which closes it', () => {
  // WS121 (owner): the left arrow is on EVERY card. With no parent it closes
  // the card -- the only honest meaning of "back" at the top level, and the
  // fix for "the top card is not in the functionalities".
  const w = makeCardWorld();
  const first = open(w, 'P3 Soul');
  const back = first.querySelector('.sheet-back');
  assert.ok(back, 'the top-level card must carry the same left arrow as a child');
  assert.equal(back.getAttribute('aria-label'), 'Tillbaka');
  back.fire('click');
  assert.equal(w.cardStack.length, 0, 'at the top level the arrow closes the card');
  assert.equal(w._root.children.length, 0, 'and the card leaves the DOM');
});

test('WS117 6: the back control is at the START of the header, the close at the END', () => {
  // They are different actions and must not be adjacent: back returns to the
  // card you came from, close dismisses the whole stack.
  const w = makeCardWorld();
  open(w, 'P3 Soul');
  const child = open(w, 'Sparade avsnitt');
  const header = child.querySelector('.sheet-header');
  const buttons = header.querySelectorAll('button');
  assert.equal(buttons[0].className, 'sheet-back',
    'back must be the FIRST control in the header');
  assert.equal(buttons[buttons.length - 1].className, 'sheet-close',
    'close must remain the LAST control in the header');
});

// ---------------------------------------------------------------------------
// 3. Back restores the parent
// ---------------------------------------------------------------------------

test('WS117 7: back removes the child and un-hides the parent', () => {
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  const child = open(w, 'Sparade avsnitt');

  child.querySelector('.sheet-back').fire('click');

  assert.equal(w._root.children.length, 1, 'only the parent must remain');
  assert.equal(w._root.children[0], parent, 'and it must be the SAME parent node');
  assert.equal(parent.hidden, false, 'the parent must be visible again');
  assert.equal(w.cardStack.length, 1, 'the stack must be back to one card');
});

test('WS117 8: back from a three-deep stack returns ONE level, not to the top', () => {
  // The tester's flow can be three deep: tablå -> episode info -> share. Back
  // must behave like a browser's back, one step at a time.
  const w = makeCardWorld();
  const a = open(w, 'P3');
  const b = open(w, 'Ekot');
  const c = open(w, 'Avsnitt');
  assert.equal(w.cardStack.length, 3);

  c.querySelector('.sheet-back').fire('click');
  assert.equal(w.cardStack.length, 2, 'one level back');
  assert.equal(b.hidden, false, 'the middle card is visible again');
  assert.equal(a.hidden, true, 'the bottom card is still hidden');

  b.querySelector('.sheet-back').fire('click');
  assert.equal(w.cardStack.length, 1, 'one more level back');
  assert.equal(a.hidden, false, 'the bottom card is visible again');
});

test('WS117 9: closing the TOP card with its close control also reveals the parent', () => {
  // The close control and the back control differ in intent, but on a child
  // card both must leave the parent reachable -- otherwise the tester's
  // complaint survives for anyone who reaches for the ✕.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  const child = open(w, 'Sparade avsnitt');

  child.querySelector('.sheet-close').fire('click');

  assert.equal(w._root.children.length, 1);
  assert.equal(parent.hidden, false, 'the parent must come back');
});

test('WS117 10: closing the LAST card releases the scroll lock', () => {
  const w = makeCardWorld();
  const only = open(w, 'P3 Soul');
  assert.equal(w._doc.body.style._props.get('overflow'), 'hidden',
    'an open card must lock the page behind it');

  only.querySelector('.sheet-close').fire('click');
  assert.equal(w._root.children.length, 0, 'the root must be empty');
  assert.equal(w._doc.body.style._props.get('overflow'), '',
    'the lock must be released when nothing is open');
});

test('WS117 11: a top-level SURFACE clears the stack with the DOM it described', () => {
  // THE REAL RISK, and it was a genuine bug in the first version of this fix.
  //
  // The settings sheet, the sleep timer, the news reader and the About page all
  // wipe `$sheetRoot`. If they wipe the DOM but leave the stack, the stack then
  // describes nodes that are no longer in the document: the next card thinks it
  // has a parent, hides a detached node, and renders a back control that goes
  // nowhere.
  //
  // MEASURED before the fix: open a card, open the settings sheet, open a card
  // again -> stack 3, root 1 node.
  const w = makeCardWorld();
  open(w, 'P3 Soul');
  open(w, 'Sparade avsnitt');
  assert.equal(w.cardStack.length, 2, 'two cards are stacked');

  // A top-level surface takes the root.
  const settings = w._doc.createElement('div');
  settings.className = 'sheet-overlay';
  w.mountTopLevelSurface(settings);

  assert.equal(w.cardStack.length, 0,
    'the stack must be cleared with the DOM it described');
  assert.equal(w._root.children.length, 1, 'only the new surface is mounted');

  // And the next card must be a genuine top-level card: the same left arrow,
  // whose click closes it (WS121), not a back that goes nowhere.
  const fresh = open(w, 'P1');
  assert.equal(w.cardStack.length, 1, 'the new card is the only entry');
  const back = fresh.querySelector('.sheet-back');
  assert.ok(back, 'the top-level card carries the left arrow too');
  back.fire('click');
  assert.equal(w.cardStack.length, 0, 'with no parent the arrow closes the card');
});

test('WS117 11b: every top-level surface mounts through the shared helper', () => {
  // Structural, and it is what keeps the fix from being undone by the next
  // surface someone adds: there must be no remaining "wipe the root then
  // append" pair outside the two places that legitimately own it.
  // The property that matters is not the raw count of wipes -- a close handler
  // legitimately clears the root too. It is that no surface WIPES AND APPENDS
  // outside the two places that own that pair: mountTopLevelSurface, and
  // openContextCard's top-level branch (which clears the stack itself).
  const pairs = (APP.match(/\$sheetRoot\.textContent = '';\s*\$sheetRoot\.appendChild\(overlay\);/g) || []).length;
  assert.equal(pairs, 2,
    `exactly two places may wipe-and-append (found ${pairs}); every other `
    + 'surface must go through mountTopLevelSurface so the stack is cleared');
  // WS119c: the last-playback prompt is an openContextCard() surface, so it
  // goes through the same helper (and the same stack) rather than mounting its
  // own overlay. The count of direct mounts is therefore back to six.
  const mounts = (APP.match(/mountTopLevelSurface\(overlay\)/g) || []).length;
  assert.equal(mounts, 6,
    `all six direct top-level mounts must use the shared helper (found ${mounts})`);
});

// ---------------------------------------------------------------------------
// 4. Escape closes ONE card
// ---------------------------------------------------------------------------

test('WS117 12: Escape closes only the TOP card', () => {
  // Every card binds its own keydown listener. Without the identity guard one
  // Escape press would collapse the whole stack.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  open(w, 'Sparade avsnitt');
  assert.equal(w.cardStack.length, 2);

  w._doc.fire('keydown', { key: 'Escape' });

  assert.equal(w.cardStack.length, 1, 'Escape must close exactly one card');
  assert.equal(parent.hidden, false, 'and reveal the parent');
});

test('WS117 13: Escape on a single card closes it', () => {
  const w = makeCardWorld();
  open(w, 'P3 Soul');
  w._doc.fire('keydown', { key: 'Escape' });
  assert.equal(w.cardStack.length, 0);
  assert.equal(w._root.children.length, 0);
});

// ---------------------------------------------------------------------------
// 5. Play dismisses EVERYTHING
// ---------------------------------------------------------------------------

test('WS117 14: closeAllCards dismisses every card, not just the top one', () => {
  // Before the stack existed, "close then play" wiped the root and dismissed
  // everything as a side effect. With a stack, close() on a child correctly
  // reveals its parent -- which is right for Back and WRONG for Play. Starting
  // an episode must leave the screen clear.
  const w = makeCardWorld();
  open(w, 'P3 Soul');
  open(w, 'Sparade avsnitt');
  open(w, 'Avsnitt');
  assert.equal(w.cardStack.length, 3);

  w.closeAllCards();

  assert.equal(w.cardStack.length, 0, 'the stack must be empty');
  assert.equal(w._root.children.length, 0, 'the root must be empty');
  assert.equal(w._doc.body.style.overflow, '',
    'the lock must be released');
});

test('WS117 15: every PLAY path dismisses all cards, and no play path uses bare close()', () => {
  // A play path that called `close()` would now reveal the parent card instead
  // of clearing the screen -- a regression introduced by this very change, so
  // it is guarded explicitly.
  //
  // The four play surfaces: the tablå row, the SR episode row, the iTunes
  // episode row, the saved-episode row, plus the info card's Spela button.
  const playPaths = [
    ['tablå row', /row\.onclick = async \(\) => \{\s*closeAllCards\(\);/],
    ['SR episode row', /if \(audioUrl\) \{\s*row\.onclick = \(\) => \{\s*closeAllCards\(\);/],
    ['iTunes episode row', /if \(ep\.audioUrl\) \{\s*row\.onclick = \(\) => \{\s*closeAllCards\(\);/],
    ['saved-episode row', /if \(e\.audioUrl\) \{\s*row\.onclick = \(\) => \{\s*closeAllCards\(\);/],
    ['info card Spela', /onclick: \(\) => \{ closeAllCards\(\); playTrack\(playArgs\(\)\); \}/],
  ];
  for (const [name, re] of playPaths) {
    assert.match(APP, re, `${name} must dismiss every card before playing`);
  }
  // And the negative: no play path may still call the single-card close.
  assert.doesNotMatch(APP, /row\.onclick = \(\) => \{\s*close\(\);\s*playTrack/,
    'no play path may use the single-card close, which would reveal the parent');
});

// ---------------------------------------------------------------------------
// 6. The CSS mechanism
// ---------------------------------------------------------------------------

test('WS117 16: a hidden overlay is actually hidden', () => {
  // THE TRAP. `.sheet-overlay { display: flex }` beats the UA stylesheet's
  // `[hidden] { display: none }` on specificity, so `hidden` alone would leave
  // the parent PAINTED UNDERNEATH the child -- two cards on screen at once.
  //
  // MEASURED in the driven browser: without this rule the parent overlay still
  // reported `display: flex` and a non-zero box while carrying `hidden`.
  const rule = /\.sheet-overlay\[hidden\]\s*\{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'a hidden overlay must have its own rule');
  assert.match(rule[1], /display:\s*none\s*!important/,
    'the rule must beat the overlay\'s own display:flex, which needs !important');
});

test('WS117 17: the back control is the same 44px header family as the star', () => {
  // It must not grow the header. The star and the bookmark are 44px; a back
  // control of a different size would change the header height on exactly the
  // cards that have one.
  const rule = /\.sheet-back\s*\{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'the back control must have its own rule');
  assert.match(rule[1], /width:\s*44px/, 'the back control must be 44px wide');
  assert.match(rule[1], /height:\s*44px/, 'the back control must be 44px tall');
  assert.match(rule[1], /border-radius:\s*50%/, 'and round, like its neighbours');
  // The glyph is the same 22px as the star's and the bookmark's.
  const svg = /\.sheet-back svg\s*\{([^}]*)\}/.exec(CSS);
  assert.ok(svg, 'the back glyph must have its own rule');
  assert.match(svg[1], /width:\s*22px/, 'the glyph must match the star\'s 22px');
});

// ---------------------------------------------------------------------------
// 7. The two reported surfaces specifically
// ---------------------------------------------------------------------------

test('WS117 18: the saved-episodes view is opened as a CHILD, not a replacement', () => {
  // The tester's first report: "can't go back to the full tableu card after
  // pressing on the filter button".
  //
  // DRIVEN, not asserted on source text. An earlier version of this test only
  // checked that `openContextCard(` appeared in the function body -- and a
  // mutation that made the function `return` immediately still passed, because
  // the call was still THERE, just never reached. That is the AGENTS.md §7a
  // defect exactly: proving the call exists is not proving it executes.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  assert.equal(w.cardStack.length, 1);

  w.openSavedEpisodesCard({ id: 2680, name: 'P3 Soul' });

  assert.equal(w.cardStack.length, 2,
    'the saved view must be PUSHED onto the stack, not replace the parent');
  assert.equal(parent.hidden, true, 'and the parent must be hidden behind it');
  assert.ok(w._root.children[1].querySelector('.sheet-back'),
    'the saved view must offer a way back to the podcast card');
});

test('WS117 19: the episode info card is opened as a CHILD, not a replacement', () => {
  // The tester's second report: "the same issue when he longpressing a podcast
  // episode to read the episode info card". Driven, for the same reason as 18.
  const w = makeCardWorld();
  const parent = open(w, 'P3 Soul');
  assert.equal(w.cardStack.length, 1);

  w.openEpisodeInfoCard(
    { title: 'Ett avsnitt', description: 'text', publishDateUtc: null, duration: null, artwork: null },
    { name: 'P3 Soul' },
    null,
  );

  assert.equal(w.cardStack.length, 2,
    'the info card must be PUSHED onto the stack, not replace the parent');
  assert.equal(parent.hidden, true, 'and the parent must be hidden behind it');
  assert.ok(w._root.children[1].querySelector('.sheet-back'),
    'the info card must offer a way back to the podcast card');
});

test('WS117 20: the stack is the single source of truth for what is open', () => {
  // Structural, and it is what keeps the pop honest: the stack is pushed in
  // exactly one place and popped in exactly one place, so no other code path
  // can leave it describing DOM that is not there.
  const pushes = (APP.match(/cardStack\.push\(/g) || []).length;
  const splices = (APP.match(/cardStack\.splice\(/g) || []).length;
  assert.equal(pushes, 1, 'the stack must be pushed in exactly one place');
  assert.equal(splices, 1, 'and popped in exactly one place');
  // The pop must be keyed on identity, not on "am I last": a stale handler
  // firing after its parent went away must not pop somebody else's entry.
  assert.match(APP, /const at = cardStack\.indexOf\(entry\);/,
    'the pop must find its OWN entry, not assume it is the last one');
});
