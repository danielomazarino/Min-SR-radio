import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_RAW = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const APP = stripComments(APP_RAW);

// ---------------------------------------------------------------------------
// WS124 — the app-switcher swipe must not disturb the player.
//
// OWNER, 2026-12-07: "when swiping up from to bottom of the screen to go to
// another open app ... the expanded player every time moves down and stays in
// a half closed mode ... i would prefer if the player almost stays in the mode
// it is in instead."
//
// Two protections: the iOS home-indicator strip never starts a player drag, and
// a gesture the system steals (touchcancel/pointercancel/hidden/blur) restores
// the panel mode the player was in instead of leaving the drag's half-open panel.
// ---------------------------------------------------------------------------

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

test('WS124: the home-indicator strip never starts a player drag', () => {
  const start = grab('onTouchStart');
  assert.match(start, /--safe-bottom/, 'the strip height is the measured safe area');
  assert.match(start, /ignored = .*innerHeight/, 'a touch in the strip is ignored');
  assert.match(start, /if \(ignored\) return/);
  assert.match(grab('onTouchMove'), /if \(ignored\) return/,
    'a move after an ignored start must not drag either');
  assert.match(grab('finish'), /if \(ignored\)/,
    'the release of an ignored touch must not commit or spring back');
});

test('WS124: a cancelled drag restores the pre-gesture panel', () => {
  const finish = grab('finish');
  assert.match(finish, /e\.type === 'touchcancel'/);
  assert.match(finish, /restorePanelAfterCancel\(\)/);
  const restore = grab('restorePanelAfterCancel');
  assert.match(restore, /hadPanel/, 'the pre-gesture mode must be captured');
  assert.match(restore, /panel\.style\.height = ''/, 'an open panel stays open at its settled height');
  assert.match(restore, /panel\.remove\(\)/, 'a panel the drag created is folded away');
  assert.match(restore, /setExpandOpen\(false\)/);
});

test('WS124: every stolen-touch path restores the panel', () => {
  ['onPointerCancel', 'onHidden', 'onBlur'].forEach((name) => {
    const src = grab(name);
    assert.match(src, /releaseDragStyles\(\)/, `${name} must reset the transform`);
    assert.match(src, /restorePanelAfterCancel\(\)/, `${name} must restore the panel mode`);
  });
});

// ---------------------------------------------------------------------------
// WS241 — dragging the expanded info panel down must fold the panel, not move
// the panel and player together or minimize the player.
//
// The panel has its own enableSwipeToClose() fold gesture. Its touch events
// also bubble into enablePlayerGestures() on the player, which used to move
// the whole player as well and commit minimize on a quick drag. The panel must
// own touches that start inside it; the player gesture must ignore those.
// ---------------------------------------------------------------------------
function extractEnablePlayerGestures() {
  const decl = APP.indexOf('function enablePlayerGestures(');
  assert.notEqual(decl, -1, 'enablePlayerGestures must exist');
  let i = APP.indexOf('(', decl);
  let p = 0;
  for (; i < APP.length; i++) {
    if (APP[i] === '(') p++;
    else if (APP[i] === ')') { p--; if (p === 0) { i++; break; } }
  }
  while (i < APP.length && APP[i] !== '{') i++;
  let d = 0, end = i;
  for (; i < APP.length; i++) {
    if (APP[i] === '{') d++;
    else if (APP[i] === '}') { d--; if (d === 0) { end = i; break; } }
  }
  return APP.slice(decl, end + 1);
}

function gestureHarness(playerPreview) {
  const makeClassList = () => ({
    added: [], removed: [],
    add(n) { this.added.push(n); },
    remove(n) { this.removed.push(n); },
  });
  const surface = {
    classList: makeClassList(),
    style: {},
    _handlers: {},
    addEventListener(type, fn) { this._handlers[type] = fn; },
    removeEventListener() {},
    querySelector() { return null; },
  };
  const bodyClass = makeClassList();
  const noop = () => {};
  const windowStub = { innerHeight: 800, addEventListener: noop };
  const documentStub = {
    body: { classList: bodyClass },
    documentElement: {},
    hidden: false,
    addEventListener: noop,
  };
  const getComputedStyleStub = () => ({ getPropertyValue: () => '0' });
  const factory = new Function(
    'window', 'document', 'getComputedStyle', 'metaDiagCountAdd', 'metaDiagCountRemove', 'playerPreview',
    `${extractEnablePlayerGestures()}; return enablePlayerGestures;`,
  );
  const enable = factory(windowStub, documentStub, getComputedStyleStub, noop, noop, playerPreview);
  return { enable, surface, bodyClass, handlers: surface._handlers };
}

