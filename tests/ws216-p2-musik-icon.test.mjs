/**
 * WS216 — P2 Musik gets its own icon.
 *
 * OWNER (2026-12-15): "same icon still" — in the channel picker P2 (163) and
 * P2 Musik (2562) both show the orange P2 mark, because SR's API gives 2562 the
 * same picture as 163. The local icon keeps SR's P2 mark with "MUSIK" beneath
 * and is applied to 2562 only.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

function grab(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} must exist in app.js`);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`${name} is not balanced`);
}

test('WS216: the P2 Musik channel gets the local icon, P2 keeps SR\'s', () => {
  // fetchChannels is `async`; the generic grab starts at "function", so put the
  // keyword back or the factory body would not be awaitable.
  const body = ('async ' + grab('fetchChannels')).replace(/^\s{2}/gm, '');
  const factory = new Function('deps', `
    const { apiFetch, SR_API, sizedImage, safeStr, P2_MUSIK_CHANNEL_ID, P2_MUSIK_ICON_PATH } = deps;
    ${body}
    return fetchChannels;
  `);
  const fetchChannels = factory({
    apiFetch: async () => ({
      channels: [
        { id: 163, name: 'P2', image: 'https://static-cdn.sr.se/images/163/a.jpg', channeltype: 'Rikskanal' },
        { id: 2562, name: 'P2 Musik', image: 'https://static-cdn.sr.se/images/2562/b.jpg', channeltype: 'Fler kanaler' },
        { id: 164, name: 'P3', image: 'https://static-cdn.sr.se/images/164/c.jpg', channeltype: 'Rikskanal' },
      ],
    }),
    SR_API: 'https://api.sr.se/api/v2',
    sizedImage: (u, preset) => `${u}?preset=${preset}`,
    safeStr: (v) => (typeof v === 'string' ? v : ''),
    P2_MUSIK_CHANNEL_ID: 2562,
    P2_MUSIK_ICON_PATH: 'icons/p2-musik-3.png',
  });
  return fetchChannels().then((list) => {
    const byId = Object.fromEntries(list.map((c) => [c.id, c]));
    assert.equal(byId[2562].image, 'icons/p2-musik-3.png', 'P2 Musik must use the local icon');
    assert.equal(byId[163].image, 'https://static-cdn.sr.se/images/163/a.jpg?preset=api-default-square',
      'P2 must keep SR\'s own image');
    assert.equal(byId[164].image, 'https://static-cdn.sr.se/images/164/c.jpg?preset=api-default-square',
      'and no other channel may be touched');
  });
});

test('WS216: the icon file exists and is precached', () => {
  const file = new URL('../icons/p2-musik-3.png', import.meta.url);
  assert.ok(fs.existsSync(file), 'icons/p2-musik-3.png must exist');
  const head = fs.readFileSync(file).subarray(0, 8);
  assert.deepEqual([...head.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'it must be a real PNG');
  assert.ok(sw.includes("'./icons/p2-musik-3.png'"), 'the service worker must precache it');
});
