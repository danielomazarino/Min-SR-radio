// WS175 (owner, 2026-12-13): "check howcome the star marking is not working for
// Andliga s\u00e5nger, and why all programs are not possible to save".
//
// Two defects, and they compound:
//   1. the star could only REMOVE (`if (!isFav()) return;`), so an outline star
//      did nothing and no programme could be saved from its own card;
//   2. the app's catalogue is `program.haspod = true`, so a programme with
//      episodes but no podcast entry (Andliga s\u00e5nger) was neither findable in
//      the settings search nor DRAWN on the home row — saving it would have
//      looked like nothing happened.
//
// The star's toggle behaviour is executed in tests/ws84-episode-card-star-sport
// (real buildFavStarButton against the real stores). This file guards the
// catalogue top-up and the wiring between the two.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function body(name) {
  const start = src.indexOf(`async function ${name}(`) > -1
    ? src.indexOf(`async function ${name}(`)
    : src.indexOf(`function ${name}(`);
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

test('a saved programme missing from the catalogue is fetched BY ID', () => {
  const fn = body('fetchProgrammesByIds');
  // MEASURED trap: `/programs/index?...&ids=2447` and `&programid=2447` BOTH
  // ignore the filter and return the first page (P4 Jämtland for ids=2447), so
  // the id route must be the single-programme endpoint.
  assert.match(fn, /`\$\{SR_API\}\/programs\/\$\{id\}\?format=json`/,
    'the top-up must ask for the programme itself; the index endpoint does not '
    + 'filter by id and would silently answer with the wrong programme');
  assert.doesNotMatch(fn, /programs\/index/,
    'no index query may be used for an id lookup');
  // Failure-tolerant: one bad programme must not block the home screen.
  assert.match(fn, /catch \{ \/\* one programme, not the page \*\/ \}/,
    'an id that fails must be skipped, not thrown');
});

test('the catalogue is topped up with saved programmes before the home renders', () => {
  const bootAt = src.indexOf('const results = await Promise.allSettled([channelsP, podcastsP, newsP]);');
  assert.ok(bootAt > -1, 'the boot fetch must exist');
  const boot = src.slice(bootAt, bootAt + 3000);
  const topUp = boot.indexOf('fetchProgrammesByIds(missing)');
  const render = boot.indexOf('renderHome();');
  assert.ok(topUp > -1, 'boot must top up the catalogue with saved programmes');
  assert.ok(render > topUp,
    'the top-up must run BEFORE renderHome(), or the icon is missing on the '
    + 'first paint and only appears after a reload');
  assert.match(boot, /const missing = loadFavorites\(\)\.podcasts\.filter\(\(id\) => !known\.has\(id\)\);/,
    'only the saved ids the catalogue does not already hold are fetched');
});

test('the star toggles and the home row is refreshed behind the card', () => {
  const fn = body('buildFavStarButton');
  assert.match(fn, /addFavoriteRow\(kind, item, provider\)/,
    'the outline star must SAVE, through the provider-explicit add path');
  assert.match(fn, /removeRow\(\)/,
    'and the filled star must still remove');
  assert.doesNotMatch(fn, /if \(!isFav\(\)\) return;/,
    'that line is what made every unfavourited programme unsaveable');
  assert.match(fn, /renderHome\(\)/,
    'a card close does not re-render the home screen, so the change must be '
    + 'painted there or the saved programme is invisible until the next launch');
});