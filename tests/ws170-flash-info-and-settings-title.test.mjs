// WS170 (owner, 2026-12-11): "like for podcasts and radiochannels add info text
// that opens for flashes the info card under the title in the flash player.
// secondly on the settings card change the titles to Inställningar and for
// english Settings".
//
// The failure that would be invisible without these: the preview block mounts
// only when the ONE resolver returns a description. A flash used to reach the
// player with no description at all, so the block simply never appeared — the
// screenshot showed a title over empty space. And the tap has to open the
// ARTICLE card: the episode-info card has no description for a flash and hides
// the save control for news, so routing there would show an empty sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function body(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start > -1, `${name} must exist`);
  const sigEnd = src.indexOf(') {', start);
  const open = src.indexOf('{', sigEnd);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`${name} body did not close`);
}

test('a flash reaches the player with the article lead, so the preview can mount', () => {
  const handoff = body('playNewsTrack');
  assert.match(handoff, /description:\s*\(Array\.isArray\(item\.lead\) && item\.lead\[0\]\) \|\| null/,
    'the flash track must carry its article lead — the preview is gated on a description');
  assert.match(handoff, /newsItem: item/,
    'the track must carry the item, or the tap has no article to open');
});

test('the one resolver labels a flash as news and hands over its article', () => {
  const resolve = body('resolveNowPlayingInfo');
  assert.match(resolve, /isNews: cur\.isNewsBroadcast === true/,
    'the resolver must tell the preview it is a flash (strict, like the E3 reader)');
  assert.match(resolve, /newsItem: cur\.newsItem \|\| null/,
    'and carry the article, or the card cannot be opened from the player');
});

test('the preview tap opens the article for a flash, before any episode card', () => {
  const open = body('openNowPlayingInfoCard');
  const branch = open.search(/if \(info\.isNews && info\.newsItem\)/);
  const article = open.search(/openArticle\(info\.newsItem\)/);
  const episodeCard = open.search(/openEpisodeInfoCard\(/);
  assert.ok(branch > -1 && article > branch,
    'the flash branch must open the article it carries');
  assert.ok(episodeCard > branch,
    'the flash branch must return before the episode card is built — that card '
    + 'has no description for a flash and hides the save control for news');
  assert.match(open.slice(branch, episodeCard), /return;/,
    'the flash branch must return, not fall through');
});

test('the settings card is called Inställningar, in both languages', () => {
  assert.doesNotMatch(src, /Info och anpassningar/,
    'the old title must be gone from the source, not only visually hidden');
  // ---- RESTATED 2026-12-15 (WS229): the reorder card is now named by content ----
  // The settings sheet keeps Inställningar; the reorder card shows the cog icon
  // and the row's name — Radiokanaler or Poddar. Both asserted.
  const sheet = body('openSheet');
  assert.match(sheet, /if \(!reorderOnly\) \{\s*title\.textContent = tr\('Inställningar'\);\s*return;\s*\}/,
    'the settings sheet is titled Inställningar');
  assert.match(sheet, /nameSpan\.textContent = tr\('Radiokanaler'\)/, 'channels card: Radiokanaler');
  assert.match(sheet, /nameSpan\.textContent = tr\('Poddar'\)/, 'podcasts card: Poddar');
  assert.match(sheet, /class: 'sheet-title-icon'/, 'with the cog icon in front');
  assert.match(src, /editBtn\.setAttribute\('aria-label', tr\('Inställningar'\)\)/,
    'the gear button must announce the same name as the card it opens');
});