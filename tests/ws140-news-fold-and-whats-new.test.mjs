/**
 * WS140 — the chevron folds after the player is closed, and "Det här är nytt".
 *
 * OWNER, 2026-12-09: "after playing something and closing the player a manual
 * click on the chevron doesn't fold the flashes away." and "build a card linked
 * in the top of the info card that group main features added to the app from
 * October to December. the card should have the back arrow so users can look and
 * go back to continue the info card reading."
 *
 * WHAT THE USER-VISIBLE FAILURE WOULD BE
 *   1. The chevron does nothing whenever the player is closed — the fold the
 *      owner asked for is silently undone one line after the click.
 *   2. The features card opens as a TOP-LEVEL card, so its back arrow closes it
 *      and destroys the Info page instead of returning to it.
 *
 * The fold rule is EXECUTED from app.js with a stubbed state and DOM (AGENTS.md
 * §7); the card's wiring is asserted on the shipped source, because this repo's
 * tests have no DOM.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPY_EN } from '../src/i18n.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_JS = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src[i] === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      i = end === -1 ? src.length : end;
      continue;
    }
    if (src[i] === '"' || src[i] === "'" || src[i] === '`') {
      const q = src[i];
      out += src[i];
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        out += src[i];
        if (src[i] === q) { i += 1; break; }
        i += 1;
      }
      continue;
    }
    out += src[i];
    i += 1;
  }
  return out;
}

function grab(name) {
  const src = stripComments(APP_JS);
  const asyncAt = src.indexOf(`async function ${name}(`);
  const start = asyncAt !== -1 ? asyncAt : src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  let i = src.indexOf('(', start);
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
  return src.slice(start, end + 1);
}

// updateNewsFold with the module state and the two globals it reads supplied.
function loadFoldHarness({ current = null, paused = true }) {
  const factory = new Function('state', 'audioEl', 'document', 'syncNewsScrollerHeight', `
    let newsExpanded = true;
    let newsManualExpanded = false;
    let newsAutoCollapsed = false;
    ${grab('isNewsBroadcast')}
    ${grab('updateNewsFold')}
    return {
      // The chevron's own click body, minus the DOM: it flips the flag, marks a
      // manual expand, then asks the shared rule to apply it.
      toggle() {
        newsExpanded = !newsExpanded;
        if (newsExpanded) newsManualExpanded = true;
        updateNewsFold();
      },
      state() { return { newsExpanded, newsManualExpanded, newsAutoCollapsed }; },
    };
  `);
  const state = { current };
  const audioEl = { paused };
  const document = { querySelectorAll: () => [] };
  return factory(state, audioEl, document, () => {});
}

test('CANARY: the harness executes updateNewsFold from app.js', () => {
  const h = loadFoldHarness({});
  h.toggle();
  assert.equal(h.state().newsExpanded, false, 'canary: the extracted rule never ran');
});

test('a manual fold folds the section when the player is CLOSED', () => {
  // The owner's report, exactly: nothing playing, tap the chevron.
  const h = loadFoldHarness({ current: null });
  h.toggle();
  assert.equal(h.state().newsExpanded, false,
    'the click must survive the no-session branch, not be undone by it');
});

test('a manual fold still folds, and a second tap expands again', () => {
  const h = loadFoldHarness({ current: null });
  h.toggle();
  assert.equal(h.state().newsExpanded, false);
  h.toggle();
  assert.equal(h.state().newsExpanded, true, 'the chevron must be a toggle, not a one-way fold');
});

test('the AUTOMATIC fold is still undone when playback ends', () => {
  // The rule the owner set earlier (A/D): playback off → fully expanded. It
  // applies to the fold the app made by itself, which is what the flag records.
  const h = loadFoldHarness({ current: null });
  const s = h.state();
  assert.equal(s.newsAutoCollapsed, false);
  // Simulate the state a closed player leaves after an auto-collapse.
  const factory = new Function('state', 'audioEl', 'document', 'syncNewsScrollerHeight', `
    let newsExpanded = false;
    let newsManualExpanded = false;
    let newsAutoCollapsed = true;
    ${grab('isNewsBroadcast')}
    ${grab('updateNewsFold')}
    return { update() { updateNewsFold(); }, state() { return { newsExpanded, newsAutoCollapsed }; } };
  `);
  const out = factory({ current: null }, { paused: true }, { querySelectorAll: () => [] }, () => {});
  out.update();
  assert.equal(out.state().newsExpanded, true,
    'the automatic fold must still be undone — only the manual one is kept');
});

test('a news broadcast never auto-collapses, and a manual expand survives it', () => {
  const news = loadFoldHarness({ current: { kind: 'episode', id: -1, isNewsBroadcast: true }, paused: false });
  news.toggle(); // fold by hand during the broadcast
  assert.equal(news.state().newsExpanded, false, 'the manual fold is honoured');
  assert.equal(news.state().newsAutoCollapsed, false, 'a broadcast never auto-collapses the section');
  news.toggle(); // and back open
  assert.equal(news.state().newsExpanded, true, 'the manual expand wins for the rest of the session');
});

test('the Info page is a stack parent, so the card can go back to it', () => {
  const help = grab('openUserHelp');
  assert.match(help, /pushCardEntry\(entry\)/,
    'the Info page must join the stack, or a card opened from it replaces the page');
  assert.match(help, /popCardEntry\(entry\)/,
    'and must leave the stack when it closes, or a later pop un-hides a dead overlay');
  assert.match(help, /openWhatsNewCard\(\)/, 'the link must open the card');
  // The stack keeps ONE push site and ONE pop site for every surface.
  const app = stripComments(APP_JS);
  assert.equal((app.match(/cardStack\.push\(/g) || []).length, 1,
    'one push site: pushCardEntry');
  assert.equal((app.match(/cardStack\.splice\(/g) || []).length, 1,
    'one pop site: popCardEntry');
});

test('the features card is a child card with a back arrow, grouped by month', () => {
  const card = grab('openWhatsNewCard');
  assert.match(card, /openContextCard\(\{/, 'it must be a context card, not a bespoke surface');
  // The data lives beside the card, not inside it.
  const data = stripComments(APP_JS);
  assert.ok(data.includes("month: 'December 2026'"), 'December must be listed');
  for (const month of ["month: 'December 2026'", "month: 'November 2026'", "month: 'Oktober 2026'"]) {
    assert.ok(data.includes(month), `${month} must be listed`);
  }
  // SUPERSEDED 2026-12-10 (WS155), owner verbatim: "move the info text directly
  // under the card header". The link used to sit above the explanation; the
  // property that survives is that BOTH are at the top of the Info body, before
  // the capability list -- and the introduction now comes first, so a reader is
  // told what the app is before meeting a feature shortcut.
  const help = grab('openUserHelp');
  const topOfPage = help.slice(help.indexOf("class: 'sheet-header"), help.indexOf("class: 'about-heading"));
  assert.ok(topOfPage.includes("class: 'about-para'"), 'the introduction must be at the top');
  assert.ok(topOfPage.includes("class: 'whats-new-link'"), 'so must the link');
  assert.ok(topOfPage.indexOf("class: 'about-para'") < topOfPage.indexOf("class: 'whats-new-link'"),
    'the introduction comes before the link, as the owner asked');
});

test("the What's-new card carries the GitHub repository hyperlink, labelled by name", () => {
  // OWNER, 2026-12-16: the GitHub repository hyperlink belongs in the
  // "Det här är nytt" card — visible text is a name, not the bare URL, and the
  // tap opens externally through the app's one helper.
  const card = grab('openWhatsNewCard');
  const app = stripComments(APP_JS);
  assert.match(app,
    /const GITHUB_REPO_URL = 'https:\/\/github\.com\/danielomazarino\/Min-SR-radio';/,
    'the repository URL must be defined once');
  assert.match(card, /buildBody: \(body\) => \{[\s\S]*?body\.appendChild\(el\('a'/,
    'the link must be appended by buildBody or it never renders');
  assert.match(card, /href: GITHUB_REPO_URL/, 'the card must point at the repository');
  assert.match(card, /text: 'GitHub-repository'/,
    'the visible text is a name, not the URL');
  assert.ok(!/text: 'https?:\/\//.test(card),
    'the raw URL must never be the visible link text');
  assert.match(card,
    /onclick: \(e\) => \{ e\.preventDefault\(\); openExternalLink\(GITHUB_REPO_URL\); \}/,
    'the tap must open externally through the app helper');
  assert.equal(COPY_EN['GitHub-repository'], 'GitHub repository',
    'the link text needs its English entry too');
});

test("WS239: What's new tells readers about podcasts to modern Garmin watches", () => {
  const app = stripComments(APP_JS);
  const start = app.indexOf('Poddar till Garmin-klockan:');
  assert.ok(start !== -1, 'the Garmin podcast feature must be in the Oct–Dec What’s-new list');
  const line = app.slice(start, app.indexOf("',", start));
  assert.match(line, /Garmin-kön/);
  assert.match(line, /moderna Garmin-klockor med musikappar/,
    'say modern models generally rather than listing each model');
  assert.ok(!/Forerunner|fenix|Venu|epix|marq|Descent|Approach|D2/i.test(line),
    'the bullet must not list individual model names');
  assert.ok(COPY_EN[line], 'the new What’s-new line needs its English translation');
});
