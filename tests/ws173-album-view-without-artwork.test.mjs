// WS173 (owner, 2026-12-12): "can we make the full player open from all places
// also when no artwork is present".
//
// Two dead wires made this impossible before:
//   * `resolveAlbumViewContent()` returned null when the track had no image, so
//     `openAlbumView()` refused; and
//   * the panel's grey ♪ box has called `openAlbumView()` since WS106 — a wire
//     that could never fire.
//
// The property: there is a way into the view from every cover surface, and a
// track without a picture gets the view's own box and note (never a blown-up
// image, never an empty square, never a stale picture under new words).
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

const resolver = body('resolveAlbumViewContent');
const view = body('openAlbumView');

test('the resolver answers for a track with no picture', () => {
  const nulls = (resolver.match(/return null;/g) || []).length;
  assert.equal(nulls, 1,
    'only "no track at all" may answer null; a track without artwork must still '
    + 'name the moment');
  assert.match(resolver, /return \{ src: cur\.artwork \|\| null, title, artist \};/,
    'the picture is optional in the answer; the words are not');
  assert.doesNotMatch(resolver, /if \(!cur\.artwork\) return null;/,
    'that refusal is the line the owner asked to remove');
});

test('the view opens without an image and draws its own box', () => {
  assert.match(view, /if \(!first\) return;/,
    'no image may not refuse the view');
  assert.doesNotMatch(view, /!first\.src/,
    'an image must not be a precondition');
  assert.match(view, /const artBox = el\('div', \{ class: 'album-view-art' \}\);/,
    'the picture area must be a BOX, so it can exist without a picture');
  assert.match(view, /class: 'album-view-note'/,
    'a track with no picture gets the ♪ note, not an empty square');
  assert.match(view, /if \(first\.src\) artBox\.appendChild\(artImg\); else artBox\.appendChild\(artNote\);/,
    'which of the two is shown is decided at open, from the first answer');
});

test('the paint keeps the words current and the last picture through a gap', () => {
  // WS174: the content write moved into paintContent so the view's beat can
  // drive it too; the properties below are asserted on that function.
  const paint = view.slice(view.indexOf('const paintContent = () => {'),
    view.indexOf('const paint = () => {'));
  // A picture arriving later puts the image in the box.
  assert.match(paint, /if \(now\.src\) \{[\s\S]*?artBox\.appendChild\(artImg\)/,
    'a picture that resolves after opening must replace the note');
  // A gap keeps whatever was drawn: the note only for a view that never had art.
  assert.match(paint, /else if \(!artImg\.getAttribute\('src'\) && !artNote\.isConnected\)/,
    'the note may only appear before any picture has arrived');
  // The words must be written on every paint, not only when a picture exists.
  const wordsAt = paint.indexOf("titleEl.textContent !== (now.title || '')");
  const artAt = paint.indexOf('if (now.src)');
  assert.ok(wordsAt > -1 && artAt > -1 && wordsAt < artAt,
    'the title and second line must be written before the picture branch, or an '
    + 'artwork-less track change leaves the previous title on screen');
});