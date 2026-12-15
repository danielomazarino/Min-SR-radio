/**
 * WS221 — the blank header-only screen after a deploy, a second time.
 *
 * OWNER (2026-12-15): "the app opens with a blavk screen and the app title
 * again for the second time after deploying".
 *
 * The page and its hashed script publish together but can arrive apart: GitHub
 * Pages can serve the new index.html before the new bundle is available, the
 * module 404s, and the static header paints over an empty body. The page now
 * reloads itself after a short wait when its module script fails to load, with
 * a bounded budget so a genuinely broken build cannot loop forever.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('WS221: index.html retries a failed module script, bounded', () => {
  assert.match(html, /minradio\.scriptRetry\.v1/, 'the retry budget must be stored');
  assert.match(html, /t\.tagName !== 'SCRIPT' \|\| t\.type !== 'module'\) return;/,
    'it must act only on the module script failing');
  assert.match(html, /if \(tries >= MAX\) return;/, 'retries must be bounded');
  assert.match(html, /location\.reload\(\)/, 'and it must reload the page');
  // The budget is cleared once the app has actually rendered.
  assert.match(html, /main && main\.childElementCount > 0/, 'the budget must clear after a real boot');
  assert.match(html, /sessionStorage\.removeItem\(KEY\)/, 'by removing the stored count');
});
