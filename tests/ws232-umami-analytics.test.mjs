/**
 * WS232 — cookieless visitor counting, sharing the Min BKH app's Umami website.
 *
 * OWNER, 2026-12-16: "i use umami for the bkh app on github, but no consent
 * request i think there" → "can you change from bkh to the radio app swiftly"
 * → "i'm ok with both apps using the same umami flow".
 *
 * WHAT THE USER-VISIBLE FAILURE WOULD BE
 *   - No tag in <head>               → visits are not counted at all (the
 *                                      installed PWA loads the same document,
 *                                      so the tag must not be in a script).
 *   - A tag without data-domains     → local previews/tests inflate the numbers.
 *   - The build rejecting a URL      → `npm run build` fails and nothing ships.
 *   - Silently counting visits while the Info page still promises no tracking →
 *     the app would be untruthful about what it does.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPY_EN } from '../src/i18n.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BUILD = fs.readFileSync(path.join(ROOT, 'scripts', 'build-pages.mjs'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');

test('WS232: the Umami visitor counter loads in <head>, production-only', () => {
  const head = HTML.slice(0, HTML.indexOf('</head>'));
  const tag = /<script\b[^>]*src="https:\/\/cloud\.umami\.is\/script\.js"[^>]*>/.exec(head);
  assert.ok(tag, 'index.html must load the Umami script in <head> so a home-screen launch counts');
  assert.ok(/\bdefer\b/.test(tag[0]), 'the script must be deferred so it never blocks the app');
  assert.ok(tag[0].includes('data-website-id="5574b261-86be-4d1f-852d-4bce3e23a141"'),
    'the website id must be the Umami website shared with the Min BKH app');
  assert.ok(tag[0].includes('data-domains="danielomazarino.github.io"'),
    'data-domains keeps local previews and tests out of the production numbers');
});

test('WS232: the build skips cross-origin refs and still requires local assets', () => {
  const m = /const EXTERNAL_REF = (\/.*\/i);/.exec(BUILD);
  assert.ok(m, 'build-pages.mjs must define the external-reference filter');
  const EXTERNAL_REF = new Function(`return ${m[1]}`)();
  assert.equal(EXTERNAL_REF.test('https://cloud.umami.is/script.js'), true,
    'the Umami script URL must be treated as external');
  assert.equal(EXTERNAL_REF.test('//example.com/x.js'), true,
    'protocol-relative URLs are external too');
  assert.equal(EXTERNAL_REF.test('styles.ffb889da.css'), false,
    'local shell assets must still be validated');
  assert.match(BUILD, /\.filter\(\(ref\) => !EXTERNAL_REF\.test\(ref\)\)/,
    'the index.html ref check must use the filter');
});

test('WS232: the Info page discloses the cookieless visitor counter in both languages', () => {
  const line = 'Besök och vad som spelas räknas med Umami Cloud — cookiefritt och utan personuppgifter (bara kanalens eller poddens namn).';
  assert.ok(APP.includes(`'${line}'`), 'the Info page must state what the visitor counter records');
  assert.equal(COPY_EN[line],
    'Visits and what is played are counted with Umami Cloud — cookieless and without personal data (only the channel or podcast name).');
  assert.ok(!/ingen spårning/i.test(APP), 'the app must not claim no tracking while counting visits');
  assert.ok(!/ingen spårning/i.test(README), 'the README must not claim no tracking while counting visits');
  assert.match(README, /Umami Cloud/, 'the README must name the visitor counter');
});