test('WS241: a drag starting in the open panel never drives the player gesture', () => {
  const { enable, surface, bodyClass, handlers } = gestureHarness();
  let minimized = 0, expanded = 0;
  enable(surface, { onExpand: () => expanded++, onMinimize: () => minimized++ });
  const panelTarget = { closest: (sel) => (sel === '.player-expand' ? {} : null) };
  let prevented = false;
  handlers.touchstart({ touches: [{ clientX: 100, clientY: 500 }], target: panelTarget });
  handlers.touchmove({
    touches: [{ clientX: 100, clientY: 650 }],
    preventDefault() { prevented = true; },
  });
  assert.equal(surface.style.transform, undefined,
    'the player must not translate while the panel fold gesture owns the drag');
  assert.equal(prevented, false,
    'the player gesture must not preventDefault a panel drag');
  assert.ok(!surface.classList.added.includes('gesture-owning'),
    'the player must not claim gesture ownership from inside the panel');
  assert.ok(!bodyClass.added.includes('player-gesture-lock'),
    'the panel drag must not lock page scroll through the player gesture');
  handlers.touchend({ type: 'touchend', changedTouches: [{ clientY: 650 }] });
  assert.equal(minimized, 0, 'a quick panel drag must not minimize the player');
  assert.equal(expanded, 0, 'a panel drag must not trigger expand again');
});

test('WS241: a drag starting on the player itself still minimizes normally', () => {
  const { enable, surface, handlers } = gestureHarness();
  let minimized = 0;
  enable(surface, { onExpand: () => {}, onMinimize: () => minimized++ });
  const playerTarget = { closest: () => null };
  handlers.touchstart({ touches: [{ clientX: 100, clientY: 620 }], target: playerTarget });
  handlers.touchmove({
    touches: [{ clientX: 100, clientY: 700 }],
    preventDefault() {},
  });
  assert.equal(surface.style.transform, 'translateY(80px)');
  handlers.touchend({ type: 'touchend', changedTouches: [{ clientY: 700 }] });
  assert.equal(minimized, 1, 'a quick downward flick on the player still minimizes');
});

test('WS241: the panel drops its height animation while the finger drives it', () => {
  const css = stripComments(fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8'));
  assert.match(
    css,
    /\.player\.gesture-owning \.player-expand \{[^}]*transition:\s*none;[^}]*animation:\s*none;[^}]*\}/s,
    'the opening panel must not animate height or translate while gesture-owning',
  );
});

function expandedDrag() {
  const handlers = {};
  const classes = new Set();
  const panel = {
    classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
    matches: selector => selector === '.player-expand',
    getBoundingClientRect: () => ({ height: 150, top: 450 }),
    addEventListener: (name, fn, options) => {
      if (name === 'touchmove') assert.equal(options.passive, false);
      handlers[name] = fn;
    },
    style: {},
  };
  const source = APP_RAW.slice(APP_RAW.indexOf('function enableSwipeToClose('),
    APP_RAW.indexOf('function openArticle('));
  const bind = new Function('window', source + '\nreturn enableSwipeToClose;')({ innerHeight: 800 });
  let closed = false;
  bind(panel, panel, () => { closed = true; }, { axis: 'y' });
  const touch = (type, dy) => {
    let prevented = false;
    handlers[type]({ type, cancelable: true, preventDefault() { prevented = true; },
      touches: [{ clientY: 455 + dy, clientX: 120 }] });
    return prevented;
  };
  touch('touchstart', 0);
  return { touch, classes, style: panel.style, closed: () => closed };
}

test('expanded player shrinks in place and folds to normal mode', () => {
  const drag = expandedDrag();
  drag.touch('touchmove', 60);
  assert.equal(drag.style.height, '90px');
  assert.ok(!drag.style.transform);
  drag.touch('touchmove', 200);
  assert.equal(drag.style.height, '0px');
  drag.touch('touchend');
  assert.ok(drag.closed());
});

test('short and cancelled folds restore natural height and scrolling', () => {
  for (const [type, dy] of [['touchend', 20], ['touchcancel', 110]]) {
    const drag = expandedDrag();
    drag.touch('touchmove', dy);
    assert.equal(drag.style.height, (150 - dy) + 'px');
    drag.touch(type);
    assert.equal(drag.style.height, '');
    assert.equal(drag.style.overflowY, '');
    assert.ok(!drag.closed());
  }
});

