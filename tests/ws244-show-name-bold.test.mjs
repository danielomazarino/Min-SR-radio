import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const STYLES_RAW = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

const CSS = STYLES_RAW.replace(/\/\*[\s\S]*?\*\//g, '');

// ---------------------------------------------------------------------------
// WS244 — the show name is bold in the extended player's description preview.
//
// OWNER, 2026-12-30, with a screenshot of the open extended player on P2
// ("Klassisk morgon" playing a song): "in the extended player add bold to the
// show in the example attached 'Klassisk morgon' keep the font size. I just
// want the show name to pop some for the eye".
//
// The preview is the ONE place the show name appears inside the extended panel
// while a song plays: the WS88 prefix "Klassisk morgon : Pernilla …". It was
// plain text at the description's 12.5px. Now the prefix is a <strong> and
// ONLY its weight changes — the size stays 12.5px and the colour stays the
// description's secondary grey.
// ---------------------------------------------------------------------------

const panel = APP_JS.slice(
  APP_JS.indexOf('const buildExpandPanel = () => {'),
  APP_JS.indexOf('expandPanelToggle = function'));

test('WS244: the preview wraps the show name in a bold node and keeps the text', () => {
  // THE FAILURE THIS CATCHES: the show name loses its <strong>, the prefix is
  // dropped, or the description stops following it. The user-visible result
  // would be the plain grey description the owner asked to change.
  assert.match(panel,
    /el\('strong', \{ class: 'expand-desc-show', text: info\.programName \}\)/,
    'the show name must be its own <strong> node in the preview');
  assert.match(panel, /labelled \? `: \$\{info\.description\}` : info\.description/,
    'the colon and the description must follow the show name as the text node');
  // The label still appears ONLY when a song plays on a live programme (the
  // WS88 rule); an episode description must never gain a bold show prefix.
  assert.match(panel, /const labelled = info\.descriptionIsProgramme && info\.programName;/,
    'only programme-level text with a programme name gets the bold label');
});

test('WS244: the show name is bold at the SAME font size (weight only)', () => {
  // THE FAILURE THIS CATCHES: making the show name pop by enlarging it. The
  // owner said "keep the font size", so the rule must carry font-weight and
  // NO font-size, leaving the 12.5px inherited from .expand-desc.
  const show = /^\.expand-desc-show\s*\{([^}]*)\}/m.exec(CSS);
  assert.ok(show, '.expand-desc-show must have a rule');
  assert.match(show[1], /font-weight:\s*700/, 'the show name must be bold');
  assert.ok(!/font-size/.test(show[1]),
    'the show name must not change size — it inherits the description 12.5px');
  const desc = /^\.expand-desc\s*\{([^}]*)\}/m.exec(CSS);
  assert.ok(desc, '.expand-desc must keep its rule');
  assert.match(desc[1], /font-size:\s*12\.5px/,
    'the description — and so the show name inside it — stays 12.5px');
});

test('WS245: the header show name is bold at the SAME 12px size', () => {
  // OWNER, 2026-12-30: "Make the header name bold too" — the programme line
  // beside the AAC pill in the player header (WS244 bolded the show name in
  // the extended panel's description preview). WEIGHT ONLY: the button rule
  // must carry font-weight and NO font-size, so the line keeps the 12px and
  // secondary colour it inherits from `.player-sub`.
  const btn = /^\.player-sub-btn\s*\{([^}]*)\}/m.exec(CSS);
  assert.ok(btn, '.player-sub-btn must have a rule');
  assert.match(btn[1], /font-weight:\s*700/, 'the header show name must be bold');
  assert.ok(!/font-size/.test(btn[1]),
    'the header show name must not change size — it inherits .player-sub 12px');
  // `font: inherit` is a shorthand that resets font-weight to the inherited
  // 400. If the weight is declared BEFORE it, the header stays normal weight
  // with the rule present and every source check still green.
  assert.ok(btn[1].indexOf('font: inherit') !== -1 &&
    btn[1].indexOf('font: inherit') < btn[1].indexOf('font-weight: 700'),
    'font-weight must follow font: inherit or the shorthand resets it to 400');
  const sub = /^\.player-sub\s*\{([^}]*)\}/m.exec(CSS);
  assert.ok(sub, '.player-sub must keep its rule');
  assert.match(sub[1], /font-size:\s*12px/, 'the header show name stays 12px');
  // The mini bar's `.player-sub` is a plain div with no `.player-sub-btn`
  // class, so it is not matched by the bold rule: only the header is bold.
  assert.ok(!/class: 'player-sub player-sub-btn'/.test(
    APP_JS.slice(APP_JS.indexOf('const buildMini = () => {'), APP_JS.indexOf('if (playerMinimized)'))),
    'the mini bar must not carry the header bold button class');
});

test('WS244: the bold label stays in the extended player, not the info card', () => {
  // The card gets the plain string; only the extended player's preview is
  // bold, which is what the owner asked for ("in the extended player").
  const cardStart = APP_JS.indexOf('function openNowPlayingInfoCard()');
  assert.notEqual(cardStart, -1, 'openNowPlayingInfoCard must exist');
  const card = APP_JS.slice(cardStart, cardStart + 2500);
  assert.match(card, /`\$\{info\.programName\}: \$\{info\.description\}`/,
    'the info card must keep the plain-text description');
  assert.ok(!/expand-desc-show/.test(card),
    'the info card must not get the preview bold class');
});