test('fold blocks page motion before the threshold and unlocks on cancellation', () => {
  const drag = expandedDrag();
  assert.equal(drag.touch('touchmove', 3), true);
  assert.equal(drag.touch('touchmove', 50), true);
  assert.ok(drag.classes.has('folding'));
  drag.touch('touchcancel');
  assert.ok(!drag.classes.has('folding'));
  assert.equal(expandedDrag().touch('touchmove', -30), false);
});

for (const mini of [false, true]) {
  test((mini ? 'mini up' : 'normal down') + ' locks before player motion and unlocks on cancel', () => {
    const { enable, surface, handlers, bodyClass } = gestureHarness();
    enable(surface, { onExpand: assert.fail, onMinimize: assert.fail,
      stickDrag: !mini, expandDuringDrag: !mini });
    const point = (dx, dy) => [{ clientX: 90 + dx, clientY: 680 + dy }];
    handlers.touchstart({ touches: point(0, 0) });
    handlers.touchmove({ touches: point(4, 0), preventDefault: assert.fail });
    assert.equal(bodyClass.added.length, 0);
    let blocked = false;
    handlers.touchmove({ touches: point(0, mini ? -3 : 3), preventDefault() { blocked = true; } });
    assert.ok(blocked);
    assert.ok(bodyClass.added.includes('player-gesture-lock'));
    assert.ok(!surface.style.transform);
    handlers.touchcancel({ type: 'touchcancel' });
    assert.ok(bodyClass.removed.includes('player-gesture-lock'));
  });
}

test('mini lift tracks reversal and cancellation without restoring mid-touch', () => {
  const { enable, surface, handlers } = gestureHarness();
  const distances = [];
  let restores = 0;
  enable(surface, { onExpand: () => restores++, onMinimize: assert.fail,
    stickDrag: false, expandDuringDrag: false,
    lift(px) { distances.push(px); return px ? 140 : 0; } });
  const point = delta => [{ clientX: 100, clientY: 730 - delta }];
  const move = delta => handlers.touchmove({ touches: point(delta), preventDefault() {} });
  handlers.touchstart({ touches: point(0) });
  move(90);
  move(35);
  assert.deepEqual(distances, [90, 35]);
  handlers.touchcancel({ type: 'touchcancel' });
  assert.equal(distances.at(-1), 0);
  assert.equal(restores, 0);
  handlers.touchstart({ touches: point(0) });
  move(110);
  assert.equal(restores, 0);
  handlers.touchend({ type: 'touchend', changedTouches: point(110) });
  assert.equal(restores, 1);
  assert.equal(distances.at(-1), 0);
});

test('slow normal-player drag can finish above the iPhone bottom gesture area', () => {
  const { enable, surface, handlers, bodyClass } = gestureHarness();
  let minimized = 0;
  enable(surface, { onExpand: assert.fail, onMinimize: () => minimized++ });
  const point = y => [{ clientX: 120, clientY: y }];
  const now = Date.now;
  try {
    let time = 0;
    Date.now = () => time;
    for (const [dy, type, count] of [[25, 'touchend', 0], [70, 'touchcancel', 0], [70, 'touchend', 1]]) {
      handlers.touchstart({ touches: point(620) });
      handlers.touchmove({ touches: point(620 + dy), preventDefault() {} });
      time += 600;
      handlers[type]({ type, changedTouches: point(620 + dy) });
      assert.equal(minimized, count);
      assert.equal(surface.style.transform, '');
      assert.equal(bodyClass.removed.at(-1), 'player-gesture-lock');
    }
  } finally { Date.now = now; }
});

test('normal drag shrinks to the measured mini height, reverses and cleans up', () => {
  const { enable, surface, handlers } = gestureHarness(() => preview);
  const preview = {
    style: {}, classList: surface.classList, appendChild() {},
    getBoundingClientRect: () => ({ height: 62 }),
    remove() { surface.child = null; },
  };
  surface.getBoundingClientRect = () => ({ height: 200 });
  surface.appendChild = node => { surface.child = node; };
  enable(surface, { buildMini: () => ({}), onExpand: assert.fail, onMinimize: assert.fail });
  const point = y => [{ clientX: 100, clientY: y }];
  handlers.touchstart({ touches: point(600) });
  for (const [dy, height] of [[50, 150], [160, 62], [65, 135]]) {
    handlers.touchmove({ touches: point(600 + dy), preventDefault() {} });
    assert.equal(surface.style.height, height + 'px');
    assert.ok(!surface.style.transform);
    assert.equal(preview.style.visibility, height === 62 ? 'visible' : 'hidden');
  }
  handlers.touchcancel({ type: 'touchcancel' });
  assert.equal(surface.child, null);
  assert.equal(surface.style.height, '');
  assert.equal(surface.style.overflow, '');
});
