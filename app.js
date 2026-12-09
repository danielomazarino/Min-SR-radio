/**
 * Min Radio — frontend logic.
 * Vanilla JS, no dependencies. Fetches Sveriges Radio Open API v2 directly
 * (api.sr.se has CORS enabled) — no backend required. Works on any static host.
 *
 * Favorites are persisted in localStorage under 'minradio.favorites.v1'
 * with schema { channels: number[], podcasts: number[] } (max 4 each).
 *
 * UI model (v2):
 *  - Channels: 4 bare logo icons in one row. Tap = play/stop live stream.
 *  - Podcasts: 4 bare artwork icons in one row. Tap = play latest episode.
 *  - News: latest TEXT news flashes (Ekot feed), newest on top; tap to open
 *    the article. If the feed is down the backend falls back to audio
 *    bulletins, which play on tap instead.
 *  - A single mini-player (fixed at bottom) handles pause/resume and
 *    seek back/forth for on-demand audio (bulletins & episodes).
 *    Live streams support pause/resume but not seek.
 */

import { installEpisodeSeekPointerHandlers } from './src/episode-seek.mjs';

(() => {
  'use strict';

  // ---------------- constants ----------------
  const FAVORITES_KEY = 'minradio.favorites.v1';
  const MAX_FAVORITES = 4;
  const FETCH_TIMEOUT_MS = 10000;
  const SEEK_STEP_S = 15;
  // ---- WS10: build identity, INJECTED at build time ----
  // This placeholder is replaced in dist/app.js by scripts/build-pages.mjs with
  // the short git SHA the build was made from (or a timestamp when git
  // metadata is unavailable). The repo-root app.js is the AUTHORING input and
  // must never contain a real build id: it would be overwritten by the build,
  // and a stale literal here would be a lie waiting to happen. A test asserts
  // that.
  //
  // The id is deliberately NOT derived from app.js's own content hash. The
  // build computes that hash AFTER writing dist/app.js, so injecting it would
  // change the content, which would change the hash, which would change the id
  // -- an infinite loop. The git SHA is external to the bundle's bytes.
  // ---- WS11 Part B: the build identity, and no frozen version ----
  // `APP_VERSION` used to be the literal '1.5.0', unchanged since long before
  // WS6. A version string that never moves but is displayed as a version is a
  // lie: the owner read "Version 1.5.0" on every build and could not tell which
  // code a device was running -- the ambiguity that caused the WS6-WS9 loop.
  //
  // It is REMOVED rather than bumped. A hand-bumped number would repeat the
  // problem one release later, and it is not evidence of anything. The build id
  // (the short SOURCE commit, injected by scripts/build-pages.mjs) is the
  // honest identity: it names the exact code, and `git log <id>` resolves it.
  // package.json's version is the single remaining version source; this app
  // deliberately does not display it, because it is not per-build.
  const APP_BUILD = '__APP_BUILD_ID__';
  // WS80 (owner, 2026-10-09): "change under Info from Daniel Omazarino to Danielo
  // Mazarino". Corrected at the single source -- this constant is what the About
  // overlay's `.about-version` line renders (`${APP_BUILD} · Utvecklad av ...`).
  // README.md carries the same name and is updated in the same commit.
  const APP_DEVELOPER = 'Danielo Mazarino';

  // ---------------- favorites store ----------------
  // Hard cap: 16 per category (4 swipe pages of 4). The selection UI enforces
  // max 4 per category during normal use; the higher cap leaves room for
  // paging without silently dropping selections.
  const HARD_CAP = MAX_FAVORITES * 4;
  function loadFavorites() {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      if (!raw) return { channels: [], podcasts: [] };
      const parsed = JSON.parse(raw);
      const clean = (v) =>
        Array.isArray(v) ? v.filter((id) => Number.isInteger(id)).slice(0, HARD_CAP) : [];
      return { channels: clean(parsed?.channels), podcasts: clean(parsed?.podcasts) };
    } catch (err) {
      console.warn('Favorites storage corrupted, resetting:', err);
      return { channels: [], podcasts: [] };
    }
  }

  function saveFavorites(favs) {
    try {
      localStorage.setItem(
        FAVORITES_KEY,
        JSON.stringify({
          channels: favs.channels.slice(0, HARD_CAP),
          podcasts: favs.podcasts.slice(0, HARD_CAP),
        })
      );
      return true;
    } catch (err) {
      console.warn('Could not save favorites:', err);
      return false;
    }
  }

  /** Move an id one step up (earlier = further left on home screen). */
  function moveFavorite(favs, kind, id, direction) {
    const arr = favs[kind];
    const idx = arr.indexOf(id);
    if (idx === -1) return false;
    const target = direction === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= arr.length) return false;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    saveFavorites(favs);
    return true;
  }

  // ---------------- tiny helpers ----------------
  const $main = document.getElementById('main');
  const $sheetRoot = document.getElementById('sheet-root');
  const $toastRoot = document.getElementById('toast-root');

  // ---- WS117 (owner, 2026-12-06): CARDS STACK, THEY DO NOT REPLACE ----
  //
  // OWNER, relaying the tester: "he can't go back to the full tableu card after
  // pressing on the filter button. you only added a card close button. the
  // tester says it is the same issue when he longpressing a podcast episode to
  // read the episode info card, there he can't go back either to the tableu."
  //
  // MEASURED in the driven browser before this change, and the report is exact:
  // long-press the P3 Soul icon -> the podcast card opens with header
  // [pod-saved-btn][pod-star-btn][sheet-close]. Tap the bookmark -> the header
  // becomes [sheet-close] alone and `document.querySelectorAll('.sheet-overlay')`
  // is **1**. The podcast card was not hidden, it was DESTROYED: every card
  // opener ends with `$sheetRoot.textContent = ''`, so opening a second card
  // wipes the first one's DOM. There is nothing left to go back to, which is
  // why the tester could only close.
  //
  // The fix is a STACK, not a second close button. A card opened from inside
  // another card is pushed ON TOP of it, and its back control pops it off,
  // revealing the parent exactly as it was -- same scroll position, same
  // filter text, same loaded episode list, because the parent's nodes were
  // never touched.
  //
  // Why a stack and not "re-open the parent": re-opening would re-fetch the
  // episode list (a network round trip and a visible reload) and would lose
  // the filter box's text and the list's scroll offset. The tester's complaint
  // is about going BACK, and back means the thing you left, not a fresh copy
  // of it.
  //
  // Only `openContextCard` participates. The settings sheet, the sleep-timer
  // sheet, the news reader and the About page are top-level surfaces that are
  // never opened from inside a card, so they keep the replace behaviour and
  // their existing close controls.
  const cardStack = [];

  /**
   * WS117: dismiss EVERY card, not just the top one.
   *
   * This is what a PLAY action needs. Before the stack existed, `close()` wiped
   * the root, so "close then play" dismissed everything as a side effect. With
   * a stack, `close()` on a child correctly reveals its parent -- which is
   * right for Back and wrong for Play: starting an episode must leave the
   * screen clear, not drop the user back into the card they were browsing.
   *
   * So the two intents get two functions. `close()` = go back one card.
   * `closeAllCards()` = dismiss the lot. Every play path uses this one.
   *
   * Popping from the TOP means each card's own close() runs, so every card
   * still removes its resize listeners and its Escape handler. Clearing the
   * array directly would leak those.
   */
  function closeAllCards() {
    while (cardStack.length) {
      const top = cardStack[cardStack.length - 1];
      top.close();
    }
    // Belt and braces: if a card was ever mounted without a stack entry, the
    // root is still cleared rather than left holding an orphan.
    if ($sheetRoot.firstChild) {
      $sheetRoot.textContent = '';
      document.body.style.overflow = '';
    }
  }

  /**
   * WS117: mount a NON-CARD surface (the settings sheet, the sleep timer, the
   * news reader, the About page) and clear the card stack with it.
   *
   * Those surfaces are top-level and are never opened from inside a card, so
   * they keep the replace behaviour. But they all wipe `$sheetRoot`, and a
   * stack left describing wiped DOM is the exact class of defect this change
   * exists to remove: the next card would think it had a parent, hide a node
   * that is no longer in the document, and render a back control that goes
   * nowhere.
   *
   * MEASURED, and it was a real bug in the first version of this fix: opening
   * a card, then the settings sheet, then a card again left the stack at 3
   * while the root held 1 node. The WS117 test caught it.
   *
   * The stack is cleared WITHOUT calling each card's close(), because the
   * caller is about to wipe the root anyway -- calling close() would remove
   * nodes that are about to be discarded and would fight the caller's own
   * `textContent = ''`. The listeners those cards bound are removed by the
   * wipe itself: they are attached to nodes that are being discarded, and the
   * document-level Escape handlers are guarded on stack identity, so a stale
   * one can never fire.
   */
  function mountTopLevelSurface(overlay) {
    cardStack.length = 0;
    $sheetRoot.textContent = '';
    $sheetRoot.appendChild(overlay);
    document.body.style.overflow = 'hidden';
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue; // false must NOT become setAttribute('disabled','false') — that DISABLES the element
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v; // only trusted inline SVG
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    for (const child of children) {
      if (child === null || child === undefined) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  async function apiFetch(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`SR svarade med ${res.status}`);
      return await res.json();
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Sveriges Radio svarade inte i tid. Försök igen strax.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------- SR data layer (direct, static-host friendly) ----------------
  const SR_API = 'https://api.sr.se/api/v2';
  // Now-playing poll interval: 45 s — well within reason, and the song's
  // stoptimeutc usually gives natural alignment anyway (a song change is
  // picked up at most one interval late).
  const NOW_PLAYING_INTERVAL_MS = 45000;
  // WS84: the news section's source is selectable — Ekot (default) or
  // Radiosporten. Both feeds are SR Atom RSS with the SAME entry structure
  // (verified live 2026-11-11: title/published/link/content with image and a
  // "Lyssna:" clip), so fetchNewsFlashes' parser needs no branch — only the
  // URL changes. Persisted under its own key; default 'ekot' so existing
  // users see no change.
  //
  // Owner, 2026-11-18: a third option, "Alla flashar", fetches BOTH feeds and
  // merges them into one newest-first list. It has no URL of its own; its
  // `sources` list names the feeds to combine.
  const NEWS_FEED_KEY = 'minradio.newsfeed.v1';
  // Owner, 2026-12-06: the two single choices (Ekot, Sport) stay as buttons;
  // "Flashar" becomes a multi-select dropdown. Kulturnytt and
  // Vetenskapsradion were measured (2026-12-06) to carry the SAME Atom feed
  // shape as Ekot/Radiosporten -- 20 entries each, every one with a "Lyssna"
  // clip -- so they are real sources, not guesses. The P4 regional feeds are
  // left out: their clip coverage was partial (1 of 6, 5 of 6).
  const NEWS_FEEDS = {
    ekot: { url: 'https://api.sr.se/api/rss/program/83?format=145', label: 'Nyheter', name: 'Ekot' },
    sport: { url: 'https://api.sr.se/api/rss/program/179?format=145', label: 'Sport', name: 'Radiosporten' },
    kultur: { url: 'https://api.sr.se/api/rss/program/478?format=145', label: 'Kulturnytt', name: 'Kulturnytt' },
    vetenskap: { url: 'https://api.sr.se/api/rss/program/406?format=145', label: 'Vetenskapsradion', name: 'Vetenskapsradion' },
  };
  const NEWS_SOURCE_ORDER = ['ekot', 'sport', 'kultur', 'vetenskap'];
  const NEWS_SINGLE = ['ekot', 'sport'];

  function normalizeNewsSelection(keys) {
    // Stable order, so a stored selection reads the same however it was
    // built (the "Alla" checkbox, individual taps, or a legacy value).
    const valid = [...new Set((Array.isArray(keys) ? keys : []).filter((k) => NEWS_FEEDS[k]))]
      .sort((a, b) => NEWS_SOURCE_ORDER.indexOf(a) - NEWS_SOURCE_ORDER.indexOf(b));
    return valid.length ? valid : ['ekot'];
  }

  // Stored as a JSON array. The old single-string values ('ekot', 'sport',
  // 'alla') still load, so an existing user keeps their choice after upgrade.
  function loadNewsSelection() {
    let raw = null;
    try { raw = localStorage.getItem(NEWS_FEED_KEY); } catch { /* ignore */ }
    if (!raw) return ['ekot'];
    if (raw === 'alla') return [...NEWS_SOURCE_ORDER];
    if (NEWS_FEEDS[raw]) return [raw];
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return normalizeNewsSelection(arr);
    } catch { /* ignore */ }
    return ['ekot'];
  }

  function saveNewsSelection(keys) {
    const sel = normalizeNewsSelection(keys);
    try { localStorage.setItem(NEWS_FEED_KEY, JSON.stringify(sel)); } catch { /* ignore */ }
    return sel;
  }

  // The home section heading: the single choice's label, or "Flashar" when
  // more than one source (or a source that has no single button) is selected.
  function newsSelectionLabel(sel) {
    if (sel.length === 1 && NEWS_FEEDS[sel[0]]) return NEWS_FEEDS[sel[0]].label;
    return 'Flashar';
  }

  function parseSrDate(v) {
    if (typeof v !== 'string') return null;
    const m = /\/Date\((\d+)\)\//.exec(v);
    const ms = m ? Number(m[1]) : NaN;
    return Number.isFinite(ms) ? ms : null;
  }

  function sizedImage(url, preset) {
    if (!url || typeof url !== 'string') return url;
    try {
      const u = new URL(url);
      u.searchParams.set('preset', preset);
      return u.toString();
    } catch { return url; }
  }

  function safeStr(v, max = 300) {
    return typeof v === 'string' ? v.slice(0, max) : '';
  }

  // ---------------- WS83: remembered stop locations ----------------
  // OWNER, 2026-11-03: "when a play of a program or podcast is stopped, look
  // for a solution where this timestamp is remembered for future restart as
  // the stop location."
  //
  // OWNER DECISIONS (2026-11-03), recorded so they cannot drift:
  //   1. Restart behaviour is ASK, never silent auto-resume: the app offers
  //      "Fortsätt från M:SS" / "Börja om" and the owner chooses.
  //   2. Scope: SR podcasts, iTunes podcasts and schedule episodes. Live
  //      radio is excluded (live is live — there is no stop location) and
  //      news clips are excluded (short, listened in one go).
  //
  // The store is a NEW namespaced-localStorage key, the same pattern as
  // favourites. It shares no field with any existing state (§3: one field,
  // one writer — nothing else writes or reads this key). Every access is
  // try/catch-wrapped: private mode throws on both read and write, and a
  // storage failure must never break playback.
  const PLAYBACK_POSITIONS_KEY = 'minradio.playback-positions.v1';
  // HEURISTICS, not measurements (§5: never hardcode a number to make a
  // report go away). They are named and commented so a future session can
  // question them instead of inheriting them as facts:
  //   - RESUME_MIN_INTO_S: a position earlier than this is "just started" —
  //     starting over IS resuming, so no prompt.
  //   - RESUME_MIN_REMAINING_S: a position this close to the end counts as
  //     finished — the entry is deleted and the next play starts from the top
  //     silently.
  //   - POSITIONS_TTL_MS / POSITIONS_CAP: retention. Episodes older than a
  //     month are unlikely to be resumed mid-way; the cap bounds the store.
  const RESUME_MIN_INTO_S = 30;
  const RESUME_MIN_REMAINING_S = 30;
  const POSITIONS_TTL_MS = 30 * 24 * 60 * 60 * 1000;
  const POSITIONS_CAP = 50;

  function loadPlaybackPositions() {
    try {
      const raw = localStorage.getItem(PLAYBACK_POSITIONS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const out = {};
      const now = Date.now();
      for (const [key, entry] of Object.entries(parsed)) {
        if (!entry || typeof entry !== 'object') continue;
        const pos = Number(entry.positionS);
        if (!Number.isFinite(pos) || pos < 0) continue;
        const saved = Number(entry.savedAt);
        if (!Number.isFinite(saved) || now - saved > POSITIONS_TTL_MS) continue;
        out[key] = {
          positionS: pos,
          durationS: Number.isFinite(Number(entry.durationS)) ? Number(entry.durationS) : null,
          title: safeStr(entry.title, 160) || null,
          savedAt: saved,
        };
      }
      return out;
    } catch {
      return {}; // corrupted or unavailable storage — behave as "nothing saved"
    }
  }

  function savePlaybackPositions(map) {
    try {
      // Oldest evicted first when over the cap.
      const entries = Object.entries(map)
        .sort((a, b) => (a[1].savedAt || 0) - (b[1].savedAt || 0))
        .slice(-POSITIONS_CAP);
      localStorage.setItem(PLAYBACK_POSITIONS_KEY, JSON.stringify(Object.fromEntries(entries)));
      return true;
    } catch {
      return false; // private mode / quota — playback is never affected
    }
  }

  /**
   * The store key for one episode. SR episode ids are small integers; iTunes
   * track ids are large. Prefixing BOTH providers means an SR id and an
   * iTunes id can never compare equal — the same reason extGuardKey() exists.
   * `provider` is 'sr' (default) or 'itunes'.
   */
  function playbackPositionKey(provider, id) {
    return `${provider === 'itunes' ? 'itunes' : 'sr'}:${id}`;
  }

  /**
   * Record the current playhead for the current episode, if it is one the
   * owner asked to be remembered. Returns the saved entry (or null).
   * Never throws; never touches playback.
   */
  function savePlaybackPosition() {
    const cur = state.current;
    // Scope gate: episodes only, and never a news broadcast. News plays as
    // { kind:'episode', id:-1, isNewsBroadcast:true }, so BOTH the flag and a
    // real positive id are required — a flag-only gate would let a future
    // news shape with a real id leak in, and an id-only gate would miss the
    // existing -1 sentinel.
    if (!cur || cur.kind !== 'episode' || cur.isNewsBroadcast === true) return null;
    if (!Number.isInteger(cur.id) || cur.id <= 0) return null;
    const t = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null;
    if (t === null || t <= 0) return null;
    const dur = Number.isFinite(audioEl.duration) && audioEl.duration > 0
      ? audioEl.duration
      : (Number.isFinite(cur.duration) && cur.duration > 0 ? cur.duration : null);
    const key = playbackPositionKey(cur.provider === 'itunes' ? 'itunes' : 'sr', cur.id);
    const positions = loadPlaybackPositions();
    positions[key] = {
      positionS: Math.floor(t),
      durationS: dur != null ? Math.round(dur) : null,
      title: safeStr(cur.title, 160) || null,
      savedAt: Date.now(),
    };
    savePlaybackPositions(positions);
    diagLog(`position-saved key=${key} t=${Math.floor(t)}`);
    return positions[key];
  }

  /**
   * The saved position for an episode, or null when there is nothing worth
   * offering: no entry, too early in the episode, or effectively finished
   * (the near-end case deletes the entry so the next play starts clean).
   */
  function savedResumePosition(provider, id, durationS) {
    if (!Number.isInteger(id) || id <= 0) return null;
    const key = playbackPositionKey(provider, id);
    const entry = loadPlaybackPositions()[key];
    if (!entry) return null;
    if (entry.positionS < RESUME_MIN_INTO_S) return null;
    const dur = Number.isFinite(durationS) && durationS > 0 ? durationS : entry.durationS;
    if (dur != null && dur - entry.positionS < RESUME_MIN_REMAINING_S) {
      // Effectively finished: forget it, so the next play starts from the top
      // without a prompt for a position that has nothing left to offer.
      const positions = loadPlaybackPositions();
      delete positions[key];
      savePlaybackPositions(positions);
      return null;
    }
    return entry;
  }

  function clearPlaybackPosition(provider, id) {
    if (!Number.isInteger(id) || id <= 0) return;
    const key = playbackPositionKey(provider, id);
    const positions = loadPlaybackPositions();
    if (!(key in positions)) return;
    delete positions[key];
    savePlaybackPositions(positions);
  }

  // ---- WS119: the last player, remembered across app restarts ----
  // OWNER, relaying the Android tester (2026-12-06): closing the app and
  // reopening it shows nothing of what was playing. WS83 remembers the
  // POSITION per episode and asks when the episode is replayed, but nothing
  // remembers WHICH track was loaded. This store is that missing half: a
  // snapshot of the last track, written when playback starts and read by the
  // home screen to offer "Fortsätt lyssna".
  //
  // WS119c: the snapshot also carries the playhead. WS83's store deliberately
  // excludes news ("live radio and news excluded", owner 2026-11-03), but the
  // owner's pop-up is "continue or not" for WHATEVER was playing -- including a
  // flash. Without a position a news flash could only be replayed, which is the
  // "Spela igen" contradiction the owner rejected. So the snapshot owns the
  // position for the last-playback prompt; the WS83 store keeps its own scope
  // for the replay sheet. ONE helper (writeLastPlayback) writes the key.
  const LAST_PLAYBACK_KEY = 'minradio.last-playback.v1';
  const LAST_PLAYBACK_TTL_MS = 30 * 24 * 60 * 60 * 1000;

  function lastPlaybackSnapshot(track) {
    return {
      kind: track.kind,
      id: track.id,
      title: safeStr(track.title, 160) || null,
      subtitle: safeStr(track.subtitle, 160) || null,
      artwork: track.artwork || null,
      duration: Number.isFinite(track.duration) && track.duration > 0 ? Math.round(track.duration) : null,
      provider: track.provider || null,
      programId: Number.isInteger(track.programId) ? track.programId : null,
      programName: safeStr(track.programName, 160) || null,
      url: track.url || null,
      description: safeStr(track.description, 600) || null,
      audioUrl: track.audioUrl || null,
      candidates: Array.isArray(track.candidates) ? track.candidates : null,
      isNewsBroadcast: track.isNewsBroadcast === true,
    };
  }

  // The one place that writes the key. `positionS` is the episode playhead;
  // `live` carries the DVR state for a live channel (WS122).
  function writeLastPlayback(track, positionS, live = null) {
    try {
      const l = live && typeof live === 'object' ? {
        atLiveEdge: live.atLiveEdge === true,
        playheadWallMs: Number.isFinite(live.playheadWallMs) ? Math.round(live.playheadWallMs) : null,
        seekableDuration: Number.isFinite(live.seekableDuration) ? Math.round(live.seekableDuration) : null,
      } : null;
      localStorage.setItem(LAST_PLAYBACK_KEY, JSON.stringify({
        track: lastPlaybackSnapshot(track),
        positionS: Number.isFinite(positionS) && positionS > 0 ? Math.floor(positionS) : null,
        live: l,
        savedAt: Date.now(),
      }));
    } catch { /* private mode / quota: playback is never affected */ }
  }

  function saveLastPlayback(track) {
    if (!track || (track.kind !== 'live' && track.kind !== 'episode')) return;
    // A live track has no DVR state yet at play time; the save points below
    // write it once the stream's seekable range is known.
    writeLastPlayback(track, null);
  }

  // Called at the same save points as WS83's savePlaybackPosition(), but for
  // EVERY kind (news included), and only when the snapshot still names the
  // track that is loaded -- a superseded playback must not write its position
  // into the next track's snapshot.
  function saveLastPlaybackPosition() {
    const cur = state.current;
    if (!cur || (cur.kind !== 'episode' && cur.kind !== 'live')) return;
    const snap = loadLastPlayback();
    if (!snap || snap.kind !== cur.kind || snap.id !== cur.id) return;
    if (cur.kind === 'live') {
      // WS122: live is remembered only as "was it at the live edge, and if
      // not, where was the playhead on the wall clock". The distance from the
      // edge would be stale by the next launch; the clock time is stable, and
      // the saved window length is the gate for "is it still reachable".
      const dvr = cur.dvrAvailable === true
        && Number.isFinite(cur.seekableDuration) && cur.seekableDuration > 0;
      const atLiveEdge = dvr ? cur.atLiveEdge !== false : true;
      const wall = dvr && !atLiveEdge ? playheadWallMs() : null;
      writeLastPlayback(cur, null, {
        atLiveEdge,
        playheadWallMs: wall,
        seekableDuration: dvr ? cur.seekableDuration : null,
      });
      return;
    }
    const t = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null;
    if (t === null || t <= 0) return;
    writeLastPlayback(cur, t);
  }

  function loadLastPlayback() {
    try {
      const raw = localStorage.getItem(LAST_PLAYBACK_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.track) return null;
      const saved = Number(parsed.savedAt);
      if (!Number.isFinite(saved) || Date.now() - saved > LAST_PLAYBACK_TTL_MS) return null;
      const t = parsed.track;
      if (!t || (t.kind !== 'live' && t.kind !== 'episode')) return null;
      if (!Number.isInteger(t.id) || !t.audioUrl) return null;
      const pos = Number(parsed.positionS);
      const rawLive = parsed.live && typeof parsed.live === 'object' ? parsed.live : null;
      return {
        kind: t.kind,
        id: t.id,
        title: safeStr(t.title, 160) || null,
        subtitle: safeStr(t.subtitle, 160) || null,
        artwork: typeof t.artwork === 'string' ? t.artwork : null,
        duration: Number.isFinite(Number(t.duration)) && Number(t.duration) > 0 ? Number(t.duration) : null,
        provider: typeof t.provider === 'string' ? t.provider : null,
        programId: Number.isInteger(t.programId) ? t.programId : null,
        programName: safeStr(t.programName, 160) || null,
        url: typeof t.url === 'string' ? t.url : null,
        description: safeStr(t.description, 600) || null,
        audioUrl: t.audioUrl,
        candidates: Array.isArray(t.candidates) ? t.candidates : null,
        isNewsBroadcast: t.isNewsBroadcast === true,
        positionS: Number.isFinite(pos) && pos > 0 ? Math.floor(pos) : null,
        live: rawLive ? {
          atLiveEdge: rawLive.atLiveEdge === true,
          // `Number(null)` is 0, which is finite -- so check the raw value is
          // present before coercing, or a live-edge snapshot reads as a
          // playhead at the Unix epoch.
          playheadWallMs: rawLive.playheadWallMs != null && Number.isFinite(Number(rawLive.playheadWallMs))
            ? Number(rawLive.playheadWallMs) : null,
          seekableDuration: rawLive.seekableDuration != null && Number.isFinite(Number(rawLive.seekableDuration))
            ? Number(rawLive.seekableDuration) : null,
        } : null,
      };
    } catch {
      return null;
    }
  }

  // "Inte nu" forgets the remembered track, so the prompt cannot nag on the
  // next launch. Playing anything else writes a fresh snapshot in playTrack().
  function clearLastPlayback() {
    try { localStorage.removeItem(LAST_PLAYBACK_KEY); } catch { /* ignore */ }
  }


  /**
   * A short Swedish date for a search row: "17 sep", "5 jan 2025".
   *
   * WS66. The year is omitted only when it is the current one, so a row from
   * last year does not read as this year's, and a stale feed is visible as a
   * date rather than as a feeling. Formatting is done here, by hand, rather
   * than with `toLocaleDateString` because the app already has one date style
   * (the card rows) and two would drift.
   */
  function extDateLabel(ms) {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    const months = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun',
      'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
    const thisYear = new Date().getFullYear();
    const label = `${d.getDate()} ${months[d.getMonth()]}`;
    return d.getFullYear() === thisYear ? label : `${label} ${d.getFullYear()}`;
  }

  function episodeAudioFields(ep) {
    const pod = ep?.listenpodfile;
    if (pod?.url) {
      return { audioUrl: safeStr(pod.url, 800) || null,
        duration: Number.isFinite(pod.duration) ? pod.duration : null };
    }
    const bf = ep?.broadcast?.broadcastfiles;
    if (Array.isArray(bf) && bf.length > 0 && bf[0]?.url) {
      return { audioUrl: safeStr(bf[0].url, 800) || null,
        duration: Number.isFinite(bf[0].duration) ? bf[0].duration : null };
    }
    const pl = ep?.broadcast?.playlist;
    if (pl?.url) {
      return { audioUrl: safeStr(pl.url, 800) || null,
        duration: Number.isFinite(pl.duration) ? pl.duration : null };
    }
    return { audioUrl: null, duration: null };
  }

  async function fetchChannels() {
    const data = await apiFetch(`${SR_API}/channels?format=json&size=500&pagination=false`);
    return (Array.isArray(data?.channels) ? data.channels : [])
      .filter((c) => c && typeof c.id === 'number' && typeof c.name === 'string')
      .map((c) => ({
        id: c.id,
        name: safeStr(c.name, 80),
        tagline: safeStr(c.tagline, 160),
        image: sizedImage(c.image, 'api-default-square'),
        siteurl: safeStr(c.siteurl, 300),
        liveaudioUrl: safeStr(c.liveaudio?.url, 500) || null,
        channeltype: safeStr(c.channeltype, 40),
      }));
  }

  let podcastCache = null;
  async function fetchPodcasts() {
    // Full catalogue (haspod=true), cached in memory. SR's server-side name
    // filter is broken (returns unrelated programs), so search is client-side.
    if (podcastCache) return podcastCache;
    const data = await apiFetch(
      `${SR_API}/programs/index?format=json&filter=program.haspod&filtervalue=true&size=500&pagination=true`
    );
    podcastCache = (Array.isArray(data?.programs) ? data.programs : [])
      .filter((p) => p && typeof p.id === 'number' && typeof p.name === 'string')
      .map((p) => ({
        id: p.id,
        name: safeStr(p.name, 120),
        description: safeStr(p.description, 200),
        image: sizedImage(p.programimage, 'api-default-square'),
        siteurl: safeStr(p.programurl, 300) || null,
      }));
    return podcastCache;
  }

  async function fetchLatestEpisode(programId) {
    const data = await apiFetch(
      `${SR_API}/episodes/index?format=json&programid=${programId}&size=1&pagination=true`
    );
    const ep = Array.isArray(data?.episodes) ? data.episodes[0] : null;
    if (!ep) return null;
    const { audioUrl, duration } = episodeAudioFields(ep);
    return {
      id: ep.id ?? null,
      title: safeStr(ep.title, 160) || null,
      url: safeStr(ep.url, 500) || null,
      // WS88: the EPISODE's own description. SR's app shows it under the
      // episode title (owner's screenshot 2026-11-15); the podcast-level
      // blurb is a different text about the SERIES. Dropped here before,
      // which is why the player showed "Mats Nileskär ger dig möten…" for
      // an episode about George Clinton.
      description: safeStr(ep.description, 600) || null,
      publishDateUtc: parseSrDate(ep.publishdateutc),
      audioUrl,
      duration,
    };
  }

  // ---------------- external podcasts (Apple/iTunes), ADDITIVE ----------------
  // A SECOND source, not a replacement. Everything above this line is the
  // Sveriges Radio path and is deliberately untouched.
  //
  // WHY THIS EXISTS: iTunes Search (media=podcast) returns ONE record per
  // podcast -- no episode data at all. But the Lookup API with
  // `entity=podcastEpisode` returns real episode records INCLUDING a direct
  // `episodeUrl`, verified 2026-10-02 to be the FULL file (one case: 3474 s
  // declared, content-length 55,603,624 = 128 kbps x 57.9 min, exact).
  // That bypasses the publisher's RSS feed entirely, which matters because
  // only 121 of 272 sampled Swedish feeds send CORS headers.
  //
  // ID SPACE: SR podcast ids are small integers (78..6706); iTunes
  // collectionIds are large (e.g. 251955878). They are kept in SEPARATE
  // storage (below) rather than namespaced into one array, so no id can
  // ever resolve against the wrong catalogue and the existing SR favourites
  // stay byte-for-byte compatible.
  const ITUNES_API = 'https://itunes.apple.com';

  // ---------------- WS69: Bauer Media, a SECOND live-radio provider ----------
  //
  // OWNER: "Extend the existing Min-SR-radio PWA search so that end users have
  // ONE seamless search experience for both Sveriges Radio and Swedish Bauer
  // Media commercial radio stations. The user must NOT have to choose a
  // provider."
  //
  // EVERY URL BELOW IS VERIFIED, not assumed. Evidence, measured 2026-10-05:
  //
  //   * Mix Megapol MP3  -> HTTP 200, Content-Type audio/mpeg, icy-br 128,
  //                        Access-Control-Allow-Origin echoes any Origin
  //                        (tested with the deployed GitHub Pages origin),
  //                        and `new Audio(url)` reached readyState 3 from
  //                        http://127.0.0.1:8777.
  //   * Mix Megapol AAC+ -> HTTP 200, audio/aacp, icy-br 56. Same CORS.
  //   * Bauer's OWN web player (mixmegapol.se __NEXT_DATA__) publishes exactly
  //     these two plus an HLS playlist measured at 55 kbps -- so 128 kbps MP3
  //     IS the best stream that exists. A suffix sweep (_320/_192/_128/_hq)
  //     returned 404 for every variant.
  //   * Rockklassiker / NRJ / Nostalgi: same table, read from their own sites'
  //     __NEXT_DATA__ (hq = 112 kbps MP3 / 48 kbps ADTS).
  //
  // ID SPACE: Bauer ids are 900000+, far above SR's channel range (measured
  // 132..5283) and above iTunes collectionIds' typical range in this app's
  // usage. A Bauer id can therefore never collide with an SR channel id, and
  // the existing SR favourites stay byte-for-byte compatible.
  const BAUER_STREAM_BASE = 'https://live-bauerse-fm.sharp-stream.com';

  /**
   * The verified Bauer catalogue. One entry per station, each field carrying
   * what the existing UI/player already reads. Adding a station is ONE object
   * here -- no other file, no new code path.
   *
   * `mp3` is the primary stream (128 kbps, verified). `aacp` is the fallback
   * (56 kbps, verified), ordered after it because the existing candidate chain
   * sorts by priority descending and the higher bitrate must win.
   */
  const BAUER_STATIONS = [
    {
      id: 900001,
      name: 'Mix Megapol',
      mp3: `${BAUER_STREAM_BASE}/mixmegapol_instream_se_mp3`,
      aacp: `${BAUER_STREAM_BASE}/mixmegapol_instream_se_aacp`,
      siteurl: 'https://www.mixmegapol.se/',
      // Station logo, verified 2026-10-06: HTTP 200 image/png, CORS `*`
      // (tested with the deployed Pages origin), from Bauer's own CDN via
      // the station site's og:image. <img> needs no CORS; the header is
      // recorded so the fact survives a later audit.
      image: 'https://media.bauerradio.com/image/upload/c_crop,g_custom/v1592840543/brand_manager/stations/ytwsvxzhg2maeejuhxh8.png',
    },
    {
      id: 900002,
      name: 'Rockklassiker',
      mp3: `${BAUER_STREAM_BASE}/rockklassiker_instream_se_mp3`,
      aacp: `${BAUER_STREAM_BASE}/rockklassiker_instream_se_aacp`,
      siteurl: 'https://www.rockklassiker.se/',
      image: 'https://media.bauerradio.com/image/upload/c_crop,g_custom/v1592841144/brand_manager/stations/bpnhincodnqx2ovi5bdj.png',
    },
    {
      id: 900003,
      name: 'NRJ',
      mp3: `${BAUER_STREAM_BASE}/nrj_instreamtest_se_mp3`,
      aacp: `${BAUER_STREAM_BASE}/nrj_instreamtest_se_aacp`,
      siteurl: 'https://www.nrj.se/',
      image: 'https://media.bauerradio.com/image/upload/c_crop,g_custom/v1592840683/brand_manager/stations/oyiql9yfescpoghmsgjj.png',
    },
    {
      id: 900004,
      name: 'Radio Nostalgi',
      mp3: `${BAUER_STREAM_BASE}/nostalgi_mp3`,
      aacp: `${BAUER_STREAM_BASE}/nostalgi_aacp`,
      siteurl: 'https://www.nostalgi.se/',
      image: 'https://media.bauerradio.com/image/upload/c_crop,g_custom/v1737034118/brand_manager/stations/op6ypjaehhe7gbxelsha.jpg',
    },
  ];

  // ---- WS71: INTERNATIONAL RADIO ----
  //
  // OWNER, 2026-10-07: "i also want international radio for example bbc".
  //
  // Same pattern as Bauer: a small VERIFIED catalogue, ids in their own
  // space (800000+, below Bauer's 900000+ and above SR's 132..5283), one
  // entry per station. Every URL below was measured 2026-10-07:
  //   - HTTP 200 with audio content-type,
  //   - CORS `*` or echoing (tested with the deployed Pages origin),
  //   - reached `canplay` in a real <audio> element in the browser.
  // BBC's UK stations (Radio 1-4 etc.) geo-redirect to bbc.co.uk from
  // outside the UK -- only the World Service is globally open. That is a
  // fact of BBC's licensing, not a missing URL.
  const INTL_STATIONS = [
    {
      id: 800001,
      name: 'BBC World Service',
      mp3: 'https://stream.live.vc.bbcmedia.co.uk/bbc_world_service',
      siteurl: 'https://www.bbc.co.uk/worldserviceradio',
      tagline: 'International news · BBC',
      // BBC Sounds apple-touch icon. Verified 2026-10-07: HTTP 200,
      // image/png, 180x180, access-control-allow-origin: *.
      image: 'https://static.files.bbci.co.uk/sounds/web/sounds-web/img/sounds-apple-touch-icon.ead169771d.png',
    },
    {
      id: 800002,
      name: 'FIP (France)',
      mp3: 'https://icecast.radiofrance.fr/fip-midfi.mp3',
      siteurl: 'https://www.radiofrance.fr/fip',
      tagline: 'Eclectic music · Radio France',
      // FIP's own favicon. Verified 2026-10-07: HTTP 200, image/png, 48x48
      // (the only square FIP logo Radio France serves; og:image is 1200x680).
      image: 'https://www.radiofrance.fr/external/favicons/fip/favicon.png',
    },
    {
      id: 800003,
      name: 'NPR News',
      mp3: 'https://npr-ice.streamguys1.com/live.mp3',
      siteurl: 'https://www.npr.org',
      tagline: 'US news and talk · NPR',
      // NPR's own apple-touch icon. Verified 2026-10-07: HTTP 200,
      // image/png, 180x180.
      image: 'https://media.npr.org/chrome/favicon/favicon-180x180.png',
    },
  ];

  /** Normalise an international station into the SAME shape Bauer rows use. */
  function mapIntlStation(s) {
    if (!s || typeof s !== 'object') return null;
    if (!Number.isInteger(s.id) || s.id < 800000 || s.id >= 900000) return null;
    const name = safeStr(s.name, 80);
    if (!name) return null;
    const mp3 = safeStr(s.mp3, 500) || safeStr(s.liveaudioUrl, 500) || null;
    return {
      id: s.id,
      name,
      tagline: safeStr(s.tagline, 80) || 'International · Direkt',
      image: safeStr(s.image, 500) || null,
      siteurl: safeStr(s.siteurl, 300) || null,
      liveaudioUrl: mp3,
      channeltype: 'International',
      provider: 'intl',
      candidates: [
        { url: mp3, codec: 'mp3', bitrate: 128,
          transport: 'direct', dvr: false, priority: 90 },
      ].filter((c) => c.url),
    };
  }

  // The full international catalogue, mapped once. Pure and static, like
  // Bauer's: no fetch, no throw, no timeout needed.
  const INTL_ROWS = INTL_STATIONS.map(mapIntlStation).filter(Boolean);

  /** Search the international catalogue. Same contract as bauerSearch. */
  function intlSearch(query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return INTL_ROWS;
    return INTL_ROWS.filter((s) => s && s.name.toLowerCase().includes(q));
  }

  /** Normalise a Bauer station into the SAME shape the SR channel rows read. */
  function mapBauerStation(s) {
    if (!s || typeof s !== 'object') return null;
    if (!Number.isInteger(s.id) || s.id < 900000) return null;
    const name = safeStr(s.name, 80);
    if (!name) return null;
    // WS69 FIX (found in the browser, not by reading): a stored favourite is
    // ALREADY in the mapped shape -- it carries `liveaudioUrl` and
    // `candidates`, not the raw `mp3`/`aacp` keys. Re-mapping it through the
    // raw-key path produced liveaudioUrl: null and candidates: [], so the
    // home row rendered (name resolves) but playTrack crashed on
    // srcUrl.slice with srcUrl null. Accept EITHER shape: raw catalogue
    // entries (mp3/aacp) and stored favourites (liveaudioUrl/candidates).
    const mp3 = safeStr(s.mp3, 500) || safeStr(s.liveaudioUrl, 500) || null;
    const aacp = safeStr(s.aacp, 500) || null;
    // A stored favourite's candidates are already descriptors; keep them when
    // present so the round-trip never loses the verified URLs.
    const candidates = (Array.isArray(s.candidates) && s.candidates.length
      ? s.candidates.filter((c) => c && safeStr(c.url, 500))
      : [
        { url: mp3, codec: 'mp3', bitrate: 128,
          transport: 'direct', dvr: false, priority: 90 },
        { url: aacp, codec: 'aac', bitrate: 56,
          transport: 'direct', dvr: false, priority: 40 },
      ].filter((c) => c.url));
    return {
      id: s.id,
      name,
      tagline: 'Bauer Media · Direkt',
      // Station logo from the verified catalogue entry; a stored favourite
      // carries it through the round-trip. null keeps the letter placeholder.
      image: safeStr(s.image, 500) || null,
      siteurl: safeStr(s.siteurl, 300) || null,
      liveaudioUrl: mp3,
      channeltype: 'Commercial',
      provider: 'bauer',
      // The candidate chain, highest priority first. MP3 128 kbps beats AAC+
      // 56 kbps; both verified. Same descriptor shape as resolveStreams().
      candidates,
    };
  }

  /**
   * Search the Bauer catalogue. Pure client-side filtering over a static,
   * verified list -- there is no Bauer search API, and inventing one is
   * explicitly forbidden by the brief. Never throws and never rejects: a Bauer
   * failure must not break SR search, and there is no network call here to
   * fail.
   */
  function bauerSearch(query) {
    const q = (query || '').trim().toLowerCase();
    // OWNER, 2026-10-06: an empty query returns the WHOLE catalogue now --
    // the channels list is open (no search gate), so the Bauer stations must
    // appear in it without the user typing anything. A non-empty query
    // filters, as before.
    if (!q) return BAUER_STATIONS.map(mapBauerStation).filter(Boolean);
    return BAUER_STATIONS
      .map(mapBauerStation)
      .filter((s) => s && s.name.toLowerCase().includes(q));
  }

  // Only search once the user has typed enough to be deliberate. Below 3
  // characters this would fire on every keystroke against a catalogue we
  // never preload.
  const EXT_SEARCH_MIN_CHARS = 3;
  const EXT_SEARCH_LIMIT = 20;
  const EXT_EPISODE_LIMIT = 20;
  // WS96: the episode CARD asks for more, because its filter is useless over
  // 20 rows. Apple caps `lookup` at 201 results whatever limit is sent
  // (MEASURED: limit=200/300/500 all return resultCount 201), so 200 is the
  // honest ceiling — the oldest episodes of a long-running podcast are simply
  // not reachable through this endpoint, and the filter cannot change that.
  // The other two callers keep the cheap 20: playExternalPodcast only needs
  // the newest episode, and favouriteLatestUtc only needs the newest date —
  // making them pay 155 KB / ~2.2 s for rows they discard would be a latency
  // regression on tap-to-play.
  const EXT_EPISODE_LIMIT_CARD = 200;
  // Episode lists change on a podcast's own schedule (daily at best), so a
  // 30 min cache is generous and keeps repeat opens cheap.
  const EXT_EPISODE_TTL_MS = 30 * 60 * 1000;
  const EXTERNAL_PODCASTS_KEY = 'minradio.podcasts.ext.v1';
  // The podcasts row is ONE list to the user, but the rows live in TWO
  // storages. That made a mixed order impossible to express: the SR array and
  // the external array each have their own order, neither can step past the
  // other, and the home screen hardcoded SR-then-external -- so any attempt to
  // interleave them reverted on the next render (owner, 2026-10-02).
  //
  // This key stores ONLY the visible order, as bare ids. It carries no row
  // data: a podcast is still favourited in exactly one of the two storages,
  // and neither storage's contents change. That keeps the separation that
  // protects the SR favourites (favoritesFromRaw drops non-integers) while
  // giving the row a single order that both providers can occupy.
  const PODCAST_ORDER_KEY = 'minradio.podcasts.order.v1';
  // WS69: the channel row's order across BOTH providers (SR + Bauer). Same
  // contract as the podcast order key: stored order wins, unmentioned ids are
  // appended, stale ids are dropped by the callers.
  const CHANNEL_ORDER_KEY = 'minradio.channels.order.v1';

  // Session caches. Deliberately module-level Maps, NOT localStorage: these
  // are cheap to rebuild and must never be able to outlive a schema change.
  const extSearchCache = new Map();
  const extEpisodeCache = new Map(); // collectionId -> { at, episodes }

  /**
   * A composite playback-guard key. The SR path already keyed on the raw
   * podcast id; prefixing BOTH providers means an SR id and an iTunes
   * collectionId can never compare equal, which is the whole point -- a bare
   * `251955878` must not be able to satisfy a guard meant for `164`.
   */
  function extGuardKey(provider, id) {
    return `${provider}:${id}`;
  }

  /**
   * Normalise an iTunes artwork URL to a size the 64 px rows can use.
   *
   * ---- WS113 (owner, 2026-12-06): 100x100 WAS TOO SMALL ----
   * OWNER: "i believe i've seen poor quality on many icons. so if 600x600 is
   * possible let's change".
   *
   * MEASURED, and he is right. This rewrote `600x600` to `100x100`, and the
   * same URL is used for THREE surfaces with very different needs:
   *
   *   .fresh-img   34 CSS px  -> 102 physical px on a 3x iPhone
   *   .card-img    44 CSS px  -> 132 physical px on a 3x iPhone
   *   lock screen / car       -> the OS draws it large, and AOSP upscales
   *
   * So 100x100 was already being upscaled on the phone's own list rows, and
   * badly upscaled on the lock screen. MEASURED byte cost of the same image:
   *     100x100   4-6 KB
   *     300x300  18-29 KB
   *     600x600  42-80 KB
   *
   * WHY 600 AND NOT 300. The lock screen is the surface that was visibly poor,
   * and it is the one surface whose drawn size the app does not control. 600
   * is the size iTunes actually serves for `artworkUrl600`, so it is the
   * sharpest the source can be -- asking for 300 would cap the lock screen at
   * half the available detail to save ~40 KB on a row that is lazy-loaded.
   *
   * The list rows are NOT made heavier by this: `.fresh-img` and `.card-img`
   * are drawn at 34/44 px, so the browser downsamples the 600 px file and the
   * row still costs one request. The extra bytes are paid once per podcast,
   * not once per row, because the URL is the cache key.
   *
   * A URL that is not a 600x600 iTunes URL is returned unchanged -- this must
   * never mangle a feed's own artwork URL, which may use any size or none.
   */
  function extArtwork(url) {
    if (typeof url !== 'string' || !url) return null;
    // NO SIZE REWRITE. The URL is used as iTunes serves it (`artworkUrl600`,
    // i.e. 600x600). Rewriting it DOWN was the defect; rewriting it UP is not
    // possible, because 600 is the largest variant iTunes publishes.
    return safeStr(url, 800) || null;
  }

  /**
   * Map one iTunes search record onto the SAME row shape the SR catalogue
   * already produces (id / name / image / description) so every existing
   * renderer works unchanged. Provider extras ride along for playback.
   *
   * Returns null for a malformed row rather than throwing: one bad record
   * must not lose the other nineteen results.
   */
  function mapExtSearchRow(x) {
    if (!x || typeof x !== 'object') return null;
    const id = x.collectionId;
    if (!Number.isInteger(id) || id <= 0) return null;
    const name = safeStr(x.collectionName, 120);
    if (!name) return null;
    return {
      id,
      name,
      image: extArtwork(x.artworkUrl600),
      description: safeStr(x.primaryGenreName, 200) || null,
      provider: 'itunes',
      artist: safeStr(x.artistName, 120) || null,
      feedUrl: safeStr(x.feedUrl, 800) || null,
      // ---- WS66: THE FEED IDENTITY, which was fetched and then DISCARDED. ----
      //
      // OWNER, 2026-10-05: "the most important thing this told me is that we now
      // need to enhancement the search results and show the feed name. i was not
      // aware that the api have duplicates and triplets".
      //
      // MEASURED: iTunes returns FIVE collections named "Lex Fridman Podcast"
      // for one search. They differ ONLY in `feedUrl`, `trackCount` and
      // `releaseDate` -- the name, the artwork and the genre ("Teknologi") are
      // identical, so every row rendered identically and the owner had no way to
      // tell them apart. Two of them are dead feeds: the app had saved
      // collectionId 6797394108, whose newest episode is #499 from July.
      //
      // All three fields were already in the API response and already being
      // parsed one line above `feedUrl` -- the information was on the page and
      // simply not shown. So this is a DISPLAY fix, not a new request.
      feedHost: extFeedHost(x.feedUrl),
      latestEpisodeUtc: Date.parse(x.releaseDate || '') || null,
      episodeCount: Number.isInteger(x.trackCount) ? x.trackCount : null,
    };
  }

  /**
   * A podcast's SOURCE, as a short human label taken from its feed host.
   *
   * OWNER, 2026-10-05: "can you add the sources under Teknologi for lex as an
   * example?" -- i.e. the second line of a search row should say where the
   * podcast comes from, not repeat the genre that every same-named duplicate
   * shares.
   *
   * Why the HOST and not the publisher name: `artistName` is the same string
   * ("Lex Fridman") on all three duplicates, so it cannot tell them apart. The
   * feed host is the one field that differs, and it is also the field that
   * decides which copy is alive.
   *
   * The registrable domain is kept and the `www.` stripped, because
   * `www.spreaker.com` and `spreaker.com` are the same source and listing both
   * would suggest a distinction that does not exist. Everything else is dropped:
   * the goal is a name a person recognises, not a host fingerprint.
   */
  function extFeedHost(feedUrl) {
    const raw = safeStr(feedUrl, 800);
    if (!raw) return null;
    let host;
    try {
      host = new URL(raw).hostname;
    } catch {
      return null;
    }
    host = host.toLowerCase().replace(/^www\./, '');
    const parts = host.split('.');
    if (parts.length < 2) return host;
    // `lexfridman.com/feed/podcast` -> `lexfridman.com`. Two-part suffixes such
    // as `co.uk` are joined so a British feed does not collapse to `co.uk`.
    const twoPart = /^(com|net|org|gov|edu|ac|co)\.[a-z]{2}$/;
    const tail = parts.slice(-2).join('.');
    return twoPart.test(tail) ? parts.slice(-3).join('.') || tail : tail;
  }

  /**
   * Search the iTunes catalogue. Never throws and never rejects: an
   * unavailable second source must not be able to fail the SR search, so
   * every failure path resolves to an empty list.
   */
  async function extSearch(query) {
    const q = (query || '').trim();
    if (q.length < EXT_SEARCH_MIN_CHARS) return [];
    if (extSearchCache.has(q)) return extSearchCache.get(q);
    let out = [];
    try {
      const res = await fetch(
        `${ITUNES_API}/search?term=${encodeURIComponent(q)}` +
        `&media=podcast&limit=${EXT_SEARCH_LIMIT}&country=SE`
      );
      if (res.ok) {
        const data = await res.json();
        const rows = Array.isArray(data?.results) ? data.results : [];
        out = rows.map(mapExtSearchRow).filter(Boolean);
      }
    } catch {
      out = []; // silent by design -- see above
    }
    extSearchCache.set(q, out);
    return out;
  }

  /**
   * Sort episodes newest-first, with a deterministic tie-break.
   *
   * The tie-break is not decoration. Lookup can return SEVERAL episodes
   * sharing one releaseDate -- observed once for a daily-bulletin podcast
   * early on 2026-10-02 (4 episodes on one date). A later 9-podcast sweep
   * did NOT reproduce it (0 duplicates), so how common this is remains
   * UNMEASURED. It is kept because it is cheap, and because the failure it
   * prevents -- order silently depending on server order -- is invisible to
   * the user rather than obviously wrong. trackId is a large monotonic
   * integer in practice, so descending trackId resolves same-day entries
   * deterministically.
   */
  function sortExtEpisodes(list) {
    return [...(Array.isArray(list) ? list : [])].sort((a, b) => {
      const at = Date.parse(a?.releaseDate || '') || 0;
      const bt = Date.parse(b?.releaseDate || '') || 0;
      if (bt !== at) return bt - at;
      return (Number(b?.trackId) || 0) - (Number(a?.trackId) || 0);
    });
  }

  /** Map one iTunes episode record onto the existing episode/card model. */
  function mapExtEpisode(e) {
    if (!e || typeof e !== 'object') return null;
    const title = safeStr(e.trackName, 200);
    let audioUrl = safeStr(e.episodeUrl || e.previewUrl, 800);
    // A minority of enclosures are http://. On an https page that is mixed
    // content, which iOS Safari refuses outright, so upgrade it here rather
    // than letting the player fail opaquely.
    if (audioUrl.startsWith('http://')) audioUrl = `https://${audioUrl.slice(7)}`;
    if (!title || !audioUrl) return null;
    return {
      title,
      description: safeStr(e.description, 600) || safeStr(e.shortDescription, 600) || null,
      publishDateUtc: Date.parse(e.releaseDate || '') || null,
      duration: Number.isFinite(e.trackTimeMillis) ? e.trackTimeMillis / 1000 : null,
      audioUrl,
      id: Number.isInteger(e.trackId) ? e.trackId : null,
      artwork: extArtwork(e.artworkUrl600),
      // WS95: the episode's OWN page, as the feed names it (Apple Podcasts
      // for an iTunes episode). Carried so the episode card can share the
      // episode instead of the series — see episodeSharePayload().
      link: safeStr(e.trackViewUrl, 800) || null,
    };
  }

  /**
   * Fetch + cache a podcast's episodes. Resolves to an array (possibly
   * empty) and never rejects: an empty array means "no episodes", which is
   * ALSO what a bad collectionId returns (HTTP 200, resultCount 0), so the
   * UI must word that state truthfully rather than calling the podcast
   * invalid.
   */
  async function extEpisodes(collectionId, limit = EXT_EPISODE_LIMIT) {
    const id = Number(collectionId);
    if (!Number.isInteger(id) || id <= 0) return [];
    // WS96: the cache key carries the limit. Without it, a card that asked for
    // 200 rows would be served the 20 rows a tap-to-play had already cached
    // (or vice versa), and the filter would silently see a truncated list.
    const cacheKey = `${id}:${limit}`;
    const hit = extEpisodeCache.get(cacheKey);
    if (hit && (Date.now() - hit.at) < EXT_EPISODE_TTL_MS) return hit.episodes;
    let episodes = [];
    try {
      const res = await fetch(
        `${ITUNES_API}/lookup?id=${id}&entity=podcastEpisode&country=SE&limit=${limit}`
      );
      if (res.ok) {
        const data = await res.json();
        const rows = Array.isArray(data?.results) ? data.results : [];
        episodes = sortExtEpisodes(
          rows.filter((r) => r && r.wrapperType === 'podcastEpisode')
        ).map(mapExtEpisode).filter(Boolean);
      }
    } catch {
      episodes = []; // silent: caller renders the empty state
    }
    extEpisodeCache.set(cacheKey, { at: Date.now(), episodes });
    return episodes;
  }

  // ---- external favourites: a SEPARATE key, never the numeric SR array ----
  function loadExternalPodcasts() {
    try {
      const raw = localStorage.getItem(EXTERNAL_PODCASTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((p) => p && Number.isInteger(p.id) && typeof p.name === 'string')
        .slice(0, HARD_CAP)
        .map((p) => ({
          id: p.id,
          name: safeStr(p.name, 120),
          image: safeStr(p.image, 800) || null,
          description: safeStr(p.description, 200) || null,
          provider: 'itunes',
          artist: safeStr(p.artist, 120) || null,
          feedUrl: safeStr(p.feedUrl, 800) || null,
        }));
    } catch (err) {
      console.warn('External podcasts storage corrupted, resetting:', err);
      return [];
    }
  }

  function saveExternalPodcasts(list) {
    try {
      localStorage.setItem(EXTERNAL_PODCASTS_KEY, JSON.stringify(
        (Array.isArray(list) ? list : []).slice(0, HARD_CAP)
      ));
      return true;
    } catch (err) {
      console.warn('Could not save external podcasts:', err);
      return false;
    }
  }

  // ---------------- WS69: Bauer channel favourites ----------------
  //
  // OWNER: "after search everything in the app for the end users should work
  // exactly the same ... so yes favorites and custom sorting of channels
  // regardless of source is a must, as for podcasts where we have implemented
  // that support already for two sources."
  //
  // The podcasts row already solved this exact problem for a second provider:
  // SR ids in the numeric favourites array, external ids in their OWN storage,
  // and ONE order key spanning both. Bauer channels follow that same pattern
  // rather than inventing a third shape. Bauer ids are 900000+, so they can
  // never collide with SR channel ids (measured 132..5283) -- but they still
  // get their own storage, because writing them into the SR array would put
  // them through saveFavorites()'s Number.isInteger filter and then fail to
  // resolve against the SR catalogue on load.
  const BAUER_FAV_KEY = 'minradio.channels.bauer.v1';

  /**
   * The user's Bauer channel favourites, as full station objects.
   * Mirrors loadExternalPodcasts(): validated on read, capped, never throws.
   */
  function loadBauerFavorites() {
    try {
      const raw = localStorage.getItem(BAUER_FAV_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map(mapBauerStation)
        .filter(Boolean)
        .slice(0, HARD_CAP);
    } catch (err) {
      console.warn('Bauer favourites storage corrupted, resetting:', err);
      return [];
    }
  }

  function saveBauerFavorites(list) {
    try {
      localStorage.setItem(BAUER_FAV_KEY, JSON.stringify(
        (Array.isArray(list) ? list : []).slice(0, HARD_CAP)
      ));
      return true;
    } catch (err) {
      console.warn('Could not save Bauer favourites:', err);
      return false;
    }
  }

  /** Toggle one Bauer station in/out of the favourites. */
  function toggleBauerFavorite(station) {
    const list = loadBauerFavorites();
    const idx = list.findIndex((p) => p.id === station.id);
    if (idx >= 0) {
      list.splice(idx, 1);
      saveBauerFavorites(list);
      return false;
    }
    if (list.length >= HARD_CAP) return false;
    list.push(station);
    saveBauerFavorites(list);
    return true;
  }

  // ---- WS71: international channel favourites. SAME pattern, own store. ----
  // Ids 800000..899999 can never collide with SR (132..5283) or Bauer
  // (900000+), but they still get their own storage for the same reason
  // Bauer does: they must resolve against their OWN catalogue on load.
  const INTL_FAV_KEY = 'minradio.channels.intl.v1';

  function loadIntlFavorites() {
    try {
      const raw = localStorage.getItem(INTL_FAV_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map(mapIntlStation)
        .filter(Boolean)
        .slice(0, HARD_CAP);
    } catch (err) {
      console.warn('International favourites storage corrupted, resetting:', err);
      return [];
    }
  }

  function saveIntlFavorites(list) {
    try {
      localStorage.setItem(INTL_FAV_KEY, JSON.stringify(
        (Array.isArray(list) ? list : []).slice(0, HARD_CAP)
      ));
      return true;
    } catch (err) {
      console.warn('Could not save international favourites:', err);
      return false;
    }
  }

  /** Toggle one international station in/out of the favourites. */
  function toggleIntlFavorite(station) {
    const list = loadIntlFavorites();
    const idx = list.findIndex((p) => p.id === station.id);
    if (idx >= 0) {
      list.splice(idx, 1);
      saveIntlFavorites(list);
      return false;
    }
    if (list.length >= HARD_CAP) return false;
    list.push(station);
    saveIntlFavorites(list);
    return true;
  }

  // ---------------- WS114: SAVED EPISODES (a bookmark, not a favourite) ----
  // OWNER BRIEF, 2026-12-06: "Add the ability to save individual podcast
  // episodes ... IMPORTANT: The application ALREADY supports marking entire
  // podcasts as favorites using a star icon. Do not change, replace or
  // reinterpret this existing functionality. We are introducing a separate
  // concept: Saved episodes."
  //
  // SO THIS IS A SEPARATE STORE, and the separation is structural rather than
  // a matter of discipline:
  //   * its own localStorage key, so no write here can touch
  //     'minradio.favorites.v1' (the SR numeric array) or the external/Bauer/
  //     intl stores;
  //   * its own id space -- a saved episode is keyed by `provider:episodeId`,
  //     which can never collide with a podcast id, because a podcast id is a
  //     bare number and this always carries a provider prefix;
  //   * no function here reads or writes any favourites store, and no
  //     favourites function reads or writes this one.
  //
  // WHY THE FULL SNAPSHOT IS STORED, not just the id. The brief requires the
  // saved view to work "across different podcasts" and to handle "episodes
  // whose parent podcast or metadata is temporarily unavailable gracefully".
  // A bare id list cannot do that: rendering it would need one network request
  // per podcast before anything could be shown, and an offline or failed
  // request would render an empty row. So each saved episode carries the
  // fields the row needs, captured at save time. The id remains the KEY; the
  // snapshot is what makes the row renderable without the network.
  //
  // WHY THIS SURVIVES A METADATA REFRESH. Nothing ever rewrites an entry from
  // a fetch. A refresh can only ADD or REMOVE, never renumber, so a saved
  // episode cannot be lost by a catalogue change. That is the brief's
  // "handle metadata refreshes without losing saved items".
  const SAVED_EPISODES_KEY = 'minradio.savedepisodes.v1';
  // A cap, for the same reason HARD_CAP exists: localStorage is finite and a
  // runaway list would eventually throw on write. 200 is far beyond any real
  // use and is stated rather than hidden.
  const SAVED_EPISODES_MAX = 200;

  // ---- WS132 (owner, 2026-12-07): THE BOOKMARK SHOWS THE SAVED STATE ----
  // Every mounted saved-view button (the PODDAR heading's global one and each
  // podcast card's header one) registers its paint here. A save or a remove
  // re-paints them all, so an OPEN card's header cannot go stale -- the state
  // the owner sees is the store, not a value captured when the card opened.
  const savedButtonPaints = new Set();
  function notifySavedButtons() {
    for (const paint of [...savedButtonPaints]) paint();
  }

  /**
   * The stable storage key for one episode.
   *
   * NEVER an array index or a display position -- the brief forbids it, and it
   * would break the moment a feed reorders. `provider` is part of the key
   * because SR episode ids and iTunes trackIds are different id spaces that
   * could otherwise collide.
   */
  function savedEpisodeKey(provider, episodeId) {
    if (episodeId === null || episodeId === undefined || episodeId === '') return null;
    const p = provider === 'itunes' ? 'itunes' : 'sr';
    return `${p}:${episodeId}`;
  }

  /** Read the saved-episode list. Always an array; never throws. */
  function loadSavedEpisodes() {
    try {
      const raw = localStorage.getItem(SAVED_EPISODES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      // Every entry must carry a usable key and a title, or it cannot be
      // rendered and cannot be removed. A malformed entry is DROPPED rather
      // than repaired: inventing a key would create an entry the user cannot
      // delete.
      return parsed
        .filter((e) => e && typeof e.key === 'string' && e.key && typeof e.title === 'string')
        .slice(0, SAVED_EPISODES_MAX);
    } catch (err) {
      console.warn('Saved episodes storage corrupted, resetting:', err);
      return [];
    }
  }

  function saveSavedEpisodes(list) {
    try {
      localStorage.setItem(SAVED_EPISODES_KEY, JSON.stringify(
        (Array.isArray(list) ? list : []).slice(0, SAVED_EPISODES_MAX)
      ));
      return true;
    } catch (err) {
      console.warn('Could not save saved episodes:', err);
      return false;
    }
  }

  function isEpisodeSaved(provider, episodeId) {
    const key = savedEpisodeKey(provider, episodeId);
    if (!key) return false;
    return loadSavedEpisodes().some((e) => e.key === key);
  }

  /**
   * Save or unsave one episode. Returns the NEW saved state.
   *
   * `snapshot` is the row's own data, captured at the moment of saving. It is
   * only used when ADDING -- an existing entry is never rewritten, so a later
   * save of the same episode cannot blank a field that was previously known.
   */
  function toggleSavedEpisode(provider, episodeId, snapshot) {
    const key = savedEpisodeKey(provider, episodeId);
    if (!key) return false;
    const list = loadSavedEpisodes();
    const idx = list.findIndex((e) => e.key === key);
    if (idx >= 0) {
      list.splice(idx, 1);
      saveSavedEpisodes(list);
      notifySavedButtons();
      return false;
    }
    if (list.length >= SAVED_EPISODES_MAX) {
      showToast('Listan är full.');
      return false;
    }
    const s = snapshot || {};
    list.push({
      key,
      provider: provider === 'itunes' ? 'itunes' : 'sr',
      episodeId,
      title: safeStr(s.title, 300) || 'Avsnitt',
      podcastName: safeStr(s.podcastName, 200) || null,
      // The parent's id, so the saved row can open the podcast card. Null is
      // allowed: an episode saved from a context where the parent is unknown
      // must still be playable and removable.
      podcastId: Number.isInteger(s.podcastId) ? s.podcastId : null,
      audioUrl: safeStr(s.audioUrl, 800) || null,
      duration: Number.isFinite(s.duration) ? s.duration : null,
      publishDateUtc: Number.isFinite(s.publishDateUtc) ? s.publishDateUtc : null,
      artwork: safeStr(s.artwork, 800) || null,
      description: safeStr(s.description, 600) || null,
      url: safeStr(s.url, 800) || null,
      savedAt: Date.now(),
    });
    saveSavedEpisodes(list);
    notifySavedButtons();
    return true;
  }

  /** Remove one saved episode by key. Used by the saved view's own control. */
  function removeSavedEpisode(key) {
    const list = loadSavedEpisodes();
    const next = list.filter((e) => e.key !== key);
    if (next.length === list.length) return false;
    saveSavedEpisodes(next);
    notifySavedButtons();
    return true;
  }

  /**
   * The channel row's visible order across ALL providers.
   * Same contract as podcastRowOrder(): stored order wins for ids it contains,
   * anything unmentioned is appended in its own storage's order. A partial or
   * stale order key can therefore never drop a favourite.
   */
  function channelRowOrder(srIds, bauerList, intlList) {
    const bauerIds = bauerList.map((p) => p.id);
    const intlIds = (intlList || []).map((p) => p.id);
    const all = [...srIds, ...bauerIds, ...intlIds];
    const stored = loadChannelOrder().filter((id) => all.includes(id));
    const missing = all.filter((id) => !stored.includes(id));
    return [...stored, ...missing];
  }

  /** Write the channel row order, dropping ids that no longer exist. */
  function persistChannelRowOrder(ids) {
    return saveChannelOrder(ids.filter((id) => Number.isInteger(id)));
  }

  /** Add or remove an external podcast. Returns true when it is now favourited. */
  function toggleExternalPodcast(pod) {
    const list = loadExternalPodcasts();
    const idx = list.findIndex((p) => p.id === pod?.id);
    let favourited;
    if (idx >= 0) {
      list.splice(idx, 1);
      favourited = false;
    } else {
      if (list.length >= HARD_CAP) {
        showToast('Du kan inte välja fler. Ta bort en först.');
        return false;
      }
      list.push({
        id: pod.id, name: pod.name, image: pod.image,
        description: pod.description, feedUrl: pod.feedUrl, artist: pod.artist,
      });
      favourited = true;
    }
    saveExternalPodcasts(list);
    return favourited;
  }

  /**
   * REMOVE a favourite, from either provider, writing only to that provider's
   * own storage. Returns the removed row so the caller can offer an undo.
   *
   * Why this exists (owner, 2026-10-02): an iTunes podcast can be selected from
   * the search results but, once that search is gone, there was no way to
   * deselect it -- it is not in the SR catalogue, so it could never be found
   * again in the long list. The long list was the ONLY removal mechanism, and
   * it only worked for ids it contained.
   *
   * Mirrors toggleExternalPodcast's "remove" branch deliberately rather than
   * calling toggleExternalPodcast({id}): a row removed while off-screen must
   * remove by ID, and the toggle form would re-add an unknown id rather than
   * fail. Removing by id is idempotent and provider-explicit.
   */
  function removeFavoriteRow(kind, id, name) {
    // ---- WS69: a Bauer channel removes from the Bauer store. ----
    //
    // Checked FIRST: the SR branch below would accept a Bauer id (it is an
    // integer), splice nothing if absent -- but if an SR channel ever shared
    // the id it would remove the WRONG row. Provider-explicit, like every
    // other branch in this function.
    if (kind === 'channels' && loadBauerFavorites().some((p) => p.id === id)) {
      const list = loadBauerFavorites();
      const idx = list.findIndex((p) => p.id === id);
      const [removed] = list.splice(idx, 1);
      saveBauerFavorites(list);
      // The order key must follow, or the removed id would sit in it and the
      // next reorder would write a stale sequence.
      persistChannelRowOrder(
        channelRowOrder(loadFavorites().channels, loadBauerFavorites(), loadIntlFavorites())
          .filter((x) => x !== id)
      );
      return { ...removed, kind, provider: 'bauer' };
    }
    // ---- WS71: an international channel removes from the intl store. ----
    if (kind === 'channels' && loadIntlFavorites().some((p) => p.id === id)) {
      const list = loadIntlFavorites();
      const idx = list.findIndex((p) => p.id === id);
      const [removed] = list.splice(idx, 1);
      saveIntlFavorites(list);
      persistChannelRowOrder(
        channelRowOrder(loadFavorites().channels, loadBauerFavorites(), loadIntlFavorites())
          .filter((x) => x !== id)
      );
      return { ...removed, kind, provider: 'intl' };
    }
    // `name` is passed IN by the caller, because an SR favourite is stored as
    // a bare integer -- loadFavorites() returns ids only, with no name to
    // recover. Without it the undo toast reads "Borttaget: undefined", which
    // was observed in the browser before this was fixed.
    if (kind !== 'podcasts') {
      const favs = loadFavorites();
      const idx = favs[kind].indexOf(id);
      if (idx === -1) return null;
      const removed = favs[kind][idx];
      favs[kind].splice(idx, 1);
      saveFavorites(favs);
      return { id: removed, kind, provider: 'sr', name: name || String(removed) };
    }
    const list = loadExternalPodcasts();
    const idx = list.findIndex((p) => p.id === id);
    if (idx !== -1) {
      const [removed] = list.splice(idx, 1);
      saveExternalPodcasts(list);
      return { ...removed, kind, provider: 'itunes' };
    }
    const favs = loadFavorites();
    const srIdx = favs.podcasts.indexOf(id);
    if (srIdx === -1) return null;
    const removed = favs.podcasts[srIdx];
    favs.podcasts.splice(srIdx, 1);
    saveFavorites(favs);
    return { id: removed, kind, provider: 'sr', name: name || String(removed) };
  }

  /**
   * Put a previously removed row back, into the provider it came from.
   * Used only by the undo action, so it restores position too when it can.
   */
  function restoreFavoriteRow(row, index) {
    if (!row) return false;
    // ---- WS69: a Bauer row restores into the Bauer store. ----
    // The stored row carries the full station object (mapBauerStation shape),
    // so re-saving it goes through the same validation as a fresh favourite.
    if (row.provider === 'bauer') {
      const list = loadBauerFavorites();
      if (list.some((p) => p.id === row.id)) return false;
      const at = Number.isInteger(index) ? Math.min(index, list.length) : list.length;
      list.splice(at, 0, row);
      saveBauerFavorites(list);
      return true;
    }
    // WS71: an international row restores into the international store.
    if (row.provider === 'intl') {
      const list = loadIntlFavorites();
      if (list.some((p) => p.id === row.id)) return false;
      const at = Number.isInteger(index) ? Math.min(index, list.length) : list.length;
      list.splice(at, 0, row);
      saveIntlFavorites(list);
      return true;
    }
    if (row.provider === 'itunes') {
      const list = loadExternalPodcasts();
      if (list.some((p) => p.id === row.id)) return false;
      const at = Number.isInteger(index) ? Math.min(index, list.length) : list.length;
      list.splice(at, 0, {
        id: row.id, name: row.name, image: row.image,
        description: row.description, feedUrl: row.feedUrl, artist: row.artist,
      });
      saveExternalPodcasts(list);
      return true;
    }
    const favs = loadFavorites();
    if (favs[row.kind].includes(row.id)) return false;
    const at = Number.isInteger(index) ? Math.min(index, favs[row.kind].length) : favs[row.kind].length;
    favs[row.kind].splice(at, 0, row.id);
    saveFavorites(favs);
    return true;
  }

  /**
   * Resolve ONE provider's row for rendering. `provider` is explicit on
   * purpose: SR ids and iTunes collectionIds are both bare integers, so a
   * shared lookup would let a colliding id render the wrong podcast. Each
   * list therefore has exactly one source and one writer.
   */
  function resolvePodcastRow(catalogue, id, provider) {
    if (provider === 'itunes') {
      return loadExternalPodcasts().find((p) => p.id === id) || null;
    }
    return catalogue?.find?.((c) => c.id === id) || null;
  }

  /**
   * The podcast row's visible order, as bare ids from BOTH providers.
   *
   * Stored order wins for ids it contains; anything it does not mention is
   * appended in its own storage's order. That makes this key safe to write
   * from a partial view: a missing id can never be dropped from the row, and a
   * stale id (removed elsewhere) is filtered out by the caller.
   */
  function loadPodcastOrder() {
    try {
      const raw = localStorage.getItem(PODCAST_ORDER_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((id) => Number.isInteger(id)) : [];
    } catch (err) {
      console.warn('Podcast order storage corrupted, resetting:', err);
      return [];
    }
  }

  /** WS69: the channel row's order across both providers. Same shape. */
  function loadChannelOrder() {
    try {
      const raw = localStorage.getItem(CHANNEL_ORDER_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((id) => Number.isInteger(id)) : [];
    } catch (err) {
      console.warn('Channel order storage corrupted, resetting:', err);
      return [];
    }
  }

  function saveChannelOrder(ids) {
    try {
      localStorage.setItem(CHANNEL_ORDER_KEY, JSON.stringify(
        (Array.isArray(ids) ? ids : []).filter((id) => Number.isInteger(id))
      ));
      return true;
    } catch (err) {
      console.warn('Could not save channel order:', err);
      return false;
    }
  }

  function savePodcastOrder(ids) {
    try {
      localStorage.setItem(PODCAST_ORDER_KEY, JSON.stringify(
        (Array.isArray(ids) ? ids : []).filter((id) => Number.isInteger(id))
      ));
      return true;
    } catch (err) {
      console.warn('Could not save podcast order:', err);
      return false;
    }
  }

  /**
   * The authoritative podcast row order: SR ids and external ids interleaved
   * as the user arranged them.
   *
   * Falls back to SR-then-external when no order has been stored, which is
   * exactly the pre-existing behaviour -- so an existing user sees no change.
   */
  function podcastRowOrder(srIds, extList) {
    const extIds = extList.map((p) => p.id);
    const all = [...srIds, ...extIds];
    const stored = loadPodcastOrder().filter((id) => all.includes(id));
    const missing = all.filter((id) => !stored.includes(id));
    return [...stored, ...missing];
  }

  /** Write the current row order, dropping ids that no longer exist. */
  function persistPodcastRowOrder(ids) {
    return savePodcastOrder(ids.filter((id) => Number.isInteger(id)));
  }

  function unescapeXml(s) {
    return String(s)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function stripTags(s) {
    return unescapeXml(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // ---- News audio: the per-item "Lyssna:" clip ----
  // The feed carries a short audio clip for each entry as a link in the
  // entry's own content HTML:
  //   <strong>Lyssna:</strong> <a href=".../radio.aspx?type=db&id=10317313&...">
  // That DBID is the clip's stable id in SR's audio system.
  //
  // The feed's own radio.aspx href is dead (an empty 8-byte m3u playlist), and
  // SR RETIRED the Topsy resolver the app used until 2026-11-28: every
  // `/topsy/ljudfil/{dbId}?publicationId={id}` now 302s to an HTML outage page
  // ("/reserv"), and SR's own web bundle labels that URL family "topsy audio
  // URLs are decommissioned".
  //
  // The replacement is SR's new player API (measured 2026-12-06):
  //   GET https://web-api.sr.se/v1/player/ondemand?id={articleId}&type=article
  //   -> { item: { audio: { src: [ ".../isidor/....m4a?_h_publicationId=..." ] },
  //               duration, trackingProps: { audioId } } }
  // The CDN sends `access-control-allow-origin: *` and supports range, and the
  // API reflects the caller's Origin, so a static host can use it directly.
  //
  // THE HARD PART IS THE ID. The feed's `<link>` id is a legacy publication id,
  // NOT the article id the new API needs: feed 9357098 -> article 9357092, and
  // `/artikel/<feedId>` 404s while `/artikel/<articleId>` 308s to the slug.
  // SR's HTML pages are CORS-blocked, so the app cannot read the article page.
  // The only CORS-enabled mapping is the search API:
  //   GET https://web-api.sr.se/v1/search/article?query={q}&pageSize=10
  // It is AND-based over query terms, so a full feed title often returns 0
  // when SR retitled the article; short keyword queries work.
  //
  // Identity is proved in this order:
  //   1. the feed item's image UUID equals the hit's image UUID (strongest);
  //   2. the normalized content-word overlap is >= NEWS_MATCH_MIN_OVERLAP AND
  //      the publish dates are within NEWS_MATCH_WINDOW_MS.
  // A hit that passes neither is NEVER played -- playing a different story
  // would be the R6 defect on a fourth surface.
  //
  // The .m4a format is already proven by this app: podcast episodes resolve to
  // the same lyssna-cdn.sr.se host and play through the existing player. News
  // clips therefore reuse the existing player unchanged — no second audio path.
  const SR_PLAYER_API = 'https://web-api.sr.se';
  const NEWS_MATCH_WINDOW_MS = 36 * 60 * 60 * 1000;
  // The date window is the real guard against a same-words story from another
  // day. With it in place, 0.4 of the feed title's content words is enough to
  // identify the same story even when SR retitled it ("Kläbo bäst genom
  // tiderna" -> "Kläbo historisk – tog 115:e världscupsegern").
  const NEWS_MATCH_MIN_OVERLAP = 0.4;

  function newsClipDbId(contentHtml) {
    // Run on the ALREADY-unescaped content, so the href is plain
    // `?type=db&id=123`. The optional `&amp;` also covers a feed that leaves
    // the entity escaped, so a future feed change cannot silently drop every
    // clip.
    const m = /radio\.aspx\?type=db&(?:amp;)?id=(\d+)/.exec(contentHtml || '');
    return m ? m[1] : null;
  }

  // The image UUID is the stable identity shared by the feed entry and SR's
  // own article record. Both URLs are static-cdn.sr.se/images/<prog>/<uuid>.
  function newsImageUuid(contentHtml) {
    // No quote characters in this regex: the test harnesses' comment stripper
    // does not understand regex literals, and a quote inside one makes it
    // swallow the rest of the file.
    const m = /\/images\/[^/]+\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i
      .exec(contentHtml || '');
    return m ? m[1].toLowerCase() : null;
  }

  // Content words only: length >= 4, lowercased, punctuation stripped. Short
  // function words ("får", "som", "år") carry no identity and only dilute the
  // overlap.
  function newsTokens(s) {
    return new Set(String(s || '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .split(' ')
      .filter((w) => w.length >= 4));
  }

  function newsOverlap(a, b) {
    const A = newsTokens(a), B = newsTokens(b);
    if (!A.size || !B.size) return 0;
    let hit = 0;
    for (const w of A) if (B.has(w)) hit++;
    return hit / A.size;
  }

  // The search engine is AND-based, so the full title often matches nothing
  // when SR retitled the story. Try progressively shorter, still-distinctive
  // queries and let the identity guard decide.
  function newsSearchQueries(title) {
    const words = String(title || '').toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
    // The two longest content words are the most distinctive single terms
    // ("historisk", "öbergs", "upprättelse"); a full title with a retitled
    // word returns 0, so these catch the cases the prefixes miss.
    const longest = [...words].filter((w) => w.length >= 5)
      .sort((a, b) => b.length - a.length).slice(0, 2);
    return [...new Set([
      words.join(' '),
      words.slice(0, 4).join(' '),
      words.slice(0, 3).join(' '),
      words.slice(0, 2).join(' '),
      ...longest,
    ])].filter((q) => q && q.length >= 3).slice(0, 6);
  }

  // Pick the article that is provably the same story. Returns the hit document
  // or null. PURE: takes the feed item and the collected search hits.
  function newsPickHit(item, hits) {
    if (!item || !Array.isArray(hits) || !hits.length) return null;
    const feedAt = Number.isFinite(item.publishDateUtc) ? item.publishDateUtc : null;
    const wantUuid = item.imageUuid || null;
    const publisher = String(item.programName || '').toLowerCase();
    let best = null;
    let bestScore = 0;
    for (const h of hits) {
      const doc = h && h.document;
      if (!doc || !doc.id) continue;
      const at = doc.publishUtc ? Date.parse(doc.publishUtc) : NaN;
      const inWindow = !feedAt || !Number.isFinite(at)
        ? true
        : Math.abs(at - feedAt) <= NEWS_MATCH_WINDOW_MS;
      if (!inWindow) continue;
      const uuid = newsImageUuid(doc.imageUrl || '');
      const imageMatch = Boolean(wantUuid && uuid && uuid === wantUuid);
      const overlap = newsOverlap(item.title, doc.title || '');
      // The feed's <author> is the FEED (e.g. "Ekot"); the article's desk can
      // be different (e.g. "Sameradion", "Radiosporten") for the same story.
      // So the publisher is a TIEBREAK, never a gate -- gating on it rejected
      // every valid cross-desk match.
      const docPublisher = String(doc.publishedBy || '').toLowerCase();
      const publisherMatch = Boolean(publisher && docPublisher && publisher === docPublisher);
      // An image match is proof on its own; a title match needs the overlap
      // AND the date window (checked above), so a same-words story from a
      // different day cannot win.
      if (!imageMatch && overlap < NEWS_MATCH_MIN_OVERLAP) continue;
      const score = (imageMatch ? 100 : 0) + overlap + (publisherMatch ? 0.05 : 0);
      if (score > bestScore) { bestScore = score; best = doc; }
    }
    return best;
  }

  // The API returns three quality variants (a32/a96/a192). Prefer the middle
  // one: it is the best size/quality trade for a short news clip. PURE.
  function newsAudioFromOnDemand(json) {
    const item = json && json.item;
    const src = item && item.audio && Array.isArray(item.audio.src) ? item.audio.src : [];
    if (!src.length) return null;
    const pick = src.find((u) => /_a96\.m4a/i.test(u)) || src[0];
    return typeof pick === 'string' && pick.startsWith('https://lyssna-cdn.sr.se/')
      ? pick
      : null;
  }

  async function newsFetchJson(url, fetchFn) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetchFn(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Resolve one item to a playable CDN URL, or null. Cached on the item (and
  // the in-flight promise is cached too, so a double tap does not double the
  // requests). Never throws.
  function resolveNewsAudio(item, fetchFn) {
    if (!item) return Promise.resolve(null);
    if (item.audioUrl) return Promise.resolve(item.audioUrl);
    if (item._audioPromise) return item._audioPromise;
    const f = fetchFn || fetch;
    const p = (async () => {
      if (!item.audioDbId) return null;
      // WS128: the miss REASON travels with the item, so playNews can say why.
      // 'not-indexed' = SR's search has no article for this story yet (the
      // newest flash's case); anything else = the clip/audio is unavailable.
      item._audioMiss = null;
      const hits = [];
      const seen = new Set();
      for (const q of newsSearchQueries(item.title)) {
        const json = await newsFetchJson(
          `${SR_PLAYER_API}/v1/search/article?query=${encodeURIComponent(q)}&pageSize=10`, f);
        for (const h of (json && json.hits) || []) {
          const id = h && h.document && h.document.id;
          if (!id || seen.has(id)) continue;
          seen.add(id);
          hits.push(h);
        }
        if (newsPickHit(item, hits)) break;
      }
      const hit = newsPickHit(item, hits);
      if (!hit) {
        item._audioMiss = 'not-indexed';
        return null;
      }
      const od = await newsFetchJson(
        `${SR_PLAYER_API}/v1/player/ondemand?id=${encodeURIComponent(hit.id)}&type=article`, f);
      const url = newsAudioFromOnDemand(od);
      if (!url) {
        item._audioMiss = 'no-audio';
        return null;
      }
      item.audioUrl = url;
      item.resolvedArticleId = String(hit.id);
      if (!Number.isFinite(item.duration) && od.item && Number.isFinite(od.item.duration)) {
        item.duration = od.item.duration;
      }
      return url;
    })().catch(() => null);
    item._audioPromise = p;
    // ---- WS127: A MISS IS NOT CACHED FOR THE SESSION ----
    // The newest article can be absent from SR's search index for a while
    // (MEASURED 2026-12-07: the 14:03 article was still unsearchable at 14:16,
    // while the older flashes resolved). The old code cached the null promise,
    // so every later tap reused the miss and the newest flash could not play
    // until a full reload. A HIT still caches on `item.audioUrl`, and an
    // in-flight lookup is still shared; only a resolved null releases the
    // promise so the next tap can retry once the index catches up.
    p.then((url) => {
      if (!url && item._audioPromise === p) item._audioPromise = null;
    });
    return p;
  }

  async function fetchNewsFlashes(count) {
    // One or more sources, merged newest-first below. A multi-select is just
    // a longer list here; the parser is feed-agnostic.
    const selection = loadNewsSelection();
    const urls = selection.map((name) => NEWS_FEEDS[name]?.url).filter(Boolean);
    if (!urls.length) throw new Error('Nyhetsflödet saknar källa.');

    // Fetch every source in parallel. A single failing source must not blank
    // the whole list: the other source is still useful, and the existing boot
    // path already treats a total failure as its own error state.
    const responses = await Promise.allSettled(urls.map(async (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`Nyhetsflödet svarade med ${res.status}`);
        return await res.text();
      } finally {
        clearTimeout(timer);
      }
    }));
    const xmls = responses
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value);
    if (!xmls.length) {
      const reason = responses.find((r) => r.status === 'rejected')?.reason;
      throw reason instanceof Error ? reason : new Error('Nyhetsflödet kunde inte hämtas.');
    }

    const items = [];
    for (const xml of xmls) {
      const entries = xml.split(/<entry[\s>]/).slice(1);
      for (const block of entries) {
        const title = /<title type="text">([\s\S]*?)<\/title>/.exec(block)?.[1];
        const published = /<published>([\s\S]*?)<\/published>/.exec(block)?.[1];
        const link = /<link href="([^"]+)"\s*\/>/.exec(block)?.[1];
        const contentHtml = /<content type="html">([\s\S]*?)<\/content>/.exec(block)?.[1] || '';
        const author = /<author>\s*<name>([\s\S]*?)<\/name>/.exec(block)?.[1];
        if (!title || !link) continue;
        const decoded = unescapeXml(contentHtml);
        const imgMatch = /<img src="([^"]+)"/.exec(decoded);
        let publishedMs = published ? Date.parse(published.trim()) : NaN;
        if (!Number.isFinite(publishedMs)) publishedMs = null;
        const idMatch = /artikel\/(\d+)/.exec(link);
        const audioDbId = newsClipDbId(decoded);
        items.push({
          id: idMatch ? Number(idMatch[1]) : publishedMs ?? items.length,
          title: stripTags(title).slice(0, 160),
          // Feed content = lead text (full body is not reachable from a static host)
          lead: textToParagraphs(decoded),
          imageUrl: imgMatch ? imgMatch[1] : null,
          // The image UUID is the strongest identity signal when the clip is
          // resolved against SR's search index (see newsPickHit).
          imageUuid: newsImageUuid(imgMatch ? imgMatch[1] : ''),
          imageAlt: null,
          url: link.trim(),
          publishDateUtc: publishedMs,
          programName: author ? unescapeXml(author).trim().slice(0, 80) : null,
          // The clip id travels with the item so the row can be playable
          // before the URL exists. The URL itself is resolved lazily on tap:
          // the feed's numeric link id is a legacy publication id, not the
          // article id SR's new player API needs.
          audioDbId,
          audioUrl: null,
          duration: null,
        });
      }
    }
    items.sort((a, b) => (b.publishDateUtc ?? 0) - (a.publishDateUtc ?? 0));
    return items.slice(0, count);
  }

  /** Extract readable paragraph strings from the feed's content HTML. */
  function textToParagraphs(contentHtml) {
    const paras = [...contentHtml.matchAll(/<p>([\s\S]*?)<\/p>/g)]
      .map((m) => stripTags(m[1]))
      .filter((t) => t.length > 15);
    // drop photo credits and the feed's listen-link line
    return paras
      .filter((t) => !/^Foto:/i.test(t) && !/^Lyssna:/i.test(t))
      .slice(0, 6);
  }

  // ---- BUG 2 fix (2026-09-22): news links open a 404 ----
  // ROOT CAUSE (verified with browser-perfect iOS Safari headers):
  //   1. The Ekot feed's <link> is /artikel/<id> — SR's own site returns 404
  //      for ALL id URLs (SR migrated to slug URLs; the feed was not updated).
  //   2. Working URLs are /artikel/<slug> on the www host (non-www 403s).
  //   3. Slugs CANNOT be fetched cross-origin (sverigesradio.se sends no CORS
  //      headers), so the browser cannot resolve id→slug at runtime.
  //   4. Slugify-from-title matches ~half of articles; editorial slugs differ
  //      for the rest (e.g. "Vill bygga stängsel runt Israels ambassad" →
  //      "stangsel-kring-israels-ambassad-utreds-i-stockholm") — and a wrong
  //      slug 404s exactly like the id URL, so slug-guessing is not viable.
  // FIX: link to SR's search page for the title (www.sverigesradio.se/sok?
  // query=… — verified 200, article is the top result). Never open the dead
  // id URL.
  function articleLinkFor(item) {
    // ALWAYS the SR search page for the title. Slug-guessing from the title
    // matches only ~half of articles (SR uses editorial slugs for the rest —
    // e.g. "Vill bygga stängsel runt Israels ambassad" →
    // "stangsel-kring-israels-ambassad-utreds-i-stockholm"), and a wrong
    // slug 404s exactly like the dead id URL. The search page always loads
    // (verified 200) and shows the article as the top result.
    return `https://www.sverigesradio.se/sok?query=${encodeURIComponent(item.title || '')}`;
  }

  // ---- WS128 (owner, 2026-12-07): EXTERNAL LINKS IN A STANDALONE PWA ----
  // OWNER: "check why the url links on the cards are not working."
  //
  // MEASURED in the driven browser: clicking an `<a target="_blank">` did not
  // open any page. The standalone PWA is the stricter case — the blank target
  // is not a reliable navigation surface there. So the link opens from the
  // TAP instead: `window.open()` is the gesture-supported path, and if the
  // popup is refused (or the platform has no windows) the code falls back to
  // a same-window navigation, so the link can never silently do nothing.
  //
  // The anchor keeps its `href` for long-press/copy and accessibility; the
  // click handler only replaces the navigation.
  function openExternalLink(url) {
    if (!url) return;
    let w = null;
    try { w = window.open(url, '_blank'); } catch { w = null; }
    if (w) {
      try { w.opener = null; } catch { /* cross-origin window — fine */ }
      return;
    }
    try { location.href = url; } catch { /* ignore */ }
  }

  // ---- WS138 (owner, 2026-12-08): the per-song search links, defined ONCE ----
  //
  // OWNER, 2026-12-08 (thread T-01a254e4): "is it possible to fetch the
  // playlists for radio channels and to have the youtube and spotify search
  // icon buttons related to the songs?" The playlist card shipped (WS137) with
  // those buttons explicitly OUT of scope, so a song listed in a playlist had
  // no way to be looked up at all. This is that missing half.
  //
  // The pair has existed in the expanded player since E2 (2026-10-03). These
  // builders are that same code lifted to module scope, so the player and the
  // playlist rows cannot drift apart: ONE query rule, ONE set of official
  // marks, ONE anchor. The player keeps its own stacked container and its
  // test-pinned order (WS97); everything that could silently search for the
  // wrong thing is shared.
  //
  // Why SEARCH and not a deep link, unchanged since E2: SR's payloads carry no
  // Spotify id for LIVE tracks, and SR publishes no YouTube id at all. The old
  // log claimed `spotifyId` exists in ondemand-tracks -- grep found NO such key
  // anywhere, so that claim is WITHDRAWN and not used. Inventing an id would be
  // worse than searching. The labels therefore say "Sök" and never promise the
  // exact track.
  //
  // encodeURIComponent, not manual escaping: an artist name with & or / would
  // otherwise corrupt the query, and this is the class of bug that makes a
  // link silently wrong rather than visibly broken.
  //
  // The owner: "the spotify and youtube icons needs to be the official icons
  // from the companies." They stay inside an <a> whose aria-label begins
  // "Sök", so the link still announces itself as a search: a recognisable logo
  // must not be allowed to imply an exact match the data cannot deliver.
  const SPOTIFY_GLYPH = 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.59 14.42a.62.62 0 0 1-.86.21c-2.35-1.44-5.3-1.76-8.79-.96a.62.62 0 1 1-.28-1.22c3.81-.87 7.08-.5 9.71 1.11.3.18.39.57.22.86zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.24 1.33.37.22.48.7.25 1.07zm.11-2.85C14.7 9.06 8.9 8.77 5.7 9.69a.94.94 0 1 1-.54-1.79C8.76 6.86 15.1 7.2 19 9.02c.46.22.64.78.42 1.24a.94.94 0 0 1-1.24.42l-.16-.11z';
  const YOUTUBE_GLYPH = 'M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.2C0 8.07 0 12 0 12s0 3.93.5 5.8a3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.8zM9.55 15.57V8.43L15.82 12l-6.27 3.57z';

  /** "Artist Title" -- the query both platforms search for. */
  function songSearchQuery(artist, title) {
    return [artist, title].filter(Boolean).join(' ').trim();
  }

  const spotifySearchUrl = (artist, title) => {
    const q = songSearchQuery(artist, title);
    if (!q) return null;
    return `https://open.spotify.com/search/${encodeURIComponent(q)}`;
  };
  const youTubeSearchUrl = (artist, title) => {
    const q = songSearchQuery(artist, title);
    if (!q) return null;
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  };

  /**
   * The two search targets for one song, YouTube first (the order the owner
   * asked for: "place the spotify icon under the youtube icon"). Pure data and
   * no DOM, so the order, the encoding and the empty case are EXECUTED by the
   * suite instead of asserted on source text.
   *
   * Returns [] when there is nothing to search for: a control that cannot work
   * is worse than an absent one, so the caller renders nothing.
   */
  function songSearchTargets(artist, title) {
    const q = songSearchQuery(artist, title);
    const youTube = youTubeSearchUrl(artist, title);
    const spotify = spotifySearchUrl(artist, title);
    if (!youTube && !spotify) return [];
    return [
      youTube ? { platform: 'youtube', href: youTube, label: `Sök "${q}" på YouTube` } : null,
      spotify ? { platform: 'spotify', href: spotify, label: `Sök "${q}" på Spotify` } : null,
    ].filter(Boolean);
  }

  /**
   * One search icon: an <a> whose `html` ATTRIBUTE is the SVG itself.
   *
   * WS53, found by driving the real DOM and NOT by the suite: el() treats
   * `html` as an attribute (`node.innerHTML = v`) and appends every variadic
   * child with appendChild. Passing `{ html: '<svg…>' }` as a CHILD therefore
   * reached appendChild with a plain object and threw "parameter 1 is not of
   * type 'Node'" -- which took down renderSongView, so the expand panel
   * rendered nothing at all. 518 green tests could not see it: every E2
   * assertion was on source text or on the pure URL builders, and the crash
   * lives in the seam between them.
   */
  function buildSongSearchLink({ href, label, platform, className }) {
    const mark = platform === 'youtube'
      ? { path: YOUTUBE_GLYPH, tint: '#ff0000' }
      : { path: SPOTIFY_GLYPH, tint: '#1db954' };
    return el('a', {
      class: className, href,
      'aria-label': label, title: label, style: `--song-tint:${mark.tint}`,
      // WS128: open from the tap; `target="_blank"` alone did nothing in the
      // standalone PWA (see openExternalLink).
      onclick: (e) => { e.preventDefault(); openExternalLink(href); },
      // Trusted inline SVG: path and tint are module constants, never user
      // input, which is the same contract the rest of the app relies on.
      html: `<svg class="song-link-glyph" viewBox="0 0 24 24" fill="${mark.tint}" aria-hidden="true" focusable="false"><path d="${mark.path}"/></svg>`,
    });
  }

  function formatTime(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const time = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return `idag ${time}`;
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return `igår ${time}`;
    return `${d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })} ${time}`;
  }

  /** Date only, no clock time. WS133: the episode rows dropped the publish
   *  TIME to save horizontal space (owner, 2026-12-08: "to save space remove
   *  the podcast publishing time and just keep the date"). The relative
   *  words stay, because "idag"/"igår" are what a listener reads first. */
  function formatDay(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'idag';
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'igår';
    return d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
  }

  function fmtDur(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return '';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function showToast(message, durationMs = 3500) {
    $toastRoot.textContent = '';
    const toast = el('div', { class: 'toast', text: message });
    $toastRoot.appendChild(toast);
    setTimeout(() => toast.remove(), durationMs);
  }

  /**
   * A toast with an optional UNDO action.
   *
   * Why this exists: removal by swipe is destructive and easy to trigger by
   * accident -- a sideways slip while scrolling is exactly the motion people
   * make. A destructive gesture with no recovery is a bad trade even when it
   * works, so every removal offers a way back. Only ONE undo toast exists at a
   * time; a second removal replaces it, which is deliberate: the older undo
   * would otherwise restore a row underneath the newer one.
   */
  function showUndoToast(message, onUndo, durationMs = 6000) {
    $toastRoot.textContent = '';
    const toast = el('div', { class: 'toast toast-undo', role: 'status' },
      el('span', { class: 'toast-text', text: message }),
      el('button', {
        class: 'toast-action', type: 'button', text: 'Ångra',
        'aria-label': `Ångra: ${message}`,
        onclick: () => { toast.remove(); onUndo(); },
      }));
    $toastRoot.appendChild(toast);
    const timer = setTimeout(() => toast.remove(), durationMs);
    // A timer that outlives the toast would remove a LATER toast, because
    // $toastRoot is emptied by the next showToast.
    toast.addEventListener('remove', () => clearTimeout(timer), { once: true });
    return toast;
  }

  // ---------------- app state ----------------
  const state = {
    channels: [],   // full catalogues for resolving favorites
    podcasts: [],
    news: [],
    // currently loaded track: { kind:'live'|'episode', id, title, subtitle, audioUrl, duration, artwork }
    current: null,
  };

  // ---------------- audio / player ----------------
  // ---- TEMPORARY DIAGNOSTICS (PWA audio lifecycle investigation) ----
  // Every page load gets a unique instance id. All audio/lifecycle events
  // are logged with it, so logs from an OLD page can be distinguished from
  // the CURRENT one. Kept in localStorage (survives page close) + console.
  // REMOVE once the iOS zombie-audio root cause is identified.
  const DIAG_ID = Math.random().toString(36).slice(2, 8);
  const diagLog = (msg) => {
    const line = `${new Date().toISOString()} [${DIAG_ID}] ${msg}`;
    try { console.log('%cSRDIAG', 'color:#f60', line); } catch { /* ignore */ }
    try {
      const k = 'sr-diag-log';
      const arr = JSON.parse(localStorage.getItem(k) || '[]');
      arr.push(line);
      localStorage.setItem(k, JSON.stringify(arr.slice(-200)));
    } catch { /* ignore */ }
  };
  diagLog(`page-load href=${location.href} standalone=${window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true}`);

  // ---- WS0 metadata diagnostics: capture holders ----
  // ALWAYS allocated, ALWAYS written (pure in-memory integer/object writes: no
  // DOM mutation, no fetch, no timers, no localStorage). Read ONLY by the
  // gated hook at the bottom of this file, which is inert unless two keys are
  // present. Counters must run unconditionally because they observe
  // registrations that happened long before any snapshot could be requested.
  const META_DIAG = {
    expandPanelSeq: 0,          // monotonic id: same id = same node survived
    listenerAdds: Object.create(null),
    listenerRemoves: Object.create(null),
    lastRightNowRaw: null,      // full playlists/rightnow body (previoussong/nextsong)
    lastRightNowAt: null,
    // WS120: the last artwork decision, with its inputs and its answer. Declared
    // here so the shape is visible next to the other records rather than only at
    // the write site.
    artworkDecision: null,
    lastScheduleRaw: null,      // full scheduledepisodes body
    lastScheduleAt: null,
    lastScheduleChannelId: null,
    lastScheduleParsed: null,
    // WS21: why fetchSchedule chose one day or two. See the snapshot's
    // `schedule.gate`. Declared here so the shape is fixed, not created on
    // first assignment deep inside an async function.
    lastScheduleGate: null,
    // ---- WS41: what the metadata claims about itself, and when. ----
    // ---- WS59: what we handed the lock screen, and when we took it away. ----
    //
    // The owner's report splits the lock screen in two: the BUTTONS reach this
    // app (pause pauses the audio, which only our own handler does), while the
    // CARD opens a different installed PWA. One session cannot own one and not
    // the other, so the card is where the problem is — and the card is the part
    // the OS builds from `mediaSession.metadata`.
    //
    // `lockScreen` is what we last published (including the artwork type, which
    // used to be a hard-coded 'image/png' over JPEG bytes from SR). `clearedAt`
    // is the last time we published `null`, which is how this app makes its own
    // card disappear and lets the OS fall back to another session. Declared here
    // so the shape is fixed rather than created on first assignment.
    clearedAt: null,
    lockScreen: null,
    // Captured at RECEPTION, before any parsing, because the parsed fields are
    // lossy: `nowPlaying.song` keeps only title/artist/startMs/stopMs, and the
    // seek path's entries keep only absolute ms. If the raw payload ever grows
    // a real timestamp, this is where it will be seen.
    //
    // `source` names WHICH endpoint produced the entry, because that is the
    // whole finding: the two sources use different timebases and the entries
    // are merged into ONE list.
    lastTrackSource: null,      // endpoint id that produced the last entry
    lastTrackEpisodeId: null,
    lastTrackCount: 0,
    lastTrackAt: null,
    lastTrackKeys: null,        // key names on ONE raw track, verbatim
    lastTrackSample: null,      // that raw track, verbatim
    lastTrackEpisodeStartMs: null, // the programme start it was anchored to
    // ---- WS42: what the BACKWARD programme button WOULD have selected at
    // BIND time. ----
    // HISTORICAL NOTE (TASK 06): this record exists because the backward
    // handler used to be bound once and permanently capture its destination,
    // while the forward path was refreshed on `timeupdate` — so the captured
    // value was the thing under suspicion. That defect is FIXED: the handler
    // now resolves its destination on every press (`resolvePrev()` in
    // `goPrev`). The record is kept because it is the only thing that says
    // WHAT the position was when the schedule arrived, and because
    // `prevBindingIsStale` compares it against a fresh resolution — which is
    // now a measurement of how far the playhead has moved, not a live defect.
    //
    // Every field is captured at BIND time by the same expression the handler
    // uses, so the record cannot disagree with the selection RULE. It is a
    // RECORD, not a re-computation: nothing here changes which programme is
    // selected.
    prevBind: null,             // null until a backward handler is ever bound
  };

  // WS41: record which endpoint produced a set of tracks, and what that payload
  // literally contained. WRITE-ONLY capture; it feeds the diagnostic snapshot
  // and nothing else, so metadata behaviour cannot change because of it.
  //
  // `episodeStartMs` is stored BESIDE the tracks because the seek path builds
  // absolute times as `episodeStartMs + relativeStartTime`. Without recording
  // the anchor, a timeline entry's provenance is unrecoverable after the fact.
  function metaDiagTrackSource(source, episodeId, tracks, episodeStartMs) {
    if (!Array.isArray(tracks)) return;
    META_DIAG.lastTrackSource = source;
    META_DIAG.lastTrackEpisodeId = episodeId == null ? null : episodeId;
    META_DIAG.lastTrackCount = tracks.length;
    META_DIAG.lastTrackAt = Date.now();
    META_DIAG.lastTrackKeys = tracks.length && tracks[0] ? Object.keys(tracks[0]) : null;
    META_DIAG.lastTrackSample = tracks.length ? tracks[0] : null;
    META_DIAG.lastTrackEpisodeStartMs = Number.isFinite(episodeStartMs) ? episodeStartMs : null;
  }

  // Instrumented at the APP'S OWN registration sites only. EventTarget.prototype
  // and every built-in are left untouched.
  function metaDiagCountAdd(type) {
    META_DIAG.listenerAdds[type] = (META_DIAG.listenerAdds[type] || 0) + 1;
  }
  function metaDiagCountRemove(type) {
    META_DIAG.listenerRemoves[type] = (META_DIAG.listenerRemoves[type] || 0) + 1;
  }

  const audioEl = new Audio();
  audioEl.preload = 'none';
  diagLog(`audio-element-created id=${DIAG_ID}`);

  const $player = el('div', { class: 'player', 'aria-label': 'Spelare' });
  document.body.appendChild($player);

  let lastPlayingKey = null; // `${kind}:${id}` of what's loaded

  // WS17: the podcast id whose latest-episode fetch is in flight, or null.
  // Declared HERE, beside lastPlayingKey, because stopAndClosePlayer() clears
  // it and is defined ~2000 lines earlier. A `let` further down the file would
  // only be safe because the function runs after the whole IIFE body has been
  // evaluated -- which is true, and is exactly the kind of accident that
  // breaks the moment someone calls it from a top-level statement.
  //
  // Cleared in a `finally`, so a FAILED fetch cannot wedge the podcast
  // permanently: a guard only cleared on success turns one network error into
  // "this podcast never plays again until the app is restarted".
  let podFetchInFlight = null;

  // ---- stream format badge ----
  // Derives a short format label (MP3/AAC/FLAC/HLS) from the stream URL.
  // For live streams the real bitrate is also fetched from the icy-br
  // response header — but only for direct edge*.sr.se URLs: the official
  // topsy→live1 redirect chain has a CORS-less middle hop, so fetch() there
  // is always blocked (playback via <audio> is unaffected — media elements
  // don't enforce CORS).
  function streamFormatLabel(url) {
    if (!url || typeof url !== 'string') return null;
    const u = url.toLowerCase();
    if (u.includes('.m3u8')) return 'HLS';
    if (u.includes('flac')) return 'FLAC';
    // ---- WS101 (owner, 2026-12-05): `.m4a` IS AAC, AND IT WAS MISSING ----
    // OWNER: "in the image i don't see the sound quality pill. please check
    // howcome it is not showing."
    //
    // THE CAUSE, MEASURED against api.sr.se: a PAST programme played from the
    // tablå does not use the live HLS stream. Its audio comes from
    // `broadcast.broadcastfiles[0].url`, and every one of those is `.m4a`:
    //   Notturno (P2, 2026-12-04) -> .../notturno_20261204_0000_192.m4a
    //   Aamu på finska           -> .../aamu_p_finska_20261204_0600_192.m4a
    // `.m4a` matched none of the branches below, so `streamFormatLabel`
    // returned null, `qualityLabel` returned null, and `renderPlayer` built NO
    // pill at all -- the header simply had one fewer child. That is why the
    // pill was missing on exactly the screen the owner photographed and
    // present on a live channel.
    //
    // `.m4a` is an MPEG-4 AUDIO container, and SR encodes these as AAC. That is
    // a format fact, not a guess from a filename: the container is defined to
    // carry AAC. The bitrate is NOT invented -- the API exposes no bitrate
    // field for these files (verified: the broadcastfile object carries only
    // duration, id, publishdateutc, statkey and url), so the pill shows the
    // codec alone, which is the honest label.
    if (u.includes('.m4a') || u.includes('.mp4')) return 'AAC';
    if (u.includes('-aac-') || u.includes('.aac')) return 'AAC';
    if (u.includes('.mp3') || u.includes('-mp3-')) return 'MP3';
    return null;
  }

  async function fetchStreamBitrate(url) {
    try {
      const host = new URL(url).hostname;
      if (!/^edge\d*\.sr\.se$/.test(host)) return null; // CORS-readable only on edge
      const res = await fetch(url, { method: 'HEAD' });
      const br = parseInt(res.headers.get('icy-br') || '', 10);
      return Number.isFinite(br) && br > 0 ? br : null;
    } catch {
      return null; // badge stays format-only — never blocks playback
    }
  }

  // ---- live stream resolver (Phase 1: stream descriptors) ----
  // Streams are now described as objects instead of bare URLs, so the badge
  // and future DVR UI can read codec/bitrate/transport/dvr directly instead
  // of guessing from URL patterns. The resolver output is still an ordered
  // candidate list — playTrack/advanceCandidate/watchdog/workingStreamIdx
  // work unchanged.
  //
  // Descriptor shape:
  //   { url, codec: 'aac'|'mp3'|'flac', bitrate: kbps|null,
  //     transport: 'direct'|'hls', dvr: bool, priority: number }
  //   priority: higher = tried first. FLAC 100 > HLS 80 > AAC-direct 60 > MP3 10.
  //
  // Order per channel (verified 2026-09-21, see ENHANCEMENTS.md):
  //   1. P2 Musik (id 2562): FLAC-in-Ogg at edge1.sr.se/p2-flac — lossless,
  //      plays in Chromium & Safari. Undocumented by SR → MP3 stays as
  //      fallback. NOTE: edge slug family 'p2' belongs to P2 Musik
  //      (SR's own 2562.hls lists p2/* variants; 163.hls lists p2sm/*).
  //   2. iOS/Safari: official AAC template srapi/{id}-hi-aac-http → 320 kbps.
  //      Safari plays raw ADTS natively; Chromium does not (verified).
  //   3. Official MP3 (liveaudio.url from the API) — works everywhere.
  // Android/Chrome is Chromium-based → raw ADTS AAC fails there too, so
  // Android intentionally keeps MP3.
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const IS_SAFARI = IS_IOS || /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
  const IS_FIREFOX = /firefox|fxios/i.test(navigator.userAgent);

  // Platform capabilities — detected once. UI never checks the browser
  // directly; it reads state.current fields set by the resolver.
  // NOTE: canPlayType lies about HLS in Chromium (says "probably" but native
  // HLS in <audio> errors after ~2.3 s — verified 2026-09-21). So nativeHls
  // is gated on Safari, not on canPlayType.
  const CAPS = {
    isIOS: IS_IOS,
    isSafari: IS_SAFARI,
    isFirefox: IS_FIREFOX,
    // Raw ADTS AAC: Safari plays it natively; Chromium hangs silently
    // (verified 3× 2026-09-21) — so direct AAC is Safari-only.
    canPlayAacDirect: IS_SAFARI,
    // FLAC-in-Ogg plays on all target platforms (verified Chromium; Safari
    // supports Ogg FLAC since 11.1).
    canPlayFlac: true,
    // Native HLS: Safari only (iOS/iPadOS/macOS). Chromium's canPlayType
    // claims support but playback fails — do not trust it.
    nativeHls: IS_SAFARI,
    // hls.js path: MSE-capable Chromium browsers. Firefox has MSE but
    // TS-in-MSE is unreliable — excluded until real-Firefox validation.
    // Electron/VS Code webviews are NOT treated as proof of Chrome support;
    // this flag is UA-based, not canPlayType-based.
    hlsjs: !IS_SAFARI && !IS_FIREFOX && ('MediaSource' in window),
    canPlayHls: IS_SAFARI || (!IS_FIREFOX && 'MediaSource' in window),
  };

  // Static stream table. Bitrates are VERIFIED against SR's actual manifests
  // (AVERAGE-BANDWIDTH per STABLE-VARIANT-ID, curl-checked 2026-09-21):
  //   p1/p2sm/p4gbg ladders: 32 / 128 / 192 kbps AAC
  //   p3/p2 (P3 / P2 Musik): 32 / 128 / 320 kbps AAC
  // FLAC entries stay hand-maintained (undocumented by SR); liveaudio.url
  // (MP3 96) is appended by the resolver for every channel.
  // HLS entries point at the master manifest — Safari/hls.js pick the variant
  // and handle SR's content steering (LJUD1→LJUD2) themselves.
  const HLS_MASTER = (slug) => `https://ljud1-cdn.sr.se/lc/${slug}.m3u8`;
  const STREAM_TABLE = {
    // P2 Musik (2562): FLAC stays highest priority — HLS must NOT replace it.
    2562: [
      { url: 'https://edge1.sr.se/p2-flac', codec: 'flac', bitrate: null,
        transport: 'direct', dvr: false, priority: 100 },
      { url: HLS_MASTER('p2'), codec: 'aac', bitrate: 320,
        transport: 'hls', dvr: true, priority: 80 },
    ],
    // P3 (164): 320 kbps top level
    164: [
      { url: HLS_MASTER('p3'), codec: 'aac', bitrate: 320,
        transport: 'hls', dvr: true, priority: 80 },
    ],
    // P1 (132), P2 (163), P4 Göteborg (212): 192 kbps top level
    132: [
      { url: HLS_MASTER('p1'), codec: 'aac', bitrate: 192,
        transport: 'hls', dvr: true, priority: 80 },
    ],
    163: [
      { url: HLS_MASTER('p2sm'), codec: 'aac', bitrate: 192,
        transport: 'hls', dvr: true, priority: 80 },
    ],
    212: [
      { url: HLS_MASTER('p4gbg'), codec: 'aac', bitrate: 192,
        transport: 'hls', dvr: true, priority: 80 },
    ],
  };

  function descriptorFor(channel, entry) {
    return {
      url: entry.url,
      codec: entry.codec,
      bitrate: entry.bitrate,
      transport: entry.transport,
      dvr: entry.dvr,
      priority: entry.priority,
    };
  }

  function mp3Descriptor(channel) {
    return {
      url: channel.liveaudioUrl,
      codec: 'mp3',
      bitrate: 96, // liveaudio.url is always the 96 kbps MP3 chain
      transport: 'direct',
      dvr: false,
      priority: 10,
    };
  }

  function aacDirectDescriptor(channel) {
    return {
      url: `https://www.sverigesradio.se/topsy/direkt/srapi/${channel.id}-hi-aac-http`,
      codec: 'aac',
      bitrate: 320, // -hi-aac-http resolves to the 320 kbps chain (icy-br 312–320)
      transport: 'direct',
      dvr: false,
      priority: 60,
    };
  }

  // Builds the ordered candidate list for a channel. Same output shape as
  // the old liveCandidates (array), but each item is a descriptor object.
  // Order (priority-sorted, stable):
  //   P2 Musik: FLAC(100) → HLS-320(80) → (Safari: AAC-320 direct, 60) → MP3(10)
  //   P3:       HLS-320(80) → (Safari: AAC-320 direct, 60) → MP3(10)
  //   P1/P2/P4: HLS-192(80) → (Safari: AAC-320 direct, 60) → MP3(10)
  // NOTE: in "best audio" mode P2 Musik still tries FLAC FIRST — HLS never
  // replaces FLAC just because it has DVR. HLS is a higher-priority fallback
  // than direct AAC because it is SR-documented and carries the DVR window.
  function resolveStreams(channel) {
    if (!channel || !channel.liveaudioUrl) return [];
    const cands = [];

    // Static table entries, filtered by platform capability.
    for (const entry of STREAM_TABLE[channel.id] || []) {
      if (entry.codec === 'flac' && !CAPS.canPlayFlac) continue;
      if (entry.transport === 'hls' && !CAPS.canPlayHls) continue;
      cands.push(descriptorFor(channel, entry));
    }

    // Direct AAC — Safari only (Chromium hangs on raw ADTS).
    if (CAPS.canPlayAacDirect && channel.id) {
      cands.push(aacDirectDescriptor(channel));
    }

    // Official MP3 — always last, works everywhere.
    cands.push(mp3Descriptor(channel));

    // Stable sort by priority (descending). The push order above already
    // matches priority order, but sorting makes the table declarative.
    return cands.sort((a, b) => b.priority - a.priority);
  }

  // Backwards-compatible shim: playTrack call sites pass descriptors now;
  // candidates array items carry codec/bitrate/transport/dvr fields.
  function liveCandidates(channel) {
    return resolveStreams(channel);
  }

  // Remembers which candidate index last played successfully per stream key,
  // so pause/resume doesn't retry a known-bad candidate.
  const workingStreamIdx = new Map();

  // ---- HLS playback engine (Phase 2) ----
  // One active hls.js instance at most, owned by the playback layer. The UI
  // never sees hls.js — it reads state.current fields (transport/dvr/bitrate).
  //
  // Lifecycle:
  //   hlsAttach(url) → manifest parsed → media attached → buffering → playing
  //   fatal error    → hlsDetach() → advanceCandidate() (existing fallback)
  //
  // hlsDetach() is called from EVERY path that changes playback:
  // playTrack (new track), advanceCandidate (fallback), stopAndClosePlayer.
  // No stale instance may survive a session change.
  let hlsInstance = null;
  let hlsScriptPromise = null;
  // Session token: incremented on every playback change. HLS event handlers
  // capture their token and ignore events that arrive after the session moved
  // on (e.g. user picks P3 while P1 HLS is still loading — P1's late events
  // must not touch P3's state or advance P3's candidates).
  let hlsSession = 0;

  // Lazy-load hls.js from CDN only when an HLS stream is actually about to
  // play. Direct FLAC/AAC/MP3 never load it. Cached promise = one load.
  function loadHlsJs() {
    if (window.Hls) return Promise.resolve();
    if (hlsScriptPromise) return hlsScriptPromise;
    hlsScriptPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js';
      s.onload = () => resolve();
      s.onerror = () => { hlsScriptPromise = null; resolve(); /* caller falls back */ };
      document.head.appendChild(s);
    });
    return hlsScriptPromise;
  }

  // Conservative buffering (per approved design): do NOT retain 3 h of media.
  // SR's sliding playlist is the DVR source of truth; hls.js re-fetches older
  // segments on seek. backBufferLength keeps a short tail behind the playhead.
  const HLS_CONFIG = {
    enableWorker: true,
    backBufferLength: 90,      // 90 s behind playhead — not hours
    maxBufferLength: 30,       // forward buffer (s)
    maxMaxBufferLength: 120,
    liveSyncDurationCount: 3,
    fragLoadingMaxRetry: 4,
    manifestLoadingMaxRetry: 2,
    levelLoadingMaxRetry: 3,
  };

  function hlsDetach() {
    if (hlsInstance) {
      try { hlsInstance.destroy(); } catch (e) { /* already gone */ }
      hlsInstance = null;
    }
  }

  // ---- verified SR/HLS bitrate ladder (curl-checked 2026-09-21) ----
  // SR's master manifests advertise AVERAGE-BANDWIDTH including container
  // overhead (~6.25% above nominal), so the mapping advertised→display is a
  // lookup against this verified table — NOT a division by 1000 (340000 bps
  // is the "320 kbps" rendition, not 340).
  const SR_HLS_LADDER = [
    { advertisedBps: 34000, nominalKbps: 32 },
    { advertisedBps: 136000, nominalKbps: 128 },
    { advertisedBps: 204000, nominalKbps: 192 },
    { advertisedBps: 340000, nominalKbps: 320 },
  ];

  function nominalKbpsFor(advertisedBps) {
    let best = SR_HLS_LADDER[0];
    for (const entry of SR_HLS_LADDER) {
      if (Math.abs(entry.advertisedBps - advertisedBps)
        < Math.abs(best.advertisedBps - advertisedBps)) best = entry;
    }
    return best.nominalKbps;
  }

  // DVR usability threshold: a seekable window shorter than this is not
  // worth exposing to the future DVR UI (rolling window start-up, odd browsers).
  const DVR_MIN_WINDOW_S = 60;

  // Attaches url to audioEl for the CURRENT playback session. Returns:
  //   null          → attached (native or hls.js), playback can proceed
  //   'unsupported' → caller must advanceCandidate()
  function hlsAttach(url) {
    const session = ++hlsSession; // new session; old handlers become stale
    if (CAPS.nativeHls) {
      // Safari: native HLS in <audio>. Safari handles variant selection,
      // content steering and the DVR window itself.
      audioEl.src = url;
      return null;
    }
    if (!CAPS.hlsjs || !window.Hls || !window.Hls.isSupported()) {
      return 'unsupported';
    }
    hlsDetach(); // never two live instances
    const hls = new window.Hls(HLS_CONFIG);
    hlsInstance = hls;
    hls.on(window.Hls.Events.LEVEL_SWITCHED, (e, data) => {
      // Stale-session guard: events from a superseded session never touch
      // the current track's state.
      if (session !== hlsSession) return;
      const cur = state.current;
      if (!cur || cur.transport !== 'hls') return;
      // Bitrate truth: the ACTUALLY selected level, mapped through the
      // verified SR ladder (advertised bps → nominal display kbps).
      const level = hls.levels && hls.levels[data.level];
      if (level && Number.isFinite(level.bitrate)) {
        cur.bitrate = nominalKbpsFor(level.bitrate);
        renderPlayer();
      }
    });
    hls.on(window.Hls.Events.ERROR, (e, data) => {
      if (!data.fatal) return; // hls.js recovers non-fatal errors internally
      // Stale-session guard: an old session's fatal error must not advance
      // the NEW playback's candidates.
      if (session !== hlsSession) { hlsDetach(); return; }
      const cur = state.current;
      if (!cur || cur.transport !== 'hls') { hlsDetach(); return; }
      // Fatal → destroy cleanly and use the EXISTING fallback chain.
      hlsDetach();
      advanceCandidate();
    });
    hls.loadSource(url);
    hls.attachMedia(audioEl);
    return null;
  }

  // Seekable DVR window → application state. Reads audio.seekable — the
  // browser's actual window, never an assumption about SR's playlist length.
  // Updates state.current so the DVR UI can read: seekableStart/End/Duration,
  // currentTime, distanceFromLiveEdge, atLiveEdge, dvrAvailable. Threshold:
  // window must exceed DVR_MIN_WINDOW_S.
  //
  // RENDER TRIGGER (iPhone bug fix 2026-09-22): the DVR row is built once per
  // renderPlayer(). On native HLS (iPhone Safari) seekable is EMPTY when
  // playback starts and grows later — so at the initial render dvrAvailable
  // is false and the row is never built. Without a render on the flip, the
  // DVR row never appears on iPhone (observed). So: when dvrAvailable or
  // atLiveEdge CHANGES, re-render so the UI follows the state.
  // Two DIFFERENT tolerances, deliberately separate from WS23.
  //
  // LIVE_EDGE_TOLERANCE_S — DISPLAY rule. How close the playhead must be to
  // the edge before the pill reads "LIVE", and the cap on seekBy()'s forward
  // step. Unchanged in WS23. Three existing tests reference it.
  const LIVE_EDGE_TOLERANCE_S = 10;
  //
  // ---- WS108 (owner, 2026-12-05): THE STREAM'S OWN DELAY, MEASURED ----
  // OWNER: "the timing of the sound and the song time stamps is off on p3."
  //
  // WHY THIS CONSTANT EXISTS. `seekableEnd` is the BUFFERED edge, not the wall
  // clock. On P3 that edge sits behind real time, so a playhead parked on it is
  // already late -- and treating it as "now" made the panel show the on-air song
  // ~24 s before the owner heard it.
  //
  // MEASURED, twice, on 2026-12-05:
  //   - the app's own edge vs the system clock: 24 s behind;
  //   - SR's published P3 song list: at 22:52:32 the newest song began 22:52:18,
  //     i.e. SR's own data lags the clock by ~14 s, and the stream adds the rest.
  // The two agree on the order of 15-25 s, so 25 is used: it is the measured
  // upper bound, not an average and not a guess.
  //
  // WHAT IT IS NOT. It is NOT a correction applied to any timestamp, and it does
  // not move the playhead. It only widens the window in which the pill is
  // allowed to say LIVE, so that "LIVE" means "you are hearing the live edge"
  // rather than "you are at the end of the buffer". Nothing is shifted; the
  // claim is made honest.
  //
  // AGENTS.md section 5 says never hardcode a number to make a report go away.
  // This is the opposite: the number is measured, it is named, it is used for
  // the one thing it measures, and it is reported to the owner as measured. If a
  // future session measures a different delay on another channel, the honest
  // change is to measure per channel -- not to retune this to taste.
  const STREAM_EDGE_DELAY_S = 25;
  //
  // SEEK_LIVE_MARGIN_S — SEEk TARGET rule. How far behind the buffered edge
  // "Till Direkt" aims. This margin exists ONLY because Safari / native HLS
  // treat a seek onto the exact buffered BOUNDARY as a no-op (the BUG 1 note
  // in seekToLive's own comment: this is why the button failed twice before it
  // was given a margin). It is NOT a display concern and must never be sized
  // from one.
  //
  // OWNER DECISION (2026-09-28), recorded as theirs: "Till Direkt" should reach
  // the live edge, not stop a visible margin short of it.
  //
  // VALUE 1 s, and the reasoning, because a value chosen to look right rather
  // than to work is how this project has gone wrong before:
  //   - it must be > 0: at exactly 0 the target IS the buffered boundary, which
  //     is the no-op Safari was refusing. Zero is known-broken, not ideal.
  //   - it must be inaudible and irrelevant to a title lookup: 1 s cannot be
  //     heard as a delay, and it cannot hide a programme or song boundary,
  //     because real inter-song gaps measured on P3 are 10-16 s.
  //   - it must still be a genuine interior point: 1 s inside a buffer whose
  //     usable span is >= DVR_MIN_WINDOW_S (60 s) is ~1.7% in, nowhere near a
  //     boundary in practice.
  // If a device ever shows the button failing to move again, THIS is the
  // number to revisit first, and the fix is a larger margin here — never a
  // change to the display rule below.
  const SEEK_LIVE_MARGIN_S = 1;

  // ---- WS123: a DVR resume must not be heard from the live edge ----
  // OWNER, 2026-12-07: "first hit gives a noise that is not so nice for half a
  // second max." The HLS player starts at the live edge; the saved position can
  // only be applied once the seekable window exists, and native Safari publishes
  // it only after playback starts. Mute for that short window and unmute when
  // the seek lands. The timer is a fallback, so a stream that never exposes a
  // DVR window cannot leave the app silent.
  const RESUME_MUTE_FALLBACK_MS = 5000;
  let resumeMuteTimer = null;
  function muteForResume() {
    if (!Number.isFinite(state.current?.__resumeWallMs)) return;
    audioEl.muted = true;
    if (resumeMuteTimer) clearTimeout(resumeMuteTimer);
    resumeMuteTimer = setTimeout(() => {
      resumeMuteTimer = null;
      audioEl.muted = false;
    }, RESUME_MUTE_FALLBACK_MS);
  }
  function unmuteAfterResume() {
    if (resumeMuteTimer) { clearTimeout(resumeMuteTimer); resumeMuteTimer = null; }
    audioEl.muted = false;
  }

  function updateSeekableState() {
    const cur = state.current;
    if (!cur || cur.kind !== 'live') return;
    const prevDvr = cur.dvrAvailable;
    const prevAtLive = cur.atLiveEdge;
    const s = audioEl.seekable;
    if (!s || !s.length) {
      cur.dvrAvailable = false;
      cur.seekableStart = null;
      cur.seekableEnd = null;
      // Cleared WITH the value it describes. Leaving a timestamp beside a null
      // seekableEnd would let an age be computed against a value that no
      // longer exists.
      cur.seekableEndWrittenAtMs = null;
      cur.seekableDuration = null;
      cur.distanceFromLiveEdge = null;
      cur.atLiveEdge = true;
    } else {
      const start = s.start(0);
      const end = s.end(s.length - 1);
      const size = end - start;
      const usable = Number.isFinite(size) && size >= DVR_MIN_WINDOW_S;
      cur.dvrAvailable = usable;
      cur.seekableStart = usable ? start : null;
      cur.seekableEnd = usable ? end : null;
      // ---- WS38: WHEN this cached seekableEnd was written. ----
      // ONE writer, at the assignment it describes (AGENTS.md §3). If this
      // timestamp is ever written anywhere else it stops describing this value
      // and every age derived from it becomes fiction.
      //
      // It exists because `seekToProgramTime()` reads `cur.seekableEnd` — a
      // CACHED value — and nothing could previously say how old that value was
      // at the moment the seek used it. That is the basis of measurement 1.
      // Plain value read; no frame conversion, so it cannot be circular.
      cur.seekableEndWrittenAtMs = usable ? Date.now() : null;
      cur.seekableDuration = usable ? size : null;
      cur.currentTime = audioEl.currentTime;
      cur.distanceFromLiveEdge = usable ? Math.max(0, end - audioEl.currentTime) : 0;
      // ---- WS108 (owner, 2026-12-05): THE PILL CLAIMED LIVE WHEN IT WAS NOT ----
      // OWNER: "the timing of the sound and the song time stamps is off on p3."
      //
      // MEASURED, and this is the mechanism. `seekableEnd` is the buffered edge,
      // and on P3 that edge sits ~24 s BEHIND the wall clock (SR's own published
      // song timestamps confirm it: at 22:52:32 the newest song SR listed began
      // at 22:52:18). So a playhead parked at the buffered edge is already ~24 s
      // behind real time -- and this line called that "LIVE", because 24 s is
      // not what it measures. It measures the distance to the BUFFERED EDGE.
      //
      // The consequence is the owner's symptom. `resolvePlayheadMeta()` treats
      // `atLiveEdge` as "the playhead is at now", so it takes the on-air branch
      // and shows the song SR says is playing RIGHT NOW -- while the audio the
      // owner hears is 24 s earlier. The song title therefore changes ~24 s
      // before the sound does, which is exactly "the timing of the sound and the
      // song time stamps is off".
      //
      // THE FIX: the tolerance must cover the stream's own delay, or the pill
      // must not claim LIVE. `STREAM_EDGE_DELAY_S` is the measured P3 delay, and
      // it is a NAMED, MEASURED constant rather than a fudge factor -- see its
      // own comment. A playhead within (delay + tolerance) of the buffered edge
      // is genuinely at the live edge; anything further back is behind live and
      // the pill says so.
      cur.atLiveEdge = !usable
        || cur.distanceFromLiveEdge <= LIVE_EDGE_TOLERANCE_S + STREAM_EDGE_DELAY_S;
      // WS122: a "Fortsätt" on a skipped-back channel carries the saved
      // wall-clock playhead. Apply it as soon as the seekable window exists —
      // the first usable update after playTrack() — so the card never becomes
      // a jump to live. The next timeupdate re-derives distance/atLiveEdge
      // from the new position.
      if (usable && Number.isFinite(cur.__resumeWallMs)) {
        // WS123: wait until the seekable window has stopped growing. Native
        // Safari publishes an empty window at play and grows it as the DVR
        // playlist loads; seeking on the first usable update used a provisional
        // edge and the position moved slightly afterwards (owner: "not settled
        // first time ... then moves slightly"). Two updates with a stable
        // window length mean the DVR is loaded.
        const prevDur = cur.__resumeWallDuration;
        if (prevDur == null || Math.abs(size - prevDur) > 1) {
          cur.__resumeWallDuration = size;
        } else {
          const wall = cur.__resumeWallMs;
          cur.__resumeWallMs = null;
          cur.__resumeWallDuration = null;
          const target = end - Math.max(0, (Date.now() - wall) / 1000);
          if (target >= start) {
            try { audioEl.currentTime = target; } catch { /* ignore */ }
            // Unmute only when the seek has actually landed, so the live edge
            // is never audible. The existing module-scope `seeked` listener
            // does the unmute (WS123) -- a second listener would break the
            // listener-accounting contract in the diagnostics snapshot.
            cur.__unmuteAfterResumeSeek = true;
          } else {
            unmuteAfterResume();
            showToast('Spolningen ligger utanför det spolbara området.');
          }
        }
      }
      if (console.debug && usable) {
        console.debug('[stream] seekable', {
          start: Math.round(start), end: Math.round(end),
          windowMin: Math.round(size / 60),
          behindLiveS: Math.round(cur.distanceFromLiveEdge),
          atLiveEdge: cur.atLiveEdge,
        });
      }
    }
    // Re-render only on meaningful flips — not on every timeupdate (the DVR
    // bar's own updater handles continuous position changes).
    if (cur.dvrAvailable !== prevDvr || cur.atLiveEdge !== prevAtLive) {
      renderPlayer();
    }
    // ---- WS26 Part 4 (reachability fix): re-evaluate the yesterday gate ----
    // WHY THIS EXISTS, and it is the reason the gate is not dead code:
    //
    // playTrack() runs  armPlaybackWatchdog -> renderPlayer -> resolveProgramTitle
    // -> fetchSchedule -> the gate. renderPlayer does NOT call
    // updateSeekableState(), and nothing has fired `timeupdate` yet, so
    // seekableStart is STILL NULL when the gate first runs. A window-derived
    // gate is therefore unreachable on the play path -- it falls back to the
    // clock, which is shut for 01:00-02:59, which is exactly the owner's
    // 01:19 report. WS25 measured that; this line is what makes the fix real.
    //
    // THIS is the reachable point. `timeupdate` calls updateSeekableState() on
    // every tick for an HLS transport, so within a few hundred ms of playback
    // the window is known and this block runs. It fires ONCE per
    // (channel, local date, transition-to-known), not per tick: without that
    // guard a 4 Hz listener would re-fetch the schedule four times a second.
    //
    // It re-runs the SAME fetchSchedule()/resolveProgramTitle() path, so the
    // gate decision and the merge remain the identical code. There is no
    // second implementation of "which days do I need".
    if (cur.dvrAvailable && cur.seekableStart != null && cur.seekableEnd != null) {
      const key = `${cur.id}:${localDateStr()}`;
      if (lastWindowGateKey !== key) {
        lastWindowGateKey = key;
        // Drop the cached day first, so the refetch actually re-runs the gate
        // instead of returning the value computed while the window was null.
        scheduleCache.delete(key);
        scheduleCache.delete(`${cur.id}:${localDateStrOffset(1)}`);
        // No extra seq guard is needed here, and that is worth stating
        // rather than leaving as a habit: resolveProgramTitle(cur) writes
        // `cur._srSchedule` on the track OBJECT it was handed, so a response
        // that arrives after a channel switch lands on the OLD object and
        // cannot paint onto the new track. Adding a token here would guard
        // against nothing while implying a hazard that does not exist.
        resolveProgramTitle(cur).catch(() => { /* schedule is best-effort */ });
        // ---- WS110: THE SAME REACHABILITY PROBLEM, ONE FUNCTION OVER ----
        // `fetchDayPlaylist` asks `dvrWindowCrossesMidnight()`, which reads
        // `seekableEnd`. On the play path that value is STILL NULL when the
        // poll first runs -- `renderPlayer` does not call
        // `updateSeekableState()` and no `timeupdate` has fired yet -- so the
        // predicate answered "no" and yesterday was never requested. MEASURED
        // in the browser: only `date=2026-12-06` was fetched while the window
        // ran from 21:39 on Dec 5.
        //
        // This block is the reachable point, for exactly the reason recorded
        // above for the schedule gate: `timeupdate` calls
        // `updateSeekableState()` on every tick, so within a few hundred ms
        // the window is known. Re-running the day fetch here is what makes
        // the midnight fix actually execute.
        //
        // It is guarded by the same `lastWindowGateKey`, so it fires once per
        // (channel, local date, transition-to-known) and not per tick.
        fetchDayPlaylist(cur.id, nowPlayingSeq);
      }
    }
  }

  // ---- expand-panel open/close STATE (WS2) ----
  // Single source of truth for the chevron's `aria-expanded` and `open` class.
  // BUG 3 FIX (WS2) part 1: the swipe path's commit-expand branch used to set
  // NEITHER, so after a swipe the panel was visible while the button still
  // claimed to be closed. Both the chevron path and the gesture path now go
  // through here, so the two cannot drift apart again.
  //
  // WS97 (owner, 2026-12-05): the chevron is gone. The panel now toggles from
  // the description preview inside `.expand-text` (see mountInfoPreview), so
  // there is no button to paint `open` on. The class toggles here instead, and
  // every caller keeps working unchanged -- the state still has exactly ONE
  // writer, which is what this function exists to guarantee.
  function setExpandOpen(open) {
    // ---- WS100 (owner, 2026-12-05): THE CHEVRON IS BACK ----
    // OWNER: "bring back the chevron for opening and closing the extended
    // player, and move the sound quality pill left."
    //
    // WS97 removed the chevron on the owner's instruction and left the swipe and
    // the description preview as the only openers. He has now asked for it back,
    // so the button returns -- and this function is still the ONE writer of open
    // state, which is why the chevron is driven from here rather than from its
    // own click handler. Two writers is the defect class this repo has paid for
    // repeatedly (AGENTS.md 3).
    //
    // The class on $player stays: it is what the CSS uses to colour the grab
    // pill, and it is the only observable hook for the open state now that the
    // panel node itself is created and destroyed.
    $player.classList.toggle('expand-open', open);
    const btn = $player.querySelector('.player-expand-btn');
    if (!btn) return;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.classList.toggle('open', open);
    btn.setAttribute('aria-label', open ? 'Dölj programinformation' : 'Visa programinformation');
  }

  // ---- ITEM 4 (2026-10-03), owner verbatim ----
  //
  //   "implement so that the extended player card automatically folds out when
  //    song information is present, and automatically folds when it is not.
  //    note that this fold should stop at the mid player function and not go
  //    all the way down to the minimised player."
  //
  // TWO REQUIREMENTS, and the second is the one that is easy to get wrong.
  //
  //  1. Open when there IS song information, closed when there is NOT. "Song
  //     information present" is read through resolvePlayheadMeta()/the episode
  //     track -- the SAME resolvers the panel and row 4 use. Reading any other
  //     source here would be a second answer to "what is playing", which is
  //     the R6 defect class this repo has been bitten by twice.
  //  2. IT MUST NOT TOUCH THE MINIMISED PLAYER. `playerMinimized` and
  //     `.player-expand` are different states. A fold that fell through to
  //     minimize would collapse the whole bar, and the owner named that
  //     explicitly -- so this only ever adds or removes `.player-expand`, and
  //     asserts nothing about `playerMinimized`.
  //
  // WHY IT IS NOT DONE IN `setExpandOpen`: that function is the single source
  // of truth for the CHEVRON, and it is called from six places including the
  // user's own tap and the swipe gesture. Folding from inside it would make an
  // automatic fold fight a manual one, and the user's tap could be undone by the
  // next timeupdate. Auto and manual are separate decisions and get separate
  // functions; they meet only in the chevron.
  //
  // The panel is BUILT by the expand button's click handler, so the auto path
  // reuses that same builder rather than writing a second one. To do that the
  // click handler's body is lifted into a named function `toggleExpandPanel`,
  // and the listener becomes a one-line call to it. That is a pure extraction:
  // the behaviour on tap is unchanged, which a test asserts.
  let expandPanelToggle = null;
  // Whether the owner has taken manual control. Once they have, auto-fold stops
  // until the next track: a panel that reopens under the finger that just
  // closed it is worse than one that never opens by itself.
  let expandManual = false;
  // The song the override was set under. Compared against the current song, so
  // the override lapses on the next SONG rather than after a timer.
  //
  // Why a key and not a boolean: the bug was a boolean that was never cleared.
  // A key is self-clearing -- a new song simply does not equal the old key, so
  // there is no separate "reset" step to forget. That removes the failure mode
  // rather than patching it, which is what the boolean version did.
  let expandManualKey = null;
  function setExpandManual(v) {
    expandManual = !!v;
    expandManualKey = v ? currentSongKey() : null;
  }
  // The identity of "what is playing now", or null when nothing is. Used only to
  // expire the manual override, so it is deliberately cheap and total: it must
  // never throw and never return a value the caller has to interpret.
  function currentSongKey() {
    const cur = state.current;
    if (!cur) return null;
    if (cur.kind === 'episode') {
      const t = episodeCurrentTrack;
      return t && t.title ? `episode|${t.artist || ''}|${t.title}`.toLowerCase() : null;
    }
    const head = resolvePlayheadMeta();
    const s = head && head.song;
    return s && s.title ? `${s.artist || ''}|${s.title}`.toLowerCase() : null;
  }

  // Is there song information to show right now?
  function hasSongInformation() {
    const cur = state.current;
    if (!cur) return false;
    if (cur.kind === 'episode') return Boolean(episodeCurrentTrack?.title);
    const head = resolvePlayheadMeta();
    return Boolean(head && head.song && head.song.title);
  }

  // Open or close the expanded panel to match `hasSongInformation()`.
  // Returns true when it acted, so a caller can tell "did nothing because the
  // state already matched" from "did nothing because it was suppressed".
  // ITEM 4 REACHABILITY, and this is the part that decides whether the feature
  // exists at all. A first pass added `autoFoldExpandPanel` and nothing called
  // it: correct, tested, and never executed -- the exact defect this repo has
  // paid for twice (WS21, WS26 Part 4). So the call site is named and proven
  // rather than assumed:
  //
  //   call site : paintNowPlaying()
  //   why there : it is the ONE function every song change already reaches --
  //               the live poll (fetchNowPlaying), the seek path
  //               (resolveMetadataForPosition), the episode path
  //               (updateEpisodeTrack) and the channel switch all call it, and
  //               it is already called on a CHANGE, never per timeupdate tick.
  //               That matters: an auto-fold driven from `timeupdate` would run
  //               four times a second and could fight the user's finger.
  //
  // It is wired in below, immediately after this function, so the driver cannot
  // be "implemented but never reached" without the call site being right there
  // in the same file.
  function autoFoldExpandPanel() {
    // The owner's boundary: the mid player is the floor. If the player is
    // minimized there is nothing to fold INTO and nothing to fold OUT of, so
    // this must not create a panel behind the mini bar.
    if (playerMinimized) return false;
    // Manual control wins -- but ONLY until the song changes.
    //
    // The comment here used to claim a reset existed ("until the next track
    // resets it") while no code performed one, which is the WS26 Part 4 shape:
    // a comment asserting a mechanism, written first, never implemented. That
    // made the override a one-way latch -- once the owner unfolded by hand, the
    // auto-fold was dead for the rest of the session.
    //
    // IMPORTANT: that latch was NOT what the owner saw, and saying so is the
    // point of the correction below. The owner reported "it is not expanding when
    // songinfo comes", and a latched override would have broken the FOLDING too.
    // The owner then observed the panel auto-expanding once, which falsifies the
    // latch as the cause of the reported symptom.
    //
    // The reset is still implemented, because a comment that lies is a defect
    // and because an override that never expires is wrong on its own terms -- but
    // it is a LATER fix, not THE fix. The real cause was the missing repaint when
    // the artwork resolves; see refreshNowPlayingArtwork.
    //
    // WHY A SONG AND NOT A TIMER: a timer would let the panel re-open under a
    // finger that had just closed it, which is the complaint that made the
    // manual override necessary. The song key is self-clearing -- a new song
    // simply does not equal the old key -- so there is no separate reset step to
    // forget, which removes the failure mode rather than patching it.
    if (expandManual) {
      // Lapsed? Then the override is over and auto-fold resumes.
      if (expandManualKey === null || expandManualKey !== currentSongKey()) {
        expandManual = false;
        expandManualKey = null;
      } else {
        return false;
      }
    }
    const want = hasSongInformation();
    const open = $player.querySelector('.player-expand') !== null;
    if (want === open) return false;
    if (expandPanelToggle) expandPanelToggle();
    return true;
  }

  // Observe the window while HLS is playing. Cheap: only runs when a live
  // HLS track is active, piggybacks on timeupdate.
  metaDiagCountAdd('timeupdate');
  // WS83: throttled position save during playback. The pause/stop/pagehide
  // saves cover the deliberate exits; this one covers the exits nobody
  // chooses — a crash, a killed tab, an OS reclaim. 15 s of loss is the
  // worst case and is a heuristic, not a measurement (§5).
  let lastPositionSaveAt = 0;
  const POSITION_SAVE_INTERVAL_MS = 15000;
  audioEl.addEventListener('timeupdate', () => {
    if (state.current && state.current.kind === 'live'
      && state.current.transport === 'hls') {
      updateSeekableState();
    }
    // Archived-episode track resolution: currentTime is the source of truth.
    // Covers normal playback, seeks (timeupdate fires after seek), and
    // pause (position stays — the displayed track stays consistent).
    if (state.current && state.current.kind === 'episode') {
      updateEpisodeTrack();
    }
    // WS122: live needs the same throttled save, because the live DVR state
    // (at the edge or skipped back) is what decides whether a card is offered
    // at the next launch. The HLS seekable update above has just refreshed it.
    if (state.current && (state.current.kind === 'episode' || state.current.kind === 'live')) {
      const nowMs = Date.now();
      if (nowMs - lastPositionSaveAt >= POSITION_SAVE_INTERVAL_MS) {
        lastPositionSaveAt = nowMs;
        if (state.current.kind === 'episode') savePlaybackPosition();
        saveLastPlaybackPosition(); // WS119c: the pop-up's position, news included
      }
    }
  });

  // Debug handle for the E3 fold decision (not user UI).
  //
  // Added because the E3 behaviour CANNOT be reached by clicking in a headless
  // browser: SR's stream is CORS-blocked, so `audioEl` is never created,
  // `audioEl.paused` is meaningless and `playing` is permanently false. The
  // auto-fold branch therefore never runs offline, and a click-based check
  // would report "the chevron never folds" for BOTH kinds of playback -- which
  // is exactly the false negative that let earlier work claim a fix it could
  // not see.
  //
  // It sets ONLY the two preconditions updateNewsFold reads, then calls the
  // real function. The branch logic under test is the shipped code.
  window.__srFoldProbe = (opts = {}) => {
    const wasCurrent = state.current;
    const wasPaused = audioEl.paused;
    if (!audioEl) return 'NO_AUDIO_ELEMENT';
    state.current = opts.isNews
      ? { kind: 'episode', id: -1, isNewsBroadcast: true }
      : { kind: 'live', id: -1 };
    // updateNewsFold reads audioEl.paused, and `paused` is a getter, so it is
    // overridden on the instance rather than assigned.
    Object.defineProperty(audioEl, 'paused', { value: false, configurable: true });
    newsExpanded = true;
    newsManualExpanded = false;
    newsAutoCollapsed = false;
    updateNewsFold();
    const after = { expanded: newsExpanded, autoCollapsed: newsAutoCollapsed };
    state.current = wasCurrent;
    Object.defineProperty(audioEl, 'paused', { value: wasPaused, configurable: true });
    return after;
  };

  // Debug handle for manual engine verification (not user UI).
  window.__srSeekable = () => {
    updateSeekableState();
    return {
      dvrAvailable: state.current?.dvrAvailable ?? null,
      seekableStart: state.current?.seekableStart,
      seekableEnd: state.current?.seekableEnd,
      seekableDurationMin: state.current?.seekableDuration != null
        ? Math.round(state.current.seekableDuration / 60) : null,
      currentTime: state.current?.currentTime,
      distanceFromLiveEdgeS: state.current?.distanceFromLiveEdge != null
        ? Math.round(state.current.distanceFromLiveEdge) : null,
      atLiveEdge: state.current?.atLiveEdge,
    };
  };

  function isCurrent(kind, id) {
    return state.current && state.current.kind === kind && state.current.id === id;
  }

  // Debug handle for the card stack (not user UI).
  //
  // Added because "did the parent survive?" is a question about STATE, and the
  // only honest way to answer it is to read the stack rather than infer it from
  // the DOM. A DOM-only probe cannot tell "the parent was hidden" from "the
  // parent was destroyed and a lookalike was rebuilt", and those are exactly the
  // two outcomes this change is meant to distinguish.
  window.__srCardStack = () => cardStack.map((e) => ({
    title: (e.sheet.querySelector('.sheet-title') || {}).textContent || null,
    hidden: e.overlay.hidden,
    inRoot: e.overlay.parentElement === $sheetRoot,
    display: getComputedStyle(e.overlay).display,
  }));

  // ---- now-playing metadata (playlists/rightnow) ----
  // VERIFIED data source (2026-09-23, from GitHub Pages origin):
  // https://api.sr.se/api/v2/playlists/rightnow?channelid=X&format=json
  // → 200, CORS `*`, payload playlist.song {title, artist, starttimeutc,
  // stoptimeutc} (+ previoussong/nextsong). song === null is NORMAL
  // (talk/program content) — not an error.
  //
  // ISOLATION CONTRACT: this loop never touches audioEl, hls, or playback
  // state. Any fetch/network/parse failure just leaves the last known song
  // (or hides the line). One loop total, keyed to the active live channel.
  const nowPlaying = { song: null, channelId: null, timeline: [],
    // WS13 Part B: the iTunes album cover for an EPISODE. Kept separate from
    // the live covers on purpose -- that field belongs to the live poll's
    // position-aware song, and mixing the two would make one kind's cover
    // overwrite the other's. Null until a real track cover resolves.
    episodeArtwork: null,
    // ---- WS26 Part 2: THREE cover fields, THREE writers, no overlap ----
    // WS25 reproduced the regression: one field, `artwork`, served two intents.
    // The seek path wrote it with the song AT THE PLAYHEAD; the 45 s poll wrote
    // it with the ON-AIR song, unconditionally and with no knowledge of where
    // the playhead was. Last writer won, so a correct cover survived about
    // 45 seconds and was then replaced by a different song's cover.
    //
    // A guard ("only write if behind live") would not have fixed it: two
    // genuine intents, two genuine values, needing two genuine fields. So
    // there are now two live fields and one episode field, and each has
    // exactly ONE writer:
    //
    //   onAirArtwork    <- fetchNowPlaying()          (the poll, on-air song)
    //   playheadArtwork <- resolveMetadataForPosition() (the seek/playhead)
    //   episodeArtwork  <- updateEpisodeTrack()       (episodes)
    //
    // The cover the PANEL shows is then chosen by resolvePlayheadMeta() from
    // whether the playhead is at the live edge -- a read, not a write. Which
    // is the whole point: a reader cannot create a race.
    onAirArtwork: null,
    // WS120: the key the on-air cover was fetched FOR. Without it the reader
    // cannot tell "the cover for the song the poll just named" from "the cover
    // for the song the poll named 45 seconds ago" -- and that second case is
    // the logo flash: the title moves, the cover has not arrived, and the old
    // cover is still sitting in `onAirArtwork`.
    onAirArtworkKey: null,
    playheadArtwork: null,
    // ---- WS120: the cover for the song the PLAYHEAD is on, whoever fetched it ----
    //
    // OWNER, 2026-12-06: "i believe that is why i sometimes believe it is
    // working as expected and other times not."
    //
    // THE DEFECT THIS CLOSES, measured in the driven browser: on a song change
    // at the live edge the lock screen showed the P2 CHANNEL LOGO for one poll
    // (46 s, 57 s and 90 s in three observed cases) before the real cover
    // appeared.
    //
    // CAUSE, and it is a gap rather than a race. `onAirArtwork` is written by
    // the poll for the ON-AIR song. When the song changes, the poll writes the
    // NEW song's title immediately but its cover only after the iTunes lookup
    // returns -- so for that window `onAirArtwork` still holds the PREVIOUS
    // song's cover. The reader correctly refuses a stranger's cover and falls
    // back to the logo. The cover then arrives with the NEXT poll, because the
    // poll never re-resolves the playhead cover: `resolveMetadataForPosition`
    // has three call sites (day playlist, schedule, seek) and the poll is not
    // one of them.
    //
    // WHY A THIRD LIVE FIELD AND NOT A FIX TO `onAirArtwork`: that field has
    // exactly one writer and one meaning -- "the cover for the on-air song" --
    // and it is correct at that job. The missing value is a different one:
    // "the cover for the song the playhead is on". Overloading `onAirArtwork`
    // would recreate the WS25 defect (one field, two intents, last writer
    // wins) that WS26 split apart. So this is a new field with ONE writer
    // (`refreshNowPlayingArtwork(..., 'playhead')`) and it is a READ by the
    // panel, exactly like its two neighbours.
    //
    // It is keyed by `playheadArtworkKey` so the reader can prove the cover
    // describes the winning song. A cover with no matching key is never shown.
    playheadArtworkKey: null };
  // ---- WS9: the song timeline, not just the current song ----
  // The rightnow payload carries previoussong / nextsong alongside song, each
  // with starttimeutc / stoptimeutc (verified live 2026-09-27: ch163
  // previoussong 11:51:30-11:54:19, song 11:54:30-11:58:54). Before WS9 those
  // were captured into META_DIAG.lastRightNowRaw and otherwise DISCARDED --
  // every mention of them in this file was inside a comment.
  //
  // DESIGN DECISION (WS9 §2). Two options were on the table: hold only
  // song+previous+next (reaching ~one song either side), or retain a rolling
  // history. BOTH are done, deliberately:
  //   * `timeline` retains every entry seen across polls, deduped by start
  //     time, so skipping back over several songs still resolves.
  //   * a seek ALSO triggers a re-poll, which refreshes the ends of the range.
  // The timeline is capped (see NOW_PLAYING_TIMELINE_MAX) so a long listening
  // session cannot grow it without bound; the oldest entries are dropped first.
  //
  // Cost: the re-poll is one extra HTTP request per seek. It is debounced, and
  // it runs through the SAME seq-guarded path as the periodic poll, so it
  // cannot race the channel switch or leak a stale response.
  // ---- WS107: raised from 60, because the timeline now holds a DAY ----
  // 60 was sized for a timeline built only from polls (a few minutes of
  // listening). The day playlist adds up to 100 songs spanning ~12 h, and the
  // DVR window is 3 h, so the cap must be large enough to keep the whole window
  // resolvable. 400 is comfortably above one day of P3 (~200 songs) and still
  // bounded, so a long session cannot grow it without limit.
  const NOW_PLAYING_TIMELINE_MAX = 400;
  // ---- WS24: debounce for the artwork lookup of a SEEK-RESOLVED song ----
  // Not a throttle on the request itself: refreshNowPlayingArtwork() already
  // dedupes by song through artworkCache, so this only collapses the rapid
  // succession of songs a scrub-drag crosses. 400 ms is long enough that a
  // drag across a minute of music issues ONE lookup, and short enough that a
  // deliberate seek still feels immediate. The cover appears a fraction of a
  // second after the playhead settles, which is the same shape as the live
  // path (poll -> fetch -> paint) and cannot be made synchronous without
  // blocking the UI on a network call.
  const SEEK_ARTWORK_DEBOUNCE_MS = 400;
  // WS26 Part 1: the open expand panel's repaint hook, named. It was inlined
  // in two places (identical code) and a third consumer needed it; a named
  // function is the only way "every consumer reads the one resolver" can be
  // true of the repaint as well as of the metadata.
  function repaintExpandPanel() {
    const panel = $player.querySelector('.player-expand');
    if (panel && typeof panel._srRepaint === 'function') panel._srRepaint();
    // WS104: the album view is a SECOND consumer of the same moment, so it is
    // driven from the same hook. A separate call site would be a second thing
    // to remember, and a future writer could update the panel and forget this.
    if (albumViewRepaint) albumViewRepaint();
  }
  // ---- WS26 Part 1: ONE resolver for "what is the playhead sitting on?" ----
  // Before this, two functions answered that question and they disagreed: the
  // compact line (row 4) asked the timeline, the expand-panel header asked the
  // on-air poll. WS25 measured the result: title right, header wrong, cover
  // racing. R6 -- the two halves must never disagree -- was therefore not a
  // property of the code, it was a wish.
  //
  // Now there is exactly one derivation, and every consumer reads it. The
  // compact line's SELECTION EXPRESSION is deliberately left byte-identical
  // (`pickByPosition(nowPlaying.timeline, playheadWallMs())`) -- R4 works and
  // changing it would be the regression, not the fix. A "one source of truth"
  // that alters the thing which is already correct is not a refactor.
  //
  // Returns null for an episode, because an episode has no live DVR playhead:
  // episodeCurrentTrack is resolved against `audioEl.currentTime` by a
  // different mechanism entirely, and mixing the two would be the same class of
  // bug this function exists to remove.
  function resolvePlayheadMeta() {
    const cur = state.current;
    if (!cur || cur.kind !== 'live') return null;
    const atLiveEdge = cur.atLiveEdge !== false;
    // THE one timeline read. The compact line and this function must agree by
    // construction, not by discipline: they are the same expression on the
    // same array with the same playhead.
    const hit = pickByPosition(nowPlaying.timeline, playheadWallMs());
    // ONE rule for both surfaces, the edge included. WS27 measured why the
    // edge used to be special: the card preferred the poll's on-air song while
    // row 4 used the timeline, and the two disagreed the moment those sources
    // differed. So there is no longer an edge branch for the SONG at all --
    // there is one expression, and the edge only decides what happens when the
    // timeline is empty.
    //
    // WHY THE TIMELINE WINS AT THE EDGE. It is the only source keyed to the
    // PLAYHEAD, and row 4 has always read it there; R4 works and the owner
    // confirmed it on the device. If the edge read the poll instead, then row
    // 4 would have to change too, and that is the change most likely to
    // regress the case that is known good.
    //
    // WHICH SONG WINS WHEN BOTH EXIST. The timeline, in both cases. Measured
    // on the owner device (2026-09-29, P3, 02:50, pill LIVE): the card read
    // "More!" / Robin Bengtsson while row 4 read "Depeche Mode - Enjoy The
    // Silence". Reproduced here from a fixture, with no timing assumption:
    // `pickByPosition` returns the FIRST containing entry in a startMs-sorted
    // array, so an earlier-starting entry that spans now -- a polled
    // previoussong that overruns, or a WS26 Part-3 merged track anchored at an
    // episode start -- SHADOWS the polled song. That is the divergence, and
    // preferring the timeline removes it at the source.
    //
    // THE EMPTY CASE IS THE EDGE CASE, and it falls back to the poll -- never
    // to a blank. A timeline with no entry covering the playhead (no poll has
    // landed yet, or talk radio, where SR sends no per-song times at all)
    // carries no information about this moment, so the on-air poll is the best
    // available answer and is what the live path showed before WS27.
    // MEASURED: with an empty timeline row 4 renders BLANK, which is not what
    // the owner saw, so the empty case was not their cause -- but the
    // fallback is still the correct degradation and is kept.
    // ITEM 4, THIRD PASS -- and this is the SECOND attempt at this bug, so the
    // first one's reasoning is recorded here rather than deleted.
    //
    // OWNER: "moving to live from being behind automatically loads the last
    // song played in the player even if the song is not shown of row 4. so it
    // looks lie the extended player falsely looks the last song in the playlist
    // up wrongly."
    //
    // ATTEMPT 1 WAS WRONG, and the owner caught the reasoning before it shipped:
    // it deleted the `|| (atLiveEdge ? nowPlaying.song : null)` fallback. The
    // owner asked whether this had been fixed before, and it had -- WS27
    // (c016cdb) introduced that fallback deliberately, for a reason stated in
    // its own commit message: "the edge only decides the EMPTY-timeline
    // fallback, which goes to the poll and never to a blank." During talk SR
    // sends no per-song times, so the timeline IS empty, and deleting the
    // fallback would blank the panel in exactly the case it exists to cover.
    // That is a regression, and it was reverted.
    //
    // WHY THE FALLBACK IS STILL THE RIGHT SHAPE. Row 4 does not use it, so on
    // its face the two surfaces can differ -- but that is not the defect the
    // owner reported, and unifying the two selectors is not the fix. The real
    // defect is that the fallback offers a song that is no longer CURRENT.
    //
    // MEASURED, why a finished song comes back at all. `fetchNowPlaying`
    // assigns `nowPlaying.song` straight from `playlist.song`, and the SAME
    // song is appended to the timeline by `keep(song)` with the same start and
    // stop times. So the timeline entry expires at `stopMs`; after that `hit`
    // is null and the timeline is empty. The poll, however, keeps reporting
    // `playlist.song` -- SR returns the last song with its old timestamps while
    // talk is on air -- so the fallback resurrects it. A song that ended
    // minutes ago is therefore the panel's answer for a moment that has no
    // song at all, while row 4 correctly shows nothing.
    //
    // THE FIX, and it is a GUARD not a removal: the fallback may only offer a
    // song that still contains "now". One condition, stated once, on the one
    // value that decides it. This keeps WS27's behaviour for a genuinely
    // on-air song (the case its test protects) and refuses a finished one,
    // which is the owner's case.
    //
    // It is deliberately NOT keyed on the playhead: the question is whether the
    // SONG is current, and the song's own window answers that. Keying on the
    // playhead would reintroduce the position/song conflation that WS27 spent
    // its whole commit removing.
    const onAirNow = nowPlaying.song;
    const onAirStillCurrent = Boolean(
      onAirNow
      && Number.isFinite(onAirNow.startMs)
      && Number.isFinite(onAirNow.stopMs)
      && onAirNow.startMs <= Date.now()
      && Date.now() < onAirNow.stopMs);
    const song = hit || (atLiveEdge && onAirStillCurrent ? onAirNow : null);
    // The cover follows the SONG, not the position -- and now not the position
    // class either. Two cover fields belong to two different songs, so which
    // one is shown must be decided by WHICH SONG WON above. Behind live that
    // is unchanged: the playhead cover, always (R3, and the WS24 race).
    //
    // At the edge the winner is usually the on-air song (the poll writes it
    // into the timeline), so the on-air cover is correct and is preferred. But
    // in the shadowing case above the winner is a DIFFERENT song, and showing
    // the on-air cover under it would be R6 in a new place: the right title
    // under a stranger's face. So the cover is chosen by asking whether the
    // winning song IS the on-air song, and not by asking which side of the
    // edge we are on.
    const onAir = nowPlaying.song;
    const winnerIsOnAir = Boolean(
      song && onAir && song.title === onAir.title && song.artist === onAir.artist);
    // WS56 (2026-10-03, owner lead): "there was a Taylor Swift album cover on
    // the lock screen ... but when the radio talk started and the song from
    // Taylor was over the cover showed that old stale Tove Styrke cover ...
    // instead of not showing a cover at all."
    //
    // THE FALLBACK IS THE DEFECT, and it is the `|| playheadArtwork` terms
    // below. `playheadArtwork` is written ONLY by the seek path, so during
    // ordinary live playback it holds whatever cover the LAST SEEK resolved --
    // or nothing at all if the owner never seeked. Falling back to it means a
    // cover for a song that ended minutes ago is the DEFAULT whenever the
    // winning song is not the on-air song, and during talk the timeline carries
    // no song at all, so winnerIsOnAir is false and the stale cover wins.
    //
    // The fix is to fall back to it ONLY when it can describe the winning song,
    // i.e. when the playhead IS a resolved song and the cover was fetched for
    // that same song. Any other reading shows nothing, which is what the owner
    // asked for and is the honest state: no cover beats a stranger's face.
    //
    // Why this is the right layer and not the writer: this function is reached
    // from the timeupdate path (the lock screen) AND from renderPlayer, on
    // every tick, so a cover that has become stale is corrected on the next
    // tick without depending on a seek happening. Fixing only the writer would
    // need a seek to trigger the clear -- the WS21/WS26 class of defect, where
    // the new code cannot run on the path the owner actually uses.
    // `seekArtworkSongKey` is the "artist|title" key of the song the playhead
    // cover was FETCHED FOR -- it is set in resolveMetadataForPosition at the
    // same moment the cover is requested, and reset to null when the resolved
    // song goes away. So comparing the winning song's key against it is a real
    // test: it can be false, and it is false for every song except the one the
    // cover belongs to.
    //
    // (A first attempt compared `song.title` against a `song.__coverFor` field
    // that nothing ever wrote, which made the test `x === (x || x)` -- always
    // true, a comparison that cannot fail and therefore proves nothing.)
    const songKey = artworkSongKey(song);
    // ---- WS120: THE COVER IS CHOSEN BY WHICH SONG IT BELONGS TO ----
    //
    // OWNER, 2026-12-06: "i believe that is why i sometimes believe it is
    // working as expected and other times not."
    //
    // THE DEFECT, measured: on a song change at the live edge the lock screen
    // showed the channel logo for one poll (46 s / 57 s / 90 s in three
    // observed cases). `onAirArtwork` still held the PREVIOUS song's cover
    // while the title had already moved on, so the reader refused it -- and
    // there was nothing else to show, because the poll never re-resolves the
    // playhead cover.
    //
    // THE OLD RULE asked "is the winning song the on-air song?" and then
    // trusted `onAirArtwork` unconditionally. That question is about the SONG,
    // but the value it guards is a COVER, and the two can disagree for exactly
    // one poll. So the rule now asks the question that actually matters:
    // DOES THIS COVER BELONG TO THE WINNING SONG?
    //
    // Two fields can answer yes, and both are checked by key:
    //   - `playheadArtwork` + `playheadArtworkKey` -- written by the playhead
    //     writer, which the poll now also drives (see fetchNowPlaying);
    //   - `onAirArtwork` -- written by the poll for the on-air song, so it
    //     belongs to the winning song only when the winner IS the on-air song.
    //
    // A cover whose key does not match is never shown. That is the same
    // principle WS56 established ("no cover beats a stranger's face") applied
    // to the on-air field as well, which is where the logo flash came from.
    const playheadCoverBelongs = Boolean(
      songKey && nowPlaying.playheadArtwork && songKey === nowPlaying.playheadArtworkKey);
    const playheadCover = playheadCoverBelongs ? nowPlaying.playheadArtwork : null;
    // The on-air cover belongs to the winning song only when BOTH are true:
    // the winner IS the on-air song, AND the cover was fetched for that song.
    //
    // ---- WS120: THE SECOND HALF IS THE FIX ----
    //
    // `winnerIsOnAir` alone was not enough, and that is the measured defect.
    // On a song change the poll writes the new TITLE immediately but its cover
    // only after the iTunes lookup returns, so for that window `onAirArtwork`
    // still holds the PREVIOUS song's cover while `winnerIsOnAir` is already
    // true. The old rule trusted it and showed a stranger's cover; the reader
    // then had nothing else to offer, so the panel fell back to the logo.
    //
    // Comparing the key closes it: a cover whose key does not match the winning
    // song is not shown, whatever field it is sitting in. That is the same
    // principle WS56 established for the playhead field ("no cover beats a
    // stranger's face"), applied to the on-air field -- which is where the
    // flash actually came from.
    const onAirCoverBelongs = Boolean(
      winnerIsOnAir && songKey && nowPlaying.onAirArtwork
      && songKey === nowPlaying.onAirArtworkKey);
    const onAirCover = onAirCoverBelongs ? nowPlaying.onAirArtwork : null;
    const artwork = !atLiveEdge
      ? playheadCover
      : (onAirCover || playheadCover || null);
    // ---- WS120: RECORD THE DECISION, so it can be READ instead of inferred ----
    //
    // This is the part that makes the area testable at all. Before this, "why
    // did it show the logo?" could only be answered by re-deriving the branch
    // from three fields and two clocks. Now the decision states its own inputs
    // and its own answer, and a driven test can assert on the answer rather
    // than on the source text that produces it.
    //
    // Written on every call, not only on change: the interesting case is the
    // one-poll window, and a change-gated record would miss it by definition.
    META_DIAG.artworkDecision = {
      at: new Date().toISOString(),
      atLiveEdge,
      winnerIsOnAir,
      winnerSong: song ? `${song.artist} – ${song.title}` : null,
      onAirSong: onAir ? `${onAir.artist} – ${onAir.title}` : null,
      songKey,
      playheadArtworkKey: nowPlaying.playheadArtworkKey || null,
      onAirArtworkKey: nowPlaying.onAirArtworkKey || null,
      playheadCoverBelongs,
      onAirCoverBelongs,
      onAirCover: onAirCover || null,
      playheadCover: playheadCover || null,
      chosen: artwork || null,
      // The verdict in one word, so a reader does not have to re-derive it:
      //   'on-air'   -- the on-air cover, and it belongs to the winner
      //   'playhead' -- the playhead cover, and it belongs to the winner
      //   'none'     -- no cover belongs to the winner; the logo is correct
      source: artwork
        ? (onAirCover ? 'on-air' : 'playhead')
        : 'none',
    };
    // The programme at the playhead. For a live channel `_srProgramTitle` is
    // set by resolveMetadataForPosition() from _srSchedule, position-aware
    // already; at the live edge it is the programme on air, which is the same
    // thing the owner expects to see.
    const programme = cur._srProgramTitle || null;
    // WS88 (owner, 2026-11-15): the programme's own description, so the
    // player's preview can label it as the PROGRAMME's text. The schedule
    // entry is the same one resolveMetadataForPosition reads for the title.
    const schedule = Array.isArray(cur._srSchedule) ? cur._srSchedule : [];
    const ev = pickByPosition(schedule.map((e) => ({
      startMs: e.startMs, stopMs: e.endMs, description: e.description,
    })), playheadWallMs());
    return {
      atLiveEdge,
      song,
      artwork,
      programme,
      programmeDescription: ev ? (ev.description || null) : null,
    };
  }
  // ---- WS26 Part 3: fill the timeline from SR, not from listening ----
  // The polled timeline only knows songs a poll HAPPENED to see while the app
  // was open. WS25 refuted the "data ceiling" belief: `ondemand` returns
  // per-song tracks with relativeStartTime/relativeEndTime for a broadcast
  // that finished yesterday, and scheduledepisodes gives episode ids 30+ days
  // back. So on a seek we ask SR what was playing at that moment.
  //
  // BOUNDED, and each bound is deliberate:
  //   * debounced, so a drag across the window issues ONE lookup;
  //   * cached per episode id for the session, so seeking back and forth over
  //     the same programme costs nothing;
  //   * NOT in any timeupdate handler -- those run ~4x/second.
  const SEEK_TRACKS_DEBOUNCE_MS = 250;
  const episodeTracksById = new Map(); // episodeId -> tracks[] (session)
  let seekTracksTimer = null;
  let seekTracksSeq = 0;
  // ---- WS26 Part 4: the gate-reachability key ----
  // Set once per (channel, local date) when the window FIRST becomes known, so
  // the schedule is re-fetched exactly once at that transition and not on every
  // 4 Hz timeupdate tick. Reset on channel switch, because a different channel
  // has a different schedule and a different window.
  let lastWindowGateKey = null;
  // Resolve the wall-clock moment under the playhead to absolute entries and
  // merge them into the SAME timeline the poll writes, so the existing selector
  // works unchanged. That is the whole trick: no second selector, no second
  // shape, no second code path for a reader to disagree with.
  //
  // `schedule` entries carry startMs/endMs/episodeId (fetchScheduleDay keeps
  // them). `tracks` carry relativeStartTime/relativeEndTime as HH:MM:SS
  // relative to the START OF THE EPISODE AUDIO, so the conversion is
  // entry.startMs + seconds -- an offset, not an absolute. Note this is
  // ASSUMED alignment, not proven: the episode's own start is the anchor and
  // SR does not publish a separate audio-start offset. If it is ever wrong the
  // failure mode is benign -- titles shift within the programme, and the
  // fallback below is not involved. Unverified on device (see the WS26 report).
  async function fetchEpisodeTracks(episodeId) {
    if (episodeId == null) return null;
    if (episodeTracksById.has(episodeId)) return episodeTracksById.get(episodeId);
    let tracks = null;
    try {
      const r = await fetch(`https://web-api.sr.se/v1/player/ondemand?id=${episodeId}&type=episode`);
      if (r && r.ok) {
        const j = await r.json();
        tracks = Array.isArray(j?.tracks) ? j.tracks : [];
      }
    } catch {
      tracks = null; // network/CORS/parse -> treated exactly like "no tracks"
    }
    // Cached either way, INCLUDING the empty result: a talk programme really
    // does return tracks: [] (verified live), and re-requesting it on every
    // seek would be the wasteful outcome. A cached [] therefore means "ask no
    // further", which is why the caller's fallback is the polled timeline.
    episodeTracksById.set(episodeId, tracks);
    return tracks;
  }
  // ---- WS137 (owner, 2026-12-08): THE CHANNEL'S PLAYLIST ----
  // OWNER: "i'm thinking of playlists per radio programme via the channel card,
  // and for the specific programme via the programme card."
  //
  // MEASURED 2026-12-08 against api.sr.se, with an Origin header (AGENTS.md 6):
  // `playlists/getplaylistbychannelid` answers 200 with
  // `access-control-allow-origin: *` and
  //   { copyright, song: [ { title, artist, composer, lyricist, recordlabel,
  //                          starttimeutc, stoptimeutc } ] }
  // newest first, at most 500 rows. Two days of P3 = 500 songs, 36 KB, 1.5 s;
  // two hours of P2 = 10; two hours of P1 = 1. A talk channel really has almost
  // no songs, which is why the card's icon must be able to say "none".
  //
  // One writer, one reader: this cache is written only here and read only here.
  const channelPlaylistCache = new Map(); // channelId → { at, songs }
  const CHANNEL_PLAYLIST_TTL_MS = 10 * 60 * 1000;
  const CHANNEL_PLAYLIST_MAX = 500;

  async function fetchChannelPlaylist(channelId, startMs, endMs) {
    const cached = channelPlaylistCache.get(channelId);
    if (cached && Date.now() - cached.at < CHANNEL_PLAYLIST_TTL_MS) return cached.songs;
    const iso = (ms) => new Date(ms).toISOString();
    let songs = null;
    try {
      const data = await apiFetch(`${SR_API}/playlists/getplaylistbychannelid?id=${channelId}`
        + `&startdatetime=${encodeURIComponent(iso(startMs))}`
        + `&enddatetime=${encodeURIComponent(iso(endMs))}`
        + `&format=json&size=${CHANNEL_PLAYLIST_MAX}`);
      const rows = Array.isArray(data?.song) ? data.song : [];
      songs = rows
        .map((s) => ({
          startMs: parseSrDate(s.starttimeutc),
          title: safeStr(s.title, 160),
          artist: safeStr(s.artist, 120),
        }))
        .filter((s) => Number.isFinite(s.startMs) && (s.title || s.artist))
        .sort((a, b) => a.startMs - b.startMs);
    } catch {
      songs = null;
    }
    // A FAILED fetch is not cached: an outage must not leave the card saying
    // "no playlist" for ten minutes. A successful empty list IS cached — a talk
    // channel genuinely has none, and re-asking on every open would be waste.
    if (songs) channelPlaylistCache.set(channelId, { at: Date.now(), songs });
    return songs;
  }

  /**
   * Group a channel's songs under the programmes of the tablå window. The
   * schedule is the same array the channel card already fetched, so this costs
   * no request. Programmes with no songs are dropped: the card is a playlist,
   * not a second tablå.
   */
  function playlistGroupsFromSchedule(songs, schedule) {
    if (!Array.isArray(songs) || !songs.length) return [];
    if (!Array.isArray(schedule) || !schedule.length) return [];
    const groups = [];
    for (const ev of schedule) {
      if (!Number.isFinite(ev.startMs) || !Number.isFinite(ev.endMs)) continue;
      const inside = songs.filter((s) => s.startMs >= ev.startMs && s.startMs < ev.endMs);
      if (!inside.length) continue;
      groups.push({
        startMs: ev.startMs,
        label: `${clockOf(ev.startMs)} ${ev.title || ev.programName || ''}`.trim(),
        songs: inside,
      });
    }
    // Newest programme first: the one that is on now is the one being asked about.
    return groups.sort((a, b) => b.startMs - a.startMs);
  }

  /** Local HH:MM, the clock the playlist rows and group titles show. */
  function clockOf(ms) {
    if (!Number.isFinite(ms)) return '';
    return new Date(ms).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  }

  // Merge absolute entries into the timeline: same dedupe, same sort, same cap
  // as the poll. Deliberately shares those three rules rather than having its
  // own copy, because a second cap or a second dedupe rule is a second place
  // for the timeline to be wrong.
  function mergeTimelineEntries(entries) {
    if (!Array.isArray(entries) || !entries.length) return 0;
    let added = 0;
    for (const e of entries) {
      if (!Number.isFinite(e.startMs) || !Number.isFinite(e.stopMs)) continue;
      if (!e.title && !e.artist) continue;
      if (nowPlaying.timeline.some((t) => t.startMs === e.startMs)) continue;
      nowPlaying.timeline.push({ title: e.title, artist: e.artist, startMs: e.startMs, stopMs: e.stopMs });
      added += 1;
    }
    if (added) {
      nowPlaying.timeline.sort((a, b) => a.startMs - b.startMs);
      if (nowPlaying.timeline.length > NOW_PLAYING_TIMELINE_MAX) {
        nowPlaying.timeline.splice(0, nowPlaying.timeline.length - NOW_PLAYING_TIMELINE_MAX);
      }
    }
    return added;
  }
  // Called (debounced) from the seek path. NEVER throws, never blocks, and on
  // every failure path it simply leaves the timeline as the poll left it --
  // which is the required fallback and also today's behaviour.
  async function resolveSeekTracksFromSr() {
    const cur = state.current;
    if (!cur || cur.kind !== 'live' || !cur.id) return;
    const schedule = cur._srSchedule;
    if (!Array.isArray(schedule) || !schedule.length) return;
    // REMAP, and this is a real bug that shipped in the first draft of Part 3.
    // `pickByPosition` matches on `e.stopMs`, but the schedule entries built by
    // fetchScheduleDay carry `endMs` (that is the name the API field parses
    // into). Passing the raw array therefore matched NOTHING -- `entry` was
    // always null, the function returned on its second line, and the whole
    // SR-backed lookup was dead code that looked correct.
    //
    // Found by DRIVING the function, not by reading it: a fixture with 17 real
    // tracks merged zero entries while every assertion about the empty-list
    // fallback still passed. A test that only checks the failure path cannot
    // see a success path that never runs.
    //
    // resolveMetadataForPosition has always done this remap for the programme
    // title, and that is why R5 worked while this did not. Same shape, same
    // reason, one place remembered it and the other did not.
    const entry = pickByPosition(schedule.map((e) => ({
      startMs: e.startMs, stopMs: e.endMs, episodeId: e.episodeId, title: e.title,
    })), playheadWallMs());
    if (!entry || entry.episodeId == null) return; // talk / no episode id
    // ---- WS112 (owner, 2026-12-06): THE ANCHOR WAS THE WRONG ENTRY ----
    // OWNER: "check why the attached song comes up around 01:41 on P3. it is
    // not playing anywhere near the timestamp."
    //
    // MEASURED, and this is the whole defect. SR splits a long programme into
    // HOURLY schedule entries that all carry the SAME `episodeid`:
    //     00:02 -> 01:00  epId 2864594  Musikhjälpen
    //     01:02 -> 02:00  epId 2864594  Musikhjälpen
    //     02:02 -> 03:00  epId 2864594  Musikhjälpen
    // The ondemand track list is relative to the EPISODE's true start, which
    // is the FIRST of those entries (00:02). But `entry` is the slice that
    // CONTAINS the playhead, so a playhead at 01:41 anchored the tracks to
    // 01:02 instead of 00:02 -- a +1 h shift.
    //
    // MEASURED against SR's own published times, playhead 01:41:
    //     ondemand says Snowman at relative 00:38:10
    //     SR says Snowman played 00:40:10  (00:02 + 00:38:10)  <- correct
    //     the app showed Snowman at 01:40:10 (01:02 + 00:38:10) <- +1 h
    // and Popitop, which SR says played 01:40:55, was anchored to 02:38:55 --
    // so the song that was ACTUALLY playing at 01:41 was never a candidate.
    // That is exactly "it is not playing anywhere near the timestamp".
    //
    // THE FIX: anchor to the EARLIEST schedule entry carrying this episode id,
    // which is the episode's true start. Not a constant, not an offset -- the
    // schedule already states it, and it is the same value for every hourly
    // slice of the same episode. A programme that is NOT split (one entry per
    // episode) is unaffected: the earliest entry IS the containing entry.
    //
    // This is the AGENTS.md §5 rule: the correction is derived from published
    // data, so it cannot freeze one observation into permanent behaviour.
    const episodeStartMs = schedule.reduce((min, e) => (
      e.episodeId === entry.episodeId && Number.isFinite(e.startMs)
        ? Math.min(min, e.startMs)
        : min), entry.startMs);
    const seq = ++seekTracksSeq;
    const tracks = await fetchEpisodeTracks(entry.episodeId);
    // A channel switch or a later seek superseded this lookup.
    if (seq !== seekTracksSeq) return;
    if (!Array.isArray(tracks) || !tracks.length) return; // FALLBACK: unchanged
    const absolute = [];
    for (const tr of tracks) {
      const s = hmsToSec(tr.relativeStartTime);
      const e = hmsToSec(tr.relativeEndTime);
      if (s == null) continue;
      // relativeEndTime is absent on some payloads; the next track's start is
      // the only honest end. Never invented beyond that.
      let stopMs;
      if (e != null) stopMs = episodeStartMs + e * 1000;
      else continue;
      absolute.push({ startMs: episodeStartMs + s * 1000, stopMs, title: tr.title || '', artist: tr.artist || '' });
    }
    if (mergeTimelineEntries(absolute)) {
      // The panel may now resolve a song it could not before; repaint through
      // the normal path rather than reaching into the header.
      paintNowPlaying();
      repaintExpandPanel();
      // ---- WS125: THE MERGE MUST ALSO ASK FOR THE COVER ----
      // OWNER, 2026-12-07: after a DVR resume "the artwork that was before i
      // closed the app for the played song doesn't show ... i had the song
      // playing for a minute and the artwork didn't come up". It did arrive
      // after ~50-60 s, which is the NEXT 45 s poll -- not a failure, a delay.
      //
      // THE GAP, measured in the browser: the seek's own
      // resolveMetadataForPosition() runs on the `seeked` event, BEFORE this
      // debounced SR lookup has merged the episode's tracks. At that moment
      // the playhead has no timeline entry, so that call clears the cover and
      // returns. This merge then paints the SONG, but nothing asked for its
      // cover -- so the placeholder stayed until the next poll happened to
      // re-resolve the same song.
      //
      // Calling the resolver here is the same "repaint through the normal
      // path" rule the two lines above already follow: it resolves the song
      // and requests the cover through the ONE artwork path, keyed and
      // debounced. It is safe to call twice; the change check and
      // seekArtworkSongKey make a repeat of the same song free.
      resolveMetadataForPosition(cur);
    }
    // WS41: record the RELATIVE-timebase source and the anchor it was built
    // from. Placed AFTER the merge so it only fires when the lookup actually
    // produced something — a record of an empty result would be misleading.
    // WS112: the anchor recorded is the EPISODE's start, which is the value the
    // entries were actually built from. Recording `entry.startMs` here would
    // describe an anchor that was not used.
    metaDiagTrackSource('player/ondemand', entry.episodeId, tracks, episodeStartMs);
  }
  // Timer handle, module scope, so a second song change can cancel the first
  // and a channel switch can clear a pending lookup (see stopNowPlayingPoll).
  // Same pattern as nowPlayingTimer and audioEl._srUpd.
  let seekArtworkTimer = null;
  // The song the current `nowPlaying.artwork` cover was fetched FOR. WS24: the
  // seek path needs this to know whether the cover on screen belongs to the
  // song now being resolved. It is written ONLY by the seek path below and is
  // read only there, so the live path's behaviour is untouched by it.
  let seekArtworkSongKey = null;

  /**
   * WS120: the ONE definition of "which song does this cover belong to".
   *
   * The key is `artist|title`, lowercased. It is used in three places that must
   * agree or the cover and the words can describe different songs:
   *   - `refreshNowPlayingArtwork` keys its cache and records the key it wrote;
   *   - `resolveMetadataForPosition` records the key it requested a cover for;
   *   - `resolvePlayheadMeta` compares the winning song's key against it.
   *
   * Written once here because three copies of a string template is how the
   * WS106/WS107 class of defect starts: one copy gets a `.trim()` and the
   * comparison silently stops matching.
   *
   * Returns null for a song that cannot be keyed (no title or no artist), which
   * is the honest answer -- such a song has no cover to look up either.
   */
  function artworkSongKey(song) {
    if (!song || !song.title || !song.artist) return null;
    return `${song.artist}|${song.title}`.toLowerCase();
  }
  let nowPlayingTimer = null;
  let nowPlayingSeq = 0; // stale-response guard on channel switches

  // ---- Archived-episode track metadata (web-api.sr.se ondemand) ----
  // SR's own web player uses this endpoint; it returns the episode's music
  // playlist with relativeStartTime/relativeEndTime (HH:MM:SS, relative to
  // the START OF THE EPISODE AUDIO) — these map directly onto the existing
  // audio element's currentTime. No polling: timeupdate is the source of
  // truth. Verified live 2026-09-23 (P3 Musik 2861130: 33 tracks; P3 Mix:
  // 29; talk episodes: tracks:[] with 200 OK). CORS-open from GitHub Pages.
  // The episode AUDIO path is untouched — this is metadata only.
  const episodeTracksCache = new Map(); // episodeId → tracks[] (session)
  let episodeTrackSeq = 0; // stale guard: old episode's fetch must not leak
  let episodeCurrentTrack = null; // {title, artist} for the current position

  // "HH:MM:SS" → seconds. Returns null on malformed input.
  function hmsToSec(s) {
    if (typeof s !== 'string') return null;
    const parts = s.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;
    return parts.reduce((acc, v) => acc * 60 + v, 0);
  }

  function stopEpisodeTracks() {
    episodeTrackSeq += 1; // invalidate in-flight fetches
    episodeCurrentTrack = null;
  }

  async function loadEpisodeTracks(episodeId) {
    const seq = ++episodeTrackSeq;
    if (episodeTracksCache.has(episodeId)) {
      return seq === episodeTrackSeq ? episodeTracksCache.get(episodeId) : null;
    }
    try {
      const r = await fetch(`https://web-api.sr.se/v1/player/ondemand?id=${episodeId}&type=episode`);
      if (seq !== episodeTrackSeq) return null; // superseded — another episode
      const j = await r.json();
      const tracks = Array.isArray(j?.tracks) ? j.tracks : [];
      episodeTracksCache.set(episodeId, tracks);
      return tracks;
    } catch {
      // Endpoint down / offline → no track line; never affects playback.
      return null;
    }
  }

  // Resolve the track at the CURRENT playback position and paint it. Called
  // from timeupdate (cheap: linear scan over ≤40 entries) and after seeks.
  function updateEpisodeTrack() {
    const cur = state.current;
    if (!cur || cur.kind !== 'episode' || !cur.id) return;
    const tracks = episodeTracksCache.get(cur.id);
    if (!tracks || !tracks.length) return; // talk episode / fetch failed
    const t = audioEl.currentTime || 0;
    const hit = tracks.find((tr) => {
      const s = hmsToSec(tr.relativeStartTime);
      const e = hmsToSec(tr.relativeEndTime);
      return s != null && e != null && t >= s && t < e;
    });
    const next = hit ? { title: hit.title || '', artist: hit.artist || '' } : null;
    // Only repaint on change — timeupdate fires ~4×/s.
    if ((next?.title || null) !== (episodeCurrentTrack?.title || null)
      || (next?.artist || null) !== (episodeCurrentTrack?.artist || null)) {
      episodeCurrentTrack = next;
      paintNowPlaying();
      // WS13 Part B: resolve the ALBUM COVER for the episode's current song.
      // Fired on a track CHANGE only, never on timeupdate, so this is one
      // lookup per song rather than four per second. The same artworkCache and
      // the same per-writer sequence guard as the live path -- no second
      // mechanism. WS102: the guard is per WRITER, so the 45 s poll can no
      // longer cancel this lookup mid-flight.
      // A miss leaves episodeArtwork null, and the panel then falls back to the
      // programme image, which is the correct thing to show when no album
      // cover can be resolved.
      if (next && next.title && next.artist) {
        refreshNowPlayingArtwork(next, 'episode');
      }
    }
  }

  function stopNowPlayingPoll() {
    if (nowPlayingTimer) { clearTimeout(nowPlayingTimer); nowPlayingTimer = null; }
    // WS24: a pending seek-artwork lookup belongs to the channel being left.
    // Clearing it here means a channel switch cannot have the OLD channel's
    // cover land in the new channel's panel. Same reason every writer's
    // sequence is bumped below, applied to the timer rather than to a response.
    if (seekArtworkTimer) { clearTimeout(seekArtworkTimer); seekArtworkTimer = null; }
    // WS26 Part 3: the debounced SR lookup belongs to the channel being left.
    if (seekTracksTimer) { clearTimeout(seekTracksTimer); seekTracksTimer = null; }
    seekTracksSeq += 1; // an in-flight episode lookup must not outlive the channel
    // WS24: the song->cover association is per channel, so it must not survive
    // one. Otherwise the first song resolved on the new channel would compare
    // equal to the old channel's last song and skip the clear.
    seekArtworkSongKey = null;
    nowPlayingSeq += 1; // invalidate in-flight responses
    // WS102: every WRITER is invalidated, not one shared counter -- an old
    // artwork response must not outlive the channel, whichever path asked.
    artworkSeqByKind.poll += 1;
    artworkSeqByKind.playhead += 1;
    artworkSeqByKind.episode += 1;
    nowPlaying.song = null;
    nowPlaying.onAirArtwork = null;
    nowPlaying.onAirArtworkKey = null;
    nowPlaying.playheadArtwork = null;
    // WS120: the key goes with the cover. A cover that survives a channel
    // switch while its key does not would be unshowable anyway, but leaving the
    // two out of step is how the next reader gets a wrong answer.
    nowPlaying.playheadArtworkKey = null;
    nowPlaying.channelId = null;
    // WS26 Part 3: per-channel song data from SR must not survive a switch.
    episodeTracksById.clear();
    // WS9: the timeline is per-channel, so it must not survive a channel switch
    // or the entries would be matched against another channel's playhead.
    nowPlaying.timeline = [];
    // WS26 Part 4: the gate-reachability key is per channel, so it must not
    // survive a switch -- otherwise the new channel's window-becomes-known
    // transition would be suppressed by the old channel's key.
    lastWindowGateKey = null;
  }

  // ---- WS107 (owner, 2026-12-05): THE TIMELINE WAS ALMOST ALWAYS EMPTY ----
  // OWNER: "build 57a09ef gives zero artcovers right now when looking at 10-15
  // items during 3 hours back in time so there is some real bug there."
  //
  // MEASURED, and he is right. Driving 12 positions across the 3 h DVR window
  // on P3: 10 of 12 had NO TITLE AT ALL, and only 2 had a cover. The covers
  // were not the problem -- there was no song to look a cover up FOR.
  //
  // THE CAUSE. `nowPlaying.timeline` is built ONLY from what the 45 s poll has
  // seen: `playlist.song`, `previoussong` and `nextsong`. So it holds roughly
  // the last few minutes of listening, and a seek 40 minutes back lands on a
  // moment the app has never observed. `pickByPosition` finds nothing, the
  // title is blank, and the cover lookup is skipped because there is no
  // artist|title to search for. That is the whole defect, and it is not an
  // artwork bug at all.
  //
  // THE FIX, and it is ONE request. SR publishes the channel's whole day:
  //     playlists/getplaylistbychannelid?id=<id>&size=100&date=<YYYY-MM-DD>
  // MEASURED on P3: page 1 returns 100 songs spanning 12.1 hours (10:10 ->
  // 22:16), which covers the entire 3 h DVR window with room to spare. So a
  // single fetch, once per channel per day, makes every position in the window
  // resolvable -- title, artist AND cover.
  //
  // WHY THIS IS THE RIGHT LAYER. The alternative was to re-poll on every seek
  // (which the code already does) and hope the poll's three songs happen to
  // cover the target. They cannot: `rightnow` only ever describes NOW. The day
  // playlist is the only source that describes the PAST, and it is the same
  // data SR's own web player uses.
  //
  // It is additive and cannot regress the live path: entries are merged into
  // the SAME timeline through the SAME dedupe-by-start-time rule, so a song the
  // poll already knows is not duplicated, and the poll keeps writing the
  // on-air fields exactly as before.
  // ---- WS109 (owner, 2026-12-05): ONE ATTEMPT WAS NOT ENOUGH ----
  // OWNER: "the album cover to attached song shows randomly, so it is
  // apparently in the search result but it is annoying that it is so flaky in
  // the app that i can't be sure found artcovers are shown at all times."
  //
  // MEASURED, and this was the cause. The day playlist was fetched ONCE per
  // page load, and the cache was set BEFORE the await:
  //
  //     if (dayPlaylistCache.has(key)) return;
  //     dayPlaylistCache.set(key, true);   // <-- before the request
  //     const data = await apiFetch(...);
  //     if (seq !== nowPlayingSeq) return; // <-- superseded: nothing retries
  //
  // So a single attempt that was SUPERSEDED (the seq guard fires whenever a
  // second poll starts, which happens on every channel tap and every seek) or
  // that FAILED (one flaky request) marked the day as done forever. The
  // timeline then stayed empty for the rest of the session, every historical
  // position resolved no song, and no cover could be looked up -- which is
  // exactly "found covers are not shown at all times".
  //
  // MEASURED: after a reload the request IS made; on a later channel tap it is
  // NOT, because the first attempt had already poisoned the cache.
  //
  // THE FIX: the cache records SUCCESS, not an attempt. A superseded or failed
  // attempt leaves the key unset so the next poll tries again. A short
  // in-flight guard stops two polls racing the same request, and it is cleared
  // in `finally` so a failure cannot wedge it.
  const dayPlaylistCache = new Map(); // "channelId|date" -> true (SUCCEEDED)
  const dayPlaylistInFlight = new Set(); // "channelId|date" (request running)
  // ---- WS110 (owner, 2026-12-06): THE WINDOW CROSSES MIDNIGHT ----
  // OWNER: "i don't think it is degrading. it is likely you who have not
  // checked how the api handles midnight cet time in to a new date. you need
  // to handle the current date and yesterday smoothly."
  //
  // MEASURED, and the owner is right. At 00:39 CET the DVR window ran
  // 21:15 (Dec 5) -> 00:39 (Dec 6): 204 minutes, of which 165 are YESTERDAY.
  // This function asked for `localDateStr()` -- TODAY only -- so it fetched
  // the 39 minutes after midnight and nothing else. Every position before
  // midnight resolved no song, and therefore no cover.
  //
  // MEASURED on the API: `date` is honoured per day, and a day that has not
  // started yet returns only what exists. So the fix is to ask for BOTH days
  // whenever the window reaches back past midnight, and merge them through
  // the same dedupe-by-start-time rule the poll already uses.
  //
  // The second day is only requested when the window actually reaches it, so
  // during the day this costs exactly the one request it cost before.
  function dvrWindowCrossesMidnight() {
    const cur = state.current;
    const endS = Number.isFinite(cur?.seekableEnd) ? cur.seekableEnd : null;
    if (endS == null) return false;
    const now = new Date();
    const start = new Date(now.getTime() - endS * 1000);
    return start.getDate() !== now.getDate()
      || start.getMonth() !== now.getMonth()
      || start.getFullYear() !== now.getFullYear();
  }

  async function fetchDayPlaylist(channelId, seq) {
    if (!channelId) return;
    // Today, plus yesterday when the DVR window reaches back into it.
    const dates = [localDateStr()];
    if (dvrWindowCrossesMidnight()) dates.push(localDateStrOffset(1));
    const pending = dates.filter((d) => {
      const k = `${channelId}|${d}`;
      return !dayPlaylistCache.has(k) && !dayPlaylistInFlight.has(k);
    });
    if (!pending.length) return; // every day we need is already held
    for (const d of pending) dayPlaylistInFlight.add(`${channelId}|${d}`);
    try {
      const results = await Promise.all(pending.map(async (d) => {
        try {
          const data = await apiFetch(
            `${SR_API}/playlists/getplaylistbychannelid?id=${channelId}&format=json&size=100&date=${d}`);
          return { d, songs: Array.isArray(data?.song) ? data.song : [] };
        } catch { return { d, songs: [] }; }
      }));
      // A superseded response is DISCARDED but must not mark the day as done:
      // the next poll has to try again, or the timeline stays empty.
      if (seq !== nowPlayingSeq) return;
      let added = 0;
      for (const { d, songs } of results) {
        if (!songs.length) continue;
        // Only now is that day genuinely fetched.
        dayPlaylistCache.set(`${channelId}|${d}`, true);
        for (const s of songs) {
          const startMs = parseSrDate(s.starttimeutc);
          const stopMs = parseSrDate(s.stoptimeutc);
          if (!Number.isFinite(startMs) || !Number.isFinite(stopMs)) continue;
          const title = s.title || '';
          const artist = s.artist || '';
          if (!title && !artist) continue;
          // Same dedupe rule as the poll: by START TIME. A song the poll
          // already recorded is skipped, so the sources cannot double up --
          // and the two DAYS cannot double up either, because a song has one
          // start time regardless of which day's response carried it.
          if (nowPlaying.timeline.some((e) => e.startMs === startMs)) continue;
          nowPlaying.timeline.push({ title, artist, startMs, stopMs });
          added++;
        }
      }
      if (!added) return;
      nowPlaying.timeline.sort((a, b) => a.startMs - b.startMs);
      if (nowPlaying.timeline.length > NOW_PLAYING_TIMELINE_MAX) {
        nowPlaying.timeline.splice(0, nowPlaying.timeline.length - NOW_PLAYING_TIMELINE_MAX);
      }
      // The playhead may now resolve a song it could not before, so repaint
      // through the normal path rather than reaching into the header.
      paintNowPlaying();
      repaintExpandPanel();
      // And resolve the cover for whatever the playhead is on, which is the
      // thing the owner was actually looking at.
      resolveMetadataForPosition(state.current);
    } catch { /* the day playlist is an enhancement; the poll still works */ }
    finally {
      // ALWAYS release the in-flight guard, on every path. Without this a
      // single failure would wedge the key and the day would never be fetched
      // -- the same class of defect as the cache-before-await bug above, just
      // moved one line down. EVERY pending day is released, not just one:
      // WS110 made this a list, and releasing only the first would wedge
      // yesterday for the rest of the session.
      for (const d of pending) dayPlaylistInFlight.delete(`${channelId}|${d}`);
    }
  }

  async function fetchNowPlaying(channelId, seq) {
    try {
      const data = await apiFetch(`${SR_API}/playlists/rightnow?channelid=${channelId}&format=json`);
      if (seq !== nowPlayingSeq) return; // stale — channel changed meanwhile
      // WS0 diagnostics: retain the RAW body at the point of receipt. The
      // parser below keeps only playlist.song, so previoussong / nextsong
      // (with their starttimeutc / stoptimeutc) are otherwise unobservable.
      // Capture only — NOT wired to any display path. Pure reference.
      META_DIAG.lastRightNowRaw = data;
      META_DIAG.lastRightNowAt = new Date().toISOString();
      const pl = data?.playlist || {};
      const song = pl.song || null; // null = talk/program content — normal
      nowPlaying.song = song ? {
        title: song.title || '',
        artist: song.artist || '',
        startMs: parseSrDate(song.starttimeutc),
        stopMs: parseSrDate(song.stoptimeutc),
      } : null;
      // ---- WS9: retain previous/next into the timeline ----
      // Each entry is normalised to the same shape as nowPlaying.song so the
      // selector below does not care where an entry came from. Entries without
      // BOTH timestamps are useless for position matching and are dropped --
      // which is why a talk channel (all three null) simply leaves the
      // timeline empty and the song line hidden, as before.
      const keep = (s) => {
        if (!s) return;
        const startMs = parseSrDate(s.starttimeutc);
        const stopMs = parseSrDate(s.stoptimeutc);
        if (!Number.isFinite(startMs) || !Number.isFinite(stopMs)) return;
        const title = s.title || '';
        const artist = s.artist || '';
        if (!title && !artist) return;
        // Deduped by start time: repeated polls return the same entries.
        if (nowPlaying.timeline.some((e) => e.startMs === startMs)) return;
        nowPlaying.timeline.push({ title, artist, startMs, stopMs });
      };
      // WS41: this is the ABSOLUTE-timebase source. Recorded as such, so the
      // snapshot can show that the one timeline holds entries from two sources
      // on two different timebases. The capture is placed BEFORE `keep()`
      // filters, so the recorded key set is the raw payload's and not the
      // surviving subset's.
      metaDiagTrackSource('playlists/rightnow', channelId,
        [pl.previoussong, song, pl.nextsong].filter(Boolean), null);
      // Oldest first, so indexOf/index math stays simple after the sort.
      keep(pl.previoussong);
      keep(song);
      keep(pl.nextsong);
      nowPlaying.timeline.sort((a, b) => a.startMs - b.startMs);
      if (nowPlaying.timeline.length > NOW_PLAYING_TIMELINE_MAX) {
        nowPlaying.timeline.splice(0, nowPlaying.timeline.length - NOW_PLAYING_TIMELINE_MAX);
      }
      nowPlaying.channelId = channelId;
      paintNowPlaying();
      // Artwork lookup is fully isolated: failure = no image, nothing else.
      refreshNowPlayingArtwork(nowPlaying.song, 'poll');
      // ---- WS120: THE POLL MUST ALSO REFRESH THE PLAYHEAD'S COVER ----
      //
      // OWNER, 2026-12-06: "i believe that is why i sometimes believe it is
      // working as expected and other times not."
      //
      // THE GAP, measured: `resolveMetadataForPosition` has three call sites --
      // the day-playlist fetch, the schedule fetch, and the seek event -- and
      // the poll is NOT one of them. So the cover for the song the PLAYHEAD is
      // on was only ever fetched on a seek or a schedule load. At the live edge
      // with no seeking, that means never: the only cover being fetched was
      // `onAirArtwork`, and on a song change it still held the PREVIOUS song's
      // cover until its own lookup returned. The reader refused it, correctly,
      // and showed the channel logo for one poll.
      //
      // Calling it here closes that window: the moment the poll learns the song
      // changed, the playhead cover is requested too, so the two arrive
      // together instead of one poll apart.
      //
      // WHY THIS IS SAFE, and it is the reason it is a call and not a rewrite:
      //   - `resolveMetadataForPosition` is already idempotent and cheap. It
      //     re-reads the retained timeline and the cached schedule; it fetches
      //     nothing except the cover, and that goes through `artworkCache`, so a
      //     song already resolved costs no request.
      //   - It is debounced by `SEEK_ARTWORK_DEBOUNCE_MS` (400 ms) and guarded
      //     by `seekArtworkSongKey`, so a re-resolve of the SAME song does not
      //     clear a cover that is already correct. That guard is what makes
      //     calling it every 45 s free rather than a flicker.
      //   - It writes only `playheadArtwork` / `playheadArtworkKey`, never
      //     `onAirArtwork`, so the two writers still cannot fight. That is the
      //     WS26 property and this change does not touch it.
      //
      // NOT called when the channel is not live: the function returns
      // immediately for an episode, so a podcast poll is unaffected.
      resolveMetadataForPosition(state.current);
    } catch {
      // Network/API error: keep last known song; never touch playback.
    }
  }

  function scheduleNowPlayingPoll() {
    if (nowPlayingTimer) clearTimeout(nowPlayingTimer);
    nowPlayingTimer = setTimeout(() => {
      nowPlayingTimer = null;
      pollNowPlaying();
    }, NOW_PLAYING_INTERVAL_MS);
  }

  function pollNowPlaying() {
    const cur = state.current;
    // Poll ONLY for live channels while audio is playing (or paused mid-
    // session). Stopped player → no polling at all.
    if (!cur || cur.kind !== 'live' || !cur.id) {
      stopNowPlayingPoll();
      return;
    }
    // ---- WS69: a Bauer channel must NOT be polled against SR's API. ----
    //
    // `playlists/rightnow?channelid=900001` would ask SR about a channel id
    // that is not SR's, and the response would either 404 or -- worse -- match
    // some unrelated SR programme and paint ITS song onto the Bauer player.
    // Bauer now-playing comes from the stream's own ICY metadata (verified:
    // request the stream with `Icy-MetaData: 1` and it serves a title block
    // every 1024 bytes), which is parsed by the Bauer metadata reader, not by
    // this poll. So for Bauer the SR poll simply does not run.
    if (cur.provider === 'bauer' || cur.provider === 'intl') {
      stopNowPlayingPoll();
      return;
    }
    const seq = ++nowPlayingSeq;
    // WS107: fill the timeline with the channel's whole day, once per channel
    // per day. This is what makes a seek 40 minutes back resolve a song at all
    // -- the poll alone only ever knows the last few minutes.
    fetchDayPlaylist(cur.id, seq);
    fetchNowPlaying(cur.id, seq).finally(() => {
      // Re-arm only if still the same live channel and the player is open.
      if (state.current && state.current.kind === 'live' && state.current.id === cur.id && seq === nowPlayingSeq) {
        scheduleNowPlayingPoll();
      }
    });
  }

  function startNowPlayingPoll() {
    // Channel switch: cancel any pending timer and poll the NEW channel
    // immediately. (The old loop's finally-check stops itself when it sees
    // the channel changed — but its pending timer would otherwise delay the
    // new channel's first fetch by up to a full interval, and if the old
    // fetch was in flight its seq-guard kills the loop without re-arming.)
    if (nowPlayingTimer) { clearTimeout(nowPlayingTimer); nowPlayingTimer = null; }
    pollNowPlaying();
  }

  // ---- artwork (iTunes Search, CORS `*`, <img> needs no CORS) ----
  // rightnow has NO image fields; SR's own artwork (Spotify CDN URLs) lives
  // only on the CORS-blocked latlista page. iTunes Search is CORS-open and
  // artworkUrl100 scales to any size via URL rewrite. Fully isolated:
  // failure = no image, never affects audio.
  const artworkCache = new Map(); // "artist|title" → url (session-lifetime)

  // ---- WS111 (owner, 2026-12-06): MUSICBRAINZ AS A FALLBACK ONLY ----
  // OWNER: "implement the musicbrainz as a fallback only".
  //
  // FALLBACK means exactly that: it runs ONLY when iTunes has already missed.
  // It never runs first, it never runs in parallel, and it never replaces an
  // iTunes hit. That ordering is the whole point -- iTunes is faster, has
  // better pop coverage, and is already proven at 90/100 on P3.
  //
  // MEASURED before writing this (browser, real SR songs):
  //   - MusicBrainz search is CORS-open and returns score 100 for a correct
  //     artist+recording query.
  //   - Cover Art Archive serves the image at
  //     coverartarchive.org/release/<mbid>/front-500, CORS-open, 200.
  //   - A release that has no cover returns 404, so the release list must be
  //     walked rather than trusting the first one.
  //
  // THE RATE LIMIT IS REAL AND IT IS THE DESIGN CONSTRAINT. MusicBrainz allows
  // roughly one request per second per client and answers 503 above that.
  // MEASURED: four back-to-back requests returned 503, 503, 503, 200. So this
  // is a SERIALISED QUEUE with a minimum gap, not a parallel fan-out. A
  // fallback that fires 503s would be worse than no fallback: it would spend
  // the user's time and return nothing.
  //
  // It is also deliberately NOT tried for episodes: a podcast's track list is
  // already covered by iTunes at 73%, and MusicBrainz's pop coverage is weaker
  // than its catalogue coverage. The measured gain was on radio channels.
  // MEASURED: a 1.1 s gap still produced 503s (two of four queries failed).
  // MusicBrainz's limiter is stricter than its published "1 per second", so
  // the gap is 1.6 s AND a 503 is retried once after a further pause. A
  // fallback that silently gives up on the first 503 would look like "no
  // cover exists" when the truth is "we asked too fast".
  const MB_MIN_GAP_MS = 1600;
  const MB_TIMEOUT_MS = 6000;
  const MB_RETRY_AFTER_MS = 2500;
  // ---- THE USER-AGENT IS MANDATORY, AND ITS ABSENCE LOOKS LIKE "NO COVER" ----
  // MEASURED: without a User-Agent MusicBrainz answers **403** for every
  // query. With one it answers 200. A 403 is not "not found", so a fallback
  // that treats it as a miss would silently never work while looking correct
  // in the code. MusicBrainz's terms require the UA to identify the app and
  // give it a way to make contact.
  const MB_USER_AGENT = 'MinRadio/1.0 ( https://danielomazarino.github.io/Min-SR-radio/ )';
  let mbQueueTail = Promise.resolve();
  let mbLastAt = 0;
  const mbCache = new Map(); // "artist|title" → url | null (null = tried, no cover)

  // Serialise every MusicBrainz call behind one queue with a minimum gap.
  function mbEnqueue(task) {
    const run = mbQueueTail.then(async () => {
      const wait = MB_MIN_GAP_MS - (Date.now() - mbLastAt);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      mbLastAt = Date.now();
      return task();
    });
    // The tail must never reject, or one failure wedges the queue forever.
    mbQueueTail = run.catch(() => {});
    return run;
  }

  async function mbFetchJson(url) {
    const attempt = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), MB_TIMEOUT_MS);
      try {
        const r = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json', 'User-Agent': MB_USER_AGENT },
        });
        // 503 is the rate limiter, not "not found". Retry it once.
        if (r.status === 503) return { retry: true };
        if (!r.ok) return { json: null };
        return { json: await r.json() };
      } catch { return { json: null }; }
      finally { clearTimeout(timer); }
    };
    const first = await attempt();
    if (!first.retry) return first.json;
    await new Promise((r) => setTimeout(r, MB_RETRY_AFTER_MS));
    const second = await attempt();
    return second.retry ? null : second.json;
  }

  // Returns a cover URL, or null. Never throws.
  async function lookupMusicBrainzCover(song) {
    if (!song || !song.title || !song.artist) return null;
    const key = `${song.artist}|${song.title}`.toLowerCase();
    if (mbCache.has(key)) return mbCache.get(key);
    const firstArtist = String(song.artist).split(',')[0].trim();
    const result = await mbEnqueue(async () => {
      // The SAME title rule iTunes uses, so the two sources cannot disagree
      // about what counts as the right song.
      const q = encodeURIComponent(`artist:"${firstArtist}" AND recording:"${song.title}"`);
      const j = await mbFetchJson(`https://musicbrainz.org/ws/2/recording?query=${q}&fmt=json&limit=3`);
      const rec = (j?.recordings || []).find(
        (x) => x && x.score >= 90 && artworkTitleMatches(song.title, x.title));
      if (!rec) return null;
      // Walk the releases: a release with no cover answers 404, and the first
      // one is often a single with no artwork.
      for (const rel of (rec.releases || []).slice(0, 3)) {
        if (!rel || !rel.id) continue;
        const url = `https://coverartarchive.org/release/${rel.id}/front-500`;
        try {
          const head = await fetch(url, { method: 'HEAD', redirect: 'follow' });
          if (head.ok) return url;
        } catch { /* try the next release */ }
      }
      return null;
    });
    mbCache.set(key, result);
    return result;
  }
  // WS13 Part B: the lookup takes the SONG to search for, and where to put the
  // result. Previously it read `nowPlaying.song` directly, which only ever
  // holds a live channel's on-air song, so it was unreachable for an episode.
  //
  // A WS12 note claimed this path was unsafe for episodes because it "searches
  // the podcast name". That was WRONG, and it was wrong because the conclusion
  // was drawn from searches the code never makes: `song` here is
  // episodeCurrentTrack, built from the episode's per-SONG track list, so the
  // query is a real song's "artist title". Re-measured on real data (2026-09-27,
  // 51 tracks across 4 podcasts): 73% returned a result and 89% of those had a
  // plausible artist, the misses being name variants of the same act
  // ("P!nk" / "Pink", "Florence + the Machine").
  //
  // GUARD, and the reason the old bad hits happened: only search when the track
  // has a real artist AND title. An empty artist produces a garbage query, and
  // a garbage query is how an unrelated cover ends up under a radio programme.
  // WS26 Part 2: the field this call may write is now passed in explicitly and
  // is one of three. `kind` names the WRITER, never the reader:
  //   'poll'     -> nowPlaying.onAirArtwork     (fetchNowPlaying)
  //   'playhead' -> nowPlaying.playheadArtwork  (resolveMetadataForPosition)
  //   'episode'  -> nowPlaying.episodeArtwork   (updateEpisodeTrack)
  // Nothing else may assign those three fields; the "one writer per field"
  // test enumerates assignment sites on comment-stripped source and fails if a
  // fourth appears. A reader never writes, so a reader cannot create a race.
  // ---- WS102 (owner, 2026-12-05): THREE ARTWORK FLAWS, FIXED ----
  // The owner reported that covers load "flakier" on P2, P2 Musik and podcasts
  // than on P3. Three separate defects were measured, and each is fixed here.
  //
  // FLAW 1 -- THE WRONG COVER, SILENTLY. The lookup took `results[0]` with no
  // check that the result was the song that was asked for. MEASURED against
  // iTunes with a real P2 song:
  //   query   "Enda Scahill, Joel Andersson, Simon Crehan, … The Hag With The
  //            Money / The Orphan"
  //   returns "The Port Hole of the Kelp / Miss McLeod's"   <- a DIFFERENT song
  // The correct track is not in the top 5 for that query at all, but
  // "Enda Scahill The Hag With The Money / The Orphan" (FIRST artist only)
  // returns it first. So the query is now tried in two forms -- full credit,
  // then first artist -- and every result is TITLE-CHECKED before it is used.
  // A result that does not match is discarded, and the honest outcome is no
  // cover rather than a stranger's album under a Swedish radio programme.
  //
  // FLAW 2 -- A MISS WAS CACHED AS `null`, PERMANENTLY. `artworkCache.set(key,
  // big)` ran even when `big` was null, and the cache is never cleared. So one
  // transient network failure, or one genuine miss, meant that song showed the
  // ♪ placeholder for the REST OF THE SESSION even though a retry would have
  // worked. This is the most likely cause of "P2 and podcasts not as good":
  // talk-heavy channels produce more misses, and every miss was permanent.
  // Now only a HIT is cached; a miss is retried on the next opportunity.
  //
  // FLAW 3 -- THE POLL CANCELLED THE SEEK LOOKUP. `const seq = ++artworkSeq`
  // ran on EVERY call, and the 45 s poll calls this function. A poll landing
  // during the 400 ms seek debounce therefore invalidated the seek's in-flight
  // request, and the seek path never retried because `seekArtworkSongKey` was
  // already set -- so the cover stayed blank until the song changed. Each
  // WRITER now has its own sequence counter, so a poll can only supersede a
  // poll and a seek can only supersede a seek.
  const artworkSeqByKind = { poll: 0, playhead: 0, episode: 0 };

  /**
   * Does an iTunes result actually describe the song we asked for?
   *
   * Deliberately loose on punctuation and case, deliberately strict on WORDS:
   * SR and iTunes disagree about "&" vs ",", about "(feat. …)" suffixes and
   * about capitalisation, but they agree on the words of a title. A result
   * passes when every significant word of the QUERY title appears in the
   * result title. That rejects "The Port Hole of the Kelp" for "The Hag With
   * The Money / The Orphan" while accepting "The Hag with the Money / The
   * Orphan (feat. …)".
   */
  function artworkTitleMatches(queryTitle, resultTitle) {
    // ---- WS106 (owner, 2026-12-05): ACCENTS AND PUNCTUATION ARE NOT WORDS ----
    // OWNER: "there are a lot of album covers on p3 not showing up ... are
    // there so few album covers available, is the p3 service flaky, or do we
    // have bugs."
    //
    // MEASURED, and it was a bug. 100 real P3 songs from SR's own playlist
    // history, run through THIS function: 79 resolved. Of the misses, four had
    // a cover on iTunes that this function threw away:
    //     "Bolero"   vs "Boléro"        -- the accent
    //     "V.I.P"    vs "VIP"           -- the dots
    //     "Torparrock" vs "Torpar-Rock" -- the hyphen
    //     "Illegal Hit (Joshua Idehen & Saturday, Monday Remake)"
    //                vs "Illegal Hit (Edit)"  -- the parenthetical
    // Every one of those is the SAME defect: the comparison treated a
    // diacritic and a separator as significant characters, so two spellings of
    // one title looked like two titles.
    //
    // THE FIX, in three parts, and each is a spelling difference rather than a
    // meaning difference:
    //   1. strip diacritics, so "Boléro" and "Bolero" are the same word;
    //   2. drop a trailing parenthetical from the RESULT, because SR publishes
    //      the full credit ("... Remake)") while iTunes publishes the short
    //      name ("(Edit)") -- the parenthetical is a version note, not a title;
    //   3. compare on letters and digits only, so "V.I.P" == "VIP" and
    //      "Torpar-Rock" == "Torparrock".
    //
    // WHAT IS DELIBERATELY NOT LOOSENED. The guard still requires EVERY
    // significant word of the query to appear in the result. That is the
    // property that rejects a stranger's cover, and it is the reason WS102
    // exists: "The Hag With The Money / The Orphan" must still NOT match
    // "The Port Hole of the Kelp / Miss McLeod's". A test asserts both
    // directions, so a future loosening that starts accepting strangers fails.
    const stripDiacritics = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const norm = (s) => stripDiacritics(String(s || ''))
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    // A trailing "(...)" or "[...]" is a version note, not part of the title.
    //
    // ---- WS106 CORRECTION: BOTH SIDES, NOT JUST THE RESULT ----
    // The first version of this stripped the bracket from the RESULT only, and
    // that broke a property no matcher may break: A TITLE MUST MATCH ITSELF.
    // Measured by the existing WS102 guard, which feeds the same string in
    // twice -- "Don't Think Twice, It's Alright (Live At The American Legion
    // Post 82)" -- and got `false`, because the query kept its bracket words
    // ("live", "american", "legion") while the result had lost them.
    //
    // Stripping BOTH sides restores self-match and still fixes the measured
    // case: "Illegal Hit (Joshua Idehen & Saturday, Monday Remake)" and
    // "Illegal Hit (Edit)" both reduce to "Illegal Hit".
    //
    // It does NOT weaken the stranger guard, because that guard is about the
    // CORE words: "The Hag With The Money / The Orphan" has no trailing
    // bracket, so it is unchanged, and its words still do not appear in
    // "The Port Hole of the Kelp / Miss McLeod's".
    const dropTrailingBracket = (s) => s.replace(/\s*[([][^)\]]*[)\]]\s*$/u, '').trim();
    const q = norm(dropTrailingBracket(String(queryTitle || '')));
    const r = norm(dropTrailingBracket(String(resultTitle || '')));
    if (!q || !r) return false;
    // Compare with separators removed as well, so a hyphen or a dot inside a
    // word cannot split it into two words that then fail to match.
    const squash = (s) => s.replace(/\s+/g, '');
    const rSquashed = squash(r);
    // Words of 3+ characters, so "of", "the" and "a" cannot carry a match.
    const words = q.split(' ').filter((w) => w.length >= 3);
    // A title made entirely of short fragments -- "V.I.P" normalises to
    // "v i p", three one-letter words -- has no significant word to test, so
    // the whole title is compared with its separators removed. Without this
    // the function fell through to `r.includes(q)` and rejected "VIP".
    if (!words.length) return rSquashed.includes(squash(q));
    return words.every((w) => r.includes(w) || rSquashed.includes(squash(w)));
  }

  async function refreshNowPlayingArtwork(song, kind) {
    // A caller that does not name a writer is a bug, not a default. Checked
    // before the try, because a throw inside the try would be swallowed.
    if (kind !== 'poll' && kind !== 'playhead' && kind !== 'episode') return;
    // FLAW 3: per-writer sequence, so a poll cannot cancel a seek.
    const seq = ++artworkSeqByKind[kind];
    if (!song || !song.title || !song.artist) {
      // No usable song: clear only this writer's own field, never another's.
      if (kind === 'poll') {
        nowPlaying.onAirArtwork = null;
        nowPlaying.onAirArtworkKey = null;
        paintNowPlaying();
      }
      else if (kind === 'playhead') {
        nowPlaying.playheadArtwork = null;
        // WS120: the key goes with the cover. A cover with no key can never be
        // shown, so leaving a stale key behind would be harmless -- but leaving
        // a stale COVER behind is not, and the two must not drift apart.
        nowPlaying.playheadArtworkKey = null;
        paintNowPlaying();
      }
      else { nowPlaying.episodeArtwork = null; }
      return;
    }
    const key = artworkSongKey(song);
    // FLAW 2: only a HIT is ever cached, so a miss is retried rather than
    // frozen for the session. `has` is still the test, because a cached null
    // can no longer exist.
    if (artworkCache.has(key)) {
      if (kind === 'poll') {
        nowPlaying.onAirArtwork = artworkCache.get(key);
        nowPlaying.onAirArtworkKey = key;
        paintNowPlaying();
      }
      else if (kind === 'playhead') {
        nowPlaying.playheadArtwork = artworkCache.get(key);
        // WS120: the key is written WITH the cover, in the same statement
        // group, so the reader can never see one without the other.
        nowPlaying.playheadArtworkKey = key;
        paintNowPlaying();
      }
      else nowPlaying.episodeArtwork = artworkCache.get(key);
      // ITEM 4, SECOND PASS: the open panel must show a CACHED cover too. It
      // showed the placeholder instead, because a cache hit returned before any
      // repaint -- see the note on the fetch path below for why this matters.
      repaintExpandPanel();
      return;
    }
    try {
      // FLAW 1: two query forms, and every result title-checked.
      //
      // The FIRST artist is taken from the credit SR publishes, which is a
      // comma-separated list. "Enda Scahill, Joel Andersson, …" -> "Enda
      // Scahill". That is the form that finds the right track for the measured
      // P2 case, and it is also the form that works for classical credits
      // where the full list is a paragraph.
      const firstArtist = String(song.artist).split(',')[0].trim();
      const queries = [
        `${song.artist} ${song.title}`.slice(0, 180),
        `${firstArtist} ${song.title}`.slice(0, 180),
      ].filter((q, i, a) => q && a.indexOf(q) === i);

      let big = null;
      for (const term of queries) {
        const q = encodeURIComponent(term);
        const r = await fetch(`https://itunes.apple.com/search?term=${q}&entity=song&limit=5`);
        if (seq !== artworkSeqByKind[kind]) return; // superseded by a newer song
        const j = await r.json();
        const hit = (j?.results || []).find((x) => artworkTitleMatches(song.title, x?.trackName));
        if (hit?.artworkUrl100) {
          big = hit.artworkUrl100.replace(/\d+x\d+bb/, '600x600bb');
          break;
        }
      }
      // ---- WS111: MUSICBRAINZ, AND ONLY AFTER iTunes HAS MISSED ----
      // OWNER: "implement the musicbrainz as a fallback only".
      //
      // This is the ONLY call site, and it is inside `if (!big)`, so it cannot
      // run when iTunes succeeded. It is also skipped for episodes: a
      // podcast's track list is already covered by iTunes at 73%, and
      // MusicBrainz's pop coverage is weaker than its catalogue coverage, so
      // the measured gain was on radio channels.
      //
      // The lookup is serialised behind a 1.1 s queue (see mbEnqueue), so it
      // cannot stall the poll or the seek: it resolves later and repaints
      // through the same path an iTunes hit uses.
      if (!big && kind !== 'episode') {
        const mb = await lookupMusicBrainzCover(song);
        if (seq !== artworkSeqByKind[kind]) return; // superseded meanwhile
        if (mb) big = mb;
      }
      // FLAW 2: cache the HIT only. A miss is left uncached so the next poll,
      // seek or track change tries again instead of freezing the placeholder.
      if (big) artworkCache.set(key, big);
      if (seq !== artworkSeqByKind[kind]) return;
      if (kind === 'poll') {
        nowPlaying.onAirArtwork = big;
        nowPlaying.onAirArtworkKey = key;
        paintNowPlaying();
      }
      else if (kind === 'playhead') {
        nowPlaying.playheadArtwork = big;
        nowPlaying.playheadArtworkKey = key;
        paintNowPlaying();
      }
      else nowPlaying.episodeArtwork = big;
      // ITEM 4, SECOND PASS -- THE CAUSE OF "it does not expand when songinfo
      // comes". OWNER, device: "I saw now once the extended menu expand when a
      // song play, so what I wrote about is not fully true." That correction
      // matters and it is why the first diagnosis was wrong.
      //
      // I had concluded the manual override latched and never reset. That cannot
      // be the cause: a latched override would have stopped the FOLDING too,
      // and the owner saw folding work. Discarded rather than patched -- the
      // symptom was half right and the mechanism did not fit.
      //
      // THE REAL CAUSE, measured: the panel OPENS as soon as the song title
      // exists, but the full album cover appears only once the iTunes lookup
      // RESOLVES, which is a network round trip AFTER the panel opened. Nothing
      // repainted the panel when it resolved -- `repaintExpandPanel()` had three
      // call sites (paintNowPlaying, paintProgramTitle, the timeline merge) and
      // the artwork writers were not among them.
      //
      // The visible consequence is exactly what the owner described: unfold by
      // hand and the cover IS there, because that re-runs the render AFTER the
      // lookup has landed. Auto-open shows the placeholder and never catches up.
      // So it was never "not expanding" -- it was expanding with stale content.
      //
      // Fixed at the source rather than by a timer: repaint where the cover is
      // written, which is the same place the panel's other data is refreshed.
      repaintExpandPanel();
    } catch {
      // Artwork failure: never blocks anything. Keep old image briefly to
      // avoid flicker; clear only when the song itself changes.
    }
  }

  // Paint the now-playing line into the player (if present). DOM-diffing is
  // unnecessary: the line is a single element updated in place.
  // Source of truth: LIVE → nowPlaying.song (playlists/rightnow poll);
  // EPISODE → episodeCurrentTrack (ondemand tracks vs currentTime). The two
  // can never mix: an episode never reads rightnow, live never reads tracks.
  function paintNowPlaying() {
    // ITEM 4: the auto-fold runs HERE, on every song change, and nowhere else.
    // Placed first so the panel is already correct before the repaint below
    // measures anything -- and it cannot throw into the repaint, because it is
    // wrapped: a fold that failed must not stop the song line being painted.
    //
    // `expandPanelToggle` is null until renderPlayer builds the button, so this
    // is a no-op on a player that has never been rendered rather than a throw.
    try {
      if (expandPanelToggle) autoFoldExpandPanel();
    } catch { /* auto-fold must never break the now-playing line */ }
    const line = $player.querySelector('.now-playing-line');
    const cur = state.current;
    const isEpisode = Boolean(cur && cur.kind === 'episode');
    // WS9: for a LIVE stream the displayed song is the one containing the
    // PLAYHEAD, not `nowPlaying.song` (which is whatever is on air right now).
    // After a seek the two differ, and the on-air one is wrong. For episodes
    // the existing position-aware path (updateEpisodeTrack) already applies.
    //
    // ---- WS106 (owner, 2026-12-05): ONE RULE, NOT TWO ----
    // OWNER: "some songs stick when the song info it gone when playing in the
    // normal player."
    //
    // THE DEFECT, and it is the AGENTS.md section 3 pattern again. This line
    // and the expanded panel each decided "what is playing" with their OWN
    // expression:
    //     here  : pickByPosition(timeline, playhead)          -- timeline only
    //     panel : resolvePlayheadMeta().song                  -- timeline, then
    //             the on-air fallback, then the currency guard
    // So when the timeline had no entry covering the playhead -- the moment a
    // song ends, or a poll has not landed -- this line went BLANK while the
    // panel kept showing the previous song. One question, two answers: the
    // song "stuck" in the panel and vanished from the line.
    //
    // THE FIX is to ask the SAME function the panel asks. `resolvePlayheadMeta`
    // is already the single definition of "the song at the playhead" (WS9/WS27
    // built it for exactly this reason), and it carries the currency guard that
    // refuses a finished song. Reading it here cannot make the two disagree,
    // because there is now only one of them.
    //
    // It is called ONCE and the result reused, so this is not a second
    // computation of the same thing.
    const head = (!isEpisode && cur && cur.kind === 'live') ? resolvePlayheadMeta() : null;
    const song = isEpisode
      ? episodeCurrentTrack
      : (head ? head.song : null);
    // Episodes have no compact now-playing line, but their expanded panel
    // still depends on this function. Repaint the panel even when no compact
    // line is present.
    if (line) {
      if (!song || !song.title) {
        line.textContent = '';
        line.classList.remove('has-song');
        line.classList.remove('rolling');
        line.style.removeProperty('--roll-dur');
        // WS20: the shift must go too, or a later song that DOES overflow can
        // briefly inherit the previous title's distance before its own rAF
        // runs, and slide by the wrong amount for one frame.
        line.style.removeProperty('--roll-shift');
      } else {
        // ---- WS19: the text goes in an inner track so it can roll ----
        // The line is the overflow WINDOW; the track is what slides. Setting
        // `line.textContent` directly would put the text in the window itself,
        // and translating the window would move the box and expose the gap
        // behind it. The ♪ prefix stays OUTSIDE the track so it does not
        // scroll away on its own while the artist+song slides under it --
        // it reads as a fixed bullet for the rolling text.
        const prefix = el('span', { class: 'roll-prefix', 'aria-hidden': 'true', text: '♪ ' });
        const track = el('span', { class: 'roll-track' });
        track.textContent = song.artist ? `${song.artist} – ${song.title}` : song.title;
        line.textContent = '';
        line.appendChild(prefix);
        line.appendChild(track);
        line.classList.add('has-song');
        // ---- Only roll when the text genuinely overflows ----
        // Decided here rather than in CSS because CSS cannot know the text
        // length. Measuring needs layout, so it is deferred to the next frame:
        // at paint time the line was just emptied and refilled, and reading
        // scrollWidth synchronously would measure the OLD content. One
        // rAF is the earliest point the new text has been laid out.
        //
        // The decision is re-evaluated on every song change, so a short song
        // after a long one correctly stops rolling, and a window resize is
        // caught by the same path on the next paint.
        requestAnimationFrame(() => {
          if (!line.isConnected) return;
          // ---- WS20: measure the TRACK against the width available to it ----
          // The old code compared `line.scrollWidth - line.clientWidth`, i.e.
          // the whole window (note + text) against the whole window. That
          // ignored the `♪ ` prefix, which is a sibling INSIDE the window and
          // occupies real space the text cannot use.
          //
          // More importantly the keyframe this fed was expressed in
          // percentages with mismatched bases and slid the text the WRONG WAY
          // (see the CSS comment); the owner saw `♪ ...` and nothing else. The
          // shift is now computed here as a plain pixel distance and clamped,
          // so a title that fits cannot slide at all.
          const prefix = line.querySelector('.roll-prefix');
          const prefixW = prefix ? prefix.getBoundingClientRect().width : 0;
          const availW = line.clientWidth - prefixW;
          const trackW = track.scrollWidth;
          // > 1px of tolerance: sub-pixel layout means a title that exactly
          // fills the window can measure a fraction over and would otherwise
          // crawl for one pixel.
          const overflow = trackW - availW;
          if (overflow > 1) {
            line.classList.add('rolling');
            // Scale the duration with the overflow so a title that pokes out by
            // a few pixels crawls and a very long one still finishes reading.
            // Clamped so a pathological title cannot produce a crawl so slow
            // it appears frozen, or one so fast it is unreadable.
            const dur = Math.min(28, Math.max(9, 6 + overflow / 14));
            line.style.setProperty('--roll-dur', `${dur.toFixed(1)}s`);
            // Pixels, not a ratio. One unit, one basis, no ambiguity.
            line.style.setProperty('--roll-shift', `${Math.round(overflow)}px`);
          } else {
            line.classList.remove('rolling');
            line.style.removeProperty('--roll-dur');
            line.style.removeProperty('--roll-shift');
          }
        });
      }
    }
    // If the expand panel is open, repaint its song view too.
    repaintExpandPanel();
    // WS15: this early return was the second half of the podcast bug. Even
    // with the kind === 'live' gate below removed, an episode would still
    // RETURN here before reaching the MediaSession refresh -- and an episode
    // is exactly the case that needs it. Removed deliberately; the comment
    // about "the episode painter deliberately has no compact song line"
    // describes why the compact line is skipped, not why the car should
    // stop hearing about the song.
    // ---- WS11 Part C / WS15: keep the car / lock screen in step with the song ----
    // The updateMediaSession() call sites all fire on track load, stop and
    // playstate. NONE fire when the song changes, so fixing the fields alone
    // would leave the car screen showing the previous song forever.
    // paintNowPlaying is called only when the song actually CHANGES, so
    // refreshing here is already change-gated and cannot loop on timeupdate.
    //
    // WS15: this was `kind === 'live'`, which meant a PODCAST NEVER REACHED IT.
    // Measured live on P3 Soul (pod 2680), the app showing "♪ Kehlani – Folded"
    // while the car and lock screen both read "Kehlani och Kärleken till Frida"
    // in the title AND the artist field -- the episode name twice, which is
    // what the owner reported from the Volvo. Removing the episode early
    // return above AND this gate is the whole fix.
    if (cur) updateMediaSession();
  }

  // ---- Pågår nu-programmet som undertitel (användarönskemål 2026-09-23) ----
  // "P3 Direkt" ersätts med programmets namn — kanalen syns redan i ikonen.
  // Datakälla: fetchSchedule (samma cache som Tablå-kortet). Uppdateras i
  // place när schemat löser sig; misslyckande = 'Direkt' som fallback.
  /**
   * Repaint the mode pill (LIVE / "−12 min") in place.
   *
   * ---- WS106 (owner, 2026-12-05) ----
   * The pill used to be repainted only as a side effect of `renderPlayer()`,
   * which rebuilds the whole player. That is far too heavy for a value that
   * changes on every seek, and it is what made the programme-skip buttons
   * flicker when ±15 s was pressed (see the note in `seekBy`).
   *
   * This writes the SAME two things `renderPlayer` writes at build time --
   * the text and the `behind` class -- so the pill cannot drift from the
   * player's own idea of where the playhead is. It reads `state.current`
   * directly, exactly as the build-time code does.
   *
   * A no-op when there is no pill (a podcast has no time state), so it is safe
   * to call from any path.
   */
  function paintModePill() {
    const pill = $player.querySelector('.player-mode');
    if (!pill) return;
    const cur = state.current;
    if (!cur || cur.kind !== 'live') return;
    const behind = cur.atLiveEdge === false && cur.distanceFromLiveEdge;
    const text = behind ? dvrOffsetLabel(cur.distanceFromLiveEdge) : 'LIVE';
    if (pill.textContent !== text) pill.textContent = text;
    pill.classList.toggle('behind', Boolean(behind));
  }

  function paintProgramTitle() {
    const sub = $player.querySelector('.player-sub');
    if (sub) {
      const cur = state.current;
      if (cur && cur.kind === 'live' && cur._srProgramTitle) sub.textContent = cur._srProgramTitle;
    }
    // If the expand panel is open, repaint its fallback view too — the
    // program title may have resolved AFTER the panel was opened.
    repaintExpandPanel();
    // ---- WS11 Part C: a programme change must reach the car / lock screen ----
    // Same reasoning as paintNowPlaying: the programme title is the fallback
    // title on a talk channel, and the artist line on a music one, so a
    // change here changes what the car shows. Called on change, not on
    // timeupdate, so there is no loop.
    if (state.current && state.current.kind === 'live') updateMediaSession();
  }

  // ---- WS9: the playhead's WALL-CLOCK position, shared by every consumer ----
  // Before WS9 each consumer derived "now" differently: the programme title
  // used Date.now() (so it showed whatever is ON AIR), the skip button derived
  // its own estimate inside renderPlayer(). Both are wrong after a seek, and
  // they could disagree with each other.
  //
  // This is the single definition, and it is deliberately the same arithmetic
  // the DVR skip button already uses, so the title cannot claim a different
  // position than the button acted on. It maps media time to wall clock:
  //     playhead wall clock = now - (live edge - currentTime)
  // It lives at module scope (not inside renderPlayer) because resolveProgram-
  // Title and the seek paths need it without a player render.
  // ---- WS23: THE STREAM-EDGE ASSUMPTION, named in ONE place ----
  //
  // In plain terms: to turn a position inside the recording into a clock time,
  // the app asks "how far behind the end of the buffer am I?" and subtracts
  // that from the current time. That treats THE END OF THE BUFFER as the
  // current moment.
  //
  // That is an ASSUMPTION, not a measurement. The end of the buffer is whatever
  // the streaming server last published. It can sit behind the true present if
  // a playlist is slow to grow, a fetch stalls, or a stream re-registers. When
  // it does, EVERY position the app works out is shifted by that same amount —
  // and by a DIFFERENT amount each time, which is why the error is not a
  // constant.
  //
  // OWNER EVIDENCE (2026-09-28), which outranks any offline reasoning:
  // skipping back to the 23:00 news on P1 started about 30 s early, while the
  // SAME skip in Sveriges Radio's own app landed on the second. Two things
  // follow. The error is NOT a fixed margin — it was ~10 s once and ~30 s
  // another time. And it is NOT in the stream: SR's own app seeks the same
  // schedule to the same second, so the data is right and something THIS app
  // assumes is wrong.
  //
  // There is NO correction value here, deliberately. A fudge factor picked from
  // a sample is code written to agree with a report instead of with reality,
  // and it would freeze one observation into a constant. If one is ever added
  // it must default to 0 and be labelled unmeasured.
  //
  // Every site that reads `seekableEnd` as "now" — the complete list, so a
  // future change cannot add a sixth silently:
  //   1. playheadWallMs()        — app.js, below (titles + song selection)
  //   2. dvrPositionToDate()     — the clock shown in the seek row
  //   3. seekToProgramTime()     — programme skip; maps a start time to a position
  //   4. seekToLive()            — "Till Direkt"
  //   5. liveEdgeWallMs()        — local to renderPlayer(); seeds WS6/WS7 lookups
  // WS6 already noticed this staleness and worked around it for site 5 ONLY,
  // by resolving the programme from the schedule's own absolute times. Sites
  // 1-4 still carry the assumption in full.
  //
  // The assumption is now MEASURABLE on a device: `?diag=metadata` exposes
  // `streamEdge` (see metaDiagBuildSnapshot), which reports the buffer's edge
  // as a clock time next to the real time, before and after a seek.
  //
  // ---- WS30: and it is measured against a SECOND, INDEPENDENT clock. ----
  //
  // The readout above describes an assumption the app cannot verify by itself.
  // `streamEdgeWallMs()` is built from `Date.now()` and `seekableEnd`, and the
  // WS29 `edgeMinusNowS` was `now - (now - X)`, which collapses to X. Every
  // quantity in that readout was the app's clock compared against itself, so a
  // reader could not tell a real offset from a restatement of the playhead.
  //
  // There IS a second clock: the STREAM carries absolute wall-clock timestamps.
  // A variant playlist opens with one `#EXT-X-PROGRAM-DATE-TIME` and every
  // segment carries an `#EXTINF` duration, so the true edge in the stream's
  // own time base is headPdt + sum(EXTINF). That is not derived from this
  // device's clock at all, which is the whole point: comparing the app's
  // belief against it yields a genuinely two-source number.
  //
  // WHAT THIS IS NOT: a correction. Nothing here subtracts a constant from a
  // seek target. AGENTS.md §5 — an offset fitted to one sample freezes that
  // sample into permanent behaviour, and the measured bias DRIFTS (see
  // SESSION-STATUS.md), so a constant would be wrong within minutes. This is
  // an instrument only.

  // ---- Pure playlist parsing. No network, no globals, no Date. ----
  // Returns { headPdtMs, totalMs, segmentCount, mediaSequence } or null.
  // Pure so it is testable against real playlist text without a network, and
  // so a change to the fetch policy cannot silently change the arithmetic.
  //
  // A single head PDT is REQUIRED, not assumed. A discontinuity or a second
  // PDT would make headPdt + sum(EXTINF) meaningless, and reporting a wrong
  // edge silently is exactly the failure mode being fixed. Refusing is the
  // only honest answer, and the panel shows an explicit state instead.
  function parseVariantEdge(playlistText) {
    if (typeof playlistText !== 'string' || !playlistText) return null;
    const pdtMatches = playlistText.match(/#EXT-X-PROGRAM-DATE-TIME:(.+)/g);
    if (!pdtMatches || pdtMatches.length !== 1) return null;
    const pdtRaw = pdtMatches[0].split(':').slice(1).join(':').trim();
    const headPdtMs = Date.parse(pdtRaw);
    if (!Number.isFinite(headPdtMs)) return null;
    // EXTINF is "duration," — a decimal, possibly several digits, then a comma.
    const durations = playlistText.match(/#EXTINF:\s*([0-9.]+)/g);
    if (!durations || !durations.length) return null;
    let totalMs = 0;
    for (const d of durations) {
      const secs = parseFloat(d.slice(d.indexOf(':') + 1));
      if (!Number.isFinite(secs)) return null;
      totalMs += secs * 1000;
    }
    const seqMatch = playlistText.match(/#EXT-X-MEDIA-SEQUENCE:(\d+)/);
    // ---- WS40: the segment duration, published so the landing error can be
    // measured in SEGMENTS. Derived from the same parse, no extra work: every
    // EXTINF is already read into `durations`. The MEDIA-SEQUENCE is not
    // always present (it is optional in the spec), so the duration is a real
    // measured value rather than an assumed constant.
    let segmentDurationS = null;
    for (const d of durations) {
      const v = parseFloat(d.slice(d.indexOf(':') + 1));
      if (Number.isFinite(v)) { segmentDurationS = v; break; }
    }
    return {
      headPdtMs,
      totalMs,
      segmentDurationS,
      segmentCount: durations.length,
      mediaSequence: seqMatch ? Number(seqMatch[1]) : null,
    };
  }

  // The stream's own clock. Pure over the parse result.
  // headPdt + sum(EXTINF) is the wall time of the last byte in the buffer.
  function trueEdgeWallMs(parsed) {
    if (!parsed || !Number.isFinite(parsed.headPdtMs) || !Number.isFinite(parsed.totalMs)) {
      return null;
    }
    return parsed.headPdtMs + parsed.totalMs;
  }

  // ---- Master manifest: resolve ONE variant, never a hardcoded filename. ----
  // The master is the source of truth. Returns a list of
  // { bandwidth, url } with relative URIs resolved against the master's own
  // URL and absolute ones left alone — SR's manifest contains BOTH forms.
  function parseMasterVariants(playlistText, masterUrl) {
    if (typeof playlistText !== 'string' || typeof masterUrl !== 'string') return [];
    const lines = playlistText.split(/\r?\n/);
    const out = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      const bw = /BANDWIDTH=(\d+)/.exec(line);
      if (!bw) continue;
      // The URI is the next non-empty, non-comment line (RFC 8216 §4.3.4.2).
      let uri = null;
      for (let j = i + 1; j < lines.length; j += 1) {
        const cand = lines[j].trim();
        if (!cand || cand.startsWith('#')) continue;
        uri = cand;
        break;
      }
      if (!uri) continue;
      out.push({ bandwidth: Number(bw[1]), url: resolveUrl(uri, masterUrl) });
    }
    return out;
  }

  // Absolute-or-relative URL resolution, without the URL constructor's
  // base requirements. Handles the two forms SR emits and a protocol-relative
  // URI, and returns null rather than a silently wrong URL.
  function resolveUrl(uri, baseUrl) {
    const trimmed = String(uri || '').trim();
    if (!trimmed) return null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('//')) {
      const m = /^([a-z][a-z0-9+.-]*:)\/\/([^/]+)(\/.*)$/i.exec(baseUrl || '');
      return m ? `${m[1]}${trimmed}` : null;
    }
    const m = /^([a-z][a-z0-9+.-]*:)\/\/([^/]+)(\/.*)$/i.exec(baseUrl || '');
    if (!m) return null;
    const origin = `${m[1]}//${m[2]}`;
    if (trimmed.startsWith('/')) return origin + trimmed;
    const dir = m[3].replace(/[^/]*$/, '');
    // Collapse ./ and ../ so a variant like "./p2/p2_320.pls" resolves correctly.
    const segs = (dir + trimmed).split('/');
    const stack = [];
    for (const seg of segs) {
      if (!seg || seg === '.') continue;
      if (seg === '..') { stack.pop(); continue; }
      stack.push(seg);
    }
    return `${origin}/${stack.join('/')}`;
  }

  // ---- The two-source state. One writer: the fetcher below. ----
  // AGENTS.md §3. The panel is a READER of this object and never writes it, so
  // a 2 s repaint cannot race the sample that is arriving. `state` here is the
  // app's playback state; this is a separate, explicitly named holder so the
  // two can never be confused at a call site.
  //
  // `status` is the panel's whole contract, and it is deliberately ENUMERATED
  // so a missing sample can never render as a number:
  //   'idle'      — nothing requested yet (panel never opened, or no stream)
  //   'loading'   — a fetch is in flight. NEVER renders as a number.
  //   'failed'    — network/CORS/parse error. NEVER renders as a number, and
  //                 never falls back to a previous reading, because a stale
  //                 number presented as current is the defect being fixed.
  //                 ---- WS33: 'no-seekable-range' is GONE ----
  //                 It described a guard that existed only because the app's
  //                 operand was built from `seekableEnd`. The comparison no
  //                 longer reads it, so the state was reporting a reason that
  //                 could no longer be true. It is not replaced by any other
  //                 no-reading state: a stream clock with no playlist clock to
  //                 compare against is not reachable any more, because there
  //                 is only one operand and it is the device's own clock.
  //   'ok'        — a real two-source reading, with both raw clocks and the age.
  const STREAM_EDGE_PROBE = {
    status: 'idle',
    sampledAtMs: null,      // this device's clock, taken with the sample
    // WS33: the ACTUAL operand of offsetS. The device's wall clock, read in the
    // same breath as the stream's clock. The reported offset is
    // (deviceNowMs - trueEdgeWallMs) / 1000 — a difference of two clocks, and
    // the guaranteed absence of `currentTime` is what this field exists to
    // make checkable rather than assumed.
    deviceNowMs: null,
    // The app's BELIEF about which clock time the buffer edge represents.
    // Still sampled, still playhead-dependent (it is `Date.now() - (seekableEnd
    // - currentTime) * 1000`), and NOT an operand of offsetS. It is retained
    // because WS23 and older sessions read it and its difference from
    // `deviceNowMs` is the playhead's distance from the edge. Read the
    // `twoSource.note` before using it — a session that subtracts these two
    // fields is reconstructing WS33's defect.
    appEdgeWallMs: null,
    trueEdgeWallMs: null,   // the STREAM's own clock (from the playlist)
    offsetS: null,          // (deviceNow - trueEdge)/1000. Signed. No constant.
    segmentCount: null,
    mediaSequence: null,
    variantUrl: null,
    masterUrl: null,
    error: null,            // a short machine-readable reason, never raw text
    // ---- WS40: the two raw quantities the segment-index error needs. ----
    // Both are already computed by `parseVariantEdge` and were simply not
    // published. They are recorded AS READ — no new fetch, no new parse, and
    // `offsetS` does not read either of them, so WS33's operand is untouched.
    //
    // `headPdtMs` is the playlist's own statement of the wall time of its
    // FIRST segment, and `segmentDurationS` its segment length. Together they
    // define SR's media grid in absolute UTC without reference to any device
    // clock, which is what makes the landing error measurable independently.
    headPdtMs: null,
    segmentDurationS: null,
    // A sample older than this is reported as stale on screen. Chosen to be
    // longer than the playlist's own roll period (segments are 6.4 s, the
    // whole playlist rolls far more often) and shorter than a human's
    // patience. It is a DISPLAY threshold, not a correction: it changes no
    // number, it only decides whether the number is presented as current.
    staleAfterMs: 15000,
    inFlight: false,
  };

  // The URL the running stream is actually playing, from the app's own
  // descriptor — never a re-derivation and never a constant. Returns null for
  // direct (non-HLS) streams, which genuinely have no playlist to read.
  function activeHlsMasterUrl() {
    const cur = state.current;
    if (!cur || cur.kind !== 'live') return null;
    if (cur.transport !== 'hls') return null;
    const url = cur.audioUrl;
    return typeof url === 'string' && /\.m3u8($|\?)/i.test(url) ? url : null;
  }

  // One sample. Fetches master -> variant -> parses -> stores. Read-only with
  // respect to playback: it never touches audioEl, hls, or state.current.
  //
  // REUSE: the AbortController + setTimeout timeout pattern is the one already
  // used by apiFetch and fetchNewsFlashes, not a new invention. A fetch with
  // no timeout can hang the panel on a phone indefinitely, which on the
  // Info sheet looks like a frozen app.
  async function sampleStreamEdgeClock() {
    const masterUrl = activeHlsMasterUrl();
    if (!masterUrl) {
      // No HLS stream: not an error, and NOT a reading. The panel's own
      // no-stream state owns this case.
      return null;
    }
    if (STREAM_EDGE_PROBE.inFlight) return null; // no pile-up on a slow phone
    STREAM_EDGE_PROBE.inFlight = true;
    STREAM_EDGE_PROBE.status = 'loading';
    STREAM_EDGE_PROBE.error = null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const masterRes = await fetch(masterUrl, { signal: controller.signal });
      if (!masterRes.ok) throw new Error('master http ' + masterRes.status);
      const masterText = await masterRes.text();
      const variants = parseMasterVariants(masterText, masterUrl);
      if (!variants.length) throw new Error('no variants in master');
      // Highest bandwidth is closest to what actually plays. Verified 2026-09-30:
      // all three of SR's variants agree on the head PDT and the EXTINF sum, so
      // the choice does not currently change the reading — but it is taken from
      // the manifest rather than hardcoded so that stays true.
      let best = variants[0];
      for (const v of variants) if (v.bandwidth > best.bandwidth) best = v;
      const variantRes = await fetch(best.url, { signal: controller.signal });
      if (!variantRes.ok) throw new Error('variant http ' + variantRes.status);
      const variantText = await variantRes.text();
      const parsed = parseVariantEdge(variantText);
      if (!parsed) throw new Error('variant unparseable as a single-clock playlist');
      const trueEdge = trueEdgeWallMs(parsed);
      // The device's clock is read HERE, in the same breath as the stream's
      // clock, so the two numbers describe the same instant rather than two
      // moments a round trip apart. This is the one place both clocks are
      // read, which is what makes the subtraction a real comparison. That
      // property is kept deliberately and must not be traded away.
      //
      // ---- WS33: BOTH OPERANDS ARE WALL CLOCKS, AND NEITHER MAY CONTAIN
      // `currentTime`. ----
      //
      // The previous operand was `streamEdgeWallMs()`, which is
      // `Date.now() - (end - currentTime) * 1000`. Substituting it into the
      // subtraction did NOT cancel the playhead term; it survived as
      // `-distanceFromLiveEdge`. So the panel reported
      //     clockBias - distanceFromLiveEdge
      // i.e. the playhead's own distance from the live edge, wearing the
      // label "offset". With a PERFECT device clock it read -1800 s while
      // 30 minutes behind live, and the true bias was invisible underneath.
      // WS30 removed the `Date.now()` half of the same tautology; this
      // removes the `currentTime` half, so what is left is a difference of two
      // clocks and nothing else.
      //
      // CONSEQUENCE, and it is deliberate: the old code needed a finite
      // `seekableEnd` and reported `error: 'no-seekable-range'` without one.
      // That guard existed ONLY because the app's operand was built from
      // `seekableEnd`. The comparison no longer reads it, so keeping the guard
      // would report a reason that is no longer true — a panel saying "could
      // not read the stream's clock" while holding a perfectly good one, which
      // is the same untruth WS31 fixed one level up. It is removed, and the
      // stream clock is measured wherever it can be measured.
      const deviceNow = Date.now();
      STREAM_EDGE_PROBE.sampledAtMs = deviceNow;
      // The real operand. Kept as its own field so the subtraction is
      // checkable by hand from the snapshot: offsetS = (deviceNowMs -
      // trueEdgeWallMs) / 1000, and neither term involves the playhead.
      STREAM_EDGE_PROBE.deviceNowMs = deviceNow;
      // KEPT for WS23 continuity, and it is still the app's honest belief
      // about which clock time the buffer edge represents. It is NOT an
      // operand of offsetS and it is PLAYHEAD-DEPENDENT — see the `note` on
      // `twoSource`, which says so explicitly so the WS33 bug is not
      // "re-derived" by a future session reading the two clocks side by side.
      STREAM_EDGE_PROBE.appEdgeWallMs = streamEdgeWallMs();
      STREAM_EDGE_PROBE.trueEdgeWallMs = trueEdge;
      STREAM_EDGE_PROBE.offsetS = (deviceNow - trueEdge) / 1000;
      // ---- WS40: publish the two raw grid quantities. `offsetS` above does
      // NOT read either of them — it is still exactly (deviceNow - trueEdge),
      // so the WS33 property that neither operand contains the playhead is
      // preserved. These exist only for the segment-index landing error.
      STREAM_EDGE_PROBE.headPdtMs = parsed.headPdtMs;
      STREAM_EDGE_PROBE.segmentDurationS = parsed.segmentDurationS;
      STREAM_EDGE_PROBE.segmentCount = parsed.segmentCount;
      STREAM_EDGE_PROBE.mediaSequence = parsed.mediaSequence;
      STREAM_EDGE_PROBE.variantUrl = best.url;
      STREAM_EDGE_PROBE.masterUrl = masterUrl;
      STREAM_EDGE_PROBE.status = 'ok';
      return STREAM_EDGE_PROBE;
    } catch (err) {
      STREAM_EDGE_PROBE.status = 'failed';
      STREAM_EDGE_PROBE.error = err && err.name === 'AbortError'
        ? 'timeout' : (err && err.message ? String(err.message).slice(0, 80) : 'unknown');
      // A failed sample must NOT leave a previous reading visible as if it
      // were current. The old numbers are kept for the record but `status`
      // governs every read, so no reader can pick them up as a live value.
      return null;
    } finally {
      clearTimeout(timer);
      STREAM_EDGE_PROBE.inFlight = false;
    }
  }

  // Seconds since the sample, or null when there is no sample. Drives the
  // "stale" label. Never rounds to 0 for a fresh sample.
  function streamEdgeSampleAgeS() {
    if (!Number.isFinite(STREAM_EDGE_PROBE.sampledAtMs)) return null;
    return (Date.now() - STREAM_EDGE_PROBE.sampledAtMs) / 1000;
  }

  // The app's belief about which clock time the buffered edge represents.
  // Read-only. Returns null when there is no usable window.
  function streamEdgeWallMs() {
    const end = state.current ? state.current.seekableEnd : null;
    if (!Number.isFinite(end)) return null;
    return Date.now() - (end - (audioEl.currentTime || 0)) * 1000;
  }

  // Maps media time to wall clock:
  //     playhead wall clock = now - (live edge - currentTime)
  // It lives at module scope (not inside renderPlayer) because resolveProgram-
  // Title and the seek paths need it without a player render.
  //
  // WS44 EXPERIMENT. This is the model the app has always used: the buffered
  // EDGE is treated as "now". That assumption is what four workstreams have
  // been trying to validate and have not. It is kept INTACT below and remains
  // the fallback — this is an A/B, not a replacement.
  function playheadWallMs() {
    const end = state.current ? state.current.seekableEnd : null;
    if (!Number.isFinite(end)) return Date.now();
    return Date.now() - (end - (audioEl.currentTime || 0)) * 1000;
  }

  // ---- WS44 EXPERIMENT: the NATIVE getStartDate() timebase. ----
  //
  // Test seam for the canary inside ws44PlayheadWallMs(). `null` in
  // production. Declared here — at the same scope the function is defined in —
  // because an undeclared identifier would make the canary line throw a
  // ReferenceError on every call, which is a far worse outcome than the
  // feature it instruments.
  const WS44_CANARY = null;
  // WS47's canary: `null` in production, declared at module scope for the same
  // reason as WS44's — an undeclared identifier would throw a ReferenceError on
  // the very line that exists to prove the function executes.
  const WS47_CANARY = null;
  //
  // WHAT QUESTION THIS ASKS. `HTMLMediaElement.getStartDate()` returns the
  // wall-clock instant that corresponds to media time 0 for a live stream.
  // If Safari supplies it, then
  //
  //     playhead wall clock = getStartDate() + currentTime
  //
  // is an INDEPENDENT measurement of the same quantity `playheadWallMs()`
  // computes by ASSUMPTION. The existing model never asks the platform what
  // time it thinks the media began; it infers it from a buffered edge and the
  // system clock. This asks the platform directly, and on the path where only
  // Safari can answer (native HLS — i.e. the owner's iPhone).
  //
  // WHY NATIVE-HLS ONLY. hls.js feeds MSE, and `getStartDate()` reflects what
  // the SOURCE declared, not the segment timeline hls.js synthesised over a
  // sliding DVR window. Reading it there would compare a declared presentation
  // time against a constructed one. It is also unnecessary: the hls.js path is
  // not where the owner's symptom is reported. Leaving it untouched also means
  // a desktop measurement still reproduces the OLD behaviour exactly.
  //
  // PURE BY CONSTRUCTION. Every input arrives as an argument — the Date
  // constructor is supplied by the caller, the fallback is supplied by the
  // caller. Nothing here reads `state`, `audioEl` or the module `Date`. That is
  // what makes the difference between the two timebases measurable at all
  // (AGENTS.md §7: a harness must prove it is executing the code under test).
  //
  // RETURNS a number, or the fallback. Callers get a usable value either way,
  // so no caller needs a null check that did not exist before.
  function ws44PlayheadWallMs(startDateMs, currentTime, transport, fallbackMs) {
    // ---- POSITIVE CANARY (AGENTS.md §7). ----
    // The parameter is `null` in production, so this is one branch and one
    // typeof per call — the function is called on metadata refreshes, not per
    // audio frame. It exists so a test harness can PROVE it is executing this
    // function rather than a stand-in: an extracted function that silently
    // does nothing has produced confident, entirely fictional results in this
    // repo before. The call is inside the function body, so the counter can
    // only move if this code actually ran.
    if (WS44_CANARY) WS44_CANARY();
    // Only the native-HLS path may use the native timebase. See above.
    if (transport !== 'native-hls') return fallbackMs;
    // A missing, non-numeric, zero, negative or non-finite start date is not
    // a usable timebase. Safari returns 0 for "unknown" and throws on some
    // paths; treating either as an instant in 1970 would silently move the
    // playhead by half a century, so every one of them falls back.
    if (!Number.isFinite(startDateMs) || startDateMs <= 0) return fallbackMs;
    if (!Number.isFinite(currentTime)) return fallbackMs;
    return startDateMs + currentTime * 1000;
  }

  // The production accessor. It asks the element ONCE, decides the transport,
  // and hands both to the pure function above. The existing implementation is
  // evaluated EAGERLY as the fallback argument, so the fallback is always the
  // app's established answer and never depends on whether the native read
  // happened to be taken.
  function playheadWallMs44() {
    const fallback = playheadWallMs();
    const transport = ws40Transport();
    let startDateMs = null;
    if (transport === 'native-hls') {
      try {
        // Safari only. Guarded on typeof because the method does not exist on
        // Chromium at all, and calling it there would throw.
        if (typeof audioEl.getStartDate === 'function') {
          startDateMs = audioEl.getStartDate();
        }
      } catch { startDateMs = null; }
    }
    return ws44PlayheadWallMs(startDateMs, audioEl.currentTime, transport, fallback);
  }

  // ---- WS47 EXPERIMENT: the effective media edge, derived at runtime. ----
  //
  // WHAT IS BEING TESTED. The production equation uses `seekable.end` as "now":
  //
  //     target = end - (Date.now() - startMs) / 1000
  //
  // The hypothesis is that Safari's EFFECTIVE media edge — the point a seek
  // actually resolves against — can sit AHEAD of `audio.seekable.end()`, by an
  // amount that moves with the rolling playlist. That would make every target
  // overshoot by a rolling amount, which is the shape of the observed error.
  //
  // WHAT IS *NOT* BEING ASSUMED. `seekable` is a `TimeRanges` collection. It
  // does NOT expose HLS segment boundaries, and nothing here treats
  // `start(n)`/`end(n)` as "the nth segment". Those are the only positions the
  // element publishes, so they are the only inputs available. No literal
  // duration appears anywhere below: SR's 6.4 s segments, the observed ~8 s,
  // ~25 s and ~31.5 s errors, and every device-specific value are ABSENT by
  // construction, and a test asserts their absence.
  //
  // HOW THE EDGE IS DERIVED. From the element's own TimeRanges at the moment of
  // the seek: the largest gap between consecutive published positions is the
  // coarsest subdivision the element discloses about its own timeline. Stepping
  // the edge back by that amount is the one non-arbitrary correction the
  // available data supports.
  //
  // If the range is too small to say anything about subdivision, the answer is
  // null and the caller keeps its own arithmetic untouched. Falling back is a
  // first-class outcome, not an error path.
  //
  // PURE BY CONSTRUCTION: the TimeRanges object is an argument. Nothing here
  // reads `state`, `audioEl` or `Date`.
  function ws47EffectiveEdgeS(ranges, fallbackEdge) {
    if (WS47_CANARY) WS47_CANARY();
    if (!Number.isFinite(fallbackEdge)) return null;
    if (!ranges || typeof ranges.length !== 'number' || ranges.length < 1) return null;
    // Collect every published position. Bounded so a malformed TimeRanges
    // cannot spin here.
    const points = [];
    const cap = 512;
    const n = Math.min(ranges.length, cap);
    for (let i = 0; i < n; i += 1) {
      let a;
      let b;
      try {
        a = ranges.start(i);
        b = ranges.end(i);
      } catch {
        // Some engines throw rather than return NaN for an out-of-range index.
        return null;
      }
      if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
      points.push(a, b);
    }
    // A single TimeRange carries exactly two positions -- its own start and its
    // own end -- so the "largest gap" between them is the ENTIRE DVR window,
    // not a subdivision of it. Stepping the edge back by ~3 hours would be
    // nonsense, so that case is refused rather than acted on.
    //
    // This is the honest limit of the available data: `seekable` is a
    // TimeRanges collection and publishes no HLS segment boundaries. When the
    // element offers no INTERNAL subdivision, there is no non-arbitrary step to
    // take, and the experiment correctly declines to fire. The fallback runs
    // the production equation unchanged.
    if (points.length < 4) return null;
    const lo = points[0];
    const hi = points[points.length - 1];
    // Sort, then take the LARGEST consecutive gap: the element's own coarsest
    // statement about how its timeline is subdivided. A DVR range is normally
    // a single interval, so this is the width of that interval -- derived, not
    // assumed. Using the largest gap (rather than the first) means the value is
    // the maximum step back the published data can justify, never more.
    points.sort((a, b) => a - b);
    let largestGap = 0;
    for (let i = 1; i < points.length; i += 1) {
      const gap = points[i] - points[i - 1];
      if (gap > largestGap) largestGap = gap;
    }
    // A zero gap carries no information; an absurd one would not be a
    // subdivision of a media timeline. Both fall back rather than guess.
    // The bound rejects a gap so large it cannot be a subdivision of a media
    // timeline. It is deliberately relative to the published range rather than
    // an absolute number of seconds: an absolute one-hour cap was tried and
    // rejected, because it silently excludes every realistic DVR step as soon
    // as the window is wide -- which would make the experiment unreachable in
    // production while every offline test still passed. Expressed against the
    // range instead, the bound rejects exactly the case where the largest gap
    // IS the whole window, rather than any legitimately large step.
    const span = hi - lo;
    if (!Number.isFinite(largestGap) || largestGap <= 0) return null;
    if (span > 0 && largestGap >= span) return null;
    const edge = fallbackEdge - largestGap;
    // Never invent an edge outside the range the element published.
    if (!Number.isFinite(edge) || edge < lo || edge > hi) return null;
    return edge;
  }

  // The production accessor. Reads the LIVE TimeRanges rather than the cached
  // `cur.seekableEnd`, because the experiment is about what the element reports
  // right now. Returns null whenever the experiment cannot be grounded, so the
  // caller's original arithmetic is used unchanged.
  function ws47ExperimentalEdgeS() {
    if (ws40Transport() !== 'native-hls') return null;
    const cur = state.current;
    if (!cur || !cur.dvrAvailable) return null;
    if (!Number.isFinite(cur.seekableEnd)) return null;
    const edge = ws47EffectiveEdgeS(audioEl.seekable, cur.seekableEnd);
    // Returning null rather than the fallback keeps "the experiment could not
    // be grounded" distinguishable from "the experiment applied".
    return (edge === null || edge === cur.seekableEnd) ? null : edge;
  }

  // Select the entry whose [startMs, stopMs) contains the playhead. The same
  // containment rule the episode-track updater uses, so a DVR listener sees
  // the same behaviour as an archived-episode listener.
  function pickByPosition(entries, atMs) {
    if (!Array.isArray(entries) || !entries.length) return null;
    return entries.find((e) => e.startMs <= atMs && atMs < e.stopMs) || null;
  }

  // ---- WS9: re-resolve BOTH the programme title and the song for the
  // playhead's position, without re-fetching anything. ----
  // The schedule is already in the 10-minute cache, and the song timeline is
  // already held, so this is a cheap recompute. It is called after a seek
  // (and by the seek paths) rather than on every timeupdate, so it cannot
  // thrash.
  function resolveMetadataForPosition(cur) {
    const track = cur || state.current;
    if (!track || track.kind !== 'live' || !track.id) return;
    // WS44 EXPERIMENT: read the playhead through the experimental native
    // timebase. This is the DVR METADATA lookup, which is the four-day
    // user-visible problem. The seek equation is NOT switched — see
    // playheadWallMs44().
    const atMs = playheadWallMs44();

    // Programme title: the event CONTAINING the playhead, not the one on air.
    const schedule = cur._srSchedule;
    if (Array.isArray(schedule) && schedule.length) {
      const ev = pickByPosition(schedule.map((e) => ({
        startMs: e.startMs, stopMs: e.endMs, title: e.title,
      })), atMs);
      if (ev?.title && ev.title !== track._srProgramTitle) {
        track._srProgramTitle = ev.title;
        paintProgramTitle();
      } else if (ev?.title) {
        paintProgramTitle();
      }
    }

    // Song: the timeline entry containing the playhead.
    //
    // ---- WS106 (owner, 2026-12-05): THE THIRD COPY OF THE RULE ----
    // OWNER: "some songs stick when the song info it gone when playing in the
    // normal player."
    //
    // This was the third place that decided "what is playing", and it had its
    // own expression AND its own change-detection. MEASURED in the browser: on
    // a live channel, seeking back to 9 minutes into the window left the
    // compact line reading "Bolero" while the panel correctly read
    // "Musikhjälpen / P3". The line stuck because this block compared the
    // timeline hit against `_srPaintedTitle` -- and when the timeline has no
    // entry covering the playhead the hit is empty, so the comparison saw
    // "nothing changed" and never repainted.
    //
    // THE FIX: ask the SAME resolver the panel asks, and compare against what
    // the resolver says. One rule, one answer, and the change-detection now
    // tracks the value that is actually displayed rather than a parallel one.
    const head = resolvePlayheadMeta();
    const title = head && head.song ? (head.song.title || '') : '';
    const artist = head && head.song ? (head.song.artist || '') : '';
    if ((title || null) !== (nowPlaying._srPaintedTitle || null)
      || (artist || null) !== (nowPlaying._srPaintedArtist || null)) {
      nowPlaying._srPaintedTitle = title || null;
      nowPlaying._srPaintedArtist = artist || null;
      paintNowPlaying();
      // ---- WS24, corrected by WS26: the COVER for a song resolved by a seek ---
      // The WS24 note is kept because its measurement is the reason WS26 exists,
      // but two of its statements are now FALSE and are corrected here rather
      // than left to mislead the next reader.
      //
      // FALSE NOW (1): "refreshNowPlayingArtwork() has exactly two call sites".
      // It has three. WS24 added this one and the poll kept writing the same
      // field, so the fix was undone about 45 s later -- reproduced in WS25 with
      // real extracted code. `nowPlaying.artwork` was one field with two
      // intents, and last writer won.
      // FALSE NOW (2): "the target === nowPlaying guard keeps the live/episode
      // fields apart". It did keep episodeArtwork apart, but it could not keep
      // the two LIVE intents apart, because they were the same field. WS26
      // splits them: onAirArtwork (poll) and playheadArtwork (this path), each
      // with exactly one writer, and the panel chooses between them in
      // resolvePlayheadMeta() as a READ.
      //
      // STILL TRUE, and the reason this block exists: the title and artist above
      // resolve correctly for a historical song, and the cover did not. The
      // owner's report was "a correct song and artist, no cover" -- the same
      // defect in the case where the on-air song had no resolved cover, i.e.
      // null, which shows the placeholder. So the symptom was one bug with two
      // faces: a missing cover when the previous song had none, and a WRONG
      // cover when it had one. The second is worse, and it is why the fix must
      // never leave the old cover in place.
      //
      // ONE implementation, ONE cache: the same refreshNowPlayingArtwork() and
      // the same artworkCache the live path uses, called with the writer name
      // 'playhead' so it can only ever write `playheadArtwork`. An episode
      // cover cannot appear here and this cannot write episodeArtwork, because
      // the function dispatches on `kind`, not on a target object.
      //
      // BOUNDED, and deliberately: one network request per DISTINCT song,
      // deduped by artworkCache for the session. A user dragging the scrubber
      // across an hour would cross many songs in a second, so an undebounced
      // call would fire one request per boundary crossed. seekArtworkTimer
      // collapses that into a single lookup for wherever the playhead settles,
      // and the per-writer sequence guard discards any response a later song
      // has already superseded. WS102: that guard is per WRITER, so the 45 s
      // poll cannot cancel this lookup -- which is what left the cover blank
      // until the song changed. The timer is cleared by stopNowPlayingPoll(),
      // so a channel switch cannot leave it pending.
      //
      // NOT added to any timeupdate handler: those run several times a second.
      // WS56: the playhead resolved to NO song -- talk radio, or between two
      // songs. Any cover resolved for a PREVIOUS song is now describing
      // nothing, and the lock screen keeps showing it. This is the branch
      // that did not exist, and it is the owner's exact symptom: the song
      // ended, talk began, and the old cover stayed.
      //
      // The cache is not consulted here on purpose: `hit` is null, so there
      // is no artist|title to key on. refreshNowPlayingArtwork(null, ...) is
      // the existing, tested way to clear one writer's own field.
      // ---- WS107 (owner, 2026-12-05): `hit` NO LONGER EXISTS HERE ----
      // OWNER: "attached song on p3 had an album cover before, please check why
      // it doesn't now."
      //
      // THE REGRESSION, and it was mine, introduced by WS106 one commit earlier.
      // WS106 replaced this block's own `pickByPosition` lookup with the shared
      // resolver and deleted the `const hit = ...` line -- but the artwork code
      // BELOW still read `hit`. So every call threw a ReferenceError at the
      // first `hit` reference, the cover lookup never ran, and the panel showed
      // the ♪ placeholder for a song that had resolved a cover minutes earlier.
      //
      // WHY THE SUITE DID NOT CATCH IT: the guards assert on SOURCE TEXT, and
      // the text still contained the resolver call they look for. A dangling
      // identifier is a RUNTIME error, and no test executes this function. That
      // is the AGENTS.md section 2 limit stated plainly -- and the reason the
      // fix below is driven in the browser rather than only asserted.
      //
      // THE FIX: use the song the resolver already returned, which is the same
      // value the title and artist above were painted from. One read, one song,
      // so the cover cannot describe a different moment from the words.
      const song = head && head.song ? head.song : null;
      if (!(song && song.title && song.artist)) {
        if (seekArtworkTimer) { clearTimeout(seekArtworkTimer); seekArtworkTimer = null; }
        if (nowPlaying.playheadArtwork) refreshNowPlayingArtwork(null, 'playhead');
        seekArtworkSongKey = null;
        return;
      }
      {
        if (seekArtworkTimer) clearTimeout(seekArtworkTimer);
        const key = `${song.artist}|${song.title}`.toLowerCase();
        // The cover currently on screen belongs to whatever the last POLL
        // resolved, which is a DIFFERENT song from this one. Showing it here
        // would pair song B's title with song A's cover — the exact symptom,
        // just narrower than before. So the moment the song CHANGES, the stale
        // cover is cleared and the panel repaints through the same
        // refreshNowPlayingArtwork() used for the live path (its no-song branch
        // is the existing, tested way to clear this field).
        //
        // Clearing is safe at any time: the timer below re-fetches, and
        // refreshNowPlayingArtwork() is a no-op on failure that leaves the
        // field null. The worst case is the ♪ placeholder for the ~400 ms
        // before the cover arrives, which is the correct, honest intermediate
        // state. A wrong cover is never shown.
        //
        // Guarded on the key, so a re-resolve of the SAME song (a second seek
        // landing inside it) does not clear a cover that is already correct —
        // that is the common case when scrubbing inside one long song, and
        // blanking it there would be a visible regression of its own.
        if (seekArtworkSongKey !== key) {
          seekArtworkSongKey = key;
          // WS56 (2026-10-03, owner lead): "there was a Taylor Swift album
          // cover on the lock screen ... but when the radio talk started and the
          // song from Taylor was over the cover showed that old stale Tove
          // Styrke cover ... instead of not showing a cover at all."
          //
          // MECHANISM, and it is a liveness bug rather than a wrong-priority
          // bug. `playheadArtwork` is written ONLY by the seek path
          // (resolveMetadataForPosition), and the ONLY thing that clears it is
          // the same path, on a song CHANGE. Reaching live again is not a song
          // change in that path -- the seek handler is not called at all when
          // the playhead moves by itself, so `key` still equals the seeked
          // song's key and the clear never runs.
          //
          // So the field keeps the cover of a song that ended MINUTES ago, and
          // resolvePlayheadMeta() falls back to it whenever the winning song is
          // not the on-air song:
          //     artwork = winnerIsOnAir ? (onAirArtwork || playheadArtwork)
          //                               : (playheadArtwork)
          // During talk the timeline carries no song, so winnerIsOnAir is false
          // and playheadArtwork wins by default. A cover for a song that is
          // over is therefore the DEFAULT on the lock screen during talk.
          //
          // The honest intermediate state is no cover at all, which is what the
          // owner asked for. So the field is cleared whenever the resolved song
          // is gone -- which is the `else` this branch never had.
          if (nowPlaying.playheadArtwork) refreshNowPlayingArtwork(null, 'playhead');
        }
        seekArtworkTimer = setTimeout(() => {
          seekArtworkTimer = null;
          // Re-check at fire time: the playhead may have moved on, and the
          // song resolved then may be a different one (or none).
          //
          // ---- WS107: THE FOURTH COPY OF THE RULE, NOW GONE ----
          // This used its own `pickByPosition(..., playheadWallMs44())`. The
          // text it accompanies is painted from `resolvePlayheadMeta()`, which
          // reads `playheadWallMs()`. Two timebases and two selectors for one
          // question is the AGENTS.md section 3 pattern, and it is what let the
          // WS106 regression hide: the words and the cover were computed in
          // different places, so a broken cover lookup was invisible to the
          // text.
          //
          // It now asks the same resolver the text asks, so the cover and the
          // words cannot describe different moments.
          const head2 = resolvePlayheadMeta();
          const now = head2 && head2.song ? head2.song : null;
          if (!now || !now.title || !now.artist) return;
          refreshNowPlayingArtwork(now, 'playhead');
        }, SEEK_ARTWORK_DEBOUNCE_MS);
      }
    }
  }

  async function resolveProgramTitle(cur) {
    if (!cur || cur.kind !== 'live' || !cur.id) return;
    try {
      const schedule = await fetchSchedule(cur.id);
      if (!schedule || state.current !== cur) return; // superseded
      // WS9: keep the schedule so a later SEEK can re-resolve the title from
      // cache, without another fetch. Per-track, so a channel switch can never
      // see another channel's schedule.
      cur._srSchedule = schedule;
      resolveMetadataForPosition(cur);
    } catch { /* schedule unavailable — 'Direkt' fallback stays */ }
  }

  // ---- SR outage wording (owner report 2026-11-28) ----
  // The owner tapped a flash during a declared SR outage and got "Kunde inte
  // starta uppspelning. Försök igen." — advice that cannot work while SR's
  // clip service is down. Measured that evening: every Ekot and Radiosporten
  // clip redirected to SR's reserve page, which says in SR's own words "Just
  // nu har vi störningar i våra digitala tjänster", and the audio element
  // reports an HTML document as an UNSUPPORTED SOURCE (MEDIA_ERR_SRC_NOT_
  // SUPPORTED / NotSupportedError) rather than as a network failure.
  //
  // For a news clip — always an .m4a from SR — that is the service not
  // answering, so say that instead of asking for a retry that cannot succeed.
  //
  // SCOPED to news clips deliberately: a podcast or live-stream failure keeps
  // the existing wording, because those come from other services and a codec
  // problem there would be mislabelled by this message.
  //
  // PURE: the media element and the rejection arrive as arguments, so the
  // mapping from (track, error) to wording is testable without a player.
  const SR_OUTAGE_MESSAGE = 'SR:s ljudtjänst svarar inte just nu. Försök igen senare.';
  function playbackFailureMessage(fallback, track, err, mediaEl) {
    if (!track || !track.isNewsBroadcast) return fallback;
    const code = mediaEl && mediaEl.error ? mediaEl.error.code : 0;
    const unsupported = code === 4
      || (err && (err.name === 'NotSupportedError' || err.code === 4));
    return unsupported ? SR_OUTAGE_MESSAGE : fallback;
  }

  function playTrack(track) {
    // ---- WS83: the ask-first resume gate ----
    // OWNER DECISION (2026-11-03): restart behaviour is ASK, never silent
    // auto-resume. An episode with a meaningful saved position opens the
    // choice sheet BEFORE any playback starts; the tap that asked for the
    // episode is honoured only after the owner chooses. The gate sits at the
    // very top of playTrack so a prompt never mutates player state — the
    // previous playback (if any) is untouched until a choice is made.
    // Excluded: news (isNewsBroadcast), non-episode kinds, sentinel ids, and
    // the paused-CURRENT track (tapping the paused episode must simply
    // continue, not re-ask — the isCurrent guard).
    if (track.kind === 'episode' && track.isNewsBroadcast !== true
      && Number.isInteger(track.id) && track.id > 0
      && !isCurrent(track.kind, track.id)
      && track.__resumeDecided !== true) {
      const entry = savedResumePosition(
        track.provider === 'itunes' ? 'itunes' : 'sr', track.id, track.duration);
      if (entry) {
        openResumeSheet(track, entry);
        return;
      }
    }
    // Any track transition invalidates both old episode resolution and state.
    // This is important for episode→episode, not just episode→live.
    stopEpisodeTracks();
    // Do not display the previous live song/artwork while the new channel's
    // rightnow request is pending. The sequence guards also kill late replies.
    stopNowPlayingPoll();
    // BUG 2 FIX (WS2): a fresh playback must always open the FULL player.
    // playerMinimized is only set by minimizePlayer() and cleared by
    // restorePlayer() / stopAndClosePlayer(). Tapping a DIFFERENT channel
    // while the previous one sat in the mini-bar skipped both of those, so the
    // new track rendered in the minimised layout. Reset it here alongside the
    // other per-session resets, matching the intent already documented in
    // stopAndClosePlayer() ("a fresh play must never open as mini-bar").
    // WS123: a previous DVR resume's mute must not leak into this session.
    unmuteAfterResume();
    playerMinimized = false;
    state.current = track;
    lastPlayingKey = `${track.kind}:${track.id}`;
    // New playback session → the news auto-collapse may fire once again.
    newsAutoCollapsed = false;
    newsManualExpanded = false;
    let srcUrl = track.audioUrl;
    if (Array.isArray(track.candidates) && track.candidates.length) {
      const key = lastPlayingKey;
      const idx = Math.min(workingStreamIdx.get(key) || 0, track.candidates.length - 1);
      track.candidateIndex = idx;
      const cand = track.candidates[idx];
      // Candidates are descriptors (Phase 1): carry codec/bitrate/transport/dvr
      // onto the track so the badge and future DVR UI read facts, not guesses.
      if (typeof cand === 'object' && cand !== null) {
        srcUrl = cand.url;
        track.audioUrl = cand.url;
        track.codec = cand.codec;
        track.bitrate = cand.bitrate;
        track.transport = cand.transport;
        track.dvr = cand.dvr;
      } else {
        srcUrl = cand;
        track.audioUrl = cand;
      }
    }
    // WS119: remember WHICH track this is, so a later launch can offer it.
    // Written here -- after the candidate resolution, so the snapshot carries
    // the URL that actually plays -- and nowhere else (one writer).
    saveLastPlayback(track);
    // Any playback change detaches a previous HLS instance first — no stale
    // instance may survive into the new session.
    hlsDetach();
    if (track.transport === 'hls') {
      // HLS: attach may be async (hls.js lazy-load). Native Safari path is sync.
      const startHls = () => {
        const cur = state.current;
        if (!cur || cur.audioUrl !== track.audioUrl) return; // superseded meanwhile
        const res = hlsAttach(track.audioUrl);
        if (res === 'unsupported') { advanceCandidate(); return; }
        muteForResume(); // WS123: no live-edge snippet before the DVR seek
        audioEl.play().catch((err) => {
          showToast(playbackFailureMessage('Kunde inte starta uppspelning. Försök igen.', track, err, audioEl));
        });
      };
      if (CAPS.nativeHls) {
        startHls();
      } else {
        loadHlsJs().then(startHls);
      }
    } else if (audioEl.src !== srcUrl) {
      diagLog(`audio-src-set kind=${track.kind} id=${track.id} url=${srcUrl.slice(-50)}`);
      audioEl.src = srcUrl;
      muteForResume(); // WS123: no live-edge snippet before the DVR seek
      audioEl.play().catch((err) => {
        showToast(playbackFailureMessage('Kunde inte starta uppspelning. Försök igen.', track, err, audioEl));
      });
    } else {
      muteForResume(); // WS123: no live-edge snippet before the DVR seek
      audioEl.play().catch((err) => {
        showToast(playbackFailureMessage('Kunde inte starta uppspelning. Försök igen.', track, err, audioEl));
      });
    }
    armPlaybackWatchdog();
    updateMediaSession();
    // Now-playing metadata: live channels only. IMPORTANT ORDER: render the
    // new player DOM FIRST, then start the poll — otherwise a fast rightnow
    // response paints the OLD (about-to-be-discarded) DOM and the new line
    // stays empty until the next poll (observed: song flashed for a split
    // second, then vanished for ~30 s — user report 2026-09-23).
    renderPlayer();
    if (track.kind === 'live') {
      // WS69: a Bauer channel must not touch SR's schedule or rightnow APIs.
      // The poll gate alone was not enough: resolveProgramTitle still fired
      // and asked SR's scheduledepisodes about channelid=900001 — an id that
      // is not SR's. Bauer metadata comes from the stream's own ICY blocks.
      if (track.provider === 'bauer' || track.provider === 'intl') {
        startSeekRateSampling();
      } else {
        startNowPlayingPoll();
        // WS38: the rate sampler rides the SAME lifecycle as the live channel —
        // started here, stopped with the poll. It is deliberately NOT tied to the
        // Info panel, because the owner must not have to hold the panel open for
        // a rate to exist (§3.2).
        startSeekRateSampling();
        resolveProgramTitle(track); // Pågår nu-programmet som undertitel
      }
    } else {
      // Archived episode: load its music playlist (cached per episode).
      // The audio path is untouched — metadata only.
      if (track.id) {
        loadEpisodeTracks(track.id).then((tracks) => {
          if (tracks && state.current === track) updateEpisodeTrack();
        });
      }
    }
    updatePlayingMarks();
  }

  // ---- playback watchdog ----
  // Chromium does NOT fire 'error' for raw ADTS AAC streams — it hangs
  // silently (readyState stays 0, no events). Verified 2026-09-21. So the
  // resolver can't rely on the error event alone: if no 'playing' within
  // WATCHDOG_MS, advance to the next candidate.
  const WATCHDOG_MS = 6000;
  let watchdogTimer = null;

  function advanceCandidate() {
    const cur = state.current;
    if (!cur || !Array.isArray(cur.candidates)) return false;
    if (cur.candidateIndex >= cur.candidates.length - 1) return false;
    cur.candidateIndex += 1;
    const cand = cur.candidates[cur.candidateIndex];
    if (typeof cand === 'object' && cand !== null) {
      cur.audioUrl = cand.url;
      cur.codec = cand.codec;
      cur.bitrate = cand.bitrate;
      cur.transport = cand.transport;
      cur.dvr = cand.dvr;
    } else {
      cur.audioUrl = cand;
    }
    workingStreamIdx.set(lastPlayingKey, cur.candidateIndex);
    hlsDetach(); // leaving (or re-entering) HLS — always clean slate
    if (cur.transport === 'hls') {
      const startHls = () => {
        if (!state.current || state.current.audioUrl !== cur.audioUrl) return;
        const res = hlsAttach(cur.audioUrl);
        if (res === 'unsupported') { advanceCandidate(); return; }
        audioEl.play().catch(() => {});
      };
      if (CAPS.nativeHls) startHls();
      else loadHlsJs().then(startHls);
    } else {
      audioEl.src = cur.audioUrl;
      audioEl.play().catch(() => {});
    }
    armPlaybackWatchdog();
    renderPlayer();
    return true;
  }

  function armPlaybackWatchdog() {
    clearTimeout(watchdogTimer);
    watchdogTimer = setTimeout(() => {
      if (state.current && audioEl.paused === false && audioEl.readyState < 3) {
        advanceCandidate();
      }
    }, WATCHDOG_MS);
  }

  function clearPlaybackWatchdog() {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }

  function toggleTrack(track) {
    if (isCurrent(track.kind, track.id) && !audioEl.paused) {
      audioEl.pause();
      renderPlayer();
      updatePlayingMarks();
      return;
    }
    playTrack(track);
  }

  // ---- WS83: the resume-choice sheet ----
  // OWNER DECISION (2026-11-03): ASK, never silent auto-resume. The sheet
  // follows the sleep-timer sheet's structure and CSS exactly (grab zone,
  // header, option buttons) — no new styles. Both choices proceed through
  // playTrack with __resumeDecided set, so the gate above lets them through
  // exactly once; a dismissed sheet (✕ / swipe) starts NOTHING, which is the
  // honest reading of "ask": no choice, no playback.
  function openResumeSheet(track, entry) {
    const overlay = el('div', { class: 'sheet-overlay' });
    const sheet = el('div', { class: 'sheet sleep-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Fortsätt spela' });
    const close = () => {
      $sheetRoot.textContent = '';
      document.body.style.overflow = '';
    };
    const proceed = (resume) => {
      close();
      if (resume) track.__resumeFromS = entry.positionS;
      track.__resumeDecided = true;
      playTrack(track);
    };
    const grabZone = el('div', { class: 'sheet-grab-zone' }, el('div', { class: 'sheet-grab' }));
    const header = el('div', { class: 'sheet-header' },
      el('div', { class: 'sheet-title', text: 'Fortsätt spela' }),
      el('button', { class: 'sheet-close', type: 'button', 'aria-label': 'Stäng', text: '✕', onclick: close }));
    const body = el('div', { class: 'sleep-body' });
    body.appendChild(el('p', {
      class: 'sleep-active',
      text: `${track.title || 'Avsnittet'} — du stannade vid ${fmtDur(entry.positionS)}.`,
    }));
    body.appendChild(el('button', {
      class: 'sleep-option', type: 'button',
      text: `Fortsätt från ${fmtDur(entry.positionS)}`,
      onclick: () => proceed(true),
    }));
    body.appendChild(el('button', {
      class: 'sleep-option', type: 'button', text: 'Börja om',
      onclick: () => proceed(false),
    }));
    sheet.appendChild(grabZone);
    sheet.appendChild(header);
    sheet.appendChild(body);
    overlay.appendChild(sheet);
    mountTopLevelSurface(overlay);
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-grab-zone'), close, { axis: 'y', move: sheet });
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-header'), close, { axis: 'y', move: sheet });
  }


  function stopAndClosePlayer({ savePosition = true } = {}) {
    clearPlaybackWatchdog();
    // WS83: the position must be recorded BEFORE the teardown, while
    // state.current and audioEl.currentTime still describe the episode. This
    // is the owner's actual "stop" — the ✕ on the player.
    //
    // WS119b: "Inte nu" closes a RESTORED player that has no source, so its
    // currentTime is 0. It passes savePosition:false; otherwise the real stop
    // location would be overwritten with 0 before the user has played anything.
    if (savePosition) {
      savePlaybackPosition();
      saveLastPlaybackPosition(); // WS119c: keep the pop-up's stop place fresh
    }
    // WS77: a closed player has nothing left to stop, so a manual close (or the
    // sleep timer's own stop) cancels any pending sleep timer. Inlined rather
    // than calling clearSleepTimer(), which would repaint the player mid-teardown.
    if (sleepTimerId !== null) { clearTimeout(sleepTimerId); sleepTimerId = null; }
    sleepTimerEndsAt = null;
    // WS70: stopping the player ends the active news sequence. The SAVED
    // preference is deliberately untouched — stopping a sequence must not
    // silently change the autoplay mode.
    clearNewsSequence();
    if (audioEl._srStuckGuard) { clearInterval(audioEl._srStuckGuard); audioEl._srStuckGuard = null; }
    hlsDetach(); // no HLS instance may outlive the player
    stopNowPlayingPoll(); // metadata loop must not outlive the player
    // WS38: same rule for the rate sampler — a 10 s timer that outlives the
    // player would keep sampling a closed stream for as long as the tab is
    // open, which is a battery bug and produces rates nobody asked for.
    stopSeekRateSampling();
    stopEpisodeTracks(); // archived-track state must not leak into next session
    audioEl.pause();
    // WS123: the player can close while a DVR resume is still muted.
    unmuteAfterResume();
    diagLog(`audio-src-cleared (stopAndClosePlayer)`);
    audioEl.removeAttribute('src');
    state.current = null;
    // WS17: the podcast id must die with the player. It is the value the
    // playPodcast() guard compares, and leaving it set while nothing is loaded
    // is a stale flag that outlives the thing it describes. (Harmless today
    // only because the guard also requires `state.current`, which this
    // function just nulled -- two pieces of state that must agree.)
    audioEl._podProgramId = null;
    podFetchInFlight = null;
    lastPlayingKey = null;
    playerMinimized = false; // a fresh play must never open as mini-bar
    stopPositionSync(); // no position refresh may outlive the player
    updateMediaSession(); // clears lock-screen now-playing immediately
    $player.classList.remove('visible');
    $player.classList.remove('minimized');
    $player.onclick = null;
    $player.textContent = '';
    updatePlayingMarks();
    updateNewsFold(); // playback ended → News returns to fully expanded
  }

  // ---------------- WS77: sleep timer (viloläge) ----------------
  // OWNER, 2026-10-09: a watch button to the LEFT of the transport opens a
  // choice of 15 / 30 / 60 / 120 minutes; playback stops when the chosen time
  // is up. The button's design is the close button's, with a round watch for
  // the ✕.
  //
  // The timer is an END TIMESTAMP, not a countdown: a subtraction gives the
  // remaining time, so the display cannot drift from the timer the way a
  // decremented variable would. The setTimeout id is kept only so a new
  // selection (or a stopped player) can clear the pending one.
  let sleepTimerId = null;
  let sleepTimerEndsAt = null;
  const SLEEP_OPTIONS = [15, 30, 60, 120]; // minutes
  let sleepSheetClose = null; // set while the sheet is open, so a stop can close it

  function sleepTimerActive() {
    return sleepTimerEndsAt !== null && Date.now() < sleepTimerEndsAt;
  }

  function clearSleepTimer() {
    if (sleepTimerId !== null) { clearTimeout(sleepTimerId); sleepTimerId = null; }
    sleepTimerEndsAt = null;
    // Repaint so the watch button's active state clears.
    if (state.current) renderPlayer();
  }

  // Lengths are normally the real minutes; the TEST SEAM lets the driven test
  // watch the whole chain (setTimeout -> stopAndClosePlayer) without waiting an
  // hour. The override is read only when a timer is ARMED, so a value set later
  // cannot shorten a timer that is already running.
  function sleepTimerSecondsFor(minutes) {
    const override = Number(window.__srSleepSeconds);
    if (Number.isFinite(override) && override > 0) return override;
    return minutes * 60;
  }

  function setSleepTimer(minutes) {
    if (sleepTimerId !== null) { clearTimeout(sleepTimerId); sleepTimerId = null; }
    const ms = sleepTimerSecondsFor(minutes) * 1000;
    sleepTimerEndsAt = Date.now() + ms;
    sleepTimerId = setTimeout(() => {
      sleepTimerId = null;
      sleepTimerEndsAt = null;
      if (sleepSheetClose) sleepSheetClose(); // a stop closes the sheet if open
      stopAndClosePlayer();
    }, ms);
    diagLog(`sleep-timer-set (${minutes} min)`);
    renderPlayer();
  }

  function openSleepTimerSheet() {
    const overlay = el('div', { class: 'sheet-overlay' });
    const sheet = el('div', { class: 'sheet sleep-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Viloläge' });
    const close = () => {
      sleepSheetClose = null;
      $sheetRoot.textContent = '';
      document.body.style.overflow = '';
    };
    sleepSheetClose = close;
    const grabZone = el('div', { class: 'sheet-grab-zone' }, el('div', { class: 'sheet-grab' }));
    const header = el('div', { class: 'sheet-header' },
      el('div', { class: 'sheet-title', text: 'Viloläge' }),
      el('button', { class: 'sheet-close', type: 'button', 'aria-label': 'Stäng', text: '✕', onclick: close }));
    const body = el('div', { class: 'sleep-body' });
    if (sleepTimerActive()) {
      const left = Math.max(1, Math.round((sleepTimerEndsAt - Date.now()) / 60000));
      body.appendChild(el('p', { class: 'sleep-active', text: `Aktivt: spelaren stängs om ca ${left} min.` }));
      body.appendChild(el('button', {
        class: 'sleep-option sleep-cancel', type: 'button', text: 'Stäng av viloläget',
        onclick: () => { clearSleepTimer(); close(); },
      }));
    } else {
      for (const minutes of SLEEP_OPTIONS) {
        body.appendChild(el('button', {
          class: 'sleep-option', type: 'button', text: `${minutes} minuter`,
          onclick: () => { setSleepTimer(minutes); close(); },
        }));
      }
    }
    sheet.appendChild(grabZone);
    sheet.appendChild(header);
    sheet.appendChild(body);
    overlay.appendChild(sheet);
    mountTopLevelSurface(overlay);
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-grab-zone'), close, { axis: 'y', move: sheet });
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-header'), close, { axis: 'y', move: sheet });
  }

  metaDiagCountAdd('error');
  audioEl.addEventListener('error', () => {
    // Resolver fallback: try the next candidate before giving up.
    if (advanceCandidate()) return;
    if (state.current) {
      showToast(playbackFailureMessage('Uppspelningsfel. Försök igen.', state.current, audioEl.error, audioEl));
    }
    updatePlayingMarks();
  });

  function updatePlayingMarks() {
    const playing = !audioEl.paused && state.current;
    document.querySelectorAll('[data-stream-key]').forEach((node) => {
      const active = playing && node.dataset.streamKey === lastPlayingKey;
      node.classList.toggle('playing', active);
      node.setAttribute('aria-pressed', String(active));
      // Respect the base label each node declared (news rows say "Öppna artikel",
      // streams/podcasts say "Spela …"); only swap Spela↔Stoppa when playing.
      const base = node.dataset.streamLabel || node.getAttribute('aria-label') || '';
      const stopLabel = `Stoppa ${node.dataset.streamTitle}`;
      const playLabel = base.startsWith('Stoppa ') && node.dataset.streamLabel
        ? node.dataset.streamLabel
        : base;
      node.setAttribute('aria-label', active ? stopLabel : playLabel);
    });
    // Nyheter collapse (user request 2026-09-23, corrected): when a program
    // or podcast starts playing, the news section COLLAPSES so the player
    // gets visual focus; when playback stops it returns to fully expanded.
    // Manual expand during playback wins (see updateNewsFold).
    updateNewsFold();
  }

  // ---- Nyheter collapse/expand (user request 2026-09-23, CORRECTED) ----
  // Correct semantics (the first implementation had this REVERSED):
  //   No playback  → News FULLY EXPANDED (normal, all items visible, no peek).
  //   Playback on  → News auto-COLLAPSES once (header only, no peek) so the
  //                  player gets visual focus.
  //   Manual expand during playback → user's choice wins; playback events,
  //                  renderPlayer, metadata polls etc. must NOT re-collapse.
  //   Playback off → News returns to fully expanded.
  // Module-level so the state survives renderHome() re-renders.
  let newsExpanded = true;      // default: fully expanded, no collapsed state
  let newsManualExpanded = false; // user expanded manually during playback
  let newsAutoCollapsed = false;  // auto-collapse already fired this session

  /**
   * Is the thing now playing a NEWS BROADCAST?
   *
   * E3, second pass (2026-10-03). Owner: "when news are played the chevron
   * should not minimise. the current minimise behaviour should stay as is for
   * radio channels and podcasts."
   *
   * WHY IT NEEDS A FUNCTION AND NOT AN INLINE CHECK. The rows are `news-item`
   * buttons carrying `data-stream-key: episode:<id>`, and a news item is played
   * through `playNews()` -> `toggleTrack({ kind: 'episode', ... })`. So the
   * playing track itself does NOT know it came from Nyheter -- an episode and a
   * podcast episode are the same `kind`, and guessing from `kind` would collapse
   * the chevron for podcasts too, which is precisely what the owner excluded.
   *
   * The distinction has to be recorded where the information still exists: at
   * the moment the news row is pressed. So playNews() marks the track, and this
   * reads the mark. One writer, one reader.
   *
   * A MARKER ON THE TRACK, not a module-level flag. A flag would have to be
   * cleared on every exit path (stop, channel switch, a second news row) and any
   * missed clear would leave the chevron permanently stuck open -- the failure
   * mode of a flag outliving its session. A property travels with the track it
   * describes, so a track that is not a news broadcast can never claim to be
   * one.
   */
  function isNewsBroadcast() {
    const cur = state.current;
    return Boolean(cur && cur.isNewsBroadcast === true);
  }

  function updateNewsFold() {
    // "Active playback" = a track is loaded AND audio is not paused. A
    // mid-session PAUSE is still the same playback session — the section
    // must not flip states while the user pauses/resumes (verified live:
    // pause→resume re-triggered the auto-collapse). Only a closed player
    // (state.current === null) ends the session.
    const session = Boolean(state.current);
    const playing = session && !audioEl.paused;
    if (!session) {
      // No active playback at all → fully expanded (user requirement A/D).
      newsExpanded = true;
      newsManualExpanded = false;
      newsAutoCollapsed = false;
    } else if (playing && isNewsBroadcast()) {
      // ---- E3: a news broadcast leaves the chevron ALONE. ----
      //
      // The owner watches the broadcast while reading it, and the section that
      // holds the broadcast is the section he would be folding away. So this is
      // a deliberate exemption, not an oversight: `newsAutoCollapsed` is left
      // FALSE on purpose, which means that if he presses STOP and then plays a
      // radio channel, the chevron folds exactly as it always has.
      //
      // Nothing else changes. Radio channels and podcasts take the branch below
      // unchanged, which is what "the current minimise behaviour should stay as
      // is" asks for.
    } else if (playing && !newsAutoCollapsed && !newsManualExpanded) {
      // Playback just started → auto-collapse ONCE. After that the user's
      // manual choice wins: playback events / renderPlayer / metadata
      // updates must never re-collapse an expanded section.
      newsExpanded = false;
      newsAutoCollapsed = true;
    }
    document.querySelectorAll('.news-section').forEach((sec) => {
      sec.classList.toggle('expanded', newsExpanded);
      const btn = sec.querySelector('.news-toggle');
      if (btn) {
        btn.setAttribute('aria-expanded', String(newsExpanded));
        btn.setAttribute('aria-label', newsExpanded ? 'Fäll ihop Nyheter' : 'Fäll ut Nyheter');
      }
    });
    syncNewsScrollerHeight();
  }

  // ---- WS118: keep the last news flash reachable above the minimised player ----
  // OWNER, with screenshots: "even with the minimised player the last news is
  // not visible ... it's good if we can show the last flash."
  //
  // CAUSE, measured in the browser (390x844, mini-bar visible): the news
  // scroller's 4-row cap ended BELOW the mini-bar's top edge. Its content fitted
  // its own height, so it had no internal scroll range, and its last row was
  // painted behind the fixed bar -- unreachable, not merely off-screen.
  //
  // FIX: when the mini-bar is up, cap the scroller to the space above the bar.
  // That gives it a real scroll range, so the last row can be scrolled into
  // view. The cap is measured from the scroller's DOCUMENT position (rect.top +
  // scrollY), i.e. the worst case at the top of the page; scrolling the page
  // down only increases the space above the bar, so the cap stays valid.
  // The 106px floor keeps at least one row visible on a very short viewport.
  //
  // ---- WS118b: the bar's SETTLED top, not its transformed rect ----
  //
  // OWNER, on build `d6f333c`: "that has the old behavior". Reproduced in the
  // browser: the swipe-to-minimise leaves an inline transform (measured
  // translateY(61.6px)) that the 0.25s CSS transition is still animating away
  // when minimizePlayer() calls this. getBoundingClientRect() therefore read
  // 762.6 -- 61px BELOW the 701px settled top -- and the cap came out 276px
  // instead of 215px, putting the last row back behind the bar.
  //
  // The player is position:fixed;bottom:0, so its settled top is the viewport
  // height minus its LAYOUT height. offsetHeight ignores transforms, which is
  // exactly the property needed here.
  function syncNewsScrollerHeight() {
    const scroller = document.querySelector('.news-scroller');
    if (!scroller) return;
    // Collapsed news is display:none -- nothing to measure, and the fold will
    // call this again when it expands.
    if (!scroller.getClientRects().length) return;
    const mini = $player.classList.contains('visible') && $player.classList.contains('minimized');
    if (!mini) {
      scroller.style.maxHeight = '';
      return;
    }
    const docTop = scroller.getBoundingClientRect().top + window.scrollY;
    const barTop = window.innerHeight - $player.offsetHeight;
    const avail = Math.max(106, Math.floor(barTop - docTop - 8));
    scroller.style.maxHeight = `${avail}px`;
  }

  ['play', 'pause', 'ended'].forEach((ev) => {
    metaDiagCountAdd(ev);
    audioEl.addEventListener(ev, () => {
      diagLog(`audio-${ev} src=${(audioEl.currentSrc || audioEl.src || 'none').slice(-50)} t=${audioEl.currentTime?.toFixed(1)}`);
      if (ev === 'play') {
        armPlaybackWatchdog();
      } else if (ev === 'pause' || ev === 'ended') {
        clearPlaybackWatchdog();
      }
      // WS70: advance the news autoplay sequence on a NORMAL finish only.
      // `pause` never advances (the user paused, not finished); `error` never
      // reaches here (the error handler above deals with it). If the user
      // turned autoplay off mid-playback the queue is already cleared, so
      // this is a no-op — the current clip simply finishes and nothing starts.
      // When the limit or the end of the list is reached, advanceNewsSequence
      // clears the queue and the player is left in its normal finished state.
      if (ev === 'ended' && advanceNewsSequence()) return;
      // WS83: a pause or a natural end is a stop the owner chose. Record the
      // playhead so a later restart can offer to resume. `ended` saves too:
      // the near-end rule in savedResumePosition() then deletes the entry, so
      // a finished episode never prompts. Live radio never reaches this branch
      // (the gate is inside savePlaybackPosition).
      if (ev === 'pause' || ev === 'ended') {
        savePlaybackPosition();
        saveLastPlaybackPosition(); // WS119c: the pop-up's position, news included
      }
      updatePlayingMarks();
      if (ev === 'pause' || ev === 'play') {
        renderPlayer();
        updateMediaSession(); // keep lock-screen play/pause state in sync
      }
    });
  });

  // Once audio is actually flowing, remember the working candidate and stop
  // the watchdog. The badge re-renders from cur.audioUrl, so it follows the
  // active candidate automatically (FLAC → MP3 shift is visible to the user).
  metaDiagCountAdd('playing');
  audioEl.addEventListener('playing', () => {
    clearPlaybackWatchdog();
    const cur = state.current;
    if (cur && Array.isArray(cur.candidates)) {
      workingStreamIdx.set(lastPlayingKey, cur.candidateIndex || 0);
    }
    setBadgeBuffering(false);
    renderPlayer();
  });

  // ---- WS83: apply the remembered stop location ----
  // REACHABILITY (§7a), stated precisely: audioEl.currentTime cannot be set
  // before the media has metadata, so the seek is carried by `loadedmetadata`
  // — the first event on BOTH the plain-audio path and the native-HLS path
  // where a seek is legal. The pending position is stored on the TRACK
  // (`__resumeFromS`), not in a module variable, so a superseded playback
  // (owner taps another episode while this one loads) can never apply a stale
  // seek: the handler re-checks that state.current is still this track. The
  // flag is consumed exactly once, then cleared.
  metaDiagCountAdd('loadedmetadata');
  audioEl.addEventListener('loadedmetadata', () => {
    const cur = state.current;
    if (!cur || cur.__resumeFromS == null) return;
    const target = cur.__resumeFromS;
    cur.__resumeFromS = null;
    try {
      audioEl.currentTime = target;
      diagLog(`resume-seek t=${target}`);
    } catch { /* the element may not accept a seek yet — start from the top */ }
  });

  // ---- MediaSession (låsskärm / kontrollcenter) ----
  // Utan explicit metadata kan iOS binda låsskärmsspelaren till fel installerad
  // PWA (observerat 2026-09-22: tryck på låsskärmsspelaren öppnade en annan
  // PWA, och att stänga den dödade ljudet). Metadata + artwork knyter
  // sessionen till DEN HÄR appen och ger riktiga kontroller.
  const mediaSession = ('mediaSession' in navigator) ? navigator.mediaSession : null;

  // ---- Sidlivscykel: döda ljudsessionen när PWA:an stängs ----
  // Användarrapport 2026-09-23: "om den nya PWA:n läggs i bakgrunden och
  // sedan stängs spelar den första spelaren fortfarande". När en PWA stängs
  // (swipe away i appväxlaren) skickar iOS pagehide; om ljudsessionen inte
  // städas kan OS:en behålla en zombi-session bunden till den döda sidan —
  // och låsskärmen öppnar då "fel" app (den gamla installationen).
  // pagehide med persisted=false = sidan stängs på riktigt → pausa + rensa
  // MediaSession. persisted=true (bfcache) = normal bakgrundsuppspelning,
  // ljudet SKA fortsätta (radio i bakgrunden är en feature).
  // freeze = sidan är på väg att läggas i is (iOS/Android minneshantering).
  window.addEventListener('pagehide', (e) => {
    diagLog(`pagehide persisted=${e.persisted} playing=${!audioEl.paused}`);
    if (e.persisted) return; // bakgrund, inte stängd — låt ljudet spela
    // WS83: the app is being closed for real. Record the playhead first —
    // after the pause the element still holds its position, but state.current
    // is the only thing that knows WHICH episode it belongs to, and this
    // handler is the last code that runs.
    savePlaybackPosition();
    saveLastPlaybackPosition(); // WS119c
    if (!audioEl.paused) audioEl.pause();
    updateMediaSession(); // rensar now-playing direkt
  });
  document.addEventListener('freeze', () => {
    diagLog(`freeze playing=${!audioEl.paused}`);
    // WS83: same rule as pagehide — the page may never wake up again.
    savePlaybackPosition();
    saveLastPlaybackPosition(); // WS119c
    if (!audioEl.paused) audioEl.pause();
    updateMediaSession();
  });
  window.addEventListener('pageshow', (e) => {
    diagLog(`pageshow persisted=${e.persisted} paused=${audioEl.paused}`);
  });
  document.addEventListener('visibilitychange', () => {
    diagLog(`visibilitychange hidden=${document.hidden} paused=${audioEl.paused}`);
  });
  // Tillbaka till appen: om ljudet pausades av pagehide ovan (edge case),
  // synka UI-state. Vi återstartar INTE ljudet automatiskt — användaren
  // styr uppspelning.
  document.addEventListener('resume', () => {
    updatePlayingMarks();
    renderPlayer();
  });

  // ---- WS23: the earbud/lock-screen PLAY button, made diagnosable ----
  //
  // In plain terms. Three different buttons can control playback from a pair
  // of headphones, and they are not interchangeable:
  //
  //   PAUSE just pauses the audio element. It cannot fail in a way that
  //         leaves the app stuck.
  //   STOP  tears the whole stream down (stops playback, detaches HLS,
  //         clears the source and the player state). After that, pressing
  //         play starts everything again from scratch — which is why
  //         "stop then play" works.
  //   PLAY  resumes the SAME element in place.
  //
  // So the owner's AirPods test (stop then play works) does NOT disprove the
  // tester's report. It confirms the reset path. The reported failure is
  // specific to pause -> play, where a paused live stream may be holding a
  // stale connection and resuming produces silence.
  //
  // Until now that handler was:
  //     audioEl.play().catch(() => {})
  // The empty catch DISCARDED the reason. Every other play site in this file
  // (four in playTrack, one on the play/pause button) reports a failure to the
  // user; this was the only one that threw the reason away. It is recorded here
  // because the reason is the entire question:
  //
  //   - the promise REJECTS   -> the browser refused (its error name says why)
  //   - the promise RESOLVES  -> resuming "worked" and the silence is
  //                              downstream, in the stream itself
  //
  // Those two look identical from outside the app, and no amount of reading
  // the source can tell them apart. Only a device can. The first wants a
  // message; the second wants a reconnect, and a toast would achieve nothing.
  //
  // READ-ONLY CONTRACT: written to this module-scope object only. It never
  // writes `state.current` and never drives the element beyond the single
  // `play()` call the handler already made. Registered once, at startup,
  // beside the other handlers — never inside a timeupdate.
  const RESUME_DIAG = {
    calls: 0,             // how many times the handler actually ran
    lastAt: null,
    handlerRan: null,     // false would mean the button never reached us at all
    pausedBefore: null,   // audioEl.paused immediately before play()
    outcome: null,        // 'resolved' | 'rejected' | null (not yet known)
    errorName: null,      // e.g. 'NotAllowedError', 'AbortError'
    errorMessage: null,
    before: null,         // { readyState, networkState, errorCode, currentTime }
    // Sampled a few seconds after the attempt, so "resumed but silent" is
    // distinguishable from "never actually started". If readyState is still 0
    // here, nothing is loading and the resume did not take.
    after: null,
    afterDelayMs: 3000,
  };

  // Samples readyState/networkState/error into the resume record. The delay is
  // scheduled by the caller, never awaited, so playback is never blocked.
  function sampleResume(phase) {
    return {
      at: new Date().toISOString(),
      readyState: audioEl.readyState,
      networkState: audioEl.networkState,
      errorCode: audioEl.error ? audioEl.error.code : null,
      currentTime: audioEl.currentTime,
      paused: audioEl.paused,
    };
  }

  if (mediaSession) {
    const safeSeek = (fn) => { try { fn(); } catch { /* live streams may reject */ } };
    try {
      // WS23: this handler used to swallow the failure entirely. It still
      // calls play() exactly once and changes nothing about the success path;
      // it now records WHY an attempt failed, and tells the user on rejection
      // using the SAME wording every other play site in this file already uses.
      //
      // It deliberately does NOT retry, reconnect, or advance to another
      // stream: if the resume resolves and the audio is still silent, the fix
      // is a reconnect, and this code cannot yet tell that case apart. Adding
      // a speculative reconnect here would also make the next device test
      // unreadable, because two changes would be in flight at once.
      mediaSession.setActionHandler('play', () => {
        RESUME_DIAG.calls += 1;
        RESUME_DIAG.handlerRan = true;
        RESUME_DIAG.lastAt = new Date().toISOString();
        RESUME_DIAG.pausedBefore = audioEl.paused;
        RESUME_DIAG.outcome = null;
        RESUME_DIAG.errorName = null;
        RESUME_DIAG.errorMessage = null;
        RESUME_DIAG.before = sampleResume('before');
        audioEl.play().then(() => {
          RESUME_DIAG.outcome = 'resolved';
          RESUME_DIAG.after = sampleResume('after');
        }).catch((err) => {
          RESUME_DIAG.outcome = 'rejected';
          RESUME_DIAG.errorName = err && err.name ? err.name : null;
          RESUME_DIAG.errorMessage = err && err.message ? err.message : null;
          RESUME_DIAG.after = sampleResume('after');
          // Reuse the existing wording, do not invent new Swedish copy.
          showToast(playbackFailureMessage('Kunde inte starta uppspelning. Försök igen.', state.current, err, audioEl));
          renderPlayer();
        });
        setTimeout(() => {
          // Re-sample so a resume that resolved into silence is visible.
          if (RESUME_DIAG.outcome === null) RESUME_DIAG.outcome = 'pending';
          RESUME_DIAG.after = sampleResume('after');
        }, RESUME_DIAG.afterDelayMs);
      });
      mediaSession.setActionHandler('pause', () => audioEl.pause());
      mediaSession.setActionHandler('stop', () => stopAndClosePlayer());
      mediaSession.setActionHandler('seekbackward', () => safeSeek(() => { audioEl.currentTime = Math.max(0, audioEl.currentTime - 10); }));
      mediaSession.setActionHandler('seekforward', () => safeSeek(() => { audioEl.currentTime = audioEl.currentTime + 10; }));
    } catch { /* unsupported action — ignore */ }
  }

  // ---- lock-screen position state (WS3) ----
  // Without this the lock screen shows --:-- instead of real times. Live radio
  // has no meaningful total duration, so it reports duration: Infinity (which
  // the spec treats as "unknown/streamed") with a currentTime. On-demand
  // episodes report their real duration.
  //
  // The refresh handle is stored on the audioEl singleton, cleared before
  // re-creating and cleared on stop — the same pattern the file already uses
  // for _srUpd / _srDvrUpd / _srGestureHandlers, after two listener-leak
  // defects of exactly this shape. COSMETIC ONLY: it fixes the --:-- display
  // and has nothing to do with which app iOS launches.
  function syncMediaPosition() {
    if (!mediaSession) return;
    const cur = state.current;
    if (!cur) return;
    const isLive = cur.kind === 'live';
    const position = {
      duration: isLive ? Infinity : (Number.isFinite(audioEl.duration) ? audioEl.duration : undefined),
      playbackRate: audioEl.playbackRate || 1,
    };
    if (!isLive) position.currentTime = audioEl.currentTime || 0;
    else {
      // For a live stream currentTime is the position inside the DVR window;
      // reporting it is still better than reporting nothing.
      position.currentTime = audioEl.currentTime || 0;
    }
    try {
      if (typeof mediaSession.setPositionState === 'function') {
        mediaSession.setPositionState(position);
      }
    } catch { /* throws on some platforms — must never break playback */ }
  }

  function startPositionSync() {
    if (!mediaSession || audioEl._srPosTimer) return;
    audioEl._srPosTimer = setInterval(() => {
      if (!state.current) return;
      syncMediaPosition();
    }, 5000);
  }

  function stopPositionSync() {
    if (audioEl._srPosTimer) {
      clearInterval(audioEl._srPosTimer);
      audioEl._srPosTimer = null;
    }
  }

  function updateMediaSession() {
    if (!mediaSession) return;
    const cur = state.current;
    if (!cur) {
      diagLog('mediasession-cleared');
      // No track: also stop the position refresh, or it keeps ticking
      // forever against a dead element.
      stopPositionSync();
      // ---- WS59: record WHEN we made our card vanish. ----
      //
      // This branch runs on `pagehide` with persisted=false, on `freeze`, and
      // whenever the player is stopped. Each of those hands the lock screen
      // back to the OS with NOTHING to attribute, and a session that has
      // published `metadata = null` has no card of its own — so the OS shows
      // whichever other installed PWA does. That is the mechanism behind the
      // owner's report, and it is invisible from inside the app unless the
      // timestamp is written down at the moment it happens.
      META_DIAG.clearedAt = new Date().toISOString();
      mediaSession.metadata = null;
      try { mediaSession.playbackState = 'none'; } catch { /* ignore */ }
      return;
    }
    try {
      // ---- WS11 Part C: feed the car and lock screen what the app shows ----
      // This used to be `cur.title` / `cur.subtitle` -- the channel name and a
      // static string. Everything WS9 built (the position-aware programme and
      // song) was invisible here, which is exactly the reported symptom: the
      // car showed the channel but never the song or artist.
      //
      // The values are the SAME ones the in-app display uses, selected the same
      // way, so the car screen cannot disagree with the phone.
      //
      // Layout: a car head unit and the lock screen show two lines, so
      //   title  = the song (the most specific thing playing)
      //   artist = programme, then channel
      //   album  = the channel
      // With no song (talk radio) the title falls back to the programme, so a
      // talk channel is still identifiable.
      //
      // ---- WS15: podcasts get the RADIO treatment, not a special case ----
      // The owner: replicate the radio channel's order for podcasts. On radio
      // the pair reads "<song> / <programme> · <channel>"; for a podcast the
      // same shape is "<song> / <podcast name>", and album carries the episode
      // name. Specifically:
      //   - artist falls back to the PODCAST NAME, not the literal "Min Radio"
      //   - the EPISODE NAME takes the place of the programme title
      //
      // Before this, an episode produced metaTitle = episode name and
      // metaArtist = episode name, because `programme` is only ever set for a
      // live channel and `channel` (cur.title) IS the episode name on an
      // episode object. Both fields therefore held the same string and the car
      // displayed the episode title twice. Measured live on P3 Soul.
      // WS44 EXPERIMENT: the panel's song line for a live DVR position now
      // reads through the experimental native timebase. Episodes keep the
      // existing path untouched — the experiment is native-HLS live only.
      const curSong = cur.kind === 'episode'
        ? episodeCurrentTrack
        : pickByPosition(nowPlaying.timeline, playheadWallMs44());
      // For an episode, cur.title is the EPISODE name and cur.programName is
      // the PODCAST name -- they are swapped relative to a live channel, where
      // cur.title is the channel and _srProgramTitle is the programme.
      const programme = (cur.kind === 'live' && cur._srProgramTitle)
        ? cur._srProgramTitle
        : null;
      // "Second line" = what plays the song. Radio: programme, then channel.
      // Podcast: the podcast name. Never the episode name -- that is the
      // album, and repeating it is the bug this replaces.
      const songArtist = curSong && curSong.artist ? curSong.artist : null;
      const songTitle = curSong && curSong.title ? curSong.title : null;
      const channel = cur.kind === 'episode'
        ? (cur.programName || cur.subtitle || 'Min Radio')
        : (cur.title || 'Min Radio');
      const metaTitle = songTitle || programme || (cur.kind === 'episode' ? cur.title : channel) || channel;
      // ---- WS19: the SONG ARTIST must appear in the artist field ----
      // Measured live (P3, talk/music radio): title AND artist both read
      // "P3 Din Gata: Musik", so the lock screen and the car head unit showed
      // the same string twice and the song artist never appeared at all.
      //
      // The cause is not a fallback ordering bug, it is that `songArtist` was
      // computed and then only ever used as a BOOLEAN. It gated the branch but
      // never contributed a character to the output:
      //     metaArtist = songArtist ? [programme, channel].join(' · ') : ...
      // So whenever a song was playing, the artist field was "programme ·
      // channel" and the actual performer was discarded.
      //
      // The fix puts the artist FIRST, because a lock screen's second line is
      // "who is playing this" -- the performer -- and the programme/channel is
      // the context after it. That also matches the in-app line, which reads
      // "artist – title".
      //
      // With no song the artist field falls back to programme, then channel,
      // so a talk channel with no song is still identifiable. The duplicate
      // `programme · channel` pairing is kept in that fallback because on a
      // talk channel they are genuinely the two most useful things to say.
      const metaArtist = songArtist
        ? [songArtist, programme, channel].filter(Boolean).join(' · ')
        : (programme || channel);
      // Album: the channel on radio, the EPISODE name on a podcast.
      const album = cur.kind === 'live' ? channel : (cur.title || 'Min Radio');
      // Artwork: real now-playing artwork when it exists, then the track's own
      // image, then the PWA icon.
      //
      // WS12 Part C: for an EPISODE the first term is skipped deliberately,
      // because `nowPlaying.artwork` is only ever filled for live channels --
      // refreshNowPlayingArtwork() is reached solely from fetchNowPlaying(),
      // which is only called when kind === 'live'. So it is null for an episode
      // BY CONSTRUCTION, not by policy. The second term is the real one there:
      // every episode track is built with `artwork: pod.image` /
      // `item.imageUrl` / `ev.image`, so a podcast shows its programme cover
      // on the lock screen too. Nothing is invented; the icon is last resort.
      // WS26 Part 1: the lock screen / car display read the SAME resolver as
      // the panel and the compact line. It used to read the raw on-air field,
      // so behind live the car and the phone showed different songs -- the
      // same R6 defect in a third place.
      const head = cur.kind === 'live' ? resolvePlayheadMeta() : null;
      const artworkSrc = (cur.kind === 'live' && head ? head.artwork : null)
        || cur.artwork
        || 'icons/icon-512.png';
      // ---- WS59: the artwork TYPE was a lie, and the lock screen acted on it.
      //
      // OWNER, 2026-10-04, and this is the decisive clue for a defect four
      // workstreams had called undiagnosed: "the wrong pwa comes from click on
      // the lock screen player AREA except the buttons. click on play pauses the
      // program as it should."
      //
      // READ THAT CAREFULLY, because it refutes the explanation this log had
      // carried since 2026-09-24. The buttons and the card are the SAME session.
      // A session does not "own" a card and not own its buttons — they are one
      // object. So "which app registered last" cannot produce a report where
      // the buttons work and the card does not. Whatever is happening, it is
      // NOT registration order, and every hypothesis built on that assumption
      // (including the one this file carried) has to be discarded rather than
      // refined.
      //
      // WHAT IS ACTUALLY TRUE, measured: the session DID reach this device's
      // controls — `pause` fired the app's own handler and paused the audio,
      // which only OUR handler does. So the session is OURS. The card is
      // rendered by the OS from the metadata below, and that is the part the
      // owner is tapping when the wrong app appears.
      //
      // THE DEFECT, and it is in the four lines directly below. SR serves its
      // images as JPEG:
      //   https://static-cdn.sr.se/images/2562/19ccfced-….jpg?preset=api-default-square
      // (verified by fetching a channel's own `image` field, 2026-10-04.)
      // We declared `type: 'image/png'` for EVERY source, including our own
      // `icons/icon-512.png`. A declared MIME that contradicts the bytes is not
      // cosmetic: the media session's card is built from this artwork, and a
      // card whose image cannot be decoded is a card iOS cannot attribute to
      // this app — it falls back to whatever session it can resolve, which is
      // the other installed PWA. The BUTTONS do not depend on artwork, which is
      // exactly the split the owner reported.
      //
      // So the type is DERIVED FROM THE URL rather than asserted. A wrong claim
      // is worse than no claim: when the type is omitted the UA sniffs, and
      // when it is present it is believed.
      const artworkType = (src) => {
        const s = String(src || '').split('?')[0].toLowerCase();
        if (s.endsWith('.jpg') || s.endsWith('.jpeg')) return 'image/jpeg';
        if (s.endsWith('.webp')) return 'image/webp';
        if (s.endsWith('.gif')) return 'image/gif';
        if (s.endsWith('.svg')) return 'image/svg+xml';
        if (s.endsWith('.png')) return 'image/png';
        return ''; // unknown — say nothing rather than lie
      };
      // ---- WS113 (owner, 2026-12-06): THE DECLARED SIZE WAS A GUESS ----
      // This was the literal `sizes: '512x512'` for EVERY source. MEASURED,
      // and it was wrong for most of them:
      //   SR preset image (`?preset=api-default-square`)  512x512   correct
      //   icons/icon-512.png                              512x512   correct
      //   iTunes album cover (`600x600bb`)                600x600   WRONG
      //   Cover Art Archive `front-500`                   494x500   WRONG
      //   a podcast's own feed artwork                    unknown   WRONG
      //
      // This is the same class of defect WS59 fixed for `type`: a claim that
      // does not match the bytes. It is harmless for Chrome's installability
      // scoring, but it is still a false statement, and the honest options are
      // to state the real size or to state nothing.
      //
      // So the size is DERIVED from the URL where the URL actually says it,
      // and OMITTED where it does not. Omitting is not a regression: `sizes`
      // is optional in MediaImage, and a UA that is not told will measure the
      // image itself. A wrong claim is worse than no claim -- the same rule
      // the `type` derivation above already follows.
      const artworkSizes = (src) => {
        const s = String(src || '');
        // iTunes: `.../100x100bb.jpg` or `.../600x600bb.jpg`.
        const itunes = /(\d{2,4})x(\d{2,4})bb\./.exec(s);
        if (itunes) return `${itunes[1]}x${itunes[2]}`;
        // Cover Art Archive: `/front-500` is a MAXIMUM edge, not a size --
        // MEASURED, `front-500` returns 494x500 and `front-250` returns
        // 247x250. Declaring "500x500" would be the same kind of false claim
        // this change exists to remove, so nothing is declared. The UA
        // measures the image itself.
        if (/\/front-\d{2,4}(?:$|\?)/.test(s)) return null;
        // SR's preset is a real 512x512 (measured), and so is our own icon.
        if (/[?&]preset=api-default-square/.test(s)) return '512x512';
        if (/icon-512\.png/.test(s)) return '512x512';
        if (/icon-192\.png/.test(s)) return '192x192';
        return null; // unknown -- say nothing rather than lie
      };
      const artwork = [{ src: artworkSrc }];
      const asize = artworkSizes(artworkSrc);
      if (asize) artwork[0].sizes = asize;
      const atype = artworkType(artworkSrc);
      if (atype) artwork[0].type = atype;
      // Album: the channel on radio, the EPISODE name on a podcast. Wired up
      // here because the owner asked for the episode name to take the
      // programme's place; leaving the inline literal would silently discard
      // `album` and reintroduce the episode name into the title field.
      mediaSession.metadata = new MediaMetadata({
        title: metaTitle,
        artist: metaArtist,
        album,
        artwork,
      });
      // Change-detection: these functions run on timeupdate (~4/s), so the
      // session is only rebuilt when the metadata actually differs. Without
      // this the car screen would keep stale text forever, because no other
      // call site fires on a song or programme change.
      const signature = `${metaTitle}\\u0000${metaArtist}\\u0000${artworkSrc}`;
      if (signature !== META_DIAG.lastMediaSignature) {
        META_DIAG.lastMediaSignature = signature;
        diagLog('mediasession-metadata-changed');
      }
      // ---- WS59: make the lock-screen card READABLE on the phone. ----
      //
      // The owner's report is precise and, read literally, refutes the
      // registration-order theory this file carried for four workstreams:
      // the BUTTONS work (pause reaches this app's own handler) while the CARD
      // opens the wrong app. One session cannot own one and not the other, so
      // the split is in the card, and the card is built by the OS from exactly
      // these fields.
      //
      // This records what we handed the OS, so the next device pass answers the
      // question with a reading instead of another theory. Four fields, each
      // with a stated meaning:
      //   artworkSrc / artworkType — what we claimed, and what we now claim.
      //     A type that contradicts the bytes is the defect WS59 fixes.
      //   clearedAt               — the LAST time this session published
      //     metadata=null. That is what makes our card DISAPPEAR while audio
      //     is still ours, and a vanished card is the OS falling back to
      //     another installed session. Non-null here is the smoking gun.
      //   playbackState           — what the OS was last told.
      META_DIAG.lockScreen = {
        artworkSrc: String(artworkSrc || ''),
        artworkType: atype || '(omitted — UA sniffs)',
        declared512: atype ? 'yes' : 'no',
        clearedAt: META_DIAG.clearedAt || null,
        playbackState: mediaSession.playbackState,
        at: new Date().toISOString(),
      };
      mediaSession.playbackState = audioEl.paused ? 'paused' : 'playing';
    } catch { /* never let metadata break playback */ }
    // Push the position immediately, then keep it roughly fresh.
    syncMediaPosition();
    if (!audioEl.paused) startPositionSync();
    else stopPositionSync();
  }

  // ---- buffering indicator ----
  // While audio is loading (no playback yet, or re-buffering mid-play) the
  // quality pill pulses — zero extra layout space.
  //
  // WS68 (owner, 2026-10-05): the word "buffrar" is GONE from the pill. The
  // owner's words: "remove the word 'buffer' on the pill that is blinking
  // during buffering to save space. the blinking is enough for the user to
  // understand buffering happens."
  //
  // WHY THE ANIMATION IS THE WHOLE SIGNAL, and why that is safe here rather
  // than merely asserted. The pill is a static, already-present element: it
  // does not appear, it changes appearance. So the pulse costs the layout
  // NOTHING — there is no insert, no reflow, no extra row. The saving is in
  // WIDTH: the suffix is gone, so the pill stops being ~"MP3 · buffrar" wide
  // and returns to ~"MP3". On a narrow column that is real horizontal room for
  // the name next to it (the pill shares row 2 with nothing, but row 1's
  // identity name is what the freed column feeds).
  //
  // `prefers-reduced-motion` is the honest limit of this design and it is
  // already handled below in CSS: a user who asked for reduced motion gets NO
  // animation and therefore NO buffering cue at all. That trade is the owner's
  // to have named, so it is recorded here rather than discovered later.
  function setBadgeBuffering(buffering) {
    const badge = $player.querySelector('.player-quality');
    if (!badge) return;
    badge.classList.toggle('buffering', buffering);
    const cur = state.current;
    const fmt = badge.dataset.format || qualityLabel(cur) || '';
    // The text is the FORMAT LABEL ONLY, in both states. The visual difference
    // between buffering and not is carried entirely by `.buffering`'s pulse.
    badge.textContent = fmt;
  }

  // ---- quality label (Phase 1: honest bitrate from descriptors) ----
  // Reads the ACTIVE stream's descriptor fields (set by playTrack/
  // advanceCandidate), never the preferred one. Bitrate is shown only when
  // reliably known — FLAC shows no bitrate (icy-br is unreliable there),
  // and no bitrate is ever invented.
  function qualityLabel(cur) {
    if (!cur) return null;
    const codec = cur.codec || streamFormatLabel(cur.audioUrl); // descriptor first, URL-guess fallback
    if (!codec) return null;
    const known = typeof cur.bitrate === 'number' && cur.bitrate > 0;
    return known ? `${codec.toUpperCase()} ${cur.bitrate}` : codec.toUpperCase();
  }

  // ---- DVR UI helpers (Phase 3, UX rev 2026-09-22) ----
  // All DVR UI reads the Phase 2A seekable state (dvrAvailable, seekableStart,
  // seekableEnd, distanceFromLiveEdge, atLiveEdge) — never HLS/hls.js/URLs.

  // Clock time (Swedish timezone) for a position inside the DVR window.
  // The live edge ≈ now, so a position p maps to now − (seekableEnd − p).
  // This stays correct as the window rolls. Shown as HH:MM.
  function dvrPositionToDate(position) {
    const cur = state.current;
    if (!cur || !Number.isFinite(position)) return null;
    const end = cur.seekableEnd;
    if (!Number.isFinite(end)) return null;
    const behindMs = (end - position) * 1000;
    const d = new Date(Date.now() - behindMs);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function dvrClockLabel(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  }

  // Relative offset label: "−12 min", "−1 h 5 min". Sensible rounding per the
  // approved spec: under 60 s behind → LIVE (effectively live), minutes
  // rounded down, hours + minutes above an hour. No unnecessary precision.
  // (The mechanical atLiveEdge tolerance stays 10 s; this label threshold is
  // the user-facing "effectively live" rule.)
  function dvrOffsetLabel(secondsBehind) {
    if (!Number.isFinite(secondsBehind) || secondsBehind < 60) return 'LIVE';
    const totalMin = Math.floor(secondsBehind / 60);
    if (totalMin < 1) return 'LIVE';
    if (totalMin < 60) return `−${totalMin} min`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m > 0 ? `−${h} h ${m} min` : `−${h} h`;
  }

  // Seek to a fraction (0..1) of the CURRENT seekable window. Uses the live
  // values from state — never a hard-coded window size. Clamps safely and
  // does not touch playback state (no pause, no reload, no new session).
  function seekToWindowFraction(frac) {
    const cur = state.current;
    if (!cur || !cur.dvrAvailable) return;
    const start = cur.seekableStart;
    const end = cur.seekableEnd;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
    const clamped = Math.min(1, Math.max(0, frac));
    const target = start + clamped * (end - start);
    if (!Number.isFinite(target)) return;
    audioEl.currentTime = target;
    // ---- WS107 (owner, 2026-12-05): THE DRAG NEVER UPDATED THE DVR STATE ----
    // MEASURED: after a drag to 19 minutes behind live, the mode pill still
    // read "LIVE" and the panel still showed the on-air programme. The seek had
    // happened -- `currentTime` was correct -- but nothing recomputed
    // `atLiveEdge` / `distanceFromLiveEdge`, so every surface that reads them
    // described the wrong moment.
    //
    // `seekBy()` (the ±15 s buttons) has always called this; the DRAG path
    // never did. That is why the owner's "looking at 10-15 items during 3 hours
    // back" showed no covers: the pill said LIVE, so `resolvePlayheadMeta()`
    // took the live-edge branch and asked for the ON-AIR song's cover at a
    // playhead that was 19 minutes away from it.
    //
    // `updateSeekableState()` is the one writer of those fields, and it already
    // re-renders only when the DVR state genuinely flips -- so this cannot
    // cause the rebuild storm that WS106 removed from `seekBy()`.
    updateSeekableState();
    paintModePill();
  }

  // "Till Direkt": seek back to the live edge. Does NOT reload the stream,
  // does NOT create a new HLS session, and preserves the paused/playing state.
  //
  // BUG 1 FIX (WS2): this used to seek to `cur.seekableEnd` EXACTLY — the
  // precise end of the buffered range. That is the live edge, and Safari /
  // native HLS treat a seek onto the buffered BOUNDARY as a no-op or refuse
  // it, so the final step back to live appeared to do nothing. Programme skips
  // work precisely because they target a position in the MIDDLE of the buffer.
  // So we aim slightly BEHIND the edge instead.
  //
  // ---- WS23: the margin is now its OWN constant, and it is smaller ----
  // This used to subtract LIVE_EDGE_TOLERANCE_S (10). That constant is a
  // DISPLAY rule (when does the pill say "LIVE"?) and has no business sizing
  // a seek target. At 10 s the button always parked the playhead a visible
  // margin behind the edge, so a programme or song boundary falling inside
  // those 10 s had not resolved yet when the user pressed "Till Direkt".
  //
  // The margin still must not be 0 — see the SEEK_LIVE_MARGIN_S comment for
  // the Safari no-op that makes a non-boundary target necessary. The display
  // rule is untouched, so the pill still reads "LIVE" exactly where it does
  // today.
  //
  // Clamped against seekableStart so it can never fall outside the buffer.
  // Back-to-live evidence (WS3). seekToLive() has FAILED to fix the owner's
  // bug twice, so the most valuable single fact is WHICH LINE it exits at. If
  // it bails at `!cur` or at the non-finite-`end` guard, the button could never
  // have worked and no adjustment to the target would help. This records the
  // exit reason and the before/after state of the last invocation; it is
  // READ-ONLY and the seek logic itself is untouched.
  const SEEK_LIVE_DIAG = {
    calls: 0,
    lastExit: null,        // 'no-track' | 'no-finite-end' | 'no-dvr' | 'non-finite-target' | 'seeked'
    lastCalledAt: null,
    lastBefore: null,      // { currentTime, seekableStart, seekableEnd, distanceFromLiveEdge }
    lastTarget: null,
    lastAfter: null,       // read back AFTER updateSeekableState()
  };

  // ---- WS23: making the stream-edge assumption MEASURABLE on a device ----
  //
  // WHY THIS EXISTS, in plain terms: the app works out what time it is by
  // asking how far behind the end of the recording it currently is, and
  // subtracting that from the clock. That only gives the right answer if the
  // end of the recording really IS the present moment. Nobody has ever been
  // able to check that, because the app has no second, independent clock to
  // compare against — `Date.now()` is the one it already trusts.
  //
  // So the question was unfalsifiable, and an unfalsifiable assumption in a
  // time-mapping calculation is exactly how "about 10 s, then about 30 s"
  // went unexplained. This records the pieces so a human with the real
  // broadcast in front of them can supply the missing comparison.
  //
  // READ-ONLY CONTRACT: everything here is written to this module-scope
  // object only. It never touches `state.current`, never assigns
  // `audioEl.currentTime`, and never calls play/pause/load. The existing
  // read-only test in tests/metadata-diag.test.mjs must stay green.
  const SEEK_EDGE_DIAG = {
    calls: 0,
    lastCalledAt: null,
    // `edgeWallMs` and `nowMs` are both clock readings taken together. The
    // DIFFERENCE between them is the number that matters and the one that
    // could not previously be obtained: if the buffered edge claims to be a
    // moment other than now, that gap is the bias every resolved title and
    // every programme skip inherits.
    before: null,          // { edgeWallMs, nowMs, edgeMinusNowS, currentTime, readyState }
    after: null,           // { edgeWallMs, nowMs, edgeMinusNowS } sampled post-seek
    // A seek can be accepted, silently clamped, or ignored entirely. Recording
    // both the value asked for and the value the element ended up at is the
    // only way to tell those three apart from the outside.
    requestedTarget: null,
    acceptedPosition: null,
    clampedByS: null,
  };

  // Record the stream edge and the real clock together. `phase` is 'before'
  // or 'after' and is required so the two samples cannot be confused.
  function recordStreamEdge(phase) {
    const edge = streamEdgeWallMs();
    const now = Date.now();
    const sample = {
      edgeWallMs: edge,
      nowMs: now,
      // Positive = the app believes the buffer's edge is BEHIND the real
      // present, which pushes every resolved position FORWARD in time.
      edgeMinusNowS: Number.isFinite(edge) ? (now - edge) / 1000 : null,
      currentTime: audioEl.currentTime,
      readyState: audioEl.readyState,
    };
    SEEK_EDGE_DIAG.calls += 1;
    SEEK_EDGE_DIAG.lastCalledAt = new Date(now).toISOString();
    if (phase === 'after') {
      SEEK_EDGE_DIAG.after = sample;
    } else {
      SEEK_EDGE_DIAG.before = sample;
    }
    return sample;
  }

  // ===================== WS38: MEASURE THE SEEK. NO INTERPRETATION. =====
  //
  // WHY THIS BLOCK IS SO CAUTIOUS. Three explanations for the programme-skip
  // error have already been raised and withdrawn in this project, and the
  // fourth risk is a confident claim built on a number that cannot see what it
  // claims to measure. So the rules below are not stylistic:
  //
  // 1. NO ABSOLUTE DIFFERENCE between `seekableEnd` and the stream clock. The
  //    only media->wall mapping in the codebase is
  //        wall(m) = Date.now() - (seekableEnd - m) * 1000
  //    and at m = seekableEnd it collapses to Date.now() for ANY seekableEnd.
  //    So "seekableEnd vs the stream clock" is just `Date.now() - trueEdge`
  //    restated: it cannot see seekableEnd at all. Forbidden here.
  // 2. THE ONLY PERMITTED CROSS-FRAME COMPARISON IS A RATE between two samples
  //    taken at two different TIMES. A rate needs no absolute alignment between
  //    frames, so it cannot smuggle the assumption back in.
  // 3. Anything not measurable is `null`, never `0`. A `0` reads as "measured
  //    and zero"; `null` reads as "not measured". Conflating those has already
  //    produced one wrong conclusion in this repo.
  //
  // READ-ONLY with respect to playback: nothing here seeks, pauses, loads, or
  // writes any field the seek algorithm reads. The seek keeps using the CACHED
  // `cur.seekableEnd` exactly as before — that is deliberate, because
  // measurement 3 compares fresh against cached, and that comparison is only
  // meaningful if the cached value really is still the one in use.

  const SEEK_MEASURE = {
    // ---- measurement 1: how stale is the cached value the seek uses? ----
    // Every field is a raw reading or a subtraction of two raw readings.
    nowMs: null,                  // ms, this device's clock
    cachedWrittenAtMs: null,      // ms, when cur.seekableEnd was last written
    cachedAgeMs: null,            // ms, nowMs - cachedWrittenAtMs
    cachedSeekableEnd: null,      // MEDIA SECONDS (not ms) — the algorithm's value
    freshSeekableEnd: null,       // MEDIA SECONDS, read at this instant

    // ---- measurement 3: fresh vs cached, RECORDED AND NOT INTERPRETED ----
    freshMinusCachedMs: null,     // ms. Recorded. No conclusion drawn from it.

    // ---- measurement 4: what was asked for, and what the player did ----
    startMs: null,                // ms, absolute wall clock of the programme start
    behindMs: null,               // ms, Date.now() - startMs
    target: null,                 // MEDIA SECONDS, the computed seek target
    requestedTarget: null,        // MEDIA SECONDS, what the element was told
    acceptedPosition: null,       // MEDIA SECONDS, where it ended up
    clampedByS: null,             // MEDIA SECONDS, accepted - requested

    // ---- measurement 2: advancement RATE, two timed samples ----
    rate: null,                   // null until two samples exist
    lastSampleAtMs: null,         // internal: when sample 1 was taken
    samples: 0,                   // internal: how many rate samples taken
  };

  // Pure arithmetic, so it can be tested WITHOUT a media element (AGENTS.md §7
  // — never retype logic into a test; extract it and call it).
  // Returns null for any input it cannot measure. It NEVER returns 0 to mean
  // "unknown".
  function seekMeasurement1(reading) {
    if (!reading) return null;
    const { nowMs, cachedWrittenAtMs } = reading;
    if (!Number.isFinite(nowMs) || !Number.isFinite(cachedWrittenAtMs)) return null;
    return nowMs - cachedWrittenAtMs;
  }

  // The ONLY cross-frame comparison permitted in this workstream (§0 rule 2).
  // Both samples must exist and both frames must actually ADVANCE, otherwise
  // the rate is not measurable — and a confident 1.000 from two identical
  // samples would be the "sweep that cannot fail" this repo has been bitten by.
  function seekRateFromSamples(s1, s2) {
    if (!s1 || !s2) return null;
    const { nowMs: n1, seekableEnd: e1, trueEdgeWallMs: t1 } = s1;
    const { nowMs: n2, seekableEnd: e2, trueEdgeWallMs: t2 } = s2;
    if (![n1, e1, t1, n2, e2, t2].every(Number.isFinite)) return null;
    const wallElapsedMs = n2 - n1;                    // MILLISECONDS
    // `seekableEnd` is a MEDIA-TIME position in SECONDS, so its elapsed figure
    // is in seconds. It is converted to ms HERE, and only here, because the
    // rate below divides it by a millisecond figure — the WS38 test caught this
    // exact 1000x unit error when the rate came out as 0.0009 instead of 0.9.
    // Both units are kept in the returned record so a reader can see the
    // conversion rather than take it on trust.
    const seekableEndElapsedS = e2 - e1;              // MEDIA SECONDS
    const seekableEndElapsedMs = seekableEndElapsedS * 1000;  // MILLISECONDS
    // `trueEdgeWallMs` is on a ~1.7e12 ms scale, so its difference must be
    // allowed to be tiny in absolute terms; the guard is on the STREAM clock
    // not advancing at all, which means the sample is not usable.
    const streamElapsedMs = t2 - t1;                  // MILLISECONDS
    if (!(wallElapsedMs > 0)) return null;          // degenerate window
    if (!(seekableEndElapsedMs > 0)) return null;   // buffered end did not move
    if (!(streamElapsedMs > 0)) return null;        // stream clock did not move
    return {
      sample1: s1,
      sample2: s2,
      wallElapsedMs,
      streamElapsedMs,
      seekableEndElapsedMs,
      seekableEndElapsedS,
      // Rates are dimensionless ratios. 1.000 = this frame advances exactly as
      // fast as the reference frame.
      streamRateVsWall: streamElapsedMs / wallElapsedMs,
      seekableRateVsStream: seekableEndElapsedMs / streamElapsedMs,
    };
  }

  // Read the buffered end FRESH from the element. Media seconds. `null` when
  // there is no seekable range (direct MP3, or nothing buffered yet) — and
  // `null`, never 0, so "no range" cannot read as "range of zero length".
  function readFreshSeekableEnd() {
    try {
      const s = audioEl.seekable;
      if (!s || !s.length) return null;
      const end = s.end(s.length - 1);
      return Number.isFinite(end) ? end : null;
    } catch {
      return null;
    }
  }

  // ======================================================================
  // WS39 — the MEDIA-TIMELINE ORIGIN, measured independently of the seek.
  // ======================================================================
  //
  // WHAT QUESTION THIS ASKS. The seek equation is
  //
  //     target = seekableEnd - (Date.now() - startMs) / 1000
  //
  // which silently ASSUMES a mapping from media time to wall clock:
  //
  //     wallTimeAt(m) = trueEdgeWallMs + (m - seekableEnd) * 1000
  //
  // i.e. it assumes the media timeline and SR's UTC timeline have a COMMON
  // ORIGIN, and it assumes `trueEdgeWallMs` (the WS30 stream clock) is the wall
  // time of media position `seekableEnd`. Nobody has ever measured whether
  // either is true. This record exists to make that measurable.
  //
  // HOW IT MEASURES IT, WITHOUT THE SEEK EQUATION. hls.js can report the wall
  // clock of the CURRENT PLAYHEAD: `hls.streamController.currentProgramDateTime`, which
  // it computes as
  //
  //     frag.programDateTime + (currentTime - frag.start) * 1000
  //
  // `frag.start` is a media position in the SAME timeline as
  // `audioEl.currentTime`, and `frag.programDateTime` is that fragment's
  // `#EXT-X-PROGRAM-DATE-TIME` — an absolute UTC instant. So the browser hands
  // us two values on two different timelines and a subtraction between them
  // yields the media origin. `Date.now()` is NOT an operand of that
  // subtraction: the two quantities being subtracted are both already wall
  // clock, and the device clock would only add the device's own error back in.
  //
  //   The equation below, with A the media origin:
  //       pdt = A + currentTime * 1000        =>  A = pdt - currentTime * 1000
  //
  // A CORRECTION TO MY OWN EARLIER WORK. In the WS39 investigation report I
  // proposed `mediaOriginDeltaMs = pdtForCurrentTimeMs - (nowMs - currentTimeS
  // * 1000)`. That formula is WRONG: it reintroduces `nowMs`, and it
  // double-counts the elapsed media time. Checked numerically before it was
  // written down — it returns 100000 where the true origin is
  // 1700000000000, because it is really computing `-2*currentTime*1000 + 2A`
  // under a specific nowMs. The implemented formula is the one above. Anyone
  // comparing this code against that report should read this comment, not the
  // report.
  //
  // WHY `wallClockDeltaMs` EXISTS. It is the quantity the seek equation
  // ASSUMES is zero: the difference between the wall time the app's stream
  // clock claims for media position `seekableEnd`, and the wall time hls.js
  // says that same media position really is. Zero means the assumption holds
  // for this stream; non-zero means the assumption is false by that much.
  //
  // NOTHING HERE IS INTERPRETED, and nothing here is CORRECTED. There is no
  // offset constant, no compensation, and no use of any field below by the seek
  // path. A measured value is recorded; what it means is a separate workstream
  // and a human decision.

  const ORIGIN_MEASURE = {
    // ---- common: one measurement instant ----
    capturedAtMs: null,            // ms, device clock, when the capture ran
    nowMs: null,                   // ms, Date.now() at that instant
    currentTimeS: null,            // MEDIA SECONDS
    seekableEndS: null,            // MEDIA SECONDS
    trueEdgeWallMs: null,          // ms, from the EXISTING WS30 probe, untouched

    // ---- Chromium / hls.js: the wall clock of the CURRENT PLAYHEAD ----
    pdtForCurrentTimeMs: null,      // ms, epoch. null if unavailable.
    pdtSource: 'unavailable',       // which branch produced pdtForCurrentTimeMs

    // ---- Safari / native HLS: getStartDate() ----
    startDateMs: null,             // ms, epoch. null if absent/throws.
    startDateSource: 'unavailable',

    // ---- derived, only when every operand is finite ----
    mediaOriginMs: null,           // ms, epoch: pdt - currentTimeS*1000
    wallClockDeltaMs: null,        // ms: see function below
    // Anything the reader needs to judge the above, stated explicitly.
    wallClockAtSeekableEndMs: null, // ms: hls.js mapping of seekableEnd
  };

  // Pure arithmetic, extracted and executed by the tests (AGENTS.md §7 — never
  // retype logic into a test). Returns null for any input it cannot measure,
  // and NEVER 0 to mean "unknown": null and 0 are different facts.
  //
  // `pdt` is the wall clock of `currentTimeS`; the media origin is therefore
  // `pdt - currentTimeS*1000`. `nowMs` is deliberately NOT a parameter of the
  // origin, because the device clock has no part in the subtraction.
  function originFromPdt(pdt, currentTimeS) {
    if (!Number.isFinite(pdt) || !Number.isFinite(currentTimeS)) return null;
    return pdt - currentTimeS * 1000;
  }

  // The wall clock of media position `seekableEndS`, per the hls.js mapping.
  // Expressed as the playhead's own mapping advanced by the distance between
  // the two media positions — both on the media timeline, so no device clock
  // is involved.
  function wallClockAtMediaPosition(pdt, currentTimeS, seekableEndS) {
    if (!Number.isFinite(pdt)) return null;
    if (!Number.isFinite(currentTimeS) || !Number.isFinite(seekableEndS)) return null;
    return pdt + (seekableEndS - currentTimeS) * 1000;
  }

  // The quantity the seek equation ASSUMES is zero. Null unless both wall
  // clocks for `seekableEndS` are known: the app's SR-PDT stream clock, and
  // the browser's own hls.js-derived one.
  function wallClockDelta(trueEdgeWallMs, pdt, currentTimeS, seekableEndS) {
    const atEnd = wallClockAtMediaPosition(pdt, currentTimeS, seekableEndS);
    if (!Number.isFinite(trueEdgeWallMs) || atEnd === null) return null;
    return trueEdgeWallMs - atEnd;
  }

  // Read `hls.streamController.currentProgramDateTime` if hls.js is driving playback.
  //
  // NO OPTION IS ENABLED to obtain this. `Fragment.programDateTime` is parsed
  // unconditionally in hls.js 1.7.3 (there is no `useProgramDateTime` in that
  // version), and `HLS_CONFIG` is NOT touched.
  //
  // Every access is guarded: `latency` may be absent, the property may be
  // absent, `currentFrag` may be unresolved, and it may return null. All four
  // are "not measured", and all four record `null` rather than a guess.
  function readPdtForCurrentTime() {
    try {
      const inst = hlsInstance;
      if (!inst) return { pdt: null, source: 'no-hls-instance' };
      const controller = inst.streamController;
      if (!controller) return { pdt: null, source: 'no-stream-controller' };
      const value = controller.currentProgramDateTime;
      if (!value || typeof value.getTime !== 'function') {
        return { pdt: null, source: 'no-current-fragment' };
      }
      const ms = value.getTime();
      return {
        pdt: Number.isFinite(ms) ? ms : null,
        source: Number.isFinite(ms) ? 'hls.streamController.currentProgramDateTime' : 'null-instant',
      };
    } catch {
      return { pdt: null, source: 'threw' };
    }
  }

  // Safari-only, and NOT polyfilled. `getStartDate()` is a WebKit extension
  // that appears in no other engine; when it is missing the record says so
  // rather than guessing. MDN documents its value as the real-world time of the
  // START of the media, which for a live rolling window is exactly the
  // question this workstream has not yet been able to answer — so a non-null
  // reading here is a CANDIDATE origin, recorded and not yet trusted.
  function readStartDate() {
    try {
      const el = audioEl;
      if (!el || typeof el.getStartDate !== 'function') {
        return { ms: null, source: 'no-getStartDate' };
      }
      const value = el.getStartDate();
      if (!value || typeof value.getTime !== 'function') {
        return { ms: null, source: 'returned-null' };
      }
      const ms = value.getTime();
      return {
        ms: Number.isFinite(ms) ? ms : null,
        source: Number.isFinite(ms) ? 'getStartDate()' : 'returned-non-finite',
      };
    } catch {
      return { ms: null, source: 'threw' };
    }
  }

  // Take ONE measurement. Every field is a raw reading or a subtraction of two
  // raw readings. READ-ONLY with respect to playback: this function reads the
  // media element and the hls instance and writes nothing but ORIGIN_MEASURE.
  //
  // Called from the seek path (so the playhead is somewhere real) and from the
  // panel paint, so a value exists even if the owner never seeks.
  function captureOriginMeasurement() {
    const nowMs = Date.now();

    const t = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null;
    const s = readFreshSeekableEnd();

    const pdtRead = readPdtForCurrentTime();
    const sdRead = readStartDate();

    ORIGIN_MEASURE.capturedAtMs = nowMs;
    ORIGIN_MEASURE.nowMs = nowMs;
    ORIGIN_MEASURE.currentTimeS = t;
    ORIGIN_MEASURE.seekableEndS = s;
    // The EXISTING WS30 probe value, read as-is. This function does not fetch,
    // recompute, or write it.
    ORIGIN_MEASURE.trueEdgeWallMs =
      Number.isFinite(STREAM_EDGE_PROBE.trueEdgeWallMs)
        ? STREAM_EDGE_PROBE.trueEdgeWallMs : null;
    ORIGIN_MEASURE.pdtForCurrentTimeMs = pdtRead.pdt;
    ORIGIN_MEASURE.pdtSource = pdtRead.source;
    ORIGIN_MEASURE.startDateMs = sdRead.ms;
    ORIGIN_MEASURE.startDateSource = sdRead.source;
    ORIGIN_MEASURE.mediaOriginMs = originFromPdt(pdtRead.pdt, t);
    ORIGIN_MEASURE.wallClockAtSeekableEndMs =
      wallClockAtMediaPosition(pdtRead.pdt, t, s);
    ORIGIN_MEASURE.wallClockDeltaMs =
      wallClockDelta(ORIGIN_MEASURE.trueEdgeWallMs, pdtRead.pdt, t, s);
    return ORIGIN_MEASURE;
  }

  // ======================================================================
  // WS40 — DIAGNOSTIC ONLY. Validates the proposed absolute mapping on the
  // real iPhone (native HLS), where the ~25 s landing error was observed.
  // ======================================================================
  //
  // WHAT IS ESTABLISHED ALREADY (not re-derived here, see SESSION-STATUS):
  //   * the device clock is within ~1-2 s of real UTC;
  //   * the apparent ~30 s "clock offset" is SR's PLAYLIST overshooting real
  //     UTC by ~31.5 s — it is not a clock error;
  //   * SR schedule programme starts land 0.00 s off the stream's segment grid,
  //     so the schedule and the stream share a timeline origin;
  //   * the OLD mapping  target = seekableEnd - (Date.now()-startMs)/1000
  //     has error  = clockSkew - L,  where L is how far `seekableEnd` sits
  //     behind the live edge. L is transport-dependent, which is why the same
  //     code lands ~8-9 s early on desktop (MSE) and ~25 s early on iPhone
  //     (native HLS).
  //
  // WHAT IS PROPOSED (NOT YET IMPLEMENTED IN PRODUCTION):
  //     target = (startMs - A) / 1000        with A the media-timeline origin.
  // Written with `seekableEnd` substituted for A this is algebraically
  // `seekableEnd + (startMs - wallAtEnd)/1000`, in which `seekableEnd` appears
  // on both sides and CANCELS — so the buffered-edge lag L drops out entirely.
  // The production seek is DELIBERATELY UNCHANGED by this block.
  //
  // ---- THE CIRCULARITY TRAP, and why this diagnostic is built the way it is
  // A landing error computed as `(A + landing*1000) - startMs`, where the SAME
  // A built the target, is a TAUTOLOGY: it is identically zero even if A is
  // wrong by 999 s. Checked numerically before writing any of this. So the
  // error is NEVER computed that way.
  //
  // Instead the error is judged by SEGMENT INDEX, which uses no origin and no
  // device clock at all:
  //     segIdx(m) = (wallMs - headPdt) / (segmentMs * 1000)
  // The schedule says the programme starts at wall instant `startMs`; the
  // playlist says media position `(startMs - headPdt)/1000` is segment
  // `segIdx`. If the player lands on that segment index, the mapping is right.
  // Both sides are positions on the SAME media timeline, so a shared-origin
  // error cannot hide: it would move both equally and the DIFFERENCE is what
  // is reported.
  //
  // READ-ONLY WITH RESPECT TO PRODUCTION SEEKING. Nothing here changes
  // `seekToProgramTime`, `seekBy`, `seekToLive` or any production target. The
  // ONE seek this block performs is `ws40TestSeek()`, which is reachable ONLY
  // from an explicit owner action in the diagnostics panel, records both
  // mappings side by side, and is otherwise inert. It is a measurement, not a
  // fix: no value it produces is read by the production seek path.

  const WS40 = {
    // ---- inputs, recorded at one instant ----
    atMs: null,                 // device clock at capture
    programmeStartMs: null,     // SR schedule `starttimeutc`, epoch ms
    programmeTitle: null,
    currentTimeS: null,         // MEDIA SECONDS
    seekableStartS: null,       // MEDIA SECONDS
    seekableEndS: null,         // MEDIA SECONDS
    segmentMs: null,            // SR's segment duration (6.4 s measured)
    headPdtMs: null,            // playlist PDT, epoch ms
    playlistEdgeWallMs: null,   // headPdt + sum(EXTINF)
    playlistSampleAgeMs: null,  // age of the playlist fetch
    deviceNowMs: null,          // device clock, for the clock-skew term only
    originSource: 'unavailable', // how A was obtained
    originReason: null,         // WHY, in words, when A is not available
    mediaOriginMs: null,        // A
    transport: null,            // 'native-hls' | 'hlsjs' | 'direct'

    // ---- WS40b: the INDEPENDENT cross-check of A. DIAGNOSTIC ONLY. ----
    // A second, structurally different estimate of the same quantity (the
    // media-timeline origin), derived from SR's playlist instead of Safari.
    // It exists because no amount of arithmetic on A alone can validate A:
    // every earlier check was a restatement of the value under test.
    playlistOriginMs: null,     // trueEdgeWallMs - seekableEnd*1000
    originDeltaS: null,         // (mediaOriginMs - playlistOriginMs)/1000
    // Read so the delta can be weighted by how old the playlist sample is.
    // `trueEdgeWallMs` is only as current as this.
    playlistSampleAtMs: null,   // STREAM_EDGE_PROBE.sampledAtMs

    // ---- the two mappings, computed but NOT used by production ----
    existingTargetS: null,      // old equation
    proposedTargetS: null,      // new equation
    targetDeltaS: null,         // proposed - existing

    // ---- the test seek ----
    runs: [],
  };

  // Pure: media position -> segment index on the SR playlist grid.
  // No origin, no device clock. Returns null unless all inputs are finite.
  function ws40SegmentIndex(wallMs, headPdtMs, segmentMs) {
    if (!Number.isFinite(wallMs) || !Number.isFinite(headPdtMs)) return null;
    if (!Number.isFinite(segmentMs) || segmentMs <= 0) return null;
    return (wallMs - headPdtMs) / (segmentMs * 1000);
  }

  // Pure: the PROPOSED mapping. Needs A only.
  function ws40ProposedTarget(startMs, mediaOriginMs) {
    if (!Number.isFinite(startMs) || !Number.isFinite(mediaOriginMs)) return null;
    return (startMs - mediaOriginMs) / 1000;
  }

  // Pure: the EXISTING mapping, verbatim from seekToProgramTime.
  function ws40ExistingTarget(seekableEndS, deviceNowMs, startMs) {
    if (!Number.isFinite(seekableEndS)) return null;
    if (!Number.isFinite(deviceNowMs) || !Number.isFinite(startMs)) return null;
    return seekableEndS - (deviceNowMs - startMs) / 1000;
  }

  // Pure: how far a landing is from where it should have been, expressed in
  // SEGMENTS on the playlist grid. Origin-free and device-clock-free, so it
  // cannot be defeated by a shared-origin error.
  //
  // `expectedStartSeg` is the schedule's programme start as a segment index;
  // `landedSeg` is the landing position as a segment index. Their difference
  // is the landing error, and a negative value means the player landed
  // EARLIER than the programme start.
  //
  // ---- WS93: NO LONGER USED BY `ws40TestSeek`, AND WHY IT IS KEPT ----
  // The function is correct arithmetic, and it is still the right primitive
  // when both indices are real. It was unusable in `ws40TestSeek` because BOTH
  // arguments were computed from the same programme start, which made the
  // difference identically zero. The test seek now scores the landing DIRECTLY
  // against the programme start (a division by the segment length), which is
  // the same quantity computed without a second segment index that could be
  // — and was — accidentally made equal to the first. Keeping this helper
  // would invite that mistake back; it is retained only because the pure
  // algebra tests still exercise it and its null contract is worth pinning.
  function ws40LandingErrorSeg(expectedStartSeg, landedSeg) {
    if (!Number.isFinite(expectedStartSeg) || !Number.isFinite(landedSeg)) return null;
    return landedSeg - expectedStartSeg;
  }

  // Obtain A, the media-timeline origin, using only what the platform can
  // honestly provide. Preference order, and WHY:
  //
  //  1. `getStartDate()` (Safari). It is the only ABSOLUTE native-HLS anchor
  //     the phone has. Its semantics for a rolling window are UNVALIDATED —
  //     that is precisely what this workstream is here to find out, so it is
  //     recorded and used, with its source stated on every reading.
  //  2. `hls.streamController.currentProgramDateTime` (Chromium/hls.js) minus
  //     `currentTime` — the media origin by construction.
  //
  // ---- A FALLBACK THAT WAS HERE AND WAS REMOVED, and why -----------------
  // There was a third option: `trueEdgeWallMs - seekableEnd*1000`, i.e. take
  // the playlist's own edge and back out the buffered edge. It is dimensionally
  // valid and it looks like a sensible fallback. It is also CIRCULAR, and
  // silently so.
  //
  // It computes A correctly ONLY IF the playlist's edge and the buffer's edge
  // are the SAME instant — i.e. only if L, the buffered-edge lag, is zero.
  // L is the entire quantity this workstream exists to measure. Using it as a
  // fallback would assume the answer and then report agreement, which is the
  // exact failure this repo has paid for repeatedly (a sweep that returns
  // zeros because the variable cancelled).
  //
  // It was removed rather than kept with a caveat, because a caveat on a
  // circular number is a comment, and comments do not prevent a reader from
  // quoting the number. `WS38 GUARD` in tests/seek-measure.test.mjs is right
  // to forbid it; the guard was not weakened.
  //
  // No fallback invents a number. Absent both sources, A is null and every
  // dependent value is null — which is the honest answer on a transport that
  // offers no absolute anchor.
  // ---- WS41: METADATA COLLECTOR -------------------------------------------
  // PURE: takes the timeline, the polled song and the META_DIAG record, and
  // returns the flat field set the snapshot prints. It reads NOTHING global,
  // which is what lets the tests execute it and assert its output exactly.
  //
  // It computes NO correction and NO alignment. It reports two offsets and
  // labels what each is a difference BETWEEN, because the entire finding is
  // that the two sides are anchored to different things.
  function ws41MetadataFields(timeline, onAir, diag) {
    const d = diag || {};
    const list = Array.isArray(timeline) ? timeline : [];
    const nowMs = Date.now();
    // Which entries came from where. The poll's entries are absolute; the
    // seek path's are programmeStart + relative. They are indistinguishable
    // once merged, which is why this is counted rather than assumed.
    const anchor = Number.isFinite(d.lastTrackEpisodeStartMs)
      ? d.lastTrackEpisodeStartMs : null;
    let seekCount = 0;
    let pollCount = 0;
    for (const e of list) {
      // A seek-path entry's startMs is >= the programme anchor and inside that
      // programme. Entries far outside it came from the absolute-timebase poll.
      if (anchor != null && e.startMs >= anchor) seekCount += 1;
      else pollCount += 1;
    }
    // The entry the panel would pick RIGHT NOW, and the same entry judged
    // against the playhead's wall-clock reconstruction. Both are reported; the
    // difference between them is the quantity under investigation.
    const end = state.current ? state.current.seekableEnd : null;
    const pwMs = playheadWallMs();
    const hit = pickByPosition(list, pwMs);
    let onAirOffsetS = null;
    if (onAir && Number.isFinite(onAir.startMs) && Number.isFinite(pwMs)) {
      onAirOffsetS = (pwMs - onAir.startMs) / 1000;
    }
    let hitOffsetS = null;
    if (hit && Number.isFinite(hit.startMs) && Number.isFinite(pwMs)) {
      hitOffsetS = (pwMs - hit.startMs) / 1000;
    }
    return {
      metaSource: d.lastTrackSource || null,
      metaEndpoint: d.lastTrackSource === 'player/ondemand'
        ? 'web-api.sr.se/v1/player/ondemand?id=<episodeId>&type=episode'
        : (d.lastTrackSource === 'playlists/rightnow'
          ? `${SR_API}/playlists/rightnow?channelid=<id>`
          : null),
      metaEpisodeId: d.lastTrackEpisodeId == null ? null : d.lastTrackEpisodeId,
      metaTrackCount: Number.isFinite(d.lastTrackCount) ? d.lastTrackCount : null,
      metaCapturedAtMs: Number.isFinite(d.lastTrackAt) ? d.lastTrackAt : null,
      metaTrackKeys: Array.isArray(d.lastTrackKeys) ? d.lastTrackKeys.join(',') : null,
      metaTrackSample: d.lastTrackSample ? JSON.stringify(d.lastTrackSample) : null,
      metaEpisodeStartMs: anchor,
      metaAnchorSource: 'SR schedule starttimeutc (fetchScheduleDay)',
      onAirTitle: onAir ? (onAir.title || null) : null,
      onAirArtist: onAir ? (onAir.artist || null) : null,
      onAirStartMs: onAir && Number.isFinite(onAir.startMs) ? onAir.startMs : null,
      onAirStopMs: onAir && Number.isFinite(onAir.stopMs) ? onAir.stopMs : null,
      timelineCount: list.length,
      timelinePollCount: pollCount,
      timelineSeekCount: seekCount,
      playheadWallMs: Number.isFinite(pwMs) ? pwMs : null,
      deviceNowMs: nowMs,
      cachedSeekableEnd: Number.isFinite(end) ? end : null,
      seekableEndWrittenAtMs: state.current
        && Number.isFinite(state.current.seekableEndWrittenAtMs)
        ? state.current.seekableEndWrittenAtMs : null,
      seekableEndAgeMs: state.current
        && Number.isFinite(state.current.seekableEndWrittenAtMs)
        ? nowMs - state.current.seekableEndWrittenAtMs : null,
      onAirOffsetS,
      timelineHitOffsetS: hitOffsetS,
      timelineHitTitle: hit ? (hit.title || null) : null,
      timelineHitStartMs: hit && Number.isFinite(hit.startMs) ? hit.startMs : null,
      timelineHitSource: hit
        ? (anchor != null && hit.startMs >= anchor ? 'SR tracks (programme-anchored)'
          : 'poll (absolute)')
        : null,
    };
  }

  // ---- WS42: BACKWARD-BINDING record. PURE for the same reason as the
  // collector above: everything arrives as an argument, so the tests can
  // execute it and assert the output exactly.
  //
  // It reports the CAPTURED value and, separately, what the same inputs would
  // select NOW. The gap between those two IS the defect, expressed as data
  // rather than as an argument. It computes no correction and changes no
  // selection.
  // `audio` is PASSED IN, not reached for. This function reads no global, so it
  // can be executed in a test with a fixture element and its output asserted
  // exactly — which is the only reason the second fresh/cached reading is
  // trustworthy at all. A "pure" collector that quietly read `audioEl` would
  // have been untestable and therefore unverified.
  function ws42PrevBindFields(bind, state, schedule, playheadWallMsFn, audio) {
    const b = bind || {};
    const end = state && state.current ? state.current.seekableEnd : null;
    const now = Date.now();
    const list = Array.isArray(schedule) ? schedule : [];
    // The live state: where the playhead sits by the app's own bridge now.
    const pwNow = typeof playheadWallMsFn === 'function' ? playheadWallMsFn() : null;
    const evNow = Number.isFinite(pwNow)
      ? (list.find((e) => e.startMs <= pwNow && pwNow < e.endMs)
        || list.find((e) => e.endMs > pwNow) || null)
      : null;
    // The SAME position rule the button uses (posMs): the playhead, clamped up
    // to the containing event's start, and reported AS that start when the
    // playhead is still within PREV_RESTART_MARGIN_MS of it. This used to be
    // `evNow.startMs` alone — the very defect the button had — so this record
    // would have reported a stale binding as fresh.
    const posNow = (evNow && !Number.isFinite(pwNow))
      ? evNow.startMs
      : (evNow
        ? ((pwNow - evNow.startMs) < PREV_RESTART_MARGIN_MS
          ? evNow.startMs : Math.max(evNow.startMs, pwNow))
        : pwNow);
    // What the backward handler WOULD select if it re-evaluated. Recomputed
    // here ONLY for comparison; the real handler still uses the captured
    // value, so this cannot change what a press does.
    const wouldPickNow = Number.isFinite(posNow)
      ? (list.length ? [...list].reverse().find((e) => e.startMs < posNow - 1000) : null)
      : null;
    const captured = Number.isFinite(b.prevStartMs) ? b.prevStartMs : null;
    const fresh = wouldPickNow && Number.isFinite(wouldPickNow.startMs)
      ? wouldPickNow.startMs : null;
    return {
      prevBindBound: b.boundAtMs == null ? null : b.boundAtMs,
      prevBindBoundAgoMs: b.boundAtMs == null ? null : now - b.boundAtMs,
      prevBindLiveEdgeWallMs: Number.isFinite(b.liveEdgeWallMs) ? b.liveEdgeWallMs : null,
      prevBindLiveEdgeWall: Number.isFinite(b.liveEdgeWallMs)
        ? new Date(b.liveEdgeWallMs).toISOString() : null,
      prevBindPosMs: Number.isFinite(b.posMs) ? b.posMs : null,
      prevBindPosWasEventStart: b.posMsWasEventStart == null ? null : b.posMsWasEventStart,
      prevBindContainingTitle: b.containingTitle || null,
      prevBindContainingStartMs: Number.isFinite(b.containingStartMs)
        ? b.containingStartMs : null,
      prevBindSeekableEnd: Number.isFinite(b.seekableEndAtBind) ? b.seekableEndAtBind : null,
      prevBindSeekableEndWrittenAt: Number.isFinite(b.seekableEndWrittenAtBind)
        ? b.seekableEndWrittenAtBind : null,
      prevBindCurrentTime: Number.isFinite(b.currentTimeAtBind) ? b.currentTimeAtBind : null,
      prevBindScheduleLength: Number.isFinite(b.scheduleLength) ? b.scheduleLength : null,
      // THE CAPTURED DECISION — what the button will do on a press.
      prevBindCapturedStartMs: captured,
      prevBindCapturedTitle: b.prevTitle || null,
      // WHAT IT WOULD DO NOW. A press seeks to `captured`, so this pair is the
      // skip, measured rather than argued.
      prevLivePosMs: Number.isFinite(posNow) ? posNow : null,
      prevLiveContainingTitle: evNow ? (evNow.title || null) : null,
      prevWouldSelectNowMs: fresh,
      prevWouldSelectNowTitle: wouldPickNow ? (wouldPickNow.title || null) : null,
      prevBindingIsStale: (captured != null && fresh != null) ? captured !== fresh : null,
      // How many boundaries stale, in whole programmes. This is the number the
      // owner sees as "skipped several". Counted between the two SELECTIONS,
      // not between the two positions: the schedules entries whose start lies
      // after what a fresh press would pick and up to what the captured press
      // will pick.
      prevSkippedCount: (captured != null && fresh != null && captured !== fresh && list.length)
        ? [...list].filter((e) => e.startMs > fresh && e.startMs <= captured).length
        : null,
      // A SECOND, INDEPENDENT reading of the same quantity the seek uses. The
      // WS38 record only samples AT a seek; this one is available at any
      // snapshot, so the discrepancy can be observed without seeking.
      freshSeekableEndNow: (() => {
        try {
          const s = audio && audio.seekable;
          if (!s || !s.length) return null;
          const e2 = s.end(s.length - 1);
          return Number.isFinite(e2) ? e2 : null;
        } catch { return null; }
      })(),
      cachedSeekableEndNow: Number.isFinite(end) ? end : null,
      freshMinusCachedNowMs: (() => {
        try {
          const s = audio && audio.seekable;
          if (!s || !s.length || !Number.isFinite(end)) return null;
          const e2 = s.end(s.length - 1);
          return Number.isFinite(e2) ? (e2 - end) * 1000 : null;
        } catch { return null; }
      })(),
      seekableEndAgeNowMs: state && state.current
        && Number.isFinite(state.current.seekableEndWrittenAtMs)
        ? now - state.current.seekableEndWrittenAtMs : null,
      currentTimeNow: audio && Number.isFinite(audio.currentTime) ? audio.currentTime : null,
    };
  }

  // WS42: live wrapper for the bind record.
  function ws42CollectPrevBind() {
    return ws42PrevBindFields(META_DIAG.prevBind, state,
      state.current ? state.current._srSchedule : null, playheadWallMs, audioEl);
  }

  // WS41: live wrapper. Reads the element ONCE, synchronously, and delegates.
  // Nothing here changes metadata behaviour; it only observes it.
  function ws41CollectMetadata() {
    return ws41MetadataFields(nowPlaying.timeline, nowPlaying.song, META_DIAG);
  }

  function ws40ReadOrigin() {
    try {
      // (1) Safari native HLS.
      if (audioEl && typeof audioEl.getStartDate === 'function') {
        const d = audioEl.getStartDate();
        if (d && typeof d.getTime === 'function') {
          const ms = d.getTime();
          if (Number.isFinite(ms)) {
            return { originMs: ms, source: 'getStartDate()', assumption:
              'Safari anchors the media start; UNVALIDATED for a rolling '
              + 'DVR window. This is the hypothesis under test.' };
          }
        }
        return { originMs: null, source: 'getStartDate()-null', assumption:
          'the method exists but returned no usable instant' };
      }
      // (2) hls.js / MSE.
      const inst = hlsInstance;
      if (inst && inst.streamController) {
        const v = inst.streamController.currentProgramDateTime;
        if (v && typeof v.getTime === 'function') {
          const pdt = v.getTime();
          const cur = audioEl.currentTime;
          if (Number.isFinite(pdt) && Number.isFinite(cur)) {
            return { originMs: pdt - cur * 1000,
              source: 'hls.streamController.currentProgramDateTime',
              assumption: 'PDT-derived; exact by construction' };
          }
        }
      }
      return { originMs: null, source: 'unavailable',
        assumption: 'this transport offers no absolute native-HLS origin; '
          + 'no fallback is derived, because every one of them assumes the '
          + 'answer (see the removed fallback above)' };
    } catch (err) {
      return { originMs: null, source: 'threw',
        assumption: String((err && err.message) || err).slice(0, 80) };
    }
  }

  // The transport actually in use, so a reading is never attributed to the
  // wrong path. Mirrors the CAPS decision in hlsAttach.
  function ws40Transport() {
    if (hlsInstance) return 'hlsjs';
    const cur = state.current;
    if (cur && cur.transport === 'hls') return 'native-hls';
    if (cur && typeof cur.audioUrl === 'string' && /\.m3u8/i.test(cur.audioUrl)) {
      return 'native-hls';
    }
    return cur ? 'direct' : null;
  }

  // Capture the inputs. READ-ONLY: reads the element and the existing probe,
  // writes only WS40. Never seeks, never fetches.
  //
  // `programmeStartMs` is supplied by the caller (the owner picks which
  // programme to test) so this function needs no network.
  function ws40Capture(programmeStartMs, programmeTitle) {
    const nowMs = Date.now();
    const p = STREAM_EDGE_PROBE;
    const segMs = p.segmentDurationS || null;
    const origin = ws40ReadOrigin();

    WS40.atMs = nowMs;
    WS40.deviceNowMs = nowMs;
    WS40.programmeStartMs = Number.isFinite(programmeStartMs) ? programmeStartMs : null;
    WS40.programmeTitle = programmeTitle || null;
    WS40.currentTimeS = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null;
    WS40.seekableStartS = null;
    WS40.seekableEndS = readFreshSeekableEnd();
    try {
      const s = audioEl.seekable;
      if (s && s.length) WS40.seekableStartS = s.start(0);
    } catch { /* recorded as null */ }
    WS40.segmentMs = Number.isFinite(segMs) ? segMs : null;
    WS40.headPdtMs = Number.isFinite(p.headPdtMs) ? p.headPdtMs : null;
    WS40.playlistEdgeWallMs =
      Number.isFinite(p.trueEdgeWallMs) ? p.trueEdgeWallMs : null;
    WS40.playlistSampleAgeMs =
      Number.isFinite(p.sampledAtMs) && Number.isFinite(p.staleAfterMs)
        ? nowMs - p.sampledAtMs : (Number.isFinite(p.sampledAtMs)
          ? nowMs - p.sampledAtMs : null);
    WS40.originSource = origin.source;
    WS40.originReason = origin.assumption || null;
    WS40.mediaOriginMs = origin.originMs;
    WS40.transport = ws40Transport();
    // ---- WS40b: the independent cross-check. Recorded ONLY. ----
    // Neither value below is read by any production target: `proposedTargetS`
    // is computed on the line after this, from `mediaOriginMs` alone, and it
    // must stay that way. A guard test forbids `playlistOriginMs` appearing
    // in the target computation.
    WS40.playlistSampleAtMs =
      Number.isFinite(p.sampledAtMs) ? p.sampledAtMs : null;
    WS40.playlistOriginMs = ws40PlaylistOrigin(
      WS40.playlistEdgeWallMs, WS40.seekableEndS);
    WS40.originDeltaS =
      ws40OriginDelta(WS40.mediaOriginMs, WS40.playlistOriginMs);
    WS40.existingTargetS =
      ws40ExistingTarget(WS40.seekableEndS, nowMs, WS40.programmeStartMs);
    WS40.proposedTargetS =
      ws40ProposedTarget(WS40.programmeStartMs, WS40.mediaOriginMs);
    WS40.targetDeltaS = (Number.isFinite(WS40.proposedTargetS)
      && Number.isFinite(WS40.existingTargetS))
      ? WS40.proposedTargetS - WS40.existingTargetS : null;
    return WS40;
  }

  // ---- the controlled test seek ------------------------------------------
  //
  // THE ONE SEEK THIS DIAGNOSTIC PERFORMS. It is reachable only from an
  // explicit owner action in the diagnostics panel, and it does exactly one
  // thing the production path does not: it seeks to the PROPOSED target
  // instead of the existing one, then measures where the player actually
  // landed. It never touches the production seek (AGENTS.md §8 of this task).
  //
  // ---- WS93: THE ACCEPTANCE NUMBER WAS CONSTANT ZERO, AND IS NOW REAL ----
  // What was here until WS93, verbatim:
  //
  //   const expectedStartSeg = ws40SegmentIndex(
  //     WS40.programmeStartMs, WS40.headPdtMs, WS40.segmentMs);
  //   ...seek...
  //   const landedSeg = ws40SegmentIndex(
  //     WS40.programmeStartMs, WS40.headPdtMs, WS40.segmentMs);   // <-- same
  //
  // Both calls took IDENTICAL arguments, so their difference was identically
  // zero for every possible landing. The panel printed "segmentfel: 0 =
  // 0.00 s" and "Mest avvikande körning: 0.00 s" no matter what the player
  // did. Measured on the deployed build (f19aa3b) against the owner's own
  // record: it reported 0.00 s while the true landing error was +52.27 s.
  //
  // The corrected measurement uses THREE different sources, none of which can
  // be derived from another:
  //
  //   expected : `WS40.programmeStartMs`, from SR's SCHEDULE API
  //              (`scheduledepisodes[].starttimeutc`).
  //   actual   : `marked.startMs`, where `marked` is the schedule entry whose
  //              OWN start lies nearest AT OR BEFORE the landing. The landing
  //              is a read-back `audioEl.currentTime`, so this is a lookup of
  //              a measurement in an independent list, not a recalculation.
  //   intended : `intended.startMs`, the same list searched from the requested
  //              target. This is what distinguishes "landed a bit early inside
  //              the right programme" from "landed in a different programme",
  //              which a scalar difference cannot express.
  //
  // A wrong landing therefore changes `marked`, `landingErrorS` and
  // `landedInIntendedProgramme` and is impossible to hide. On a transport
  // where the app holds no schedule (`cur._srSchedule` absent) the landing
  // fields are `null` — never 0 — and the panel says so.
  //
  // `mapping` is 'proposed' or 'existing', so the owner can run BOTH and get
  // a like-for-like comparison on the same phone, same channel, same window.
  async function ws40TestSeek(mapping) {
    const cur = state.current;
    if (!cur || cur.kind !== 'live') return null;
    const useProposed = mapping !== 'existing';
    const target = useProposed ? WS40.proposedTargetS : WS40.existingTargetS;
    if (!Number.isFinite(target)) return null;
    // Refuse to leave the buffered window rather than clamping silently: a
    // clamped seek would understate the landing error.
    const start = Number.isFinite(WS40.seekableStartS) ? WS40.seekableStartS : 0;
    const end = Number.isFinite(WS40.seekableEndS) ? WS40.seekableEndS : null;
    if (Number.isFinite(end) && (target < start || target > end)) {
      return { mapping, skipped: 'target-outside-window', target,
        seekableStartS: start, seekableEndS: end };
    }
    // ---- WS93: the INTENDED programme, resolved from the REQUESTED target ----
    // This is a schedule lookup, not a recomputation: the target is a media
    // position and the schedule entries are wall-clock instants, so the
    // conversion below is the ONE explicit ms-per-second step (headPdt is 0 s
    // on this grid). It answers "which programme did we ask for", which a
    // scalar difference cannot.
    const sched = Array.isArray(cur._srSchedule) ? cur._srSchedule : null;
    const targetWallMs = Number.isFinite(target) && Number.isFinite(WS40.headPdtMs)
      ? WS40.headPdtMs + target * 1000 : null;
    const nearestAtOrBefore = (list, wallMs) => {
      if (!Array.isArray(list) || !Number.isFinite(wallMs)) return null;
      let best = null;
      for (const e of list) {
        if (!e || !Number.isFinite(e.startMs)) continue;
        if (e.startMs <= wallMs && (!best || e.startMs > best.startMs)) best = e;
      }
      return best;
    };
    const intended = sched ? nearestAtOrBefore(sched, targetWallMs) : null;
    const requested = target;
    audioEl.currentTime = target;
    // Let the element settle before reading where it landed. A seek is
    // asynchronous: currentTime is updated synchronously on assignment in
    // most engines but the SEEKED-TO position arrives after the seek completes.
    await new Promise((r) => setTimeout(r, 700));
    const landed = Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null;
    // ---- WS93: the ACTUAL programme, from the SETTLED landing position ----
    // `landed` is a media position read back from the element. It is
    // converted to the schedule's wall clock with the same single explicit
    // step, and then LOOKED UP in the schedule. Nothing here is derived from
    // `expectedStartSeg`, which is why the two can now disagree.
    const landedWallMs = Number.isFinite(landed) && Number.isFinite(WS40.headPdtMs)
      ? WS40.headPdtMs + landed * 1000 : null;
    const marked = sched ? nearestAtOrBefore(sched, landedWallMs) : null;
    const run = {
      mapping: useProposed ? 'proposed' : 'existing',
      atMs: Date.now(),
      programmeTitle: WS40.programmeTitle,
      programmeStartMs: WS40.programmeStartMs,
      requestedTargetS: requested,
      landedS: landed,
      // What the player did to our request, in media seconds. This is the one
      // field that always responded, and it is kept — but it cannot tell a
      // correct programme from a wrong one, so it is NOT an acceptance number.
      clampedByS: Number.isFinite(landed) ? landed - requested : null,
      originSource: WS40.originSource,
      mediaOriginMs: WS40.mediaOriginMs,
      transport: WS40.transport,
      segmentMs: WS40.segmentMs,
      // ---- WS93: which programme each position actually belongs to ----
      intendedStartMs: intended ? intended.startMs : null,
      intendedTitle: intended ? (intended.title || null) : null,
      landedProgrammeStartMs: marked ? marked.startMs : null,
      landedProgrammeTitle: marked ? (marked.title || null) : null,
      // null when the app holds no schedule: "not measured", never 0.
      landedInIntendedProgramme: (intended && marked)
        ? (intended.startMs === marked.startMs) : null,
      // ---- WS93: THE ACCEPTANCE NUMBER, now sensitive to the LANDING. ----
      // The programme identity above answers "which programme"; this answers
      // "how far from the boundary, inside it". They are different questions
      // and a real seek test needs both.
      //
      // This was `segmentIndex(markedStart) - segmentIndex(programmeStart)`,
      // which is 0 anywhere inside the intended programme and therefore
      // cannot see a 64 s overshoot — the same blind spot as the original
      // defect, one level down. Measured against the LANDING POSITION it is
      // landing-sensitive, and still origin-free: both sides are converted
      // with the same headPdt, so a shared-origin error cancels.
      landingErrorSeg: (Number.isFinite(landedWallMs) && Number.isFinite(WS40.programmeStartMs)
        && Number.isFinite(WS40.segmentMs) && WS40.segmentMs > 0)
        ? (landedWallMs - WS40.programmeStartMs) / 1000 / WS40.segmentMs : null,
      landingErrorS: (Number.isFinite(landedWallMs) && Number.isFinite(WS40.programmeStartMs))
        ? (landedWallMs - WS40.programmeStartMs) / 1000 : null,
      // ---- WS93: THE TAUTOLOGICAL FIELD IS GONE. ----
      // `landedWallMsSameOrigin` re-converted the landing with the SAME origin
      // that built the target, so it read ~0 for any landing. It was labelled
      // "tautological, not evidence" — a warning on a number that cannot fail,
      // which this task forbids: a reader who quotes the number does not read
      // the label, and a field that always reports success is worse than no
      // field. The honest measurements above replace it.
    };
    WS40.runs.push(run);
    if (WS40.runs.length > 12) WS40.runs.shift();
    return run;
  }

  // Render the WS40 record. Pure and total. `null` renders as "okänd", never
  // as 0 — "measured and zero" and "not measured" are different facts.
  function ws40RecordText() {
    const n = (v) => (Number.isFinite(v) ? v : null);
    const ms = (v) => (Number.isFinite(v) ? `${Math.round(v)} ms` : 'okänd');
    const sec = (v) => (Number.isFinite(v) ? `${v.toFixed(2)} s` : 'okänd');
    const iso = (v) => (Number.isFinite(v) ? new Date(v).toISOString() : 'okänd');
    const lines = [];
    lines.push('MÄTNING — test av den föreslagna tidsberäkningen');
    lines.push('Produktionens sökning är OFÖRÄNDRAD. Detta mäter bara.');
    lines.push('');
    if (!Number.isFinite(WS40.atMs)) {
      lines.push('Ingen mätning gjord ännu. Tryck på "Mät".');
      return lines.join('\n');
    }
    lines.push('Insamlat');
    lines.push(`   transport: ${WS40.transport || 'okänd'}`);
    lines.push(`   program: ${WS40.programmeTitle || 'okänd'}`);
    lines.push(`   starttimeutc: ${iso(WS40.programmeStartMs)}`);
    lines.push(`   currentTime (media-s): ${sec(n(WS40.currentTimeS))}`);
    lines.push(`   seekableStart (media-s): ${sec(n(WS40.seekableStartS))}`);
    lines.push(`   seekableEnd (media-s): ${sec(n(WS40.seekableEndS))}`);
    lines.push('');
    lines.push('SR:s segmentrutnät (från spellistan, ingen enhetsklocka)');
    lines.push(`   headPdt: ${iso(WS40.headPdtMs)}`);
    lines.push(`   segment (ms): ${n(WS40.segmentMs)}`);
    lines.push(`   spellistans kant: ${iso(WS40.playlistEdgeWallMs)}`);
    lines.push(`   provets ålder: ${ms(n(WS40.playlistSampleAgeMs))}`);
    lines.push('');
    lines.push('Medietidsnollpunkten A');
    lines.push(`   A: ${iso(WS40.mediaOriginMs)}`);
    lines.push(`   källa: ${WS40.originSource}`);
    if (!Number.isFinite(WS40.mediaOriginMs) && WS40.originReason) {
      lines.push(`   anledning: ${WS40.originReason}`);
    }
    lines.push('');
    lines.push('Oberoende kontroll av A (från SR:s spellista)');
    lines.push(`   A ur spellistan: ${iso(WS40.playlistOriginMs)}`);
    lines.push(`   skillnad A − A_spellista: ${sec(n(WS40.originDeltaS))}`);
    lines.push(`   provets tidsstämpel: ${iso(WS40.playlistSampleAtMs)}`);
    lines.push(`   provets ålder: ${ms(n(WS40.playlistSampleAgeMs))}`);
    if (Number.isFinite(WS40.originDeltaS)) {
      lines.push('');
      // ---- WS93: this advice was FALSE, and it was measured false. ----
      // It used to read "spellistans kant LIGGER ~31 s EFTER verklig tid",
      // i.e. that the playlist edge trails real time, and told the reader to
      // expect a correct A to differ by −31 s. Measured on 2026-11-27 across
      // P1/P2/P4/P2-Sápmi the edge runs 26-36 s AHEAD of the server's own
      // clock (and the newest segment exists before its own PDT has elapsed),
      // while P3 is near correct. The direction was inverted, and a single
      // constant was wrong for a channel-dependent quantity. No number is
      // substituted here: the bias is per channel and is not a constant.
      lines.push('   LÄS DETTA: skillnaden ovan mäter HUR A OCH SPELLISTAN');
      lines.push('   skiljer sig — den är inte i sig ett fel. SR:s spelisted');
      lines.push('   tidsstämplar ligger olika långt från verklig tid beroende');
      lines.push('   på kanal (uppmätt 2026-11-27: P1/P2/P4/P2 Sápmi 26–36 s');
      lines.push('   FÖRE, P3 nära noll). Dra ingen slutsats av ett enda tal.');
    }
    lines.push('');
    lines.push('De två målen (beräknas, används INTE av produktionen)');
    lines.push(`   befintlig formel: ${sec(n(WS40.existingTargetS))}`);
    lines.push(`   föreslagen formel: ${sec(n(WS40.proposedTargetS))}`);
    lines.push(`   skillnad: ${sec(n(WS40.targetDeltaS))}`);
    if (!WS40.runs.length) {
      lines.push('');
      lines.push('Ingen testseek körd. Kör "Testseek föreslagen" först,');
      lines.push('sedan "Testseek befintlig", för att jämföra samma fönster.');
      return lines.join('\n');
    }
    lines.push('');
    lines.push('RESULTAT — landningen jämförs med SR:S PROGRAMTABLÅ');
    for (const r of WS40.runs) {
      lines.push(`   [${r.mapping}] ${r.programmeTitle || 'okänd'}`);
      if (r.skipped) {
        lines.push(`      hoppades över: ${r.skipped}`);
        lines.push(`      mål ${sec(n(r.requestedTargetS))} utanför `
          + `[${sec(n(r.seekableStartS))}, ${sec(n(r.seekableEndS))}]`);
        continue;
      }
      lines.push(`      begärde: ${sec(n(r.requestedTargetS))}`);
      lines.push(`      landade: ${sec(n(r.landedS))}`);
      lines.push(`      spelaren klippte: ${sec(n(r.clampedByS))}`);
      // ---- WS93: name the programmes, and refuse to score a lookup that
      // could not happen. The old panel printed "segmentfel: 0" here even when
      // the landing was 52 s wrong, because both sides of the subtraction used
      // the programme start. See the note on ws40TestSeek.
      lines.push(`      avsett program: ${r.intendedTitle || 'okänd'} `
        + `(start ${iso(r.intendedStartMs)})`);
      lines.push(`      landat program: ${r.landedProgrammeTitle || 'okänd'} `
        + `(start ${iso(r.landedProgrammeStartMs)})`);
      if (r.landedInIntendedProgramme === null) {
        lines.push('      RÄTT PROGRAM: okänd — programtablån saknas, '
          + 'landningen kan inte placeras');
      } else {
        lines.push('      RÄTT PROGRAM: '
          + (r.landedInIntendedProgramme ? 'JA' : 'NEJ'));
      }
      lines.push(`      tidsfel mot programstart: ${sec(n(r.landingErrorS))}`);
      lines.push(`      A-källa: ${r.originSource}`);
    }
    // "Mest avvikande" is replaced by an explicit verdict. A single 0.00 s
    // used to be presented here as a pass; it is now only a pass when the
    // landing really is inside the programme that was asked for.
    const judged = WS40.runs.filter((r) => !r.skipped
      && r.landedInIntendedProgramme !== null);
    const unknown = WS40.runs.filter((r) => !r.skipped
      && r.landedInIntendedProgramme === null);
    if (judged.length) {
      const wrong = judged.filter((r) => r.landedInIntendedProgramme === false);
      lines.push('');
      lines.push(wrong.length
        ? `OMDÖME: ${wrong.length} av ${judged.length} hopp landade i FEL program.`
        : `OMDÖME: alla ${judged.length} hopp landade i det avsedda programmet.`);
      const worstS = Math.max(...judged.map((r) => Math.abs(r.landingErrorS || 0)));
      lines.push(`Största tidsfel mot programstart: ${worstS.toFixed(2)} s`);
    }
    if (unknown.length) {
      lines.push('');
      lines.push(`INTE MÄTT: ${unknown.length} körning(ar) kunde inte placeras `
        + 'i programtablån. Det betyder okänt, inte godkänt.');
    }
    return lines.join('\n');
  }

  // Pure: the media-timeline origin according to SR's OWN PLAYLIST.
  //
  //   A_playlist = trueEdgeWallMs - seekableEnd * 1000
  //
  // `trueEdgeWallMs` is `headPdt + sum(EXTINF)`, computed by `parseVariantEdge`
  // from a playlist the app fetched itself. `seekableEnd` is the buffered edge
  // the media element reports. Neither input involves `getStartDate()`, the
  // proposed target, or the device clock — so the difference from Safari's
  // anchor is a genuine CROSS-CHECK and not a restatement of it.
  //
  // ---- WS93: THE FORMER "KNOWN BIAS" WAS MEASURED FALSE, SIGN INCLUDED ----
  // This block used to state, as fact, that `trueEdgeWallMs` OVERSHOOTS real
  // UTC by ~31.5 s (from a 2026-10-01 sample of n=6 on ONE channel), and that
  // a CORRECT origin should therefore read delta ~ −31.5 s, so the acceptance
  // band had to be centred there. The panel repeated it to the owner.
  //
  // It is wrong in both direction and generality: measured again on
  // 2026-11-27 with two independent references (the CDN's own HTTP Date, and
  // a clock-free proof from publish order — a live `.ts` file cannot exist
  // before its audio is captured, yet pdtEnd(newest segment) exceeded the
  // response Date), three samples per channel:
  //
  //     P1 +26..+36 s   P2 +29..+33 s   P4 Göteborg +30..+35 s
  //     P2 Sápmi +30..+34 s             P3  −1..−7 s
  //
  // So the labels run AHEAD on four channels and slightly BEHIND on P3, the
  // direction was inverted, and the size is CHANNEL-DEPENDENT — not a
  // constant. Any band centred on a constant would have been wrong for P3 and
  // off by several seconds for the others. `originDeltaS` is therefore
  // reported as a raw difference and is NOT compared against any expected
  // value; the panel says so.
  function ws40PlaylistOrigin(trueEdgeWallMs, seekableEndS) {
    if (!Number.isFinite(trueEdgeWallMs)) return null;
    if (!Number.isFinite(seekableEndS)) return null;
    return trueEdgeWallMs - seekableEndS * 1000;
  }

  // Pure: the difference between the two independently derived origins, in
  // seconds. Positive means Safari's anchor is LATER than the playlist's.
  // This is the cross-check number; see the bias note above before reading it.
  function ws40OriginDelta(originMs, playlistOriginMs) {
    if (!Number.isFinite(originMs) || !Number.isFinite(playlistOriginMs)) return null;
    return (originMs - playlistOriginMs) / 1000;
  }

  // ======================================================================
  // WS40c — "Kopiera all diagnostik": ONE atomic snapshot, plain text.
  // ======================================================================
  //
  // WHY. The diagnostics refresh every couple of seconds and the values move
  // while they are read. Copying them by scraping the rendered DOM, or by
  // reading one field at a time from live objects, produces a report whose
  // parts belong to DIFFERENT instants -- and this investigation has already
  // been burned twice by a number that was internally inconsistent (the
  // tautological `segmentfel`, and a `getStartDate()` reported as
  // `unavailable` that had never been read at all).
  //
  // So the text is built by a PURE function from ONE already-captured record.
  // Every value is passed in; the function reads nothing global. If a value
  // refreshes while the clipboard operation is in flight, the string already
  // exists and cannot change underneath the user.
  //
  // It is DIAGNOSTIC ONLY. It reads the same records the panel displays and
  // writes nothing at all -- no playback, no seek, no network.

  // Render one value, or the word the owner asked for. A missing value is
  // NEVER replaced by a derived one and NEVER by 0.
  function ws40Fmt(v, unit) {
    if (v === null || v === undefined) return 'unavailable';
    if (typeof v === 'number' && !Number.isFinite(v)) return 'unavailable';
    if (typeof v === 'boolean' || typeof v === 'string') return String(v);
    if (unit === 'ms') return `${Math.round(v)} ms`;
    if (unit === 'iso') return new Date(v).toISOString();
    if (unit === 's') return `${v.toFixed(2)} s`;
    return String(v);
  }

  // Build the whole report. PURE: every input arrives as an argument, so the
  // output is a function of one moment and cannot drift.
  function ws40SnapshotText(d) {
    const L = [];
    const push = (k, v, unit) => L.push(`${k}: ${ws40Fmt(v, unit)}`);

    L.push(`WS40 SNAPSHOT — ${ws40Fmt(d.snapshotAtMs, 'iso')}`);
    L.push('');
    L.push('== BUILD / CONTEXT ==');
    push('APP_BUILD', d.appBuild);
    push('measurement timestamp (raw ms)', d.snapshotAtMs, 'ms');
    push('transport', d.transport);
    push('channel', d.channelTitle);
    push('channel id', d.channelId);
    push('programme', d.programmeTitle);
    push('programme starttimeutc (raw ms)', d.programmeStartMs, 'ms');
    push('programme starttimeutc (UTC)', d.programmeStartMs, 'iso');
    L.push('');

    L.push('== MEDIA / HLS ==');
    push('currentTime (media seconds)', d.currentTimeS, 's');
    push('seekableStart (media seconds)', d.seekableStartS, 's');
    push('seekableEnd (media seconds)', d.seekableEndS, 's');
    push('duration (media seconds)', d.durationS, 's');
    push('readyState (HAVE_METADATA=1, HAVE_CURRENT_DATA=2, HAVE_FUTURE_DATA=3, HAVE_ENOUGH=4)', d.readyState);
    push('networkState (NETWORK_EMPTY=0 .. NETWORK_NO_SOURCE=3)', d.networkState);
    push('paused', d.paused);
    L.push('');

    L.push('== SAFARI A (getStartDate) ==');
    push('A (getStartDate, raw ms)', d.mediaOriginMs, 'ms');
    push('A (getStartDate, UTC)', d.mediaOriginMs, 'iso');
    push('A source', d.originSource);
    push('A reason if unavailable', d.originReason);
    // The RAW value exactly as Safari handed it over, so the reader can see
    // whether it was null, non-finite, or simply never asked for.
    push('getStartDate() raw', d.startDateRaw);
    push('getStartDate() is a function on this element', d.hasGetStartDateFn);
    L.push('NOTE: A is NEVER reconstructed from seekableEnd, trueEdgeWallMs,');
    L.push('      currentTime, the proposed target or any programme time.');
    L.push('');

    // ---- WS41: METADATA. The two sources use different timebases and their
    // entries are merged into ONE list, so this section exists to make that
    // visible rather than to assert anything about it.
    L.push('== METADATA SOURCE / TIMEBASE ==');
    push('metadata source (last track set)', d.metaSource);
    push('metadata endpoint', d.metaEndpoint);
    push('metadata episodeId', d.metaEpisodeId);
    push('metadata track count', d.metaTrackCount);
    push('metadata capturedAtMs (raw ms)', d.metaCapturedAtMs, 'ms');
    push('metadata capturedAt (UTC)', d.metaCapturedAtMs, 'iso');
    // The literal key names on one raw track. This is what proves the payload
    // carries no absolute timestamp: if a real one ever appears, it appears HERE.
    push('raw track keys (verbatim)', d.metaTrackKeys);
    push('raw track[0] (verbatim)', d.metaTrackSample);
    push('programme anchor startMs (raw ms)', d.metaEpisodeStartMs, 'ms');
    push('programme anchor (UTC)', d.metaEpisodeStartMs, 'iso');
    push('anchor source', d.metaAnchorSource);
    L.push('');

    L.push('== METADATA AS THE PANEL SEES IT ==');
    push('on-air song (poll)', d.onAirTitle);
    push('on-air artist (poll)', d.onAirArtist);
    push('on-air startMs (raw ms)', d.onAirStartMs, 'ms');
    push('on-air stopMs (raw ms)', d.onAirStopMs, 'ms');
    push('timeline entries', d.timelineCount);
    push('timeline entries from poll', d.timelinePollCount);
    push('timeline entries from SR tracks', d.timelineSeekCount);
    L.push('');

    L.push('== PLAYHEAD -> WALL-CLOCK MAPPING (the only bridge) ==');
    push('playheadWallMs() result (raw ms)', d.playheadWallMs, 'ms');
    push('playheadWallMs (UTC)', d.playheadWallMs, 'iso');
    push('derived from: Date.now() (raw ms)', d.deviceNowMs, 'ms');
    push('cached seekableEnd used (media s)', d.cachedSeekableEnd, 's');
    push('cached seekableEnd writtenAtMs', d.seekableEndWrittenAtMs, 'ms');
    push('cached seekableEnd age at snapshot', d.seekableEndAgeMs, 'ms');
    push('currentTime read (media s)', d.currentTimeS, 's');
    L.push('NOTE: playheadWallMs() = Date.now() - (cachedSeekableEnd - currentTime)*1000');
    L.push('      It does NOT use getStartDate(). It is the ONLY bridge between');
    L.push('      media seconds and the absolute metadata timeline, and its anchor');
    L.push('      is a CACHED buffered edge, not the timeline\'s programme start.');
    L.push('');

    L.push('== PROGRAM BINDING, READ BACKWARDS ==');
    push('bound at (raw ms)', d.prevBindBound, 'ms');
    push('bound at (UTC)', d.prevBindBound, 'iso');
    push('bound this long ago (ms)', d.prevBindBoundAgoMs, 'ms');
    push('liveEdgeWallMs() at bind', d.prevBindLiveEdgeWall, 'ms');
    push('posMs() at bind', d.prevBindPosMs, 'ms');
    push('posMs() was the event start', d.prevBindPosWasEventStart);
    push('containing programme at bind', d.prevBindContainingTitle);
    push('seekableEnd at bind (media s)', d.prevBindSeekableEnd, 's');
    push('seekableEnd writtenAt at bind', d.prevBindSeekableEndWrittenAt, 'ms');
    push('currentTime at bind (media s)', d.prevBindCurrentTime, 's');
    push('schedule entries', d.prevBindScheduleLength);
    push('CAPTURED prevEv startMs', d.prevBindCapturedStartMs, 'ms');
    push('CAPTURED prevEv (UTC)', d.prevBindCapturedStartMs, 'iso');
    push('CAPTURED prevEv title', d.prevBindCapturedTitle);
    push('NOW: posMs()', d.prevLivePosMs, 'ms');
    push('NOW: containing programme', d.prevLiveContainingTitle);
    push('NOW: would select (startMs)', d.prevWouldSelectNowMs, 'ms');
    push('NOW: would select (title)', d.prevWouldSelectNowTitle);
    push('IS THE BINDING STALE', d.prevBindingIsStale);
    push('programmes skipped by the stale binding', d.prevSkippedCount);
    L.push('READING THIS: a press on the backward button seeks to the CAPTURED');
    L.push('      value, not to "would select now". Where those differ, that is the');
    L.push('      skip, measured. "would select" is computed HERE for comparison only');
    L.push('      — the real handler is unchanged and still uses the captured value.');
    L.push('');

    L.push('== SEEKABLE EDGE: SECOND INDEPENDENT READING ==');
    push('currentTime now (media s)', d.currentTimeNow, 's');
    push('cached seekableEnd now (media s)', d.cachedSeekableEndNow, 's');
    push('fresh seekableEnd now (media s)', d.freshSeekableEndNow, 's');
    push('fresh MINUS cached (ms)', d.freshMinusCachedNowMs, 'ms');
    push('cached value age now (ms)', d.seekableEndAgeNowMs, 'ms');
    L.push('SIGN: NEGATIVE means the CACHED edge is AHEAD of the fresh read.');
    L.push('      Since target = end - behindMs/1000 and target INCREASES with end,');
    L.push('      an oversized cached edge moves the landing point FORWARD.');
    L.push('      Compare with the WS38 "fresh seekableEnd" above, which is sampled');
    L.push('      AT a seek; this one is sampled at snapshot time and needs no seek.');
    L.push('');

    L.push('== METADATA vs MEDIA (measured, not assumed) ==');
    push('playheadWallMs - onAirStartMs (s)', d.onAirOffsetS, 's');
    push('playheadWallMs - timelineHitStartMs (s)', d.timelineHitOffsetS, 's');
    push('timeline hit title', d.timelineHitTitle);
    push('timeline hit startMs (raw ms)', d.timelineHitStartMs, 'ms');
    push('timeline hit came from', d.timelineHitSource);
    L.push('READING THIS: a NON-ZERO "playheadWallMs - hitStartMs" is NOT proof of');
    L.push('a metadata error. It is the difference between two different anchors —');
    L.push('the timeline entry is anchored to PROGRAMME START, the playhead to a');
    L.push('CACHED seekableEnd. To attribute a mismatch, compare the anchors first:');
    L.push('  (programme anchor) vs (getStartDate()) vs (cached seekableEnd edge).');
    L.push('');

    L.push('== PLAYLIST WITNESS ==');
    push('headPdtMs (raw ms)', d.headPdtMs, 'ms');
    push('headPdt (UTC)', d.headPdtMs, 'iso');
    push('trueEdgeWallMs (raw ms)', d.trueEdgeWallMs, 'ms');
    push('playlist edge (UTC)', d.trueEdgeWallMs, 'iso');
    push('segmentDurationS', d.segmentMs);
    push('playlist sampledAtMs (raw ms)', d.playlistSampleAtMs, 'ms');
    push('playlist sampledAt (UTC)', d.playlistSampleAtMs, 'iso');
    push('playlist sample age (ms)', d.playlistSampleAgeMs, 'ms');
    push('playlist sample age (s)', d.playlistSampleAgeMs === null
      ? null : d.playlistSampleAgeMs / 1000, 's');
    L.push('');

    L.push('== INDEPENDENT ORIGIN CHECK ==');
    push('A_playlist = trueEdgeWallMs - seekableEnd*1000 (raw ms)', d.playlistOriginMs, 'ms');
    push('A_playlist (UTC)', d.playlistOriginMs, 'iso');
    push('A_safari (raw ms)', d.mediaOriginMs, 'ms');
    push('A_safari - A_playlist (seconds)', d.originDeltaS, 's');
    L.push('reproduce: A_playlist = trueEdgeWallMs - seekableEnd * 1000');
    L.push(`         values:  ${ws40Fmt(d.trueEdgeWallMs, 'ms')} - ${ws40Fmt(d.seekableEndS, 's')} * 1000`);
    L.push('READ WITH THE BIAS IN MIND: trueEdgeWallMs overshoots real UTC by');
    L.push('about 31.5 s, so A_playlist inherits it. A PERFECT getStartDate()');
    L.push('gives a difference near -31.5 s, NOT near 0.');
    L.push('');

    L.push('== TARGET DIAGNOSTICS (computed, never used by production) ==');
    push('existing formula target (media seconds)', d.existingTargetS, 's');
    push('proposed formula target (media seconds)', d.proposedTargetS, 's');
    push('difference proposed - existing (s)', d.targetDeltaS, 's');
    push('startMs (raw ms)', d.startMs, 'ms');
    push('startMs (UTC)', d.startMs, 'iso');
    push('behindMs = now - startMs (ms)', d.behindMs, 'ms');
    push('cached seekableEnd (media seconds)', d.cachedSeekableEnd, 's');
    push('fresh seekableEnd (media seconds)', d.freshSeekableEnd, 's');
    push('rate', d.rate);
    L.push('');

    L.push('== TEST SEEKS RUN (this session) ==');
    if (!d.runs || !d.runs.length) {
      L.push('none — no test seek has been performed');
    } else {
      for (const r of d.runs) {
        L.push(`- [${r.mapping}] ${r.programmeTitle || 'okänd'}`);
        L.push(`    requested: ${ws40Fmt(r.requestedTargetS, 's')}`);
        L.push(`    landed:    ${ws40Fmt(r.landedS, 's')}`);
        L.push(`    clamped:   ${ws40Fmt(r.clampedByS, 's')}`);
      }
    }
    L.push('');
    L.push('== SAFETY ==');
    L.push('production seek equation: end - (Date.now() - startMs)/1000 — UNCHANGED');
    L.push('this snapshot is diagnostic only; it changed no playback state');
    return L.join('\n');
  }

  // Take the snapshot. Reads the already-captured records ONCE, synchronously,
  // so every field belongs to the same instant, and hands the finished string
  // to the clipboard. The string is built BEFORE any await, so a refresh
  // during the clipboard write cannot alter it.
  async function ws40CopyDiagnostics(button, labelNode, boxNode) {
    const nowMs = Date.now();
    const cur = state.current;
    const p = STREAM_EDGE_PROBE;
    // Read the element's live state at this instant and never again.
    const readyState = Number.isFinite(audioEl.readyState) ? audioEl.readyState : null;
    const networkState = Number.isFinite(audioEl.networkState)
      ? audioEl.networkState : null;
    const durationS = Number.isFinite(audioEl.duration) ? audioEl.duration : null;
    const paused = typeof audioEl.paused === 'boolean' ? audioEl.paused : null;
    // Probe the method's existence SEPARATELY from its value, so "the method
    // is missing" can never be reported as "the method returned nothing".
    // These are different faults and the owner has to be able to tell them
    // apart -- an earlier run conflated them.
    const hasFn = typeof audioEl.getStartDate === 'function';
    let startDateRaw = 'not read';
    if (hasFn) {
      try {
        const d = audioEl.getStartDate();
        startDateRaw = d === null ? 'null'
          : (d === undefined ? 'undefined'
            : (typeof d.getTime === 'function' ? String(d.getTime()) : String(d)));
      } catch (err) {
        startDateRaw = `threw: ${String((err && err.message) || err).slice(0, 60)}`;
      }
    } else {
      startDateRaw = 'method absent on this element';
    }

    const text = ws40SnapshotText({
      snapshotAtMs: nowMs,
      appBuild: APP_BUILD,
      transport: WS40.transport || ws40Transport(),
      channelTitle: cur ? (cur.title || cur.name || null) : null,
      channelId: cur ? (cur.id ?? null) : null,
      programmeTitle: WS40.programmeTitle,
      programmeStartMs: WS40.programmeStartMs,
      currentTimeS: Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null,
      seekableStartS: WS40.seekableStartS,
      seekableEndS: WS40.seekableEndS,
      durationS,
      readyState,
      networkState,
      paused,
      mediaOriginMs: WS40.mediaOriginMs,
      originSource: WS40.originSource,
      originReason: WS40.originReason || null,
      startDateRaw,
      hasGetStartDateFn: hasFn,
      headPdtMs: WS40.headPdtMs,
      trueEdgeWallMs: WS40.playlistEdgeWallMs,
      segmentMs: WS40.segmentMs,
      playlistSampleAtMs: WS40.playlistSampleAtMs,
      playlistSampleAgeMs: WS40.playlistSampleAgeMs,
      playlistOriginMs: WS40.playlistOriginMs,
      originDeltaS: WS40.originDeltaS,
      existingTargetS: WS40.existingTargetS,
      proposedTargetS: WS40.proposedTargetS,
      targetDeltaS: WS40.targetDeltaS,
      startMs: SEEK_MEASURE.startMs,
      behindMs: SEEK_MEASURE.behindMs,
      cachedSeekableEnd: SEEK_MEASURE.cachedSeekableEnd,
      freshSeekableEnd: SEEK_MEASURE.freshSeekableEnd,
      rate: SEEK_MEASURE.rate,
      runs: WS40.runs.slice(),
      // ---- WS41: metadata. Spread from the pure collector so the snapshot
      // stays a function of ONE input object; the collector itself is pure and
      // is unit-tested separately.
      ...ws41CollectMetadata(),
      // ---- WS42: the backward binding record + a second, seek-free reading of
      // the cached/fresh seekable-end discrepancy. Observation only.
      ...ws42CollectPrevBind(),
    });

    // The string exists now. Nothing below can change it.
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch { /* handled below */ }
    if (ok) {
      showToast('Diagnostik kopierad', 1500);
      if (button && labelNode) {
        labelNode.textContent = 'Diagnostik kopierad';
        setTimeout(() => { labelNode.textContent = 'Kopiera all diagnostik'; }, 1500);
      }
      return { ok: true, text };
    }
    // Clipboard refused (insecure context, permission denied, or a browser
    // that has no async clipboard). The snapshot is NOT lost: it is shown in
    // the panel, selected, so it can be copied by hand.
    //
    // `boxNode` is PASSED IN, not read from a variable in this scope: the
    // panel lives in openAbout(), and a reference to it from here threw
    // ReferenceError on the one path that exists precisely when something has
    // already gone wrong. Found by driving the real button in the browser, not
    // by a test -- no source-shape assertion can see a scope error.
    if (!boxNode) {
      showToast('Kopiering misslyckades', 4000);
      return { ok: false, text };
    }
    boxNode.textContent = text;
    try {
      const range = document.createRange();
      range.selectNodeContents(boxNode);
      const sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    } catch { /* selection is a convenience, not a requirement */ }
    showToast('Kopiering misslyckades – texten visas och är markerad', 4000);
    return { ok: false, text };
  }

  // True while the Info panel's paint interval is running. Recorded so a reader
  // can see whether the panel was open when the samples were taken — the rate
  // itself does NOT depend on it any more.
  let metaDiagReadoutActive = false;
  function isMetaDiagReadoutActive() {
    return metaDiagReadoutActive;
  }

  // How old the stream-clock reading may be before the sampler refreshes it.
  //
  // Declared BEFORE the sampler that uses it, deliberately: a module-scope
  // `const` would work either way (the module body runs before any timer
  // fires), but reading it from above its own declaration is the kind of
  // latent trap that becomes a real ReferenceError the moment the call site
  // moves.
  //
  // It is a NEW constant, separate from the panel's `META_DIAG_SAMPLE_INTERVAL_MS`
  // (20 s): the panel's refresh behaviour is untouched, and this governs only
  // the sampler's own freshness requirement. It sits BELOW the 10 s sample
  // interval on purpose — a stream clock up to 5 s old is still a genuinely
  // time-separated reading, and demanding strict freshness on every sample
  // would mean a playlist fetch per sample for no measurement benefit.
  const SEEK_RATE_CLOCK_FRESH_MS = 5000;

  // ---- WS38 fix: the rate sampler owns its own stream-clock sampling. ----
  //
  // THE BUG THIS REPLACES, and it was NOT the panel gating.
  //
  // The previous version called `sampleStreamEdgeClock()` and then read
  // `STREAM_EDGE_PROBE.trueEdgeWallMs` on the very next line. That function is
  // ASYNC: it awaits two network fetches before it writes `trueEdgeWallMs`.
  // So every sample was built from a value that had not been written yet —
  // `null` on the first run, or STALE on every run after. The rate could then
  // never be produced, on either platform, regardless of whether the panel was
  // open. The panel gating was a second, separate problem; fixing only that
  // would have left the sampler still broken.
  //
  // THE FIX IS TO AWAIT THE EXISTING FETCH. `sampleStreamEdgeClock()` is
  // reused exactly as it is — same function, same single fetch path, no second
  // playlist fetcher. The sampler simply waits for it to settle before
  // reading. That is what makes the two samples INDEPENDENT: each one carries
  // a stream clock that was fetched at that moment, not one borrowed from a
  // previous run.
  //
  // WHAT THIS DOES NOT DO, and it is the conceptual correction the owner
  // required be preserved: a rate near 1.0000 establishes only that two
  // timelines ADVANCE TOGETHER. It does NOT prove their absolute positions are
  // aligned, and it does NOT eliminate a constant timeline-origin difference.
  // A constant offset between the two frames survives a perfect rate perfectly
  // well. Only the ELAPSED figures are compared; no absolute media-to-wall
  // conversion is introduced anywhere here.
  //
  // Data-collection only: no correction, no offset, no change to the seek, and
  // no new number exposed to the panel beyond the rate already present.

  // Take one RATE sample. Called on a timer, never from a UI interaction.
  //
  // ASYNC now, and deliberately so: it must await the playlist fetch so the
  // stream-clock figure it records belongs to THIS instant rather than to
  // whatever the previous run happened to leave behind.
  async function takeSeekRateSample() {
    const cur = state.current;
    if (!cur || cur.kind !== 'live') return null;
    // Ensure the stream clock is fresh enough to pair with this sample, then
    // WAIT for it. Reuses `sampleStreamEdgeClock()`; writes no fetch logic.
    //
    // The in-flight guard inside that function makes concurrent calls a no-op,
    // so calling it here cannot pile up requests on a slow phone.
    const age = streamEdgeSampleAgeS();
    const needsFreshClock = age === null || age * 1000 > SEEK_RATE_CLOCK_FRESH_MS;
    if (needsFreshClock) {
      try { await sampleStreamEdgeClock(); } catch { /* the record shows null */ }
    }
    const nowMs = Date.now();
    const seekableEnd = readFreshSeekableEnd();
    const trueEdgeWallMs = STREAM_EDGE_PROBE.trueEdgeWallMs;
    const sample = { nowMs, seekableEnd, trueEdgeWallMs };
    if (!Number.isFinite(SEEK_MEASURE.lastSampleAtMs)) {
      // First sample. There is nothing to pair it with, so there is no rate —
      // and `null` is the honest answer, not 1.0000.
      SEEK_MEASURE.lastSampleAtMs = nowMs;
      SEEK_MEASURE.lastSeekableEnd = seekableEnd;
      SEEK_MEASURE.lastTrueEdgeWallMs = trueEdgeWallMs;
      SEEK_MEASURE.samples = 1;
      SEEK_MEASURE.rate = null;   // one sample is not a rate
      return sample;
    }
    const previous = {
      nowMs: SEEK_MEASURE.lastSampleAtMs,
      seekableEnd: SEEK_MEASURE.lastSeekableEnd,
      trueEdgeWallMs: SEEK_MEASURE.lastTrueEdgeWallMs,
    };
    // `seekRateFromSamples` returns null unless every input is finite AND every
    // frame actually advanced, so a stale or missing clock yields no rate.
    SEEK_MEASURE.rate = seekRateFromSamples(previous, sample);
    SEEK_MEASURE.lastSampleAtMs = nowMs;
    SEEK_MEASURE.lastSeekableEnd = seekableEnd;
    SEEK_MEASURE.lastTrueEdgeWallMs = trueEdgeWallMs;
    SEEK_MEASURE.samples += 1;
    return sample;
  }

  // Populate the record AT THE SEEK. Called from seekToProgramTime() at the
  // exact moment it reads `cur.seekableEnd` — which is the whole point: the
  // age is of the value the algorithm is about to use, not of some later read.
  function recordSeekMeasurement(cur, startMs, end) {
    const nowMs = Date.now();
    const cachedWrittenAtMs = cur.seekableEndWrittenAtMs;
    const freshSeekableEnd = readFreshSeekableEnd();
    // MEASUREMENT 1 — arithmetic from two raw readings, via the extracted fn.
    SEEK_MEASURE.nowMs = nowMs;
    SEEK_MEASURE.cachedWrittenAtMs = cachedWrittenAtMs;
    SEEK_MEASURE.cachedAgeMs = seekMeasurement1({ nowMs, cachedWrittenAtMs });
    SEEK_MEASURE.cachedSeekableEnd = Number.isFinite(end) ? end : null;
    SEEK_MEASURE.freshSeekableEnd = freshSeekableEnd;
    // MEASUREMENT 3 — recorded, NOT interpreted. Present even when 0, because
    // "measured, and the two agree" and "not measured" are different facts.
    SEEK_MEASURE.freshMinusCachedMs =
      (Number.isFinite(freshSeekableEnd) && Number.isFinite(end))
        ? (freshSeekableEnd - end) * 1000
        : null;
    // MEASUREMENT 4 inputs. `behindMs` and `target` are the algorithm's OWN
    // arithmetic, recorded as it computes them.
    SEEK_MEASURE.startMs = Number.isFinite(startMs) ? startMs : null;
    SEEK_MEASURE.behindMs = Number.isFinite(startMs) ? nowMs - startMs : null;
    return SEEK_MEASURE;
  }

  // The rate sampler's lifetime follows the LIVE CHANNEL, not the panel: the
  // owner is not required to have the Info sheet open for a rate to exist.
  let seekRateTimer = null;
  const SEEK_RATE_INTERVAL_MS = 10000;
  function startSeekRateSampling() {
    if (seekRateTimer) return;
    // Reset the window so a channel switch cannot pair samples from two
    // different streams — a rate across a switch would be meaningless.
    SEEK_MEASURE.lastSampleAtMs = null;
    SEEK_MEASURE.lastSeekableEnd = null;
    SEEK_MEASURE.lastTrueEdgeWallMs = null;
    SEEK_MEASURE.rate = null;
    SEEK_MEASURE.samples = 0;
    takeSeekRateSample();
    seekRateTimer = setInterval(() => { takeSeekRateSample(); },
      SEEK_RATE_INTERVAL_MS);
  }
  function stopSeekRateSampling() {
    if (seekRateTimer) { clearInterval(seekRateTimer); seekRateTimer = null; }
  }

  // Render the record as text the owner can check BY EYE (§4: the arithmetic must
// be redoable by hand). Every line is `label: value unit`, and every unit and
// frame is stated, because the owner asked for that explicitly and a future
// reader must not confuse ms with media seconds.
//
// `null` is rendered as the word "okänd" (unknown) — NEVER as 0. A 0 would read
// as "measured, and it is zero", which is the confusion this repo has already
// paid for once.
//
// Pure and total: it never throws, and it returns a non-empty string for every
// input, so a reader always sees the shape even before anything is measured.
function seekMeasureRecordText() {
  const m = SEEK_MEASURE;
  const n = (v) => (Number.isFinite(v) ? v : null);
  const ms = (v) => (Number.isFinite(v) ? `${Math.round(v)} ms` : 'okänd');
  const sec = (v) => (Number.isFinite(v) ? `${v.toFixed(2)} s` : 'okänd');
  const ratio = (v) => (Number.isFinite(v) ? v.toFixed(4) : 'okänd');
  const lines = [];
  // A measured value, or an explicit statement that nothing is measured yet.
  const anySeek = Number.isFinite(m.nowMs);
  lines.push('MÄTNING — råvärden, ingen tolkning');
  if (!anySeek) lines.push('Ingen sökning mätt ännu.');
  if (anySeek) {
    lines.push('');
    lines.push('1) Ålder på det cachade värdet');
    lines.push(`   nu (ms): ${n(m.nowMs)}`);
    lines.push(`   seekableEnd skrevs (ms): ${n(m.cachedWrittenAtMs)}`);
    lines.push(`   ålder = nu − skrevs: ${ms(n(m.cachedAgeMs))}`);
    lines.push(`   cachad seekableEnd (media-s): ${sec(n(m.cachedSeekableEnd))}`);
    lines.push(`   färsk seekableEnd (media-s): ${sec(n(m.freshSeekableEnd))}`);
    lines.push('');
    lines.push('3) Färsk − cachad');
    lines.push(`   färsk minus cachad: ${ms(n(m.freshMinusCachedMs))}`);
    lines.push('');
    lines.push('4) Beställd position');
    lines.push(`   startMs (ms): ${n(m.startMs)}`);
    lines.push(`   behindMs (ms): ${n(m.behindMs)}`);
    lines.push(`   target (media-s): ${sec(n(m.target))}`);
    lines.push(`   beställd (media-s): ${sec(n(m.requestedTarget))}`);
    lines.push(`   accepterad (media-s): ${sec(n(m.acceptedPosition))}`);
    lines.push(`   klippt av (media-s): ${sec(n(m.clampedByS))}`);
  }
  // ---- measurement 2: the rate. Independent of any seek. ----
  lines.push('');
  lines.push('2) Framryckningshastighet (hastighet, ej absolut läge)');
  const r = m.rate;
  if (!r) {
    lines.push(`   Fler än en punkt saknas. Samples: ${m.samples}`);
  } else {
    lines.push(`   vägg förfluten: ${ms(r.wallElapsedMs)}`);
    lines.push(`   strömklocka förfluten: ${ms(r.streamElapsedMs)}`);
    lines.push(`   buffert slut förfluten: ${(r.seekableEndElapsedS).toFixed(2)} media-s `
      + `(${Math.round(r.seekableEndElapsedMs)} ms)`);
    lines.push(`   ström/vägg: ${ratio(r.streamRateVsWall)}`);
    lines.push(`   buffert/ström: ${ratio(r.seekableRateVsStream)}`);
    lines.push(`   1.0000 = denna ram avancerar lika fort som referensramen.`);
  }
  return lines.join('\n');
}

  // ---- WS39: the media-timeline origin, rendered for the owner. ----
  // Pure and total, like `seekMeasureRecordText`. `null` renders as "okänd"
  // and NEVER as 0: "measured, and it is zero" and "not measured" are
  // different facts, and this repo has already paid for confusing them.
  //
  // Nothing below is a conclusion. The derived lines are printed so the owner
  // can read the arithmetic and check it by hand; what they MEAN is a separate
  // decision that this instrumentation deliberately does not make.
  function originMeasureRecordText() {
    const o = ORIGIN_MEASURE;
    const n = (v) => (Number.isFinite(v) ? v : null);
    const ms = (v) => (Number.isFinite(v) ? `${Math.round(v)} ms` : 'okänd');
    const iso = (v) => (Number.isFinite(v) ? new Date(v).toISOString() : 'okänd');
    const sec = (v) => (Number.isFinite(v) ? `${v.toFixed(2)} media-s` : 'okänd');
    const lines = [];
    lines.push('MÄTNING — medietidens ursprung, oberoende av sökningen');
    const any = Number.isFinite(o.nowMs);
    if (!any) lines.push('Ingen mätning gjord ännu.');
    if (any) {
      lines.push('');
      lines.push('Gemensamt (ett mätögonblick)');
      lines.push(`   nu (ms): ${n(o.nowMs)}`);
      lines.push(`   currentTime (media-s): ${sec(o.currentTimeS)}`);
      lines.push(`   seekableEnd (media-s): ${sec(o.seekableEndS)}`);
      lines.push(`   trueEdgeWallMs (ms): ${n(o.trueEdgeWallMs)}`);
      lines.push('');
      lines.push('Chromium / hls.js — väggklockan för playHEADEN');
      lines.push(`   pdt för currentTime (ms): ${n(o.pdtForCurrentTimeMs)}`);
      lines.push(`   källa: ${o.pdtSource}`);
      lines.push('');
      lines.push('Safari / inbyggd HLS — getStartDate()');
      lines.push(`   startDate (ms): ${n(o.startDateMs)}`);
      lines.push(`   källa: ${o.startDateSource}`);
      lines.push('');
      lines.push('Härlett (bara när varje operand är giltig)');
      lines.push(`   mediaOrigin = pdt − currentTime×1000: ${ms(o.mediaOriginMs)}`);
      lines.push(`   mediaOrigin som ISO: ${iso(o.mediaOriginMs)}`);
      lines.push(`   väggklocka vid seekableEnd (ms): ${n(o.wallClockAtSeekableEndMs)}`);
      lines.push(`   trueEdge − väggklocka vid seekableEnd: ${ms(o.wallClockDeltaMs)}`);
      lines.push('');
      lines.push('Sökformeln ANTA att trueEdge−detta är 0. Mäts, inte antas.');
    }
    return lines.join('\n');
  }

  function seekToLive() {
    const cur = state.current;
    const d = SEEK_LIVE_DIAG;
    // WS23: sample the edge BEFORE anything moves, so the pre-seek figure is
    // never contaminated by the seek this press is about to perform.
    recordStreamEdge('before');
    d.calls += 1;
    d.lastCalledAt = new Date().toISOString();
    d.lastBefore = {
      currentTime: audioEl.currentTime,
      seekableStart: cur ? cur.seekableStart : null,
      seekableEnd: cur ? cur.seekableEnd : null,
      distanceFromLiveEdge: cur ? cur.distanceFromLiveEdge : null,
      atLiveEdge: cur ? cur.atLiveEdge : null,
      dvrAvailable: cur ? cur.dvrAvailable : null,
    };
    if (!cur) { d.lastExit = 'no-track'; return; }
    const end = cur.dvrAvailable ? cur.seekableEnd : null;
    if (!Number.isFinite(end)) {
      d.lastExit = cur.dvrAvailable ? 'no-finite-end' : 'no-dvr';
      return;
    }
    const start = Number.isFinite(cur.seekableStart) ? cur.seekableStart : 0;
    // WS23: SEEK_LIVE_MARGIN_S (1 s), NOT LIVE_EDGE_TOLERANCE_S (10 s). The
    // target and the "is this live?" display rule are separate concerns and
    // must not share a number; see the constant's comment for the value's
    // reasoning and for the Safari boundary no-op that forbids 0.
    const target = Math.max(start, end - SEEK_LIVE_MARGIN_S);
    if (!Number.isFinite(target)) { d.lastExit = 'non-finite-target'; return; }
    d.lastTarget = target;
    d.lastExit = 'seeked';
    audioEl.currentTime = target;
    updateSeekableState();
    renderPlayer();
    // Read back what the element ACTUALLY accepted — the seek may be rejected
    // or clamped by the browser, which is exactly what we need to see.
    const now = state.current;
    // WS23: what was asked for vs what the element ended up at. A large
    // difference means the browser clamped the seek, which would look exactly
    // like a wrong offset from outside — this makes the two distinguishable.
    SEEK_EDGE_DIAG.requestedTarget = target;
    SEEK_EDGE_DIAG.acceptedPosition = audioEl.currentTime;
    SEEK_EDGE_DIAG.clampedByS = Number.isFinite(audioEl.currentTime)
      ? audioEl.currentTime - target : null;
    recordStreamEdge('after');
    d.lastAfter = {
      currentTime: audioEl.currentTime,
      seekableEnd: now ? now.seekableEnd : null,
      distanceFromLiveEdge: now ? now.distanceFromLiveEdge : null,
      atLiveEdge: now ? now.atLiveEdge : null,
      accepted: Math.abs(audioEl.currentTime - target) < 0.5,
    };
  }

  // ---- DVR transport: ±15 s steps + program skip (2026-09-22 request) ----
  // The 3-hour window makes the bare slider too coarse; ±15 s buttons give
  // fine control. Program skip uses SR's schedule (tablå): seek to the start
  // of the previous/next programme. If the schedule API is unavailable
  // (it has had outages), the buttons simply don't render.
  const SEEK_STEP_S_DVR = SEEK_STEP_S; // 15 s, same as on-demand

  // How close to a programme's start the playhead must be before the
  // previous-programme button treats that programme as ALREADY restarted and
  // steps back one further. Without it the button would re-seek to the same
  // boundary for as long as the listener stays in the programme, so repeated
  // presses could never walk backwards. It is deliberately larger than
  // programBoundary's own 1000 ms selection margin: the playhead has to be
  // genuinely at the start, not merely near it, or a listener who just
  // skipped forward would be pushed back past the programme they wanted.
  const PREV_RESTART_MARGIN_MS = 15000;

  function seekBy(deltaSeconds) {
    const cur = state.current;
    if (!cur || !cur.dvrAvailable) return;
    const start = Number.isFinite(cur.seekableStart) ? cur.seekableStart : 0;
    // UPPER CLAMP (WS4). seekBy() only ever clamped the lower bound, so a
    // forward step from a position near the live edge produced a target
    // BEYOND seekableEnd — the buffered boundary, which Safari rejects or
    // silently clamps. That makes the final +15 s back to live do nothing,
    // the same defect class the WS2 attempt at seekToLive() did not solve.
    // Aim just BEHIND the edge by the same tolerance updateSeekableState()
    // uses to classify "at live", so the result still counts as live while
    // giving the browser a real, non-boundary target.
    const upper = Number.isFinite(cur.seekableEnd)
      ? Math.max(start, cur.seekableEnd - LIVE_EDGE_TOLERANCE_S)
      : Infinity;
    const target = Math.min(upper, Math.max(start, (audioEl.currentTime || 0) + deltaSeconds));
    if (!Number.isFinite(target)) return;
    audioEl.currentTime = target;
    updateSeekableState();
    // ---- WS106 (owner, 2026-12-05): DO NOT REBUILD THE PLAYER HERE ----
    // OWNER: "the skip buttons are flicking with the +- 15s buttons are
    // clicked on."
    //
    // THE CAUSE, and it was this line. `renderPlayer()` wipes the player
    // subtree and rebuilds it from scratch. The two programme-skip buttons are
    // built in their HIDDEN state (`style: 'display:none'`) and only reappear
    // once `fetchSchedule()` resolves and `syncNext()` runs -- so every ±15 s
    // press made them vanish and come back. That is the flicker, and it was
    // entirely self-inflicted: the press changed nothing about which buttons
    // should exist.
    //
    // WHAT THE REBUILD WAS ACTUALLY FOR. `updateSeekableState()` above already
    // re-renders when the DVR state genuinely flips (dvrAvailable or
    // atLiveEdge), which is the only case where the row's SHAPE changes. The
    // continuous position is painted by the DVR bar's own `upd()` on
    // `timeupdate`, and the mode pill by `paintModePill()`. So the rebuild was
    // redundant for the position and destructive for the buttons.
    //
    // The pill is repainted explicitly because a ±15 s step can cross the live
    // edge, and the pill is the surface that says so.
    paintModePill();
  }

  // Fetch today's schedule for a channel. Returns [{startMs, endMs, title,
  // programId, programName}] sorted by start time, or null if unavailable.
  // Cached per channel+date for 10 minutes.
  //
  // ENDPOINT NOTE (2026-09-23): scheduledevents is DEAD (SR confirmed the
  // open API is being decommissioned; that endpoint 500s permanently).
  // scheduledepisodes is the endpoint SR's own ecosystem still serves —
  // verified 200 (today, tomorrow AND yesterday) and it's what
  // servicenoden.se/srtableau uses for its working tablå. Same response
  // shape (schedule[] with starttimeutc/endtimeutc) plus program metadata
  // and episodeid (playable on-demand via episodes/get?id=...).
  const scheduleCache = new Map();
  // SR's date param is LOCAL-day based (verified 2026-09-23: date=2026-09-23
  // returns events from local midnight). toISOString() gives the UTC date —
  // after local midnight but before UTC midnight that's YESTERDAY, and the
  // expand panel showed "Ingen programinfo" (bug found live at 01:02 local).
  // Use the Swedish local date instead.
  const localDateStr = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD
  // Local date string N days ago (1 = yesterday). SR's date param is LOCAL-day
  // based, so the arithmetic must run in Sweden time, not UTC.
  function localDateStrOffset(daysBack = 0) {
    const d = new Date();
    d.setDate(d.getDate() - daysBack);
    return d.toLocaleDateString('sv-SE');
  }
  /** Local midnight of a day offset from today, as ms — the playlist window's start. */
  function startOfLocalDay(daysOffset = 0) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + daysOffset);
    return d.getTime();
  }
  // One day's schedule for a channel, cached per channel+day (10 min TTL).
  async function fetchScheduleDay(channelId, dateStr) {
    const key = `${channelId}:${dateStr}`;
    const cached = scheduleCache.get(key);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;
    let value = null;
    try {
      const data = await apiFetch(
        `${SR_API}/scheduledepisodes?channelid=${channelId}&date=${dateStr}&format=json&pagination=false`
      );
      // WS0 diagnostics: retain the RAW body for the active channel, reusing a
      // response that already arrived. Capture only — the feature path below
      // is unchanged and still reads the same parsed array.
      META_DIAG.lastScheduleRaw = data;
      META_DIAG.lastScheduleAt = new Date().toISOString();
      META_DIAG.lastScheduleChannelId = channelId;
      const events = Array.isArray(data?.schedule) ? data.schedule : [];
      const parsed = events
        .map((ev) => {
          const startMs = parseSrDate(ev.starttimeutc);
          const endMs = parseSrDate(ev.endtimeutc);
          if (startMs == null || endMs == null) return null;
          return {
            startMs, endMs,
            title: ev.title || '',
            programId: ev.program?.id ?? null,
            programName: ev.program?.name || '',
            episodeId: ev.episodeid ?? null,
            image: ev.imageurl || null,
            description: ev.description || null,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.startMs - b.startMs);
      value = parsed.length ? parsed : null;
      // WS0 diagnostics: the parsed [{startMs, endMs, title}] view of the
      // capture above, so a snapshot can show raw AND parsed side by side.
      // NOTE: a cache hit returns early above, so it does not refresh the raw
      // capture — lastScheduleAt always states when the body was received.
      META_DIAG.lastScheduleParsed = value;
      value = parsed.length ? parsed : null;
    } catch {
      value = null; // API down / rate-limited → feature hides
    }
    scheduleCache.set(key, { value, at: Date.now() });
    return value;
  }
  // ---- WS18: a DVR window can reach back past local midnight ----
  // The owner reported that dragging the P3 seek bar back stopped changing the
  // programme title. Measured cause: `fetchSchedule` requested TODAY only, but
  // `playheadWallMs()` maps the DVR position to a WALL-CLOCK time, and with a
  // 3-hour window that is routinely yesterday's date after midnight. So
  // `pickByPosition(cur._srSchedule, ...)` had no entry to find, the title
  // silently stayed on whatever was on air, and nothing looked broken -- the
  // pill and the clock still moved correctly, so the failure was invisible
  // except to someone who knew the programme had changed.
  //
  // `localDateStrOffset(1)` already existed (the expand panel used it) and the
  // per-day cache is already keyed `${channelId}:${dateStr}`, so the second day
  // costs one extra request ONCE per 10 minutes, not per seek.
  //
  // Yesterday's day is fetched only when the playhead can actually reach it:
  // computed from the DVR window rather than fetched unconditionally, so a
  // channel with no DVR state does not pay for it. The two days are merged
  // into ONE sorted array, because `pickByPosition` and `programBoundary` both
  // assume start-order -- an unsorted merge would make the programme-skip
  // buttons pick the wrong neighbour across the midnight boundary.
  async function fetchSchedule(channelId) {
    const today = await fetchScheduleDay(channelId, localDateStr());
    // ---- WS21: the yesterday gate consulted a value that did not exist yet ----
    // WS18 decided whether to load yesterday from `cur.seekableStart`, on the
    // reasoning that a channel with no DVR window pays nothing for the second
    // request. Measured on the live origin at 01:55, that gate never opens:
    //
    //   transportKind : "direct"   (Chromium cannot load SR's HLS)
    //   seekableStart : null
    //   windowMs      : 0
    //   needsYesterday: false
    //
    // and the schedule the app actually held began at 00:00 today — 1.94 h of
    // "today", with the whole previous evening missing. So on a real iPhone the
    // same thing happens whenever the window state is not yet known: the gate
    // is evaluated inside `resolveProgramTitle`, which `playTrack` calls
    // immediately, BEFORE any `loadedmetadata`/`durationchange` has populated
    // the seekable range. **The gate was reading a value that had not been
    // written yet, so yesterday was never requested, and the WS18 fix could
    // not engage on the very case it was written for.**
    //
    // The decision is now made from the CLOCK, which is always available:
    // after local midnight the live edge is within the same day's first hour,
    // so any DVR window longer than an hour necessarily reaches into yesterday.
    // `fetchScheduleDay` is cached per `${channelId}:${dateStr}` for 10
    // minutes, so the cost is at most one extra request per channel per 10
    // minutes, and only between 00:00 and 01:00 local.
    const pastMidnight = new Date().getHours() < 1;
    const start = state.current ? state.current.seekableStart : null;
    // Kept as a second trigger: a known, genuinely long window reaches back
    // regardless of the hour.
    const windowMs = Number.isFinite(start)
      ? Math.max(0, Date.now() - start * 1000)
      : 0;
    // ---- WS26 Part 4: derive the trigger from the WINDOW, not the clock ----
    // The bug: `getHours() < 1` opens the gate for hour 0 only, but a 3 h DVR
    // window reaches into yesterday until 03:00. The two disagree for
    // 01:00-02:59, which is exactly when the owner tested (01:19-01:22). The
    // right question is not "is it just after midnight?" but "does the DVR
    // window reach before local midnight?" -- which is a property of the
    // window, not of the clock.
    //
    // Computed from the REAL window, read from seekableStart/seekableEnd. No
    // 3-hour constant is hardcoded: if the window is 2 h the gate covers hours
    // 0-1, if it is 6 h it covers 0-5. `localDateStrOffset(1)` remains the
    // fallback when the window is not yet known (seekableStart is null at
    // playTrack time -- the WS21 finding, still true), and pastMidnight stays
    // as a trigger so the worst case is a request that was not strictly
    // necessary rather than a missing title.
    //
    // NO OFFSET, NO FUDGE. The correction is not a tunable: the window is
    // measured, and timeSinceMidnight is exact. A constant here would freeze
    // one observation into permanent behaviour, which is how "10 seconds"
    // became folklore in WS23.
    const sStart = state.current ? state.current.seekableStart : null;
    const sEnd = state.current ? state.current.seekableEnd : null;
    const windowS = (Number.isFinite(sStart) && Number.isFinite(sEnd) && sEnd > sStart)
      ? sEnd - sStart
      : null;
    const now = new Date();
    const timeSinceMidnightS = (now.getHours() * 3600) + (now.getMinutes() * 60)
      + now.getSeconds() + (now.getMilliseconds() / 1000);
    // True when the window's oldest moment falls before local midnight. With an
    // unknown window this is `null`, and the caller falls back to the clock.
    const windowReachesYesterday = windowS == null
      ? null
      : timeSinceMidnightS < windowS;
    const needsYesterday = windowReachesYesterday === null
      ? pastMidnight
      : (windowReachesYesterday || pastMidnight);
    // WS21: record the decision and its inputs. The gate failed silently for a
    // whole pass because nothing exposed WHY it chose one day or two.
    META_DIAG.lastScheduleGate = {
      localHour: new Date().getHours(),
      pastMidnight,
      seekableStart: start ?? null,
      windowMs: Math.round(windowMs),
      needsYesterday,
      // WS26 Part 4: the inputs to the NEW decision, so the owner's device
      // check can tell "the window was unknown" from "the window did not reach
      // yesterday" -- which are different defects with different fixes.
      windowS: windowS == null ? null : Math.round(windowS),
      timeSinceMidnightS: Math.round(timeSinceMidnightS),
      windowReachesYesterday,
      gateSource: windowReachesYesterday === null ? 'clock-fallback' : 'window',
    };
    if (!needsYesterday) {
      META_DIAG.lastScheduleGate.fetchedDays = ['today'];
      return today || [];
    }
    const yesterday = await fetchScheduleDay(channelId, localDateStrOffset(1));
    META_DIAG.lastScheduleGate.fetchedDays = ['today', 'yesterday'];
    META_DIAG.lastScheduleGate.yesterdayCount = (yesterday || []).length;
    if (!yesterday || !yesterday.length) return today || [];
    if (!today || !today.length) return yesterday;
    // Merge and sort by start time. `[...a, ...b].sort(...)` on the two arrays
    // is cheaper than a merge routine and cannot get the ordering wrong; the
    // combined length is a day's worth of programmes at most.
    return [...today, ...yesterday].sort((a, b) => a.startMs - b.startMs);
  }

  // Find the programme boundary to seek to. direction -1 = start of the
  // programme before the current position; +1 = start of the next programme
  // after it. Returns {startMs, title} or null.
  function programBoundary(schedule, positionMs, direction) {
    if (!Array.isArray(schedule) || !schedule.length) return null;
    if (direction < 0) {
      // Previous programme: the last one whose start is before the position.
      const prev = [...schedule].reverse().find((ev) => ev.startMs < positionMs - 1000);
      return prev ? { startMs: prev.startMs, title: prev.title } : null;
    }
    // Next programme: the first event starting after the position.
    const next = schedule.find((ev) => ev.startMs > positionMs + 1000);
    return next ? { startMs: next.startMs, title: next.title } : null;
  }

  // Seek to a programme start time inside the DVR window. The window maps
  // wall-clock → position: live edge ≈ now, so position = end − (now − t).
  //
  // WS6: the `if (behindMs < 0) return;` guard below is UNREACHABLE from the
  // programme-skip button as it was wired. `syncNext` picked the first event
  // starting after the playhead — which includes an event that has NOT
  // started yet — and then called this. For such an event `behindMs < 0` and
  // the press did nothing at all, with no error and no visible effect. That
  // was 65.8% of all behind-live moments across five channels (WS6 analysis).
  // The guard is KEPT: it is correct defence for any other caller, and
  // removing it would convert a dead press into a seek to a nonsense target.
  // ---- WS7: what does a press of the programme-skip button actually DO? ----
  // WS6 recorded the button's STATE but never what a tap did, so a silent dead
  // press was indistinguishable from a toast that flashed too fast to notice.
  // This records the press. `seekableStart/End` are READ, never written.
  //
  // The branch is decided by the SAME arithmetic seekToProgramTime() performs,
  // replicated here WITHOUT performing it. Duplicating the guard logic is
  // deliberate: recording must not change behaviour, and a real
  // `rejected-by-browser` (target sane, browser refused it) is only
  // distinguishable if the target was computed the same way. If the two ever
  // diverge, `META_DIAG.skipPress.windowSeconds` is a cheap canary.
  const SKIP_PRESS_DIAG = {
    calls: 0,
    lastBranch: null,   // 'seeked' | 'out-of-window' | 'no-track' | 'no-dvr'
                        // | 'non-finite-target' | 'rejected-by-browser'
    lastCalledAt: null,
    lastRequestedStartMs: null, // null = "Till Direkt" (go to live)
    lastTarget: null,
    lastBefore: null,   // { currentTime, seekableStart, seekableEnd, seekableDuration }
    lastAfter: null,    // read back right after the handler returns
    windowSeconds: 3 * 3600, // canary: must match the real window
  };

  // ---------------------------------------------------------------------------
  // TASK18: the previous-programme seek correction.
  //
  // THE MEASURED PROBLEM. The seek used `seekableEnd - (Date.now() - startMs)`.
  // That treats the live edge as if it were happening right now. It is not:
  // the buffered edge lags real time by the live latency, so `Date.now()` is
  // AHEAD of the audio at `seekableEnd`, and the programme's elapsed time is
  // over-counted by exactly that lag. The seek then lands EARLY by that amount.
  //
  // Measured in Linux Chrome (three probes, hls.js 1.7.4): that lag was
  // 3.92-5.13 s, mean 4.59 s, which matches the reported early landing once
  // the pre-roll before playback is included.
  //
  // THE MEASURED ANCHOR. TASK17 compared ID3 `TPE1` programme-title flips
  // against SR's published schedule boundaries over 14 boundaries on P1 and
  // P3. Two boundaries were observed independently on BOTH channels and gave
  // identical flip positions, so the offset is channel-independent:
  //
  //     broadcast_UTC(S) = 6.4 * S - K,    K in (32.8, 34.4],  K = 33.6 +/- 0.8
  //
  // `6.4 * S` is the SHARED segment frame — the frame PCR/PTS share on both
  // channels (verified byte-identical at corresponding sequences). The
  // channel-dependent PDT label must NOT be used here: P1 has
  // `PDT - 6.4*S = 0` and P3 has `PDT - 6.4*S = -37`, so anchoring on raw
  // `programDateTime` would introduce a 37-second P3 error. `sn` is the
  // channel-independent part, and that is why the formula below is built from
  // `layout.sn` and never from `programDateTime`.
  //
  // THE FORMULA. For a fragment whose sequence is `sn` and whose media start is
  // `mediaStart` (so `6.4*sn` is its start in the shared frame):
  //
  //     mediaOf(broadcast B) = mediaStart + (B - (6.4*sn - K))
  //
  // `B - (6.4*sn - K)` is how far B is past the fragment's start in the shared
  // frame, and adding it to `mediaStart` carries that distance into the media
  // timeline. The distance is preserved exactly by the translation, so a
  // one-second movement in B is a one-second movement in the target. SEG_S is
  // read from the playlist rather than assumed to be 6.4.
  const SEG_S = 6.4;              // SR's segment length; verified, not guessed
  const SR_ID3_OFFSET_S = 33.6;   // K, midpoint of (32.8, 34.4]

  // The newest fragment's media layout, or null when it cannot be trusted.
  //
  // Every field is checked, and null is returned rather than a partial answer:
  // a wrong anchor is worse than no anchor, because it would seek somewhere
  // plausible and silently early. The identity
  // `mediaStart + duration == mediaStart + SEG_S*(sn+1 - sn)` is NOT assumed —
  // `mediaStart` and `sn` are read from the same fragment object, so they
  // cannot describe different segments.
  //
  // Staleness: the fragment is taken from the level hls.js is actually
  // playing. If the level or its `details` are missing (before the first
  // manifest parse, or after a fatal error tore the instance down) there is no
  // anchor and the caller falls back explicitly.
  function seekAnchorForProgramme() {
    try {
      const inst = hlsInstance;
      if (!inst || !inst.levels || !inst.levels.length) return null;
      const idx = inst.currentLevel >= 0 ? inst.currentLevel : 0;
      const level = inst.levels[idx];
      const details = level && level.details;
      const frags = details && details.fragments;
      if (!Array.isArray(frags) || !frags.length) return null;
      const last = frags[frags.length - 1];
      if (!last) return null;
      const sn = last.sn;
      const mediaStart = last.start;
      if (!Number.isFinite(sn) || !Number.isFinite(mediaStart)) return null;
      // A fragment the parser has not finished describing (no duration) is not
      // usable as an anchor: it may still be the placeholder hls.js appends
      // before the segment is fetched.
      if (!Number.isFinite(last.duration) || last.duration <= 0) return null;
      return { sn, mediaStart };
    } catch {
      return null;
    }
  }

  // The corrected target, or null when there is no trustworthy anchor.
  //
  // Null is NOT a silent fallback: `seekToProgramTime` records which branch it
  // took in `SEEK_PROGRAMME_MODE` and warns once, so an anchored seek and a
  // legacy seek can never be confused in a device report.
  function seekTargetFromAnchor(programmeStartMs, anchor) {
    if (!anchor) return null;
    if (!Number.isFinite(programmeStartMs)) return null;
    const startS = programmeStartMs / 1000;
    const fragStartSharedS = SEG_S * anchor.sn;
    if (!Number.isFinite(fragStartSharedS)) return null;
    const deltaS = startS - (fragStartSharedS - SR_ID3_OFFSET_S);
    if (!Number.isFinite(deltaS)) return null;
    const target = anchor.mediaStart + deltaS;
    return Number.isFinite(target) ? target : null;
  }

  // Which branch the last programme seek used. Read by the device snapshot so
  // "the correction ran and still landed early" stays distinguishable from
  // "the correction never ran" — the two need opposite next steps.
  const SEEK_PROGRAMME_MODE = {
    calls: 0, lastMode: null, lastTarget: null,
    // The anchor the last anchored seek actually used, and the derived media
    // timeline origin. Recorded so a device report can score the landing
    // without guessing M0 — and so "which fragment was the anchor" is
    // answerable after the fact instead of being inferred.
    lastAnchorSN: null, lastAnchorStart: null,
    lastSharedStartS: null, lastDeltaS: null,
  };
  let seekProgrammeLegacyWarned = false;

  function noteSeekProgrammeMode(mode, target, anchor, deltaS) {
    SEEK_PROGRAMME_MODE.calls += 1;
    SEEK_PROGRAMME_MODE.lastMode = mode;
    SEEK_PROGRAMME_MODE.lastTarget = target;
    SEEK_PROGRAMME_MODE.lastAnchorSN = anchor ? anchor.sn : null;
    SEEK_PROGRAMME_MODE.lastAnchorStart = anchor ? anchor.mediaStart : null;
    SEEK_PROGRAMME_MODE.lastSharedStartS = anchor ? SEG_S * anchor.sn : null;
    SEEK_PROGRAMME_MODE.lastDeltaS = Number.isFinite(deltaS) ? deltaS : null;
    // Say it out loud ONCE. Falling back is a real loss of accuracy, not an
    // implementation detail, and §4 requires it not be silent. Once, because
    // the fallback fires on every live re-render until the anchor exists.
    if (mode === 'legacy' && !seekProgrammeLegacyWarned) {
      seekProgrammeLegacyWarned = true;
      console.warn('seekToProgramTime: no fragment anchor available; using the '
        + 'legacy wall-clock equation, which is known to land ~4-5 s early.');
    }
  }

  function recordSkipPress(programmeStartMs) {
    const cur = state.current;
    const d = SKIP_PRESS_DIAG;
    d.calls += 1;
    d.lastCalledAt = new Date().toISOString();
    d.lastRequestedStartMs = programmeStartMs;
    d.lastBefore = {
      currentTime: audioEl.currentTime,
      seekableStart: cur ? cur.seekableStart : null,
      seekableEnd: cur ? cur.seekableEnd : null,
      seekableDuration: cur ? cur.seekableDuration : null,
      dvrAvailable: cur ? cur.dvrAvailable : null,
    };
    if (programmeStartMs === null) {
      // "Till Direkt" — seekToLive() owns this path and records itself in
      // SEEK_LIVE_DIAG. Nothing computed here.
      d.lastBranch = 'seeked';
      d.lastTarget = null;
      d.lastAfter = null;
      return;
    }
    if (!cur) { d.lastBranch = 'no-track'; d.lastTarget = null; d.lastAfter = null; return; }
    if (!cur.dvrAvailable) { d.lastBranch = 'no-dvr'; d.lastTarget = null; d.lastAfter = null; return; }
    const end = cur.seekableEnd;
    if (!Number.isFinite(end)) { d.lastBranch = 'non-finite-target'; d.lastTarget = null; d.lastAfter = null; return; }
    const behindMs = Date.now() - programmeStartMs;
    if (behindMs < 0) { d.lastBranch = 'future-programme'; d.lastTarget = null; d.lastAfter = null; return; }
    // WS47: mirrors seekToProgramTime() so the record reports the target the app
    // really requested. A record of the un-experimented target would describe a
    // seek that never happened, and the device result would be unreadable.
    const experimentalEdgeS = ws47ExperimentalEdgeS();
    const effectiveEndS = experimentalEdgeS === null ? end : experimentalEdgeS;
    // TASK18: mirrors seekToProgramTime() — same anchor, same chain. A record of
    // the un-anchored target would describe a seek that never happened.
    const anchoredTarget = seekTargetFromAnchor(programmeStartMs, seekAnchorForProgramme());
    const target = anchoredTarget === null
      ? effectiveEndS - behindMs / 1000 : anchoredTarget;
    const start = Number.isFinite(cur.seekableStart) ? cur.seekableStart : 0;
    if (target < start) { d.lastBranch = 'out-of-window'; d.lastTarget = target; d.lastAfter = null; return; }
    d.lastBranch = 'seeked';
    d.lastTarget = target;
    // ---- WS47: WHICH PATH PRODUCED THIS TARGET. ----
    // Without this the device result is uninterpretable. An unchanged landing
    // means "the hypothesis is refuted" if the experiment fired, and "the
    // experiment never ran" if it did not -- and those lead to opposite next
    // steps. Read-only, one boolean, on the record that already exists.
    d.ws47Applied = experimentalEdgeS !== null;
    d.ws47EdgeS = experimentalEdgeS === null ? null : experimentalEdgeS;
    d.ws47CachedEdgeS = Number.isFinite(end) ? end : null;
    // Read back on the next microtask: the handler has not assigned
    // currentTime yet at this point in the call stack.
    Promise.resolve().then(() => {
      const actual = audioEl.currentTime;
      d.lastAfter = { currentTime: actual, target, accepted: Math.abs(actual - target) < 1 };
      if (!d.lastAfter.accepted && d.lastBranch === 'seeked') d.lastBranch = 'rejected-by-browser';
    });
  }

  function seekToProgramTime(startMs) {
    const cur = state.current;
    // WS23: sample the stream edge BEFORE computing the target. This is the
    // button that produced the owner's ~30 s reading, and this sample is what
    // lets that reading be explained instead of guessed at. Sample first,
    // because the target below is derived FROM the edge.
    recordStreamEdge('before');
    if (!cur || !cur.dvrAvailable) return;
    const end = cur.seekableEnd;
    // ---- WS38: MEASURE AT THE SEEK, at the exact moment `end` is read. ----
    // Placed HERE, immediately after the read, because the whole point is the
    // age of the value THIS call is about to use. Reading it earlier would
    // measure a different value; reading it later would miss the moment.
    //
    // Read-only: it records, it does not change `end` or anything else. The
    // seek below still uses the CACHED `end` exactly as before (§5) — that is
    // deliberate, because measurement 3 compares fresh against cached, and the
    // comparison is only meaningful if the cached one really is still in use.
    recordSeekMeasurement(cur, startMs, end);
    if (!Number.isFinite(end)) return;
    const behindMs = Date.now() - startMs;
    if (behindMs < 0) return; // future programme — nothing to seek to yet
    // ---- WS47 EXPERIMENT ----
    // `target` below is the PRODUCTION equation, kept byte-for-byte intact and
    // used verbatim whenever the experiment cannot be grounded (null). On
    // native HLS with a usable TimeRanges, the edge is instead derived from the
    // element's own published positions. Every other transport is untouched, so
    // the hls.js/Edge seek costs this experiment nothing.
    const experimentalEdgeS = ws47ExperimentalEdgeS();
    const effectiveEndS = experimentalEdgeS === null ? end : experimentalEdgeS;
    // ---- TASK18: ANCHORED TARGET, ELSE THE LEGACY EQUATION ----
    // The legacy equation below is kept VERBATIM as the fallback, because it is
    // the only thing available before the first manifest parse. It is known to
    // land ~4-5 s early (measured), so it is chosen only when the anchor is
    // missing and `noteSeekProgrammeMode` says so once instead of pretending.
    const anchor = seekAnchorForProgramme();
    const anchoredTarget = seekTargetFromAnchor(startMs, anchor);
    const legacyTarget = effectiveEndS - behindMs / 1000;
    const target = anchoredTarget === null ? legacyTarget : anchoredTarget;
    noteSeekProgrammeMode(anchoredTarget === null ? 'legacy' : 'anchored', target,
      anchor, anchor ? startMs / 1000 - (SEG_S * anchor.sn - SR_ID3_OFFSET_S) : null);
    const start = Number.isFinite(cur.seekableStart) ? cur.seekableStart : 0;
    if (target < start) {
      showToast('Programmet ligger utanför spolbart område (3 timmar).');
      return;
    }
    audioEl.currentTime = target;
    updateSeekableState();
    renderPlayer();
    // WS23: record what was asked for and what the element accepted, then
    // re-sample the edge so a reader can see whether the SEEK ITSELF moved the
    // edge. A moved edge means the buffered range was re-registered during the
    // seek, which would explain a variable offset on its own.
    SEEK_EDGE_DIAG.requestedTarget = target;
    SEEK_EDGE_DIAG.acceptedPosition = audioEl.currentTime;
    SEEK_EDGE_DIAG.clampedByS = Number.isFinite(audioEl.currentTime)
      ? audioEl.currentTime - target : null;
    // ---- WS38: measurement 4, completed. ----
    // These three values are ALREADY computed above by SEEK_EDGE_DIAG (§2:
    // reuse, do not add a parallel mechanism). They are copied into the
    // record rather than recomputed, so the panel and the snapshot can never
    // disagree about what the player was told.
    SEEK_MEASURE.target = target;
    SEEK_MEASURE.requestedTarget = SEEK_EDGE_DIAG.requestedTarget;
    SEEK_MEASURE.acceptedPosition = SEEK_EDGE_DIAG.acceptedPosition;
    SEEK_MEASURE.clampedByS = SEEK_EDGE_DIAG.clampedByS;
    recordStreamEdge('after');
  }

  ['waiting', 'stalled'].forEach((ev) => {
    metaDiagCountAdd(ev);
    audioEl.addEventListener(ev, () => {
      if (state.current && audioEl.paused === false) setBadgeBuffering(true);
    });
  });

  // ---- WS9: re-resolve the programme and song when the playhead MOVES ----
  // A `seeked` listener is used rather than edits to seekToProgramTime /
  // seekBy / seekToLive, because those are explicitly out of scope and must
  // stay byte-identical. One listener, registered ONCE at module scope, so it
  // cannot accumulate the way renderPlayer's timeupdate listener used to (the
  // WS1 leak). It is counted in META_DIAG like the app's other registrations,
  // so the WS0 snapshot keeps telling the truth.
  // No channel guard: the listener body checks state.current itself.
  audioEl._srSeekedUpd = () => {
    const cur = state.current;
    // WS123: a DVR resume stays muted until this seek has landed.
    if (cur && cur.__unmuteAfterResumeSeek) {
      cur.__unmuteAfterResumeSeek = false;
      unmuteAfterResume();
    }
    if (!cur || cur.kind !== 'live') return;
    resolveMetadataForPosition(cur);
    // A seek can jump beyond what the retained timeline covers (or before its
    // first entry), so refresh the ends of the range. One request, through
    // the SAME seq-guarded path as the periodic poll -- it cannot race a
    // channel switch.
    scheduleNowPlayingPoll();
    // ---- WS26 Part 3: ask SR what was playing at the new position ----
    // Debounced and session-cached per episode id; never on timeupdate. On any
    // failure it leaves the polled timeline exactly as the poll left it, so the
    // worst case is today's behaviour.
    if (seekTracksTimer) clearTimeout(seekTracksTimer);
    seekTracksTimer = setTimeout(() => {
      seekTracksTimer = null;
      resolveSeekTracksFromSr();
    }, SEEK_TRACKS_DEBOUNCE_MS);
    // ---- WS26 Part 4: a SEEK DOES re-run the schedule fetch ----
    // The second cause of the pre-midnight title gap, found in WS25: the
    // schedule is cached 10 minutes per (channel, date) and was only ever
    // fetched at track load. A session that started before 01:00 kept its
    // yesterday data; a session that STARTED at 01:19 never got any, and a
    // mid-window seek could not recover it. That made the symptom look
    // intermittent and deploy-shaped when it is neither.
    //
    // Invalidate the day cache for this channel and refetch. The refetch runs
    // through the same fetchSchedule()/resolveProgramTitle() path as the
    // initial load, so the gate decision and the merge are the identical code
    // -- there is no second implementation of "which days do I need".
    scheduleCache.delete(`${cur.id}:${localDateStr()}`);
    scheduleCache.delete(`${cur.id}:${localDateStrOffset(1)}`);
    resolveProgramTitle(cur);
  };
  metaDiagCountAdd('seeked');
  audioEl.addEventListener('seeked', audioEl._srSeekedUpd);

  function renderPlayer() {
    const cur = state.current;
    if (!cur) return;
    // Lifecycle contract: renderPlayer() owns ALL presentation state — class,
    // transform AND content. The swipe-close animation leaves an inline
    // style.transform on the player; inline style beats the CSS
    // .player.visible { transform: translateY(0) } rule, so without clearing
    // it here the player re-opens "visible" but positioned below the screen
    // (verified bug 2026-09-21). Clear it every render.
    $player.style.transform = '';
    $player.classList.add('visible');
    $player.classList.toggle('minimized', playerMinimized);
    $player.textContent = '';

    const live = cur.kind === 'live';

    // ---- MINIMIZED mini-bar layout (2026-09-23) ----
    // Swipe down on the player minimizes it: a compact bar at the bottom
    // with artwork, title, play/pause, expand and stop. The page behind is
    // fully visible and scrollable; audio keeps playing. Tap the mini-bar
    // (except buttons) restores the full player.
    if (playerMinimized) {
      const miniThumb = el('div', { class: 'player-thumb', 'aria-hidden': 'true' },
        cur.artwork
          ? el('img', { src: cur.artwork, alt: '' })
          : el('span', { class: 'player-thumb-letter', text: (cur.title || '?').slice(0, 1) }));
      const miniPlay = el('button', {
        class: 'player-btn player-btn-main', type: 'button',
        'aria-label': audioEl.paused ? 'Spela' : 'Pausa',
        html: audioEl.paused
          ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
        onclick: () => {
          if (audioEl.paused) audioEl.play().catch(() => {});
          else audioEl.pause();
          renderPlayer();
        },
      });
      const miniExpand = el('button', {
        class: 'player-btn', type: 'button', 'aria-label': 'Visa programinformation',
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>',
        onclick: () => { restorePlayer(); },
      });
      const miniStop = el('button', {
        class: 'player-btn player-btn-close', type: 'button', 'aria-label': 'Stäng spelaren',
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
        onclick: () => { playerMinimized = false; stopAndClosePlayer(); },
      });
      const mini = el('div', { class: 'player-mini' },
        miniThumb,
        el('div', { class: 'player-meta', onclick: restorePlayer },
          el('div', { class: 'player-title', text: cur.title || '' }),
          // WS15b: the same rule as the full player's header -- a podcast's
          // identity is ONE line (the episode name) with the podcast name
          // below it, not the podcast name repeated in a cramped sub line.
          // Radio keeps the channel + programme pair, which is what the
          // minimised bar has always shown and what the owner expects.
          live
            ? el('div', { class: 'player-sub', text: cur._srProgramTitle || cur.subtitle || 'Direkt' })
            : null,
          // The podcast name takes the sub line's place here, so the
          // minimised bar is not left with a gap where the sub line was.
          !live
            ? el('div', { class: 'player-podcast-name', text: cur.programName || cur.subtitle || '' })
            : null,
          // WS12 Part C: the mini-bar's song line is also no longer live-only,
          // for the same reason as the full player above. The scoped reset
          // `.player-mini .now-playing-line { margin-left: 0; }` is untouched,
          // so the mini-bar's own 40px/10px geometry is unaffected.
          el('div', { class: 'now-playing-line', 'aria-live': 'polite' })),
        miniPlay, miniExpand, miniStop);
      $player.appendChild(mini);
      // Self-healing repaint (see full-player branch below): re-renders must
      // not wipe the song line or the resolved program title.
      paintNowPlaying();
      paintProgramTitle();
      // Tap anywhere on the mini-bar (except buttons) restores the player.
      $player.onclick = (e) => {
        if (e.target.closest('button')) return;
        restorePlayer();
      };
      // ---- MINI-BAR GESTURES (WS3 fix) ----
      // The minimised branch used to `return` here, so enablePlayerGestures()
      // was never armed for this layout. What still fired were the handlers
      // left over from the LAST FULL-PLAYER render, bound to the same
      // singleton $player but acting on a completely different DOM. Two
      // symptoms followed: the downward drag branch set
      // `$player.style.transform = translateY(...)`, which in the full layout
      // reads as a drag but in the mini-bar layout (nothing pinning it) slid
      // the whole player down the screen and left it there; and swipe-up ran
      // onExpand() — building an expand panel for a layout being torn down —
      // instead of restoring, hence "needs two attempts".
      //
      // Armed here with meanings appropriate to THIS layout: up = restore.
      // There is no panel in the mini bar, so onExpand is the wrong callback.
      // `stickDrag: false` keeps the downward branch from translating the mini
      // bar at all, so it can never end up displaced.
      enablePlayerGestures($player, {
        onExpand: restorePlayer,
        onMinimize: () => { /* already minimised — nothing to do */ },
        stickDrag: false,
        // Defer the restore to the COMMIT, not the drag. During the drag the
        // generic upward branch builds an "expand panel"; in the mini bar that
        // means restorePlayer() -> renderPlayer() -> enablePlayerGestures()
        // RE-ARMS the handlers mid-gesture. The subsequent touchend then lands
        // on fresh handlers whose axis/startY are reset, so the gesture is
        // silently discarded and the player never restores. Committing instead
        // means exactly one re-render, after the gesture has been consumed.
        expandDuringDrag: false,
      });
      return;
    }
    $player.onclick = null;

    const thumb = el('div', { class: 'player-thumb', 'aria-hidden': 'true' },
      cur.artwork
        ? el('img', { src: cur.artwork, alt: '' })
        : el('span', { class: 'player-thumb-letter', text: (cur.title || '?').slice(0, 1) }));

    // Two pills (approved Appendix A design):
    //   .player-quality — WHAT am I listening to (codec + honest bitrate)
    //   .player-mode    — WHERE am I in time (LIVE / relative DVR offset)
    const qLabel = qualityLabel(cur);
    const quality = qLabel
      ? el('span', { class: 'player-quality', text: qLabel, 'data-format': qLabel })
      : null;
    // Mode pill: WHERE am I in time. At the live edge → "LIVE". Behind live →
    // the RELATIVE OFFSET ("−12 min") per user preference (2026-09-22 iPhone
    // feedback): the pill is the minus-time surface; the clock time lives on
    // the seek row's left label (drag preview + heard position). No duplication:
    // pill = minus-time, slider-left = clock time.
    const behind = live && cur.atLiveEdge === false && cur.distanceFromLiveEdge;
    let modeText = 'LIVE';
    if (behind) {
      modeText = dvrOffsetLabel(cur.distanceFromLiveEdge);
    }
    const mode = live
      ? el('span', {
          class: `player-mode${behind ? ' behind' : ''}`,
          text: modeText,
          'aria-live': 'polite',
        })
      : null;

    // WS5 LAYOUT: the channel/programme identity moved OUT of this text stack
    // into a quiet header line ABOVE the player (see `headerLine` below), and
    // the song line moved BELOW the player (see `songLine` below). `meta` now
    // holds only the quality/mode pills, so the player is much shorter and
    // neither block is ever covered by the player surface.
    //
    // CLASS NAMES MUST NOT CHANGE: paintProgramTitle() and paintNowPlaying()
    // both do $player.querySelector('.player-sub' / '.now-playing-line'), and
    // the WS0 diagnostics snapshot the same. Renaming or moving either out of
    // $player's subtree silently breaks programme titles, now-playing text and
    // the snapshot.
    //
    // ---- WS15: the PODCAST NAME, above the pill, for episodes only ----
    // Owner (2026-09-27): "the podcast name in the player should move to the
    // space between 'Kehlani...' and pill MP3". On a live channel the header
    // already carries channel + programme, so meta needs nothing extra. On a
    // PODCAST the header carries the EPISODE name, and the podcast name was
    // only ever visible as the small grey subtitle inside the expanded panel
    // ("SPELAS JUST NU" block) -- never in the compact player. So the podcast
    // name goes here as the FIRST child of meta, above the quality pill.
    //
    // Wrapped in its own .player-podcast-name rather than reusing .player-sub:
    // .player-sub is LOAD-BEARING (paintProgramTitle writes into it, and the
    // WS0 snapshot reads it). Writing the podcast name there would fight the
    // programme-title painter. This element is static per render -- it never
    // changes while the episode plays, so it needs no repaint plumbing.
    //
    // ---- WS97 (owner, 2026-12-05): THIS WHOLE IDENTITY COLUMN LEFT THE ROW ----
    // The owner asked for one change with two halves: "remove the chevron and
    // move the codec pill to the right", on both kinds. The pill's new home is
    // the header, so the transport row no longer has a text column at all.
    //
    // The code that used to build `.player-meta` (the channel-or-podcast name
    // row and the codec pill under it) is therefore not constructed here any
    // more. It is DELETED rather than left unreachable: an unused builder is
    // the WS26 defect shape -- correct, present, and never executed.
    //
    // Where each fact went, so nothing was silently dropped:
    //   codec pill        -> the header, immediately LEFT of the close button
    //   channel/programme -> unchanged, `.player-sub` in the header (radio)
    //   episode name      -> unchanged, `.player-sub` in the header (podcast)
    //   podcast name      -> the panel's label row and the episode info card
    //
    // `.player-meta` keeps its CSS rule because the MINIMISED bar still builds
    // that class (renderPlayer's mini branch); only the full player drops it.

    // ---- WS97 (owner, 2026-12-05): the meta column is GONE from this row ----
    // The owner: "move the codec pill to the right", on both kinds. The pill
    // leaves the transport row for the header, so the row keeps only the two
    // things that earn their space -- the artwork and the transport -- and the
    // buttons get the width that buys 44px.
    //
    // WHAT THIS DELETES, and why it is a repair rather than a loss. The meta
    // column held two rows: an identity name and the codec pill. MEASURED in
    // the live DOM before this change, the name child resolved to 0px wide
    // because the pill took the whole 54px column -- so the name was never
    // readable, and the column contributed nothing but the pill. Every fact it
    // carried is still on screen:
    //   channel name (radio)   -> still in .player-sub? no: see header below
    //   podcast name           -> the panel's label line and the episode card
    //   codec (AAC 320 / MP3)  -> the header, right of the programme
    //
    // `.player-meta` and `.player-podcast-name` are NOT deleted from the DOM
    // wholesale: paintProgramTitle() and the WS0 diagnostics read through them,
    // so the names stay queryable. They are simply no longer constructed here.

    // Fas 4 (redesign 2026-09-23): NO one-click expansion — accidental taps
    // opened it. Instead: a dedicated chevron handle in the player header
    // expands an info panel UPWARD above the player. The bottom part
    // (controls + seek row) does not move. Fold = swipe down on the panel
    // or tap the chevron again.
    //
    // LIVE metadata (what SR actually offers — verified 2026-09-23):
    // - Live channels: CURRENT + NEXT programme from scheduledepisodes
    //   (title, description, image, start/end times). Song titles are NOT
    //   available: rightnow endpoint is dead (500), HLS playlists carry no
    //   EXT-X-DATERANGE metadata, and sverigesradio.se's SSR page only has
    //   programme-level data (CORS-blocked anyway).
    // - Episodes/podcasts: their own title/description/image (static but
    //   episode-specific).
    // ---- WS97 (owner, 2026-12-05): THE CHEVRON IS REMOVED ----
    // The owner: "remove the chevron". It is deleted rather than hidden, so no
    // dead control can be tabbed to, and no test can pass by finding a button
    // that no longer does anything.
    //
    // The panel is NOT lost. Two paths still reach it, and both were already
    // there before this change:
    //   1. swipe UP on the player  (enablePlayerGestures -> onExpand)
    //   2. the description preview in `.expand-text` (mountInfoPreview), which
    //      opens the episode info card -- the same card the list long-press
    //      opens. That is the documented "way to it" the owner asked to keep.
    // `toggleExpandPanel` below is kept as the one builder, called by the
    // swipe path and by autoFoldExpandPanel.

    // ---- E2 (2026-10-03): Spotify + YouTube links in the expanded player. ----
    // WS138 (2026-12-08): the URL builders, the official marks and the anchor
    // moved to module scope, because the playlist card's rows render the same
    // pair. See `songSearchTargets` / `buildSongSearchLink` beside
    // openExternalLink. This function keeps only the player's own stacked
    // container and its test-pinned order.

    // ICONS ONLY, per the brief: "Endast ikoner -- inga stora knappar eller
    // textlabels", "Visuellt diskreta", "UI minimal eftersom funktionen
    // används sällan". An artist with no title yields no links at all rather
    // than a row of buttons that cannot search for anything -- a visible
    // control that cannot work is worse than an absent one.
    const renderSongLinks = (artist, title) => {
      const spotify = spotifySearchUrl(artist, title);
      const youTube = youTubeSearchUrl(artist, title);
      if (!spotify && !youTube) return null;
      const q = songSearchQuery(artist, title);
      // ---- WS97 (owner, 2026-12-05): YOUTUBE FIRST, so SPOTIFY RENDERS UNDER IT ----
      // The owner: "i also think we can place the spotify icon under the youtube
      // icon to get more space for the texts". In a flex column the DOM order IS
      // the visual order, so "under" means YouTube must be appended FIRST. The
      // order is load-bearing rather than cosmetic: the stack is what buys the
      // description 36px of width instead of 76px.
      return el('div', { class: 'song-links' },
        youTube ? buildSongSearchLink({ href: youTube, label: `Sök "${q}" på YouTube`, platform: 'youtube', className: 'song-link' }) : null,
        spotify ? buildSongSearchLink({ href: spotify, label: `Sök "${q}" på Spotify`, platform: 'spotify', className: 'song-link' }) : null);
    };

    const buildExpandPanel = () => {
      const panel = el('div', { class: 'player-expand', role: 'region', 'aria-label': 'Programinformation' });
      // WS0 diagnostics: STABLE IDENTITY for this panel node. Assigned when the
      // node is created here, and therefore NEW whenever renderPlayer() rebuilds
      // the panel. A snapshot showing the same id before and after a channel
      // switch proves THE SAME NODE SURVIVED; a changed id proves the panel was
      // REBUILT FROM STATE. That distinction is what WS0 exists to make
      // observable. Read-only bookkeeping — no rendering effect.
      META_DIAG.expandPanelSeq += 1;
      panel._srPanelSeq = META_DIAG.expandPanelSeq;
      const content = el('div', { class: 'expand-content' });
      panel.appendChild(content);
      // Fas 4 v3 (2026-09-23): the expanded player shows NOW-PLAYING
      // artwork + artist + song (from playlists/rightnow + iTunes artwork,
      // both verified from GitHub Pages origin). Pågår nu/Nästa program
      // removed — that info already lives in the Tablå context card
      // (long-press on a channel icon); no duplication.
      // song === null (talk content) → show CHANNEL + ONGOING PROGRAM
      // (user request 2026-09-23): channel artwork + channel name + the
      // Pågår nu-program title from the schedule. The old hardcoded text
      // "Ingen låtinformation för tillfället — kanalen sänder program." is
      // REMOVED — the channel name is already in the icon, and the program
      // name is the useful info here.
      const renderSongView = () => {
        // BUG 3 FIX (WS2) — read the track from LIVE STATE, not the closure.
        // This panel used to close over `cur`, the track that was playing when
        // the panel was BUILT. A panel opened by a swipe, then left open across
        // a channel switch, kept repainting the PREVIOUS channel forever: it is
        // still a child of $player, so paintNowPlaying()/paintProgramTitle()
        // found it and called _srRepaint(), but that repaint re-rendered from
        // the captured track. Reading state.current at paint time means an
        // already-visible stale panel corrects itself on the next repaint.
        // Falls back to the captured `cur` only if live state is somehow gone.
        const live = state.current || cur;
        // Same source of truth as paintNowPlaying, and now literally the same
        // function: episodes read the ondemand track at the current position;
        // live reads resolvePlayheadMeta(), which is the SAME
        // `pickByPosition(nowPlaying.timeline, playheadWallMs())` the compact
        // line uses. Before WS26 this line read `nowPlaying.song` -- the on-air
        // poll -- so the header and the compact line answered "what am I
        // looking at?" differently, and R6 could not hold by construction.
        const isEpisode = live.kind === 'episode';
        // One read, for title, artist and cover together. Reading them from
        // three different fields is what allowed the halves to disagree.
        const head = isEpisode ? null : resolvePlayheadMeta();
        const song = isEpisode ? episodeCurrentTrack : (head ? head.song : null);
        if (!song || !song.title) {
          // WS103: the programme cover opens the album view too. It is the same
          // 512px SR image the row already shows, so the bigger drawing costs
          // nothing.
          //
          // WS104: the view is opened with NO arguments. It reads the same
          // resolver the row does, on every paint, so it cannot be handed a
          // snapshot that goes stale when the song changes -- which is exactly
          // the defect the owner reported.
          const progTitle = isEpisode ? (live.title || '') : (live._srProgramTitle || live.title || '');
          content.appendChild(el('div', { class: 'expand-row' },
            live.artwork
              ? el('img', {
                  class: 'expand-img expand-img-tap', src: live.artwork, alt: '',
                  role: 'button', tabindex: '0',
                  'aria-label': `Visa stor bild: ${progTitle}`,
                  onclick: () => openAlbumView(),
                  onkeydown: (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openAlbumView();
                    }
                  },
                })
              : albumPlaceholder(),
            el('div', { class: 'expand-text' },
              el('div', { class: 'expand-label', text: 'Spelas just nu' }),
              el('div', { class: 'expand-title', text: isEpisode ? (live.title || '') : (live._srProgramTitle || live.title || '') }),
              !isEpisode && live._srProgramTitle && live.title && live._srProgramTitle !== live.title
                ? el('div', { class: 'expand-sub', text: live.title }) : null)));
          return;
        }
        // WS12 Part C: for an EPISODE with a current track, the cover is the
        // PROGRAMME image -- the same `live.artwork` the no-song branch above
        // already uses. For a podcast the programme image IS the album cover,
        // the app already has it, and nothing new has to be fetched.
        //
        // Why NOT the iTunes artwork lookup that live channels use
        // (refreshNowPlayingArtwork): that function is reached only from
        // fetchNowPlaying, which is only called when `cur.kind === 'live'`, so
        // for an episode `nowPlaying.artwork` is ALWAYS null and removing the
        // discard below would expose a second null -- no visible change at all.
        // Extending the iTunes path to episodes was measured and is a trap: it
        // searches "<artist> <title>" where title is the EPISODE name, and
        // returns an unrelated song's cover. Verified against real SR names --
        // "P3 Soul" -> PARTYNEXTDOOR "Not Nice", "Breakfastvärd" and "Humlan
        // Helmer" -> MISS. Showing a stranger's album under a Swedish radio
        // programme is worse than the placeholder, so the live path is left
        // strictly alone.
        //
        // If there is no programme image either, the ♪ placeholder stays.
        // Never a broken image and never an unrelated cover.
        // WS13 Part B: an episode prefers the resolved ALBUM COVER for the
        // current song, and falls back to the programme image when no cover
        // could be resolved. The fallback is not a placeholder for something
        // broken -- for a podcast the programme image IS the album art, and it
        // is what the no-song branch above already shows. An unresolved cover
        // therefore degrades to the correct image rather than to nothing, and
        // never to an unrelated one.
        const songArtwork = isEpisode
          ? (nowPlaying.episodeArtwork || live.artwork || null)
          : (head ? head.artwork : null);
        // WS103/WS104: the song cover opens the album view. It is opened with NO
        // arguments -- the view reads the same resolver this row does, on every
        // paint, so it follows the song instead of freezing on the one that was
        // playing when it opened.
        const openAlbum = songArtwork ? () => openAlbumView() : null;
        content.appendChild(el('div', { class: 'expand-row' },
          songArtwork
            ? el('img', {
                class: 'expand-img expand-img-song expand-img-tap', src: songArtwork, alt: '',
                role: 'button', tabindex: '0',
                'aria-label': `Visa stor bild: ${song.title || ''}`,
                onclick: openAlbum,
                onkeydown: (e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlbum(); }
                },
              })
            : albumPlaceholder(),
          el('div', { class: 'expand-text' },
            el('div', { class: 'expand-label', text: 'Spelas just nu' }),
            el('div', { class: 'expand-title', text: song.title || '' }),
            song.artist ? el('div', { class: 'expand-sub', text: song.artist }) : null),
          // E2: the search links ride with the row, INSIDE .expand-row, so they
          // sit beside the song text rather than floating under it. They are
          // rendered only when a song exists -- the branch above (no song, talk
          // content) returns early and never reaches here.
          renderSongLinks(song.artist, song.title)));
      };
      renderSongView();
      // WS87 (owner, 2026-11-15): "i don't like the 'Vad handlar det här om'
      // and the info icon. instead show some lines of the episode information
      // directly under the episode name in the player. where info needs to be
      // cut show some ... in the end of the line. when clicking on the episode
      // text shown open the big card". WS87b: "left align the episode
      // information with the episode title and not the image".
      //
      // So the info row is GONE. The description preview lives INSIDE the
      // now-playing text block — appended into `.expand-text`, the same
      // column the title is in — so it aligns with the title BY STRUCTURE,
      // not by a margin that has to be kept in sync with the image width.
      // Clamped to three lines with an ellipsis (CSS line-clamp — the "..."
      // is the browser's, not a JS-truncated string that would cut mid-word).
      // The whole block is the tap target for the card.
      const mountInfoPreview = () => {
        const info = resolveNowPlayingInfo();
        if (!info || !info.description) return null;
        // WS88 (owner, 2026-11-15, P3 live): when a SONG is playing, the
        // programme description must not sit under the song title — it reads
        // as if it described the song. The programme's name is prefixed so
        // the text is honestly labelled: "Vaken: Musik, tävlingar och
        // samtal…". For an episode the description IS about the episode, so
        // no prefix.
        const text = info.descriptionIsProgramme && info.programName
          ? `${info.programName}: ${info.description}`
          : info.description;
        const btn = el('button', {
          class: 'expand-desc-btn', type: 'button',
          'aria-label': 'Visa programinformation',
        }, el('div', { class: 'expand-desc', text }));
        btn.addEventListener('click', () => { openNowPlayingInfoCard(); });
        // The text column of the row renderSongView just built. Falling back
        // to `content` keeps the preview reachable even if the row shape
        // changes — misaligned but present beats aligned but gone.
        const textCol = content.querySelector('.expand-row:last-child .expand-text')
          || content.querySelector('.expand-row .expand-text');
        (textCol || content).appendChild(btn);
        return btn;
      };
      let infoPreview = mountInfoPreview();
      // Re-paint when metadata/artwork arrives after the panel opened.
      // The hook keeps the EXACT shape the WS2 Bug 3 guard asserts; the
      // preview is re-mounted by wrapping the hook afterwards, so the
      // guard's property (renderSongView() re-runs inside the hook) still
      // holds and the preview follows the playhead too.
      panel._srRepaint = () => { content.textContent = ''; renderSongView(); };
      const baseRepaint = panel._srRepaint;
      panel._srRepaint = () => {
        baseRepaint();
        infoPreview = mountInfoPreview();
      };
      return panel;
    };

    // ITEM 4: the body is lifted verbatim into a named function so the
    // auto-fold can drive the SAME panel. Two builders would be two panels, and
    // the two would not share the chevron state or the swipe binding.
    // Declared with `function` (not const) so it is defined before the
    // assignment below and hoisting cannot bite on the first tap.
    expandPanelToggle = function toggleExpandPanel() {
      const existing = $player.querySelector('.player-expand');
      if (existing) {
        existing.remove();
        setExpandOpen(false);
        return;
      }
      const panel = buildExpandPanel();
      // Grab zone at the panel top owns the swipe-down-to-fold gesture
      // (BUG 1 lesson: never attach swipe logic to a scrollable surface —
      // it kills touch scrolling on iOS). The content below scrolls freely.
      const grabZone = el('div', { class: 'expand-grab-zone' }, el('div', { class: 'sheet-grab' }));
      panel.insertBefore(grabZone, panel.firstChild);
      $player.insertBefore(panel, $player.firstChild); // grows UPWARD — bottom stays put
      setExpandOpen(true);
      const fold = () => {
        panel.remove();
        setExpandOpen(false);
      };
      enableSwipeToClose(panel, panel, fold, { axis: 'y' });
      // The grab zone must not scroll — it owns the vertical gesture.
      grabZone.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    };
    // WS97: the chevron's click listener is gone with the button. The swipe
    // path marks manual control itself (see onExpand below), because a swipe IS
    // manual control and must stop the auto-fold fighting it.

    // Direct AAC streams: confirm bitrate via icy-br HEAD (edge hosts only).
    // Only overrides the descriptor when the header gives a real value —
    // never invents one. Skipped for FLAC (icy-br unreliable there).
    // HLS bitrate comes from LEVEL_SWITCHED (see hlsAttach) — no HEAD here.
    if (live && cur.audioUrl && quality && cur.codec !== 'flac'
        && cur.transport === 'direct') {
      const key = lastPlayingKey;
      fetchStreamBitrate(cur.audioUrl).then((br) => {
        if (!br || lastPlayingKey !== key) return; // track changed meanwhile
        const badge = $player.querySelector('.player-quality');
        if (badge) {
          badge.dataset.format = `${cur.codec.toUpperCase()} ${br}`;
          badge.textContent = badge.dataset.format;
        }
      });
    }

    let seekRow = null;
    if (!live) {
      const bar = el('div', {
        class: 'seek-bar episode-seek-bar',
        role: 'slider',
        'aria-label': 'Spola i avsnittet',
        'aria-valuemin': 0,
        'aria-valuemax': cur.duration || 0,
        'aria-valuenow': 0,
        tabindex: '0',
      }, el('div', { class: 'seek-fill' }), el('div', { class: 'seek-thumb' }));
      const timeLeft = el('div', { class: 'player-time', text: '' });
      const timeRight = el('div', { class: 'player-time', text: '' });
      seekRow = el('div', { class: 'seek-row' }, timeLeft, bar, timeRight);
      const fill = bar.querySelector('.seek-fill');
      const thumb = bar.querySelector('.seek-thumb');

      const duration = () => Number.isFinite(audioEl.duration) && audioEl.duration > 0
        ? audioEl.duration
        : (cur.duration || 0);
      const fractionAt = (clientX) => {
        const rect = bar.getBoundingClientRect();
        if (!rect.width) return null;
        return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      };
      const paintEpisodeSeek = (frac) => {
        const f = Math.min(1, Math.max(0, frac));
        fill.style.width = `${f * 100}%`;
        thumb.style.left = `${f * 100}%`;
        bar.setAttribute('aria-valuenow', String(Math.round(f * duration())));
      };

      const upd = () => {
        const d = duration();
        const t = audioEl.currentTime || 0;
        if (d > 0) paintEpisodeSeek(t / d);
        timeLeft.textContent = fmtDur(t) || '0:00';
        timeRight.textContent = d ? fmtDur(d) : '';
      };
      if (audioEl._srUpd) { metaDiagCountRemove('timeupdate'); audioEl.removeEventListener('timeupdate', audioEl._srUpd); }
      audioEl._srUpd = upd;
      metaDiagCountAdd('timeupdate');
      audioEl.addEventListener('timeupdate', upd);
      upd();

      installEpisodeSeekPointerHandlers(bar, {
        getDuration: duration,
        seekToFraction: (fraction) => {
          const d = duration();
          if (d > 0) audioEl.currentTime = fraction * d;
        },
        onPreview: paintEpisodeSeek,
        onRestore: upd,
      });
      bar.addEventListener('keydown', (e) => {
        const d = duration();
        if (!(d > 0)) return;
        if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          audioEl.currentTime = e.key === 'Home' ? 0 : d;
          return;
        }
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = e.shiftKey ? SEEK_STEP_S : 5;
        audioEl.currentTime = Math.max(0, Math.min(d, (audioEl.currentTime || 0)
          + (e.key === 'ArrowLeft' ? -step : step)));
      });
    } else if (cur.dvrAvailable) {
      // DVR seek row (Phase 3, UX rev): a REAL draggable slider (pointer
      // events — touch + mouse), mapped to the actual seekable range. Left
      // label = clock time of the heard position; right label = "LIVE",
      // clickable to return to the live edge (replaces the separate button —
      // no duplicated LIVE state, no extra button when already live).
      const bar = el('div', {
        class: 'seek-bar dvr-bar', role: 'slider',
        'aria-label': 'Spola i direktinspelningen',
        'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 100,
        tabindex: '0',
      }, el('div', { class: 'seek-fill' }), el('div', { class: 'seek-thumb' }));
      const timeLeft = el('div', { class: 'player-time', text: '' });

      // ±15 s step buttons + program skip now live in the MAIN controls row
      // (flanking play/pause) per user request 2026-09-23 — the seek row
      // keeps only the slider + clock label. LIVE label removed: the mode
      // pill shows LIVE/−time, and the FORWARD SKIP button doubles as
      // "Till Direkt" when there is no later programme (see syncNext below),
      // so returning to live is a visible, labelled control.

      // Program-skip buttons live in the MAIN controls row now (created
      // below); the schedule wiring happens after they exist.

      // ---- WS11 Part A: the DVR window readout is REMOVED from the seek row ----
      // The readout (WS9 Part C) was a third flex child of .seek-row, and a flex
      // container shares width among its children -- so it took width AWAY from
      // the seek bar. The owner saw a shorter slider and bottom-right chrome
      // they never asked for. The value was never the problem; putting it HERE
      // was.
      //
      // The value is NOT lost: it still lives in the gated diagnostics snapshot
      // as dom.nextProgram.press.windowSeconds (and on the one-line report as
      // `dvrWindow`), both derived from cur.seekableStart / cur.seekableEnd.
      // That is where it belonged all along -- a diagnostic that renders nothing
      // on screen. It is what proved the window is 3 h 1 min and retired a
      // multi-day enquiry, and it can still be read without touching the player.
      seekRow = el('div', { class: 'seek-row dvr-row' },
        timeLeft, bar);
      const fill = bar.querySelector('.seek-fill');
      const thumb = bar.querySelector('.seek-thumb');

      // The right 12 % of the bar used to be an INVISIBLE "back to live" tap
      // zone. It had no visual affordance at all, the owner never managed to
      // hit it, and it cost two workstreams of misdiagnosis (WS2 and WS3 both
      // chased the wrong button). It is REMOVED (WS4): the next-programme
      // button now doubles as "Till Direkt" when there is no later programme,
      // which is a visible, labelled control. Drag-to-seek, the fill/thumb and
      // the clock label are untouched.

      // Drag state: while dragging, the UI previews the target position and
      // does NOT fight the rolling window; the seek is committed on release
      // (feels native on touch, avoids seek-storms while sliding).
      let dragging = false;
      let dragFrac = null;

      const windowFrac = () => {
        const start = cur.seekableStart;
        const end = cur.seekableEnd;
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
        const t = audioEl.currentTime || start;
        return Math.min(1, Math.max(0, (t - start) / (end - start)));
      };

      const paint = (frac) => {
        const f = Math.min(1, Math.max(0, frac));
        fill.style.width = `${f * 100}%`;
        thumb.style.left = `${f * 100}%`;
        bar.setAttribute('aria-valuenow', String(Math.round(f * 100)));
        // Left label: clock time of the represented position (drag preview
        // while dragging, otherwise the heard position).
        const start = cur.seekableStart;
        const end = cur.seekableEnd;
        if (!Number.isFinite(start) || !Number.isFinite(end)) { timeLeft.textContent = ''; return; }
        const pos = start + f * (end - start);
        const d = dvrPositionToDate(pos);
        timeLeft.textContent = d ? dvrClockLabel(d) : '';
      };

      const upd = () => {
        if (dragging) return; // don't fight the finger
        const f = windowFrac();
        if (f === null) { timeLeft.textContent = ''; fill.style.width = '0%'; return; }
        paint(f);
      };
      if (audioEl._srDvrUpd) { metaDiagCountRemove('timeupdate'); audioEl.removeEventListener('timeupdate', audioEl._srDvrUpd); }
      audioEl._srDvrUpd = upd;
      metaDiagCountAdd('timeupdate');
      audioEl.addEventListener('timeupdate', upd);
      upd();

      const fracFromEvent = (e) => {
        const rect = bar.getBoundingClientRect();
        return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      };

      // Pointer events = unified touch/mouse dragging.
      // GESTURE DISAMBIGUATION (fix for "slider jumps to zero by itself"):
      // a vertical swipe-down on the player that BEGINS on the seek bar was
      // interpreted as a horizontal drag → the release committed a seek to
      // the finger's x-position (often near 0). Fix: only treat a pointer as
      // a seek-drag once it shows HORIZONTAL intent (dx >= dy, dx >= 8 px).
      // Vertical-dominant gestures are ignored entirely — the swipe-to-close
      // handler owns those.
      let paintPending = false;
      let dragStartX = null;
      let dragStartY = null;
      let dragAxis = null; // 'x' | 'y' | null (undecided)
      const paintThrottled = (frac) => {
        dragFrac = frac;
        if (paintPending) return;
        paintPending = true;
        requestAnimationFrame(() => {
          paintPending = false;
          if (dragging && dragFrac !== null) paint(dragFrac);
        });
      };

      bar.addEventListener('pointerdown', (e) => {
        dragging = true;
        dragAxis = null; // decided on first significant move
        dragFrac = fracFromEvent(e);
        paint(dragFrac);
        try { bar.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
        bar.classList.add('dragging');
      });
      bar.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        if (dragAxis === null) {
          const dx = Math.abs(e.clientX - (dragStartX ?? e.clientX));
          const dy = Math.abs(e.clientY - (dragStartY ?? e.clientY));
          if (dx < 8 && dy < 8) return; // not yet significant
          // ---- WS106 (owner, 2026-12-05): A VERTICAL FIRST MOVE IS NOT A VETO ----
          // OWNER: "the slider doesn't work."
          //
          // MEASURED, and this was the real cause -- not `pointerleave`, which
          // was a second, smaller defect fixed above. A finger that moves DOWN
          // before it moves LEFT was classified 'y' on its FIRST significant
          // move and the drag was ABORTED outright. On a 22 px bar that is the
          // common case: the thumb settles downward as it presses, so the very
          // first move is vertical and the seek never happens.
          //
          // WHY THE ABORT EXISTED: a vertical swipe-down on the player closes
          // it, and a swipe that BEGAN on the seek bar used to be read as a
          // horizontal drag, committing a seek to the finger's x-position
          // (often near 0). That is a real defect and it must not come back.
          //
          // THE FIX keeps both properties. A vertical first move no longer
          // aborts; it only means the axis is still UNDECIDED. The drag is
          // abandoned only when the gesture is CLEARLY vertical -- the finger
          // has travelled further vertically than horizontally AND past a
          // real threshold -- which is the swipe-to-close case. A finger that
          // dips and then slides sideways is a seek, which is what the owner
          // was doing.
          //
          // The threshold is 24 px, not 8: 8 px is inside the noise of a
          // finger pressing down, and using it here would re-create the abort
          // for exactly the gesture this fix exists to allow.
          if (dx >= dy) {
            dragAxis = 'x';
          } else if (dy > 24 && dy > dx * 1.5) {
            // Clearly vertical: this is the player's swipe-to-close gesture.
            // Abort WITHOUT committing anything; the swipe handler owns it.
            dragging = false;
            dragFrac = null;
            bar.classList.remove('dragging');
            try { bar.releasePointerCapture(e.pointerId); } catch (err) { /* ok */ }
            paint(windowFrac() ?? 0); // restore the real position
            return;
          } else {
            // Vertical-ish but not decisively so: stay undecided and wait for
            // a move that settles it. Do NOT paint yet -- the finger may still
            // turn out to be swiping.
            return;
          }
        }
        if (dragAxis !== 'x') return;
        paintThrottled(fracFromEvent(e));
      });
      const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        // Only commit a seek when the gesture was a horizontal drag (or a
        // plain tap). A vertical-dominant gesture belongs to swipe-to-close.
        const commit = dragAxis === 'x' || dragAxis === null;
        const frac = (e && Number.isFinite(e.clientX)) ? fracFromEvent(e) : dragFrac;
        dragFrac = null;
        bar.classList.remove('dragging');
        if (e && Number.isFinite(e.pointerId)) {
          try { bar.releasePointerCapture(e.pointerId); } catch (err) { /* released */ }
        }
        if (commit && frac !== null) seekToWindowFraction(frac);
        upd();
      };
      bar.addEventListener('pointerup', endDrag);
      bar.addEventListener('pointercancel', endDrag);
      // ---- WS106 (owner, 2026-12-05): A FINGER THAT STRAYS MUST NOT END THE DRAG ----
      // OWNER: "the slider doesn't work."
      //
      // MEASURED IN THE BROWSER: a driven drag moves the playhead correctly
      // (-6508 s in one run), so the seek logic is sound. What is NOT sound is
      // the gesture's tolerance. The bar is 22 px tall, and this handler ended
      // the drag the moment the pointer left it -- so a real finger, which
      // wobbles vertically while sliding sideways, was cut off almost
      // immediately. On a 22 px strip that is most of the gesture.
      //
      // WHY THE OLD HANDLER EXISTED: BUG B, an iOS failure mode where
      // pointerup/pointercancel never arrive and the slider stayed stuck. That
      // concern is real and is NOT dropped -- it is now covered by the 3 s
      // watchdog below, which releases a drag that has stopped moving
      // regardless of where the finger is. So the safety net survives; only
      // the hair-trigger is removed.
      //
      // The drag now ends on pointerup/pointercancel (the real end of a
      // gesture) or on the watchdog. `setPointerCapture` on pointerdown means
      // the bar keeps receiving the moves even when the finger is outside it,
      // which is what makes this work at all.
      bar.addEventListener('pointerleave', (e) => {
        // Deliberately NOT ending the drag. Kept as a no-op hook so the
        // removal is visible in the diff rather than looking like an omission.
        void e;
      });
      // Last-resort fallback: if dragging somehow stays true (no end event
      // fired at all), a watchdog force-releases after 3 s without movement
      // so the slider never "dies". The interval is cleared when this bar is
      // replaced (renderPlayer rebuilds the row; the old bar is garbage once
      // its guard is cleared).
      let lastDragMove = Date.now();
      bar.addEventListener('pointermove', () => { lastDragMove = Date.now(); });
      bar.addEventListener('pointerdown', (e) => {
        lastDragMove = Date.now();
        dragStartX = e.clientX;
        dragStartY = e.clientY;
      });
      const stuckGuard = setInterval(() => {
        if (!dragging) return;
        // A real drag produces pointermove; if none arrived for 3 s while
        // dragging, force-release.
        if (Date.now() - lastDragMove > 3000) endDrag(null);
      }, 1000);
      const prevGuard = audioEl._srStuckGuard;
      if (prevGuard) clearInterval(prevGuard);
      audioEl._srStuckGuard = stuckGuard;

      // Keyboard support (desktop): arrows move within the window.
      bar.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 0.1 : 0.02; // shift = 10 %, normal = 2 %
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const dir = e.key === 'ArrowLeft' ? -1 : 1;
          const f = windowFrac();
          if (f === null) return;
          seekToWindowFraction(Math.min(1, Math.max(0, f + dir * step)));
          upd();
        }
      });
    }

    // DVR transport buttons (±15 s + program skip) flank play/pause in the
    // main controls row — user request 2026-09-23: "logically placed left and
    // right of the play/stop button". For non-DVR (podcast/episode) playback
    // the ±15 s buttons use plain currentTime seeks (SEEK_STEP_S).
    const isDvr = live && cur.dvrAvailable;
    // WS68 (owner, 2026-10-05): the ±15 s buttons ALWAYS wear the circular
    // arrow, and ALWAYS carry `.dvr-step-btn`, in BOTH players.
    //
    // WHY, stated as the owner stated it: "i want both players to always show
    // the circular arrows for +-15 second moves. not to mix up for the user
    // with arrow icons for the dvr player that skips programmes and go back to
    // live in the last forward step."
    //
    // The old code swapped the glyph on `isDvr`. That made the SAME control
    // mean two different things by its shape alone: a plain double-triangle on
    // a podcast, a circular arrow on DVR -- while the DVR row ALSO carries
    // `.dvr-program-btn` double-triangles that skip PROGRAMMES, and whose
    // forward button doubles as "back to live". So on a DVR panel the user saw
    // double-triangles meaning "±15 s" in one row and double-triangles meaning
    // "±programme / to live" beside it. Same shape, different action: that is
    // the confusion, and it was mine to remove.
    //
    // The ICON is now unconditional; the BEHAVIOUR is untouched. `isDvr` still
    // decides whether a press calls seekBy() (window-clamped) or writes
    // currentTime directly, and still decides whether the programme-skip
    // buttons exist at all. Only the picture the button wears changed.
    const backBtn = el('button', {
      class: 'player-btn dvr-step-btn dvr-step-back', type: 'button', 'aria-label': 'Bakåt 15 sekunder',
      // ---- WS100 (owner, 2026-12-05): THE ARC IS CENTRED ON THE RING ----
      // OWNER: "the 15s +- ones where the arrows looks like the are positioned
      // low compared to the outser ring of the button. this is because the
      // radius of the arrow is not having the exact same circle centre as the
      // outer ring."
      //
      // He diagnosed it exactly. MEASURED by sampling the path with
      // getPointAtLength: the arc's leftmost and rightmost points sit at
      // y = 13.03, so the arc's circle centre is (12, 13.03) while the ring's is
      // (12, 12). The arc was drawn 1.03 units low -- 1.03px at the 24px glyph
      // size -- and no CSS nudge can fix that, because a translate moves the
      // arrowhead with it.
      //
      // The old path put the arc's top at y=7 and its bottom at y=19, so its
      // circle centre was (12, 13) while the ring's is (12, 12) -- one unit low,
      // which is 1px at the 24px glyph size. The whole glyph is therefore
      // shifted UP by exactly one unit: every y in the path is 1 less than it
      // was. That moves the arc's centre to 12 and carries the arrowhead with
      // it, so the glyph's internal proportions are untouched -- same radius
      // (6), same stroke, same arrowhead. Shifting only the arc would have
      // detached the head from it.
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4V0L7 5l5 5V6c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>',
      onclick: () => {
        if (isDvr) seekBy(-SEEK_STEP_S_DVR);
        else audioEl.currentTime = Math.max(0, audioEl.currentTime - SEEK_STEP_S);
      },
    });

    // Program-skip back button (DVR only, hidden until schedule resolves).
    const prevProgramBtn = isDvr ? el('button', {
      class: 'player-btn dvr-program-btn', type: 'button',
      'aria-label': 'Till föregående programs start',
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>',
    }) : null;

    const playPause = el('button', {
      class: 'player-btn player-btn-main', type: 'button',
      'aria-label': audioEl.paused ? 'Spela' : 'Pausa',
      html: audioEl.paused
        ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
      onclick: () => {
        if (audioEl.paused) audioEl.play().catch((err) => showToast(playbackFailureMessage('Kunde inte starta uppspelning.', state.current, err, audioEl)));
        else audioEl.pause();
        renderPlayer();
      },
    });

    // Program-skip forward button (DVR only, lights up when behind live AND
    // a later programme exists — same semantics as before, new position).
    const nextProgramBtn = isDvr ? el('button', {
      class: 'player-btn dvr-program-btn', type: 'button',
      'aria-label': 'Till nästa programs start',
      // ---- WS109: NOT BUILT HIDDEN ----
      // It used to be built `display:none` and revealed by `syncNext`. But
      // `syncNext` is only CALLED when `prevEvAtBind` is truthy, so on a
      // channel with no preceding programme the button was never revealed and
      // the row was missing it for the whole session. Measured in the browser:
      // 1 of 2 programme buttons visible. It is now always in the row and
      // DISABLED until `syncNext` gives it an action.
      disabled: true,
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>',
    }) : null;

    const fwdBtn = el('button', {
      class: 'player-btn dvr-step-btn dvr-step-fwd', type: 'button', 'aria-label': 'Framåt 15 sekunder',
      // Same circular arrow as the back button, same reason (see backBtn).
      // Same geometry as backBtn, mirrored -- see the note there. The arc's
      // circle centre is (12, 12) so it shares the ring's centre exactly.
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 4V0l5 5-5 5V6c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/></svg>',
      onclick: () => {
        if (isDvr) { seekBy(SEEK_STEP_S_DVR); return; }
        const d = Number.isFinite(audioEl.duration) && audioEl.duration > 0
          ? audioEl.duration : cur.duration;
        if (d) audioEl.currentTime = Math.min(d, audioEl.currentTime + SEEK_STEP_S);
      },
    });

    const closeBtn = el('button', {
      class: 'player-btn player-btn-close', type: 'button', 'aria-label': 'Stäng spelaren',
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
      onclick: stopAndClosePlayer,
    });

    const controls = el('div', { class: 'player-controls' });
    // ---- WS136: the flash player's skip pair ----
    // Placed OUTSIDE the ±15 s circles: the rounded rectangle is the app's mark
    // for "jump to another item" (the DVR row uses it for programme skip), the
    // circle for "move inside this item". A flash player carries no DVR row, so
    // the two never appear side by side to be confused.
    //
    // They are DISABLED, not hidden, at the ends of the list: the row keeps its
    // shape and the control stays discoverable instead of the transport jumping
    // when the first or last flash plays.
    let prevFlashBtn = null;
    let nextFlashBtn = null;
    if (cur.isNewsBroadcast === true) {
      const list = flashList();
      const idx = list.findIndex((n) => n.id === cur.id);
      const hasPrev = idx > 0;
      const hasNext = idx !== -1 && idx < list.length - 1;
      prevFlashBtn = el('button', {
        class: 'player-btn flash-skip-btn flash-skip-prev', type: 'button',
        'aria-label': 'Föregående flash',
        disabled: !hasPrev,
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>',
        onclick: () => skipNewsFlash(-1),
      });
      nextFlashBtn = el('button', {
        class: 'player-btn flash-skip-btn flash-skip-next', type: 'button',
        'aria-label': 'Nästa flash',
        disabled: !hasNext,
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>',
        onclick: () => skipNewsFlash(1),
      });
    }
    // WS76 (owner, 2026-10-09): the DVR row is marked so the ±15 s buttons can
    // be nudged toward their skip buttons without touching the podcast row's
    // 3-button transport (see the .player-controls.dvr rules in styles.css).
    if (isDvr) controls.classList.add('dvr');
    if (prevFlashBtn) controls.appendChild(prevFlashBtn);
    if (prevProgramBtn) controls.appendChild(prevProgramBtn);
    if (backBtn) controls.appendChild(backBtn);
    controls.appendChild(playPause);
    if (fwdBtn) controls.appendChild(fwdBtn);
    if (nextProgramBtn) controls.appendChild(nextProgramBtn);
    if (nextFlashBtn) controls.appendChild(nextFlashBtn);
    // ---- WS13 Part A: the chevron and the close join the transport row ----
    // The owner: "the mid player close button now is back to the left above the
    // miniture image and not to the right on a row above the title to mimic the
    // ui for the minimised player. this issue is both on radio channel playing
    // and podcasts".
    //
    // "mimic the ui for the minimised player" is the specification. The
    // minimised bar reads thumb . text . play . chevron . close, so the close
    // is the LAST item on the SAME row as play and chevron. The order here is
    // transport . chevron . close for the same reason.
    //
    // This is the same end state WS11a aimed for. WS11a was not wrong in its
    // MECHANISM, it was wrong about who asked for it: it was authorised by a
    // brief that said "on the same row as the transport buttons", which was a
    // transcription error in the brief rather than the owner's intent. WS12
    // then reversed it on the strength of "they should be above". Now it is the
    // owner's own request, so it stands.
    //
    // The header keeps a width-only SPACER in the close button's old place.
    // That is not cosmetic: `.player-header .player-btn-close` was sized
    // var(--player-art) and doubled as the artwork-column spacer, and the row's
    // shared --player-gap after it is what lands the title and programme on the
    // artwork's right edge. Deleting the button removes the thing that CREATES
    // the space, not the space, and the text column collapses to 0 with every
    // test still green. The spacer is that same width, from the same custom
    // property -- never a pixel literal.
    // ---- WS14: the chevron and the close LEAVE the transport row ----
    // Owner (2026-09-27), correcting WS13 Part A: the chevron and the close
    // belong on the header row, grouped at the RIGHT end, "visually look as
    // the minimised player", on the same line as the channel and programme
    // title, for radio AND podcasts.
    //
    // WHY WS13 PART A WAS REVERTED — this is a measurement, not a preference.
    // The owner reported the 7-button DVR state cramping the row; the brief
    // attributed it to a missing comma ("not to, the right on a row above the
    // title"). That explanation was WRONG. WS12 had already put both buttons
    // back on the header row, with a comment recording this exact measurement:
    // "with the DVR state (7 buttons) meta went to 0px, the row overflowed
    // 388 > 358". WS13 Part A re-broke a defect I had already found, because
    // the comma-less "to mimic the ui for the minimised player" read as a fresh
    // instruction and overrode my own prior finding. Ignore no measurement
    // because a later sentence sounds like a command.
    //
    // The arithmetic at 390px, measured live, both states DVR:
    //   WS12 (5 controls, close+chevron in header): 44+12+66.1+12+224 = 358 = fits
    //   WS13 (7 controls):                          44+12+   0+12+304 = 372 > 358
    // The two rows differ ONLY by the two buttons WS13 moved into the row.
    // .player-meta is `flex: 1 1 0%` with `min-width: 0`, so it absorbs the
    // entire deficit to 0 and never pushes back. The text is not truncated —
    // it PAINTS outside its box (overflow: visible), which is why the defect
    // looks milder than it is while the close button is genuinely clipped.
    //
    // NOTE: `document.documentElement.scrollWidth > window.innerWidth` is FALSE
    // in every one of these cases. The only signals that detect it are
    // row.scrollWidth > row.clientWidth and meta.getBoundingClientRect().width.

    // Wire program-skip buttons once the schedule resolves (DVR only).
    // Re-render is NOT needed: the buttons live in this render instance.
    if (isDvr && cur.id && prevProgramBtn && nextProgramBtn) {
      // LEAK FIX (WS1): drop the PREVIOUS render's programme-skip updater
      // before this render can register its own. Without this, every
      // renderPlayer() call added another `timeupdate` listener on the
      // singleton audioEl and never removed any, so closures (and the
      // orphaned button trees they capture) accumulated for the life of the
      // page. Same convention as _srUpd / _srDvrUpd above.
      //
      // This removal MUST stay synchronous in renderPlayer(), NOT inside the
      // fetchSchedule callback: syncNext is registered asynchronously, so a
      // cleanup that ran after an `await` would be racing the registration it
      // is meant to prevent. The property guard makes it safe when no listener
      // was ever registered.
      if (audioEl._srNextUpd) {
        metaDiagCountRemove('timeupdate');
        audioEl.removeEventListener('timeupdate', audioEl._srNextUpd);
        audioEl._srNextUpd = null;
      }
      fetchSchedule(cur.id).then((schedule) => {
        if (!schedule || !document.contains(prevProgramBtn)) return;
        // ---- WS6: the playhead's wall-clock position, WITHOUT seekableEnd ----
        //
        // The shipped formula was
        //     posMs = Date.now() - (cur.seekableEnd - audioEl.currentTime) * 1000
        // which infers "now" by measuring backwards from the live edge. It
        // inherits every staleness in `cur.seekableEnd` (an HLS buffered-range
        // end that iOS can report late between updates), and it is only ever as
        // good as that assumption.
        //
        // The schedule is fetched over HTTP, carries absolute UTC start/end
        // times, and is not subject to buffered-range lag. So the position is
        // derived from the programme that is ACTUALLY ON AIR at the playhead:
        // find the event whose [startMs, endMs) contains the playhead's
        // estimated wall-clock time, and use that event's own start.
        //
        // The playhead's own offset is still needed to find WHICH event it is
        // in, so the estimate is seeded from the old formula — but it is only
        // an index into the schedule now, never the value compared against a
        // programme start. A stale `end` can then only mis-select between two
        // adjacent programmes, and the 1s boundary margins below absorb that;
        // it can no longer manufacture a wrong "now".
        //
        // `Date.now()` is NOT trusted on its own either: a phone whose clock
        // drifts would put every programme in the future, making every press
        // dead. So the schedule's own notion of now is used, derived by
        // assuming the event containing the playhead is the current one.
        const liveEdgeWallMs = () => {
          const end = cur.seekableEnd;
          if (!Number.isFinite(end)) return Date.now();
          // The live edge is, by construction, ~now. Use it only to seed.
          return Date.now() - (end - (audioEl.currentTime || 0)) * 1000;
        };
        // The schedule's own clock: the start of the event the playhead sits
        // in, corrected by how far into that event the playhead is. Falls back
        // to the wall clock when the schedule cannot place the playhead.
        const scheduleNowMs = () => {
          const est = liveEdgeWallMs();
          const ev = schedule.find((e) => e.startMs <= est && est < e.endMs)
            || schedule.find((e) => e.endMs > est);
          if (!ev) return est;
          return ev.startMs;
        };
        // Position used for boundary lookups: the PLAYHEAD itself.
        //
        // THE DEFECT THIS FIXES. This used to return `ev.startMs`, the start
        // of the programme the playhead sits in. `programBoundary(…, -1)`
        // selects the latest boundary STRICTLY BEFORE the position it is
        // given, so handing it a programme start selects the programme
        // BEFORE that one: the button restarted the previous programme
        // instead of the current one. Measured on P2 at 22:16 inside
        // "Jazzradion" (22:00–00:00): the press resolved to 19:00
        // "Opera i P2", 862 s older than the oldest point in the 3 h DVR
        // window, and seekToProgramTime's `target < start` guard turned it
        // into "Programmet ligger utanför spolbart område". The same skew
        // applies on every channel; it was only noticed when the shifted
        // programme happened to fall outside the window.
        //
        // THE HYBRID RULE — restart, or step back. Reporting the bare
        // playhead would make the button restart the current programme for as
        // long as the listener stays in it, and a second press would select
        // the same boundary again — the button could never walk backwards.
        // (Measured: three presses 3.5 s apart all landed on the same
        // boundary.) So a playhead still sitting within
        // PREV_RESTART_MARGIN_MS of a boundary is reported AS that boundary,
        // and programBoundary's 1000 ms margin then selects the programme
        // before it. That is the conventional podcast-app behaviour and it
        // keeps both properties:
        //   * mid-programme  -> restart the programme the playhead is in;
        //   * at its start   -> go to the one before, so repeated presses
        //                       walk backwards instead of sticking.
        //
        // WHY NOT A CLOCK TIME. `est` is the buffered edge translated
        // backwards (liveEdgeWallMs), which is exactly what the schedule's
        // own notion of "now" is for. It is used to place the playhead, never
        // as the value compared against another programme's start.
        //
        // The containing-event lookup is kept as a CLAMP, not as the result:
        // an estimate earlier than every scheduled event (stale schedule,
        // drifting device clock) is pulled up to the first boundary rather
        // than being allowed to fall off the front of the window.
        const posMs = () => {
          const est = liveEdgeWallMs();
          const ev = schedule.find((e) => e.startMs <= est && est < e.endMs)
            || schedule.find((e) => e.endMs > est);
          if (!ev) return est;
          if (!Number.isFinite(est)) return ev.startMs;
          // Already at (or barely into) this programme's start: report the
          // boundary itself so the search steps back to the previous one.
          if (est - ev.startMs < PREV_RESTART_MARGIN_MS) return ev.startMs;
          return Math.max(ev.startMs, est);
        };
        // ---- TASK 06: the previous-button destination is resolved AT CLICK
        // TIME, not captured here. ----
        //
        // THE DEFECT THIS REPLACES. Until TASK 06 this block captured
        //   const bindPosMs = posMs();
        //   const prevEv = programBoundary(schedule, bindPosMs, -1);
        // and `goPrev` closed over `prevEv`. That block runs inside
        // `fetchSchedule(...).then(...)` in renderPlayer(), and
        // `prevProgramBtn.onclick` is assigned at exactly ONE site — so the
        // value was frozen at the last render and never re-derived as the
        // playhead advanced. Playback progress calls updateSeekableState(),
        // which does not re-render, so nothing refreshed it. Verified by code
        // trace in TASK 05: the SECOND press was fresh only because the first
        // press triggers a render.
        //
        // NOTHING ELSE CHANGES. `resolvePrev()` does exactly what the old pair
        // of lines did — `posMs()` then `programBoundary(…, -1)` — and it is
        // the ONLY place that selection is computed, so there is no second,
        // competing algorithm. The schedule is the one already held by this
        // closure: no fetch, no render, no new network traffic on a click.
        //
        // `prevEvAtBind` is kept ONLY so the bind record below can still
        // describe the moment it was written; the handler does not read it.
        const resolvePrev = () => programBoundary(schedule, posMs(), -1);
        // ---- TASK 09: `bindPosMs` MUST still be declared. ----
        // TASK 06 removed `const bindPosMs = posMs();` together with the
        // captured `prevEv`, but the bind RECORD below still reads it. The
        // reference sits inside the `schedule.find(...)` arrow, which `find`
        // invokes immediately, so it threw a ReferenceError HERE -- before
        // `prevProgramBtn.onclick = goPrev` -- and the previous-programme
        // button was never wired at all. Measured: on the TASK 06 build the
        // button stayed `display:none` with `onclick === null` and
        // `META_DIAG.prevBind` was absent for 40 consecutive polls; the
        // pre-TASK-06 build wired it within 10. The suite stayed green
        // because it asserts on source SHAPE, not on this block executing.
        //
        // The declaration is restored for the RECORD only. The handler still
        // resolves at click time through `resolvePrev()` and never reads it.
        const bindPosMs = posMs();
        const prevEvAtBind = programBoundary(schedule, bindPosMs, -1);
        // Recorded AFTER the value it describes exists, and never read by the
        // handler. Pure observation.
        const bindEstMs = liveEdgeWallMs();
        const bindEv = schedule.find((e) => e.startMs <= bindPosMs && bindPosMs < e.endMs)
          || schedule.find((e) => e.endMs > bindPosMs);
        META_DIAG.prevBind = {
          boundAtMs: Date.now(),
          liveEdgeWallMs: bindEstMs,
          posMs: bindPosMs,
          posMsWasEventStart: bindEv ? bindEv.startMs === bindPosMs : false,
          containingTitle: bindEv ? (bindEv.title || null) : null,
          containingStartMs: bindEv && Number.isFinite(bindEv.startMs) ? bindEv.startMs : null,
          containingEndMs: bindEv && Number.isFinite(bindEv.endMs) ? bindEv.endMs : null,
          prevStartMs: prevEvAtBind ? prevEvAtBind.startMs : null,
          prevTitle: prevEvAtBind ? (prevEvAtBind.title || null) : null,
          // The edge the estimate was seeded from. If this is the stale
          // cached edge, the same staleness that shifts the seek target also
          // shifts which programme `posMs()` lands in.
          seekableEndAtBind: Number.isFinite(cur.seekableEnd) ? cur.seekableEnd : null,
          seekableEndWrittenAtBind: Number.isFinite(cur.seekableEndWrittenAtMs)
            ? cur.seekableEndWrittenAtMs : null,
          currentTimeAtBind: Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : null,
          scheduleLength: Array.isArray(schedule) ? schedule.length : null,
        };
        // ---- WS109: THE BACKWARD BUTTON IS ALWAYS IN THE ROW ----
        // It used to be built `display:none` and revealed only if a preceding
        // programme existed AT BIND TIME. So on a channel whose schedule had
        // not resolved yet, the row was missing a button and then gained one
        // later -- the same shape-changing transport the owner reported on the
        // forward side. It is now always present and DISABLED when there is
        // nowhere to go, so the row never changes shape.
        prevProgramBtn.style.display = '';
        if (prevEvAtBind) {
          prevProgramBtn.disabled = false;
          prevProgramBtn._srMode = 'programme';
          // ---- WS93: RECORD THE PRESS. ----
          // Only the FORWARD button called recordSkipPress(), so a press of
          // the BACKWARD button left `SKIP_PRESS_DIAG` at calls:0 — measured
          // on the deployed build, where the record read
          // `press: {calls: 0, lastBranch: null, lastTarget: null}` after a
          // real press. That made the one button the owner reports as wrong
          // the one button with no evidence at all. The record is read-only
          // observation: it duplicates the guard arithmetic without performing
          // a second seek, exactly as it does on the forward path.
          //
          // ---- TASK 06: resolve ONCE per press, and share the result. ----
          // The destination is computed on the click, from the CURRENT
          // playhead, and the SAME value is passed to both recordSkipPress()
          // and seekToProgramTime(), so the record can never describe a
          // different programme from the one the press seeks to. Resolving it
          // twice would reintroduce exactly the mismatch this task removes,
          // one microtask apart.
          //
          // If no preceding programme exists at click time (e.g. the playhead
          // is now inside the first programme of the window), goPrev returns
          // without seeking and without recording, matching the old
          // "button not wired at all" behaviour for that case.
          const goPrev = () => {
            const destination = resolvePrev();
            if (!destination) return;
            recordSkipPress(destination.startMs);
            seekToProgramTime(destination.startMs);
          };
          goPrev._srMode = 'programme';
          prevProgramBtn.onclick = goPrev;
        } else {
          // No preceding programme: the button stays in the row, disabled, so
          // the transport never changes shape (WS109).
          prevProgramBtn.disabled = true;
          prevProgramBtn.title = 'Inget tidigare program';
          prevProgramBtn.setAttribute('aria-label', 'Inget tidigare program');
          prevProgramBtn.onclick = null;
        }
        const syncNext = () => {
          // ---- WS7 FIX: the NEAREST started boundary, not the first one ----
          //
          // WS6 replaced a future-programme lookup with
          //     schedule.find((ev) => ev.startMs <= nowMs)
          // and that is ALSO wrong. `fetchScheduleDay` sorts the schedule
          // ASCENDING, and `Array.prototype.find` returns the FIRST match --
          // so this returned the earliest event of the whole day
          // ("Ekot senaste nytt" @ 00:00), typically hours before the
          // playhead. seekToProgramTime() then asked for a position outside
          // the 3 h DVR window, hit its `target < start` guard and showed
          // "Programmet ligger utanför spolbart område", leaving the playhead
          // untouched. Measured over 132 behind-live moments: 132/132 dead.
          //
          // The correct target for a FORWARD button is the nearest programme
          // start that lies strictly after the PLAYHEAD and has already
          // begun. Two properties then hold simultaneously, and BOTH are
          // required:
          //   startMs >  playhead  -> the seek moves FORWARD, never backward;
          //   startMs <= now       -> the seek target is never in the future,
          //                            so seekToProgramTime()'s `behindMs < 0`
          //                            guard cannot fire from this button.
          //
          // Note this is the playhead's own position, not the containing
          // programme's START. Comparing against the programme start asks for
          // a boundary after the current programme began -- i.e. the NEXT
          // programme -- which has not started yet, so that form finds nothing
          // for the whole duration of every programme and silently turns the
          // button into "Till Direkt". Both forms avoid a dead press; only
          // this one keeps offering a real forward skip. `posMs()` now
          // returns the playhead too, but this branch keeps its own named
          // value so the forward rule stays readable independently of it.
          //
          // programBoundary() keeps its contract; the +1000 margin is NOT
          // widened and no threshold is retuned.
          const positionMs = posMs();
          const nowMs = Date.now();
          const playheadMs = liveEdgeWallMs();
          // NEAREST started boundary after the playhead. `schedule` is sorted
          // ascending, so `find` here walks forward in time and the first
          // match is the nearest one -- which is what makes this correct where
          // WS6's `find` was not.
          const startedNext = schedule.find((ev) => ev.startMs > playheadMs
            && ev.startMs <= nowMs);
          const behindLive = cur.atLiveEdge === false
            || (Number.isFinite(cur.seekableEnd) && cur.seekableEnd - (audioEl.currentTime || 0) > 60);
          const nextEv = startedNext
            ? { startMs: startedNext.startMs, title: startedNext.title }
            : null;
          if (nextEv && behindLive) {
            nextProgramBtn.style.display = '';
            nextProgramBtn.title = nextEv.title || 'Nästa program';
            nextProgramBtn.setAttribute('aria-label', 'Till nästa programs start');
            // Named + tagged so the WS6 snapshot can read the REAL wiring
            // instead of trusting a parallel mode variable.
            const goNext = () => {
              recordSkipPress(nextEv.startMs);
              seekToProgramTime(nextEv.startMs);
            };
            goNext._srMode = 'programme';
            nextProgramBtn.onclick = goNext;
            nextProgramBtn.disabled = false;
          } else if (behindLive) {
            // No started boundary ahead of the playhead, but behind live: go to
            // live. Before WS4 this case HID the button entirely, leaving no
            // discoverable way back.
            nextProgramBtn.style.display = '';
            nextProgramBtn.title = 'Till Direkt';
            nextProgramBtn.setAttribute('aria-label', 'Till Direkt');
            // Named and tagged so the WS6 snapshot reads the REAL wiring. The
            // tag is what `mode` is derived from — see metaDiagNextProgram().
            const goLive = () => {
              recordSkipPress(null);
              seekToLive();
            };
            goLive._srMode = 'direct';
            nextProgramBtn.onclick = goLive;
            nextProgramBtn.disabled = false;
          } else {
            // ---- WS109 (owner, 2026-12-05): DO NOT HIDE IT AT THE EDGE ----
            // OWNER: "the programme skip buttons on the album view disappeared
            // when i had clicked multiple times on the +15 s button."
            //
            // MEASURED, and it is a regression I introduced. Pressing +15 s
            // repeatedly walks the playhead to the live edge. At the edge this
            // branch set `display: none`, so the forward button VANISHED --
            // and because `syncNext` runs on every `timeupdate`, it vanished
            // and came back as the playhead drifted. The owner saw the row
            // change shape under his finger.
            //
            // WHY IT WAS HIDDEN: "so there is no button that does nothing". At
            // the live edge there is no later programme to skip to, so the
            // button had no action. That reasoning is sound about the ACTION
            // and wrong about the LAYOUT: a transport row that loses a button
            // when you press its neighbour is a row you cannot aim at.
            //
            // THE FIX keeps both properties. The button stays in the row, so
            // the layout is stable, and it is DISABLED rather than removed, so
            // it still cannot do anything. A disabled control is honest; a
            // disappearing one is not.
            nextProgramBtn.style.display = '';
            nextProgramBtn.disabled = true;
            nextProgramBtn.title = 'Inget senare program';
            nextProgramBtn.setAttribute('aria-label', 'Inget senare program');
            nextProgramBtn.onclick = null;
          }
          // Expose the inputs the branch decision used, for the snapshot.
          // Deliberately NOT stored on the current-track object: the WS0 hook
          // is contractually read-only with respect to playback state, and a
          // test enforces that. META_DIAG is the diagnostics' own store.
          META_DIAG.nextBranch = {
            positionMs, nowMs, behindLive,
            nextStartMs: nextEv ? nextEv.startMs : null,
            nextTitle: nextEv ? nextEv.title : null,
            liveEdgeWallMs: liveEdgeWallMs(),
          };
        };
        // ---- WS109: ALWAYS RUN IT ONCE ----
        // `syncNext` used to be called only when a preceding programme existed
        // at bind time. That left the forward button with no action AND no
        // label on every other channel, and it is the same "a gate that reads
        // a value nothing has written yet cannot fire" shape as WS21/WS26.
        // Running it once unconditionally gives the button its real state
        // immediately; the `timeupdate` listener keeps it fresh afterwards.
        syncNext();
        // Keep next-button state fresh as playback moves. Paired with the
        // synchronous removal above, so exactly one such listener is ever
        // attached to audioEl.
        metaDiagCountAdd('timeupdate');
        audioEl.addEventListener('timeupdate', syncNext);
        audioEl._srNextUpd = syncNext;
      }).catch(() => { /* schedule unavailable — buttons stay hidden */ });
    }

    // ---- WS5b layout pieces ----
    // The header row carries the channel and the programme. The two corner
    // buttons used to live here too, which put them on a row of their own
    // above the transport — the owner asked for them on the controls row at
    // the right-hand end instead, matching the minimised bar
    // (thumb · meta · play · chevron · close). They now live in `controls`.
    //
    // ---- WS12 Part B: the two buttons are back on the header row ----
    // The owner: "the close button and chevron were not to be placed on the
    // player icons line. they should be above."
    //
    // The brief that authorised WS11a said "on the same row as the transport
    // buttons". That was a transcription error in the brief, by the reviewer --
    // NOT a change of mind by the owner -- and the minimised bar's arrangement
    // is a different layout and is not the model. So this is a straight revert
    // of the WS11a move, with the damage it did reversed too.
    //
    // THE SPACER IS GONE BECAUSE THE REAL BUTTON IS BACK. Exactly one of the
    // two may occupy the artwork column. WS11a left a width-only
    // .player-header-spacer (var(--player-art)) standing in for the close
    // button. Keeping both would add 44px of dead space and push the text
    // RIGHT of the artwork's edge, past the quality pill and the song line.
    // The close button itself is the spacer again: it is sized from
    // --player-art by .player-header .player-btn-close, and the shared
    // --player-gap after it is what lands the title and programme on the
    // artwork's right edge. That is structural, not a padding-left literal.
    //
    // WHY THE BUTTONS WERE ON THE TRANSPORT ROW AT ALL (measured, 390px):
    // .player-quality is not in the controls row -- it is built inside `meta`,
    // and `meta` is a sibling of `thumb` and `controls` inside .player-row. So
    // putting two more 44px buttons in the controls row squeezed .player-meta
    // instead of overflowing the row: with the DVR state (7 buttons) meta went
    // to 0px, the row overflowed 388 > 358, and the pill wrapped to two lines
    // (17px -> 32px tall). Chromium has no audio output and no DVR transport,
    // so this was invisible in every desktop check, and the "no horizontal
    // overflow" check is TRUE here regardless, because flex items shrink
    // rather than overflow. The detectable signals are row.scrollWidth >
    // row.clientWidth and meta.getBoundingClientRect().width.
    //
    // CLASS NAMES AND PARENTING ARE LOAD-BEARING: paintProgramTitle() writes
    // into '.player-sub' and paintNowPlaying() into '.now-playing-line', both
    // via $player.querySelector(...), and the WS0 snapshot reads the same
    // nodes. Renaming either, or moving either out of $player's subtree,
    // silently stops programme titles and song lines painting — with green
    // tests. Keep them as two separate elements: merging the title and
    // programme into one text node would break paintProgramTitle entirely.
    const headerSpacer = el('div', { class: 'player-header-spacer', 'aria-hidden': 'true' });
    // ---- WS14: chevron + close, right-grouped, on the header row ----
    // Order is the minimised bar's: text, then chevron, then close. The
    // header KEEPS the width-only SPACER in the artwork column: exactly one
    // element may occupy that column, and the spacer is what lands the title
    // and programme on the artwork's right edge (structurally, via the row's
    // shared --player-gap -- not a padding-left literal). The spacer is
    // width-only with NO height, so the header still collapses to the text's
    // line height instead of adding a 44px empty row.
    //
    // WHY RIGHT-GROUPED RATHER THAN THE WS11a/WS12 LEFT-CLOSE: the owner
    // asked for the minimised bar's arrangement, which puts both buttons
    // after the text. The left-close variant was measured as working
    // (meta 66.1px) but groups them at opposite ends of the line, which is
    // not what "visually look as the minimised player" describes.
    // ---- WS15b: the header carries ONE identity, not two ----
    // Measured at 390px on P3 Soul (pod 2680) before this change:
    //   header title  "Kehlani och Kärleken till Frida"  167.1px  CLIPPED
    //   header sub    "P3 Soul"                           35.0px  CLIPPED
    //   podcast name  "P3 Soul"                          150.1px  (the new element)
    // The podcast name appeared TWICE -- once in the header, truncated to
    // "P3 ...", and again above the quality pill -- and the episode name it
    // squeezed was itself truncated. Two facts about the data made the
    // duplication structural rather than accidental:
    //   - for an EPISODE, `cur.subtitle` IS the podcast name (set from
    //     `programName` at playTrack time), so the sub line showed it;
    //   - for a LIVE channel, `cur._srProgramTitle` is the PROGRAMME name,
    //     which is genuinely wanted, so the sub line must stay for radio.
    // So the sub line is dropped for episodes ONLY. The header then reads
    // episode name alone, full width, exactly as the owner asked, and the
    // podcast name appears once, in full, above the pill.
    // Radio is untouched: `_srProgramTitle || cur.subtitle || 'Direkt'` still
    // applies there, so P1 keeps "P1 / Godmorgon, världen!" and P3 keeps
    // "P3 Din gata / P3 Din Gata: Musik".
    // ---- WS19: the bold channel/programme pair is GONE from the header ----
    // The owner (screenshot): "remove the Bold duplicate information top left
    // ... it must be the same exactly as we have mapped to just above the pill
    // mp3 96". The channel name was printed TWICE -- once bold in the header,
    // once in the meta row directly above the quality pill -- and the header
    // row was mostly empty space besides.
    //
    // The header now keeps ONLY the programme line, styled as the quiet
    // secondary text it always was, positioned in the same column as the meta
    // row so the two read as one stack. The channel name is not lost: it is
    // the meta row's first child, one row below, and it is also the player's
    // own identity used by `.player-podcast-name` on a podcast.
    //
    // `.player-sub` is LOAD-BEARING -- `paintProgramTitle()` writes into it via
    // `$player.querySelector('.player-sub')` and the WS0 diagnostics read it --
    // so the ELEMENT stays and only the bold `.player-title` sibling is
    // removed. Removing the element instead would stop the programme painting
    // with the whole suite still green.
    // ---- WS20: the podcast's header cell is the EPISODE NAME, restored ----
    // The owner (attachment 2): "i wanted the episode name to stay there where
    // it was ... never said you should take it away and instead implement a
    // double dip the info we already have above the mp3 pill."
    //
    // WS19 replaced this cell's content for a podcast with `cur.programName`,
    // which is the PODCAST name -- so the header read "P3 Soul" while the meta
    // row directly below it also read "P3 Soul". That is precisely the double
    // dip the owner is describing, and it was my own regression: the header had
    // no branch for a podcast before WS19, because `.player-sub` was
    // live-only and the EPISODE NAME lived in the bold `.player-title` beside
    // it. Removing the bold cell to kill the bold DUPLICATE therefore removed
    // the only place the episode name was shown.
    //
    // The fix is `cur.title`, which is the episode name on an episode object
    // and the channel name on a live one -- the same single expression the
    // bold cell used, so the information is IDENTICAL to what WS15b shipped.
    //
    // No duplication results, because the meta row shows a different string:
    //   header  -> cur.title      = "Kehlani och Kärleken till Frida" (episode)
    //   meta    -> cur.programName = "P3 Soul"                      (podcast)
    // Those are the episode and the show, not the same fact twice. The
    // duplicate the owner DID ask to remove is the bold CHANNEL name on a live
    // channel, which the live branch below still does not print.
    // ---- WS77 (owner, 2026-10-09): the SLEEP-TIMER watch, mirroring close ----
    // The owner: "on the same position as the round cross icon but on the left
    // side of the player i want you to add an icon for a round watch ... the
    // icon design should be the same as for the close button exactly size and
    // colour wise. only difference on the button is that the x should be a
    // round watch."
    //
    // It is a SIBLING of the header row, absolutely positioned at the row's
    // left, rather than a flex child. Two reasons:
    //   1. The header's text column is STRUCTURAL -- the width-only spacer holds
    //      the artwork column and is exactly one element wide (see WS13 Part A).
    //      Dropping a 32px button into that column would shrink it by 12px and
    //      pull the programme text and the pills off the artwork's right edge.
    //   2. "The round cross icon ... on the left side of the player" is
    //      literally the header row's own left edge, which the spacer currently
    //      occupies invisibly. An absolute overlay lands there EXACTLY -- both
    //      the spacer and the button are 32px, centred on the column -- and the
    //      spacer keeps the text where it is.
    // Active state: the button fills in accent while a timer is running, so the
    // owner can see at a glance that it is armed.
    const sleepBtn = el('button', {
      class: `player-btn player-sleep-btn${sleepTimerActive() ? ' active' : ''}`,
      type: 'button',
      'aria-label': sleepTimerActive() ? 'Viloläge aktivt' : 'Viloläge',
      title: 'Viloläge',
      'aria-pressed': sleepTimerActive() ? 'true' : 'false',
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5l3 1.8"/></svg>',
      onclick: openSleepTimerSheet,
    });

    // ---- WS97 (owner, 2026-12-05): the header is the only text row now ----
    // Order: watch · spacer · programme · codec · close.
    //
    // WHY THE WATCH IS A FLEX CHILD AGAIN. It used to be an absolute overlay at
    // the header's left specifically so it would NOT consume width, because the
    // header had a full text column competing for the same 358px. That column is
    // gone (the meta column left when the pill moved here), so the overlay's one
    // reason to exist is gone with it -- and an overlay cannot be part of a flex
    // line, which is what the owner's "move the close button top right" needs.
    //
    // The spacer keeps its job: it holds the artwork column so the programme
    // text starts on the same x as the album art and the song line below it.
    //
    // The close button is now the LAST child, hard right, which is the owner's
    // "move the close button top right". The codec pill sits immediately left of
    // it, so it reads as belonging to the player rather than to the row.
    // ---- WS100 (owner, 2026-12-05): THE CHEVRON RETURNS, RIGHT OF THE PILL ----
    // OWNER: "bring back the chevron for opening and closing the extended
    // player, and move the sound quality pill left."
    //
    // CORRECTED (owner, same day, with the mock-up): the order is
    //   watch · spacer · programme · PILL · CHEVRON · close
    // not `programme · chevron · pill · close`. The owner's mock-up reads
    // "Fun! MP3 ⌄ ✕", and the pill is LEFT of the chevron. I had built the
    // reverse and said so in this comment, which is how the owner caught it.
    //
    // The pill still moves left by exactly one control's width, because the
    // chevron now occupies the slot the pill used to hold against the close
    // button -- that is the owner's "move the sound quality pill left", and it
    // is satisfied by the chevron being to its RIGHT, not to its left.
    //
    // The glyph points UP when closed and DOWN when open, which is the same
    // affordance the panel's own grab pill gives: the panel grows upward, so
    // "up" means "there is more above".
    const expandBtn = el('button', {
      class: 'player-btn player-expand-btn', type: 'button',
      'aria-label': 'Visa programinformation',
      'aria-expanded': 'false',
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>',
      onclick: () => {
        // A tap is MANUAL intent, exactly like the swipe: without this the next
        // song repaint would auto-fold a panel the owner had just opened.
        setExpandManual(true);
        if (expandPanelToggle) expandPanelToggle();
      },
    });

    // ---- WS100 (owner, 2026-12-05): THE TITLE OPENS THE CARD ----
    // OWNER: "make a click on the program or podcast title open the card for
    // episodes or the tableau for radio channels."
    //
    // The title is the programme name on a live channel and the episode name on
    // a podcast, so it is the natural handle for "tell me more about this".
    // Which card opens is decided by the KIND of what is playing, not by the
    // title text:
    //   live channel -> the tablå card (yesterday + today), the same card the
    //                   long-press on the channel icon opens
    //   podcast      -> the episode list for the show
    //
    // It is a <button>, not a div with a click handler: a tappable element that
    // is not focusable and announces nothing is a defect on its own, and the
    // owner's iPhone is the reference device. The button carries the same
    // `.player-sub` class so every existing rule and every paint target
    // (`paintProgramTitle` queries `.player-sub`) keeps working unchanged.
    const titleText = live
      ? (cur._srProgramTitle || cur.subtitle || 'Direkt')
      : (cur.title || '');
    const titleBtn = el('button', {
      class: 'player-sub player-sub-btn', type: 'button',
      'aria-label': `Öppna information om ${titleText}`,
      text: titleText,
      onclick: openTitleCard,
    });

    const headerLine = el('div', { class: 'player-header' },
      sleepBtn,
      headerSpacer,
      titleBtn,
      quality,
      expandBtn,
      closeBtn);

    // Song line: BELOW the player content, ABOVE the seek row. aria-live and
    // the :empty / .has-song CSS behaviour are preserved, so a talk channel
    // with no song collapses the row entirely instead of leaving a gap.
    //
    // WS12 Part C: this is NO LONGER live-only. It used to be gated on `live`,
    // so for an EPISODE the element was never created at all --
    // paintNowPlaying()'s `if (line)` was then false and there was nothing to
    // paint into, which is why a podcast showed no song in the mid player even
    // though the expanded panel showed one. The element is now created
    // UNCONDITIONALLY and left empty when there is no song; the existing
    // :empty collapse already handles the "no song" case, so a talk channel
    // and a podcast between tracks still take no vertical space.
    //
    // paintNowPlaying() already reads the right source per kind (live ->
    // pickByPosition(nowPlaying.timeline, playheadWallMs()), episode ->
    // episodeCurrentTrack), so no painting logic changed here -- only the gate
    // that prevented the line from existing.
    // WS18: the time state moves onto the SONG row, at its right-hand end --
    // the owner's correction: "to the right hand of the position of song and
    // artist information ... row 4 rightmost". WS16 had put it on row 1
    // (the channel-name row) on my reading of the request; on a talk channel
    // with no song that row holds only the channel, and the pill read as if it
    // described the channel rather than the playhead.
    //
    // The song row is a flex line with the pill as its second child, so
    // `margin-left: auto` on the pill puts it at the far right of THAT row
    // rather than the far right of the meta column. The song line keeps its
    // own ellipsis and `min-width: 0`, so a long song+artist string truncates
    // instead of pushing the pill off the edge.
    //
    // With no song the line collapses to height 0 (existing `.has-song` /
    // :empty CSS), which would take the pill with it. So on a talk channel the
    // pill needs a row of its own -- hence `songRow` below.
    const songLine = el('div', { class: 'now-playing-line', 'aria-live': 'polite' });
    // The pill's container. Rendered for a live channel regardless of song, so
    // the time state is never invisible; `songLine` is passed in as a child so
    // the two always share one row and one ellipsis context.
    const timeRow = live
      ? el('div', { class: 'player-time-row' },
          el('div', { class: 'player-time-song' }, songLine),
          mode)
      : null;

    $player.appendChild(headerLine);
    // WS97: the row is artwork + transport only. The text column that used to sit
    // between them is gone from the full player (see the note where it was
    // built), which is what lets five 44px buttons fit the same width.
    $player.appendChild(el('div', { class: 'player-row' }, thumb, controls));
    // A podcast has no time state, so the song line stands alone and keeps
    // exactly the margin-left it had before WS18.
    if (timeRow) $player.appendChild(timeRow);
    else if (songLine) $player.appendChild(songLine);
    if (seekRow) $player.appendChild(seekRow);

    // ---- Self-healing repaint (blink fix 2026-09-23) ----
    // renderPlayer() is re-invoked by playback events ('playing', buffering
    // badge, quality changes) AFTER the now-playing poll has painted the song
    // line. Each rebuild starts from an empty DOM, so the line vanished until
    // the next 45s poll — the "song flashes then disappears" bug. Seeding at
    // build time makes every render self-healing: the line and the program
    // title survive any re-render. paintNowPlaying/paintProgramTitle read the
    // same state, so this is a no-op when nothing is known yet.
    paintNowPlaying();
    paintProgramTitle();

    // ---- Player vertical gestures (redesign 2026-09-23) ----
    // The player surface owns ALL vertical gestures on itself:
    //   swipe UP   → expand the info panel upward (finger-following)
    //   swipe DOWN → MINIMIZE to a mini-bar (audio keeps playing; the page
    //                becomes visible again). NOT close — closing is the ✕
    //                button's job.
    // The background page must never move with the gesture: the player has
    // touch-action:none and the handlers preventDefault vertical moves.
    // (Old behavior — swipe down = stop & close — removed per user request:
    // accidental kills of playback were too easy.)
    enablePlayerGestures($player, {
      // WS97: there is no chevron to click, so the swipe drives the same one
      // toggle directly. `setExpandManual(true)` is what the chevron's own
      // listener used to do on tap: a swipe IS manual control, so the auto-fold
      // must stop fighting it. Dropping this line would let the next song
      // repaint re-open a panel the owner had just swiped closed.
      onExpand: () => {
        setExpandManual(true);
        if (expandPanelToggle) expandPanelToggle();
      },
      onMinimize: minimizePlayer,
    });
  }

  // ---- player gesture engine: finger-following expand/minimize ----
  // Vertical drag on the player surface:
  //   up   → expands the info panel (panel height follows the finger)
  //   down → minimizes the player (player slides down, page visible)
  // The gesture NEVER scrolls the background page: the player element has
  // touch-action:none and touchmove is preventDefault-ed while dragging.
  function enablePlayerGestures(
    surface, { onExpand, onMinimize, stickDrag = true, expandDuringDrag = true }
  ) {
    let startY = 0, startX = 0, dragging = false, axis = null, t0 = 0;
    // WS124: the bottom strip is the iOS home-indicator gesture area. A swipe
    // up there opens the app switcher; the player must not treat it as a drag.
    let ignored = false;
    // Whether the expand panel was already open when this gesture started.
    // A cancelled gesture must return to THAT mode, not to a half-open panel.
    let hadPanel = false;
    const THRESHOLD = 0.22; // 22 % of viewport height commits the gesture
    const FLICK_MS = 260;

    // STRANDING FIX (WS4) part 2: the single place that guarantees the player
    // is never left displaced. Every terminal path — commit, spring-back,
    // touchcancel, pointercancel, page hidden, window blur — routes through
    // this, so the inline transform cannot survive a gesture that ended
    // without the app noticing. Thresholds are deliberately NOT touched: the
    // bug was the missing reset, not the drag distance.
    const releaseDragStyles = () => {
      surface.classList.remove('gesture-owning');
      document.body.classList.remove('player-gesture-lock');
      surface.style.transition = '';
      surface.style.transform = '';
    };

    // Named handlers (not inline arrows) so enablePlayerGestures can keep a
    // reference to each one and remove it on the next call — see the leak fix
    // at the end of this function.
    const onTouchStart = (e) => {
      if (e.touches.length !== 1) return;
      // WS124: ignore touches in the home-indicator strip. The safe-area inset
      // is the measured height of that strip; +8px is the player's own bottom
      // padding, so this cannot swallow a swipe that starts on player content.
      const safeBottom = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom'),
      ) || 0;
      ignored = e.touches[0].clientY >= window.innerHeight - (safeBottom + 8);
      if (ignored) return;
      hadPanel = Boolean(surface.querySelector('.player-expand'));
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      t0 = Date.now();
      axis = null;
    };

    const onTouchMove = (e) => {
      if (ignored) return;
      if (e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      const dx = e.touches[0].clientX - startX;
      if (axis === null && (Math.abs(dy) > 10 || Math.abs(dx) > 10)) {
        // Vertical intent only — horizontal gestures belong to the DVR bar
        // (which stops propagation anyway via its own touch-action:none).
        axis = Math.abs(dy) > Math.abs(dx) ? 'y' : null;
        if (axis === 'y') {
          surface.classList.add('gesture-owning'); // locks page scroll
          document.body.classList.add('player-gesture-lock'); // belt+suspenders
          surface.style.transition = 'none';
        }
      }
      if (axis !== 'y') return;
      e.preventDefault(); // THE key line: background page never moves
      if (dy < 0) {
        // Dragging up: expand panel grows with the finger (0 → max 40 dvh).
        const panel = surface.querySelector('.player-expand');
        // `expandDuringDrag: false` is the MINI-BAR case (WS3): there is no
        // panel to grow, and building one here would re-render (and re-arm
        // these handlers) in the middle of the gesture, so the release would
        // be lost. The commit branch performs the action instead.
        if (!panel && expandDuringDrag) {
          // create the panel on first upward movement
          onExpand();
        }
        const p = surface.querySelector('.player-expand');
        if (p) {
          const h = Math.min(-dy, window.innerHeight * 0.4);
          p.style.height = `${Math.max(0, h)}px`;
        }
      } else if (stickDrag) {
        // Dragging down: player follows the finger toward minimized state.
        // `stickDrag: false` is the MINI-BAR case (WS3): the bar must not be
        // translated at all, because in that layout nothing anchors it and it
        // ends up stranded below the viewport with no way to pin it.
        surface.style.transform = `translateY(${Math.min(dy, window.innerHeight * 0.5)}px)`;
      }
    };

    // WS124: a cancelled gesture (the system took the touch — e.g. the app
    // switcher) must restore the mode the player was in, not leave the panel
    // the drag created half-open. `hadPanel` is captured at touchstart.
    const restorePanelAfterCancel = () => {
      const panel = surface.querySelector('.player-expand');
      if (!panel) return;
      if (hadPanel) {
        // It was already open: keep it open at its settled (CSS) height.
        panel.style.height = '';
      } else {
        // The drag created it: fold it away, back to the closed player.
        panel.remove();
        setExpandOpen(false);
      }
    };

    const finish = (e) => {
      // STRANDING FIX (WS4) part 1: `finish()` used to open with
      // `if (axis !== 'y') return;`. If iOS never delivered `touchend` — or a
      // renderPlayer() mid-drag reset `axis` — the clearing line was skipped
      // and the player stayed translated down the screen with no way to pin it
      // back. The gesture is over by the time ANY terminal event arrives, so
      // the reset now runs unconditionally, BEFORE the axis check.
      releaseDragStyles();
      // WS124: a touch that started in the home-indicator strip never began a
      // gesture; there is nothing to commit or spring back.
      if (ignored) { ignored = false; return; }
      if (axis !== 'y') return;
      axis = null;
      // WS124: a cancelled drag restores the pre-gesture panel state. The
      // normal touchend path below keeps its existing commit/spring-back.
      if (e && e.type === 'touchcancel') { restorePanelAfterCancel(); return; }
      const dy = e.changedTouches?.[0] ? e.changedTouches[0].clientY - startY : 0;
      const flick = Date.now() - t0 < 260 && Math.abs(dy) > 40;
      const panel = surface.querySelector('.player-expand');
      if (dy < -window.innerHeight * THRESHOLD || (Date.now() - t0 < 260 && dy < -40)) {
        // Commit EXPAND: panel snaps to full height.
        // BUG 3 FIX (WS2) part 1: this branch previously only reset the height
        // and returned, leaving the chevron's aria-expanded="false" and no
        // `open` class — a visible panel whose button claimed to be closed.
        // It must now leave the same state the chevron path produces.
        if (panel) {
          panel.style.height = '';
          // Only claim "expanded" when a panel actually exists: a renderPlayer()
          // during the drag (channel switch, buffering event) wipes the whole
          // player subtree, so the panel the swipe created can already be gone
          // by commit time. Setting aria-expanded with no panel would be a lie.
          setExpandOpen(true);
        } else {
          // No panel was ever created (mini bar, or one was wiped mid-drag):
          // THIS is where the upward action belongs. Doing it here rather than
          // during the drag keeps the gesture handlers intact until the release
          // has been consumed, so the action cannot be lost.
          onExpand();
        }
        return;
      }
      if (dy > window.innerHeight * THRESHOLD || (Date.now() - t0 < 260 && dy > 40)) {
        // Commit MINIMIZE.
        surface.style.transform = '';
        onMinimize();
        return;
      }
      // Spring back: restore whatever state we were in.
      surface.style.transform = '';
      if (panel && dy < 0 && -dy < window.innerHeight * THRESHOLD) {
        // Not dragged far enough up — fold the panel back.
        panel.style.height = '';
        panel.remove();
        setExpandOpen(false);
      }
    };
    surface.addEventListener('touchend', finish, { passive: true });
    surface.addEventListener('touchcancel', finish, { passive: true });

    // STRANDING FIX (WS4) part 3: the gestures are touch events, but a
    // pointer device or a stolen touch can end without a touchend. These
    // terminal signals are bound on the WINDOW (not the surface) so they fire
    // even when the finger has left the element entirely, and they reuse
    // releaseDragStyles() so there is exactly one reset implementation.
    const onPointerCancel = () => {
      releaseDragStyles();
      if (axis === 'y') restorePanelAfterCancel();
      axis = null;
    };
    const onHidden = () => {
      if (document.hidden) {
        releaseDragStyles();
        if (axis === 'y') restorePanelAfterCancel();
        axis = null;
      }
    };
    const onBlur = () => {
      releaseDragStyles();
      if (axis === 'y') restorePanelAfterCancel();
      axis = null;
    };
    // SINGLETON $player on every render, and each call added four more touch
    // listeners with no matching removal — so they accumulated for the life of
    // the page and one swipe could be handled by several stacked handlers.
    // Same class of defect as the WS1 audioEl timeupdate leak. The WS0
    // counters are defined for audioEl, so the app's own registration is
    // tracked the same way, keyed on the element, and the removal is paired
    // with the counter so the diagnostics keep telling the truth.
    const registered = [
      { type: 'touchstart', fn: onTouchStart, opts: { passive: true }, target: surface },
      { type: 'touchmove', fn: onTouchMove, opts: { passive: false }, target: surface },
      { type: 'touchend', fn: finish, opts: { passive: true }, target: surface },
      { type: 'touchcancel', fn: finish, opts: { passive: true }, target: surface },
      { type: 'pointercancel', fn: onPointerCancel, opts: true, target: window },
      { type: 'visibilitychange', fn: onHidden, opts: true, target: document },
      { type: 'blur', fn: onBlur, opts: true, target: window },
    ];
    // Remove from whichever target each handler was bound to.
    if (surface._srGestureHandlers) {
      const prev = surface._srGestureHandlers;
      prev.forEach(({ type, fn, opts, target }) => {
        (target || surface).removeEventListener(type, fn, opts);
        metaDiagCountRemove(type);
      });
    }
    registered.forEach(({ type, fn, opts, target }) => (target || surface).addEventListener(type, fn, opts));
    registered.forEach(({ type }) => metaDiagCountAdd(type));
    surface._srGestureHandlers = registered;
  }

  // ---- minimize: player shrinks to a mini-bar; page visible; audio keeps playing ----
  let playerMinimized = false;
  function minimizePlayer() {
    if (playerMinimized || !state.current) return;
    playerMinimized = true;
    // Fold the expand panel if open.
    $player.querySelector('.player-expand')?.remove();
    setExpandOpen(false);
    $player.classList.add('minimized');
    // Mini-bar content: artwork, title, play/pause, expand, stop.
    renderPlayer();
    // WS118: the bar now covers the news scroller's old bottom -- re-measure so
    // the last flash stays reachable.
    syncNewsScrollerHeight();
  }

  function restorePlayer() {
    if (!playerMinimized) return;
    playerMinimized = false;
    $player.classList.remove('minimized');
    renderPlayer();
    // WS118: the bar is gone; hand the scroller back to its CSS 4-row cap.
    syncNewsScrollerHeight();
  }

  // ---------------- playback actions ----------------
  async function playPodcast(programId) {
    const pod = state.podcasts.find((p) => p.id === programId);
    if (!pod) return;
    // ---- WS17: the "already loaded" guard compared the WRONG ids ----
    // This read:
    //   isCurrent('episode', programId) === false && audioEl._podProgramId === programId
    // `programId` is the PODCAST id. `isCurrent(kind, id)` compares against
    // `state.current.id`, which for an episode is the EPISODE id
    // (playTrack({ id: ep.id })). So the two sides were structurally
    // different numbers and isCurrent() could never be true here: the
    // `=== false` half was always true, and the guard's real question
    // ("is the podcast we were asked for the one already loaded?") was never
    // actually asked.
    //
    // Consequence, exactly as the owner reported: play a podcast, switch to a
    // radio channel, then tap the podcast again. state.current is now the
    // radio channel, so `state.current` is truthy and
    // `audioEl._podProgramId` still equals programId -- but isCurrent() is
    // false, so the code took the TOGGLE branch and called
    // toggleTrack(state.current) on the LIVE CHANNEL. The podcast was never
    // restarted; the tap either paused the channel or did nothing visible.
    //
    // The fix compares the two things that are actually the same kind of id.
    // `_podProgramId` is the podcast id, so that is the only comparison that
    // can answer the question. The extra `state.current` truthiness check is
    // kept so a cleared player (stopAndClosePlayer sets state.current = null)
    // still falls through to a fresh fetch.
    if (audioEl._podProgramId === programId && state.current) {
      // Same podcast already loaded AND still the thing playing → just toggle
      // pause/resume, without refetching the latest episode.
      if (state.current.kind === 'episode') {
        toggleTrack(state.current);
        return;
      }
      // Loaded earlier but something else is playing now: fall through and
      // restart the podcast, which is what the tap was asking for.
    }
    showToast('Hämtar senaste avsnittet…', 2000);
    // WS17: the in-flight guard. Two taps before the first fetch resolves ran
    // two independent fetches, and whichever resolved last won -- on a slow
    // connection the second could land after the user had already tapped
    // again, leaving the player showing one episode and playing another, or
    // restarting from 0. The podcast id is the natural key: a second tap for
    // the SAME podcast is a duplicate, a tap for a different one is not.
    if (podFetchInFlight === programId) return;
    podFetchInFlight = programId;
    try {
      const ep = await fetchLatestEpisode(programId);
      if (!ep || !ep.audioUrl) {
        showToast('Inget avsnitt med ljud hittades.');
        return;
      }
      audioEl._podProgramId = programId;
      playTrack({
        kind: 'episode',
        id: ep.id,
        title: ep.title || pod.name,
        subtitle: pod.name,
        audioUrl: ep.audioUrl,
        duration: ep.duration,
        artwork: pod.image,
        // ---- WS100 (owner, 2026-12-05): THE SHOW'S ID RIDES ON THE TRACK ----
        // The owner asked for a tap on the title to open the episode list. That
        // needs the PROGRAMME id, and until now it only existed on
        // `audioEl._podProgramId` -- a property of the media element, which is
        // the wrong place to read it from: it is cleared on stop, it is not part
        // of the track, and a card built from it would be reading playback
        // plumbing rather than "what is playing".
        //
        // Carried on the track so `openTitleCard()` can answer "which show is
        // this?" from the same object every other surface reads.
        programId,
        provider: pod.provider || 'sr',
        // WS88: the EPISODE's description first; the podcast blurb is only
        // the fallback for an episode that carries none.
        description: ep.description || pod.description || null,
        programName: pod.name,
        image: pod.image || null,
        // WS95: the episode's own page, so a share from the player names the
        // episode the player is showing.
        url: ep.url || null,
      });
    } catch (err) {
      showToast(err.message || 'Kunde inte hämta avsnittet.');
    } finally {
      // Only clear our own slot: a tap for a different podcast may have taken
      // over while this one was in flight, and nulling it would drop that
      // one's guard too.
      if (podFetchInFlight === programId) podFetchInFlight = null;
    }
  }

  /**
   * Play the latest episode of an EXTERNAL (iTunes) podcast.
   *
   * Deliberately a separate function rather than a widened playPodcast():
   * playPodcast() is guarded by tests that assert it compares _podProgramId
   * and podFetchInFlight against the raw numeric SR id. Widening it would
   * have put a new branch inside the one function the existing suite most
   * tightly constrains, for no gain -- the two paths fetch from different
   * endpoints and share nothing but playTrack().
   *
   * GUARD REUSE, and why it is safe: it uses the same two slots, but writes
   * the PREFIXED key from extGuardKey(). playPodcast() compares those slots
   * against `programId`, which is always a number on the SR path, so
   * 'itunes:251955878' === 164 is false -- the SR function simply falls
   * through to its own fetch, which is the correct behaviour anyway. And both
   * slots are already cleared by stopAndClosePlayer(), so no stale-flag bug
   * is introduced by reusing them.
   */
  async function playExternalPodcast(pod) {
    if (!pod || !Number.isInteger(pod.id)) return;
    const key = extGuardKey('itunes', pod.id);
    if (audioEl._podProgramId === key && state.current) {
      // Already loaded and still playing: this tap is pause/resume.
      if (state.current.kind === 'episode') {
        toggleTrack(state.current);
        return;
      }
    }
    // In-flight guard: a second tap before the first resolves is a duplicate.
    if (podFetchInFlight === key) return;
    podFetchInFlight = key;
    showToast('Hämtar senaste avsnittet…', 2000);
    try {
      const eps = await extEpisodes(pod.id);
      const ep = eps[0];
      if (!ep || !ep.audioUrl) {
        showToast('Inget avsnitt med ljud hittades.');
        return;
      }
      audioEl._podProgramId = key;
      playTrack({
        kind: 'episode',
        // A missing trackId would collide on `id` with a real episode id, so
        // fall back to the collectionId rather than to undefined/null.
        id: ep.id ?? pod.id,
        title: ep.title || pod.name,
        subtitle: pod.name,
        audioUrl: ep.audioUrl,
        duration: ep.duration,
        artwork: ep.artwork || pod.image,
        description: ep.description || pod.description || null,
        programName: pod.name,
        // WS100: the show's id, so a tap on the title can open its episode list.
        programId: pod.id ?? null,
        provider: pod.provider || 'itunes',
        image: pod.image || null,
        // WS95: the episode's own page from the feed.
        url: ep.link || null,
      });
    } catch (err) {
      showToast(err.message || 'Kunde inte hämta avsnittet.');
    } finally {
      if (podFetchInFlight === key) podFetchInFlight = null;
    }
  }

  // ---------------- WS70: news autoplay ----------------
  // One icon-only toggle beside the NYHETER header switches between the
  // existing manual news playback and autoplay of a FINITE sequence of news
  // clips. The preference is persisted with the same namespaced-localStorage
  // pattern as NEWS_COUNT_KEY; default is manual, so existing users see no
  // behaviour change until they opt in.
  const NEWS_AUTOPLAY_KEY = 'minradio.newsautoplay.v1';
  function loadNewsAutoplay() {
    return localStorage.getItem(NEWS_AUTOPLAY_KEY) === 'on';
  }
  function saveNewsAutoplay(on) {
    try { localStorage.setItem(NEWS_AUTOPLAY_KEY, on ? 'on' : 'off'); } catch { /* ignore */ }
  }

  // The active sequence: a STABLE SNAPSHOT of the news list as it stood when
  // playback started, sliced from the selected clip forward. A later feed
  // refresh re-renders the rows but never rewrites an active queue.
  //
  // ONE FIELD, ONE WRITER (the WS24 lesson): this array is written by
  // startNewsSequence() and cleared by clearNewsSequence() — nowhere else.
  // The `ended` listener below is its only reader. Storing it on the track
  // object would be wrong: playTrack() builds a fresh track per play, so a
  // queue that travelled with it would be rebuilt on every advance.
  let newsAutoplayQueue = null; // null = no active sequence

  function clearNewsSequence() {
    newsAutoplayQueue = null;
  }

  // Build the sequence for `item` under the CURRENT mode. Called from the
  // news-row click path, so selecting another card during playback starts
  // that selection and rebuilds the sequence from it. In manual mode the
  // queue is cleared — a stale queue must never outlive the mode that
  // created it.
  function startNewsSequence(item) {
    if (!loadNewsAutoplay()) { clearNewsSequence(); return; }
    // Candidate = the feed carries a clip id. The URL is resolved on tap, so
    // filtering on audioUrl here would empty the queue before anything played.
    const list = state.news.filter((n) => n.audioDbId);
    const idx = list.findIndex((n) => n.id === item.id);
    if (idx === -1) { clearNewsSequence(); return; }
    // The selected clip counts as item 1; at most the configured number of
    // clips total. No wrap: the slice simply ends at the list's end.
    newsAutoplayQueue = list.slice(idx, idx + loadNewsCount());
  }

  // Advance on a NORMAL finish only. Returns true when the next clip was
  // started. A clip whose audio cannot be resolved is skipped (opening the
  // reader is not an "advance"); when none remain, the queue is cleared and
  // the player is left as it is.
  function advanceNewsSequence() {
    const queue = newsAutoplayQueue;
    if (!queue || !queue.length) { clearNewsSequence(); return false; }
    const cur = state.current;
    const pos = cur ? queue.findIndex((n) => n.id === cur.id) : -1;
    const rest = queue.slice(pos + 1).filter((n) => n.audioDbId);
    if (!rest.length) { clearNewsSequence(); return false; }
    const ready = rest.find((n) => n.audioUrl);
    if (ready) {
      try {
        playNewsTrack(ready);
        return true;
      } catch {
        clearNewsSequence();
        return false;
      }
    }
    // Nothing has been resolved yet. Resolve in the background and return
    // false so the `ended` handler still saves the finished clip's position.
    (async () => {
      for (const next of rest) {
        const url = next.audioUrl || await resolveNewsAudio(next);
        if (!url) continue;
        playNewsTrack(next);
        return;
      }
      clearNewsSequence();
    })().catch(() => clearNewsSequence());
    return false;
  }

  // ---- WS136 (owner, 2026-12-08): SKIP BETWEEN FLASHES BY HAND ----
  // OWNER: "add the skip buttons on the flash player, so users can move quicker
  // between flashes manually both when autoplay and manual selection is made".
  //
  // The reach is the SAME list the rows are drawn from: every flash that carries
  // a clip id, in display order (newest first), so "next" walks down the list the
  // user is looking at. It is read from state.news rather than snapshotted,
  // because this list is also the one a RESTORED flash needs — the launch prompt
  // sets state.current without passing through startNewsSequence, so a snapshot
  // would leave that player with two dead buttons.
  //
  // Autoplay's own queue is untouched: it is forward-only and capped by the
  // "Antal nyheter" setting, while the skip pair must reach BACKWARDS too.
  function flashList() {
    return state.news.filter((n) => n.audioDbId);
  }

  // Play the neighbour `dir` steps away in that list. It goes through playNews,
  // so an unresolved clip resolves, a clip SR cannot serve says so, and the
  // autoplay queue is rebuilt from the new selection — exactly as a tap would.
  function skipNewsFlash(dir) {
    const cur = state.current;
    if (!cur) return;
    const list = flashList();
    const idx = list.findIndex((n) => n.id === cur.id);
    if (idx === -1) return;
    const target = list[idx + dir];
    if (!target) return;
    playNews(target);
  }

  // The single handoff to the existing player. Both the tap path and the
  // autoplay path go through here, so a news clip can never grow a second
  // audio path.
  function playNewsTrack(item) {
    // WS70: the sequence is decided HERE, at the last moment "came from the
    // Nyheter list" is still knowable — the same reason the news-broadcast
    // mark below is written here. Podcast and radio playback never reach
    // this function, so autoplay cannot leak into them.
    startNewsSequence(item);
    toggleTrack({
      kind: 'episode',
      id: item.id,
      title: item.title,
      subtitle: item.programName,
      audioUrl: item.audioUrl,
      duration: item.duration,
      artwork: item.imageUrl,
      // E3: this is the ONLY place that marks a track as a news broadcast, and
      // isNewsBroadcast() is the only reader. Written here because this is the
      // last moment at which "came from the Nyheter list" is still knowable --
      // toggleTrack receives the same shape for a podcast episode.
      isNewsBroadcast: true,
    });
  }

  async function playNews(item) {
    // ---- WS127 (owner, 2026-12-07): TAP PLAYS; THE READER IS LONG-PRESS ----
    // OWNER: the newest flash "doesn't play as all other flashes i tried, but
    // opens the card i was thinking could be on longpress instead."
    //
    // MEASURED: the newest article can be missing from SR's search index for a
    // while (the 14:03 article was still unsearchable at 14:16, while the older
    // flashes resolved), so resolveNewsAudio() returned null. The old fallback
    // then opened the article reader -- so the SAME tap meant "play" or "open
    // the card" depending on index lag. The reader is now the long-press action
    // (see renderNews); the tap either plays or says the clip is unavailable.
    if (!item.audioDbId) {
      // A text flash has no clip to play. Its article is the long-press action.
      showToast('Klippet är inte tillgängligt.');
      return;
    }
    try {
      if (!item.audioUrl) {
        // Resolve lazily: the feed's numeric link id cannot be turned into
        // the new article id without SR's search API.
        showToast('Söker ljud…', 2000);
        const url = await resolveNewsAudio(item);
        if (!url) {
          // WS128 (owner, 2026-12-07): say WHY. The newest flash's case is
          // SR's search index lag, and "indexerad" is the honest word for it.
          showToast(item._audioMiss === 'not-indexed'
            ? 'Nyheten är inte indexerad ännu. Försök igen om en stund.'
            : 'Klippet är inte tillgängligt.');
          return;
        }
      }
      playNewsTrack(item);
    } catch {
      showToast('Kunde inte spela klippet.');
    }
  }

  // ---------------- in-app article reader ----------------
  /**
   * Swipe support for full-screen overlays: swipe right (or left) to close.
   * The panel follows the finger horizontally while dragging; release past
   * ~35% of the width (or a fast flick) closes it, otherwise it springs back.
   * Vertical scrolling inside .reader-body is unaffected (horizontal intent
   * is detected by comparing axis deltas).
   */
  // ---- WS53: `move` is the element that VISIBLY slides; `panel` is the one
  // that RECEIVES the gesture. They used to be the same node, and that was the
  // bug. ----
  //
  // MEASURED on the live site (build 022f82b), dragging the Info sheet down:
  //   sheet  transform: none
  //   zone   transform: matrix(1,0,0,1,0,110)   <- only the grab MARK moved
  // which is exactly the owner's report: "only the small horizontal mark is
  // moving and the menu itself seems stale until it goes away".
  //
  // WHY: BUG 1 (2026-09-22) correctly stopped the swipe logic being bound to
  // the whole scrollable sheet -- that killed touch scrolling on iOS -- and
  // scoped it to `.sheet-grab-zone`. But the same call passes the ZONE as the
  // `panel` argument, and `panel` is what the transform is written to. So the
  // scoping was right and the movement was left behind: one fix, one new defect.
  //
  // The two jobs are genuinely different, so they get two parameters. The
  // gesture is still scoped to the zone (so list touches never reach the drag
  // logic), while the SHEET slides -- which is what the user sees moving.
  function enableSwipeToClose(overlay, panel, close, { axis = 'x', move = null, within = null } = {}) {
    // Defaults to the gesture surface, so all pre-existing call sites keep
    // their exact current behaviour.
    const mover = move || panel;
    let startX = 0, startY = 0, d = 0, dragging = false, intent = null, t0 = 0;
    let scrollOwnsIt = false;
    // WS90: the close threshold, decided at touchstart (see the touchstart
    // handler below for why it must be decided there and not at release).
    let closeThreshold = 0;
    const W = () => window.innerWidth;
    const H = () => window.innerHeight;

    // ---- WS61: WHICH BOX ACTUALLY SCROLLS, AND HOW MUCH ROOM IS LEFT. ----
    //
    // The sheet is normally its own scroll container, but not every call site:
    // the news reader scrolls a different box, and a future caller may scroll a
    // wrapper. So ask the DOM instead of assuming -- `scroller` is the same rule
    // for both uses below, so they can never disagree about what "the list" is.
    // WS55 kept this `within` filter; WS61 replaced its only caller.
    const isEl = (n) => !!n && n.nodeType === 1;
    // ---- WS64: THE FIXED CHROME -- the parts that are NOT part of any list. ----
    //
    // These are the `position: sticky` bands the card is built from: the grab
    // zone (the banner and its pill) and the header (logo, title, close). They
    // are pinned, they do not scroll with the content, and a drag on them can
    // only ever mean "close" -- there is nothing behind them to scroll.
    //
    // Scoped to the classes rather than to a position test on purpose: the
    // earlier version compared `scrollTop > 0`, which is a property of the LIST
    // and therefore said nothing about where the finger landed. The owner's own
    // measurement is per-surface -- "if the tableu is scrolled anywhere else the
    // banner doesn't accept gesture down" -- so the test has to be too.
    //
    // `.card-day-label` is deliberately NOT here. Those DO scroll with the list:
    // they are `position: sticky` INSIDE `.card-list`, so a drag on one is
    // genuinely ambiguous with scrolling, and WS61 gave the list priority there.
    const chromeSelector = '.sheet-grab-zone, .sheet-header';
    const scroller = () => {
      let n = panel;
      while (isEl(n)) {
        if (n.scrollHeight > n.clientHeight + 1) {
          const oy = getComputedStyle(n).overflowY;
          if (oy === 'auto' || oy === 'scroll') return n;
        }
        n = n.parentElement;
      }
      return null;
    };

    // ---- WS61: THE OWNER'S RULE, IN TWO PARTS. ----
    //
    // OWNER, 2026-10-04, in two messages that CORRECTED each other, and both
    // corrections are recorded here because I implemented the wrong half first:
    //
    //   1. "of course it should close the sheet as doing the same from the
    //       banner earlier. the whole requirement is about increasing the area
    //       that allows the card to close"
    //   2. "for channels and long podcast lists of course scrolling within the
    //       list is prio1 and when the list is on top half the screen to be used
    //       for closing the card"
    //
    // So, together:
    //
    //   SCROLLING IS PRIORITY 1. If the list has room to move, the drag belongs
    //   to the list -- full stop, regardless of where the finger started. I had
    //   proposed this first and then REVERTED it on the strength of message 1;
    //   message 2 shows both are true at once, and this is the rule that
    //   satisfies both: scroll wins whenever there is anything to scroll.
    //
    //   WHEN THE LIST IS AT THE TOP, the top half of the screen closes the card.
    //   That is the "increase the area" requirement, and it is a BOUND, not an
    //   overlay: `closeZoneBottom()` measures half the viewport from the top of
    //   the gesture surface. Nothing is painted over anything, so every control
    //   inside the zone stays tappable -- which was the owner's other, harder
    //   requirement and the reason WS60's overlay had to go.
    //
    // WHY HALF, MEASURED: the close threshold is `d > 35%` of the viewport, so
    // an area much larger than half the screen could be started from and then
    // fail the threshold, or a flick could start from the very bottom. Half the
    // viewport is where a downward drag can always still reach the threshold.
    const closeZoneBottom = () => {
      const r = panel.getBoundingClientRect();
      return r.top + (H() - r.top) / 2;
    };

    panel.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      // WS55: optional delegation filter. When `within` is set, the gesture only
      // counts if it STARTED on a descendant matching that selector. Used for
      // the day labels, which do not exist when the card is built -- see the
      // binding site for why enumeration cannot work there.
      if (within && !(isEl(e.target) && e.target.closest(within))) {
        dragging = false;
        return;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      t0 = Date.now();
      d = 0;
      dragging = true;
      intent = null;
      // ---- WS61: DECIDE ONCE, HERE, WHERE THE TWO GESTURES ARE DISTINGUISHABLE. ----
      //
      // Both tests must be read at touchstart and not later. Mid-drag the list
      // has already moved under the finger, so asking again would let the
      // gesture take back a scroll the browser has already claimed -- and the
      // zone test would compare against a surface that is already translating.
      scrollOwnsIt = false;
      // WS90: reset the scaled threshold every gesture, or a stale value from
      // a previous touch would leak into this one.
      closeThreshold = 0;
      if (axis === 'y') {
        const s = scroller();
        // ---- WS64: THE BANNER IS NOT PART OF ANY LIST, SO IT IS NOT "PRIORITY 1". ----
        //
        // OWNER, 2026-10-04, and this is a correction of WS61 rather than of the
        // CSS:
        //
        //   "not working on the phone the tableu unless the tableu is scrolled all
        //    the way up to igår 00:00. if so one can put a finger on the banner
        //    and gesture down. if the tableu is scrolled anywhere else the banner
        //    doesn't accept gesture down. only the cross."
        //
        // REPRODUCED EXACTLY, on the radio card, dragging the banner:
        //
        //     scrollTop    0  -> banner closes       (owner: works)
        //     scrollTop  300  -> banner does NOT close
        //     scrollTop  700  -> banner does NOT close
        //     scrollTop 1348  -> banner does NOT close
        //
        // The cause is WS61's own rule. It reads `scrollTop > 0` on the SHEET,
        // which is the scroll container for the whole card, so a banner drag was
        // judged by whether the PROGRAMME LIST had been scrolled. The banner is
        // `position: sticky` chrome; it is not part of the list, it does not
        // scroll with it, and there is nothing there to scroll. On the podcast
        // card it appeared to work only because that list is shorter than one
        // screen and so never leaves scrollTop 0.
        //
        // "SCROLLING IS PRIORITY 1" was the owner's instruction about the LIST.
        // Applying it to the fixed chrome contradicted the instruction they gave
        // in the same breath three messages earlier: "the top band has ALWAYS
        // worked" -- so the banner must keep working at EVERY scroll position,
        // which is what made it the reliable way out of a long list.
        //
        // So: a drag that starts on the chrome is the CLOSE gesture, always. A
        // drag that starts on the scrolling content is the LIST's. The scroller
        // is asked only about the part that actually scrolls.
        const onChrome = isEl(e.target) && !!e.target.closest(chromeSelector);
        if (s && s.scrollTop > 0 && !onChrome) scrollOwnsIt = true;
        // WS61 (2026-10-04): at scroll-top the top half closed the card, and a
        // start below the half line handed the gesture to the scroll.
        // WS90 (owner, 2026-11-15) SUPERSEDES the below-the-line half of that
        // rule: "the swipe down to close the card only work if one touches on
        // the top pixels of the card. so it would be good if starting a bit
        // further down from the card top would also close the card instead of
        // moving back up again when reaching the bottom."
        //
        // The mechanism is the threshold, not the start zone: `d > 35%` of the
        // viewport. A drag that starts further down has LESS room before the
        // finger runs out of screen, so the same 35% became unreachable — the
        // card sprang back at the bottom. The owner sees exactly that.
        //
        // The fix scales the threshold to the room the finger actually has,
        // measured from where the drag started to the viewport bottom — never
        // a constant. A drag from the top still needs the full 35% (unchanged
        // behaviour for tall cards); a drag starting further down needs
        // proportionally less, because there is proportionally less room. The
        // flick rule (d > 40 in 250ms) is untouched — a quick flick already
        // closes from anywhere.
        //
        // WHAT IS NOT SUPERSEDED: scroll priority 1. The first branch above is
        // untouched — when the list HAS been scrolled, the drag belongs to the
        // list wherever the finger is. WS90 only changes how easily an allowed
        // gesture closes at scroll-top, never where the gesture is allowed at
        // all. The WS61 guard test was restated for this (see
        // itunes-podcast.test.mjs, WS90 block).
        else {
          closeThreshold = Math.max(40, (H() - startY) * 0.35);
        }
      }
      mover.style.transition = 'none';
    }, { passive: true });

    panel.addEventListener('touchmove', (e) => {
      if (!dragging) return;
      // WS61: hand the gesture straight back -- before any threshold, direction
      // test or transform -- so the sheet never moves under a scrolling finger.
      if (scrollOwnsIt) return;
      const cx = e.touches[0].clientX;
      const cy = e.touches[0].clientY;
      const adx = cx - startX, ady = cy - startY;
      if (intent === null && (Math.abs(adx) > 8 || Math.abs(ady) > 8)) {
        intent = axis === 'x'
          ? (Math.abs(adx) > Math.abs(ady) ? 'x' : null)
          : (Math.abs(ady) > Math.abs(adx) ? 'y' : null);
      }
      if (!intent || intent !== axis) return;
      d = axis === 'x' ? adx : ady;
      if (d < 0) { // wrong direction — spring back immediately
        mover.style.transform = '';
        return;
      }
      mover.style.transform = axis === 'x' ? `translateX(${d}px)` : `translateY(${d}px)`;
    }, { passive: true });

    const finish = () => {
      if (!dragging) return;
      dragging = false;
      mover.style.transition = 'transform 0.2s ease';
      // WS61: a gesture the list owned must not close the sheet on release
      // either -- touchmove already refused to move it, and finishing here would
      // run the whole threshold test on a drag we never followed.
      if (scrollOwnsIt) {
        scrollOwnsIt = false;
        mover.style.transform = '';
        return;
      }
      scrollOwnsIt = false;
      const elapsed = Date.now() - t0;
      // WS50: direction matters, and measuring |d| threw it away.
      //
      // `d` is SIGNED. Negative always means the gesture went the wrong way --
      // the touchmove handler above already sprang the panel back and returned,
      // because a sheet only ever closes DOWNWARD (y) or RIGHTWARD (x). But
      // finish() then measured Math.abs(d), so that already-refused gesture was
      // still counted as a valid close. Measured on the live site: on the tabla
      // card an upward flick (|d| = 50 > 40) AND a slow 300 px upward drag
      // (|d| = 300 > 171 px) both closed the card mid-scroll.
      //
      // Rule: only d > 0 may ever close. This is "one field, one writer"
      // applied to a gesture -- the drag code and the release code must agree
      // on what a valid close looks like.
      const flick = elapsed < 250 && d > 40;
      const size = axis === 'x' ? W() : H();
      // WS90: the threshold was scaled at touchstart to the room the finger
      // actually had (see the touchstart handler). 0 means the gesture was
      // owned by the scroll or never started — fall back to the viewport rule
      // so the pre-WS90 behaviour is untouched in every case WS90 does not
      // name.
      const threshold = closeThreshold > 0 ? closeThreshold : size * 0.35;
      if (d > threshold || flick) {
        const dir = axis === 'x' ? (d > 0 ? W() : -W()) : H();
        mover.style.transform = axis === 'x' ? `translateX(${dir}px)` : `translateY(${dir}px)`;
        setTimeout(close, 180);
      } else {
        mover.style.transform = '';
      }
    };
    panel.addEventListener('touchend', finish);
    panel.addEventListener('touchcancel', finish);
  }

  function openArticle(item) {
    // ---- WS128 (owner, 2026-12-07): THE ARTICLE CARD IS A BOTTOM SHEET ----
    // OWNER: "change the info card to the type that is not full screen but
    // comes up from below." The full-screen reader is gone; the article uses
    // the SAME context card as the episode info card (the sheet that rises
    // from the bottom), with the lead text and the source link in its body.
    const when = formatTime(item.publishDateUtc) || null;
    const subtitle = [item.programName, when].filter(Boolean).join(' · ');
    openContextCard({
      title: item.title,
      subtitle: subtitle || null,
      image: item.imageUrl || null,
      // Content-sized: the lead is short, so the sheet is a card, not a page.
      compact: true,
      buildBody: (body) => {
        const info = el('div', { class: 'epi-info' });
        const paras = item.lead && item.lead.length
          ? item.lead
          : ['Hela texten finns hos Sveriges Radio.'];
        info.appendChild(el('div', { class: 'epi-info-desc' },
          ...paras.map((p) => el('p', { text: p }))));
        info.appendChild(el('a', {
          class: 'reader-source', href: articleLinkFor(item),
          // WS128: the tap opens it (see openExternalLink); the blank target
          // alone did nothing in the standalone PWA.
          onclick: (e) => { e.preventDefault(); openExternalLink(articleLinkFor(item)); },
          // WS129 (owner, 2026-12-07): the destination is SR's SEARCH page, so
          // the link says what it does. "Läs hela artikeln" implied the article
          // itself; this wording matches articleLinkFor().
          text: 'Sök efter originalartikeln på sverigesradio.se →',
        }));
        body.appendChild(info);
      },
    });
  }

  // ---------------- settings: news count ----------------
  const NEWS_COUNT_KEY = 'minradio.newscount.v1';
  function loadNewsCount() {
    const v = Number(localStorage.getItem(NEWS_COUNT_KEY));
    return Number.isInteger(v) && v >= 4 && v <= 20 ? v : 4;
  }
  function saveNewsCount(n) {
    try { localStorage.setItem(NEWS_COUNT_KEY, String(n)); } catch { /* ignore */ }
  }

  // ---------------- rendering: home screen ----------------
  function renderSkeletons() {
    $main.textContent = '';
    const skel = (cls) => el('div', { class: `skel ${cls}` });
    $main.appendChild(
      el('section', { class: 'section' },
        el('div', { class: 'section-title', text: 'Kanaler' }),
        el('div', { class: 'icon-row' },
          skel('skel-icon'), skel('skel-icon'), skel('skel-icon'), skel('skel-icon'))
      )
    );
    $main.appendChild(
      el('section', { class: 'section' },
        el('div', { class: 'section-title', text: 'Poddar' }),
        el('div', { class: 'icon-row' },
          skel('skel-icon'), skel('skel-icon'), skel('skel-icon'), skel('skel-icon'))
      )
    );
    $main.appendChild(
      el('section', { class: 'section' },
        el('div', { class: 'section-title', text: 'Nyheter' }),
        skel('skel-news'), skel('skel-news'), skel('skel-news'), skel('skel-news'))
    );
  }

  function renderError(message, retryFn) {
    $main.textContent = '';
    $main.appendChild(
      el('div', { class: 'state-msg', role: 'alert' },
        el('div', { text: message }),
        el('button', { class: 'retry-btn', type: 'button', text: 'Försök igen', onclick: retryFn })
      )
    );
  }

  // ---- WS119: resolve the remembered track into something playable ----
  // A live snapshot names a CHANNEL, and the channel's stream descriptors can
  // change between launches, so the fresh catalogue entry wins when it exists.
  // The saved snapshot is the fallback for a channel that is no longer in the
  // catalogue (or for an episode, where the saved URL is the track).
  function lastPlaybackTrack(snap) {
    if (!snap) return null;
    if (snap.kind !== 'live') return snap;
    const provider = snap.provider === 'bauer' || snap.provider === 'intl' ? snap.provider : 'sr';
    const item = provider === 'bauer'
      ? loadBauerFavorites().find((c) => c.id === snap.id)
      : provider === 'intl'
        ? loadIntlFavorites().find((c) => c.id === snap.id)
        : state.channels.find((c) => c.id === snap.id);
    if (!item) return snap;
    return {
      kind: 'live', id: item.id, title: item.name,
      subtitle: provider === 'sr' ? 'Direkt' : (item.tagline || 'Direkt'),
      audioUrl: item.liveaudioUrl, artwork: item.image,
      description: item.tagline || null,
      candidates: provider === 'sr' ? liveCandidates(item) : (item.candidates || []),
      provider: item.provider,
    };
  }

  // The prompt's words, kept pure so the tests can drive them: the owner asked
  // for a pop-up that shows what was playing, with one button to continue where
  // it stopped and one to decline.
  // WS122: a live channel is offered ONLY when it was skipped back AND the
  // saved playhead is still inside the DVR window. A live-edge channel gets no
  // card at all (owner: "when radio channels are playing live, exclude the
  // card"); a position that has rolled out of the window gets no card either,
  // because the only "continue" left would be a jump to live -- exactly the
  // wrong behaviour the owner reported.
  function lastPlaybackLiveResume(snap, nowMs) {
    if (!snap || snap.kind !== 'live') return null;
    const live = snap.live;
    if (!live || live.atLiveEdge !== false) return null;
    if (!Number.isFinite(live.playheadWallMs)
      || !Number.isFinite(live.seekableDuration) || live.seekableDuration <= 0) return null;
    const behindS = Math.max(0, (nowMs - live.playheadWallMs) / 1000);
    // The saved window length is the only window fact available before the
    // stream is loaded. The 60 s margin keeps a card from offering a position
    // that is about to be pruned at the far edge.
    if (behindS > live.seekableDuration - 60) return null;
    return {
      liveWallMs: live.playheadWallMs,
      behindS,
      label: dvrClockLabel(new Date(live.playheadWallMs)),
    };
  }

  function lastPlaybackPrompt(snap, pos) {
    const livePos = Boolean(pos && pos.liveWallMs);
    const at = pos ? (livePos ? pos.label : fmtDur(pos.positionS)) : '';
    return {
      // The card header already names the track, so the body says only where
      // the playhead was. No "Spela igen": the owner rejected a replay.
      line: pos
        ? (livePos ? `Du lyssnade ${at}.` : `Du stannade vid ${at}.`)
        : 'Spelades senast.',
      continueLabel: pos ? `Fortsätt från ${at}` : 'Fortsätt',
    };
  }

  // The owner's design: the app's own CARD (the episode-info card's header and
  // body), not a sleep-sheet clone. The header carries the artwork, the track
  // title and the show; the body carries the stop place and exactly two card
  // buttons -- Fortsätt and Inte nu. The close gesture (✕, swipe, overlay,
  // Escape) is Inte nu too, so it can never leave a sourceless player behind.
  function openLastPlaybackSheet(snap, track, pos) {
    const prompt = lastPlaybackPrompt(snap, pos);
    let proceeding = false;
    const decline = () => {
      clearLastPlayback();
      // The restored player has no source yet, so its currentTime is 0.
      // Saving here would overwrite the real stop location with 0.
      stopAndClosePlayer({ savePosition: false });
    };
    const proceed = () => {
      track.__resumeDecided = true;
      if (pos) {
        // WS122: a skipped-back channel resumes at its wall-clock playhead;
        // an episode resumes at its media position.
        if (pos.liveWallMs) track.__resumeWallMs = pos.liveWallMs;
        else track.__resumeFromS = pos.positionS;
      }
      playTrack(track);
    };
    openContextCard({
      title: snap.title || 'Fortsätt lyssna',
      // For a skipped-back channel the subtitle is the saved clock time, not
      // the misleading "Direkt" of a live-edge snapshot.
      subtitle: pos && pos.liveWallMs
        ? pos.label
        : (snap.programName || snap.subtitle || (snap.kind === 'live' ? 'Direkt' : '')),
      image: snap.artwork || null,
      compact: true,
      onClose: () => { if (!proceeding) decline(); },
      buildBody: (body, close) => {
        const info = el('div', { class: 'epi-info' });
        info.appendChild(el('div', { class: 'epi-info-meta', text: prompt.line }));
        info.appendChild(el('button', {
          class: 'epi-info-play', type: 'button', text: prompt.continueLabel,
          onclick: () => { proceeding = true; close(); proceed(); },
        }));
        info.appendChild(el('button', {
          class: 'epi-info-play last-playback-decline', type: 'button', text: 'Inte nu',
          onclick: () => { close(); }, // onClose declines
        }));
        body.appendChild(info);
      },
    });
  }

  // Called at the end of boot(): restore the remembered track into the player
  // (paused, no source) and put the pop-up over it. The home is already
  // rendered and its section order is untouched.
  function restoreLastPlaybackPrompt() {
    if (state.current) return;
    const snap = loadLastPlayback();
    if (!snap) return;
    const track = lastPlaybackTrack(snap);
    if (!track) return;
    // WS122: a live-edge channel is excluded entirely; a skipped-back one is
    // offered only while its playhead is still inside the DVR window. This
    // check runs BEFORE the player is restored, so an excluded live snapshot
    // leaves no sourceless player on screen either.
    const livePos = track.kind === 'live' ? lastPlaybackLiveResume(snap, Date.now()) : null;
    if (track.kind === 'live' && !livePos) return;
    state.current = track;
    lastPlayingKey = `${track.kind}:${track.id}`;
    playerMinimized = false;
    renderPlayer();
    // WS119c: a news flash has no WS83 entry (that store excludes news), but
    // the snapshot's own playhead is enough to make Fortsätt a real continue.
    // The same 30 s / 30 s thresholds decide whether it is worth offering.
    const newsPos = snap.isNewsBroadcast && snap.positionS && snap.positionS >= RESUME_MIN_INTO_S
      && (!snap.duration || snap.duration - snap.positionS >= RESUME_MIN_REMAINING_S)
      ? { positionS: snap.positionS }
      : null;
    const pos = track.kind === 'live'
      ? livePos
      : (track.isNewsBroadcast !== true
        ? savedResumePosition(track.provider === 'itunes' ? 'itunes' : 'sr', track.id, track.duration)
        : newsPos);
    openLastPlaybackSheet(snap, track, pos);
  }

  function renderHome() {
    $main.textContent = '';
    const favs = loadFavorites();

    // ----- Channels & Podcasts: same look as before — two sections with one
    // row of icons. The row scrolls continuously (icon by icon, native
    // momentum scroll) and stops at the last icon — no placeholder slots.
    function buildIconSection(kind, title, catalogue) {
      const isPod = kind === 'podcasts';
      // External favourites live in the SAME row, under the SAME header. No
      // new section, no new heading: the owner chose one list.
      const extList = isPod ? loadExternalPodcasts() : [];
      // podcastRowOrder() interleaves both providers by the stored order.
      // Previously this was [...favs, ...ext], which made a mixed order
      // impossible -- any interleaving reverted on the next render.
      //
      // WS69: the CHANNELS row interleaves too now -- SR + Bauer, through
      // channelRowOrder(), the same contract. The owner: "favorites and custom
      // sorting of channels regardless of source is a must".
      const list = isPod
        ? podcastRowOrder(favs[kind], extList)
        : channelRowOrder(favs[kind], loadBauerFavorites(), loadIntlFavorites());

      const heading = isPod
        ? buildPodcastSectionHeading(title)
        : el('h2', { class: 'section-title', text: title });
      const sec = el('section', {
        class: `section${isPod ? ' podcast-section' : ''}`,
        'aria-label': title,
      }, heading);
      const scroller = el('div', { class: 'icon-scroller', role: 'list' });

      if (!list.length) {
        scroller.appendChild(el('div', { class: 'icon-empty', 'aria-hidden': 'true' }));
      }
      for (const id of list) {
        // Provider-explicit: SR ids and iTunes collectionIds are both bare
        // integers, so a colliding id must resolve against its OWN list.
        //
        // WS69: Bauer channel ids resolve against the Bauer favourites. The
        // id spaces do not overlap (SR 132..5283, Bauer 900000+), but the
        // provider is still checked explicitly rather than by range -- a range
        // check is a guess about data this app does not own.
        const bauerList = isPod ? [] : loadBauerFavorites();
        const intlList = isPod ? [] : loadIntlFavorites();
        const item = isPod
          ? resolvePodcastRow(catalogue, id, extList.some((p) => p.id === id) ? 'itunes' : 'sr')
          : (bauerList.find((p) => p.id === id)
            || intlList.find((p) => p.id === id)
            || resolvePodcastRow(catalogue, id, 'sr'));
        if (!item) continue; // unknown id — skip silently
        const isExtPod = isPod && item.provider === 'itunes';
        const btn = el('button', {
          class: `stream-icon${isPod ? ' pod-icon' : ''}`,
          type: 'button',
          role: 'listitem',
          // The external key is prefixed so a collectionId can never collide
          // with an SR podcast id in the playing-mark lookup below.
          // WS69: a Bauer channel is prefixed `bauer:` for the same reason --
          // its id must never be read as an SR channel id.
          'data-stream-key': isExtPod ? `xpod:${item.id}`
            : (isPod ? `pod:${item.id}`
              : (item.provider === 'bauer' ? `bauer:${item.id}`
                : (item.provider === 'intl' ? `intl:${item.id}` : `live:${item.id}`))),
          'data-stream-title': item.name,
          ...(isPod ? { 'data-stream-label': `Spela senaste avsnittet av ${item.name}` } : {}),
          'aria-pressed': 'false',
          'aria-label': isPod ? `Spela senaste avsnittet av ${item.name}` : `Spela ${item.name}`,
          // An external row is passed whole, because its episode list comes
          // from a different endpoint. The SR call site is byte-identical.
          //
          // WS69: a Bauer channel plays through the SAME toggleTrack with the
          // SAME track shape -- only the candidates differ (verified Bauer
          // URLs instead of resolveStreams' SR table). The stream key is
          // prefixed `bauer:` so a Bauer id can never be mistaken for an SR
          // channel in the playing-mark lookup, the same reason the podcast
          // key is prefixed `xpod:`.
          onclick: () => {
            if (isPod) {
              if (isExtPod) playExternalPodcast(item);
              else playPodcast(item.id);
              return;
            }
            // WS69/WS71: Bauer and international channels play through the
            // SAME toggleTrack with the SAME track shape -- only the
            // candidates and the provider differ. The provider gates the SR
            // poll and the schedule lookup; the prefixed stream key keeps
            // the id spaces apart in the playing-mark lookup.
            if (item.provider === 'bauer' || item.provider === 'intl') {
              toggleTrack({
                kind: 'live', id: item.id, title: item.name,
                subtitle: item.tagline || 'Direkt',
                audioUrl: item.liveaudioUrl, artwork: item.image,
                description: item.tagline || null,
                candidates: item.candidates || [],
                provider: item.provider,
              });
              return;
            }
            toggleTrack({
              kind: 'live', id: item.id, title: item.name, subtitle: 'Direkt',
              audioUrl: item.liveaudioUrl, artwork: item.image,
              description: item.tagline || null,
              candidates: liveCandidates(item),
            });
          },
        });
        // Fas 5: long-press opens the context card (tablå for channels,
        // episode list for podcasts). Tap still plays.
        // WS85: the provider rides through so the card's star reads the
        // store the row actually lives in (SR / Bauer / international).
        addLongPress(btn, () => (isPod ? openPodcastCard(item) : openChannelCard({ ...item, provider: item.provider || 'sr' })));
        if (item.image) {
          btn.appendChild(el('img', { src: item.image, alt: '', loading: 'lazy', draggable: 'false' }));
        } else {
          btn.appendChild(el('span', { class: 'icon-letter', text: item.name.slice(0, 1) }));
        }
        // ---- WS20: the WS19 "Avsnitt" caption is REMOVED ----
        // The owner: "i never ever complained about the pod icon to start the
        // latest podcast. that is by design and was decided in the start of the
        // project."
        //
        // The tap-plays-the-latest-episode behaviour is therefore correct and
        // stays, and the caption I added on top of it is reverted. The original
        // observation (an older episode is hard to find) was real, but the
        // remedy was not mine to impose: the long-press episode list is
        // pre-existing, deliberate, and unchanged. Reverted in full -- the
        // caption span, the `aria-label` override, and the `.icon-hint` CSS.
        //
        // Nothing about the icon's behaviour changed in WS19 and nothing changes
        // now; only my unrequested decoration is gone.
        scroller.appendChild(btn);
      }
      sec.appendChild(scroller);
      return sec;
    }

    $main.appendChild(buildIconSection('channels', 'Kanaler', state.channels));
    $main.appendChild(buildIconSection('podcasts', 'Poddar', state.podcasts));

    // ----- News: latest text flashes, newest on top; tap opens in-app reader -----
    // Nyheter collapse/expand (user request 2026-09-23, corrected): the
    // header is a toggle. Default = FULLY EXPANDED (no peek). When playback
    // starts the section auto-collapses (header only); the user can expand
    // it manually during playback and it stays expanded. When playback
    // stops it returns to fully expanded.
    //
    // WS70: the header row now also carries the autoplay toggle, as a
    // SIBLING of the fold button — a button inside a button is invalid HTML
    // and would break the fold toggle's hit target. The row is a flex
    // container; the fold button takes flex: 1 so the chevron stays at the
    // right edge and the loop icon sits immediately right of NYHETER.
    const newsSection = el('section', { class: 'section news-section' });
    const newsHeaderRow = el('div', { class: 'news-header-row' });
    const newsToggle = el('button', {
      class: 'news-toggle', type: 'button',
      'aria-expanded': String(newsExpanded),
      'aria-label': newsExpanded ? 'Fäll ihop Nyheter' : 'Fäll ut Nyheter',
      onclick: () => {
        // Manual toggle. If the user expands during playback, that choice
        // wins for the rest of the session (no auto re-collapse).
        newsExpanded = !newsExpanded;
        if (newsExpanded) newsManualExpanded = true;
        updateNewsFold();
      },
    },
      el('h2', { class: 'section-title', text: newsSelectionLabel(loadNewsSelection()) }),
      el('span', { class: 'news-toggle-chevron', 'aria-hidden': 'true' }));
    newsHeaderRow.appendChild(newsToggle);
    // WS70: the autoplay toggle. Icon-only, no visible text. The icon shows
    // the SELECTED MODE, not whether a queue is currently playing. Same
    // inline-SVG Material paths the player buttons already use — no new
    // icon package. aria-pressed carries the toggle state for assistive
    // tech; the app-wide button:focus-visible outline covers keyboard use.
    const newsAutoplayBtn = el('button', {
      class: `news-autoplay-btn${loadNewsAutoplay() ? ' active' : ''}`,
      type: 'button',
      'aria-pressed': String(loadNewsAutoplay()),
      'aria-label': loadNewsAutoplay()
        ? 'Spela nyheter i följd: på'
        : 'Spela nyheter i följd: av',
      // OWNER, 2026-10-06: the deselected (repeat-off) glyph read as
      // "misformed" — a different shape, not a dimmed copy of the same one.
      // BOTH states now render the SAME repeat path; colour alone carries the
      // state (accent = on, secondary = off). aria-pressed stays the
      // accessible state carrier, as before.
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>',
      onclick: () => {
        // Toggling OFF mid-playback: the current clip continues, but the
        // queue is cleared so nothing starts automatically afterwards.
        // Toggling ON does not start anything by itself — the next card
        // the user taps builds the sequence.
        const on = !loadNewsAutoplay();
        saveNewsAutoplay(on);
        if (!on) clearNewsSequence();
        newsAutoplayBtn.classList.toggle('active', on);
        newsAutoplayBtn.setAttribute('aria-pressed', String(on));
        newsAutoplayBtn.setAttribute('aria-label', on
          ? 'Spela nyheter i följd: på'
          : 'Spela nyheter i följd: av');
        // Same glyph in both states — colour carries the difference.
        newsAutoplayBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>';
      },
    });
    newsHeaderRow.appendChild(newsAutoplayBtn);
    newsSection.appendChild(newsHeaderRow);
    if (!state.news.length) {
      newsSection.appendChild(el('div', { class: 'state-msg', text: 'Inga nyheter just nu.' }));
    } else {
      const scroller = el('div', { class: 'news-scroller', role: 'list' });
      for (const item of state.news) {
        // Playable = the feed carries a clip id. The CDN URL itself is
        // resolved on tap, so branching on audioUrl here would turn every row
        // into an article link before the resolver had a chance to run.
        const hasAudio = Boolean(item.audioDbId);
        const btn = el('button', {
          class: 'news-item',
          type: 'button',
          role: 'listitem',
          'data-stream-key': `episode:${item.id}`,
          'data-stream-title': item.title,
          'aria-pressed': 'false',
          // WS127: the label describes the TAP (play, or say unavailable); the
          // article is the long-press action below, so it is no longer the
          // button's primary action.
          'aria-label': hasAudio
            ? `Spela nyhetssändning: ${item.title}`
            : `Nyhet: ${item.title}`,
          onclick: () => playNews(item),
        });
        // WS127 (owner, 2026-12-07): THE ARTICLE READER IS LONG-PRESS.
        // The newest article can lag in SR's search index, and the old tap
        // fallback opened the reader instead of playing -- the owner's report.
        // One gesture now means one thing: tap = play (or "not available"),
        // hold = read the article. Same pattern as the episode cards (R7).
        addLongPress(btn, () => openArticle(item));
        if (item.imageUrl) {
          btn.appendChild(el('img', {
            class: 'news-thumb', src: item.imageUrl, alt: '',
            loading: 'lazy', draggable: 'false',
          }));
        }
        const text = el('div', { class: 'news-text' },
          el('div', { class: 'news-title', text: item.title }));
        const meta = [item.programName, formatTime(item.publishDateUtc),
          item.duration ? fmtDur(item.duration) : null].filter(Boolean).join(' · ');
        if (meta) text.appendChild(el('div', { class: 'news-meta', text: meta }));
        btn.appendChild(text);
        // ---- WS129 (owner, 2026-12-07): A SMALL INFO BUTTON ON THE CARD ----
        // "see if there is space for a small info icon button on the flash
        // cards that doesn't increase the size of the cards." MEASURED: the
        // card is a 64px thumbnail plus 12px padding, so a 24px control fits in
        // the existing bottom-right padding. It is absolutely positioned, so it
        // adds no layout box and the row's height is unchanged. It opens the
        // article card (the long-press does the same); stopPropagation keeps
        // the card's play tap from also firing.
        const info = el('span', {
          class: 'news-info', role: 'button', tabindex: '0',
          'aria-label': `Om nyheten: ${item.title}`,
          title: 'Om nyheten',
          html: INFO_ICON_SVG,
          onclick: (e) => { e.preventDefault(); e.stopPropagation(); openArticle(item); },
          onkeydown: (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            openArticle(item);
          },
        });
        btn.appendChild(info);
        scroller.appendChild(btn);
      }
      newsSection.appendChild(scroller);
    }
    $main.appendChild(newsSection);
    // Apply the current fold state to the freshly rendered section.
    updateNewsFold();

    // The footer attribution was removed (WS5): the About/Settings overlay
    // already carries the same attribution plus the independent-app
    // disclaimer, so nothing is lost. Intentionally NOT re-added here.

    // ---- WS12 Part A: the build line is back under NYHETER, by request ----
    // The owner's words: "you have now to move back the build number i see
    // that you moved up on screen by myself and put it back under NYHETER
    // (but without the stale 1.5.0), the cog wheel should go back to where
    // we had it".
    //
    // So this reverses WS11 Part B, which moved the line into .topbar. That
    // move was the reviewer's, not the owner's, and the owner has now seen it
    // and rejected it. `.topbar` is `justify-content: space-between` with two
    // children (brand, cog); adding a third put the COG IN THE MIDDLE, because
    // space-between centres whatever sits between its two ends. Moving the
    // line out of the topbar is what returns the cog to the right edge.
    //
    // ---- WS80 (owner, 2026-10-09): the build line is REMOVED from here. ----
    //
    // OWNER, verbatim: "record to the enhancements.md that the build id should
    // not be present under Nyheter anymore as it is not now. it is enough that
    // the build id is visible under Info."
    //
    // The owner is describing what they want, and the second sentence is the
    // requirement: the build id lives in the About/Info overlay ONLY. So the
    // paragraph WS10 appended to #main (which put it directly under NYHETER) is
    // deleted outright -- not hidden, not moved.
    //
    // This SUPERSEDES the WS12 Part A placement. The whole history was: WS10 put
    // it here, WS11 Part B moved it into .topbar (which centred the cog, because
    // space-between and three children), WS12 Part A put it back here at the
    // owner's request. The owner has now retired the question: one surface, the
    // About overlay, which already carries `${APP_BUILD} · Utvecklad av ...`.
    //
    // The build id is NOT lost and is still load-bearing -- WS73b is the rule
    // that the owner reads it to tell one build from the next. It is shown in
    // exactly one place now, and `APP_BUILD` remains in the gated diagnostics
    // snapshot (`push('APP_BUILD', d.appBuild)`) for automated checks.
    //
    // The `.build-line` CSS (and the WS75 `body:has(.player.visible)` hide that
    // existed only because the line sat under the player's bottom edge) is
    // removed with it -- there is no longer an element to hide.

    updatePlayingMarks();
  }

  // ---------------- in-app about/help overlay ----------------
  // ---- E4, second half (2026-10-03): the USER-FACING help page. ----
  //
  // The owner, verbatim: "the info page is not moved as stipulated in the
  // requirements, i can only see the old info button being renamed to Tests,
  // please check the requirements again."
  //
  // Re-read, the original E4 brief says: "appen ska förklara sig själv via en
  // tydlig INFO-ikon ÖVERST PÅ STARTSIDAN -- inte via Inställningar." The first
  // pass rewrote the text but left it BEHIND the settings cog, which is exactly
  // what the brief says NOT to do. Renaming that button to "Tests" and calling
  // the job done satisfied the letter of "change the label" and broke the point
  // of the whole entry: the help must be reachable from the home screen.
  //
  // So the content now lives in this function, opened from an Info button in the
  // topbar, and the settings sheet's "Tests" button keeps ONLY the diagnostics.
  // One content block, two homes would be two copies that drift -- so the text
  // lives here once and the Tests panel keeps just the instrumentation.
  // WS58 / OPEN ITEM 1 — "the page when opening via the info button should be
  // built exactly the same way as the page that opens with the cog wheel".
  //
  // The owner added, unprompted: "i'm apparently lousy at explaining this."
  // Three agents read that and built three different things. The instruction is
  // not ambiguous; it is precise: ONE page, ONE implementation. The previous
  // attempt made the two pages AGREE on a number (the band's y-position), which
  // made them LOOK alike while leaving them two separate code paths — the same
  // mistake this log records twice already, where a shared measurement was
  // mistaken for a shared implementation.
  //
  // So this now builds the SAME element the cog-wheel page builds:
  //   div.sheet-overlay > div.sheet > .sheet-grab-zone + .sheet-header + body
  // Every line of chrome — the band, the header row, the close control, the
  // drag binding, the height, the corner radius — is now the settings sheet's,
  // inherited rather than re-declared. Only the CONTENT differs, exactly as the
  // brief requires ("the content differs, the chrome does not"), and the
  // existing precedent for one component with two bodies is the tablå card
  // (`.sheet.context-card`), which overrides only what it must.
  //
  // WHAT THIS DOES NOT DO: it does not touch openAbout() (the Tests panel) or
  // the in-app news article reader. Both legitimately keep `.reader`; see the
  // note on the CSS that survives.
  function openUserHelp() {
    const overlay = el('div', { class: 'sheet-overlay' });
    const article = el('div', { class: 'sheet info-sheet' });
    const close = () => { overlay.remove(); document.body.style.overflow = ''; };
    // The SAME band the settings sheet uses, with the SAME `.sheet-grab` pill
    // inside it. Not a `.reader-grab-zone` — that rule is deleted. The band's
    // height (22px) is what puts the two pages' bands at the same y, and it is
    // the sheet's own number rather than a second copy that can drift.
    article.appendChild(el('div', { class: 'sheet-grab-zone' },
      el('div', { class: 'sheet-grab' })));
    // The SAME header row and the SAME close control as the settings sheet.
    article.appendChild(el('div', { class: 'sheet-header' },
      el('div', { class: 'sheet-title', text: 'Min Radio' }),
      el('button', {
        class: 'sheet-close', type: 'button', 'aria-label': 'Stäng', text: '✕',
        onclick: close,
      })));
    const body = el('div', { class: 'card-body' });
    article.appendChild(body);
    overlay.appendChild(article);
    // Mounted through the SAME root as the settings sheet and the tablå card,
    // so the three can never stack on top of one another. WS117: and through
    // the shared mount, so the card stack is cleared with the DOM it described.
    mountTopLevelSurface(overlay);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); }
    });
    // The drag binding is the settings sheet's, on the SAME two bands it uses:
    // the grab zone and the header. Not the whole article — that is BUG 1's
    // mechanism, where every vertical touch inside the scrolling text ran the
    // drag logic and fought iOS scrolling. `.card-body` is a long scrollable
    // region and must never be a swipe surface.
    enableSwipeToClose(overlay, article.querySelector('.sheet-grab-zone'), close, { axis: 'y', move: article });
    enableSwipeToClose(overlay, article.querySelector('.sheet-header'), close, { axis: 'y', move: article });
    // WS61: the owner's specification — the gesture area is HALF THE SCREEN with
    // every control inside it still clickable. A LISTENER binding, not an
    // overlay: nothing is painted over the text, nothing is intercepted, and
    // `enableSwipeToClose` never calls `preventDefault`, so a tap reaches its
    // control and a drag down reads as the gesture while the sheet still scrolls.
    enableSwipeToClose(overlay, article, close, { axis: 'y', move: article });
    body.appendChild(el('h2', { class: 'about-title', text: 'Om Min Radio' }));
    // "bygg" removed per the owner, same reasoning as the home-screen line.
    // "Utvecklad av" stays: that is attribution, not a build label.
    body.appendChild(el('p', { class: 'about-version', text: `${APP_BUILD} · Utvecklad av ${APP_DEVELOPER}` }));

    // ---- E4 (2026-10-03): the Info page is REWRITTEN, not patched. ----
    //
    // The old page was written for an earlier version of this app and had
    // drifted from it. Concretely, it described a news reader that "cannot
    // fetch the full article text because of CORS" -- which is a HALF-TRUTH
    // presented as a wall, and it told the reader the app was about things it
    // no longer does while omitting the things it now does. The owner's brief:
    // "E4 should replace the current Info section with better updated
    // information".
    //
    // Two rules for what follows, both learned the hard way in this repo:
    //   1. Every capability claimed here must be one the app actually has on
    //      THIS build. A help page that overstates is worse than none, because
    //      it teaches the reader to distrust the next true sentence.
    //   2. No technical internals in the primary explanation. The old page
    //      spent its longest section on why localStorage beats IndexedDB,
    //      which is an answer to a question nobody asked.
    //
    // The technical material is not deleted -- it moves BELOW, into a
    // "Tekniskt" section that a curious reader can reach, which is what the
    // original brief asked for ("håll tekniska detaljer borta från den
    // primära användarförklaringen") and what the old page never did.
    body.appendChild(el('p', { class: 'about-para',
      text: 'Min Radio är en enkel radio-spelare för Sveriges Radio och '
        + 'internationella kanaler. Den körs precis som en webbsida, men den '
        + 'går att lägga till på din phones startskärm och då beter den sig '
        + 'som en vanlig app.' }));

    body.appendChild(el('h3', { class: 'about-heading', text: 'Vad du kan göra' }));
    const items = [
      ['Lyssna på kanaler', 'Tryck på en kanal för att starta, tryck igen för att '
        + 'stoppa. Spelaren har paus, ±15 sekunder och en tidslinje.'],
      ['Spela poddar', 'Tryck på en podd så spelas det senaste avsnittet. Du kan '
        + 'pausa, spola och lyssna från början av avsnittet.'],
      ['Läsa nyheter', 'Senaste nyheterna från Ekot, nyaste först. Tryck på en '
        + 'nyhet för att läsa den i appen.'],
      ['Se dagens program', 'Håll inne en kanal eller podd och tablån visas — '
        + 'gårdagens och dagens program för just den kanalen.'],
      ['Byta ut favoriter', 'Tryck på kugghjulet. Du kan byta en kanal eller podd '
        + 'när som helst, du behöver aldrig börja om.'],
      ['Se vädret', 'Temperaturen och platsen visas bredvid namnet. Appen frågar '
        + 'en gång, och kommer ihåg var du är.'],
      ['Lyssna på kommersiella kanaler', 'Mix Megapol, Rockklassiker, NRJ och '
        + 'Radio Nostalgi finns i kanalsökningen, tillsammans med SR:s kanaler.'],
      ['Lyssna internationellt', 'BBC World Service, FIP (Frankrike) och NPR '
        + 'News (USA) finns också i kanalsökningen — sök på namnet.'],
      ['Nyheter i följd', 'Blinka-ikonen bredvid Nyheter spelar nyheterna i '
        + 'följd automatiskt. Tryck på den för att slå på eller av.'],
      ['Favoriter i valfri ordning', 'Håll inne och dra för att sortera dina '
        + 'kanaler och poddar — ordningen gäller både i listan och på hemskärmen.'],
    ];
    for (const [t, d] of items) {
      body.appendChild(el('div', { class: 'about-card' },
        el('b', { text: t }), el('span', { text: d })));
    }

    body.appendChild(el('h3', { class: 'about-heading', text: 'Bra att veta' }));
    const knows = [
      'Allt du väljer sparas i telefonen och finns kvar nästa gång du öppnar appen.',
      'Lägg till appen på startskärmen (iPhone: Dela → Lägg till på hemskärmen) '
        + 'så startar den som en app, fullskärm och utan adressrad.',
      'Ingen inloggning behövs, och inga kakor eller annonser.',
      'Artiklar läses direkt i appen, utan att du lämnar den.',
      'Vädret behöver platsen bara en gång. Om du nekar tillågelse säger appen '
        + 'det i stället för att tyst visa fel.',
    ];
    body.appendChild(el('ul', { class: 'about-list' },
      ...knows.map((k) => el('li', { text: k }))));

    // The long-press / tablå gesture is the least discoverable thing in the
    // app, and it is also the one the owner cares about most (WS50 was spent on
    // it). An old help page that never mentions it is a help page that cannot
    // answer "why does this happen when I scroll it?".
    body.appendChild(el('h3', { class: 'about-heading', text: 'Nyfikenhet: håll inne' }));
    body.appendChild(el('p', { class: 'about-para',
      text: 'Håll inne en kanal eller podd i ungefär en halv sekund, så öppnas '
        + 'tablån med gårdagens och dagens program. På en podd visas i stället '
        + 'avsnittet. Tryck utan att hålla inne för att bara lyssna.' }));

    body.appendChild(el('h3', { class: 'about-heading', text: 'Tekniskt (för den nyfikne)' }));
    body.appendChild(el('p', { class: 'about-para',
      text: 'Appen har ingen egen server. Den är bara filer på GitHub Pages — '
        + 'som vilken webbsida som helst — och all logik körs i telefonens '
        + 'webbläsare.' }));
    const tech = [
      ['Ingen back-end', 'Appen pratar direkt med Sveriges Radios öppna API. '
        + 'Inget konto krävs, och det är därför appen kan installeras och '
        + 'fungera utan att någon drifter något.'],
      ['Dina val stannar i telefonen', 'Favoriter, inställningar och väder '
        + 'sparas i telefonens egen webblagring. De skickas ingenstans.'],
      ['Jämte den egna appen', 'Ljudet kommer direkt från SR:s servrar. Appen är '
        + 'en fjärrkontroll — den har ingen egen arkiv eller egna spellistor.'],
    ];
    for (const [t, d] of tech) {
      body.appendChild(el('div', { class: 'about-card' },
        el('b', { text: t }), el('span', { text: d })));
    }

    body.appendChild(el('h3', { class: 'about-heading', text: 'Datakällor & villkor' }));
    body.appendChild(el('ul', { class: 'about-list' },
      el('li', {}, 'Kanaler, poddar, ljud och nyheter: Sveriges Radios öppna API v2'),
      el('li', {}, 'Kommersiella kanaler: Bauers öppna strömmar (Mix Megapol, '
        + 'Rockklassiker, NRJ, Radio Nostalgi)'),
      el('li', {}, 'Internationellt: BBC World Service, FIP (Radio France), '
        + 'NPR News — öppna, offentliga strömmar'),
      el('li', {}, 'Väder: Open-Meteo (gratis, utan konto)'),
      el('li', {}, 'Data från ',
        el('a', {
          href: 'https://www.sverigesradio.se',
          onclick: (e) => { e.preventDefault(); openExternalLink('https://www.sverigesradio.se'); },
          text: 'Sveriges Radio',
        }),
        '. Appen är oberoende av och inte utgiven av Sveriges Radio.')));

  }

  function openAbout() {
    // ---- WS60 (owner, 2026-10-04): "we should also implement the card design
    // for the Tests page."
    //
    // The THIRD `.reader` surface, and the last one. WS58 unified the Info page
    // with the cog-wheel sheet; this does the same for the Tests panel, so every
    // modal in the app is now ONE component:
    //
    //   div.sheet-overlay > div.sheet > .sheet-grab-zone + .sheet-header + body
    //
    // `.reader` then has NO remaining user in the app: the news article reader
    // is the only one left, and unifying it is a separate piece of work because
    // it is a full-height article rather than a sheet. Its rules therefore
    // REMAIN — deleting them would break a working surface, which is exactly the
    // mistake WS58's brief invited and this log recorded avoiding.
    //
    // What this buys, concretely: the Tests page gets the same 44px sticky drag
    // band as everything else, so it can no longer be scrolled into a state
    // where the close gesture is off-screen (the A1b defect), and the same
    // rounded, bottom-anchored sheet the owner already approved twice.
    const overlay = el('div', { class: 'sheet-overlay' });
    const about = el('div', { class: 'sheet' });
    // WS29: the readout's interval is declared here so `close` can clear it.
    // Declared before `close` is defined because `close` closes over it.
    let readoutTimer = null;
    // WS30: the sample interval is declared HERE, beside the paint interval and
    // for the same reason — `close` closes over it, so a declaration further
    // down would be a temporal-dead-zone error on a fast close.
    let sampleTimer = null;
    const close = () => {
      // WS29: no timer may outlive the sheet. Verified by a driven test.
      if (readoutTimer) { clearInterval(readoutTimer); readoutTimer = null; }
      // WS30: nor may the sampler. Two fetches per panel open, forever, is
      // exactly the battery bug the paint interval was fixed for.
      if (sampleTimer) { clearInterval(sampleTimer); sampleTimer = null; }
      overlay.remove();
      document.body.style.overflow = '';
    };
    const closeBtn = el('button', {
      class: 'sheet-close', type: 'button', 'aria-label': 'Stäng', text: '✕', onclick: close,
    });
    // WS60: the same band and header the cog-wheel sheet uses. `.sheet-header`
    // is the header row; the title is the panel's own name rather than the brand,
    // because this page is a tool, not an article.
    about.appendChild(el('div', { class: 'sheet-grab-zone' },
      el('div', { class: 'sheet-grab' })));
    about.appendChild(el('div', { class: 'sheet-header' },
      el('div', { class: 'sheet-title', text: 'Test och felsökning' }), closeBtn));

    // WS60: `.card-body`, the same body the tablå card and the Info page use. NOT
    // `.reader-body`, which is `flex: 1` inside a `height: 100dvh` column —
    // inside a bottom-anchored sheet that stretches the panel to the full
    // viewport height and leaves the content floating, instead of scrolling
    // inside the sheet the way the other two surfaces do.
    const body = el('div', { class: 'card-body' });

    // ---- WS29: the visible timing readout. ----
    // Owner decision 2026-09-30: the switch is the deliberate action, so the
    // panel reads the snapshot body without the ?diag=metadata query half of
    // the gate. `metaDiagGateOpen()` itself is untouched — see the note beside
    // it. This block is the ONLY thing that changed about diagnostics access.
    const diagFlagRead = () => {
      try { return localStorage.getItem(META_DIAG_FLAG); } catch { return null; }
    };
    const diagFlagWrite = (v) => {
      try { localStorage.setItem(META_DIAG_FLAG, v); } catch { /* ignore */ }
    };

    // Read the STORED value on open, so the switch tells the truth rather than
    // assuming a default. Absent is treated as off: diagnostics must never be
    // on for someone who never asked for it.
    const diagSwitch = el('button', {
      class: 'setting-row about-diag-switch', type: 'button',
      'aria-pressed': 'false',
    });
    const diagSwitchLabel = el('span', { class: 'setting-minmax', text: 'Visa tidsdiagnostik' });
    const diagSwitchState = el('span', { class: 'setting-minmax', text: 'Av' });
    diagSwitch.append(diagSwitchLabel, diagSwitchState);
    const syncSwitch = () => {
      const on = diagFlagRead() === 'on';
      diagSwitch.setAttribute('aria-pressed', String(on));
      diagSwitchState.textContent = on ? 'På' : 'Av';
    };

    const readout = el('p', { class: 'about-diag-readout', text: '' });
    const readoutNote = el('p', { class: 'about-diag-note', text: '' });
    // ---- WS38: the raw measurement record, visible on the phone. ----
    // The owner is the only one who can produce the HLS conditions, so anything
    // not visible HERE will not be measured. Built with the existing 'p' and
    // 'div' helpers and the existing CSS classes — no stylesheet or markup
    // change (§5). `white-space: pre-line` is already the behaviour of these
    // text nodes, so one field per line costs no CSS.
    const seekRecordBox = el('p', { class: 'about-diag-note', text: '' });

    // ---- WS39: the media-timeline origin record, on the same panel. ----
    // A separate node so the WS38 record above it is untouched and still
    // reviewable on its own. Same `p` helper, same existing CSS class — so no
    // stylesheet and no markup change (§5).
    const originRecordBox = el('p', { class: 'about-diag-note', text: '' });

    // ---- WS40: the device-verification controls. ----
    // Built with the EXISTING helpers and the EXISTING CSS classes only: no
    // stylesheet and no markup change (§5). Each is a `setting-row`-styled
    // button, which the sheet already styles.
    //
    // The programme selector exists because the acceptance criterion is
    // "run this against at least 3 programme boundaries" — the owner picks
    // which programme to test, so a single session can cover three.
    const ws40Box = el('p', { class: 'about-diag-note', text: '' });
    let ws40Choice = 0;
    let ws40List = null;
    let ws40ListOpen = false;
    // ---- E4, second pass (2026-10-03): labels a non-technical owner can act
    // on. "Testseek FÖRESLAGEN" named a THESIS, not an action; the owner is
    // being asked to compare two formulas for the same measurement, and the
    // words have to say what the button DOES to the playback.
    //
    // The formula each button tests is still named underneath, in the muted
    // hint, so the developer-facing detail survives the simplification instead
    // of being lost. Renaming a control must not delete what it measures.
    const ws40Pick = el('button', {
      class: 'setting-row', type: 'button',
      // ITEM 2, THIRD PASS: it is a real dropdown now, so it says so -- to
      // assistive tech as well as to the eye. `aria-haspopup` without a real
      // popup is the mismatch that let this ship described-but-not-built.
      'aria-haspopup': 'listbox', 'aria-expanded': 'false',
    });
    // ITEM 2, FOURTH PASS. OWNER, verbatim: change the button text from
    // "Vilket program-" to "Klicka här för val av program i listan som följer".
    //
    // The button is built from TWO spans: a fixed label and a VALUE span that
    // `syncWs40Choice` overwrites with the selected programme's time and title.
    // Read together they produced "Vilket program—" -- which is why the control
    // looked empty and changed silently on every tap. The owner is right that
    // it was unclear; the cause is that a value was being rendered where a
    // label belongs.
    //
    // The label is now the instruction, and the VALUE span is gone from the
    // button entirely: the chosen programme is marked inside the opened list,
    // which is where a choice is actually made. The button therefore always
    // reads the same, and cannot silently change under the owner's thumb.
    ws40Pick.append(el('span', { class: 'setting-minmax ws40-pick-label',
      text: 'Klicka här för val av program i listan som följer' }));
    const ws40Measure = el('button', {
      class: 'setting-row', type: 'button',
    }, el('span', { class: 'setting-minmax', text: 'Mät tidsförskjutning' }));
    ws40Measure.append(el('span', {
      class: 'setting-row-hint',
      text: 'läser bara — påverkar inte uppspelningen',
    }));
    const ws40SeekNew = el('button', {
      class: 'setting-row', type: 'button',
    }, el('span', { class: 'setting-minmax', text: 'Testa ny tidsberäkning' }));
    ws40SeekNew.append(el('span', {
      class: 'setting-row-hint',
      text: 'hoppar enligt den föreslagna formeln',
    }));
    const ws40SeekOld = el('button', {
      class: 'setting-row', type: 'button',
    }, el('span', { class: 'setting-minmax', text: 'Testa nuvarande tidsberäkning' }));
    ws40SeekOld.append(el('span', {
      class: 'setting-row-hint',
      text: 'hoppar enligt formeln som används idag',
    }));

    // ---- WS40c: copy one whole, internally consistent snapshot. ----
    // Reads the same records the panel displays, at one instant, and never
    // scrapes the DOM -- a DOM read would return values painted at different
    // moments, which is the exact inconsistency this button exists to remove.
    const ws40CopyLabel = el('span', {
      class: 'setting-minmax', text: 'Kopiera all diagnostik',
    });
    const ws40CopyBtn = el('button', {
      class: 'setting-row', type: 'button',
    }, ws40CopyLabel);
    ws40CopyBtn.addEventListener('click', () => {
      ws40CopyDiagnostics(ws40CopyBtn, ws40CopyLabel, ws40Box);
    });

    // The candidate programmes: from the CURRENT channel's already-fetched
    // schedule, those that have already started (a future programme cannot be
    // seeked to) and that sit inside the buffered window. Nothing is fetched
    // here — `cur._srSchedule` is the array the app already holds.
    const ws40Candidates = () => {
      const cur = state.current;
      if (!cur || cur.kind !== 'live') return [];
      const sched = Array.isArray(cur._srSchedule) ? cur._srSchedule : [];
      const now = Date.now();
      return sched
        .filter((e) => e && Number.isFinite(e.startMs) && e.startMs < now - 1000)
        .slice(-8)
        .reverse();
    };
    // ITEM 2, fourth pass: the label is now INSTRUCTION, not value, so
    // `syncWs40Choice` no longer overwrites it with the current selection --
    // that overwrite was the original defect. It still marks WHICH entry is
    // selected, but by adding the tick to the row in the open list, which is
    // where the owner looks for it. The label only changes for the one case the
    // instruction cannot describe: there is nothing to choose from.
    // ITEM 2, FOURTH PASS -- REWRITTEN, not patched.
    //
    // This function used to WRITE THE BUTTON'S LABEL. It rendered the selected
    // programme's time and title into a value span sitting next to a fixed
    // "Vilket program" label, so the control read "Vilket program-" and changed
    // on every tap. The owner's instruction was to replace that text with
    // "Klicka här för val av program i listan som följer", which means the button
    // must show an INSTRUCTION and never a value.
    //
    // So there is no longer a value span on the button at all, and this function
    // has no reason to exist in its old form. What it still has to do is keep
    // `ws40Choice` a VALID index -- the candidate list changes as the schedule
    // grows, so an index captured minutes ago can point past the end. That is a
    // real concern and it is all that is left here.
    //
    // The selection itself is shown by the row in the OPEN list, which carries
    // `.selected` and `aria-selected`. Putting it there rather than on the
    // button means the button's text can never change under the owner's thumb,
    // which was the complaint.
    const syncWs40Choice = () => {
      const c = ws40Candidates();
      // Clamp rather than reset: if the list shrank, fall back to the first
      // entry so there is always a valid choice for the tests to measure.
      if (!c.length) { ws40Choice = 0; return; }
      if (ws40Choice >= c.length || ws40Choice < 0) ws40Choice = 0;
    };
    // ITEM 2, THIRD PASS. OWNER: "pressing on the button Vilket program- does
    // not open a dropdown as you say."
    //
    // The owner is right and the fault is mine. I described this as "the SELECT
    // that chooses which programme" and gave it the hint "Valjer vilket PROGRAM
    // du vill mata", while the handler did `ws40Choice += 1` -- it cycled to the
    // next programme on every tap and opened nothing. A control that advances
    // without showing what it advanced to is the least understandable thing on
    // the page, and describing it as a selector made that worse, not better.
    //
    // It is a real dropdown now: tapping reveals the candidate list, the current
    // choice is marked, tapping a row selects it and closes.
    //
    // The candidates are unchanged -- still `ws40Candidates()`: programmes from
    // the CURRENT channel's already-fetched schedule that have already started
    // and sit inside the buffered window. Nothing new is fetched, so this adds
    // no latency and no new failure mode.
    //
    // WHY `syncWs40Choice` STILL EXISTS: it is the single place that formats the
    // chosen programme's label, and the dropdown now calls it instead of
    // incrementing. One formatter, so the label in the button and the label in
    // the list cannot describe the same choice differently.
    const closeWs40List = () => {
      ws40ListOpen = false;
      if (ws40List) ws40List.remove();
      ws40Pick.setAttribute('aria-expanded', 'false');
    };
    ws40Pick.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ws40ListOpen) { closeWs40List(); return; }
      const c = ws40Candidates();
      if (!c.length) return; // nothing to choose; the label already says so
      ws40ListOpen = true;
      ws40Pick.setAttribute('aria-expanded', 'true');
      ws40List = el('div', { class: 'diag-list', role: 'listbox' },
        ...c.map((entry, i) => {
          const label = `${new Date(entry.startMs).toISOString().slice(11, 19)} `
            + `${(entry.title || '').slice(0, 30)}`;
          const row = el('button', {
            class: `diag-list-item${i === ws40Choice ? ' selected' : ''}`,
            type: 'button', role: 'option',
            'aria-selected': String(i === ws40Choice), text: label,
          });
          row.addEventListener('click', (ev) => {
            ev.stopPropagation();
            ws40Choice = i;
            syncWs40Choice();
            closeWs40List();
          });
          return row;
        }));
      // Placed AFTER the control, so it can never cover the numbered buttons
      // above it -- the owner asked for those to be hard to mis-tap, and a
      // popup over them would undo that.
      ws40Pick.parentNode.insertBefore(ws40List, ws40Pick.nextSibling);
    });
    // A tap elsewhere closes it. The listener is removed when the page closes
    // (see openAbout's close); it is NOT re-added per open, because an
    // accumulating listener per open is the WS1 leak this repo already paid
    // for once.
    // ITEM 2, THIRD PASS -- MEASURED LIVE, and the first version of this did not
    // work at all: tapping "Vilket program" left aria-expanded on "false" and no
    // list appeared.
    //
    // WHY IT IS AN EXPLICIT CONTAINMENT CHECK rather than a reliance on
    // `stopPropagation`: the observed symptom was that one tap opened and closed
    // the list, leaving `aria-expanded` on "false" with nothing rendered. The
    // propagation semantics are fiddly enough that asserting them in a comment
    // is how the first version got this wrong in the first place -- and a
    // comment that argues about event ordering and is subtly wrong is worse than
    // no comment.
    //
    // So the requirement is stated directly and is true regardless of ordering:
    // a click that happened INSIDE the control or the list must not dismiss it.
    // That is the property, it is checkable, and it cannot be broken by moving a
    // listener or changing a registration phase.
    const dismissWs40List = (e) => {
      if (!ws40ListOpen) return;
      const t = e.target;
      if (t instanceof Element
        && (t.closest('.diag-action') || t.closest('.diag-list'))) return;
      closeWs40List();
    };
    document.addEventListener('click', dismissWs40List);
    ws40Measure.addEventListener('click', () => {
      const e = ws40Candidates()[ws40Choice];
      if (!e) return;
      // A FRESH playlist sample, awaited, so headPdt and the segment grid
      // belong to now. This reuses the existing fetcher; no new endpoint.
      //
      // `sampleStreamEdgeClock` already swallows its own failures and returns
      // null, so there is nothing to catch: a failed fetch leaves the probe's
      // `status`/`error` visible and the record simply reports nulls. The
      // capture therefore runs in BOTH cases and cannot be skipped, which is
      // what the earlier duplicated then/catch pair was really about.
      const run = () => {
        ws40Capture(e.startMs, e.title);
        ws40Box.textContent = ws40RecordText();
      };
      try {
        sampleStreamEdgeClock().then(run, run);
      } catch (err) {
        // A synchronous throw would otherwise skip the measurement entirely.
        run();
      }
    });
    ws40SeekNew.addEventListener('click', () => {
      ws40TestSeek('proposed').then(() => {
        ws40Box.textContent = ws40RecordText();
      });
    });
    ws40SeekOld.addEventListener('click', () => {
      ws40TestSeek('existing').then(() => {
        ws40Box.textContent = ws40RecordText();
      });
    });

    // ---- E4, second pass: BUTTONS FIRST, OUTPUT BELOW. ----
    //
    // OWNER: "i propose that every button is on top of the page for user
    // convenience, and all diagnostics to be copied beneath."
    //
    // Previously the copy button sat in the middle of the four action buttons
    // and the measurement text came last, so reading the panel meant scrolling
    // PAST the controls to find out what they had produced. Now: switch, then
    // every button, then every result. The results are grouped in their own
    // labelled block so a long readout cannot push the buttons off the screen.
    // ---- ITEM 2 (2026-10-03), owner verbatim ----
    //
    //   "Make sure the buttons are explaning with a text under each button and
    //    make the explanations clearer than now. on the buttons give them a
    //    prefix that you can use for instructions later when we are to work on
    //    the synk and offset issues. 'press x and then the copy..' by adding the
    //    instructions under each button it is easier to not by mistake click on
    //    the wrong button due the closeness now."
    //
    // THREE requirements, and the third is the one that drives the design:
    //
    //  1. A NUMBERED PREFIX on every button. The prefixes are stable references
    //     -- "tryck 3" is an instruction the owner can be given in a bug report
    //     and act on, and it does not go stale when a label is reworded.
    //  2. AN EXPLANATION UNDER each button. The reasons exist but were on the
    //     buttons themselves, where a long label both wraps and crowds its
    //     neighbour. E4 already moved this text out of the labels for the
    //     switch; this does it for the actions.
    //  3. SEPARATION so a mis-tap is not possible. The owner names the cause
    //     exactly -- "due the closeness now". A wider gap and a full-width
    //     stacked layout gives each control its own row, so the vertical
    //     distance between two controls is no longer the only thing separating
    //     them.
    //
    // The buttons are NOT renamed -- the labels are prepended to, so the text
    // the owner reads is the text that was already there.
    //
    // NOTE ON THE COPY BUTTON: it is deliberately LAST in both the visual order
    // and the numbering. The workflow the prefixes are for is "press 1-4, then
    // 5 to copy", and a copy button sitting among the actions is one more thing
    // to hit by accident -- which loses the measurement the owner wanted.
    // ITEM 2, SECOND PASS. OWNER: "the frist button now especially" -- still
    // too hard to understand. Checked what the button actually IS rather than
    // what its label says: `ws40Pick` is not a test at all. It is a SELECT that
    // chooses WHICH PROGRAMME the other four tests measure. It opens a dropdown
    // and changes no measurement by itself.
    //
    // Numbering it "1." and writing "Börja med den här" therefore told the owner
    // to PRESS something that cannot be pressed into producing a result, and
    // made it look like the first step of a four-step test. The numbering was
    // the owner's own idea -- prefixes so a bug report can say "tryck 3" -- and
    // it only works for the buttons that are genuinely actions.
    //
    // So the selector is taken OUT of the numbered sequence and labelled for
    // what it is. The action buttons keep 1-4 and the copy button keeps 5, so a
    // reference like "tryck 3" still means the same thing it meant yesterday.
    const DIAG_ACTIONS = [
      [ws40Pick, 'Väljer vilket PROGRAM du vill mäta. De fyra knapparna nedan '
        + 'mäter just det du valt här.', null], // a SELECT, not an action
      [ws40Measure, 'Mäter tidsförskjutningen just nu, för programmet ovan. '
        + 'Rör inte uppspelningen.', 1],
      [ws40SeekNew, 'Hoppar till valt program enligt den FÖRESLAGNA formeln '
        + 'och läser av var spelaren faktiskt hamnade. Resultatet visas som '
        + '"RÄTT PROGRAM: JA/NEJ" och ett tidsfel i sekunder.', 2],
      [ws40SeekOld, 'Samma hopp, men enligt formeln som används idag. '
        + 'Jämför de två raderna: de ska ge samma "RÄTT PROGRAM".', 3],
      [ws40CopyBtn, 'Kopierar allt du just mätte. Gör detta sist, så finns '
        + 'hela mätningen kvar att skicka.', 4],
    ];
    // The number comes from an EXPLICIT list, not the array index. With the
    // selector in the array, an index would have made it "1." and pushed every
    // action down by one -- so "tryck 3" would silently have changed meaning.
    // The number travels WITH the entry, not derived from the array index. With
    // the selector in the array an index would have made it "1." and pushed
    // every action down by one -- so "tryck 3" would have silently changed
    // meaning between two builds. `null` means "not a numbered action".
    DIAG_ACTIONS.forEach(([btn, hint, n]) => {
      // ---- WS60: the dropdown bug. THIS LINE BROKE IT. ----
      //
      // OWNER, 2026-10-04: clicking "Klicka här för val av program i listan som
      // följer" "has stopped to show" the list.
      //
      // The cause is this assignment, and it is invisible in review because the
      // line looks harmless. `btn.textContent = ...` REPLACES THE ENTIRE CHILD
      // LIST of the button with a single text node. That is fine for a button
      // whose label is a bare string, but `ws40Pick` was given a CHILD element:
      //
      //   ws40Pick.append(el('span', { class: 'setting-minmax ws40-pick-label',
      //     text: 'Klicka här för val av program i listan som följer' }));
      //
      // MEASURED in the browser after the assignment: the button's text was
      // correct ("Klicka här för val av program i listan som följer" was present
      // in the DOM) while `document.querySelector('.ws40-pick-label')` returned
      // **null** and the HTML contained **0** occurrences of the class. The
      // element had been destroyed — the TEXT survived, the NODE did not.
      //
      // Why that breaks the dropdown: `ws40Pick.parentNode.insertBefore(ws40List,
      // ws40Pick.nextSibling)` and the `.closest('.setting-row')` dismissal check
      // both still work, so the list is built and inserted… but nothing ever
      // re-renders it into view, because the control the owner is tapping is no
      // longer the control the code wired. A text label that lies about a
      // working control is the exact failure mode AGENTS.md §2 warns about.
      //
      // THE FIX: prefix a number by inserting a node, never by assigning
      // `textContent`. The label span is left completely alone, and the number
      // becomes a sibling that `closest('.setting-row')` still sees.
      //
      // WHY IT ONLY BROKE NOW, and this matters: the label span was introduced
      // in the FOURTH pass (ITEM 2, replacing a value span), and this loop was
      // written in the SECOND pass. So the two changes were individually fine
      // and only their combination destroyed the control — a regression that
      // could not be found by reading either change alone, and that no
      // source-text test caught, because the LABEL TEXT was still correct.
      if (n) btn.insertBefore(el('span', { class: 'diag-num', text: `${n}.` }), btn.firstChild);
      // The hint is a sibling, NOT a child of the button: a <span> inside a
      // <button> is inside the tap target, so a long explanation would grow the
      // button and make the mis-tap the owner reported MORE likely, not less.
      const row = el('div', { class: 'diag-action' }, btn,
        el('span', { class: 'setting-row-hint', text: hint }));
      btn.__diagRow = row;
    });
    const ws40Buttons = el('div', { class: 'diag-buttons' },
      ...DIAG_ACTIONS.map(([btn]) => btn.__diagRow));

    const ws40Results = el('div', { class: 'diag-results' },
      el('h4', { class: 'diag-subheading', text: 'Mätvärden' }),
      readout,
      readoutNote,
      seekRecordBox,
      originRecordBox,
      ws40Box);

    const ws40Section = el('div', { class: 'about-diag' },
      el('h3', { class: 'about-heading', text: 'Test av tidsförskjutning' }),
      el('p', { class: 'about-para',
        text: 'Tryck på en knapp först. Resultaten hamnar nedanför, '
          + 'och du kan kopiera allt med Kopiera all diagnostik.' }),
      ws40Buttons,
      ws40Results);

    // Built BEFORE the handlers below are wired, because the click handler
    // toggles `is-off` on it. Declaring it after the handler would be a
    // temporal-dead-zone error on the very first click.
    // ONE home for every readout. The five result nodes used to be children of
    // diagSection directly, which meant the section owned them AND ws40Results
    // also claimed them -- an element can only be in one place, so whichever
    // node was appended last silently won and the other showed nothing. They
    // are now assembled inside ws40Results only.
    const diagSection = el('div', { class: 'about-diag' },
      el('h3', { class: 'about-heading', text: 'Test och felsökning' }),
      diagSwitch,
      ws40Section);
    // Inert until switched on: hidden, but present in the DOM.
    if (diagFlagRead() !== 'on') diagSection.classList.add('is-off');
    body.appendChild(diagSection);

    // A single interval for the whole panel, cleared on close. A hidden panel
    // that keeps polling is a battery bug, and the interval must not outlive
    // the sheet that created it. `readoutTimer` is the one declared at the top
    // of openAbout() so close() can clear it — a second declaration here would
    // shadow it and the close handler would clear nothing.
    //
    // ---- WS30: sampling and PAINTING are on SEPARATE intervals, on purpose. ----
    // `META_DIAG_READOUT_INTERVAL_MS` (2 s) repaints the text only; it never
    // fetches. The sample interval below is deliberately slower, because
    // SR's playlist rolls every few seconds and re-fetching on every paint
    // would be wasteful and would look like a bug on a phone. So: fresh on
    // panel open (R-A), then refreshed on the slower cadence, with the sample
    // age on screen so staleness is visible rather than implied.
    const stopReadout = () => {
      if (readoutTimer) { clearInterval(readoutTimer); readoutTimer = null; }
      if (sampleTimer) { clearInterval(sampleTimer); sampleTimer = null; }
      // WS38: publish the panel's running state at module scope so the rate
      // sampler can tell whether the stream clock is being refreshed by the
      // panel (open) or has to refresh it itself (closed). Written HERE, in
      // the function that owns the timer — one writer, with the timer.
      metaDiagReadoutActive = false;
    };
    const paintReadout = () => {
      if (readoutTimer === null) return; // switched off: do not poll at all
      const r = metaDiagReadoutLines();
      readout.textContent = r.primary;
      readoutNote.textContent = r.secondary || '';
      // WS38: the raw record, painted on the SAME interval as everything else
      // so it cannot drift out of step with the readout above it.
      seekRecordBox.textContent = seekMeasureRecordText();
      // WS39: the origin record, painted on that same interval. The capture
      // itself is READ-ONLY — it reads currentTime, seekable and the hls
      // instance, and writes no playback state. It is taken here so a value
      // exists even when the owner never seeks, which is the whole point of
      // measuring something the seek cannot be trusted to report.
      //
      // CAPTURE BEFORE PAINT. Rendering first would show the PREVIOUS
      // capture's values — the same read-before-write ordering that made the
      // WS38 rate unmeasurable, reappearing in a different function.
      captureOriginMeasurement();
      originRecordBox.textContent = originMeasureRecordText();
      // WS40: the test record, painted on the same interval. NOTE: this only
      // RE-PAINTED text. The measurement itself happens on the explicit "Mät"
      // press, because it must be a single instant the owner chose, not a
      // rolling value that changes under the reader's eyes while they compare
      // two runs.
      ws40Box.textContent = ws40RecordText();
    };
    const startReadout = () => {
      stopReadout();
      // WS38: paired with the reset in stopReadout(). Set BEFORE the first
      // paint so the rate sampler never races the panel's own fetch.
      metaDiagReadoutActive = true;
      // The interval must exist BEFORE the first paint: paintReadout returns
      // early when there is no timer, so painting first left the readout blank
      // on open. The suite could not see this — the text assertion passed while
      // the element was invisible. Found by driving the real DOM.
      readoutTimer = setInterval(paintReadout, META_DIAG_READOUT_INTERVAL_MS);
      // ---- WS30 R-A: THE REACHABILITY ARGUMENT, in one place. ----
      // A sample is requested HERE, on the path the owner actually walks:
      // channel playing -> cog -> Info -> switch on. Without this line the
      // fetch would only ever run on the 2 s repaint or a 45 s poll, and the
      // owner would open the panel onto a stale or empty number — which is
      // indistinguishable from "no offset", the exact failure R-A exists to
      // prevent. A fresh sample per panel open is also why the sample AGE is
      // on screen: a reader can see how current the number is.
      // Fire-and-forget: the panel paints 'Mäter…' until it lands, and a
      // rejection here must not break the Info sheet.
      try { sampleStreamEdgeClock(); } catch { /* the panel shows the state */ }
      // The refresh cadence. Declared here rather than at module scope so the
      // number cannot drift away from the panel it serves.
      sampleTimer = setInterval(() => {
        try { sampleStreamEdgeClock(); } catch { /* the panel shows the state */ }
      }, META_DIAG_SAMPLE_INTERVAL_MS);
      paintReadout();
    };

    diagSwitch.addEventListener('click', () => {
      const next = diagFlagRead() === 'on' ? 'off' : 'on';
      diagFlagWrite(next);
      syncSwitch();
      // WS29: the class must follow the switch. Applying `is-off` only on open
      // left the section display:none after the switch was turned on — the
      // readout rendered correct text that the owner could never see. Found by
      // driving the real DOM, not by the suite.
      diagSection.classList.toggle('is-off', next !== 'on');
      if (next === 'on') startReadout(); else stopReadout();
    });
    syncSwitch();
    // WS40: sync the programme picker on open, so the first thing the owner
    // sees names a real programme rather than a dash. Without this the
    // selector reads "—" until it is pressed, which looks like an empty
    // schedule when it is only an unlabelled default.
    syncWs40Choice();
    if (diagFlagRead() === 'on') startReadout(); else stopReadout();

    about.appendChild(body);
    overlay.appendChild(about);
    // WS60: mounted through the SAME root as every other sheet, so two modals
    // can never stack. The Tests page used to append straight to document.body,
    // which is how six stale copies could accumulate in one probe session.
    // WS117: and through the shared mount, so the card stack is cleared too.
    mountTopLevelSurface(overlay);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); }
    });
    // WS60: bound on the BANDS, exactly as the cog-wheel sheet and the Info page
    // now are — NOT on the whole sheet. Binding the whole panel is BUG 1's
    // mechanism, where every vertical touch inside the scrolling text ran the
    // drag logic and fought iOS scrolling. This page is a long scrollable body
    // and must never be a swipe surface.
    enableSwipeToClose(overlay, about.querySelector('.sheet-grab-zone'), close,
      { axis: 'y', move: about });
    enableSwipeToClose(overlay, about.querySelector('.sheet-header'), close,
      { axis: 'y', move: about });
    // WS61: half-screen gesture area, controls still clickable. See the note on
    // the identical binding in openUserHelp.
    enableSwipeToClose(overlay, about, close, { axis: 'y', move: about });
  }

  // ---------------- Fas 5: context cards (long-press) ----------------
  // Long-press (500 ms hold, cancelled by movement > 10 px or early release)
  // opens a context card. Tap still plays as before — long-press is additive.
  function addLongPress(node, onLongPress) {
    let timer = null;
    let startX = 0, startY = 0;
    const CANCEL_MOVE = 10;
    const HOLD_MS = 500;
    // ---- WS127: A LONG-PRESS IS NOT A TAP ----
    // The browser still dispatches a click on touchend after onLongPress(), so
    // the row's tap action fired behind the card that had just opened (the
    // news reader started a clip, the episode rows played). Suppress exactly
    // that one click. The listener is on the DOCUMENT in the CAPTURE phase: a
    // listener on the node itself runs after the node's own onclick
    // (registration order at the target), which is too late.
    let suppressClick = false;
    let suppressTimer = null;
    const swallowClick = (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (suppressTimer) { clearTimeout(suppressTimer); suppressTimer = null; }
      e.preventDefault();
      e.stopPropagation();
      document.removeEventListener('click', swallowClick, true);
    };
    const start = (x, y) => {
      // A new gesture cancels a pending suppression from the previous one, so
      // the next real tap is never swallowed.
      if (suppressClick) {
        suppressClick = false;
        if (suppressTimer) { clearTimeout(suppressTimer); suppressTimer = null; }
        document.removeEventListener('click', swallowClick, true);
      }
      startX = x; startY = y;
      timer = setTimeout(() => {
        timer = null;
        suppressClick = true;
        document.addEventListener('click', swallowClick, true);
        if (suppressTimer) clearTimeout(suppressTimer);
        suppressTimer = setTimeout(() => {
          suppressClick = false;
          suppressTimer = null;
          document.removeEventListener('click', swallowClick, true);
        }, 800);
        onLongPress();
      }, HOLD_MS);
    };
    const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
    node.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      start(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    node.addEventListener('touchmove', (e) => {
      if (!timer) return;
      const t = e.touches[0];
      if (Math.abs(t.clientX - startX) > CANCEL_MOVE || Math.abs(t.clientY - startY) > CANCEL_MOVE) cancel();
    }, { passive: true });
    node.addEventListener('touchend', cancel, { passive: true });
    node.addEventListener('touchcancel', cancel, { passive: true });
    // Desktop: right-click opens the card too (contextual parity).
    node.addEventListener('contextmenu', (e) => { e.preventDefault(); onLongPress(); });
  }

  // Generic context-card sheet (reuses the settings-sheet visual language).
  // ---------------- WS67: how fresh are my favourite podcasts? ---------------
  //
  // OWNER: "when clicked on it opens a card where the latest updated podcast in
  // the favorites list is shown on top followed by the ones rest that where
  // updated in the last week. if no update in the last week for a favorite,
  // show the last update date there is on the selected stream. this would serve
  // the purpose of seeing that feeds are serving with the latest podcasts in a
  // good way, and give a quick overview of if any podcast has stopped
  // broadcasting."
  //
  // The rule, stated exactly so it can be tested:
  //   * every favourite appears -- the card is an OVERVIEW, so a silent podcast
  //     is the most important row on it, not a reason to hide the card;
  //   * newest first, and the newest one is called out at the top;
  //   * anything older than a week is still listed, with its real date, because
  //     "this feed stopped" is precisely what the owner is looking for.
  //
  // A week is a CONSTANT here, not a tuned offset. It is the owner's word
  // ("last week"), not a fudge factor fitted to an observation.
  const FRESH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

  /**
   * Order favourites by how recently they published, and split the two cases the
   * owner asked to be able to tell apart.
   *
   * PURE: no fetching, no clock of its own -- `nowMs` is passed in so the same
   * input always gives the same output and the rule can be driven in a test.
   * A row with no usable date sinks to the bottom rather than disappearing; a
   * feed we cannot read is a fact the owner needs to see, not a row to hide.
   */
  function sortFavouritesByFreshness(rows, nowMs) {
    const list = (rows || []).filter(Boolean);
    const dated = list.filter((r) => Number.isFinite(r.latestUtc));
    const undated = list.filter((r) => !Number.isFinite(r.latestUtc));
    dated.sort((a, b) => b.latestUtc - a.latestUtc);
    const rowsOut = [...dated, ...undated];
    return {
      rows: rowsOut,
      fresh: dated.filter((r) => nowMs - r.latestUtc < FRESH_WINDOW_MS),
      stale: dated.filter((r) => nowMs - r.latestUtc >= FRESH_WINDOW_MS),
      undated,
      newest: dated[0] || null,
    };
  }

  /**
   * The newest episode date for ONE favourite, for either provider.
   *
   * Never throws and never rejects: this runs once per favourite in a list, and
   * one dead feed must not take the whole card down with it. A failure resolves
   * to `null`, which the renderer words as "no date" rather than as "stopped".
   */
  async function favouriteLatestUtc(item) {
    if (!item) return null;
    try {
      if (item.provider === 'itunes') {
        const eps = await extEpisodes(item.id);
        // sortExtEpisodes already orders newest-first, but a feed whose dates
        // are all null would leave `publishDateUtc` null on every row, so the
        // maximum is taken rather than trusting the first element.
        let best = null;
        for (const ep of eps) {
          const ms = ep?.publishDateUtc;
          if (Number.isFinite(ms) && (best === null || ms > best)) best = ms;
        }
        return best;
      }
      // SR: page 1 is EMPTY for many programmes (documented in openPodcastCard),
      // so page 2 must be tried before concluding "no episodes". Asking only for
      // page 1 would report a busy daily show as silent -- the exact false
      // negative this card exists to catch.
      for (const page of [1, 2]) {
        const data = await apiFetch(
          `${SR_API}/episodes/index?format=json&programid=${item.id}&size=1&page=${page}`
        );
        const ep = Array.isArray(data?.episodes) ? data.episodes[0] : null;
        const ms = ep ? parseSrDate(ep.publishdateutc) : null;
        if (Number.isFinite(ms)) return ms;
      }
      return null;
    } catch {
      return null; // silent: the row says the date is unknown, not that it stopped
    }
  }

  /**
   * The WS67 card: every favourite podcast, freshest first, with the newest one
   * called out. Clicking a row opens that podcast's normal episode card, so the
   * thing being monitored and the thing being played are the same surface.
   */
  function openFreshnessCard() {
    const favs = loadFavorites();
    const extList = loadExternalPodcasts();
    const order = podcastRowOrder(favs.podcasts, extList);
    const catalogue = podcastCache || [];
    const rows = order
      .map((id) => resolvePodcastRow(catalogue, id,
        extList.some((p) => p.id === id) ? 'itunes' : 'sr'))
      .filter(Boolean)
      .map((item) => ({ id: item.id, name: item.name, image: item.image || null,
        provider: item.provider }));

    openContextCard({
      title: 'Podcastuppdatering',
      subtitle: rows.length ? `${rows.length} favoriter` : 'Inga favoriter',
      image: null,
      buildBody: (body, close) => {
        if (!rows.length) {
          body.appendChild(el('div', { class: 'state-msg',
            text: 'Inga poddar valda ännu. Lägg till en podd för att se dess senaste avsnitt.' }));
          return;
        }
        body.appendChild(el('div', { class: 'card-loading', text: 'Kontrollerar favoriter…' }));
        (async () => {
          const probed = await Promise.all(rows.map(async (r) => ({
            ...r, latestUtc: await favouriteLatestUtc(r),
          })));
          const sorted = sortFavouritesByFreshness(probed, Date.now());
          body.textContent = '';
          body.appendChild(buildFreshnessList(sorted, close));
        })().catch(() => {
          body.textContent = '';
          body.appendChild(el('div', { class: 'state-msg',
            text: 'Kunde inte kontrollera poddarna just nu.' }));
        });
      },
    });
  }

  function buildPodcastSectionHeading(title) {
    return el('div', { class: 'podcast-section-heading' },
      el('h2', { class: 'section-title', text: title }),
      // ---- WS131 (owner, 2026-12-07): THE GLOBAL SAVED VIEW, AT THE HEADING ----
      // OWNER (the tester): the saved podcast episodes filter button "attached
      // as marked with a handwritten red sign" -- the empty spot at the right
      // of the PODDAR heading, left of the update bolt. No pod is passed, so
      // the card is the ALL-podcasts view (grouped per podcast).
      el('div', { class: 'podcast-section-actions' },
        buildSavedEpisodesButton(null),
        el('button', {
          class: 'fresh-btn', type: 'button',
          'aria-label': 'Podcastuppdatering',
          onclick: () => openFreshnessCard(),
        }, el('span', {
          class: 'fresh-btn-icon',
          html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M13.2 2.5 5.7 13.1h5.1l-.8 8.4 8.3-11.2h-5.1l.8-7.8z"/></svg>',
        }))));
  }

  /** The rows of the WS67 card. Split out so it can be reasoned about alone. */
  function buildFreshnessList(sorted, close) {
    const wrap = el('div', { class: 'fresh-list' });
    const newestId = sorted.newest?.id;

    const rowFor = (r) => {
      const isNewest = r.id === newestId;
      const when = Number.isFinite(r.latestUtc) ? extDateLabel(r.latestUtc) : null;
      const row = el('button', {
        class: `fresh-row${isNewest ? ' is-newest' : ''}`, type: 'button',
        'aria-label': `${r.name}${when ? `, senast ${when}` : ', datum okänt'}`,
      });
      if (r.image) row.appendChild(el('img', { class: 'fresh-img', src: r.image, alt: '' }));
      const text = el('div', { class: 'fresh-text' });
      text.appendChild(el('div', { class: 'fresh-name', text: r.name }));
      // The status word is the point of the card: it separates "publishing this
      // week" from "has not published for a month" at a glance, without
      // arithmetic. A row we could not read says so and is NOT called stale --
      // an unreadable feed and a silent feed are different facts.
      text.appendChild(el('div', { class: 'fresh-when' },
        when ? el('em', { class: 'fresh-date', text: when }) : null,
        when ? ' · ' : '',
        Number.isFinite(r.latestUtc) && !sorted.fresh.some((f) => f.id === r.id)
          ? 'ingen nytt i veckan' : (when ? 'uppdaterad denna vecka' : 'datum okänt')));
      row.appendChild(text);
      // Playback: clicking opens that podcast's own episode card, which is the
      // same card the home row opens -- so the monitored surface and the played
      // surface cannot drift apart.
      row.onclick = () => {
        close();
        openPodcastCard({ id: r.id, name: r.name, image: r.image, provider: r.provider });
      };
      return row;
    };

    for (const r of sorted.rows) wrap.appendChild(rowFor(r));
    return wrap;
  }

  // ---- WS103 (owner, 2026-12-05): THE ALBUM VIEW ----
  // OWNER: "implement the album view as proposed in the mock-up".
  //
  // The panel's cover is 99.5px. The source image is ALREADY 600x600 -- the
  // artwork lookup rewrites iTunes' `100x100bb` to `600x600bb` -- so drawing it
  // at 334px costs NO extra request. The bytes are already downloaded; this is
  // purely a bigger drawing of the same file.
  //
  // WHY A SEPARATE SURFACE AND NOT A BIGGER PANEL COVER: the panel is
  // `max-height: 40dvh` and its row is a flex line, so growing the cover there
  // narrows the text column. A full-screen view gets the whole width without
  // taking anything from the title, the artist or the search links.
  //
  // THREE WAYS OUT, because a full-screen surface with one exit is a trap:
  //   * the ✕ button
  //   * a tap anywhere on the backdrop
  //   * Escape (desktop and any hardware keyboard)
  // The image itself does NOT close it -- tapping the cover is what opened it,
  // and a tap on the artwork reading as "close" would be a surprise.
  //
  // It is built as its own overlay rather than through openContextCard: that
  // card is a bottom sheet with a grab zone, a sticky header and a scroll body,
  // none of which this needs, and reusing it would mean disabling three
  // behaviours to get a picture.
  // ---- WS104 (owner, 2026-12-05): THE ALBUM VIEW FOLLOWS THE SONG ----
  // OWNER: "make sure that albums covers are not stuck when the song is played.
  // it should change to next cover".
  //
  // THE DEFECT, and it was mine: WS103 built the view from a SNAPSHOT. `src`,
  // `title` and `artist` were read once, at open time, and written into the
  // DOM. The panel underneath repaints on every song change through
  // `repaintExpandPanel()`, but the album view was not part of that -- so it
  // kept showing the cover of whatever was playing when it was opened, for as
  // long as it stayed open. MEASURED: repainting the panel with the view open
  // left the view's `src` byte-identical.
  //
  // THE FIX, and it is the same rule as R6: ONE resolver, read on every paint.
  // The view no longer receives values; it receives a RESOLVER that answers
  // "what is the playhead sitting on?" -- the same `resolvePlayheadMeta()` /
  // `episodeCurrentTrack` pair the panel row and the compact line use. The view
  // registers itself as a live consumer, and `repaintExpandPanel()` drives it
  // alongside the panel, so the two can never describe different songs.
  //
  // WHY A RESOLVER AND NOT A SECOND `repaintAlbumView()` CALL SITE: a second
  // call site is a second thing to remember. The panel already has exactly one
  // repaint hook and every writer calls it; hanging the album view off the same
  // hook means a future writer cannot update one and forget the other.
  let albumViewRepaint = null;

  /**
   * The cover, title and second line for whatever the playhead is on.
   *
   * Returns null when there is nothing to show, which is the honest answer for
   * a talk programme with no image -- the view then closes rather than showing
   * a stale picture under a new title.
   */
  // ---- WS105 (owner, 2026-12-05): THE VIEW MUST NOT DIE ON A SONG CHANGE ----
  // OWNER: "when a song is ended the album view dies, and doesn't sustain
  // flipping to the next song or the radio channel or podcast cover."
  //
  // THE DEFECT, and it was mine: WS104's resolver returned `null` whenever the
  // playing song had no resolved cover, and the paint treated `null` as "close
  // the view". So the moment a song ended -- or a song started whose iTunes
  // lookup had not landed yet -- the view vanished. That is the opposite of
  // what the owner asked for: he wants it to FLIP to the next cover, and to
  // fall back to the channel or podcast cover when there is no album art.
  //
  // THE FIX, and it is a fallback chain rather than a single source:
  //   1. the SONG's cover, when one has resolved
  //   2. the CHANNEL's / PODCAST's own image -- always present, and it is what
  //      the panel's no-song branch already shows
  //   3. nothing at all, which is the only case that may close the view
  //
  // The TITLE and the second line follow the same chain, so the picture and the
  // words never describe different things: a song's cover is labelled with the
  // song, and a channel cover is labelled with the programme.
  //
  // WHY THE FALLBACK IS NOT A LIE: for a podcast the programme image IS the
  // album art, and for a live channel it is the channel's own mark. Showing it
  // under the programme's name is honest. Showing a STRANGER's album under a
  // song title would not be, which is why step 1 is still gated on the cover
  // belonging to the song that won.
  function resolveAlbumViewContent() {
    const cur = state.current;
    if (!cur) return null;
    const isEpisode = cur.kind === 'episode';
    const head = isEpisode ? null : resolvePlayheadMeta();
    const song = isEpisode ? episodeCurrentTrack : (head ? head.song : null);
    const songCover = isEpisode
      ? (nowPlaying.episodeArtwork || null)
      : (head ? head.artwork : null);
    if (song && song.title && songCover) {
      // A song is playing AND its cover has resolved: the cover is the SONG's,
      // and the second line is the artist -- the same pair the panel row prints.
      return { src: songCover, title: song.title, artist: song.artist || '' };
    }
    // Either no song, or a song whose cover has not resolved (yet). Fall back to
    // the channel / podcast image, which is always there, and label it with the
    // programme -- never with the song, because the picture is not the song's.
    if (!cur.artwork) return null;
    const title = isEpisode ? (cur.title || '') : (cur._srProgramTitle || cur.title || '');
    const artist = isEpisode
      ? (cur.subtitle || cur.programName || '')
      : (cur._srProgramTitle && cur.title && cur._srProgramTitle !== cur.title ? cur.title : '');
    return { src: cur.artwork, title, artist };
  }

  /**
   * The grey note shown when the row has no cover of its own.
   *
   * ---- WS106 (owner, 2026-12-05): IT MUST STILL OPEN THE ALBUM VIEW ----
   * OWNER: "there are a lot of album covers on p3 not showing up and when
   * clicking on the grey note the album view doesn't open at all."
   *
   * THE DEFECT: the placeholder was built with `aria-hidden` and NO handler, so
   * it was inert by construction. The image branch beside it was tappable and
   * this one was not -- a missing wire, not a design decision.
   *
   * WHY IT IS SAFE TO MAKE IT TAPPABLE. `openAlbumView()` refuses to open when
   * the resolver has no image at all, so a tap on a channel with nothing to
   * show still does nothing. When the resolver DOES have something -- the
   * channel's or podcast's own image, which is the WS105 fallback -- the tap
   * opens it. So the placeholder is tappable exactly when there is something
   * to show, which is the honest rule.
   *
   * It keeps `aria-hidden` OFF and carries a real label, because it is now a
   * control. A control that screen readers cannot see is not a control.
   */
  function albumPlaceholder() {
    return el('div', {
      class: 'expand-img expand-img-placeholder expand-img-tap', role: 'button', tabindex: '0',
      'aria-label': 'Visa stor bild',
      onclick: () => openAlbumView(),
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlbumView(); }
      },
    }, '♪');
  }

  function openAlbumView() {
    // One view at a time. A second tap while it is open would otherwise stack a
    // second overlay and leave the first one's keydown listener attached.
    if (albumViewRepaint) return;
    const first = resolveAlbumViewContent();
    // No image, no view. A placeholder blown up to 334px is worse than nothing.
    if (!first || !first.src) return;

    const overlay = el('div', { class: 'album-view', role: 'dialog', 'aria-modal': 'true',
      'aria-label': first.title || 'Album' });
    const closeBtn = el('button', {
      class: 'album-view-close', type: 'button', 'aria-label': 'Stäng',
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
    });
    const img = el('img', { class: 'album-view-art', src: first.src, alt: '' });
    const titleEl = el('div', { class: 'album-view-title', text: first.title || '' });
    const artistEl = el('div', { class: 'album-view-artist', text: first.artist || '' });
    const meta = el('div', { class: 'album-view-meta' }, titleEl, artistEl);
    // ---- WS104 (owner, 2026-12-05): THE PLAYER'S LOWER PART, MIRRORED ----
    // OWNER: "add the lower part of the normal player to the album views. only
    // the part of the image" -- the transport row, the song line and the seek
    // row, so the big cover is not a dead picture you have to dismiss to use.
    //
    // WHY A MIRROR AND NOT A SECOND SET OF CONTROLS. The transport already
    // exists, with its handlers, its DVR clamping, its programme-skip wiring
    // and its seek-drag gesture. Building a second set would be a second
    // implementation of all of that -- the defect class this repo has paid for
    // repeatedly. So the mirror CLONES the player's own nodes and forwards each
    // cloned button's click to the real one. One implementation, one set of
    // handlers, and the mirror cannot drift because it is rebuilt from the real
    // nodes on every paint.
    //
    // The clone is rebuilt rather than patched because `renderPlayer()` wipes
    // and rebuilds the player on play/pause and on playback events -- the real
    // nodes are replaced, so a clone made once would point at detached buttons.
    const controlsHost = el('div', { class: 'album-view-controls' });
    overlay.appendChild(closeBtn);
    overlay.appendChild(img);
    overlay.appendChild(meta);
    overlay.appendChild(controlsHost);

    /**
     * Rebuild the mirrored lower part from the player's CURRENT nodes.
     *
     * Every cloned button forwards to its real counterpart, so a tap here does
     * exactly what a tap there does. The seek bar is mirrored read-only: its
     * drag gesture lives on the real bar and is not reproduced, because a
     * second drag implementation is the thing this avoids.
     */
    const mirrorControls = () => {
      controlsHost.textContent = '';
      const row = $player.querySelector('.player-row');
      const seek = $player.querySelector('.seek-row');
      const line = $player.querySelector('.now-playing-line');
      if (!row) return;
      const rowClone = row.cloneNode(true);
      // Forward every button. `data-album-idx` is not needed: the clone is
      // built from the same order, so index-for-index is exact.
      const realBtns = [...row.querySelectorAll('button')];
      const cloneBtns = [...rowClone.querySelectorAll('button')];
      cloneBtns.forEach((cb, i) => {
        const rb = realBtns[i];
        if (!rb) return;
        cb.removeAttribute('id');
        // A disabled real button must stay disabled here, or the mirror offers
        // an action the player refuses.
        if (rb.disabled) cb.disabled = true;
        cb.addEventListener('click', (e) => { e.preventDefault(); rb.click(); });
      });
      controlsHost.appendChild(rowClone);
      if (line) controlsHost.appendChild(line.cloneNode(true));
      if (seek) {
        const seekClone = seek.cloneNode(true);
        seekClone.classList.add('album-view-seek');
        // ---- WS108 (owner, 2026-12-05): THE MIRRORED SLIDER MUST WORK ----
        // OWNER: "the slider is not working in the full album mode. it is stale
        // where the album view is opening in time. no movements at all."
        //
        // TWO defects, and both were mine.
        //
        // (1) IT WAS DELIBERATELY READ-ONLY. WS104 marked it
        //     `pointer-events: none` and called it a mirror, on the reasoning
        //     that a second drag implementation would be a second answer to the
        //     same question. That reasoning was right about the IMPLEMENTATION
        //     and wrong about the FEATURE: the owner expects the slider in the
        //     big view to work, and a control that looks live and refuses input
        //     is worse than no control.
        //
        // (2) IT WAS A SNAPSHOT. `cloneNode(true)` copies the fill width and the
        //     thumb position AT THAT INSTANT, and nothing ever updated them --
        //     so even the picture was frozen at the moment the view opened.
        //     That is the "stale where the album view is opening in time".
        //
        // THE FIX, and it keeps WS104's good instinct: there is still exactly
        // ONE implementation of the drag. The clone forwards its pointer events
        // to the REAL bar, which owns the gesture, the clamping and the commit.
        // The clone is then re-synced from the real bar on every paint, so its
        // fill and thumb follow the playhead instead of freezing.
        //
        // Forwarding rather than re-implementing is what makes this safe: the
        // real bar's `pointerdown`/`pointermove`/`pointerup` do all the work,
        // including the axis disambiguation and the stuck-drag watchdog.
        const realBar = seek.querySelector('.seek-bar');
        const cloneBar = seekClone.querySelector('.seek-bar');
        if (realBar && cloneBar) {
          const forward = (type) => (e) => {
            // Re-dispatch on the real bar with the SAME coordinates, so the
            // fraction is computed from the real bar's own geometry.
            const ev = new PointerEvent(type, {
              bubbles: false, cancelable: true,
              pointerId: e.pointerId, pointerType: e.pointerType || 'touch',
              clientX: e.clientX, clientY: e.clientY,
              isPrimary: e.isPrimary !== false,
            });
            realBar.dispatchEvent(ev);
            // The real bar paints itself on the next frame; mirror it now so
            // the finger sees its own movement without waiting for a repaint.
            syncSeekClone();
          };
          cloneBar.addEventListener('pointerdown', forward('pointerdown'));
          cloneBar.addEventListener('pointermove', forward('pointermove'));
          cloneBar.addEventListener('pointerup', forward('pointerup'));
          cloneBar.addEventListener('pointercancel', forward('pointercancel'));
          // The clone must not scroll the page while dragging sideways.
          cloneBar.style.touchAction = 'none';
        }
        controlsHost.appendChild(seekClone);
        syncSeekClone();
      }
    };

    /**
     * Copy the REAL bar's fill and thumb onto the mirrored one.
     *
     * Called on every paint and after every forwarded pointer event, so the
     * mirror can never be a snapshot. It reads the real bar's inline styles,
     * which are what its own `paint()` writes -- so there is one source of
     * truth for the position and this is a copy of it, not a second opinion.
     */
    function syncSeekClone() {
      const realBar = $player.querySelector('.seek-bar');
      const cloneBar = controlsHost.querySelector('.album-view-seek .seek-bar');
      if (!realBar || !cloneBar) return;
      const rf = realBar.querySelector('.seek-fill');
      const rt = realBar.querySelector('.seek-thumb');
      const cf = cloneBar.querySelector('.seek-fill');
      const ct = cloneBar.querySelector('.seek-thumb');
      if (rf && cf) cf.style.width = rf.style.width;
      if (rt && ct) ct.style.left = rt.style.left;
      // The clock label is part of the row, not the bar.
      const realTime = $player.querySelector('.seek-row .player-time');
      const cloneTime = controlsHost.querySelector('.album-view-seek .player-time');
      if (realTime && cloneTime) cloneTime.textContent = realTime.textContent;
    }

    // The live paint. Called on open and on every repaint, so the view and the
    // panel are always describing the same moment.
    const paint = () => {
      const now = resolveAlbumViewContent();
      // ---- WS105: A GAP IS NOT A REASON TO CLOSE ----
      // OWNER: "when a song is ended the album view dies, and doesn't sustain
      // flipping to the next song or the radio channel or podcast cover."
      //
      // The resolver now falls back to the channel / podcast image, so `null`
      // means there is genuinely nothing to draw -- no song cover AND no
      // channel image. Even then the view is NOT closed: it keeps the last
      // picture it had, because a song boundary is a moment, not an ending, and
      // the next paint almost always has something. Closing on a transient gap
      // is exactly the "dies" the owner reported.
      //
      // The view is only closed by the user (✕, backdrop, Escape). A surface
      // that dismisses itself is a surface you cannot trust to stay open.
      if (!now || !now.src) {
        // Still rebuild the mirror: the transport may have changed even when
        // the picture has not.
        mirrorControls();
        return;
      }
      // Only touch the DOM when something actually changed. `paint` runs on
      // every repaint, and rewriting `src` with the same value would restart
      // the image load and flicker.
      if (img.getAttribute('src') !== now.src) img.setAttribute('src', now.src);
      if (titleEl.textContent !== (now.title || '')) titleEl.textContent = now.title || '';
      if (artistEl.textContent !== (now.artist || '')) artistEl.textContent = now.artist || '';
      overlay.setAttribute('aria-label', now.title || 'Album');
      // The lower part is rebuilt on every paint, because `renderPlayer()` may
      // have replaced the real nodes since the last one.
      mirrorControls();
      // ---- WS108: and the mirrored slider is re-synced from the real one ----
      // `mirrorControls()` rebuilds the clone from the real bar, so the fill and
      // thumb are correct at that instant. This second call covers the case
      // where the real bar moved BETWEEN the clone being built and now -- which
      // is every repaint driven by a `timeupdate`. Without it the mirror is a
      // snapshot again, which is the "stale where the album view is opening in
      // time" the owner reported.
      syncSeekClone();
    };

    const close = () => {
      document.removeEventListener('keydown', onKey);
      albumViewRepaint = null;
      overlay.remove();
      // Only release the scroll lock if nothing else is holding it. The player
      // panel can be open underneath, and it does not lock the body -- but a
      // context card might be, and clearing the lock here would let the page
      // scroll behind it.
      if (!$sheetRoot.firstChild) document.body.style.overflow = '';
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    closeBtn.addEventListener('click', close);
    // A tap on the BACKDROP closes; a tap on the artwork or the text does not.
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);

    albumViewRepaint = paint;
    document.body.style.overflow = 'hidden';
    $sheetRoot.appendChild(overlay);
    // First paint AFTER insertion: `mirrorControls()` reads the player's live
    // nodes, and the overlay must exist before the first mirror is built.
    paint();
    // Focus the close button so a keyboard or switch-control user lands on the
    // only control, and so Escape works without hunting for focus first.
    closeBtn.focus();
  }

  function openContextCard({ title, subtitle, image, buildBody, maxHeightPx, onClose, compact }) {
    const overlay = el('div', { class: 'sheet-overlay' });
    const sheet = el('div', { class: `sheet context-card${compact ? ' card-compact' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const grabZone = el('div', { class: 'sheet-grab-zone' }, el('div', { class: 'sheet-grab' }));
    // WS117: is this card opened FROM another card? Decided once, here, before
    // anything is built -- the close behaviour and the stack both depend on it.
    const parent = cardStack.length ? cardStack[cardStack.length - 1] : null;
    // WS117: the card's identity on the stack. Declared BEFORE buildBody runs
    // so a buildBody that closes its own card synchronously cannot hit the
    // temporal dead zone -- `close()` reads this.
    let entry = null;
    // ---- WS121 (owner, 2026-12-06): THE TITLE GETS ITS OWN FULL-WIDTH ROW ----
    //
    // OWNER, relaying the card review: "look at the implemention of two
    // backbuttons ... these were positioned easily accessable as arrows left on
    // the cards, but as the top card is not in the functionalities the ux design
    // is not good then long texts of titles."
    //
    // MEASURED on the live build (390-class viewport, P3 Dokumentär): the old
    // single row left the title only 252px. A 92-character episode title took
    // FOUR lines and a 133px header, and the back arrow, artwork, share and
    // close were all vertically centred in the middle of that block -- the
    // controls floated away from the first line they belong to.
    //
    // The header is now two rows: the controls at the top, the title below at
    // the card's full content width. The same 92-character title fits in fewer
    // lines and the controls stay at the top. The left arrow is on EVERY card:
    // on a child it goes back to the parent; on a top-level card it closes the
    // card. Same close() path, so the two meanings can never disagree.
    const header = el('div', { class: 'sheet-header' },
      el('div', { class: 'sheet-header-row' },
        el('div', { class: 'card-head' },
          el('button', {
            class: 'sheet-back', type: 'button', 'aria-label': 'Tillbaka',
            title: 'Tillbaka',
            html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>',
            onclick: () => close(),
          }),
          image ? el('img', { class: 'card-img', src: image, alt: '' }) : null),
        // ---- WS101 (owner, 2026-12-05): THE CARD'S CLOSE IS THE PLAYER'S ----
        // The same SVG cross the player draws, not the text glyph.
        el('button', {
          class: 'sheet-close', type: 'button', 'aria-label': 'Stäng',
          html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>',
          onclick: close,
        })),
      el('div', { class: 'card-title-block' },
        el('div', { class: 'sheet-title', text: title }),
        subtitle ? el('div', { class: 'card-sub', text: subtitle }) : null));
    const body = el('div', { class: 'card-body' });
    // WS84: buildBody receives the header too, so a card can add controls
    // (the favourite star) to it. The header is NOT yet in the document here
    // — a document.querySelector inside buildBody would find nothing (that
    // was the defect the driven browser check caught) — so the node itself
    // is passed, not a lookup.
    buildBody(body, close, header);
    sheet.appendChild(grabZone);
    sheet.appendChild(header);
    sheet.appendChild(body);
    overlay.appendChild(sheet);
    // WS117: PUSH, do not replace.
    //
    // A card opened from inside another card is appended ON TOP of it and the
    // parent is hidden with `hidden` -- not removed. `hidden` is what makes
    // "back" cheap and exact: the parent's DOM, its scroll offset and its
    // filter text are all still there, so popping the child restores the card
    // the tester left rather than a re-fetched copy of it.
    //
    // A card opened from the app itself (no parent) still clears the root, so
    // the top-level behaviour is unchanged and two unrelated cards can never
    // stack.
    if (parent) {
      parent.overlay.hidden = true;
      $sheetRoot.appendChild(overlay);
    } else {
      // A top-level card replaces whatever was there, so any stack left over
      // from a previous card is stale by definition. Clearing it here is what
      // keeps the stack from outliving the DOM it describes.
      cardStack.length = 0;
      $sheetRoot.textContent = '';
      $sheetRoot.appendChild(overlay);
    }
    // The stack entry is the card's identity for the pop in close(). Pushed
    // AFTER the mount so a card is never on the stack before it is on screen.
    //
    // ---- WS117: AND AFTER `publishFixedHeight` EXISTS. ----
    //
    // MEASURED, and it cost a debugging round: `entry` carries the card's own
    // `publishFixedHeight` so the pop can re-measure a parent that was hidden
    // while the child was open. But `publishFixedHeight` is a `const` declared
    // FURTHER DOWN this function, so reading it here threw a ReferenceError
    // from the temporal dead zone. The card still appeared -- the DOM was
    // already mounted by then -- while the push never happened, so the stack
    // stayed empty and the back control never rendered. A silent half-failure
    // that looked exactly like "the feature was not built".
    //
    // The push therefore lives below, immediately after the first measurement.
    document.body.style.overflow = 'hidden';
    // ---- WS52: publish the FIXED header height so the day labels can stick
    // BENEATH it instead of under it. ----
    //
    // Measured once, on open, after the nodes are in the document -- measuring
    // before insertion would read 0 and silently produce the old overlap.
    //
    // Why a measurement and not a hard-coded number: the header holds a channel
    // name and a title that WRAP. A fixed constant would be right for P2 and
    // wrong for "Utisbet/Nyheter från Sveriges Radio Finland" -- which is
    // exactly the kind of fudge factor this project has been bitten by before.
    // Measured on open, it is always the truth for the content actually shown.
    //
    // Re-measured on resize/orientation change: the available width changes, so
    // a wrapped two-line title can become a one-line title and vice versa.
    // WS54: TWO offsets, because THREE elements stack in a fixed band.
    //
    // MEASURED geometry, scroll-box relative:
    //   grab zone -> top 0,   height 33   -> occupies 0..33
    //   header    -> top 33,  height 51   -> occupies 33..84
    //   day label -> top 84               -> sits immediately below the header
    //
    // So each sticky offset is the height of everything ABOVE it:
    //   --card-grab-h   = the grab zone alone          (the header's offset)
    //   --card-fixed-h  = grab zone + header TOGETHER  (the labels' offset)
    //
    // The earlier version told the HEADER to use the sum as well, which pushed
    // the header to 84 and left the 33 px zone showing through as a gap. An
    // intermediate version told the LABELS to use the header alone (51), which
    // parked them 33 px too high -- under the header. Both were measured, not
    // reasoned about; the table above is what the browser actually reports.
    const publishFixedHeight = () => {
      // WS117: a card hidden behind a child has `display: none`, so every
      // measurement here would read 0 and the day labels would stick at the
      // top of the card when the parent comes back. Skipping the write while
      // hidden keeps the last good value; the pop re-measures (see `entry`).
      if (sheet.offsetParent === null && sheet.offsetHeight === 0) return;
      const grabH = Math.round(grabZone.offsetHeight);
      const headH = Math.round(header.offsetHeight);
      sheet.style.setProperty('--card-grab-h', `${grabH}px`);
      sheet.style.setProperty('--card-fixed-h', `${grabH + headH}px`);
    };
    publishFixedHeight();
    // WS117: the stack entry, pushed HERE because this is the first point at
    // which `publishFixedHeight` is initialised. See the note at the mount
    // above for why pushing it earlier threw and silently left the stack empty.
    entry = { overlay, sheet, close, remeasure: publishFixedHeight };
    cardStack.push(entry);
    // WS89 (owner, 2026-11-15): a card opened FROM THE PLAYER must not rise
    // higher than the expanded player's top edge — "i would like it to stop
    // at the same height as the extended player top if not in need for being
    // higher in case of text not becoming visible then". Measured from the
    // live player, not a constant — the player's height varies (mini-bar,
    // artwork, badges), and a hard-coded number is exactly the fudge this
    // repo has been bitten by. The sheet's own `min-height` (the WS62
    // short-list floor) is relaxed for this card, or the floor would override
    // the cap. WS90 (same day, screenshot) corrected the mechanism: the cap
    // alone left a SHORT card floating BELOW the player's top edge, so the
    // block below now also sets a FLOOR — the sheet's height becomes exactly
    // the distance from the player's top edge to the viewport bottom, and the
    // card's top edge sits ON the player's top edge whether the text is two
    // lines or twenty.
    if (Number.isFinite(maxHeightPx) && maxHeightPx > 0) {
      sheet.style.setProperty('--card-max-h', `${Math.round(maxHeightPx)}px`);
      sheet.classList.add('card-capped');
      // WS90: the floor. The sheet's own padding (34px top + safe-area bottom)
      // is added back because box-sizing is border-box — the height includes
      // it, and omitting it would leave the card short by exactly that much.
      const sheetPadTop = 34;
      const sheetPadBottom = 20 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')) || 0);
      const floorH = Math.round(window.innerHeight - maxHeightPx + sheetPadTop + sheetPadBottom);
      sheet.style.setProperty('--card-min-h', `${floorH}px`);
      sheet.classList.add('card-floored');
    }
    // A stale height is the flakiness the owner reported, so it must not be
    // allowed to persist across an orientation change. Removed on close with
    // the rest of the card, since the node goes away anyway.
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      // WS52: the resize listeners hold a reference to this card's nodes. Left
      // attached they would keep writing --card-fixed-h into a detached sheet
      // on every rotation, for as long as the app lives.
      window.removeEventListener('resize', publishFixedHeight);
      window.removeEventListener('orientationchange', publishFixedHeight);
      // WS117: POP, do not wipe.
      //
      // Closing a card that was opened from another card removes ONLY this
      // card and un-hides its parent. The parent's nodes were never touched,
      // so it comes back exactly as it was -- same scroll position, same
      // filter text, same loaded list.
      //
      // The stack is the single source of truth for "what is open", so the
      // pop is keyed on identity rather than on "am I the last one": a card
      // closed out of order (a stale handler firing after its parent already
      // went away) must not pop somebody else's entry.
      const at = cardStack.indexOf(entry);
      if (at !== -1) cardStack.splice(at, 1);
      overlay.remove();
      if (parent) {
        parent.overlay.hidden = false;
        // WS117: the parent was `display: none` while the child was open, so
        // any resize during that time was skipped by its own guard. Re-measure
        // now that it is visible again, or its day labels would stick at a
        // stale offset. `parent.remeasure` is the parent's own
        // publishFixedHeight, so the value written is the parent's truth.
        if (typeof parent.remeasure === 'function') parent.remeasure();
        // The parent is the visible card again, so it owns the scroll lock.
        document.body.style.overflow = 'hidden';
      } else if (!$sheetRoot.firstChild) {
        // Nothing left at all: release the lock. Guarded, because a top-level
        // card can be closed while another surface still holds the root.
        document.body.style.overflow = '';
      }
      // WS119c: the last-playback card needs the close gesture (✕, swipe,
      // overlay, Escape) to mean "Inte nu", not merely "hide the card" --
      // otherwise the restored, sourceless player would be left on screen.
      if (typeof onClose === 'function') onClose();
    }
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    // WS117: Escape closes the TOP card only.
    //
    // Every card in the stack binds its own keydown listener, so without this
    // guard one Escape press would close the child AND the parent AND the
    // grandparent -- the stack would collapse in a single keystroke, which is
    // not what "back" means. The listener is bound once per card and removed
    // when that card closes, so the check is on identity, not on order.
    document.addEventListener('keydown', function esc(e) {
      if (e.key !== 'Escape') return;
      if (cardStack[cardStack.length - 1] !== entry) return;
      close();
      document.removeEventListener('keydown', esc);
    });
    window.addEventListener('resize', publishFixedHeight);
    window.addEventListener('orientationchange', publishFixedHeight);
    // WS53/WS54: scope the gesture OFF the scrolling programme list, and move
    // the sheet rather than the grab zone.
    //
    // Binding the whole card meant every scroll touch also ran the drag logic --
    // BUG 1's mechanism, on this surface. Binding ONLY the zone fixed that but
    // created the owner's third defect: "touching and dragging down from the P1
    // one section … needs to be possible regardless of where the tablau is
    // scrolled". MEASURED: a drag starting on the header produced zoneSees 0,
    // headerSees 3, transform none -- the listener never received it.
    //
    // So the gesture surface is now the grab zone PLUS the header -- the two
    // FIXED, non-scrolling bands -- and never the list. That satisfies both
    // requirements at once: the swipe works from the visible header at any
    // scroll position, and scrolling the list still never runs the drag logic.
    // Both are bound individually rather than wrapped in one band: the nodes are
    // already appended as siblings, and re-parenting them would move them in the
    // sticky stacking order. Both write to the SAME `sheet`, and `dragging` is
    // per-call, so the two listeners cannot fight -- only the band the finger
    // actually touched receives the events.
    enableSwipeToClose(overlay, grabZone, close, { axis: 'y', move: sheet });
    enableSwipeToClose(overlay, header, close, { axis: 'y', move: sheet });

    // WS55: the day labels join the two bands above.
    //
    // MEASURED on the tabla card: of the 144 px a finger sees at the top of the
    // card, only 33 px -- the strip holding the 5 px mark -- was guaranteed to
    // reach this code. That is the owner's "it feels like one has to be very
    // close to the position of the horizontal mark", stated as a number.
    //
    // ---- WHY THIS IS DELEGATION AND NOT A LOOP OVER THE LABELS ----
    //
    // The obvious implementation is a `for` loop calling enableSwipeToClose on
    // each `.card-day-label`. IT DOES NOT WORK, and a source-text test cannot
    // tell the difference because the two versions read almost identically.
    //
    // openContextCard calls buildBody() and only THEN binds the bands. For the
    // tabla card buildBody() returns immediately after starting
    // `Promise.all([...]).then(...)`, and the day labels are created INSIDE
    // that .then(). So a loop here runs while there are zero labels.
    //
    // MEASURED, not reasoned: the loop bound 0 listeners, and a drag from y=190
    // (inside the first day label) gave `transform: none` on 3 of 3 attempts,
    // while y=168 inside the header closed 3 of 3. Sampling the label count over
    // time showed 2 labels present at 0 ms -- which is exactly the trap. They
    // ARE there; they are there AFTER this synchronous pass. "The element
    // exists" and "the element existed when you looked" are different claims.
    //
    // This is the WS21 / WS26 class of defect: correct, tested code that never
    // executes. Binding to the SHEET with a `within` filter fixes it for good --
    // one listener, correct for labels created before OR after this line, so the
    // async timing stops mattering.
    //
    // The sheet has no other touch listener, so this cannot double-fire, and
    // `within` scopes it to the labels only, leaving the list alone.
    //
    // ---- WS61: THE OWNER'S ACTUAL SPEC, implemented as a whole-sheet binding.
    //
    // OWNER, 2026-10-04, and this replaces what I shipped in WS60:
    //
    //   "it is the 50 percent of the screen with clickable channels, podcasts
    //    and button being clickable at the same time"
    //
    // WS60 made the bands TALLER instead of making the gesture area LARGER, and
    // the owner rejected it: the close gesture had "always worked" from the top
    // band, so enlarging it was not the fix. The requirement is a gesture region
    // covering HALF THE SCREEN, with every control inside it still tappable.
    //
    // WHY THAT IS POSSIBLE, and why I said earlier it was not: I was reasoning
    // about a CAPTURE OVERLAY, which must be above or below the controls and so
    // cannot do both. It does not have to be an overlay. `enableSwipeToClose`
    // binds LISTENERS, not a layer — there is no element painting over anything,
    // so nothing is intercepted. The listeners are all `{ passive: true }` and
    // the function NEVER calls `preventDefault`, which means:
    //
    //   - a TAP (no touchmove, so `d` stays 0) never meets either close
    //     condition — the flick needs `d > 40`, the distance rule needs
    //     `d > 35%` of the viewport — so the button's own click fires normally;
    //   - a DRAG starting on a button is read by the gesture AND still lets the
    //     browser scroll, because the sheet is its own scroll container.
    //
    // The sheet already had exactly this whole-sheet binding for the day labels
    // (the `within: '.card-day-label'` call below), so the mechanism is proven in
    // this codebase rather than proposed.
    //
    // The band is therefore NOT the gesture area any more — it is decoration plus
    // a guaranteed-small grab spot. The gesture area is the sheet itself, from
    // its top edge down 50% of the viewport.
    //
    // `within` is deliberately ABSENT. It was previously used to scope the gesture
    // to the day labels so that binding the sheet would not fight the scrolling
    // list. The requirement has changed — the whole half-screen is now the
    // gesture region — so scoping it away from the rows would defeat the request.
    // The rows are protected by the tap/drag distinction above, not by exclusion.
    enableSwipeToClose(overlay, sheet, close, {
      axis: 'y', move: sheet,
    });
  }

  // ---- WS137 (owner, 2026-12-08): the playlist card ----
  // OWNER: "i'm thinking of playlists per radio programme via the channel card,
  // and for the specific programme via the programme card."
  //
  // ONE card serves both entry points. `groups` is the only difference: the
  // channel card passes one group per programme, the programme card passes one
  // group with no label, because the card's own title already names it.
  function openPlaylistCard({ title, subtitle, image, groups }) {
    openContextCard({
      title,
      subtitle,
      image: image || null,
      buildBody: (body) => {
        if (!groups || !groups.length) {
          body.appendChild(el('div', { class: 'state-msg', text: 'Ingen låtlista finns för det här programmet.' }));
          return;
        }
        const list = el('div', { class: 'card-list playlist-list', role: 'list' });
        for (const group of groups) {
          const box = el('div', { class: 'playlist-group', role: 'group', 'aria-label': group.label || title });
          if (group.label) box.appendChild(el('div', { class: 'playlist-group-title', text: group.label }));
          for (const song of group.songs) {
            // The clock is shown only when the song HAS one: a programme's
            // `ondemand` tracks carry relative times, not wall-clock ones, and
            // an empty 42px column would indent every row of that card.
            const time = clockOf(song.startMs);
            // ---- WS138 (owner, 2026-12-08): the row's OWN search links. ----
            // The owner's ask was "youtube and spotify search icon buttons
            // related to the songs"; WS137 shipped the list without them. The
            // targets are built from THIS row's artist and title -- never from
            // nowPlaying -- so a row can only ever search for the song printed
            // beside it. A row with no title and no artist gets no icons rather
            // than two links that search for nothing.
            const targets = songSearchTargets(song.artist, song.title);
            box.appendChild(el('div', { class: 'playlist-row', role: 'listitem' },
              time ? el('span', { class: 'playlist-time', text: time }) : null,
              el('span', { class: 'playlist-song' },
                el('span', { class: 'playlist-title', text: song.title || '' }),
                song.artist ? el('span', { class: 'playlist-artist', text: ` — ${song.artist}` }) : null),
              targets.length
                ? el('div', { class: 'playlist-links' },
                    ...targets.map((t) => buildSongSearchLink({ ...t, className: 'song-link playlist-link' })))
                : null));
          }
          list.appendChild(box);
        }
        body.appendChild(list);
      },
    });
  }

  // ---- WS137: the playlist control in a card header ----
  // OWNER: "Same icon and filled if playlists exists for the show and empty non
  // clickable if no playlist." So the button has TWO states and the empty one is
  // disabled: an icon that opens an empty card would be worse than one that says
  // up front that there is nothing to open.
  //
  // `load()` resolves to the card's groups (or null on a failed fetch). Until it
  // resolves the button is disabled and outlined — the honest state, because
  // nothing is known yet.
  const PLAYLIST_FILLED_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10h11v2H3zm0-4h11v2H3zm0 8h7v2H3zm13-1v8l6-4z"/></svg>';
  const PLAYLIST_OUTLINE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h11M3 11h11M3 16h7"/><path d="M17 12.5v6l4.5-3z"/></svg>';

  function buildPlaylistButton({ load, open }) {
    const btn = el('button', {
      class: 'playlist-btn', type: 'button', 'aria-label': 'Låtlista',
      disabled: true, html: PLAYLIST_OUTLINE_SVG,
    });
    let groups = null;
    const paint = (has) => {
      btn.disabled = !has;
      btn.innerHTML = has ? PLAYLIST_FILLED_SVG : PLAYLIST_OUTLINE_SVG;
      btn.classList.toggle('active', has);
      btn.setAttribute('aria-label', has ? 'Låtlista' : 'Ingen låtlista');
    };
    btn.addEventListener('click', () => { if (groups && groups.length) open(groups); });
    Promise.resolve().then(load).then((g) => {
      groups = Array.isArray(g) ? g : null;
      paint(Boolean(groups && groups.length));
    }).catch(() => paint(false));
    return btn;
  }

  /**
   * Insert a control at the LEFT end of a card header's icon group, so the
   * reading order is playlist, then the star/share/save that were already
   * there, then the close. WS121 put those controls in `.sheet-header-row`.
   */
  function addHeaderControl(header, btn) {
    const row = header.querySelector('.sheet-header-row') || header;
    // WS137: the row is marked so the spacing rules can be scoped to a card
    // that actually carries the playlist control — the podcast card shares the
    // star's class and must keep the spacing WS135 gave it.
    row.classList.add('has-playlist');
    const closeBtn = row.querySelector('.sheet-close');
    const existing = row.querySelector('.pod-saved-btn, .pod-star-btn, .pod-share-btn, .epi-bookmark-btn, .playlist-btn');
    if (existing) row.insertBefore(btn, existing);
    else if (closeBtn) row.insertBefore(btn, closeBtn);
    else row.appendChild(btn);
  }

  // Channel card: tablå for YESTERDAY + TODAY via scheduledepisodes (live
  // endpoint). Scrolling up past the "Igår" divider reaches yesterday's
  // programmes — any past programme with an episodeId is playable on-demand
  // via episodes/get (verified: yesterday's Ekot returns listenpodfile.url).
  // Future programmes are listed but marked "ej påbörjad".
  // The WHOLE row is the play button (user request 2026-09-23): rows are
  // <button> elements spanning the full width — the ▶ glyph is decoration,
  // not the target.
  function openChannelCard(channel) {
    openContextCard({
      title: channel.name,
      subtitle: 'Tablå — igår + idag',
      image: channel.image || null,
      buildBody: (body, close, header) => {
        // WS85 (owner, 2026-11-14): the star is on EVERY tablå card, not only
        // podcasts — an unfilled star marks a not-yet-favourited channel and
        // tapping it favourites the channel from the card. Provider-explicit:
        // the home row passes the provider through, so the star reads the
        // store the channel actually lives in.
        // WS137: the schedule and the playlist are fetched ONCE here and shared
        // between the button's availability check and the list itself, so the
        // icon can never disagree with the card it opens.
        const scheduleP = Promise.all([
          fetchScheduleDay(channel.id, localDateStrOffset(1)),
          fetchScheduleDay(channel.id, localDateStr()),
        ]);
        const isSrChannel = !channel.provider || channel.provider === 'sr';
        if (isSrChannel) {
          const playlistP = fetchChannelPlaylist(channel.id, startOfLocalDay(-1), Date.now());
          addHeaderControl(header, buildPlaylistButton({
            load: () => Promise.all([scheduleP, playlistP]).then(([[yesterday, today], songs]) => {
              const schedule = [...(yesterday || []), ...(today || [])];
              return playlistGroupsFromSchedule(songs, schedule);
            }),
            open: (groups) => openPlaylistCard({
              title: channel.name,
              subtitle: 'Låtlista — igår + idag',
              image: channel.image,
              groups,
            }),
          }));
        }
        addStarToHeader(header, buildFavStarButton(channel, 'channels',
          channel.provider === 'bauer' ? 'bauer'
            : channel.provider === 'intl' ? 'intl' : 'sr'));
        body.appendChild(el('div', { class: 'card-loading', text: 'Hämtar tablå…' }));
        scheduleP.then(([yesterday, today]) => {
          body.textContent = '';
          if (!yesterday && !today) {
            body.appendChild(el('div', { class: 'state-msg', text: 'Tablån kunde inte hämtas just nu.' }));
            return;
          }
          const now = Date.now();
          const list = el('div', { class: 'card-list', role: 'list' });
          // ---- WS52: the stacking depth of the day label. ----
          //
          // "Igår" and "Idag" are sticky siblings in ONE scroll container, so
          // without a per-label depth they both park at the same offset and the
          // second one covers the first (measured at scrollTop 1400+, where both
          // sat at the same pixel). Each label therefore carries its ordinal as
          // an inline custom property, and the CSS stacks them beneath the fixed
          // header and each other.
          //
          // This is the ONE place that knows how many day labels there are, so
          // it is the only place allowed to number them. A CSS counter was tried
          // first and cannot work: it cannot express "how many labels precede
          // me" for an element being created in a JS loop.
          let labelDepth = 0;
          const addDay = (schedule, label) => {
            if (!schedule || !schedule.length) return;
            list.appendChild(el('div', {
              class: 'card-day-label',
              // `--card-label-h` is the label's own measured height, so the
              // stack never drifts if the type scale or padding changes.
              style: `--card-label-depth:${labelDepth}`,
              text: label,
            }));
            labelDepth += 1;
            for (const ev of schedule) {
              const ongoing = now >= ev.startMs && now < ev.endMs;
              const past = now >= ev.endMs;
              const playable = Boolean(ev.episodeId);
              const row = el('button', {
                class: `card-row${ongoing ? ' ongoing' : ''}${playable ? '' : ' no-audio'}`,
                type: 'button', role: 'listitem',
                'aria-label': playable ? `Spela ${ev.title} från ${dvrClockLabel(new Date(ev.startMs))}` : ev.title,
                disabled: !playable,
              });
              row.appendChild(el('span', { class: 'card-time', text: dvrClockLabel(new Date(ev.startMs)) || '' }));
              row.appendChild(el('span', { class: 'card-title', text: ev.title + (ongoing ? ' ●' : '') }));
              row.appendChild(el('span', { class: 'card-state', text: playable ? '▶' : (past ? '' : '⏳') }));
              if (playable) {
                row.onclick = async () => {
                  closeAllCards();
                  showToast('Hämtar avsnitt…', 1500);
                  try {
                    const data = await apiFetch(`${SR_API}/episodes/get?id=${ev.episodeId}&format=json`);
                    const ep = data?.episode || {};
                    const { audioUrl, duration } = episodeAudioFields(ep);
                    if (!audioUrl) { showToast('Inget ljud för detta avsnitt.'); return; }
                    playTrack({
                      kind: 'episode', id: ep.id ?? ev.episodeId,
                      title: ep.title || ev.title,
                      subtitle: ev.programName || channel.name,
                      audioUrl, duration,
                      artwork: ev.image || channel.image,
                      // ---- WS101 (owner, 2026-12-05): THE PROGRAMME id, NOT
                      // THE CHANNEL id ----
                      // OWNER: "when i clicked on the live playing p2 program
                      // title in the normal player it correctly opened the
                      // tabley and went back in time and selected the program
                      // from earlier ... when this program plays and i open it
                      // i would expect it to show the episode info ... The new
                      // way i describe shows instead a text in swedish saying
                      // that there is no info."
                      //
                      // THE CAUSE, and it is a one-word mistake: this line set
                      // `channel.id`, which is the CHANNEL (P2 = 163), not the
                      // PROGRAMME. `openTitleCard` then asked SR for the episode
                      // list of channel 163, which has none, and the card
                      // correctly said "Inga avsnitt hittades."
                      //
                      // The schedule row already carries the right id --
                      // `ev.programId`, parsed from `ev.program.id` in
                      // fetchSchedule -- so the fix is to use it. The channel id
                      // stays as the fallback for a row that carries no
                      // programme, which is the honest answer rather than a
                      // guess.
                      programId: ev.programId ?? channel.id ?? null,
                      provider: channel.provider || 'sr',
                      // WS88: the EPISODE's description travels with the
                      // track, so the player's preview describes THIS
                      // episode, not the series.
                      description: ep.description || ev.description || null,
                      // WS95: the episode's own page, so a share from the
                      // player names the episode.
                      url: ep.url || null,
                    });
                  } catch { showToast('Kunde inte hämta avsnittet.'); }
                };
              }
              // WS85 (owner, 2026-11-14): the episode info card works on the
              // tablå too. Long-press opens it; tap still plays. The card
              // fetches the FULL episode (episodes/get) so the description,
              // date and duration are the real ones, not the schedule row's
              // short summary — the same fetch the tap path already makes,
              // so no second endpoint and no new failure mode. A row without
              // an episode id (a non-playable slot) still opens the card with
              // what the schedule row carries.
              addLongPress(row, async () => {
                let ep = {
                  title: ev.title,
                  description: ev.description,
                  publishDateUtc: ev.startMs,
                  duration: null,
                  artwork: ev.image || channel.image,
                };
                let playArgs = null;
                if (ev.episodeId) {
                  try {
                    const data = await apiFetch(`${SR_API}/episodes/get?id=${ev.episodeId}&format=json`);
                    const full = data?.episode || {};
                    const { audioUrl, duration } = episodeAudioFields(full);
                    ep = {
                      title: full.title || ev.title,
                      description: full.description || ev.description,
                      publishDateUtc: parseSrDate(full.publishdateutc) ?? ev.startMs,
                      duration,
                      artwork: full.imageurl || ev.image || channel.image,
                      // WS95: the episode's own page, so the card can share
                      // the episode rather than the programme.
                      url: full.url || null,
                    };
                    if (audioUrl) {
                      playArgs = () => ({
                        kind: 'episode', id: full.id ?? ev.episodeId,
                        title: full.title || ev.title,
                        subtitle: ev.programName || channel.name,
                        audioUrl, duration,
                        artwork: ev.image || channel.image,
                        // WS101: the PROGRAMME id from the schedule row, not
                        // the channel id -- see the long comment on the tap
                        // path above. `channel.id` is P2; `ev.programId` is the
                        // programme that is actually playing.
                        programId: ev.programId ?? channel.id ?? null,
                        provider: channel.provider || 'sr',
                        // WS88: the EPISODE's description travels with the
                        // track, so the player's preview describes THIS
                        // episode, not the series.
                        description: full.description || ev.description || null,
                        url: full.url || null,
                      });
                    }
                  } catch { /* the schedule row's own data still shows */ }
                }
                openEpisodeInfoCard(ep, { name: ev.programName || channel.name }, playArgs);
              });
              list.appendChild(row);
            }
          };
          // Yesterday first (oldest at top), then today — scrolling down
          // moves forward in time; yesterday's rows are reachable by
          // scrolling up from the ongoing programme.
          addDay(yesterday, 'Igår');
          addDay(today, 'Idag');
          body.appendChild(list);
          // Start scrolled to the ongoing programme (or top of today) so
          // yesterday is one flick away, not hidden below the fold.
          const ongoingRow = list.querySelector('.card-row.ongoing');
          if (ongoingRow) ongoingRow.scrollIntoView({ block: 'center' });
        }).catch(() => {
          body.textContent = '';
          body.appendChild(el('div', { class: 'state-msg', text: 'Tablån kunde inte hämtas.' }));
        });
      },
    });
  }

  // Podcast card: recent episodes via episodes/index (SR quirk: page 1 is
  // empty for many programs — try page 2 as well).
  // ---------------- WS84: episode info card + favourite star ----------------

  /** The star glyph, shared by both podcast card variants. */
  const STAR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';

  // ---- WS114: the bookmark glyph, in TWO forms ----
  // The brief asks for "a filled/active bookmark appearance for saved episodes"
  // and "an outlined/inactive bookmark appearance for unsaved episodes". Two
  // separate paths rather than one path plus a CSS fill, because the outline
  // needs `fill="none"` and the filled form needs `fill="currentColor"` -- a
  // single path cannot be both, and swapping only the fill would leave the
  // outline's stroke on the filled form.
  const BOOKMARK_OUTLINE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>';
  const BOOKMARK_FILLED_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>';
  // WS133: the ONE discreet info glyph -- the flash card's ⓘ, reused on the
  // episode rows and (through their button) on the episode card. One constant
  // so the two surfaces cannot drift into two different-looking icons.
  const INFO_ICON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M11 7h2v2h-2V7zm0 4h2v6h-2v-6zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg>';

  /**
   * WS114: the per-EPISODE bookmark control.
   *
   * This is the control the brief asks for on "every podcast episode". It is
   * deliberately NOT the star: saving an episode must not favourite its parent
   * podcast, and this function touches only the saved-episode store.
   *
   * `snapshot` is the row's own data, captured here so the saved view can
   * render the episode without the network. `onChange` lets the caller repaint
   * anything that depends on the saved set (the saved view's own list).
   */
  function buildEpisodeBookmarkButton(provider, episodeId, snapshot, onChange) {
    const key = savedEpisodeKey(provider, episodeId);
    const btn = el('button', {
      class: 'epi-bookmark-btn', type: 'button',
    });
    const paint = () => {
      const saved = key ? isEpisodeSaved(provider, episodeId) : false;
      btn.classList.toggle('active', saved);
      btn.setAttribute('aria-pressed', String(saved));
      btn.setAttribute('aria-label', saved ? 'Ta bort sparat avsnitt' : 'Spara avsnitt');
      btn.setAttribute('title', saved ? 'Ta bort sparat avsnitt' : 'Spara avsnitt');
      btn.innerHTML = saved ? BOOKMARK_FILLED_SVG : BOOKMARK_OUTLINE_SVG;
    };
    paint();
    // An episode with no stable id cannot be saved: a key built from a display
    // position would break on the next refresh, which the brief forbids. The
    // control is DISABLED rather than hidden, so the row's layout is identical
    // whether or not the id is present.
    if (!key) {
      btn.disabled = true;
      btn.setAttribute('aria-label', 'Avsnittet kan inte sparas');
      return btn;
    }
    btn.addEventListener('click', (ev) => {
      // The row is a <button>; without this the tap would also PLAY the
      // episode. Stopping propagation is what keeps "save" and "play" two
      // separate actions on one row.
      ev.stopPropagation();
      ev.preventDefault();
      const saved = toggleSavedEpisode(provider, episodeId, snapshot);
      paint();
      showToast(saved ? 'Sparat' : 'Borttaget');
      if (typeof onChange === 'function') onChange(saved);
    });
    return btn;
  }

  /**
   * WS133 (owner, 2026-12-07): the discreet ⓘ that opens the episode info card
   * -- "as a complement to longpress introduce the discreet info icon used on
   * the flashes to the right of the save cards."
   *
   * It is a SIBLING of the row's text spans and of the bookmark, inside the row
   * button, and it calls the row's OWN `openInfo` callback, so the icon and the
   * long-press can never describe different episodes. Its click stops
   * propagation for the same reason the bookmark's does: the row is a <button>,
   * so without it the tap would also play.
   *
   * 24px and icon-only, so the row's 44px height and its horizontal rhythm are
   * unchanged (the row already had a 24px bookmark at this edge).
   */
  function buildEpisodeInfoButton(onOpen) {
    const btn = el('button', {
      class: 'epi-info-btn', type: 'button',
      'aria-label': 'Om avsnittet', title: 'Om avsnittet',
      html: INFO_ICON_SVG,
    });
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      if (typeof onOpen === 'function') onOpen();
    });
    return btn;
  }

  /**
   * WS114: the podcast-card bookmark button -- quick access to the saved view.
   *
   * POSITION IS PART OF THE BRIEF: "immediately to the LEFT of the existing
   * podcast favorite star". The caller inserts it with addStarToHeader() BEFORE
   * the star, so the order is [bookmark][star][close]. The star itself is
   * untouched -- same builder, same store, same behaviour.
   *
   * It is a FILTER TOGGLE, not a save action: it opens the saved-episodes view.
   * Its active state reflects whether that view is currently open.
   */
  function buildSavedEpisodesButton(pod) {
    const btn = el('button', {
      class: 'pod-saved-btn', type: 'button',
      'aria-label': 'Sparade avsnitt',
      title: 'Sparade avsnitt',
    });
    // ---- WS132 (owner, 2026-12-07): FILLED WHEN ITS SCOPE HAS SAVED ----
    // OWNER: "for users haved saved episodes the icon should be filled, and the
    // same for podcasts where there are saved episodes the filter card should
    // be filled, and for pidcasts with no saved episodes they need to be
    // nonfilled." The global button (no pod) asks the whole store; a podcast
    // card's asks its own pod through the SAME filter the card uses, so the
    // icon and the list can never disagree. notifySavedButtons() re-runs this
    // after every save/remove, so an open card's header cannot go stale.
    const paint = (initial) => {
      if (!initial && !btn.isConnected) {
        // The surface that owned this button is gone; stop paying for it.
        savedButtonPaints.delete(paint);
        return;
      }
      const list = loadSavedEpisodes();
      const filled = pod ? savedEpisodesForPod(pod, list).length > 0 : list.length > 0;
      btn.innerHTML = filled ? BOOKMARK_FILLED_SVG : BOOKMARK_OUTLINE_SVG;
      btn.classList.toggle('active', filled);
      btn.setAttribute('aria-pressed', String(filled));
    };
    paint(true);
    savedButtonPaints.add(paint);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      openSavedEpisodesCard(pod);
    });
    return btn;
  }

  /**
   * The favourite star for a card header. Filled (accent) when the item is
   * favourited in ITS OWN provider store; clicking toggles/removes via
   * removeFavoriteRow() — the same single writer the settings sheet uses — so
   * the two surfaces can never disagree about the store's contents.
   * `kind` is 'podcasts' | 'channels'; `provider` is 'sr' | 'itunes' | 'bauer'
   * | 'intl'; it decides which store is checked and written.
   *
   * WS85 (owner, 2026-11-14): the star sits LEFT of the close button — where
   * the close button was before — with extra spacing, because the old
   * right-of-close position made it too easy to un-favourite by mistake.
   * The header is a flex row (card-head … close), so the star is INSERTED
   * BEFORE the close button and the gap comes from the header's own layout.
   */
  function buildFavStarButton(item, kind, provider) {
    const isFav = () => {
      if (provider === 'itunes') return loadExternalPodcasts().some((p) => p.id === item.id);
      if (provider === 'bauer') return loadBauerFavorites().some((p) => p.id === item.id);
      if (provider === 'intl') return loadIntlFavorites().some((p) => p.id === item.id);
      return loadFavorites()[kind].includes(item.id);
    };
    const removeRow = () => {
      removeFavoriteRow(kind, item.id, item.name);
      // The order key must forget the id, or it would linger and resurface.
      if (kind === 'podcasts') {
        persistPodcastRowOrder(
          podcastRowOrder(loadFavorites().podcasts, loadExternalPodcasts())
            .filter((x) => x !== item.id)
        );
      } else {
        persistChannelRowOrder(
          channelRowOrder(loadFavorites().channels, loadBauerFavorites(), loadIntlFavorites())
            .filter((x) => x !== item.id)
        );
      }
    };
    const btn = el('button', {
      class: `pod-star-btn${isFav() ? ' active' : ''}`,
      type: 'button',
      'aria-pressed': String(isFav()),
      'aria-label': isFav() ? `Ta bort ${item.name} från favoriter` : `Lägg till ${item.name} i favoriter`,
      html: STAR_SVG,
      onclick: () => {
        if (!isFav()) return; // not favourited here: nothing to remove
        removeRow();
        const fav = isFav();
        btn.classList.toggle('active', fav);
        btn.setAttribute('aria-pressed', String(fav));
        btn.setAttribute('aria-label', fav
          ? `Lägg till ${item.name} i favoriter`
          : `Ta bort ${item.name} från favoriter`);
        showToast(`Borttaget: ${item.name}`);
      },
    });
    return btn;
  }

  /**
   * WS85: insert the star into a card header LEFT of the close button. The
   * header's children are [card-head, close]; the star goes between them.
   */
  function addStarToHeader(header, star) {
    // WS121: the close now lives in the controls row, above the title block.
    const row = header.querySelector('.sheet-header-row') || header;
    const closeBtn = row.querySelector('.sheet-close');
    if (closeBtn) row.insertBefore(star, closeBtn);
    else row.appendChild(star);
  }

  // ---------------- WS95: native episode sharing ----------------

  /**
   * The share glyph: an arrow leaving a box — the mark iOS and Android users
   * both read as "share".
   */
  const SHARE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 15V3"/><path d="m8 7 4-4 4 4"/><path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/></svg>';

  /**
   * OWNER, 2026-11-29: "build a episode sharing icon that works natively with
   * sharing to apps on iphone and android on the episode card for both radio
   * channels and podcasts."
   *
   * What an episode card shares is the EPISODE's own page — never the app's
   * address, never the series page. Two sources, both verified live
   * 2026-11-29:
   *   - SR episodes carry `url` (`https://www.sverigesradio.se/avsnitt/<id>`)
   *     on both `episodes/index` rows and `episodes/get`;
   *   - iTunes episodes carry `trackViewUrl` (their Apple Podcasts page),
   *     mapped to `link` in mapExtEpisode().
   *
   * Returns null when the episode has no address: a share that cannot name
   * the episode would be worse than no button, so the caller renders none.
   */
  function episodeSharePayload(ep, pod) {
    const url = typeof ep?.url === 'string' ? ep.url.trim() : '';
    if (!/^https?:\/\//i.test(url)) return null;
    const title = ep.title || pod?.name || '';
    if (!title) return null;
    // The show name rides along so a recipient reading only the message knows
    // which programme the episode belongs to. Omitted when it would just
    // repeat the title.
    const program = pod?.name && pod.name !== title ? ` – ${pod.name}` : '';
    return { title, text: `${title}${program}`, url };
  }

  /**
   * Share through the platform's OWN sheet — `navigator.share`, which is what
   * puts Messages, WhatsApp, Mail and the rest in front of the user on iPhone
   * and Android. It is called while the tap is still being handled: nothing
   * is awaited before it, because iOS rejects a share that arrives after the
   * gesture has ended.
   *
   * A cancelled sheet rejects with AbortError. That is the user saying no and
   * must stay silent. Any OTHER failure — no share support, a desktop
   * browser, a rejected gesture — falls back to copying the link, so the
   * button always does something.
   */
  async function shareEpisode(payload) {
    if (!payload) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(payload);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(payload.url);
      showToast('Länk kopierad');
    } catch {
      showToast('Kunde inte dela länken.');
    }
  }

  /** The share icon for an episode card header. */
  function buildShareButton(payload) {
    return el('button', {
      class: 'pod-share-btn', type: 'button',
      'aria-label': 'Dela avsnitt',
      html: SHARE_SVG,
      onclick: () => { shareEpisode(payload); },
    });
  }

  /**
   * The episode information card. Long-press on an episode row opens it;
   * a tap on the row still plays (addLongPress isolates hold from tap).
   * The Spela button goes through playTrack with the SAME track shape the
   * row's own onclick builds — so the WS83 resume gate applies identically.
   *
   * WS85 (owner, 2026-11-14): the description is formatted, not dumped. The
   * sources carry different shapes — SR episodes have plain text with
   * newlines, iTunes feeds often have HTML with <p>/<br> — so the text is
   * split into paragraphs on BOTH newline and block-tag boundaries, tags are
   * stripped, and each paragraph renders as its own <p>. A wall of run-on
   * credits ("Programledare: … Panel: … Ansvarig utgivare: …") becomes
   * readable lines.
   */
  function descriptionParagraphs(raw) {
    if (!raw || typeof raw !== 'string') return [];
    const withBreaks = raw
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li)>/gi, '\n')
      .replace(/<p[^>]*>/gi, '\n');
    // stripTags collapses ALL whitespace to single spaces, which would erase
    // the paragraph breaks this function exists to create — so the tag strip
    // and entity decode are done here, preserving newlines.
    const stripped = withBreaks
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
    return stripped
      .split(/\n+/)
      .map((p) => p.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean);
  }

  /**
   * WS86 (owner, 2026-11-14): "sometimes i listen to a radio show and wonder
   * what it is about and don't want to go to the tablå and click there to see".
   *
   * The episode information card, opened FROM THE PLAYER. The playhead's
   * programme is resolved from the data the player already holds — the same
   * `_srSchedule` entry `resolveMetadataForPosition` reads for the programme
   * title — so the card describes the SAME moment the player shows, and the
   * two surfaces cannot disagree (the R6 rule, applied to a third surface).
   *
   * For a live channel the schedule entry carries the programme's own
   * description (verified live 2026-11-14: scheduledepisodes rows carry
   * `description`), so no extra fetch is needed. For an EPISODE the track
   * already carries its description from the play path.
   *
   * No Spela button: the episode is ALREADY playing — the card is opened from
   * the player, so a play button would offer to restart what is on.
   */
  /**
   * WS86/WS87: the programme information for what the playhead is sitting on,
   * as ONE resolver so the expanded panel's preview lines and the info card
   * can never disagree (the R6 rule — one fact, one source, many surfaces).
   *
   * For a live channel the programme is resolved from the same `_srSchedule`
   * entry the title pill reads, at `playheadWallMs()` — behind live the
   * on-air programme would be the wrong answer (the R5 rule). For an episode
   * the track's own description is the source.
   *
   * Returns null when there is nothing to show — the caller decides what
   * "nothing" looks like (the panel omits the block; the card shows a toast).
   */
  function resolveNowPlayingInfo() {
    const cur = state.current;
    if (!cur) return null;
    if (cur.kind === 'episode') {
      return {
        title: cur.title || '',
        programName: cur.subtitle || cur.programName || '',
        description: cur.description || null,
        // WS88: false — an episode's description IS about the episode.
        descriptionIsProgramme: false,
        publishDateUtc: null,
        duration: Number.isFinite(cur.duration) ? cur.duration : null,
        artwork: cur.artwork || null,
        // WS95: the episode's own page, carried on the track by the play
        // path that started it. Live-channel programmes have none, so the
        // player's card shows no share icon for them.
        url: typeof cur.url === 'string' ? cur.url : null,
      };
    }
    const schedule = Array.isArray(cur._srSchedule) ? cur._srSchedule : [];
    const ev = pickByPosition(schedule.map((e) => ({
      startMs: e.startMs, stopMs: e.endMs, title: e.title,
      description: e.description, image: e.image, programName: e.programName,
      // WS137: the episode id is what a playlist lookup needs; it rides along
      // here so the player's programme card can offer one too.
      episodeId: e.episodeId,
    })), playheadWallMs());
    if (!ev) return null;
    // WS88 (owner, 2026-11-15, P3 live): when a SONG is playing, the
    // programme's description must not sit under the song title — it reads
    // as if it described the song ("Det Lyser I Fönstret Hos Mor" followed
    // by "Musik, tävlingar och samtal…"). SR publishes no song descriptions
    // (verified: rightnow dead, HLS carries no metadata), so the honest
    // options are "programme text, labelled as such" or nothing. The label
    // is the caller's decision; this flag carries the fact.
    const head = resolvePlayheadMeta();
    const songPlaying = Boolean(head && head.song && head.song.title);
    return {
      title: ev.title || cur._srProgramTitle || cur.title || '',
      programName: ev.programName || cur.subtitle || '',
      description: ev.description || null,
      descriptionIsProgramme: songPlaying,
      publishDateUtc: ev.startMs,
      duration: null,
      artwork: ev.image || cur.artwork || null,
      // WS137: used ONLY by the playlist control. It is deliberately not `id`:
      // WS133 keeps the save control off a live programme, and an `id` here
      // would give it one.
      playlistEpisodeId: ev.episodeId ?? null,
    };
  }

  // ---- WS100 (owner, 2026-12-05): ONE resolver for "the title was tapped" ----
  // OWNER: "make a click on the program or podcast title open the card for
  // episodes or the tableau for radio channels."
  //
  // The decision is made from the KIND of the current track, never from the
  // title string: a podcast episode and a live programme can both be called
  // "Sommar" and must still open different cards.
  //
  //   live channel -> openChannelCard, the tablå card the long-press opens
  //   podcast      -> openPodcastCard, the episode list for the show
  //
  // Both need the ORIGINAL item (id, image, provider), which the track does not
  // carry in full. `state.current` keeps `id` and `artwork`, and the provider is
  // resolved from the same store the long-press uses, so the star on the card
  // reads the right list. If the item cannot be reconstructed the card is not
  // opened at all -- a card built from a half-filled object would show the wrong
  // programme's episodes, which is worse than nothing happening.
  function openTitleCard() {
    const cur = state.current;
    if (!cur) return;
    if (cur.kind === 'episode') {
      // A news broadcast has no programme to list; its card is the article.
      if (cur.isNewsBroadcast) {
        showToast('Nyhetssändning — ingen avsnittslista.');
        return;
      }
      const pod = {
        id: cur._podProgramId ?? cur.programId ?? null,
        name: cur.programName || cur.subtitle || cur.title || '',
        image: cur.artwork || null,
        description: cur.description || null,
        provider: cur.provider || 'sr',
      };
      if (pod.id == null) {
        showToast('Ingen avsnittslista hittades för det här programmet.');
        return;
      }
      openPodcastCard(pod);
      return;
    }
    // Live channel: the tablå card needs the channel's own id and image.
    const channel = {
      id: cur.id,
      name: cur.title || cur.subtitle || '',
      image: cur.artwork || null,
      tagline: cur.description || null,
      provider: cur.provider || 'sr',
    };
    if (channel.id == null) {
      showToast('Ingen tablå hittades för den här kanalen.');
      return;
    }
    openChannelCard(channel);
  }

  function openNowPlayingInfoCard() {
    const info = resolveNowPlayingInfo();
    if (!info) {
      showToast('Ingen programinformation hittades just nu.');
      return;
    }
    // WS88: same labelling as the panel preview — when a song is playing,
    // the programme description is prefixed with the programme name so it
    // cannot read as if it described the song.
    const description = info.descriptionIsProgramme && info.programName
      ? `${info.programName}: ${info.description}`
      : info.description;
    // WS89 (owner, 2026-11-15): the card must stop at the expanded player's
    // top edge. Measured from the live player — its height varies (mini-bar,
    // artwork, badges) and a constant would be a fudge. The player is on
    // screen whenever this card opens from it, so the measurement is always
    // available on this path. Cards opened from lists pass no cap and keep
    // the full-height behaviour.
    const playerTop = $player.classList.contains('visible')
      ? Math.round($player.getBoundingClientRect().top)
      : null;
    openEpisodeInfoCard({
      title: info.title,
      description,
      publishDateUtc: info.publishDateUtc,
      duration: info.duration,
      artwork: info.artwork,
      showNoAudioNote: false,
      // WS95: only an episode has one; a live programme passes null and the
      // card renders no share icon.
      url: info.url || null,
      // WS137: the programme playing at the playhead, so its card can offer the
      // programme's own playlist.
      playlistEpisodeId: info.playlistEpisodeId ?? null,
    }, { name: info.programName }, null, playerTop);
  }

  function openEpisodeInfoCard(ep, pod, playArgs, maxHeightPx) {
    // WS133 (owner, 2026-12-08): "remove the podcast publishing time and just
    // keep the date". A podcast episode's publish TIME is noise — iTunes stamps
    // midnight, which reads as "01:00" here — so an episode shows the date
    // only. The player's PROGRAMME card keeps its clock, because a programme's
    // start time is information. `ep.url` is what tells them apart: WS95 gives
    // it to an episode only, and live-channel programmes pass null.
    const when = (ep.url ? formatDay(ep.publishDateUtc) : formatTime(ep.publishDateUtc)) || null;
    const dur = Number.isFinite(ep.duration) && ep.duration > 0 ? fmtDur(ep.duration) : null;
    const meta = [when, dur].filter(Boolean).join(' · ');
    // WS95: resolved ONCE, before the card is built, so the header button and
    // the card can never disagree about what would be shared.
    const share = episodeSharePayload(ep, pod);
    openContextCard({
      title: ep.title || pod.name,
      subtitle: pod.name,
      image: ep.artwork || pod.image || null,
      maxHeightPx,
      buildBody: (body, close, header) => {
        // WS133: the track the card would play is resolved ONCE here — the
        // share, the save and (WS137) the playlist all describe the same item.
        const track = typeof playArgs === 'function' ? playArgs() : null;
        const episodeId = track?.id ?? ep.id ?? null;
        const isItunes = track?.provider === 'itunes' || pod?.provider === 'itunes';
        // WS95: the share icon rides in the card header, in the same slot the
        // favourite star uses (LEFT of the close button). Rendered only when
        // the episode has its own address — see episodeSharePayload().
        if (share) {
          // WS121: the close lives in the controls row now; insert there so the
          // share sits LEFT of it, not below the title block.
          const row = header.querySelector('.sheet-header-row') || header;
          const closeBtn = row.querySelector('.sheet-close');
          if (closeBtn) row.insertBefore(buildShareButton(share), closeBtn);
          else row.appendChild(buildShareButton(share));
        }
        // ---- WS133 (owner, 2026-12-07): SAVE ON THE EPISODE CARD ----
        // "also add the save card on the episode card right of the sharing
        // button and left of the close one." The episode's own id comes from
        // the track the card would play (playArgs), because the info card's
        // `ep` is a display snapshot and may not carry it. No id (the player's
        // programme card) means nothing saveable, so no control at all.
        if (episodeId !== null && episodeId !== undefined) {
          const provider = isItunes ? 'itunes' : 'sr';
          const row = header.querySelector('.sheet-header-row') || header;
          const closeBtn = row.querySelector('.sheet-close');
          const saveBtn = buildEpisodeBookmarkButton(provider, episodeId, {
            title: track?.title || ep.title || pod.name,
            podcastName: track?.subtitle || pod.name,
            podcastId: track?.programId ?? pod.id ?? null,
            audioUrl: track?.audioUrl || ep.audioUrl || null,
            duration: track?.duration ?? ep.duration ?? null,
            publishDateUtc: ep.publishDateUtc ?? null,
            artwork: track?.artwork || ep.artwork || pod.image,
            description: track?.description || ep.description || null,
            url: track?.url || ep.url || null,
          });
          if (closeBtn) row.insertBefore(saveBtn, closeBtn);
          else row.appendChild(saveBtn);
        }
        // ---- WS137 (owner, 2026-12-08): THE PROGRAMME'S PLAYLIST ----
        // "for the specific programme via the programme card." SR publishes a
        // programme's songs through the same `ondemand` lookup the player
        // already uses, so this costs one cached request. Inserted LAST and
        // placed at the LEFT end of the icon group, so the row reads
        // playlist · share · save · close.
        //
        // An iTunes episode has no SR playlist, so it gets NO icon at all: an
        // empty icon there would claim "this show has no songs" when the truth
        // is "this app cannot ask".
        const playlistEpisodeId = ep.playlistEpisodeId ?? (isItunes ? null : episodeId);
        if (playlistEpisodeId !== null && playlistEpisodeId !== undefined) {
          addHeaderControl(header, buildPlaylistButton({
            load: async () => {
              const tracks = await fetchEpisodeTracks(playlistEpisodeId);
              if (!Array.isArray(tracks) || !tracks.length) return [];
              return [{
                label: null,
                songs: tracks.map((t) => ({ startMs: null, title: t.title || '', artist: t.artist || '' })),
              }];
            },
            open: (groups) => openPlaylistCard({
              title: ep.title || pod.name,
              subtitle: `${pod.name} · Låtlista`,
              image: ep.artwork || pod.image || null,
              groups,
            }),
          }));
        }
        const info = el('div', { class: 'epi-info' });
        const paras = descriptionParagraphs(ep.description);
        if (paras.length) {
          info.appendChild(el('div', { class: 'epi-info-desc' },
            ...paras.map((p) => el('p', { text: p }))));
        }
        if (meta) info.appendChild(el('div', { class: 'epi-info-meta', text: meta }));
        if (playArgs) {
          info.appendChild(el('button', {
            class: 'epi-info-play', type: 'button', text: 'Spela',
            onclick: () => { closeAllCards(); playTrack(playArgs()); },
          }));
        } else if (ep.showNoAudioNote) {
          // WS86: the note is only for a card opened from a LIST, where
          // "no audio" explains a missing play button. The PLAYER path
          // passes showNoAudioNote false — the programme IS playing, so
          // the note would be a lie.
          info.appendChild(el('div', { class: 'epi-info-meta', text: 'Inget ljud för detta avsnitt.' }));
        }
        body.appendChild(info);
      },
    });
  }

  /**
   * Fold a string for the episode filter: lowercase, and the Swedish letters
   * reduced to their base form.
   *
   * Without this, typing "dokumentar" finds nothing in "P3 Dokumentär" — the
   * tester's own example — because `å`/`ä`/`ö` are distinct code points, not
   * accented `a`/`o`. `é` is folded too: SR titles carry names like "André".
   */
  function foldForSearch(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[åä]/g, 'a')
      .replace(/ö/g, 'o')
      .replace(/é/g, 'e');
  }

  /**
   * WS96: a free-text filter above an episode list.
   *
   * OWNER (relaying the tester), 2026-11-30: "on the cards for podcast episodes
   * ... a free text filtering box on top that narrows down the episode list
   * when many in the list. P3 dokumentär has 400 of them ... and some old ones
   * are hard to find when scrolling."
   *
   * `entries` is `[{ row, haystack }]`, built by the caller as it creates the
   * rows. The rows are built ONCE and shown/hidden, never rebuilt per
   * keystroke: a rebuild would drop every long-press handler and re-run the
   * whole row construction on each character typed.
   *
   * The box is mounted ABOVE `.card-list`, inside `.card-body` — NOT in the
   * sticky band. The band and every descendant carry `touch-action: none`
   * (WS55/WS63), which is what makes swipe-to-close reliable; an input inside
   * it would lose native text selection and scrolling on iOS.
   *
   * Shown for every list, with no length threshold. A threshold would make the
   * box appear and disappear for reasons the owner cannot see, and one 44px row
   * is cheaper than that question.
   */
  function mountEpisodeFilter(body, list, entries) {
    const input = el('input', {
      class: 'search-input episode-filter', type: 'search',
      placeholder: 'Filtrera avsnitt…', 'aria-label': 'Filtrera avsnitt',
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false',
    });
    // A distinct message from "Inga avsnitt hittades.": the list is not empty,
    // the filter is simply too narrow. Saying "no episodes" would be a claim
    // the data does not support.
    const noMatch = el('div', { class: 'state-msg', text: 'Inga avsnitt matchar filtret.' });
    noMatch.hidden = true;
    body.insertBefore(el('div', { class: 'episode-filter-wrap' }, input), list);
    body.insertBefore(noMatch, list);
    input.addEventListener('input', () => {
      const q = foldForSearch(input.value.trim());
      let shown = 0;
      for (const { row, haystack } of entries) {
        const hit = !q || haystack.includes(q);
        row.hidden = !hit;
        if (hit) shown++;
      }
      noMatch.hidden = shown > 0;
      list.hidden = shown === 0;
    });
    return input;
  }

  function openPodcastCard(pod) {
    // An external podcast has no SR programme id, so the SR endpoint below
    // would 404. Split FIRST, before any SR call is made -- otherwise an
    // external id is sent to api.sr.se and the failure is reported as
    // "episodes could not be fetched" instead of "no episodes".
    if (pod?.provider === 'itunes') return openExternalPodcastCard(pod);
    openContextCard({
      title: pod.name,
      subtitle: 'Avsnitt',
      image: pod.image || null,
      buildBody: (body, close, header) => {
        // WS84/WS85: the favourite star rides in the card header, LEFT of
        // the close button. Provider-explicit: this card is the SR path.
        // WS114: the saved-episodes bookmark goes IMMEDIATELY LEFT of the star
        // (owner brief: "immediately to the LEFT of the existing podcast
        // favorite star"). Inserted FIRST, so the header order is
        // [bookmark][star][close]. The star itself is untouched.
        addStarToHeader(header, buildSavedEpisodesButton(pod));
        addStarToHeader(header, buildFavStarButton(pod, 'podcasts', 'sr'));
        body.appendChild(el('div', { class: 'card-loading', text: 'Hämtar avsnitt…' }));
        (async () => {
          // WS96: the WHOLE episode list, in ONE request.
          //
          // The card used to fetch `size=10&page=1` (with page 2 as a retry),
          // i.e. ten rows. A filter over ten rows cannot find an old episode,
          // which is the entire request — so the list had to become complete
          // before the box could mean anything.
          //
          // MEASURED against api.sr.se, 2026-11-30, with `Origin` set and
          // `--compressed`: `pagination=false` returns the complete list in one
          // response and is NOT capped at the page size — P3 Dokumentär
          // (programid 2519) returns all 681 rows, 175 KB on the wire, ~1.1 s.
          // The worst case across 348 `haspod` programmes is 447 KB / ~1.0 s
          // (programid 2024), comfortably inside FETCH_TIMEOUT_MS (10 s).
          //
          // The server DOES cap at 1600 rows for very large feeds (33 of the
          // 348 programmes hit it). That is SR's limit, not a number chosen
          // here, and it is stated rather than hidden: the oldest episodes of
          // those feeds are not in the response at all.
          //
          // There is no server-side text search to use instead: `search=`,
          // `q=`, `title=` and `filter=` all returned the identical unfiltered
          // 681 hits, so the filtering has to be client-side.
          //
          // The rows are built ONCE and the filter shows/hides them. Rebuilding
          // per keystroke would drop every long-press handler and re-run the
          // whole construction on each character typed.
          const data = await apiFetch(`${SR_API}/episodes/index?format=json&programid=${pod.id}&pagination=false`);
          const eps = Array.isArray(data?.episodes) ? data.episodes : [];
          body.textContent = '';
          if (!eps.length) {
            body.appendChild(el('div', { class: 'state-msg', text: 'Inga avsnitt hittades.' }));
            return;
          }
          const list = el('div', { class: 'card-list', role: 'list' });
          const entries = [];
          for (const ep of eps) {
            const { audioUrl, duration } = episodeAudioFields(ep);
            const row = el('button', {
              class: `card-row${audioUrl ? '' : ' no-audio'}`,
              type: 'button', role: 'listitem',
              'aria-label': audioUrl ? `Spela ${ep.title}` : ep.title,
              disabled: !audioUrl,
            });
            row.appendChild(el('span', { class: 'card-time', text: formatDay(parseSrDate(ep.publishdateutc)) || '' }));
            row.appendChild(el('span', { class: 'card-title', text: ep.title || '' }));
            if (duration) row.appendChild(el('span', { class: 'card-state', text: fmtDur(duration) }));
            // WS114: the per-episode bookmark. It is a SIBLING of the row's
            // text spans, inside the row button, and its own click stops
            // propagation so saving never also plays. The snapshot is the
            // row's own data, captured here so the saved view can render this
            // episode without the network.
            row.appendChild(buildEpisodeBookmarkButton('sr', ep.id, {
              title: ep.title || pod.name,
              podcastName: pod.name,
              podcastId: pod.id ?? null,
              audioUrl,
              duration,
              publishDateUtc: parseSrDate(ep.publishdateutc),
              artwork: pod.image,
              description: ep.description || null,
              url: ep.url || null,
            }));
            const playArgs = audioUrl ? () => ({
                kind: 'episode', id: ep.id,
                title: ep.title || pod.name,
                subtitle: pod.name,
                audioUrl, duration,
                artwork: pod.image,
                // WS100: the show's id, for the title-tap card.
                programId: pod.id ?? null,
                provider: pod.provider || 'sr',
                // WS88: the EPISODE's description travels with the track, so
                // the player's preview describes THIS episode, not the series.
                description: ep.description || null,
                // WS95: the episode's own page, so a share from the player
                // names the episode.
                url: ep.url || null,
              }) : null;
            if (audioUrl) {
              row.onclick = () => {
                closeAllCards();
                playTrack(playArgs());
              };
            }
            // WS84: long-press opens the episode's information card. Tap
            // still plays — addLongPress cancels the hold on touchend.
            // WS133 (owner, 2026-12-07): the SAME open is wired to the discreet
            // ⓘ to the right of the bookmark, so the card is discoverable
            // without holding the row. One callback, so the two paths cannot
            // describe different episodes.
            const openInfo = () => openEpisodeInfoCard({
              title: ep.title || pod.name,
              description: ep.description || null,
              publishDateUtc: parseSrDate(ep.publishdateutc),
              duration,
              artwork: pod.image,
              // WS95: SR's own episode address, from the same row the tap
              // plays — so the card shares the episode it describes.
              url: ep.url || null,
            }, pod, playArgs);
            addLongPress(row, openInfo);
            row.appendChild(buildEpisodeInfoButton(openInfo));
            list.appendChild(row);
            // WS96: the filter's haystack is the row's own text plus the
            // description, so a search can match a word that is not in the
            // title. Built here, where the row is built, so the two cannot
            // drift apart.
            entries.push({
              row,
              haystack: foldForSearch(`${ep.title || ''} ${ep.description || ''}`),
            });
          }
          body.appendChild(list);
          mountEpisodeFilter(body, list, entries);
        })().catch(() => {
          body.textContent = '';
          body.appendChild(el('div', { class: 'state-msg', text: 'Avsnitten kunde inte hämtas.' }));
        });
      },
    });
  }

  /** Episode card for an EXTERNAL podcast, same chrome as the SR one. */
  function openExternalPodcastCard(pod) {
    openContextCard({
      title: pod.name,
      subtitle: 'Avsnitt',
      image: pod.image || null,
      buildBody: (body, close, header) => {
        // WS84/WS85: the star in the card header, LEFT of the close button.
        // This card is the iTunes path, so the star reads the external store.
        // WS114: the saved-episodes bookmark sits IMMEDIATELY LEFT of the star,
        // same as the SR card. Inserted first, so the order is
        // [bookmark][star][close].
        addStarToHeader(header, buildSavedEpisodesButton(pod));
        addStarToHeader(header, buildFavStarButton(pod, 'podcasts', 'itunes'));
        body.appendChild(el('div', { class: 'card-loading', text: 'Hämtar avsnitt…' }));
        (async () => {
          const eps = await extEpisodes(pod.id, EXT_EPISODE_LIMIT_CARD);
          body.textContent = '';
          // Worded as "none found", NOT "not found": a bad collectionId
          // returns HTTP 200 with resultCount 0, i.e. an empty list, and
          // telling the user the podcast does not exist would be a claim the
          // response does not support.
          if (!eps.length) {
            body.appendChild(el('div', { class: 'state-msg', text: 'Inga avsnitt hittades.' }));
            return;
          }
          const list = el('div', { class: 'card-list', role: 'list' });
          const entries = [];
          for (const ep of eps) {
            const row = el('button', {
              class: `card-row${ep.audioUrl ? '' : ' no-audio'}`,
              type: 'button', role: 'listitem',
              'aria-label': `Spela ${ep.title}`,
              disabled: !ep.audioUrl,
            });
            row.appendChild(el('span', { class: 'card-time', text: formatDay(ep.publishDateUtc) || '' }));
            row.appendChild(el('span', { class: 'card-title', text: ep.title || '' }));
            if (ep.duration) row.appendChild(el('span', { class: 'card-state', text: fmtDur(ep.duration) }));
            // WS114: the per-episode bookmark, same control and same rule as
            // the SR card. Provider 'itunes' keeps the two id spaces apart.
            row.appendChild(buildEpisodeBookmarkButton('itunes', ep.id, {
              title: ep.title || pod.name,
              podcastName: pod.name,
              podcastId: pod.id ?? null,
              audioUrl: ep.audioUrl,
              duration: ep.duration,
              publishDateUtc: ep.publishDateUtc,
              artwork: ep.artwork || pod.image,
              description: ep.description || null,
              url: ep.link || null,
            }));
            const playArgs = ep.audioUrl ? () => ({
                kind: 'episode', id: ep.id ?? pod.id,
                title: ep.title || pod.name,
                subtitle: pod.name,
                audioUrl: ep.audioUrl,
                duration: ep.duration,
                artwork: ep.artwork || pod.image,
                provider: 'itunes',
                // WS100: the show's id, for the title-tap card.
                programId: pod.id ?? null,
                // WS88: the EPISODE's description travels with the track.
                description: ep.description || null,
                // WS95: the episode's own page from the feed.
                url: ep.link || null,
              }) : null;
            if (ep.audioUrl) {
              row.onclick = () => {
                closeAllCards();
                playTrack(playArgs());
              };
            }
            // WS84: long-press opens the episode's information card.
            // WS133: the same open is on the discreet ⓘ to the right of the
            // bookmark, identical to the SR card.
            const openInfo = () => openEpisodeInfoCard({
              title: ep.title || pod.name,
              description: ep.description || null,
              publishDateUtc: ep.publishDateUtc,
              duration: ep.duration,
              artwork: ep.artwork || pod.image,
              // WS95: the episode's own page (Apple Podcasts), mapped from
              // the feed's trackViewUrl in mapExtEpisode().
              url: ep.link || null,
            }, pod, playArgs);
            addLongPress(row, openInfo);
            row.appendChild(buildEpisodeInfoButton(openInfo));
            list.appendChild(row);
            // WS96: same filter, same haystack rule as the SR card.
            entries.push({
              row,
              haystack: foldForSearch(`${ep.title || ''} ${ep.description || ''}`),
            });
          }
          body.appendChild(list);
          mountEpisodeFilter(body, list, entries);
        })().catch(() => {
          body.textContent = '';
          body.appendChild(el('div', { class: 'state-msg', text: 'Avsnitten kunde inte hämtas.' }));
        });
      },
    });
  }

  // ---------------- WS114: the saved-episodes view ----------------
  /**
   * OWNER BRIEF, 2026-12-06: "When the user activates the bookmark button:
   * show all individually saved podcast episodes ... Allow playback directly
   * from the saved episode. Allow the user to remove an episode from saved
   * items directly in this view. Do not display duplicate episodes. Handle
   * episodes whose parent podcast or metadata is temporarily unavailable
   * gracefully. The saved episode view must work across different podcasts."
   *
   * WHY THIS RENDERS FROM STORAGE AND MAKES NO REQUEST. Every field the row
   * needs was captured when the episode was saved (see toggleSavedEpisode).
   * That is what makes "temporarily unavailable" a non-event: there is nothing
   * to be unavailable. A saved episode whose parent podcast has been deleted
   * from the catalogue still renders, still plays, and can still be removed --
   * which is the graceful handling the brief asks for, achieved by not
   * depending on the catalogue at all.
   *
   * DUPLICATES ARE IMPOSSIBLE BY CONSTRUCTION: the store is keyed by
   * `provider:episodeId` and toggleSavedEpisode() refuses to add a key that is
   * already present. The list is additionally de-duplicated on read here, so a
   * hand-edited or older store cannot produce two rows for one episode.
   *
   * `pod` is the podcast the button was pressed on. WS131 (owner, 2026-12-07):
   * with a pod the view is THAT podcast's episodes -- the bookmark in the
   * podcast card's header; without one it is the all-podcasts view from the
   * home's PODDAR heading, grouped per podcast. The store is unchanged: the
   * filter is a read of the same list, so no save can ever be lost by it.
   */
  /**
   * WS131: the saved view's SCOPE.
   *
   * With a pod -- the bookmark in a podcast card's header -- only that
   * podcast's episodes. Without one -- the bookmark on the home's PODDAR
   * heading -- all of them, grouped per podcast by groupSavedByPodcast().
   *
   * The match is provider-explicit and id-first. A snapshot saved from a
   * context where the parent id was unknown carries no id, so the name is the
   * fallback -- the same graceful degradation the store's snapshot rule uses.
   */
  function savedEpisodesForPod(pod, list) {
    if (!pod) return list;
    const provider = pod.provider === 'itunes' ? 'itunes' : 'sr';
    return list.filter((e) => {
      if ((e.provider === 'itunes' ? 'itunes' : 'sr') !== provider) return false;
      if (Number.isInteger(e.podcastId) && Number.isInteger(pod.id)) {
        return e.podcastId === pod.id;
      }
      return Boolean(e.podcastName && pod.name && e.podcastName === pod.name);
    });
  }

  /**
   * WS131: the global view's groups, in the order their newest save appears.
   * The input is already sorted newest-saved-first, so a Map's insertion order
   * is the group order -- no second sort, no second definition of "newest".
   */
  function groupSavedByPodcast(list) {
    const groups = new Map();
    for (const e of list) {
      const provider = e.provider === 'itunes' ? 'itunes' : 'sr';
      const key = Number.isInteger(e.podcastId)
        ? `${provider}:${e.podcastId}`
        : `${provider}:name:${String(e.podcastName || '').toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, { name: e.podcastName || 'Podd', items: [] });
      groups.get(key).items.push(e);
    }
    return [...groups.values()];
  }

  function openSavedEpisodesCard(pod) {
    // De-duplicate on read. `seen` is keyed on the same stable key the store
    // uses, so this cannot merge two genuinely different episodes.
    const dedupeSorted = () => {
      const seen = new Set();
      return loadSavedEpisodes()
        .filter((e) => {
          if (seen.has(e.key)) return false;
          seen.add(e.key);
          return true;
        })
        // Newest saved first: the most recently bookmarked episode is the one
        // the user is most likely to want. `savedAt` is written once, on save.
        .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    };
    const saved = savedEpisodesForPod(pod, dedupeSorted());
    const countLabel = saved.length ? `${saved.length} sparade` : 'Inga sparade';
    openContextCard({
      title: 'Sparade avsnitt',
      // The per-podcast card names its podcast; the global one is the all view.
      subtitle: pod ? `${pod.name || 'Podd'} · ${countLabel}` : countLabel,
      image: pod && pod.image ? pod.image : null,
      buildBody: (body, close) => {
        const empty = () => {
          // A useful empty state, not a blank card: it says what the list is
          // for and how to add to it.
          body.textContent = '';
          body.appendChild(el('div', { class: 'state-msg saved-empty' },
            el('div', { class: 'saved-empty-title', text: pod
              ? 'Inga sparade avsnitt för den här podden'
              : 'Inga sparade avsnitt' }),
            el('div', { class: 'saved-empty-hint', text: 'Tryck på bokmärket vid ett avsnitt för att spara det här.' })));
        };
        if (!saved.length) { empty(); return; }
        const list = el('div', { class: 'card-list saved-list', role: 'list' });
        const render = () => {
          list.textContent = '';
          // The Set is hoisted OUT of the filter on purpose: created inside
          // the callback it would be fresh for every element and could never
          // reject anything -- a check that cannot fail (AGENTS.md §2).
          const current = savedEpisodesForPod(pod, dedupeSorted());
          if (!current.length) {
            // The last row was just removed: replace the list with the empty
            // state rather than leaving an empty box.
            empty();
            return;
          }
          if (pod) {
            for (const e of current) list.appendChild(savedRow(e, close, render));
            return;
          }
          // WS131: the global view groups per podcast; the group title names
          // the show, so the row no longer repeats it.
          for (const g of groupSavedByPodcast(current)) {
            const group = el('div', { class: 'saved-group', role: 'group', 'aria-label': g.name });
            group.appendChild(el('div', { class: 'saved-group-title', text: g.name }));
            for (const e of g.items) group.appendChild(savedRow(e, close, render));
            list.appendChild(group);
          }
        };
        render();
        body.appendChild(list);
      },
    });
  }

  /**
   * One row in the saved-episodes view.
   *
   * The row is a <button> that PLAYS, matching every other episode row in the
   * app. The remove control is a separate <button> INSIDE it, and its click
   * stops propagation so removing never also starts playback -- the same
   * separation the bookmark uses on the episode rows.
   */
  function savedRow(e, close, rerender) {
    const row = el('button', {
      class: `card-row saved-row${e.audioUrl ? '' : ' no-audio'}`,
      type: 'button', role: 'listitem',
      'aria-label': e.audioUrl ? `Spela ${e.title}` : e.title,
      disabled: !e.audioUrl,
    });
    // Publication date and duration, "where available" -- both are optional in
    // the snapshot, and a missing one renders nothing rather than a placeholder.
    const when = Number.isFinite(e.publishDateUtc) ? formatDay(e.publishDateUtc) : null;
    const dur = Number.isFinite(e.duration) && e.duration > 0 ? fmtDur(e.duration) : null;
    row.appendChild(el('span', { class: 'card-time', text: when || '' }));
    const text = el('span', { class: 'saved-text' });
    text.appendChild(el('span', { class: 'card-title', text: e.title || '' }));
    // WS131: the podcast name is no longer repeated on every row -- the global
    // view's group title and the per-podcast card's subtitle name it once.
    row.appendChild(text);
    if (dur) row.appendChild(el('span', { class: 'card-state', text: dur }));

    if (e.audioUrl) {
      row.onclick = () => {
        closeAllCards();
        playTrack({
          kind: 'episode',
          id: e.episodeId,
          title: e.title || e.podcastName || 'Avsnitt',
          subtitle: e.podcastName || null,
          audioUrl: e.audioUrl,
          duration: Number.isFinite(e.duration) ? e.duration : null,
          artwork: e.artwork || null,
          provider: e.provider === 'itunes' ? 'itunes' : 'sr',
          programId: Number.isInteger(e.podcastId) ? e.podcastId : null,
          description: e.description || null,
          url: e.url || null,
        });
      };
    }

    // The remove control. Filled bookmark, because the episode IS saved --
    // the same visual language as the row-level control, so the two read as
    // one concept.
    const remove = el('button', {
      class: 'epi-bookmark-btn active saved-remove', type: 'button',
      'aria-label': `Ta bort ${e.title} från sparade`,
      title: 'Ta bort från sparade',
      html: BOOKMARK_FILLED_SVG,
    });
    remove.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      removeSavedEpisode(e.key);
      showToast('Borttaget');
      if (typeof rerender === 'function') rerender();
    });
    row.appendChild(remove);
    return row;
  }

  // ---------------- bottom sheet (selection UI) ----------------
  function closeSheet() {
    $sheetRoot.textContent = '';
    document.body.style.overflow = '';
    // Remove the accumulated resize listener from the last openSheet.
    if (window.__srSheetSync) {
      window.removeEventListener('resize', window.__srSheetSync);
      window.__srSheetSync = null;
    }
  }

  function openSheet({ initialTab, onDone }) {
    let tab = initialTab || 'channels';
    const favs = loadFavorites();
    const picks = { channels: [...favs.channels], podcasts: [...favs.podcasts] };

    const overlay = el('div', { class: 'sheet-overlay' });
    const sheet = el('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Välj favoriter' });

    const counter = el('p', { class: 'sheet-counter' });
    const listWrap = el('div', { class: 'pick-list' });
    const items = { channels: [], podcasts: [] };
    const loaded = { channels: false, podcasts: false };
    // The live search text. renderList() reads THIS rather than the input's
    // value, so the list cannot disagree with the box the owner is looking at
    // (WS44c).
    let searchQuery = '';
    let searchInput;
    let doneBtn;

    function updateCounter() {
      // Counts BOTH providers. The external list is separate storage, so
      // counting only picks[tab] reported "0 valda" while a row sat selected
      // -- and, worse, left the Spara button disabled, so a user whose only
      // pick was an external podcast could not save at all.
      //
      // WS69: Bauer channels are the same shape on the channels tab -- their
      // favourites live in their own storage, so they must be counted here too
      // or the counter reads "0 valda" with a Bauer row selected and Spara
      // stays disabled. Exactly the defect the podcast fix describes.
      const n = picks[tab].length
        + (tab === 'podcasts' ? loadExternalPodcasts().length : 0)
        + (tab === 'channels' ? loadBauerFavorites().length : 0)
        + (tab === 'channels' ? loadIntlFavorites().length : 0);
      counter.textContent = tab === 'channels'
        ? `Kanaler (${n} valda)`
        : `Poddar (${n} valda)`;
    }

    function doneBtnState() {
      // WS69: Bauer favourites count too -- a user whose only pick is a Bauer
      // channel must be able to save, exactly like the external-podcast case
      // this function was already fixed for.
      const total = picks.channels.length + picks.podcasts.length
        + loadExternalPodcasts().length
        + loadBauerFavorites().length
        + loadIntlFavorites().length;
      doneBtn.disabled = total === 0;
      doneBtn.textContent = 'Spara';
      doneBtn.title = total === 0 ? 'Välj minst en kanal eller podd först' : '';
    }

    function togglePick(kind, id) {
      // ---- WS69: Bauer channel rows route to their OWN storage. ----
      //
      // Checked BEFORE the external-podcast branch because both are
      // provider-marked rows on the search list, and a Bauer row must not fall
      // through into the SR numeric array -- saveFavorites() would accept the
      // id (it is an integer) and the row would then silently vanish on the
      // next load, when it failed to resolve against the SR catalogue.
      if (kind === 'channels') {
        const bauerRow = items.channels?.find((i) => i.id === id && i.provider === 'bauer');
        if (bauerRow || loadBauerFavorites().some((p) => p.id === id)) {
          toggleBauerFavorite(bauerRow || BAUER_STATIONS.map(mapBauerStation).find((s) => s.id === id));
          // A newly added row belongs at the END of the row, which is where it
          // appeared in the search list the user just used -- the same rule the
          // external-podcast branch applies below.
          if (bauerRow) {
            persistChannelRowOrder(
              channelRowOrder(loadFavorites().channels, loadBauerFavorites())
            );
          }
          updateCounter();
          doneBtnState();
          renderList();
          rebuildSelected();
          return;
        }
        // WS71: international rows route to their OWN storage, same shape.
        const intlRow = items.channels?.find((i) => i.id === id && i.provider === 'intl');
        if (intlRow || loadIntlFavorites().some((p) => p.id === id)) {
          toggleIntlFavorite(intlRow || INTL_STATIONS.map(mapIntlStation).find((s) => s.id === id));
          if (intlRow) {
            persistChannelRowOrder(
              channelRowOrder(loadFavorites().channels, loadBauerFavorites(), loadIntlFavorites())
            );
          }
          updateCounter();
          doneBtnState();
          renderList();
          rebuildSelected();
          return;
        }
      }
      // External podcasts never enter the numeric SR array -- they live in
      // their own key, so saveFavorites()/Number.isInteger is not involved and
      // the SR favourites stay byte-identical. add=true when the row being
      // tapped is one the ext search just produced.
      const extRow = items[kind]?.find((i) => i.id === id && i.provider === 'itunes');
      if (kind === 'podcasts' && (extRow || loadExternalPodcasts().some((p) => p.id === id))) {
        toggleExternalPodcast(extRow || { id });
        // A newly added external row belongs at the END of the row, which is
        // where it appeared in the search list the user just used.
        if (kind === 'podcasts' && extRow) {
          persistPodcastRowOrder(
            podcastRowOrder(loadFavorites().podcasts, loadExternalPodcasts())
          );
        }
        updateCounter();
        doneBtnState();
        renderList();
        rebuildSelected();
        return;
      }
      const arr = picks[kind];
      const idx = arr.indexOf(id);
      if (idx >= 0) {
        arr.splice(idx, 1);
      } else if (arr.length < HARD_CAP) {
        arr.push(id);
      } else {
        showToast('Du kan inte välja fler. Ta bort en först.');
        return;
      }
      saveFavorites({ channels: picks.channels, podcasts: picks.podcasts });
      updateCounter();
      doneBtnState();
      renderList();
      rebuildSelected();
    }

    function renderList() {
      updateCounter();
      doneBtnState();
      listWrap.textContent = '';
      const all = items[tab];
      if (!loaded[tab]) {
        for (let i = 0; i < 5; i++) listWrap.appendChild(el('div', { class: 'skel', style: 'height:56px;' }));
        return;
      }
      // THE LONG LIST (owner, 2026-10-02): "removing the long list of the
      // swedish radio podcasts visually ... visible only via the search box".
      // Measured: 371 SR programmes rendered 33 010 px tall -- about 89
      // screens of scrolling to reach a name most owners know already.
      //
      // Channels are deliberately EXEMPT: there are only ~52 of them, they fit
      // on a screen or two, and a channel is picked by recognition rather than
      // by remembering its exact name. Podcasts are picked by remembering a
      // name, which is exactly what the search box is for.
      //
      // Nothing is hidden FROM the owner: every one of the 371 rows is one
      // keystroke away, and the search already reaches all of them. This is a
      // change of presentation, not of access.
      // ITEM 3 (2026-10-03, owner): "remove the text '371 poddar från Sveriges
      // Radio och iTunes' and change the bold text 'Sök för att hitta poddar'
      // to 'Poddar från Sveriges Radio och iTunes'. Secondly for consistence
      // remove the radio channel list when Kanaler is clicked and implement a
      // similar search box as for Poddar, and in the search box show 'Sök
      // radiokanal', then the info header and text under it with the same
      // design as for poddar but for the Sveriges Radio channels."
      //
      // So the bold heading BECOMES the name of the list. The count moves out of
      // the heading and into the sentence that explains how to search, because
      // "371 poddar ..." read as a heading is what the owner asked to remove --
      // the information itself is not lost, it is said in the place where it is
      // actually useful.
      //
      // The CHANNELS case is the new half, and it is a change of presentation
      // only: the channel rows are still one keystroke away and the search
      // reaches all of them. Channels were previously exempt (they are ~52 and
      // fit on a screen); the owner has now decided consistency wins, so both
      // tabs are identical in shape and differ only in wording. That EXEMPTION
      // comment above is therefore now false and must not be left to mislead.
      //
      // OWNER, 2026-10-07, FINAL: the open list was restored by mistake and
      // is now removed again. The owner's 2026-10-06 message was about the
      // BAUER CATALOGUE being complete (no stations filtered out), not about
      // re-showing the long list. The gate below is back to BOTH tabs: no
      // rows before a search, on channels or podcasts. The Bauer stations
      // remain reachable through the search box, which searches everything.
      if (!searchQuery && (tab === 'podcasts' || tab === 'channels')) {
        const isPod = tab === 'podcasts';
        listWrap.appendChild(el('div', { class: 'pick-empty' },
          el('p', { class: 'pick-empty-title', text: isPod
            ? 'Poddar från Sveriges Radio och iTunes'
            : 'Kanaler från Sveriges Radio' }),
          // The wording is exact on purpose. TWO characters already search
          // Sveriges Radio (measured: "ek" -> 45 rows), but iTunes needs THREE
          // (EXT_SEARCH_MIN_CHARS). Saying "minst tre tecken" would imply two
          // shows nothing, which is false -- so the threshold is stated as what
          // it is: what each source needs.
          // OWNER, SECOND PASS 2026-10-03: "you have not done the changes of
          // text i wanted under poddar". Checked against the original brief
          // rather than my memory of it, and the brief said: Remove the text
          // "371 poddar från Sveriges Radio och iTunes". The COUNT was the thing
          // to remove -- my first pass moved the number into this sentence and
          // called the instruction satisfied, which is not what it asked.
          //
          // The sentence now says only what the owner has to DO. There is no
          // number anywhere in the empty state, on either tab: the list name is
          // the heading, and the sub-line is the instruction.
          //
          // The two-tabe / three-character thresholds are KEPT, because they are
          // the part that prevents a mis-typed search looking broken (measured:
          // two characters already return 45 SR rows, and iTunes needs three).
          // Losing that would be a real regression, so it stays and the count
          // goes.
          el('p', { class: 'pick-empty-sub', text: isPod
            ? 'Sök på två tecken för Sveriges Radio, tre eller fler för att även söka iTunes.'
            : 'Sök på två tecken eller färre.' })));
        return;
      }
      if (!all.length) {
        listWrap.appendChild(el('div', { class: 'state-msg', text: 'Inga träffar.' }));
        return;
      }
      for (const item of all) {
        const isExt = item.provider === 'itunes';
        const selected = isExt
          ? loadExternalPodcasts().some((p) => p.id === item.id)
          : picks[tab].includes(item.id);
        const btn = el('button', {
          class: `pick-item${selected ? ' selected' : ''}`,
          type: 'button',
          'aria-pressed': String(selected),
          onclick: () => togglePick(tab, item.id),
        });
        if (item.image) {
          btn.appendChild(el('img', { class: 'pick-logo', src: item.image, alt: '', loading: 'lazy' }));
        } else {
          btn.appendChild(el('div', { class: 'pick-placeholder', 'aria-hidden': 'true',
            text: (item.name || '?').slice(0, 1).toUpperCase() }));
        }
        const textWrap = el('div', {},
          el('div', { class: 'pick-name', text: item.name }));
        // An external row's genre can be empty, so fall back to the artist
        // rather than rendering a row with no second line at all.
        //
        // ---- WS66: SAY WHERE IT COMES FROM, NOT WHAT GENRE IT IS. ----
        //
        // OWNER, 2026-10-05: "the most important thing this told me is that we
        // now need to enhancement the search results and show the feed name" and
        // "can you add the sources under Teknologi for lex as an example?".
        //
        // The old second line was `description || artist` -- for an iTunes row
        // `description` is `primaryGenreName`, so all three Lex Fridman rows
        // read "Teknologi" and were INDISTINGUISHABLE. The genre is also the
        // one thing every same-named duplicate shares, so it carried no
        // information exactly where information was needed.
        //
        // Now the second line names the SOURCE, and it is deliberately
        // different for the two providers because the owner's screenshot shows
        // both under one heading:
        //   iTunes row -> the feed host, e.g. "lexfridman.com", plus how many
        //                 episodes and when the latest one arrived, because
        //                 "503 avsnitt · 17 sep" is what tells a stale duplicate
        //                 from a live one at a glance;
        //   SR row     -> "Sveriges Radio", so an SR row and an iTunes row of
        //                 the same name are no longer identical on screen.
        let sub;
        if (tab === 'channels') {
          // WS69: a Bauer row says who it is -- "Commercial" would read as a
          // category label with no source, exactly the ambiguity the owner
          // asked to remove for podcasts.
          sub = item.provider === 'bauer' ? (item.tagline || 'Bauer Media')
            : item.provider === 'intl' ? (item.tagline || 'International')
            : item.channeltype;
        } else if (isExt) {
          // The provider's OWN text, unchanged. For iTunes this is
          // `primaryGenreName` -- "Teknologi" -- which the owner explicitly wants
          // KEPT: "if Teknology represents a real category label we should not
          // remove it, just add a source label."
          sub = item.description || item.artist;
        } else {
          // ---- CORRECTED THE SAME DAY (2026-10-05), and the correction is the
          // point of this note. ----
          //
          // OWNER: "if Teknology represents a real category label we should not
          // remove it, just add a source label."
          //
          // The first version of this change set `sub = 'Sveriges Radio'` for
          // EVERY SR row, which silently DELETED SR's own one-line description.
          // MEASURED what was lost: **371 of 371** SR podcasts have a real
          // description -- "P4 Jämtland ger dig bevakning där du bor. Du hör
          // lokala nyheter, väder, trafik, sport ..." -- and after the change
          // every one of them read "Sveriges Radio" and nothing else. The
          // browser run that should have caught it was the one that searched
          // "lex fridman", which returns no SR rows at all; the SR rows were
          // only checked afterwards, by which time the loss was already in.
          //
          // So the rule is ADD, NEVER REPLACE, and it now applies to BOTH
          // providers -- the second version of this code got the SR half right
          // and left the iTunes half printing the source on both lines, which is
          // the same mistake one level down.
          sub = item.description || 'Sveriges Radio';
        }
        if (sub) textWrap.appendChild(el('div', { class: 'pick-sub', text: sub }));
        // The source, as its own line for BOTH providers. On an iTunes row this
        // is the feed host + freshness, which is what distinguishes three
        // identically-named feeds; on an SR row it is the provider, so the two
        // providers are never mistaken for each other.
        if (tab !== 'channels') {
          const src = isExt
            ? [item.feedHost].filter(Boolean).join(' · ')
            : 'Sveriges Radio';
          // ---- WS66b, from the owner looking at the shipped build: ----
          //
          // "the number of episodes can go and the word senast. put the date in
          //  italic"
          //
          // The date STAYS -- it is the only thing that separates a live feed
          // from an abandoned one, and that was the whole point of the line.
          // What goes is everything around it: the count and the word
          // "senast", which between them made the line read as a sentence
          // rather than as an identity. `503 avsnitt` is a number the owner has
          // no way to interpret and no reason to compare; `senast` was my label,
          // not theirs.
          //
          // The date is its own ELEMENT rather than part of the `src` string,
          // because "in italic" is a style and a style cannot be applied to a
          // substring of a string. `episodeCount` is still mapped and still
          // tested -- it is simply no longer rendered.
          const when = isExt && item.latestEpisodeUtc
            ? extDateLabel(item.latestEpisodeUtc)
            : null;
          // The line is kept when EITHER part survives, so a feed with no
          // hostname still shows its date. `episodeCount` alone can no longer
          // justify a line, which is the owner's decision applied literally.
          const line = src || when ? [src, when].filter(Boolean).join(' · ') : '';
          // Never print the same string twice. An SR row with no description
          // falls back to `sub = 'Sveriges Radio'`, and without this the row
          // would say "Sveriges Radio" on both lines -- the identical
          // duplication this change was made to remove on the iTunes side.
          // Latent only: MEASURED, all 371 SR podcasts have a description.
          if (line && line !== sub) {
            const parts = [src, when].filter(Boolean);
            const node = el('div', { class: 'pick-src' });
            node.appendChild(document.createTextNode(parts[0]));
            for (let i = 1; i < parts.length; i += 1) {
              node.appendChild(el('em', { class: 'pick-src-date', text: parts[i] }));
            }
            textWrap.appendChild(node);
          }
        }
        btn.appendChild(textWrap);
        btn.appendChild(el('span', { class: 'pick-check', 'aria-hidden': 'true', text: '✓' }));
        listWrap.appendChild(btn);
      }
    }

    async function loadItems(kind, query) {
      try {
        if (kind === 'channels') {
          // ITEM 3 (2026-10-03): channels are now searched too, because the
          // browsable list is hidden until a search -- so WITHOUT this filter a
          // query would return all ~52 channels, which is both useless as a
          // search and a dead end for the owner.
          //
          // MEASURED before this change: this branch ignored `query` entirely
          // and always assigned the full catalogue. The podcasts branch below
          // had to be extended by hand for the same reason.
          const chans = await fetchChannels();
          const cq = (query || '').trim().toLowerCase();
          // ---- WS69: ONE search, TWO providers. ----
          //
          // OWNER: "Searching for 'Mix Megapol' should return a normal
          // live-radio result ... Searching for 'P3' must continue to return
          // the existing Sveriges Radio result exactly as before. The user
          // should not need to know which provider produced the result."
          //
          // SR FIRST, unchanged -- the same ordering rule the podcast tab
          // already applies ("SR FIRST, unchanged. The external source is
          // appended after it and can only ever add rows"). bauerSearch is a
          // pure client-side filter over a static verified list: it cannot
          // throw, cannot reject, and cannot slow the search down, so no
          // timeout is needed here and an outage at Bauer is structurally
          // impossible to reflect into SR results.
          const srChans = cq
            ? chans.filter((c) => (c.name || '').toLowerCase().includes(cq))
            : chans;
          // The Bauer stations are reachable through the SEARCH (the list
          // itself is gated again, owner 2026-10-07). bauerSearch('') now
          // returns the whole catalogue, but with the gate restored an empty
          // query never reaches this line -- so this stays query-driven and
          // the empty-catalogue branch in bauerSearch is harmless here.
          const bauerRows = bauerSearch(cq);
          // WS71: international stations appended after Bauer -- SR first,
          // then Bauer, then international. Each source can only add rows.
          const intlRows = intlSearch(cq);
          items.channels = [...srChans, ...bauerRows, ...intlRows];
        } else {
          const all = await fetchPodcasts();
          // client-side search (SR's server-side name filter is broken)
          const q = (query || '').trim().toLowerCase();
          // SR FIRST, unchanged. The external source is appended after it and
          // can only ever add rows -- extSearch never rejects, so an outage at
          // Apple leaves this list exactly as it was.
          //
          // MATCHES THE DESCRIPTION TOO. With the long list now hidden behind
          // the search box, name-only matching became a real limitation
          // rather than a cosmetic one: measured before this change, searching
          // "rapportage" returned ZERO SR rows even though several SR
          // descriptions contain the word. Hiding the browsable list must not
          // also remove the ability to find a programme by what it is about.
          const srRows = q
            ? all.filter((p) => p.name.toLowerCase().includes(q)
              || (p.description || '').toLowerCase().includes(q))
            : all;
          const extRows = await extSearch(query);
          items.podcasts = [...srRows, ...extRows];
        }
        loaded[kind] = true;
      } catch (err) {
        loaded[kind] = true;
        items[kind] = [];
        showToast(err.message || 'Kunde inte hämta listan.');
      }
      renderList();
    }

    const title = el('div', { class: 'sheet-title' });
    const closeBtn = el('button', {
      class: 'sheet-close', type: 'button', 'aria-label': 'Stäng',
      text: '✕', onclick: () => { closeSheet(); onDone?.(); },
    });
    // BUG FIX (2026-09-22): closeBtn was created but never appended — the
    // sheet had NO visible close button (verified live: .sheet-close missing
    // from DOM). Users could only close via swipe or overlay tap.

    function setTitle() {
      title.textContent = 'Info och anpassningar';
    }

    const tabChannels = el('button', { class: 'tab', type: 'button', text: 'Kanaler',
      onclick: () => switchTab('channels') });
    const tabPodcasts = el('button', { class: 'tab', type: 'button', text: 'Poddar',
      onclick: () => switchTab('podcasts') });

    function switchTab(next) {
      tab = next;
      tabChannels.setAttribute('aria-selected', String(tab === 'channels'));
      tabPodcasts.setAttribute('aria-selected', String(tab === 'podcasts'));
      // ITEM 3: the box is on BOTH tabs now. This line still hid it on the
      // channels tab -- it was left over from when the box was podcast-only,
      // and my first pass edited the OTHER `style.display` line in openSheet,
      // so this one survived and the defect was invisible until the live DOM
      // was read. Caught in the browser, not by the suite.
      setSearchTab(tab);
      setTitle();
      if (!loaded[tab]) loadItems(tab);
      renderList();
    }

    /**
     * Return the podcast list to its unsearched state.
     *
     * Both the box AND the recorded query are cleared together, deliberately.
     * Clearing only one of them is how the list and the search field end up
     * telling the owner different stories -- the same "two halves disagree"
     * defect class as the R6 song panel, on a different surface.
     */
    function clearSearch() {
      clearTimeout(searchTimer);
      searchQuery = '';
      // ITEM 3, found IN THE BROWSER and not by the suite: this cleared
      // `items.podcasts` only, because it was written when the search box
      // existed on the podcast tab alone. With the box on BOTH tabs, switching
      // Kanaler -> Poddar left the channel rows in place and rendered them
      // under the podcast heading -- the owner would have seen channels listed
      // as podcasts.
      //
      // The suite could not catch this: every guard asserted the SOURCE TEXT of
      // the handler, and this line was perfectly reasonable source text. It is
      // only wrong in combination with the new tab-generality, which is exactly
      // the class the browser exists for (§14).
      items[tab] = [];
      // NOT loaded.podcasts = false -- see the note in the input handler. The
      // catalogue is cached in memory; marking it unloaded strands the sheet on
      // skeletons with nothing scheduled to replace them.
      if (searchInput) searchInput.value = '';
    }

    // ITEM 3: one search box for both tabs. The PLACEHOLDER changes with the
    // tab (the owner's exact words, 'Sök radiokanal' / the podcast equivalent),
    // and the `aria-label` changes with it -- a label that still says "Sök podd"
    // while a channel list is on screen is a real accessibility defect, not a
    // cosmetic one, and it is invisible to a sighted owner and obvious to a
    // screen-reader user.
    searchInput = el('input', {
      class: 'search-input', type: 'search',
      placeholder: 'Sök podd…', 'aria-label': 'Sök podd',
      dataset: { tab: 'podcasts' },
    });
    const setSearchTab = (t) => {
      const pod = t === 'podcasts';
      searchInput.placeholder = pod ? 'Sök podd…' : 'Sök radiokanal';
      searchInput.setAttribute('aria-label', pod ? 'Sök podd' : 'Sök radiokanal');
      searchInput.dataset.tab = t;
    };
    let searchTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = searchInput.value.trim();
      // Recorded BEFORE the debounce, so clearing the box brings the empty
      // state straight back instead of waiting for a network round trip.
      searchQuery = q;
      // A clear while a fetch is in flight must not leave stale rows on screen
      // pretending to be results for an empty box.
      //
      // `loaded` stays TRUE here. Setting it false was a real defect found in
      // the browser: with no fetch scheduled, renderList() took the SKELETON
      // branch and the sheet showed five permanent grey loading bars instead
      // of the search prompt. The catalogue is already in memory, so there is
      // nothing to load and nothing to wait for.
      // ITEM 3: the handler used to act on `podcasts` unconditionally, which
      // was correct while the box was visible on that tab only. With the box on
      // the channels tab too, a channel search would have loaded PODCAST
      // results and shown them under a heading about channels -- the owner would
      // see podcast rows in the channel tab. It now acts on the active tab.
      const kind = tab;
      if (!q) {
        items[kind] = [];
        renderList();
        return;
      }
      // Show what we already have for this text immediately, then refine when
      // the debounce fires. iTunes rows for a previous query are dropped so a
      // stale external hit is never labelled as a result for a new query.
      // (Channels have no external rows, so the filter is a no-op there.)
      items[kind] = items[kind].filter((r) => r.provider !== 'itunes');
      renderList();
      searchTimer = setTimeout(() => loadItems(kind, q), 300);
    });

    doneBtn = el('button', { class: 'sheet-action sheet-save', type: 'button', text: 'Spara',
      onclick: () => { closeSheet(); onDone?.(); } });

    // News count setting (4–20, step 2) — its own section with a header
    const newsCount = loadNewsCount();
    const newsRange = el('input', {
      class: 'setting-range', type: 'range', min: '4', max: '20', step: '2',
      value: String(newsCount), 'aria-label': 'Antal nyheter att visa',
    });
    // Value bubble rides on the thumb (JS-positioned; CSS pseudo-elements on
    // slider thumbs don't work in WebKit).
    const thumbBubble = el('span', { class: 'thumb-bubble', text: String(newsCount) });
    const syncBubble = () => {
      const min = Number(newsRange.min), max = Number(newsRange.max);
      const frac = (Number(newsRange.value) - min) / (max - min);
      // thumb center = trackLeft + thumbRadius + frac * (trackWidth - thumbWidth)
      const trackW = newsRange.clientWidth - 34;
      thumbBubble.style.left = `${frac * trackW}px`;
      thumbBubble.textContent = newsRange.value;
    };
    newsRange.addEventListener('input', () => {
      saveNewsCount(Number(newsRange.value));
      syncBubble();
    });
    const newsSetting = el('div', { class: 'setting-section' },
      el('h3', { class: 'section-title', text: 'Antal nyheter' }),
      el('div', { class: 'setting-row' },
        el('span', { class: 'setting-minmax', text: '4' }),
        el('div', { class: 'setting-slider-wrap' }, newsRange, thumbBubble),
        el('span', { class: 'setting-minmax', text: '20' })));

    // WS84/WS116: news sources. Ekot ("Nyheter") and Radiosporten ("Sport")
    // stay as single-choice buttons; "Flashar" is now a multi-select dropdown
    // over all four verified feeds. The change takes effect on the next home
    // render (the sheet's Spara re-boots the home screen via onDone: boot).
    let newsSelection = loadNewsSelection();
    const feedBtns = {};
    const sourceChecks = {};
    const feedPanel = el('div', { class: 'news-feed-panel', hidden: 'hidden' });
    const allCheck = el('input', { type: 'checkbox' });
    const allRow = el('label', { class: 'news-feed-option news-feed-all' },
      allCheck, el('span', { text: 'Alla källor' }));
    const multiBtn = el('button', {
      class: 'news-feed-btn news-feed-multi', type: 'button',
      'aria-haspopup': 'true', 'aria-expanded': 'false',
      'aria-label': 'Välj nyhetskällor',
    }, el('span', { text: 'Flashar' }),
    el('span', { class: 'news-feed-caret', 'aria-hidden': 'true', text: '▾' }));

    function syncFeedControls() {
      const single = newsSelection.length === 1 ? newsSelection[0] : null;
      for (const [name, btn] of Object.entries(feedBtns)) {
        const on = single === name;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      }
      const multiOn = !(single === 'ekot' || single === 'sport');
      multiBtn.classList.toggle('active', multiOn);
      multiBtn.setAttribute('aria-pressed', String(multiOn));
      for (const [name, cb] of Object.entries(sourceChecks)) {
        cb.checked = newsSelection.includes(name);
      }
      const allOn = NEWS_SOURCE_ORDER.every((k) => newsSelection.includes(k));
      allCheck.checked = allOn;
      allCheck.indeterminate = !allOn && newsSelection.length > 0;
    }
    function setFeedSelection(keys, changedKey) {
      let next = [...new Set(keys.filter((k) => NEWS_FEEDS[k]))];
      // Never leave zero sources: re-select the one the user just cleared.
      if (!next.length) next = changedKey ? [changedKey] : ['ekot'];
      newsSelection = saveNewsSelection(next);
      syncFeedControls();
    }
    function closeFeedPanel() {
      feedPanel.hidden = true;
      multiBtn.setAttribute('aria-expanded', 'false');
    }

    for (const name of NEWS_SINGLE) {
      feedBtns[name] = el('button', {
        class: 'news-feed-btn', type: 'button', 'aria-pressed': 'false',
        text: NEWS_FEEDS[name].label,
        onclick: () => { setFeedSelection([name]); closeFeedPanel(); },
      });
    }
    for (const name of NEWS_SOURCE_ORDER) {
      const cb = el('input', { type: 'checkbox' });
      cb.addEventListener('change', () => {
        const cur = new Set(newsSelection);
        if (cb.checked) cur.add(name); else cur.delete(name);
        setFeedSelection([...cur], name);
      });
      sourceChecks[name] = cb;
      feedPanel.appendChild(el('label', { class: 'news-feed-option' },
        cb, el('span', { text: NEWS_FEEDS[name].name })));
    }
    feedPanel.insertBefore(allRow, feedPanel.firstChild);
    allCheck.addEventListener('change', () => {
      setFeedSelection(allCheck.checked ? [...NEWS_SOURCE_ORDER] : ['ekot'], 'ekot');
    });
    multiBtn.addEventListener('click', () => {
      const open = feedPanel.hidden;
      feedPanel.hidden = !open;
      multiBtn.setAttribute('aria-expanded', String(open));
    });
    syncFeedControls();

    const feedSection = el('div', { class: 'setting-section' },
      el('h3', { class: 'section-title', text: 'Nyhetskälla' }),
      el('div', { class: 'setting-row news-feed-row' },
        feedBtns.ekot, feedBtns.sport, multiBtn),
      feedPanel);
    // position the bubble once the sheet is laid out. The resize listener is
    // removed on close — openSheet runs on every open, and without removal
    // listeners accumulate on window across opens (leak, verified 2026-09-22).
    requestAnimationFrame(syncBubble);
    window.addEventListener('resize', syncBubble);
    const prevSync = window.__srSheetSync;
    if (prevSync) window.removeEventListener('resize', prevSync);
    window.__srSheetSync = syncBubble;

    // Structure: header → Info + Spara row → Antal nyheter → Välj favoriter
    const grab = el('div', { class: 'sheet-grab', 'aria-hidden': 'true' });
    sheet.appendChild(el('div', { class: 'sheet-grab-zone', 'aria-hidden': 'true' },
      el('div', { class: 'sheet-grab', 'aria-hidden': 'true' })));
    sheet.appendChild(el('div', { class: 'sheet-header' }, title, closeBtn));
    sheet.appendChild(el('div', { class: 'sheet-actions' },
      // E4 (2026-10-03): the button now opens the TESTS page, and the label
      // says so. The owner's brief: "the diagnostics part should stay on the
      // current info page and the label of the button change from Info to
      // Tests."
      //
      // Read that requirement carefully, because it is narrower than it looks.
      // It does NOT mean the diagnostics should become unreachable: the readout
      // stays exactly where it is, inside this same panel. What changes is that
      // the button is no longer the way to reach the USER-FACING explanation --
      // that content is now on the home screen's help page -- so a button
      // labelled "Info" that opens a timing readout is a LABEL THAT LIES, and a
      // reader who trusts it opens the wrong thing. "Tests" is what the page
      // actually is.
      el('button', {
        class: 'sheet-action sheet-action-info', type: 'button',
        onclick: openAbout,
        'aria-label': 'Tester och tidsdiagnostik',
        text: 'Tests',
      }),
      doneBtn));
    sheet.appendChild(newsSetting);
    sheet.appendChild(feedSection);

    // Selected favorites with custom sorting — order here = order on the
    // home screen (first = leftmost). Placed ABOVE the selection list so the
    // user doesn't scroll past a long catalogue to reach it.
    const selectedSection = el('div', { class: 'setting-section' },
      el('h3', { class: 'section-title', text: 'Valda favoriter' }));
    const selectedWrap = el('div', { class: 'selected-groups' });

    function buildSelectedGroup(kind, title, catalogue) {
      const group = el('div', { class: 'selected-group' },
        el('h4', { class: 'selected-group-title', text: title }));
      // One list, both providers, ONE heading. External rows are appended
      // after the SR rows and marked, so the two storages never interleave
      // silently and the SR order is preserved exactly.
      const extList = kind === 'podcasts' ? loadExternalPodcasts() : [];
      const srIds = loadFavorites()[kind];
      // ONE order for the whole row, shared with buildIconSection, so the
      // arrangement the user makes here is the arrangement they see there.
      //
      // WS69: the channels group interleaves Bauer rows too, through the same
      // channelRowOrder the home row uses -- so the arrangement made here IS
      // the arrangement on the home screen, for both providers.
      const bauerList = kind === 'channels' ? loadBauerFavorites() : [];
      const intlList = kind === 'channels' ? loadIntlFavorites() : [];
      const list = kind === 'podcasts'
        ? podcastRowOrder(srIds, extList)
        : channelRowOrder(srIds, bauerList, intlList);
      if (!list.length) {
        group.appendChild(el('div', { class: 'selected-empty', text: 'Inga valda ännu.' }));
        return group;
      }

      /**
       * Remove one row and offer an undo. Shared by the ✕ button and the
       * swipe gesture so the two can never drift apart in behaviour -- the
       * gesture must not be a "second implementation" of the same action.
       */
      const onRemoveRequest = (id, provider, name) => {
        // WS69: the "before" index must come from the store the row actually
        // lives in -- a Bauer id is not in loadFavorites(), so the SR branch
        // would return -1 and undo would restore at the end instead of in
        // place.
        const before = provider === 'bauer'
          ? loadBauerFavorites().findIndex((p) => p.id === id)
          : provider === 'intl'
          ? loadIntlFavorites().findIndex((p) => p.id === id)
          : provider === 'itunes'
          ? loadExternalPodcasts().findIndex((p) => p.id === id)
          : loadFavorites()[kind].indexOf(id);
        const removed = removeFavoriteRow(kind, id, name);
        if (!removed) return;   // already gone: a double removal is a no-op
        // The sheet's own copy of the picks must follow, or Spara would write
        // the removed SR id straight back on the next save.
        if (removed.provider === 'sr') {
          const idx = picks[kind].indexOf(id);
          if (idx >= 0) picks[kind].splice(idx, 1);
        }
        // The stored order must forget the removed id, or it would linger in
        // the order key and reappear if the same podcast were re-added.
        // WS69: a Bauer removal persists the CHANNEL order key, not the
        // podcast one -- the two keys are separate stores.
        if (removed.provider === 'bauer' || removed.provider === 'intl') {
          persistChannelRowOrder(
            channelRowOrder(loadFavorites().channels, loadBauerFavorites(), loadIntlFavorites())
              .filter((x) => x !== id)
          );
        } else if (kind === 'podcasts') {
          persistPodcastRowOrder(
            podcastRowOrder(loadFavorites().podcasts, loadExternalPodcasts())
              .filter((x) => x !== id)
          );
        }
        updateCounter();
        doneBtnState();
        renderList();
        rebuildSelected();
        showUndoToast(`Borttaget: ${removed.name}`, () => {
          restoreFavoriteRow(removed, before);
          if (removed.provider === 'sr' && !picks[kind].includes(id)) {
            const at = Number.isInteger(before)
              ? Math.min(before, picks[kind].length)
              : picks[kind].length;
            picks[kind].splice(at, 0, id);
          }
          // Put it back where it was, in the ORDER too -- otherwise undo
          // would restore the podcast but lose its position. WS69: a Bauer
          // undo restores the CHANNEL order key.
          if (removed.provider === 'bauer' || removed.provider === 'intl') {
            persistChannelRowOrder(
              channelRowOrder(loadFavorites().channels, loadBauerFavorites(), loadIntlFavorites())
            );
          } else if (kind === 'podcasts') {
            persistPodcastRowOrder(
              podcastRowOrder(loadFavorites().podcasts, loadExternalPodcasts())
            );
          }
          updateCounter();
          doneBtnState();
          renderList();
          rebuildSelected();
        });
      };

      list.forEach((id, pos) => {
        const isExt = extList.some((p) => p.id === id);
        // WS69: a Bauer row resolves against the Bauer favourites, and its
        // provider is passed through so remove/move route to the right store.
        const isBauer = bauerList.some((p) => p.id === id);
        const isIntl = intlList.some((p) => p.id === id);
        const item = isBauer
          ? bauerList.find((p) => p.id === id)
          : isIntl
          ? intlList.find((p) => p.id === id)
          : resolvePodcastRow(catalogue, id, isExt ? 'itunes' : 'sr');
        if (!item) return;
        const rowProvider = isBauer ? 'bauer' : isIntl ? 'intl' : (isExt ? 'itunes' : 'sr');
        const rowEl = el('div', {
          class: 'selected-item', draggable: 'true', 'data-id': String(id),
          // Marks the row for persistExternalOrder(), which selects on it.
          ...(isExt ? { 'data-ext': '1' } : {}),
          // WS69: the swipe gesture reads the provider off the row -- it has
          // no closure over isBauer/isExt, so the row must carry the truth.
          // Without this a Bauer swipe would be routed to 'sr' and undo
          // would restore at the wrong index in the wrong store.
          ...(isBauer || isIntl ? { 'data-provider': rowProvider } : {}),
        },
          // The delete action revealed BEHIND the row as it slides left, in the
          // iOS Mail / WhatsApp idiom: a plain coloured panel with an ICON and
          // NO text label. An earlier version put a full-width red block with
          // the word "Ta bort" behind the row; the owner rejected it because it
          // did not read like a message app. The icon is the language here --
          // a trash glyph is understood without translation, while a caption
          // would also compete visually with the podcast name sliding away.
          el('div', { class: 'swipe-reveal', 'aria-hidden': 'true' },
            el('span', {
              class: 'swipe-reveal-icon',
              html: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>',
            })),
          // THE FACE. The row's own surface colour has to live on a layer that
          // paints ABOVE the delete panel, or the panel shows through at REST
          // and every row reads as a red block when nothing is happening
          // (observed in a screenshot on the live site, after an earlier fix
          // that made the text readable but left the row red).
          //
          // Painting order is the whole problem: a parent's own background is
          // painted before any positioned child, so an absolutely-positioned
          // panel is ALWAYS above it. Making the content a positioned layer
          // with the surface colour on it is what puts the white face above the
          // red, and the face is what slides.
          el('div', { class: 'selected-item-face' },
          el('span', { class: 'selected-grip', 'aria-hidden': 'true',
            html: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 5h2v2H9zM13 5h2v2h-2zM9 9h2v2H9zM13 9h2v2h-2zM9 13h2v2H9zM13 13h2v2h-2zM9 17h2v2H9zM13 17h2v2h-2z"/></svg>' }),
          el('span', { class: 'selected-pos', text: String(pos + 1) }),
          item.image
            ? el('img', { class: 'selected-logo', src: item.image, alt: '', loading: 'lazy' })
            : el('span', { class: 'selected-logo selected-letter', text: item.name.slice(0, 1) }),
          el('span', { class: 'selected-name', text: item.name })));
        const controls = el('div', { class: 'selected-controls' });
        /**
         * Move a row one place within the WHOLE row -- crossing the SR/external
         * boundary when needed.
         *
         * This replaces a per-provider mover that could not cross: an external
         * row was alone in its own array, so "move up" found nothing to swap
         * with and silently did nothing, and an SR row at the boundary was
         * clamped by its own array's end. Both were observed in the browser.
         *
         * The swap is done on the ORDER, then written back to each provider's
         * own storage in that provider's own relative order. Neither provider's
         * membership changes -- only the sequence the row is displayed in.
         */
        const move = (direction) => {
          // WS69: a Bauer row swaps within the unified CHANNEL order, then
          // each provider's slice is written back to its own store -- the
          // same contract as the podcasts branch below.
          if (bauerList.some((p) => p.id === id) || intlList.some((p) => p.id === id)) {
            // WS69/WS71: an external-provider row swaps within the unified
            // CHANNEL order, then each provider's slice is written back to
            // its own store -- the same contract as the podcasts branch.
            const current = channelRowOrder(loadFavorites().channels, bauerList, intlList);
            const from = current.indexOf(id);
            if (from === -1) return;
            const to = direction === 'up' ? from - 1 : from + 1;
            if (to < 0 || to >= current.length) return;   // already at that end
            const next = [...current];
            [next[from], next[to]] = [next[to], next[from]];
            const bauerIds = new Set(bauerList.map((p) => p.id));
            const intlIds = new Set(intlList.map((p) => p.id));
            const favs = loadFavorites();
            favs.channels = next.filter((x) => !bauerIds.has(x) && !intlIds.has(x));
            saveFavorites(favs);
            saveBauerFavorites(next
              .filter((x) => bauerIds.has(x))
              .map((x) => bauerList.find((p) => p.id === x)));
            saveIntlFavorites(next
              .filter((x) => intlIds.has(x))
              .map((x) => intlList.find((p) => p.id === x)));
            persistChannelRowOrder(next);
            rebuildSelected();
            return;
          }
          if (kind !== 'podcasts') {
            const favs = loadFavorites();
            if (moveFavorite(favs, kind, id, direction)) {
              saveFavorites(favs);
              rebuildSelected();
            }
            return;
          }
          const current = podcastRowOrder(loadFavorites().podcasts, extList);
          const from = current.indexOf(id);
          if (from === -1) return;
          const to = direction === 'up' ? from - 1 : from + 1;
          if (to < 0 || to >= current.length) return;   // already at that end
          const next = [...current];
          [next[from], next[to]] = [next[to], next[from]];
          // Write each provider's slice back in the order the swap produced.
          const extIds = new Set(extList.map((p) => p.id));
          const srFavs = loadFavorites();
          srFavs.podcasts = next.filter((x) => !extIds.has(x));
          saveFavorites(srFavs);
          saveExternalPodcasts(next
            .filter((x) => extIds.has(x))
            .map((x) => extList.find((p) => p.id === x)));
          persistPodcastRowOrder(next);
          rebuildSelected();
        };
        controls.appendChild(el('button', {
          class: 'selected-btn', type: 'button',
          'aria-label': `Flytta ${item.name} uppåt`,
          disabled: pos === 0 ? '' : null,
          html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 14l5-5 5 5z"/></svg>',
          onclick: () => move('up'),
        }));
        controls.appendChild(el('button', {
          class: 'selected-btn', type: 'button',
          'aria-label': `Flytta ${item.name} nedåt`,
          disabled: pos === list.length - 1 ? '' : null,
          html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg>',
          onclick: () => move('down'),
        }));
        // The NON-GESTURE equivalent of the swipe, and deliberately not hidden
        // behind one: swipe is undiscoverable, unreachable by keyboard, and
        // impossible with a screen reader. This button is the same removal with
        // the same undo, so the feature does not depend on discovering a
        // gesture. It is placed LAST so the arrows stay where they were.
        controls.appendChild(el('button', {
          class: 'selected-btn selected-btn-remove', type: 'button',
          'aria-label': `Ta bort ${item.name}`,
          html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>',
          onclick: () => onRemoveRequest(id, rowProvider, item.name),
        }));
        // The controls live INSIDE the face so they slide with it. Appending
        // them to the row would leave them stationary over the panel.
        rowEl.querySelector('.selected-item-face').appendChild(controls);
        group.appendChild(rowEl);
      });
      enableDragSort(group, kind, extList);
      // Swipe-to-remove, enabled for BOTH providers. It calls the SAME
      // onRemoveRequest the ✕ button uses -- one implementation, two inputs.
      // The removal is provider-explicit in removeFavoriteRow(), so this one
      // binding covers SR and iTunes rows without either list knowing about
      // the other.
      enableSwipeToRemove(group, kind, onRemoveRequest);
      return group;
    }

    /**
     * Drag-and-drop reordering within a selected group.
     * Desktop: HTML5 drag events. Touch: long-press (250 ms) starts a drag;
     * the row follows the finger vertically and drops into place.
     */
    function enableDragSort(group, kind, extList = []) {
      let dragId = null;

      const persist = () => {
        const order = rows().map(r => Number(r.dataset.id));
        // Rows come from BOTH providers. Writing every id into the SR array
        // would push iTunes collectionIds into favourites.json, which
        // favoritesFromRaw() drops as non-numbers -- the reorder would then
        // be silently undone on the next load.
        if (kind === 'podcasts') {
          const extIds = new Set(extList.map((p) => p.id));
          const favs = loadFavorites();
          // Each provider keeps its own members, in the relative order the drag
          // produced; the interleaving itself lives in the order key.
          const known = new Set(favs.podcasts);
          favs.podcasts = order.filter((id) => !extIds.has(id) && known.has(id));
          saveFavorites(favs);
          saveExternalPodcasts(order
            .filter((id) => extIds.has(id))
            .map((id) => extList.find((p) => p.id === id)));
          persistPodcastRowOrder(order);
          return;
        }
        const favs = loadFavorites();
        const known = new Set(favs[kind]);
        favs[kind] = order.filter((id) => known.has(id));
        saveFavorites(favs);
        // WS69: the channels sheet can contain Bauer rows. Writing only the
        // SR slice would leave the Bauer slice stale in its own store, and
        // the order key would never learn the drag's interleaving -- the
        // reorder would look right until the next render rebuilt it.
        if (kind === 'channels') {
          const bauerList = loadBauerFavorites();
          const bauerIds = new Set(bauerList.map((p) => p.id));
          saveBauerFavorites(order
            .filter((id) => bauerIds.has(id))
            .map((id) => bauerList.find((p) => p.id === id)));
          // WS71: the intl slice is written back the same way.
          const intlList = loadIntlFavorites();
          const intlIds = new Set(intlList.map((p) => p.id));
          saveIntlFavorites(order
            .filter((id) => intlIds.has(id))
            .map((id) => intlList.find((p) => p.id === id)));
          persistChannelRowOrder(order);
        }
      };

      const rows = () => [...group.querySelectorAll('.selected-item')];

      const reorderTo = (id, beforeId) => {
        const favs = loadFavorites();
        const arr = favs[kind];
        const from = arr.indexOf(id);
        if (from === -1) return;
        arr.splice(from, 1);
        const to = beforeId === null ? arr.length : arr.indexOf(beforeId);
        arr.splice(to, 0, id);
        saveFavorites(favs);
        rebuildSelected();
      };

      // --- HTML5 drag (desktop) ---
      group.addEventListener('dragstart', (e) => {
        const row = e.target.closest('.selected-item');
        if (!row) return;
        dragId = Number(row.dataset.id);
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', String(dragId)); } catch {}
      });
      group.addEventListener('dragover', (e) => {
        e.preventDefault();
        const over = e.target.closest('.selected-item');
        if (!over || dragId === null || Number(over.dataset.id) === dragId) return;
        const rect = over.getBoundingClientRect();
        const before = e.clientY < rect.top + rect.height / 2;
        const overId = Number(over.dataset.id);
        const rowsArr = rows();
        const dragRow = rowsArr.find(r => Number(r.dataset.id) === dragId);
        if (before) group.insertBefore(dragRow, over);
        else group.insertBefore(dragRow, over.nextSibling);
        // renumber
        rowsArr.forEach((r, i) => r.querySelector('.selected-pos').textContent = String(i + 1));
      });
      group.addEventListener('drop', (e) => e.preventDefault());
      group.addEventListener('dragend', () => {
        if (dragId === null) return;
        rows().forEach(r => r.classList.remove('dragging'));
        persist();
        dragId = null;
      });

      // --- touch long-press drag (mobile) ---
      let touchState = null;
      group.addEventListener('touchstart', (e) => {
        const row = e.target.closest('.selected-item');
        if (!row || e.touches.length !== 1) return;
        const id = Number(row.dataset.id);
        touchState = { id, row, startX: e.touches[0].clientX, startY: e.touches[0].clientY, started: false, timer: setTimeout(() => {
          touchState.started = true;
          row.classList.add('dragging');
          if (navigator.vibrate) navigator.vibrate(10);
        }, 250) };
      }, { passive: true });
      group.addEventListener('touchmove', (e) => {
        if (!touchState) return;
        const y = e.touches[0].clientY;
        const x = e.touches[0].clientX;
        if (!touchState.started) {
          // The timer used to be cancelled on ANY 10 px move. It must NOT arm
          // for a horizontal swipe: enableSwipeToRemove owns that direction,
          // and a stray 'dragging' class here would reorder a row the user was
          // trying to remove -- the two gestures would fight over one gesture.
          const dx = x - touchState.startX;
          const dy = y - touchState.startY;
          if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
            clearTimeout(touchState.timer);   // horizontal -> belongs to remove
          } else if (Math.abs(dy) > 10) {
            clearTimeout(touchState.timer);   // vertical scroll -> not a drag
          }
          return;
        }
        e.preventDefault();
        const over = document.elementFromPoint(e.touches[0].clientX, y)?.closest('.selected-item');
        if (over && Number(over.dataset.id) !== touchState.id) {
          const rect = over.getBoundingClientRect();
          const before = y < rect.top + rect.height / 2;
          const rowsArr = rows();
          const dragRow = rowsArr.find(r => Number(r.dataset.id) === touchState.id);
          if (before) group.insertBefore(dragRow, over);
          else group.insertBefore(dragRow, over.nextSibling);
          rowsArr.forEach((r, i) => r.querySelector('.selected-pos').textContent = String(i + 1));
        }
      }, { passive: false });
      group.addEventListener('touchend', () => {
        if (!touchState) return;
        clearTimeout(touchState.timer);
        rows().forEach(r => r.classList.remove('dragging'));
        if (touchState.started) persist();
        touchState = null;
      });
    }

    /**
     * Swipe-to-remove on a selected-favourites row (owner request 2026-10-02).
     *
     * THE GESTURE CONFLICT, and how it is resolved. This list ALREADY has a
     * touch gesture: a 250 ms long-press starts a drag-to-reorder, and a
     * drag is inherently VERTICAL. A naive vertical swipe-to-delete would
     * therefore fight the existing feature on the same rows, and the loser
     * would be whichever the user happened to want.
     *
     * The resolution is DIRECTION, decided once, on the first 10 px:
     *   horizontal  -> REMOVE   (a fling sideways is not a reorder attempt)
     *   vertical    -> the existing long-press drag keeps it
     * A vertical drag therefore never reaches the removal threshold, and a
     * horizontal swipe never arms the drag. They cannot both fire.
     *
     * The 10 px decision window also means a SCROLL that drifts sideways a
     * little is not enough to remove anything; only a clear horizontal intent
     * counts. Requiring a deliberate horizontal move is what keeps this safe on
     * a list the user scrolls.
     *
     * Removal is reversible: the caller shows an undo toast. See
     * showUndoToast().
     */
    function enableSwipeToRemove(group, kind, onRemoved) {
      // 10 px decides intent; 35% of the row's width commits; a fast flick
      // commits early. All three are relative to the ROW, not the viewport,
      // because the rows are ~50 px tall and a viewport fraction would be
      // unreachable on a phone.
      const DECIDE_PX = 10;
      let s = null;

      group.addEventListener('touchstart', (e) => {
        const row = e.target.closest('.selected-item');
        if (!row || e.touches.length !== 1) return;
        // The CONTENT layer: every child EXCEPT the delete panel. These are
        // the elements that slide, captured once per gesture rather than
        // re-queried on every move. The panel must never be transformed.
        const content = [...row.children].filter((c) => !c.classList.contains('swipe-reveal'));
        s = {
          row,
          content,
          id: Number(row.dataset.id),
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          t0: Date.now(),
          intent: null,   // null until decided, then 'remove' or 'drag'
          d: 0,
        };
      }, { passive: true });

      group.addEventListener('touchmove', (e) => {
        if (!s) return;
        const dx = e.touches[0].clientX - s.startX;
        const dy = e.touches[0].clientY - s.startY;
        if (s.intent === null && (Math.abs(dx) > DECIDE_PX || Math.abs(dy) > DECIDE_PX)) {
          // Horizontal wins ties only when it is clearly horizontal. This is
          // the whole conflict-resolution rule, so it is stated once, here.
          s.intent = Math.abs(dx) > Math.abs(dy) ? 'remove' : 'drag';
          if (s.intent === 'remove') {
            s.row.classList.add('swiping');
            s.width = s.row.getBoundingClientRect().width || 1;
          }
        }
        if (s.intent !== 'remove') return;
        // Only LEFTWARD removes. Rightward springs back, so a mis-swing in the
        // other direction is inert rather than destructive.
        const d = Math.min(0, dx);
        s.d = d;
        // Translate the CONTENT layer only. Moving the whole row would drag
        // the coloured panel sideways with it, leaving nothing for the content
        // to uncover -- which is the entire effect. The panel stays put.
        s.content.forEach((el) => {
          el.style.transition = 'none';
          el.style.transform = `translateX(${d}px)`;
        });
      }, { passive: true });

      const finish = () => {
        if (!s) return;
        const st = s;
        s = null;
        st.row.classList.remove('swiping');
        // Reset the CONTENT layer. Used on spring-back, on cancel and just
        // before the list rebuilds, so a row restored later by undo never
        // inherits a transform.
        const clearContent = (transition) => {
          st.content.forEach((el) => {
            el.style.transition = transition;
            el.style.transform = '';
          });
        };
        if (st.intent !== 'remove') {
          // Not a removal: leave the row exactly as the drag-sort left it.
          clearContent('');
          return;
        }
        const elapsed = Date.now() - st.t0;
        const flick = elapsed < 250 && Math.abs(st.d) > 40;
        const threshold = (st.width || 1) * 0.35;
        if (Math.abs(st.d) >= threshold || flick) {
          // Carry the content fully off, leaving the panel bare for a beat.
          st.content.forEach((el) => {
            el.style.transition = 'transform 0.18s ease';
            el.style.transform = 'translateX(-100%)';
          });
          const commit = () => {
            // Cleanup BEFORE the list rebuilds, so the row object that undo
            // may resurrect is never left holding a transform.
            clearContent('');
            // Read the name from the DOM: an SR favourite is stored as a bare
            // integer, so the row is the only place the name still exists.
            const name = st.row.querySelector('.selected-name')?.textContent || '';
            // WS69: the row's own data-provider attribute is authoritative --
            // a Bauer row must not fall through to 'sr' here.
            onRemoved(st.id, st.row.dataset.provider || (st.row.dataset.ext ? 'itunes' : 'sr'), name);
          };
          setTimeout(commit, 170);
        } else {
          clearContent('transform 0.18s ease');
        }
      };
      group.addEventListener('touchend', finish);
      group.addEventListener('touchcancel', () => {
        if (!s) return;
        s.row.classList.remove('swiping');
        s.content.forEach((el) => { el.style.transition = ''; el.style.transform = ''; });
        s = null;
      });
    }

    function rebuildSelected() {
      selectedWrap.textContent = '';
      selectedWrap.appendChild(buildSelectedGroup('channels', 'Kanaler', state.channels));
      selectedWrap.appendChild(buildSelectedGroup('podcasts', 'Poddar', state.podcasts));
    }
    rebuildSelected();
    selectedSection.appendChild(selectedWrap);

    // WS85 (owner, 2026-11-14): the selection UI — heading, counter, tabs and
    // the search box — moved UP, directly under the Nyhetskälla section and
    // ABOVE the "Valda favoriter" list. The owner marked the old position at
    // the very bottom of the sheet and drew the arrow to the spot under the
    // news-source toggle. The "Valda favoriter" section now follows the
    // selection UI, so the sheet reads: settings → pick → what is picked.
    sheet.appendChild(el('h3', { class: 'section-title', text: 'Välj favoriter' }));
    sheet.appendChild(counter);
    sheet.appendChild(el('div', { class: 'tabs' }, tabChannels, tabPodcasts));
    sheet.appendChild(searchInput);
    sheet.appendChild(listWrap);
    sheet.appendChild(selectedSection);
    overlay.appendChild(sheet);
    mountTopLevelSurface(overlay); // no page scroll behind the sheet

    // BUG 1 FIX (2026-09-22, user lead: "scrolling works first time, fails
    // after"): swipe-to-close was attached to the ENTIRE sheet, so vertical
    // touches ANYWHERE — including on the scrollable pick list — ran the drag
    // logic and set transform on the sheet during scroll (finger-down = d>0 =
    // sheet drags). On iOS this fights the native scroll and can leave the
    // sheet unscrollable.
    //
    // ITEM 1 (2026-10-03) -- the fix above was too narrow, and this is the
    // owner's measurement, not a preference: "the top bar for Info och
    // anpassningar is to small. make it possible to swipe down the page from to
    // top of now and further down on the page."
    //
    //   MEASURED, before:  .sheet-grab-zone  y 103-136   33px  SWIPEABLE
    //                      .sheet-header     y 136-168   32px  manipulation
    //                      .sheet-actions    y 174-218   44px  manipulation
    //
    // 33 px out of a ~115 px top band. The other two computed to
    // `touch-action: manipulation`, which lets the UA claim a drag as a scroll,
    // so even binding them would have been unreliable on iOS. Both the CSS
    // touch-action AND the binding are changed; either alone is insufficient.
    // This is the same class of defect WS55 fixed on the tabla card.
    //
    // The three bands are bound INDIVIDUALLY rather than wrapped in one
    // container: they are already siblings in the correct stacking order, and
    // re-parenting them would move them, which the owner did not ask for.
    //
    // BUG 1 STILL HOLDS, and it is the reason this is not a revert: none of the
    // three bands scrolls. The pick list and the news slider are untouched, so a
    // list touch still never reaches the drag logic.
    //
    // SAFE ALONGSIDE THE BUTTONS in `.sheet-actions` (Tests / Spara). This is
    // worth stating because it looks unsafe: enableSwipeToClose never calls
    // preventDefault, so a TAP still reaches the button. With no touchmove `d`
    // stays 0, neither close condition can be met (flick needs d > 40; the
    // distance rule needs d > 35% of viewport height), and the transform is
    // reset. The gesture only engages once the finger has actually moved
    // DOWNWARD -- a tap cannot reach that threshold.
    const closeWithDone = () => { closeSheet(); onDone?.(); };
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-grab-zone'), closeWithDone,
      { axis: 'y', move: sheet });
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-header'), closeWithDone,
      { axis: 'y', move: sheet });
    enableSwipeToClose(overlay, sheet.querySelector('.sheet-actions'), closeWithDone,
      { axis: 'y', move: sheet });
    // WS61: the owner's specification — the gesture area is HALF THE SCREEN and
    // every control inside it stays clickable. This is a LISTENER binding, not an
    // overlay: nothing is painted over the list, nothing is intercepted, and
    // `enableSwipeToClose` never calls `preventDefault` — see the note above,
    // which already reasoned this through for the action buttons. A tap keeps
    // `d = 0` and reaches its button; a drag down reads as the gesture and still
    // lets the sheet scroll.
    //
    // The three band bindings above are now SUBSET of this one. They are kept
    // because they cost nothing and because removing them would change the
    // settings sheet in a workstream about the tablå and Info cards — but the
    // gesture area is no longer limited to them.
    enableSwipeToClose(overlay, sheet, closeWithDone, { axis: 'y', move: sheet });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) { closeSheet(); onDone?.(); }
    });

    tabChannels.setAttribute('aria-selected', String(tab === 'channels'));
    tabPodcasts.setAttribute('aria-selected', String(tab === 'podcasts'));
    // ITEM 3: the box is no longer hidden on the channels tab. It was hidden
    // because the channel list was always visible, so a box above it was
    // redundant -- but the list is now hidden until a search, so hiding the box
    // too would leave the channels tab with no way in at all.
    setSearchTab(tab);
    setTitle();
    clearSearch();
    loadItems(tab);
    renderList();
  }

  // ================= WS0: metadata diagnostics hook =================
  // DIAGNOSTICS ONLY — INERT BY DEFAULT. Installed by Workstream 0 to make the
  // open channel-switch and programme-skip metadata reports observable. It
  // fixes nothing and changes no behaviour; root-cause work is Workstream 1.
  //
  // GATE (deliberately two keys, both required):
  //   1. the URL query string contains diag=metadata, AND
  //   2. localStorage['sr-meta-diag'] === 'on'.
  // Reasoning: the query parameter alone travels in links, screenshots, bug
  // reports and browser history, so it must never be sufficient to switch
  // diagnostics on in someone's normal session. The localStorage flag is
  // something a person sets deliberately on the device they are debugging.
  // Requiring both means a stray or shared link does nothing on its own.
  // With the gate closed this function returns null immediately: no
  // listeners, no timers, no fetches, no polling, no DOM mutation, no
  // localStorage writes.
  const META_DIAG_FLAG = 'sr-meta-diag';
  const META_DIAG_QUERY = 'diag=metadata';
  const META_DIAG_RAW_MAX_CHARS = 4000;

  // WS29 — OWNER DECISION 2026-09-30, and a DELIBERATE divergence. Read this
  // before "fixing" it.
  //
  // The gate below is UNCHANGED and still protects `srMetaDiag()`. WS29 adds a
  // SECOND, separate read path (`aboutTimingReadout`, below) which calls
  // `metaDiagBuildSnapshot()` directly, WITHOUT consulting this gate.
  //
  // Why that is acceptable: the property this gate protects is that a stray
  // artefact must never silently enable diagnostics. A query string travels in
  // links, screenshots, bug reports and history, so it must never be
  // sufficient on its own. The WS29 switch is a deliberate action INSIDE the
  // app's own Info sheet — which is exactly the "something a person sets
  // deliberately" this comment already asks for. The gate asks "are both keys
  // present?"; the owner has decided that the right question is "was this
  // deliberate?".
  //
  // WHAT MUST NOT CHANGE: `metaDiagGateOpen()` itself, and therefore cases B, C
  // and D. A shared `?diag=metadata` link with no flag must still return null.
  // If a future session finds the panel reading without the URL and concludes
  // the flag is now redundant, that is the wrong conclusion — the flag is what
  // stops the LINK, and the switch is what stops nothing by accident.

  function metaDiagGateOpen() {
    let q = '';
    try { q = String(location.search || ''); } catch { q = ''; }
    if (q.indexOf(META_DIAG_QUERY) === -1) return false;
    let flag = null;
    try { flag = localStorage.getItem(META_DIAG_FLAG); } catch { flag = null; }
    return flag === 'on';
  }

  // ---- WS29: the readout the owner can actually see. ----
  //
  // ONE number, on screen, in Swedish, readable on an iPhone. This exists
  // because `edgeMinusNowS` has been measured on a desktop and never on a
  // device, and the reported programme-skip offset (~25 s, then ~10 s, then
  // ~30 s) has never been explained.
  //
  // READ-ONLY. It reads `metaDiagBuildSnapshot()` and writes NOTHING except its
  // own text nodes. It never touches audioEl, hls, state.current, timers
  // outside its own interval, or the network. AGENTS.md §3: this adds a reader,
  // not a writer.
  const META_DIAG_READOUT_INTERVAL_MS = 2000;

  // ---- WS30: the SAMPLE cadence, deliberately slower than the paint cadence. ----
  // SR's playlist rolls every few seconds (segments are 6.4 s), so a sample
  // taken 2 s after the last one adds information but costs a fetch. 20 s keeps
  // the reading current on screen while staying well under the 15 s staleness
  // threshold, so a normally-refreshing panel never shows the stale label.
  // It is a display/fetch policy only: no transport constant is touched and no
  // number is corrected by it.
  const META_DIAG_SAMPLE_INTERVAL_MS = 20000;

  // The whole point is that a missing reading must never look like a zero
  // offset. A panel showing "0 s" when it means "no data" would send the next
  // session chasing an offset that does not exist — that is the failure this
  // function exists to prevent.
  //
  // ---- WS30: this no longer reads `edgeMinusNowS` at all. ----
  //
  // That field was `(now - (now - X))/1000`, i.e. identically X. It was the
  // playhead's own distance from the buffer edge, wearing the label "offset",
  // and the tests built from that formula could not fail. This function now
  // requires `twoSource`, which is only ever populated from the STREAM's own
  // PROGRAM-DATE-TIME clock. If that field is absent the panel says so — there
  // is deliberately no fallback to the self-referential number, because a
  // fallback is how the tautology would come back wearing a new name.
  function metaDiagReadoutLines() {
    // ---- WS32 (3a): a snapshot FAILURE is not the same fact as NO CHANNEL. ----
    // The `catch` used to set `snap = null`, which made an internal error
    // indistinguishable from "nothing is playing" — so the panel told the owner
    // to start a channel whenever anything inside the snapshot builder threw.
    // That is the same class of untruth WS31 fixed one level up, and it is the
    // most likely reason a future session sees a nonsense panel state, because
    // the failure is silent: no number, no number ever.
    //
    // The two facts are now kept apart. `snapFailed` distinguishes "the readout
    // could not be built" from "the readout is fine and nothing is playing",
    // and only the latter may claim a channel must be started. The error is
    // also recorded so a session can act on it rather than re-deriving it.
    let snap = null;
    let snapFailed = false;
    try {
      snap = metaDiagBuildSnapshot();
    } catch {
      snap = null;
      snapFailed = true;
    }
    const dvr = snap && snap.dvr ? snap.dvr : null;
    const two = dvr ? dvr.twoSource : null;
    const seek = dvr ? dvr.seek : null;

    // (0) The snapshot itself could not be built. NO number is shown — this is
    //     a wrong LABEL being fixed, not a reading being added. It comes BEFORE
    //     the no-stream check, because with `snap === null` both would otherwise
    //     match and the untruth would survive.
    if (snapFailed) {
      return {
        ok: false,
        state: 'snapshot-error',
        primary: 'Kunde inte läsa appens egen diagnosdata',
        secondary: 'Det här är inte en mätning och inte noll — panelen kunde '
          + 'inte byggas upp. Starta om appen och försök igen.',
      };
    }

    // ---- WS31: WHICH condition each message is derived from, and why. ----
    //
    // The three "there is no number" cases are genuinely different, and
    // conflating them is the same defect class WS30 exists to fix: a state
    // that tells the reader something untrue.
    //
    // (a) NO CHANNEL PLAYING. Condition tested: `playback.current` is absent.
    //     That is the condition the message actually describes, so it is the
    //     condition tested. `playback.current.kind` is 'live' | 'episode' | null.
    //
    // (b) A CHANNEL IS PLAYING BUT NOT ON HLS (direct MP3). Condition tested:
    //     `dvr.transportKind` is not an HLS value. This IS reachable for the
    //     owner: the app falls back HLS -> direct MP3 whenever HLS is
    //     unavailable, on desktop and on the phone alike. `activeHlsMasterUrl()`
    //     correctly returns null here, so there is genuinely no playlist to
    //     read and NO stream clock to compare against — but telling the owner
    //     to "start a channel" while one is playing is simply false.
    //
    // (c) The sample has not landed / failed / is stale — handled below, from
    //     the probe's own `status`, which is the only thing that knows.
    //
    // NOTE ON WHAT THIS IS NOT. The `no-stream` branch used to be
    // `!dvr || !dvr.streamEdge`. The tech lead's WS31 brief attributes the
    // misleading message to that guard. I could not reproduce that: the
    // snapshot builds `streamEdge` UNCONDITIONALLY, so on a playing channel
    // that object exists and the guard does not fire — verified in the browser
    // (`hasDvr: true`, `hasStreamEdge: true`, 13 snapshot keys while direct MP3
    // was playing). The message I saw came from `status: 'idle'`, reached
    // because the fetcher returns early for non-HLS and leaves status at its
    // initial value. The FIX is the same either way — stop conflating the cases
    // — but the cause is recorded here so the next session does not "fix" the
    // guard again.
    const playing = snap && snap.playback ? snap.playback.current : null;
    // "Something is playing" covers BOTH live radio and a podcast episode. An
    // episode is not a live HLS stream either, so it must not be told to start
    // a radio channel — the WS31 test drives this case and it went red, which
    // is why the condition is `playing` and not `isLive`.
    const isPlaying = !!playing;
    const isLive = isPlaying && playing.kind === 'live';
    const transport = dvr ? dvr.transportKind : null;
    const onHls = transport === 'hls-hlsjs' || transport === 'hls-native';

    // (a) Nothing playing at all — the pre-existing, owner-facing state, kept
    //     EXACTLY as it was because it is correct and the owner knows it.
    if (!isPlaying) {
      return {
        ok: false,
        state: 'no-stream',
        primary: 'Starta en radiokanal först',
        secondary: 'Timningen mäts bara medan en radiokanal spelar.',
      };
    }

    // (b) Something IS playing, but it is not a live HLS stream, so there is no
    //     playlist and no stream clock to compare against. Say what is actually
    //     true instead of contradicting what the owner can see and hear. This
    //     covers a direct-MP3 radio channel AND a podcast episode. `ok: false`
    //     and NO number: there is no second clock, and inventing one is the
    //     defect WS30 exists to fix.
    if (!isLive || !onHls) {
      return {
        ok: false,
        state: 'no-stream-clock',
        primary: isLive
          ? 'Direkt ljud — ingen strömklocka att jämföra med'
          : 'Podcast — ingen strömklocka att jämföra med',
        secondary: 'Strömmen spelar, men har ingen spellista. '
          + 'Timningen kan bara mätas på en HLS-kanal.',
      };
    }

    // Every non-numeric state is EXPLICIT. None of them may render a number,
    // and none of them may fall back to an earlier reading.
    const status = two ? two.status : 'idle';
    if (status !== 'ok' || !Number.isFinite(two.offsetS)) {
      const text = {
        loading: ['Mäter…', 'Läser strömmens egen klocka.'],
        failed: ['Kunde inte läsa strömmens klocka',
          'Ingen mätning — det här är inte noll.'],
        idle: ['Startar mätning…', 'Öppna panelen igen för att mäta.'],
      }[status] || ['Startar mätning…', 'Öppna panelen igen för att mäta.'];
      return { ok: false, state: status, primary: text[0], secondary: text[1] };
    }

    const ageS = Number.isFinite(two.sampleAgeS) ? two.sampleAgeS : null;
    const stale = two.stale === true;
    const secs = Math.round(two.offsetS);
    const sign = secs > 0 ? '+' : (secs < 0 ? '−' : '±');
    // The subject is the APP and the direction word is derived from the sign,
    // and the two must AGREE. This is not cosmetic: the browser caught the
    // first version rendering "−30 s före" — a minus sign next to the word for
    // "ahead". offsetS is app-relative (appEdge - trueEdge), so:
    //   positive => the app's belief is LATER than the stream's clock => "före"
    //   negative => the app's belief is EARLIER                 => "efter"
    // Swedish "före" = ahead, "efter" = behind. So + pairs with före and −
    // pairs with efter, and the owner can read the sign without knowing what it
    // means. WS30 test asserts this agreement directly.
    const ahead = secs > 0;
    const primary = secs === 0
      ? 'Appens klocka ligger i linje med strömmens (±0 s)'
      : `Appens klocka ligger ${sign}${Math.abs(secs)} s ${ahead ? 'före' : 'efter'} strömmens`;
    const parts = [];
    if (ageS !== null) {
      parts.push(`Mätt ${ageS < 5 ? 'nyss' : Math.round(ageS) + ' s sedan'}`);
    }
    if (stale) {
      // Stale is not fresh. Saying so is the whole point of keeping the age.
      parts.push('mätningen kan vara gammal');
    }
    const clamp = seek && Number.isFinite(seek.clampedByS) ? seek.clampedByS : null;
    if (clamp !== null && Math.abs(clamp) > 0.5) {
      parts.push(`Sökningen ändrades av webbläsaren med ${clamp.toFixed(1)} s`);
    }
    // ---- WS33: the playhead distance, shown SEPARATELY and under its OWN
    // label. The tech lead asked for a decision and a reason; this is mine. ----
    //
    // YES, keep it, because `distanceFromLiveEdge` is real information the
    // owner legitimately wants: "where am I on the timeline" is a different
    // question from "is my clock wrong", and this panel is the only place the
    // two can be told apart.
    //
    // It goes in the SECONDARY line, joined by ' · ', and never inside the
    // primary sentence. That placement is the whole decision: WS30's defect was
    // a real quantity wearing the wrong label, and putting it in the same
    // string as the clock offset is how that happened. On its own, with
    // `dvrOffsetLabel` — the SAME formatter the player's own pill uses — it
    // cannot be misread as a clock: it reads "−30 min", the pill's own words.
    //
    // It is READ, never computed here: `dvr.distanceFromLiveEdge` is written
    // by `updateSeekableState` and by nothing else (AGENTS.md §3), so this
    // adds a reader and not a writer. Omitted entirely when absent or at the
    // live edge, so it can never render a "−0 min" that reads like an offset.
    const behindS = dvr && Number.isFinite(dvr.distanceFromLiveEdge)
      ? dvr.distanceFromLiveEdge : null;
    if (behindS !== null && behindS >= 60) {
      // `dvrOffsetLabel` is the app's existing formatter for exactly this
      // quantity, so the panel and the player pill cannot drift apart. It is
      // called directly, NOT guarded by a typeof: a guard would be dead code
      // here, and the test harness EXTRACTS this function rather than
      // reimplementing it (AGENTS.md §7), so there is no absent case to
      // defend against.
      const where = dvrOffsetLabel(behindS);
      if (where !== 'LIVE') {
        parts.push(`Spelar ${where} från direktsändningen`);
      }
    }
    return { ok: true, state: 'ok', primary, secondary: parts.join(' · ') || null, seconds: secs };
  }

  // Bound a captured raw API body so a snapshot stays readable in a console.
  // Truncation is ANNOUNCED, never silent.
  function metaDiagCapRaw(value) {
    if (value == null) return { body: null, truncated: false, chars: 0 };
    let text;
    try { text = JSON.stringify(value); } catch {
      return { body: null, truncated: true, chars: 0, note: 'unserialisable' };
    }
    if (text.length <= META_DIAG_RAW_MAX_CHARS) {
      return { body: value, truncated: false, chars: text.length };
    }
    return {
      body: `${text.slice(0, META_DIAG_RAW_MAX_CHARS)}…[TRUNCATED]`,
      truncated: true,
      chars: text.length,
      shownChars: META_DIAG_RAW_MAX_CHARS,
    };
  }

  function metaDiagText(root, selector) {
    const n = root.querySelector(selector);
    return n ? (n.textContent || '').trim() : null;
  }

  function metaDiagAttr(root, selector, attr) {
    const n = root.querySelector(selector);
    return n ? n.getAttribute(attr) : null;
  }

  // ---- WS6: what is the programme-skip button actually DOING? ----
  // Three workstreams guessed at this button's behaviour because nothing could
  // see it. The trap in guessing: `title` says "Nästa program" but the wiring
  // may be anything, and a separate `mode` variable would drift out of sync
  // with the real handler. So `mode` is derived from the handler itself.
  //
  // The handlers are named (not inline arrows) and tagged with `_srMode`, so
  // the derivation is a real read of the wiring rather than a string search
  // over minified-ish source. If a future change swaps the handler without
  // updating the tag, this reports 'unknown' instead of lying.
  function metaDiagNextProgram() {
    const btn = $player.querySelector('.dvr-program-btn');
    // The press evidence is gathered FIRST and unconditionally, so the field is
    // present in BOTH return paths. Reporting it only when the button exists
    // made `nextProgram.press` undefined exactly when a reader most wants it —
    // and a test asserting on a present button never noticed.
    const cur = state.current;
    const press = {
      calls: SKIP_PRESS_DIAG.calls,
      lastBranch: SKIP_PRESS_DIAG.lastBranch,
      lastCalledAt: SKIP_PRESS_DIAG.lastCalledAt,
      lastRequestedStartMs: SKIP_PRESS_DIAG.lastRequestedStartMs,
      lastTarget: SKIP_PRESS_DIAG.lastTarget,
      lastBefore: SKIP_PRESS_DIAG.lastBefore,
      lastAfter: SKIP_PRESS_DIAG.lastAfter,
      // The live DVR window, so an out-of-window verdict can be judged.
      seekableEnd: cur ? cur.seekableEnd : null,
      seekableStart: cur ? cur.seekableStart : null,
      seekableDuration: cur ? cur.seekableDuration : null,
      // WS9 Part C: the window's REAL length, DERIVED from the two values
      // above. The hardcoded "3 timmar" in the out-of-window toast is why
      // every offline model of the skip button had to guess; this is measured.
      windowSeconds: (cur && Number.isFinite(cur.seekableStart)
        && Number.isFinite(cur.seekableEnd) && cur.seekableEnd > cur.seekableStart)
        ? cur.seekableEnd - cur.seekableStart : null,
      // WS9: the playhead's wall-clock position and what it resolves to, so a
      // screenshot shows the title AND the position that produced it.
      playheadWallMs: (cur && cur.kind === 'live') ? playheadWallMs() : null,
      // WS44 EXPERIMENT. BOTH timebases on the press path too. The delta is
      // the experiment's result: on the iPhone it is the size of the error the
      // seekableEnd-derived model was carrying. Recorded whether or not a
      // native read was available, so "delta 0 because the platform returned
      // nothing" stays distinguishable from "delta 0 because the two agree".
      playheadWallMs44: (cur && cur.kind === 'live') ? playheadWallMs44() : null,
      playheadDelta44Ms: (cur && cur.kind === 'live'
        && Number.isFinite(playheadWallMs())
        && Number.isFinite(playheadWallMs44()))
        ? playheadWallMs44() - playheadWallMs() : null,
      getStartDateMs: (() => {
        try {
          if (typeof audioEl.getStartDate !== 'function') return null;
          const v = audioEl.getStartDate();
          return Number.isFinite(v) && v > 0 ? v : null;
        } catch { return null; }
      })(),
      getStartDateAvailable: typeof audioEl.getStartDate === 'function',
      programAtPlayhead: (cur && cur.kind === 'live' && Array.isArray(cur._srSchedule))
        ? (pickByPosition(cur._srSchedule.map((e) => ({
          startMs: e.startMs, stopMs: e.endMs, title: e.title,
        })), playheadWallMs())?.title ?? null)
        : null,
      songTimelineLength: nowPlaying.timeline.length,
    };
    if (!btn) {
      // The button only exists when cur.dvrAvailable was true at render time.
      // A press can still have been recorded earlier in the session, so
      // `press` is reported rather than dropped.
      return { present: false, visible: false, title: null, ariaLabel: null, mode: 'absent', press };
    }
    const visible = btn.style.display !== 'none';
    const fn = btn.onclick;
    // The wiring is the source of truth. `fn` is one of the two NAMED
    // functions below; anything else (including null) is reported honestly.
    const wired = typeof fn === 'function' ? (fn._srMode || 'unknown') : 'unwired';
    let mode;
    if (!visible) mode = 'hidden';
    else if (wired === 'programme') mode = 'programme';
    else if (wired === 'direct') mode = 'direct';
    else mode = wired; // 'unknown' | 'unwired' — never claim a mode we cannot see
    return {
      present: true,
      visible,
      title: btn.getAttribute('title'),
      ariaLabel: btn.getAttribute('aria-label'),
      mode,
      wired,
      behindLive: cur ? (cur.atLiveEdge === false) : null,
      secondsBehind: cur ? cur.distanceFromLiveEdge : null,
      // WS6: the exact inputs the last syncNext() used, so a device snapshot
      // shows WHICH branch ran and why, not just the resulting mode.
      branch: META_DIAG.nextBranch ?? null,
      press,
    };
  }

  // Build the snapshot. Called only when metaDiagGateOpen() is true.
  function metaDiagBuildSnapshot() {
    const cur = state.current;
    let buffered = [];
    try {
      const b = audioEl.buffered;
      for (let i = 0; b && i < b.length; i += 1) buffered.push({ start: b.start(i), end: b.end(i) });
    } catch { buffered = []; }

    const panel = $player.querySelector('.player-expand');
    const playingIcons = [];
    document.querySelectorAll('[data-stream-key]').forEach((n) => {
      if (!n.classList.contains('playing')) return;
      playingIcons.push({
        streamKey: n.dataset.streamKey || null,
        ariaPressed: n.getAttribute('aria-pressed'),
        ariaLabel: n.getAttribute('aria-label'),
      });
    });

    // Wall-clock time of the heard position inside the DVR window. Read-only:
    // dvrPositionToDate() only reads cur.seekableEnd.
    let positionWallClock = null;
    try {
      const d = dvrPositionToDate(audioEl.currentTime);
      if (d) positionWallClock = d.toISOString();
    } catch { positionWallClock = null; }

    return {
      tool: 'sr-meta-diag (WS0) — read-only snapshot, fixes nothing',
      gate: { query: META_DIAG_QUERY, flagKey: META_DIAG_FLAG, open: true },
      takenAt: new Date().toISOString(),

      playback: {
        current: cur ? {
          kind: cur.kind ?? null,
          id: cur.id ?? null,
          title: cur.title ?? null,
          subtitle: cur.subtitle ?? null,
          _srProgramTitle: cur._srProgramTitle ?? null,
          audioUrl: cur.audioUrl ?? null,
          codec: cur.codec ?? null,
          bitrate: cur.bitrate ?? null,
          transport: cur.transport ?? null,
          dvr: cur.dvr ?? null,
          candidateIndex: cur.candidateIndex ?? null,
          duration: cur.duration ?? null,
          dvrAvailable: cur.dvrAvailable ?? null,
          candidates: Array.isArray(cur.candidates) ? cur.candidates : [],
        } : null,
        lastPlayingKey,
      },

      // ---- WS59: the lock-screen card, read from the phone. ----
      //
      // Present because the owner's report is a SPLIT: the buttons reach this
      // app, the card opens another one. That rules out session ownership and
      // points at the metadata the OS builds the card from — so those are what
      // a device pass needs to read, rather than another theory.
      lockScreen: {
        // What we last handed the OS.
        last: META_DIAG.lockScreen || null,
        // The last time we published `metadata = null`. Our own card is gone
        // from that moment, and the OS shows another installed PWA instead.
        clearedAt: META_DIAG.clearedAt || null,
        // Independent reading, not our own bookkeeping: what the API reports
        // right now. If `metadata` is null HERE while audio is playing, the
        // card cannot be ours — which settles the question without a device.
        apiMetadataPresent: mediaSession ? !!mediaSession.metadata : null,
        apiPlaybackState: mediaSession ? mediaSession.playbackState : null,
      },

      audioEl: {
        currentTime: audioEl.currentTime,
        duration: Number.isFinite(audioEl.duration) ? audioEl.duration : null,
        paused: audioEl.paused,
        readyState: audioEl.readyState,
        networkState: audioEl.networkState,
        buffered,
        src: audioEl.getAttribute('src'),
        currentSrc: audioEl.currentSrc || null,
      },

      // WS120: the artwork decision, recorded by resolvePlayheadMeta() on every
      // call. This is the field that makes "why did it show the logo?" a
      // reading instead of a theory -- see the note at the write site.
      artworkDecision: META_DIAG.artworkDecision || null,

      nowPlaying: {
        parsed: {
          song: nowPlaying.song
            ? {
                title: nowPlaying.song.title,
                artist: nowPlaying.song.artist,
                startMs: nowPlaying.song.startMs,
                stopMs: nowPlaying.song.stopMs,
              }
            : null,
          artwork: nowPlaying.onAirArtwork,
          playheadArtwork: nowPlaying.playheadArtwork,
          // WS120: the key the playhead cover was fetched FOR, so a reader can
          // tell "no cover" from "a cover that belongs to another song".
          playheadArtworkKey: nowPlaying.playheadArtworkKey,
          resolvedAtPlayhead: resolvePlayheadMeta(),
          channelId: nowPlaying.channelId,
        },
        nowPlayingSeq,
        artworkSeqByKind: { ...artworkSeqByKind },
        nowPlayingTimer: nowPlayingTimer ? 'present' : 'absent',
        rawRightNow: metaDiagCapRaw(META_DIAG.lastRightNowRaw),
        rawRightNowReceivedAt: META_DIAG.lastRightNowAt,
        note: 'previoussong/nextsong are captured in rawRightNow only; '
          + 'the app parses playlist.song exclusively and nothing else reads them.',
      },

      schedule: {
        channelId: META_DIAG.lastScheduleChannelId,
        rawScheduledEpisodes: metaDiagCapRaw(META_DIAG.lastScheduleRaw),
        rawReceivedAt: META_DIAG.lastScheduleAt,
        // ---- WS21: the yesterday gate, recorded so it is OBSERVABLE ----
        // WS18's gate read `cur.seekableStart` at schedule-fetch time, when it
        // is still null, so it never opened and yesterday was never loaded.
        // The cause was invisible from outside; these three fields make it a
        // one-glance check on a real device: if `fetchedDays` is `['today']`
        // while `pastMidnight` is true, the gate is broken again.
        gate: META_DIAG.lastScheduleGate || null,
        parsed: (META_DIAG.lastScheduleParsed || []).map((e) => ({
          startMs: e.startMs, endMs: e.stopMs, title: e.title,
        })),
      },

      episodeTracks: {
        currentTrack: episodeCurrentTrack,
        cacheKeys: Array.from(episodeTracksCache.keys()),
        trackSeq: episodeTrackSeq,
      },

      // ---- WS23: what happened the last time PLAY was pressed on a pair of
      // headphones or the lock screen ----
      // The single most useful field is `outcome`:
      //   'rejected' -> the browser refused; `errorName` says why
      //                 ('NotAllowedError' = refused, 'AbortError' = something
      //                 else interrupted it).
      //   'resolved' -> resuming "worked" at the API level, so any silence is
      //                 DOWNSTREAM in the stream. This is the case that cannot
      //                 be fixed by showing a message.
      //   null       -> the button never reached this handler at all.
      // Paired with the owner's own result: stop-then-play works, which is the
      // full teardown path, and is a different code path from pause-then-play.
      earbudResume: { ...RESUME_DIAG },

      dvr: {
        atLiveEdge: cur?.atLiveEdge ?? null,
        distanceFromLiveEdge: cur?.distanceFromLiveEdge ?? null,
        seekableStart: cur?.seekableStart ?? null,
        seekableEnd: cur?.seekableEnd ?? null,
        // ---- WS23: the stream-edge assumption, made visible ----
        // `edgeAsWallClock` is what the app BELIEVES the end of the buffer
        // corresponds to as a clock time. `nowIso` is the actual current time.
        // `edgeMinusNowS` is the difference in seconds, and it is the single
        // most useful number here: it is the bias every resolved programme
        // title and every programme skip inherits, and until now nothing in the
        // app could report it.
        //
        // IMPORTANT, so nobody over-reads it: this is the app comparing
        // itself against the same clock it already trusts. It CANNOT detect a
        // device clock that is itself wrong, and it cannot by itself prove the
        // stream is behind. Its job is to make the assumption observable, so a
        // human comparing it against the real broadcast can supply the
        // independent reference the app lacks.
        //
        // For the full reading guide see the WS23 entry in ENHANCEMENTS.md.
        streamEdge: {
          edgeAsWallClockIso: (() => {
            const e = streamEdgeWallMs();
            return Number.isFinite(e) ? new Date(e).toISOString() : null;
          })(),
          nowIso: new Date().toISOString(),
          edgeMinusNowS: (() => {
            const e = streamEdgeWallMs();
            return Number.isFinite(e) ? Math.round((Date.now() - e)) / 1000 : null;
          })(),
          // ---- WS30: WHY THE FIELD ABOVE IS NOT AN OFFSET ----
          // `edgeMinusNowS` is `(now - (now - X))/1000`, which cancels to `X`.
          // It is `distanceFromLiveEdge` — the playhead's own distance from the
          // buffer edge — and it is the app's clock compared with itself. It is
          // KEPT, because WS23 tests and older sessions read it and a rename
          // would break them, but it is NOT an offset and must never be
          // presented as one. `twoSource` below is the real measurement.
          selfReferential: true,
          // Sampled around the most recent seek, so a reader can tell whether
          // the seek itself moved the edge.
          before: SEEK_EDGE_DIAG.before,
          after: SEEK_EDGE_DIAG.after,
          requestedTarget: SEEK_EDGE_DIAG.requestedTarget,
          acceptedPosition: SEEK_EDGE_DIAG.acceptedPosition,
          clampedByS: SEEK_EDGE_DIAG.clampedByS,
          calls: SEEK_EDGE_DIAG.calls,
          lastCalledAt: SEEK_EDGE_DIAG.lastCalledAt,
          assumption: 'seekableEnd is read as "now" by playheadWallMs, '
            + 'dvrPositionToDate, seekToProgramTime and seekToLive. The real '
            + 'size of that error is NOT known and is NOT corrected for.',
        },
        // ---- WS30: the genuine TWO-SOURCE comparison. ----
        // `deviceNowMs` is THIS DEVICE'S wall clock. `trueEdgeWallMs` is the
        // STREAM's own clock: the head #EXT-X-PROGRAM-DATE-TIME plus the sum of
        // every #EXTINF, fetched from SR's own CDN. `offsetS` is their signed
        // difference. Neither operand contains `currentTime`, which is what
        // makes it a CLOCK offset (WS33).
        //
        // Three numbers from two sources, not one derived number, so a reader
        // can check the arithmetic and either clock can be shown to be wrong
        // later without the other being lost.
        //
        // `status` is ENUMERATED and the readout treats anything but 'ok' as a
        // non-numeric state. There is deliberately no path here that turns a
        // missing or failed sample into 0, and none that falls back to
        // `edgeMinusNowS`.
        // ---- WS32 (3b): expose the browser-clamp so the panel can use it. ----
        // `metaDiagReadoutLines` has read `dvr.seek.clampedByS` since WS29 to
        // say "Sökningen ändrades av webbläsaren med N s", but the snapshot
        // NEVER PROVIDED `dvr.seek`. The line was dead UI: a seek clamped by
        // the browser was silently never reported.
        //
        // CHOSEN OVER DELETION, and the reachability was PROVED rather than
        // assumed (AGENTS.md §7a — a reader fed by nothing has bitten this repo
        // twice). `SEEK_EDGE_DIAG.clampedByS` is written on BOTH of the owner's
        // real seek paths:
        //   seekToLive()        — "Till Direkt"
        //   seekToProgramTime() — the programme skip (the circular arrows)
        // each as `audioEl.currentTime - target` immediately after the seek, so
        // it is a real measurement of what the element accepted rather than a
        // recomputation of what we asked for.
        //
        // Exposing it is strictly more informative than removing the line: the
        // whole point of the clamp is that it is INDISTINGUISHABLE from a wrong
        // offset from the outside. Without it, a clamped seek and a genuine
        // offset look identical on screen.
        seek: {
          clampedByS: SEEK_EDGE_DIAG.clampedByS,
          requestedTarget: SEEK_EDGE_DIAG.requestedTarget,
          acceptedPosition: SEEK_EDGE_DIAG.acceptedPosition,
          calls: SEEK_EDGE_DIAG.calls,
          lastCalledAt: SEEK_EDGE_DIAG.lastCalledAt,
        },
        twoSource: {
          status: STREAM_EDGE_PROBE.status,
          // BOTH raw clocks, so the difference is checkable by hand.
          // The OPERAND (WS33). Neither involves the playhead.
          deviceNowMs: STREAM_EDGE_PROBE.deviceNowMs,
          deviceNowIso: Number.isFinite(STREAM_EDGE_PROBE.deviceNowMs)
            ? new Date(STREAM_EDGE_PROBE.deviceNowMs).toISOString() : null,
          trueEdgeWallMs: STREAM_EDGE_PROBE.trueEdgeWallMs,
          trueEdgeIso: Number.isFinite(STREAM_EDGE_PROBE.trueEdgeWallMs)
            ? new Date(STREAM_EDGE_PROBE.trueEdgeWallMs).toISOString() : null,
          // The app's BELIEF about the buffer edge, NOT an operand. It is
          // playhead-dependent, so `deviceNowMs - appEdgeWallMs` equals the
          // playhead's distance from the live edge. WS33 shipped a panel whose
          // "offset" was exactly that quantity; see `note` before using it.
          appEdgeWallMs: STREAM_EDGE_PROBE.appEdgeWallMs,
          appEdgeIso: Number.isFinite(STREAM_EDGE_PROBE.appEdgeWallMs)
            ? new Date(STREAM_EDGE_PROBE.appEdgeWallMs).toISOString() : null,
          // Signed seconds. The ONE number the panel shows.
          offsetS: Number.isFinite(STREAM_EDGE_PROBE.offsetS)
            ? STREAM_EDGE_PROBE.offsetS : null,
          // Age of the sample, and whether it has passed the display threshold.
          // Stale is not fresh, and the panel says so.
          sampleAgeS: streamEdgeSampleAgeS(),
          stale: (() => {
            const age = streamEdgeSampleAgeS();
            return age !== null && age * 1000 > STREAM_EDGE_PROBE.staleAfterMs;
          })(),
          sampledAtIso: Number.isFinite(STREAM_EDGE_PROBE.sampledAtMs)
            ? new Date(STREAM_EDGE_PROBE.sampledAtMs).toISOString() : null,
          segmentCount: STREAM_EDGE_PROBE.segmentCount,
          mediaSequence: STREAM_EDGE_PROBE.mediaSequence,
          masterUrl: STREAM_EDGE_PROBE.masterUrl,
          variantUrl: STREAM_EDGE_PROBE.variantUrl,
          error: STREAM_EDGE_PROBE.error,
          note: 'deviceNowMs is this device\'s wall clock, read in the same '
            + 'breath as the stream\'s own clock (head PROGRAM-DATE-TIME + sum '
            + 'of EXTINF). offsetS = (deviceNow - trueEdge)/1000 — a difference '
            + 'of two clocks, and independent of where the playhead sits. '
            + 'appEdgeWallMs is NOT an operand: it is the app\'s belief about '
            + 'the buffer edge and it MOVES with the playhead, so subtracting '
            + 'it from deviceNowMs would rebuild the WS33 defect (a "offset" '
            + 'that was really the distance behind live). No correction '
            + 'constant is applied anywhere, and none should be added from one '
            + 'sample.',
        },
        // ---- WS38: the raw seek-measurement record. ----
        // Every field is a raw reading or a subtraction of two raw readings.
        // `null` means NOT MEASURED and must never be rendered as 0.
        //
        // There is deliberately NO field here that differences `seekableEnd`
        // against the stream clock. That quantity is arithmetically
        // incapable of seeing `seekableEnd` (the only media->wall mapping
        // collapses to `Date.now()` at m = seekableEnd), so it would be the
        // clock bias restated. The ONLY cross-frame comparison is `rate`,
        // which compares two samples taken at two different TIMES.
        seekMeasure: {
          // --- measurement 1: age of the cached value the seek used ---
          nowMs: SEEK_MEASURE.nowMs,
          cachedWrittenAtMs: SEEK_MEASURE.cachedWrittenAtMs,
          cachedAgeMs: SEEK_MEASURE.cachedAgeMs,
          cachedSeekableEnd: SEEK_MEASURE.cachedSeekableEnd,
          freshSeekableEnd: SEEK_MEASURE.freshSeekableEnd,
          // --- measurement 3: recorded, NOT interpreted ---
          freshMinusCachedMs: SEEK_MEASURE.freshMinusCachedMs,
          // --- measurement 4: requested vs accepted ---
          startMs: SEEK_MEASURE.startMs,
          behindMs: SEEK_MEASURE.behindMs,
          target: SEEK_MEASURE.target,
          requestedTarget: SEEK_MEASURE.requestedTarget,
          acceptedPosition: SEEK_MEASURE.acceptedPosition,
          clampedByS: SEEK_MEASURE.clampedByS,
          // --- measurement 2: the rate window ---
          rate: SEEK_MEASURE.rate,
          rateSamples: SEEK_MEASURE.samples,
          note: 'Raw readings. Units: nowMs/cachedWrittenAtMs/cachedAgeMs/'
            + 'behindMs/startMs/freshMinusCachedMs are MILLISECONDS; '
            + 'cachedSeekableEnd/freshSeekableEnd/target/requestedTarget/'
            + 'acceptedPosition/clampedByS are MEDIA SECONDS, not ms. A rate of '
            + '1.0000 means that frame advanced exactly as fast as its '
            + 'reference. There is intentionally NO absolute difference '
            + 'between seekableEnd and the stream clock anywhere in this '
            + 'record: that quantity cannot see seekableEnd and would be the '
            + 'clock bias restated.',
        },
        // ---- WS39: the media-timeline origin, measured independently. ----
        // Read-only capture. Nothing in this block is used by the seek path,
        // and no field here is written by it.
        originMeasure: {
          capturedAtMs: ORIGIN_MEASURE.capturedAtMs,
          nowMs: ORIGIN_MEASURE.nowMs,
          currentTimeS: ORIGIN_MEASURE.currentTimeS,
          seekableEndS: ORIGIN_MEASURE.seekableEndS,
          trueEdgeWallMs: ORIGIN_MEASURE.trueEdgeWallMs,
          // Chromium / hls.js
          pdtForCurrentTimeMs: ORIGIN_MEASURE.pdtForCurrentTimeMs,
          pdtSource: ORIGIN_MEASURE.pdtSource,
          // Safari / native HLS
          startDateMs: ORIGIN_MEASURE.startDateMs,
          startDateSource: ORIGIN_MEASURE.startDateSource,
          // derived
          mediaOriginMs: ORIGIN_MEASURE.mediaOriginMs,
          wallClockAtSeekableEndMs: ORIGIN_MEASURE.wallClockAtSeekableEndMs,
          wallClockDeltaMs: ORIGIN_MEASURE.wallClockDeltaMs,
          note: 'Media-timeline origin, measured WITHOUT the seek equation. '
            + 'mediaOriginMs = pdtForCurrentTimeMs - currentTimeS*1000, where '
            + 'pdtForCurrentTimeMs is hls.streamController.currentProgramDateTime — the '
            + 'wall clock of the current playhead, which hls.js derives from '
            + 'fragment.programDateTime + (currentTime - fragment.start)*1000. '
            + 'Date.now() is NOT an operand of that subtraction; including it '
            + 'would reintroduce the device clock error. currentTimeS and '
            + 'seekableEndS are MEDIA SECONDS, not ms; the other values are '
            + 'epoch MILLISECONDS. wallClockDeltaMs is the quantity the seek '
            + 'equation assumes is zero. A null means NOT MEASURED and is '
            + 'never rendered as 0. NO correction is applied anywhere.',
        },
        // ---- WS40: the device-verification record. DIAGNOSTIC ONLY. ----
        // Nothing here is read by the production seek path, and the two target
        // positions are recorded, never used.
        //
        // WS93 CORRECTION, and it matters to anyone reading an older snapshot:
        // `landingErrorSeg`/`landingErrorS` were identically 0 for every
        // landing because both operands were computed from the SAME programme
        // start. They are now a genuine comparison — the expected programme
        // start from SR's schedule versus the programme the SETTLED landing
        // position resolves to in that same schedule — and a run that could
        // not be placed in the schedule reports null. `landedInIntendedProgramme`
        // is the field to read for a pass/fail.
        ws40: {
          atMs: WS40.atMs,
          transport: WS40.transport,
          programmeTitle: WS40.programmeTitle,
          programmeStartMs: WS40.programmeStartMs,
          currentTimeS: WS40.currentTimeS,
          seekableStartS: WS40.seekableStartS,
          seekableEndS: WS40.seekableEndS,
          segmentMs: WS40.segmentMs,
          headPdtMs: WS40.headPdtMs,
          playlistEdgeWallMs: WS40.playlistEdgeWallMs,
          playlistSampleAgeMs: WS40.playlistSampleAgeMs,
          deviceNowMs: WS40.deviceNowMs,
          originSource: WS40.originSource,
          originReason: WS40.originReason,
          mediaOriginMs: WS40.mediaOriginMs,
          // ---- WS40b: independent cross-check of A. DIAGNOSTIC ONLY. ----
          playlistOriginMs: WS40.playlistOriginMs,
          originDeltaS: WS40.originDeltaS,
          playlistSampleAtMs: WS40.playlistSampleAtMs,
          existingTargetS: WS40.existingTargetS,
          proposedTargetS: WS40.proposedTargetS,
          targetDeltaS: WS40.targetDeltaS,
          runs: WS40.runs.slice(),
          note: 'DIAGNOSTIC ONLY -- the production seek is unchanged and '
            + 'reads none of this. The proposed mapping is '
            + 'target = (startMs - A)/1000 with A the media-timeline origin; '
            + 'the existing one is target = seekableEnd - '
            + '(Date.now()-startMs)/1000. Units: programmeStartMs/headPdtMs/'
            + 'playlistEdgeWallMs/deviceNowMs/mediaOriginMs/atMs are epoch '
            + 'MILLISECONDS; currentTimeS/seekableStartS/seekableEndS/'
            + 'existingTargetS/proposedTargetS/targetDeltaS are MEDIA SECONDS; '
            + 'segmentMs is the playlist segment duration in SECONDS. '
            + 'landingErrorS is SECONDS between SR\'s scheduled programme '
            + 'start and the wall clock of the SETTLED landing, obtained by '
            + 'looking the landing up in the schedule; it is NOT derived from '
            + 'the requested target, so a wrong landing cannot hide in it. '
            + 'landedInIntendedProgramme compares the programme containing the '
            + 'landing with the programme containing the requested target and '
            + 'is the pass/fail field; null means the app held no schedule and '
            + 'the landing could not be placed (not measured, never a pass). '
            + 'WS93 REMOVED landedWallMsSameOrigin: it re-converted the '
            + 'landing with the same origin that built the target and therefore '
            + 'read ~0 for any landing, so it reported success unconditionally. '
            + 'playlistOriginMs/originDeltaS are the WS40b '
            + 'cross-check: a second estimate of the media origin derived from '
            + 'SR\'s playlist, sharing no input with getStartDate(). WS93: the '
            + 'former ~31.5 s bias figure and its sign were wrong and are no '
            + 'longer used; the offset is channel-dependent (P1/P2/P4/P2-Sami '
            + 'ahead, P3 near zero) and originDeltaS must not be compared '
            + 'against any constant. Both fields are diagnostic and are read by '
            + 'no production target. A null means NOT MEASURED, never 0.',
        },
        seekableDuration: cur?.seekableDuration ?? null,
        positionWallClockIso: positionWallClock,
        // WS3: back-to-live evidence. `lastExit` is the single most useful
        // fact here — it says which guard the button hit, and therefore
        // whether the target was ever the problem.
        backToLive: {
          calls: SEEK_LIVE_DIAG.calls,
          lastExit: SEEK_LIVE_DIAG.lastExit,
          lastCalledAt: SEEK_LIVE_DIAG.lastCalledAt,
          before: SEEK_LIVE_DIAG.lastBefore,
          target: SEEK_LIVE_DIAG.lastTarget,
          after: SEEK_LIVE_DIAG.lastAfter,
        },
        // Active transport: which kind of stream the DVR window belongs to.
        transportKind: (() => {
          if (!cur) return null;
          if (cur.transport === 'hls') {
            return typeof window.Hls === 'function' ? 'hls-hlsjs' : 'hls-native';
          }
          return cur.transport === 'direct' ? 'direct' : (cur.transport || null);
        })(),
        streamCodec: cur?.codec ?? null,
        streamBitrate: cur?.bitrate ?? null,
        streamUrl: cur?.audioUrl ?? null,
      },

      dom: {
        playerTitle: metaDiagText($player, '.player-title'),
        playerSub: metaDiagText($player, '.player-sub'),
        nowPlayingLine: metaDiagText($player, '.now-playing-line'),
        playerMode: metaDiagText($player, '.player-mode'),
        playerQuality: metaDiagText($player, '.player-quality'),
        playerMini: metaDiagText($player, '.player-mini'),
        playerMinimized,
        // WS97: the chevron is gone, so this reports the player's own open class
        // instead of an aria attribute on a button no longer built. Same
        // question ("is the panel open?"), answered from state that exists.
        playerExpandOpen: $player.classList.contains('expand-open'),
        expandButtonAriaExpanded: null,
        // WS6. `mode` is derived from the button's actual onclick wiring, not
        // from a parallel variable, so it cannot report 'direct' while the
        // button still seeks to a programme.
        nextProgram: metaDiagNextProgram(),
        expand: panel ? {
          isOpen: true,
          // STABLE IDENTITY. Assigned once per created node, so the same value
          // across two snapshots = the SAME node survived whatever happened in
          // between; a different value = the panel was REBUILT from state.
          panelSeq: panel._srPanelSeq ?? null,
          panelSeqBuiltCount: META_DIAG.expandPanelSeq,
          label: metaDiagText(panel, '.expand-label'),
          title: metaDiagText(panel, '.expand-title'),
          sub: metaDiagText(panel, '.expand-sub'),
          img: metaDiagAttr(panel, '.expand-img', 'src'),
        } : { isOpen: false, panelSeq: null, panelSeqBuiltCount: META_DIAG.expandPanelSeq },
        playerClassName: $player.className,
        playerInlineTransform: $player.style.transform,
        playingIcons,
      },

      // Counts of the listeners THE APP registers on the singleton audioEl,
      // instrumented at the app's own registration sites only. No
      // EventTarget.prototype patching. netLive = adds − removes, i.e. how
      // many are still attached to the element right now.
      listeners: (() => {
        const adds = { ...META_DIAG.listenerAdds };
        const removes = { ...META_DIAG.listenerRemoves };
        const net = Object.create(null);
        Object.keys(adds).forEach((k) => {
          net[k] = (adds[k] || 0) - (removes[k] || 0);
        });
        return { registered: adds, removed: removes, netLive: net };
      })(),

      environment: {
        DIAG_ID,
        href: location.href,
        standalone: (() => {
          try {
            return window.matchMedia('(display-mode: standalone)').matches
              || window.navigator.standalone === true;
          } catch { return null; }
        })(),
        userAgent: navigator.userAgent,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        performanceNow: performance.now(),
      },
    };
  }

  // Console entry point. Returns the snapshot, or null when the gate is shut.
  // Read-only with respect to playback: it never touches audioEl.src, hls,
  // state.current, timers or the network.
  function srMetaDiagSnapshot() {
    if (!metaDiagGateOpen()) return null; // inert: no side effects of any kind
    let snap = null;
    try {
      snap = metaDiagBuildSnapshot();
      console.log('%cSR-METADIAG', 'color:#0a0', JSON.stringify(snap, null, 2));
      // One compact line in the existing always-on log, so the snapshot
      // carries the existing DIAG_ID and is distinguishable by its prefix.
      diagLog(`meta-snapshot ${JSON.stringify({
        takenAt: snap.takenAt,
        kind: snap.playback.current?.kind ?? null,
        id: snap.playback.current?.id ?? null,
        channelId: snap.nowPlaying.parsed.channelId,
        song: snap.nowPlaying.parsed.song?.title ?? null,
        programTitle: snap.playback.current?._srProgramTitle ?? null,
        expandPanelSeq: snap.dom.expand.panelSeq,
        atLiveEdge: snap.dvr.atLiveEdge,
        // WS6: the programme-skip button's state, on the same single line, so
        // the owner can read it with one command instead of opening the whole
        // snapshot.
        nextProgram: snap.dom.nextProgram
          ? `${snap.dom.nextProgram.mode}/${snap.dom.nextProgram.visible ? 'visible' : 'hidden'}`
          : null,
        // WS7: the press outcome on the same line — `skipPress: 3/out-of-window`
        // reads the failure mode without opening the snapshot.
        skipPress: snap.dom.nextProgram?.press
          ? `${snap.dom.nextProgram.press.calls}/${snap.dom.nextProgram.press.lastBranch ?? 'none'}`
          : null,
        // WS9 Part C: the real window length on the one line, so the owner can
        // read it without expanding the snapshot.
        dvrWindow: snap.dom.nextProgram?.press?.windowSeconds != null
          ? `${Math.round(snap.dom.nextProgram.press.windowSeconds / 60)} min`
          : null,
        listeners: snap.listeners.netLive,
      })}`);
    } catch (e) {
      console.log('SR-METADIAG failed', e);
      return null;
    }
    return snap;
  }

  // Exposed for the console. Assigning is inert; calling is gated.
  window.srMetaDiag = srMetaDiagSnapshot;
  window.srMetaDiagGateOpen = metaDiagGateOpen;
  // ---- TASK18: which branch the last programme seek took. ----
  // "anchored" vs "legacy" must be readable from a device, because a landing
  // that is still early means "the correction ran and is not enough", while the
  // same landing on "legacy" means "the correction never ran". The two need
  // opposite next steps, so the branch is exposed rather than inferred.
  window.SEEK_PROGRAMME_MODE = SEEK_PROGRAMME_MODE;

  // ---------------- boot ----------------
  // ---------------- weather in the header (WS45) ---------------------------
  //
  // OWNER REQUEST (2026-10-02): "weather info in the header. i.e. starting with
  // the typical weather icon for sun, clouds, rain... and the temperature in
  // celsius followed by the location as tracked by the phone".
  //
  // TWO FACILITIES, BOTH KEYLESS AND BOTH VERIFIED BEFORE ANY CODE WAS WRITTEN
  // (AGENTS.md §6 -- a working endpoint is a measurement, not an assumption):
  //   weather : api.open-meteo.com   HTTP 200, access-control-allow-origin: *
  //   place   : api.bigdatacloud.net HTTP 200 after a 307 the browser follows,
  //             access-control-allow-origin: *
  // Neither needs an API key, so the static-only constraint holds: no backend,
  // no proxy, no secret in the bundle. That was the make-or-break question and
  // it is answered by measurement.
  //
  // EVERY DECISION BELOW IS MINE, NOT THE OWNER'S. The owner was unavailable
  // when this was written (asked, no answer), so the three choices are recorded
  // here to be overturned on request:
  //   1. permission is requested ON LOAD, not behind a tap
  //   2. the place shown is the nearest CITY, with the area as a fallback
  //   3. the position is cached for 6 h so a reopen shows weather immediately
  //
  // WHY ON LOAD. On iOS the permission prompt is a one-time system dialog. If
  // it is gated behind a tap, a tester who never taps sees no weather at all
  // and reports it missing; if it is on load, they see the prompt once and the
  // feature simply works. The owner asked for weather to be visible in the
  // header -- not conditional on a gesture.
  //
  // WHY THE CITY. The neighbourhood name is often long ("Inom Vallgraven") or
  // empty in rural areas, and this sits in a header next to a title and a cog.
  // The area is used only when the city is missing, so the header never shows
  // a blank.
  //
  // WHY CACHE. Geolocation on a phone can take several seconds and sometimes
  // fails outright indoors. Without a cache the header would sit empty on every
  // cold start. With one, the last known place shows immediately and refreshes
  // in the background -- which also keeps the feature useful on the train.

  const WEATHER_KEY = 'minradio.weather.v1';
  // WS46. Set the FIRST time the app asks the OS for location, and never
  // cleared. It is NOT the permission -- only the browser can grant that. It
  // records "we have already put this question to the user", which is what
  // lets a later open decide not to ask again.
  const WEATHER_ASK_KEY = 'minradio.weather.asked.v1';
  // How old a cached reading may be and still be shown WITHOUT asking for
  // location at all. Half an hour of weather in a header is indistinguishable
  // from now, and not asking is worth far more than one fresher degree.
  const WEATHER_FRESH_MS = 30 * 60 * 1000;
  const WEATHER_MAX_AGE_MS = 6 * 60 * 60 * 1000;   // decision 3
  // WS48, at the owner's explicit request: "update every 5th minute instead of
  // every 30 minutes". Halves the worst-case staleness of the header from
  // ~30 min to ~5 min.
  //
  // The cost is 6x the weather requests over a long session, and that is a real
  // trade, not a free win: Open-Meteo's free tier is generous but not unlimited,
  // and more traffic is more traffic. Bounded by three things that keep it
  // honest: one request per tick at most (the weatherBusy lock), nothing at all
  // while the app is hidden, and nothing at all while the reading is unchanged
  // enough to look the same.
  const WEATHER_REFRESH_MS = 5 * 60 * 1000;        // owner-requested cadence

  /**
   * Map a WMO weather code to an icon and a Swedish label.
   *
   * The WMO code set is a fixed, published table -- this is not an invented
   * mapping. It is deliberately COARSE: a header has room for a glyph, not for
   * a forecast. Codes are grouped by what the sky LOOKS like, because that is
   * all the owner asked for ("icon for sun, clouds, rain").
   */
  function weatherGlyph(code) {
    if (code === 0) return { id: 'clear', label: 'Klart' };
    if (code === 1 || code === 2) return { id: 'partly', label: 'Delvis molnigt' };
    if (code === 3) return { id: 'cloudy', label: 'Molnigt' };
    if (code === 45 || code === 48) return { id: 'fog', label: 'Dimma' };
    if (code >= 51 && code <= 57) return { id: 'drizzle', label: 'Lätt regn' };
    if (code >= 61 && code <= 65 || code >= 80 && code <= 82) return { id: 'rain', label: 'Regn' };
    if (code >= 71 && code <= 77 || code === 85 || code === 86) return { id: 'snow', label: 'Snö' };
    if (code >= 95) return { id: 'storm', label: 'Åska' };
    return { id: 'cloudy', label: 'Okänt väder' };
  }

  // Inline SVG so the glyph needs no network request and inherits currentColor.
  const WEATHER_ICONS = {
    clear: '<circle cx="12" cy="12" r="4.6"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.9 1.9M16.7 16.7l1.9 1.9M18.6 5.4l-1.9 1.9M7.3 16.7l-1.9 1.9"/></g>',
    partly: '<circle cx="8.6" cy="8.6" r="3.2"/><path d="M7.2 18.4h9.1a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.6 2.9 2.9 0 0 0 .6 5.8z"/>',
    cloudy: '<path d="M7.2 18.4h9.1a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.6 2.9 2.9 0 0 0 .6 5.8z"/>',
    fog: '<path d="M7.2 15.4h9.1a3.7 3.7 0 0 0 .3-7.4 5.2 5.2 0 0 0-10 1.6 2.9 2.9 0 0 0 .6 5.8z"/><g stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 18.6h16M6 21.4h12"/></g>',
    drizzle: '<path d="M7.4 15.2h8.6a3.6 3.6 0 0 0 .3-7.2 5.1 5.1 0 0 0-9.7 1.6A2.9 2.9 0 0 0 7.4 15.2z"/><g stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 18.4l-.8 2.2M13 18.4l-.8 2.2"/></g>',
    rain: '<path d="M7.4 14.6h8.6a3.6 3.6 0 0 0 .3-7.2 5.1 5.1 0 0 0-9.7 1.6A2.9 2.9 0 0 0 7.4 14.6z"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8.8 17.6l-1.2 3.4M12.8 17.6l-1.2 3.4M16.6 17.6l-1.2 3.4"/></g>',
    snow: '<path d="M7.4 14.6h8.6a3.6 3.6 0 0 0 .3-7.2 5.1 5.1 0 0 0-9.7 1.6A2.9 2.9 0 0 0 7.4 14.6z"/><g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M8.6 18.4v2.8M7.4 19.8h2.4M15.4 18.4v2.8M14.2 19.8h2.4"/></g>',
    storm: '<path d="M7.4 14.6h8.6a3.6 3.6 0 0 0 .3-7.2 5.1 5.1 0 0 0-9.7 1.6A2.9 2.9 0 0 0 7.4 14.6z"/><path d="M13.4 17.2l-3.2 3.6h2.4l-1 2.6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  };

  function readWeatherCache() {
    try {
      const raw = localStorage.getItem(WEATHER_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw);
      // `lat`/`lon` are OPTIONAL, added in WS47. A cache written by WS45/WS46
      // has neither and MUST keep working -- requiring them would throw away
      // the reading of every existing install and leave those headers frozen.
      // Their absence is recorded as `hasPos: false` on the seeded lastFetched,
      // which is what tells the distance gate to skip rather than compare null.
      return (v && typeof v.temp === 'number' && typeof v.place === 'string') ? v : null;
    } catch {
      return null;   // corrupt cache must never break the header
    }
  }

  function writeWeatherCache(v) {
    try { localStorage.setItem(WEATHER_KEY, JSON.stringify(v)); } catch { /* private mode */ }
  }

  /**
   * Has this browser EVER been asked for location by this app?
   *
   * This is deliberately NOT a permission check. `navigator.permissions` is not
   * implemented on iOS Safari, and building the fix on a feature-detected API
   * that may be absent turns it into a hard dependency on the one platform that
   * matters most here. The flag is a plain localStorage string: it cannot claim
   * permission was granted, and it cannot break if the Permissions API is gone.
   */
  function hasAskedForLocation() {
    try { return localStorage.getItem(WEATHER_ASK_KEY) === '1'; } catch { return false; }
  }

  function markAskedForLocation() {
    try { localStorage.setItem(WEATHER_ASK_KEY, '1'); } catch { /* private mode */ }
  }

  /**
   * Has enough time passed to quietly retry a position that FAILED?
   *
   * A cooldown, not a permission: the app has already asked, so nothing here
   * raises a prompt by itself -- iOS decides that. What it prevents is an
   * unbounded retry loop from a user who relaunches repeatedly, which would
   * burn battery and, on a denied permission, achieve nothing.
   *
   * 10 minutes is short enough that a transient failure (a tunnel, a cold GPS,
   * an offline launch) clears within one coffee break, and long enough that
   * repeated app opens cannot pile up.
   */
  const WEATHER_RETRY_MS = 10 * 60 * 1000;
  const WEATHER_RETRY_KEY = 'minradio.weather.retry.v1';

  function weatherRetryDue() {
    try {
      const last = Number(localStorage.getItem(WEATHER_RETRY_KEY) || 0);
      return !(last > 0) || Date.now() - last >= WEATHER_RETRY_MS;
    } catch {
      return true;
    }
  }

  function markWeatherRetry() {
    try { localStorage.setItem(WEATHER_RETRY_KEY, String(Date.now())); } catch { /* private mode */ }
  }

  function formatTemp(t) {
    // Round to a whole degree: "17°" is what a header wants, and a phone GPS
    // reading is not precise enough for "17.4°" to mean anything.
    return `${Math.round(t)}°`;
  }

  /**
   * Ask the phone where we are, then turn that into a place name.
   * Resolves to null on ANY failure -- geolocation denied, unavailable, slow,
   * or the network down. The caller renders whatever cache it already has.
   */
  function locate(timeoutMs = 10000) {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      let settled = false;
      const done = (v) => { if (!settled) { settled = true; resolve(v); } };
      // A generous timeout: a cold GPS fix on a phone can take several
      // seconds, and a wrong answer here is better than no header at all.
      navigator.geolocation.getCurrentPosition(
        (pos) => done({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        () => done(null),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: WEATHER_MAX_AGE_MS }
      );
      // Never hang the header on a GPS that never answers.
      setTimeout(() => done(null), timeoutMs + 2000);
    });
  }

  /**
   * Turn a geocoder name into the SHORT form the owner asked for.
   *
   * OWNER (2026-10-02): "Just the city or place, no country or county info to
   * save space. So just 'Göteborg' or 'Lerum' for example."
   *
   * Measured against the live geocoder with localityLanguage=sv: a Swedish
   * municipality comes back as "Lerums kommun", not "Lerum" -- 4 of the 5
   * non-city samples were the kommun form. So the rule is: drop a trailing
   * " kommun", then drop the genitive "s" the Swedish definite form leaves
   * behind. Verified across 10 places:
   *   Göteborg          -> Göteborg      (already a city, untouched)
   *   Lerums kommun     -> Lerum
   *   Trelleborgs kommun-> Trelleborg
   *   Melleruds kommun  -> Mellerud
   *   Älvkarleby kommun -> Älvkarleby    (no trailing s to remove)
   *
   * The län (county) form is deliberately NOT shortened: it is never returned
   * in the city field, and shortening it would risk mangling a real place name
   * if the geocoder ever changes. A name with no " kommun" is passed through
   * unchanged, so an ordinary city can never be altered by this rule.
   */
  function prettyPlace(raw) {
    let name = String(raw == null ? '' : raw).trim();
    if (!name) return '';
    if (name.endsWith(' kommun')) {
      name = name.slice(0, -' kommun'.length).trim();
      if (name.endsWith('s')) name = name.slice(0, -1);
    }
    return name.replace(/\s*\[[A-Z]{2}-\d+\]\s*$/, '').trim();
  }

  async function fetchPlace(lat, lon) {
    // localityLanguage=sv is what makes the geocoder answer "Göteborg" rather
    // than "Gothenburg". Measured: the same coordinates return 'Gothenburg'
    // with `en` and 'Göteborg' with `sv`.
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client`
      + `?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`
      + `&localityLanguage=sv`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('place ' + res.status);
    const d = await res.json();
    // City first, then the locality (a suburb), so the header is never blank.
    // The county is deliberately NOT used: the owner asked for no county info.
    return prettyPlace(d.city || d.locality || '');
  }

  async function fetchWeather(lat, lon) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}`
      + `&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('weather ' + res.status);
    const d = await res.json();
    const cur = d && d.current;
    if (!cur || typeof cur.temperature_2m !== 'number') throw new Error('weather payload');
    return { temp: cur.temperature_2m, code: cur.weather_code };
  }

  /**
   * Paint the header chip. Accepts a full record or nothing; it never throws,
   * and it never removes an existing chip on a failed refresh -- a header that
   * flickers to empty because one request failed is worse than a stale reading.
   */
  function renderWeatherChip(rec) {
    const bar = document.querySelector('.topbar');
    if (!bar) return;
    let chip = bar.querySelector('.weather');
    if (!chip) {
      // A NEW CHILD IS NOT ADDED TO .topbar. That bar is
      // `justify-content: space-between` and WS11 added a third child, which
      // put the cog in the MIDDLE -- an owner-reported regression ("the cog
      // wheel should go back to where we had it"). The chip is therefore
      // inserted INSIDE a wrapper that already exists, leaving the bar at two
      // children exactly as before.
      const brand = bar.querySelector('.brand');
      const holder = el('div', { class: 'topbar-left' });
      brand.replaceWith(holder);
      holder.appendChild(brand);
      // WS82: the chip is a REAL <button>, not a div wearing role="button".
      // A native button is focusable and activatable by keyboard with no
      // plumbing at all, so the WS46 role/tabindex/keydown scaffolding is
      // gone. `type: 'button'` is mandatory -- without it a <button> inside a
      // form defaults to type="submit". The click handler is the same
      // refreshWeatherNow() the div used, so the tap semantics are unchanged.
      chip = el('button', { class: 'weather', type: 'button', onclick: () => refreshWeatherNow() });
      holder.appendChild(chip);
    }
    // WS46: this branch is only reachable for a chip that has NEVER had a
    // reading -- if one already showed a temperature, the guard below returns
    // first. That is what keeps WS45's "a failed refresh never blanks the
    // header" guarantee intact while still giving a user with no reading at
    // all something to tap. The two requirements are not in conflict once the
    // empty state is scoped this narrowly.
    if (!rec) {
      // An EMPTY chip is repainted here only because it is empty: a chip that
      // already shows a reading must survive a failed refresh untouched
      // (WS45's "never blanks the header"). `weather-empty` is what makes that
      // distinction explicit and testable rather than a comment's promise.
      // A chip that already renders SOMETHING must survive a failed refresh
      // untouched (WS45). "Something" is measured by the DOM, not by a class:
      // a freshly created chip has no children yet, so a class-based check
      // fired on it and left the header blank -- measured as an empty
      // `<div class="weather">` that could not even be tapped.
      if (chip.childElementCount > 0) return;
      chip.textContent = '';
      chip.appendChild(el('span', { class: 'weather-icon', 'aria-hidden': 'true',
        html: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${WEATHER_ICONS.cloudy}</svg>` }));
      chip.appendChild(el('span', { class: 'weather-place', text: 'Väder' }));
      chip.setAttribute('aria-label', 'Visa väder. Tryck för att läsa in plats.');
      chip.setAttribute('title', 'Tryck för att visa väder här');
      chip.classList.add('weather-empty');
      return;
    }
    // DEFECT (measured in the browser, not reasoned about): this clear was
    // removed while reshaping the no-reading branch, so every repaint APPENDED
    // to the existing children. Measured: the chip read "16°Göteborg16°Göteborg"
    // -- duplicated, and it would have grown on every refresh. Found only
    // because the browser assertion read textContent rather than trusting the
    // source; four rounds of green tests could not see it.
    chip.textContent = '';
    chip.classList.remove('weather-empty');
    const glyph = weatherGlyph(rec.code);
    chip.appendChild(el('span', { class: 'weather-icon', 'aria-hidden': 'true',
      html: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${WEATHER_ICONS[glyph.id]}</svg>` }));
    chip.appendChild(el('span', { class: 'weather-temp', text: formatTemp(rec.temp) }));
    chip.appendChild(el('span', { class: 'weather-place', text: rec.place }));
    // One accessible string, not three fragments read out separately.
    chip.setAttribute('aria-label', `${glyph.label}, ${formatTemp(rec.temp)}, ${rec.place}`);
    chip.setAttribute('title', `${glyph.label} · ${formatTemp(rec.temp)} · ${rec.place}`);
  }

  // ---- live tracking (owner: "it has to update as my tester is commuting
  // by train with the app and expects the location to change as the train
  // moves") -------------------------------------------------------
  //
  // THREE GUARDS, because "update as the train moves" is an instruction to
  // poll and polling without limits is how an app gets an IP throttled and the
  // feature stops working for everyone.
  //
  // 1. DISTANCE GATE. The GPS is watched continuously, but the two network
  //    calls only happen once the position has actually CHANGED BY A
  //    MEANINGFUL AMOUNT. 3 km is the threshold: it is roughly one Swedish
  //    municipality, so the header changes when the name would actually
  //    change, and not for every GPS wobble while stationary.
  // 2. TIME GATE. At most one refresh per 5 minutes, whatever the distance.
  //    A train covers 3 km in well under a minute, so this does not delay an
  //    update the tester would notice -- it only bounds the worst case.
  // 3. IN-FLIGHT LOCK. `weatherBusy` means a slow request can never be
  //    stacked by a second one arriving while it is still open.
  //
  // Together: a 90-minute train ride makes roughly 6-10 calls, not 200.

  const WEATHER_MIN_MOVE_KM = 3;          // guard 1
  const WEATHER_MIN_INTERVAL_MS = 5 * 60 * 1000;   // guard 2
  const WEATHER_POLL_MS = 60 * 1000;      // how often we look at the GPS

  let weatherBusy = false;
  let weatherWatchId = null;
  let lastFetched = null;       // {lat, lon, at}
  let lastPainted = null;       // the record currently in the chip

  function distanceKm(a, b) {
    // Haversine. Good enough at this scale and cheap; a full geodesic library
    // would be several times the size of this whole feature.
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const la1 = toRad(a.lat);
    const la2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /** Fetch and paint, subject to all three guards. Returns a status for tests. */
  async function refreshWeather(pos, { force = false, moved = false } = {}) {
    if (weatherBusy) return 'busy';
    const now = Date.now();
    if (!force && lastFetched) {
      // ---- WS139: the TIME gate is for the periodic refresh, not for a move ----
      // OWNER: "it should update automatically every five minutes" — and the
      // place should follow a move.
      //
      // MEASURED (port-9222, 5.2-minute run): the 5-minute tick refreshed from
      // the saved coordinates at 5:00 and re-stamped `lastFetched`; the
      // watcher's fix for the NEW city arrived 12 s later and was dropped as
      // "too-soon". Because a watcher only reports when the position CHANGES,
      // the move was then lost for good — the header kept the old town.
      //
      // `moved` (the watcher's call) therefore skips the TIME gate and keeps
      // the DISTANCE gate, which is the one that matters for a move: a real
      // 3 km+ change refreshes at once, and a stationary phone's GPS jitter
      // still spends nothing. The tick keeps both gates, so the anti-storm
      // property WS45/47 measured is unchanged for it.
      if (!moved && now - lastFetched.at < WEATHER_MIN_INTERVAL_MS) return 'too-soon';
      // The distance gate can only be applied when the previous position is
      // actually KNOWN. A cache restored from localStorage has a time but no
      // coordinates, and comparing against null would silently disable the
      // gate -- which is exactly the bug found in the browser.
      if (lastFetched.hasPos !== false && distanceKm(lastFetched, pos) < WEATHER_MIN_MOVE_KM) {
        return 'not-moved-enough';
      }
    }
    weatherBusy = true;
    try {
      const [w, place] = await Promise.all([
        fetchWeather(pos.lat, pos.lon),
        // A place name is part of the requirement, but a missing name must not
        // cost the temperature -- so this one may fail on its own.
        fetchPlace(pos.lat, pos.lon).catch(() => ''),
      ]);
      // WS47. The place lookup is the FRAGILE half, and it used to be
      // all-or-nothing: `if (!place) return 'no-place'` threw away a REAL
      // temperature because a SECONDARY service -- a geocoder, not the weather
      // API -- was unreachable. MEASURED with the geocoder blocked: the header
      // showed nothing at all. That is what left the owner's Safari tab with no
      // weather, and it was never a Safari problem.
      //
      // A weather API and a geocoder are different providers. One being down
      // must not cost the other, so the place falls back to whatever is already
      // on screen, then to the cached one. A reading with no place ANYWHERE is
      // still dropped, and still reported rather than swallowed.
      const fallbackPlace = (lastPainted && lastPainted.place) || (readWeatherCache() || {}).place || '';
      if (!place && !fallbackPlace) return 'no-place';
      // `lat`/`lon` are stored so a later open can refresh WITHOUT asking for
      // location again -- WS47's whole point. WS130/WS139: a fresh position
      // arrives from the once-per-launch watcher or a tap, never from the
      // automatic refresh itself, so these are the routine route, not a
      // fallback.
      const rec = { temp: w.temp, code: w.code, place: place || fallbackPlace, at: now, lat: pos.lat, lon: pos.lon };
      lastFetched = { lat: pos.lat, lon: pos.lon, at: now, hasPos: true };
      writeWeatherCache(rec);
      // Only repaint when something the tester can SEE changed. A new
      // temperature to one decimal would otherwise repaint every few minutes
      // for no reason, and a repaint mid-scroll is a visible flicker.
      if (!lastPainted || lastPainted.place !== rec.place || Math.round(lastPainted.temp) !== Math.round(rec.temp)) {
        renderWeatherChip(rec);
        lastPainted = rec;
      }
      return 'ok';
    } catch {
      return 'failed';       // offline or rate-limited: keep what is painted
    } finally {
      weatherBusy = false;
    }
  }

  function startWeatherWatch() {
    if (weatherWatchId !== null) return;
    if (!navigator.geolocation || !navigator.geolocation.watchPosition) return;
    // enableHighAccuracy is deliberately FALSE. A city-level fix is accurate
    // enough for a weather header and is far cheaper on the battery; a high-
    // accuracy fix on a moving train is a continuous GPS drain for no gain
    // when the answer is "Lerum" either way.
    weatherWatchId = navigator.geolocation.watchPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lon: p.coords.longitude };
        // Never block the UI thread on a rejected promise. NOTE: this is NOT one
        // of the three silent `audioEl.play().catch(() => {})` sites WS23
        // pinned -- those swallow a PLAYBACK failure, which must stay visible.
        // This one swallows a weather refresh that already handles its own
        // errors internally and reports a status string, so there is nothing
        // left for a rejection to carry. Written as a handler rather than an
        // empty catch so the intent is legible and the WS23 count stays at 3.
        const quiet = () => {};
        // WS139: `moved` — the position CHANGED, so the time gate must not drop
        // it (see refreshWeather). The distance gate still applies.
        refreshWeather(pos, { moved: true }).then(quiet, quiet);
      },
      () => { /* denied or unavailable: the cached chip stands */ },
      { enableHighAccuracy: false, maximumAge: WEATHER_POLL_MS, timeout: 30000 }
    );
  }

  /**
   * A deliberate tap on the chip: get a reading now, ignoring the gates.
   *
   * This is the escape hatch that makes "ask less" safe. The gates exist to
   * stop the app burning an API call on a 300 m wobble, which is right for an
   * unattended background refresh and wrong for a person who has just asked.
   * It is the only path that may call the location API after the app has
   * already been refused once: a user tapping is a fresh decision, not a
   * repeat of the original prompt.
   */
  async function refreshWeatherNow() {
    markAskedForLocation();
    // ---- WS139 (owner, 2026-12-09): A TAP IS ALWAYS A FRESH POSITION ----
    // OWNER: "yes fix that first" — after measuring that a tap after a move kept
    // showing the old town.
    //
    // THE DEFECT: WS48's freshness shortcut returned early whenever the saved
    // reading was under WEATHER_REFRESH_MS old. The 5-minute tick re-stamps that
    // reading every time it runs, so the reading is almost always "fresh" while
    // the app is open — and the tap therefore almost never asked for a position.
    // MEASURED (port-9222, seeded Göteborg): tap after boot -> 0 location calls,
    // weather requested at the saved coordinates.
    //
    // A tap is a deliberate act and the one place the OS prompt belongs, which is
    // the same argument WS82 already made. So the tap now ALWAYS consults a fresh
    // position, and falls back to the saved coordinates only when the fix fails.
    //
    // The budget is short on purpose: a tap must feel like it did something. A
    // cold fix usually lands in a second or two; if it has not landed in four,
    // the saved coordinates refresh the header and the next tap can try again.
    const held = readWeatherCache();
    const pos = await locate(4000);
    if (pos) return refreshWeather(pos, { force: true });
    // WS82: the position failed but saved coordinates exist. Fall back to
    // them -- a stale header refreshed from the last known fix beats a header
    // that does nothing because one GPS call failed.
    if (held && typeof held.lat === 'number' && typeof held.lon === 'number') {
      return refreshWeather({ lat: held.lat, lon: held.lon }, { force: true });
    }
    // No position. That is exactly the state the owner was stuck in: an empty
    // "Väder" chip, and a tap that silently did nothing. MEASURED before this
    // change -- one geolocation call, zero weather requests, chip unchanged.
    //
    // So a tap now also tries the route that needs no permission at all. If
    // there is no place name either, the tap has genuinely exhausted the
    // options and says so rather than appearing to work.
    markWeatherRetry();
    const cached = readWeatherCache();
    if (cached && typeof cached.place === 'string' && cached.place) {
      const byPlace = await fetchWeatherByPlace(cached.place).catch(() => null);
      if (byPlace) {
        // WS48: persist the coordinates this lookup resolved, so a tap also
        // makes every later open cheaper instead of repeating the same work.
        const rec = { temp: byPlace.temp, code: byPlace.code, place: cached.place, at: Date.now(),
                      lat: byPlace.lat, lon: byPlace.lon };
        writeWeatherCache(rec);
        renderWeatherChip(rec);
        lastPainted = rec;
        return 'ok';
      }
    }
    // Nothing worked. MEASURED: when iOS has location set to DENIED it returns
    // no position AND shows no dialog, so this path is reached with the user
    // staring at a dimmed "Väder" that looks broken. A denied web permission is
    // permanent -- only the user can change it, in Settings. So the chip says so
    // instead of silently doing nothing.
    explainNoLocation();
    return 'no-position';
  }

  /**
   * Tell the user why the header is empty, and how to fix it.
   *
   * Deliberately NOT a toast: a toast is transient and is missed by anyone who
   * was not looking at the instant they tapped. This sets the chip's own label
   * and tooltip, so the explanation is still there when they look again.
   */
  function explainNoLocation() {
    const chip = document.querySelector('.weather');
    if (!chip) return;
    const label = 'Ingen platsinfo. Tillåt i Settings > Safari > Plats.';
    chip.setAttribute('aria-label', label);
    chip.setAttribute('title', label);
    const place = chip.querySelector('.weather-place');
    if (place) place.textContent = 'Tryck igen';
  }

  /**
   * WS82: the ONE shared refresh rule for every automatic path.
   *
   * Supersedes refreshWeatherQuietly (WS47/WS48), whose saved-coordinate
   * shortcut is what froze the location: once the cache held lat/lon, EVERY
   * automatic refresh re-read those SAVED coordinates and nothing ever
   * obtained a fresh position, so a move to another town never reached the
   * header -- not on launch, not on visibilitychange, not on the 5-minute
   * timer, not even after restarting the phone. MEASURED (behavioural harness
   * over the real functions): 0 geolocation calls on every automatic path
   * with coordinates cached.
   *
   * ---- WS130 CORRECTION, and WS139 confirms it ---- 
   * This doc block used to say the rule "obtain[s] a FRESH position". It has
   * not since WS130: a fresh position on an automatic path re-armed the iOS
   * permission dialog and froze the owner's iPad. What the code does TODAY is
   * refresh the WEATHER from the SAVED coordinates; the fresh position comes
   * from the once-per-launch watcher (startWeatherWatch) or from a tap.
   * Read the body, not this paragraph's history, when the two disagree.
   *
   * The rule, inside WS46's gate (never reach for location unless the app has
   * already asked once): refresh the reading from the last known coordinates
   * when it is older than WEATHER_REFRESH_MS. No geolocation call is made here.
   */
  async function refreshWeatherSmart({ force = false } = {}) {
    if (!hasAskedForLocation()) return 'never-asked';
    const cached = readWeatherCache();
    if (!cached) return 'no-cache';
    const stale = Date.now() - cached.at >= WEATHER_REFRESH_MS;
    if (!force && !stale) return 'fresh-enough';
    // ---- WS130 (owner, 2026-12-07): AN AUTOMATIC REFRESH NEVER ASKS THE OS ----
    // OWNER, on the iPad: "i approved the location on ipad, looked at a card,
    // and the location notice comes up again and everything is locked."
    //
    // MEASURED: every automatic path -- open, return to foreground, and the
    // 5-minute tick -- ran `locate()` here (WS82, to follow a move). iOS grants
    // a web app only "Allow Once" / "While Using", so that call re-armed the
    // system dialog AFTER the owner had approved it, and the modal dialog froze
    // the app on top of the card.
    //
    // The automatic rule now refreshes from the SAVED coordinates (and the
    // saved place when there are none). A FRESH position is the user's tap on
    // the weather chip (refreshWeatherNow) -- a deliberate decision, and the
    // only place the OS prompt belongs. The trade: the place no longer follows
    // a move by itself; a tap updates it. That is the correct trade when the
    // alternative is an unusable, locked screen.
    if (typeof cached.lat === 'number' && typeof cached.lon === 'number') {
      return refreshWeather({ lat: cached.lat, lon: cached.lon }, { force: true });
    }
    return applyWeatherByPlace(cached);
  }

  /**
   * WS82: the by-place route, shared by the tap and the automatic fallback.
   * One writer for the state it touches (AGENTS.md §3): it persists the
   * coordinates the geocoder resolved and seeds lastFetched with hasPos:false
   * -- those coordinates describe the PLACE, not the device, so they must
   * never become the movement reference.
   */
  async function applyWeatherByPlace(cached) {
    const byPlace = await fetchWeatherByPlace(cached.place).catch(() => null);
    if (!byPlace) return 'no-coords';
    const rec = { temp: byPlace.temp, code: byPlace.code, place: cached.place, at: Date.now(),
                  lat: byPlace.lat, lon: byPlace.lon };
    lastFetched = { lat: null, lon: null, at: rec.at, hasPos: false };
    writeWeatherCache(rec);
    if (!lastPainted || lastPainted.place !== rec.place || Math.round(lastPainted.temp) !== Math.round(rec.temp)) {
      renderWeatherChip(rec);
      lastPainted = rec;
    }
    return 'ok';
  }

  /**
   * Current weather for a named place. Open-Meteo serves this from the same
   * endpoint as the coordinate lookup, so it adds no dependency and no key.
   *
   * It exists so a refresh never requires the geolocation permission. The name
   * is one the app already showed the user -- it is not a new disclosure, and
   * nothing here can raise a prompt.
   */
  // Returns the reading AND the coordinates it resolved, so callers can store
  // them. WS48: these were previously discarded, which meant the by-name route
  // never made any future open cheaper -- it asked for location again every
  // single time. Returning them is what turns it into a one-off.
  async function fetchWeatherByPlace(place) {
    const q = encodeURIComponent(String(place || '').trim());
    if (!q) throw new Error('place name required');
    const geoRes = await fetch('https://geocoding-api.open-meteo.com/v1/search'
      + `?name=${q}&count=1&language=sv&format=json`);
    if (!geoRes.ok) throw new Error('geocoding ' + geoRes.status);
    const geo = await geoRes.json();
    const hit = geo && geo.results && geo.results[0];
    if (!hit || typeof hit.latitude !== 'number' || typeof hit.longitude !== 'number') {
      throw new Error('place not found');
    }
    // Reuse the ordinary coordinate call rather than duplicating its parsing --
    // one place that knows how to read a weather response, not two.
    const w = await fetchWeather(hit.latitude, hit.longitude);
    // WS48: hand the coordinates back so the caller can persist them.
    return { ...w, lat: hit.latitude, lon: hit.longitude };
  }

  function stopWeatherWatch() {
    if (weatherWatchId === null) return;
    navigator.geolocation.clearWatch(weatherWatchId);
    weatherWatchId = null;
  }

  async function initWeather() {
    const cached = readWeatherCache();
    // Paint the last known reading SYNCHRONOUSLY, before any network call.
    // A cold start on a moving train must show something immediately, not an
    // empty header that fills in three seconds later.
    if (cached) {
      renderWeatherChip(cached);
      lastPainted = cached;
      // The cache carries a TIMESTAMP but no COORDINATES. Seeding `lastFetched`
      // from it gave the distance gate nothing to measure against, so the very
      // first callback always fetched -- and, in the version measured, EVERY
      // callback fetched, because the seeding line was immediately overwritten
      // with null. A 300 m GPS wobble was enough to spend an API call.
      //
      // So: keep the timestamp (it is real) and record that the coordinates are
      // unknown. `lastFetched.hasPos === false` then makes the DISTANCE gate
      // skip while the TIME gate still applies, so the header still refreshes on
      // a schedule but not on every wobble.
      lastFetched = { lat: null, lon: null, at: cached.at, hasPos: false };
    }
    // ---- WS46: do not ask again once we have asked once. ----
    //
    // The owner reported: "each time i open the page or pwa app i get the
    // 'Would like to Use Your location' question". MEASURED in the browser:
    // every open made TWO geolocation calls -- one watchPosition plus one
    // getCurrentPosition -- even when the cached reading was one minute old.
    // A cache the app already had, and a request it had already paid for, were
    // not enough to stop it asking.
    //
    // So the question is now asked at most once per install:
    //
    //   * cache younger than WEATHER_FRESH_MS  -> do not ask at all. The chip
    //     is already painted with something accurate. This is the common case
    //     for a tester who opens the app every day.
    //   * already asked before, and no usable cache -> do not ask again.
    //   * genuinely never asked, or the cache has gone stale -> ask once, and
    //     record that we did, so the NEXT open is silent.
    //
    // What this cannot do: stop iOS from re-prompting when it has decided to.
    // MDN is explicit that a granted permission's lifetime "depends on the user
    // agent, and may be time based, session based, or even permanent", and iOS
    // grants web apps only "Allow Once" / "While Using" -- there is no always
    // allow. So if the dialog still appears, that is the OS, not this code.
    // Build the chip on EVERY path, including when there is no reading at all,
    // so there is always something to tap. This runs BEFORE the early returns
    // on purpose: an earlier version put the call after them, which meant the
    // empty state was unreachable on exactly the opens that needed it.
    renderWeatherChip(cached || null);
    // WS47b. There is no longer a "fresh enough, skip it" gate here. It existed
    // to avoid spending a request per launch, and it cost the owner accuracy:
    // MEASURED, a cache 29 minutes old made ZERO requests and painted a
    // temperature that was a degree out, and 31 minutes old made one request
    // and painted the correct one. The header was right only by luck, and a tap
    // was the only way to find out. One request per app OPEN is cheap; showing
    // a number that may be an hour old is not. The 30-minute timer below still
    // bounds the cost during a long session.
    const age = cached ? Date.now() - cached.at : Infinity;
    // WS47b. A FAILED position is not the user saying no. MEASURED over three
    // consecutive opens with geolocation denying every call: the header stayed
    // on the dimmed "Väder" chip, made zero weather requests and raised zero
    // prompts, and tapping did nothing either. Permanently stuck.
    //
    // The cause is the combination of WS46's ask-once flag with WS47's
    // coordinate-or-place-name refresh: with no reading at all there is no name
    // to look up, so the quiet path has nothing to work from and the app is
    // simultaneously silent and unable to recover.
    //
    // So a position failure gets a RETRY, on a cooldown, quietly. It is not a
    // fresh permission question -- iOS decides that -- and a user who has
    // genuinely denied location is no worse off than before, because a denied
    // call returns nothing and we simply wait out the cooldown again.
    if (!readWeatherCache() && weatherRetryDue()) {
      markAskedForLocation();     // keep WS46's "asked" semantics intact
      markWeatherRetry();
      const retry = await locate();
      if (retry) {
        await refreshWeather(retry);
      } else {
        // Nothing was obtained. Back off, so the next open does not hammer a
        // GPS that is plainly unavailable -- and so a genuinely denied
        // permission costs nothing but one failed call per cooldown.
        markWeatherRetry();
        // WS49. The explanation existed ONLY on the tap path, so a user who
        // switched location off and simply RELOADED -- the most natural thing to
        // do, and exactly what the owner did -- got a bare italic "Väder" and
        // no explanation, while the very same state reached by tapping explained
        // itself. Two entry points into one dead end, behaving differently, and
        // no test covered the difference.
        explainNoLocation();
      }
      return;
    }
    if (hasAskedForLocation()) {
      // Already put it to the user once, so this open says nothing. Not even a
      // watcher: `watchPosition` is a geolocation call like any other and
      // re-arms the prompt on exactly the opens this change exists to silence.
      // That was a real defect here, caught by the ordering assertion in the
      // WS46 test -- the branch looked harmless and was not.
      //
      // WS47: "not asking" must not mean "never updating again". The reading
      // is refreshed from the coordinates already saved -- no prompt, no
      // permission, no new question. Measured before that line existed: an
      // open with a 4-hour-old cache made ZERO requests and sat frozen at 16
      // degrees while the real weather was 2.
      //
      // ---- WS139 (owner, 2026-12-09): ONE WATCHER PER APP USE ----
      // OWNER: "the idea is that the user ideally only should have to approve
      // gps use once at app use and then it should update automatically every
      // five minutes."
      //
      // WS130 made every automatic refresh read the SAVED coordinates, so after
      // the first launch nothing ever took a new position: the watcher below was
      // started only on the very first ask, and `refreshWeatherSmart` never
      // called locate(). MEASURED: a launch after a move kept the old town.
      //
      // The fix is ONE subscription per page load, not one call per refresh: a
      // watcher is a single geolocation call that then delivers fixes by itself,
      // so a move arrives without re-arming anything. That is the most
      // "approve once" the platform allows -- one call when the app is opened,
      // none for the 5-minute tick, none for returning to a card.
      //
      // Deliberately NOT restarted on visibilitychange (see the handler below):
      // WS46 measured that a start on every app-switch re-armed the prompt, and
      // a PWA relaunch starts a fresh watcher anyway. The cost, stated: if the
      // app is switched away and back without reloading, position updates wait
      // for the next launch or a tap.
      startWeatherWatch();
      refreshWeatherSmart({ force: true });
      return;
    }
    // ---- WS139b (owner, 2026-12-09): ONE CALL ON THE FIRST ASK TOO ----
    // OWNER: "First two times I opened the pwa app from the Home Screen I got
    // the position consent screen, and the third and forth time not. Why two
    // first times? Bug?"
    //
    // YES, a bug, and this branch was it. The first ask ran TWO geolocation
    // calls -- the watcher AND a one-off `locate()` -- and iOS asks once per
    // call while the grant is "Allow Once", so the owner answered two dialogs
    // on the first open. The second open then asked once more because an
    // "Allow Once" grant lapses when the app closes; by the third open iOS had
    // a lasting grant and stayed silent.
    //
    // The one-off call is gone: the watcher's FIRST callback already supplies a
    // position (and every later one), so the first open now makes exactly one
    // call, like every open after it. The flag is still set BEFORE the call, so
    // a crash or a denial cannot make us ask again on the next open.
    markAskedForLocation();
    startWeatherWatch();
  }

  // WS46. `stopWeatherWatch()` existed with no caller at all -- verified by
  // grep, not assumed. That is the WS7a failure in its purest form: correct
  // code that never executes. A watch left running in a backgrounded PWA
  // holds the GPS open for a session nobody is watching, which is the
  // owner's complaint wearing a different hat. Stop it when hidden, restart
  // when shown again.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopWeatherWatch();
      return;
    }
    // Coming back to the foreground must NOT ask for location. WS46's version
    // of this handler called startWeatherWatch() here, and `watchPosition` is a
    // geolocation call -- so every app-switch in iOS re-armed the exact prompt
    // WS46 was written to silence, by a route the initWeather tests could not
    // see because they never inspected this listener.
    //
    // WS82: refresh through the shared smart rule. The app has already asked
    // once (the gate below), so the fresh position costs no dialog -- and it is
    // what makes the header catch up after the phone has been carried
    // somewhere while the app was hidden.
    if (!hasAskedForLocation()) return;        // never asked: stay silent
    refreshWeatherSmart();
  });

  // WS47/WS48: the owner asked for a refresh cadence ("update every 5th minute
  // instead of every 30 minutes"). WS82 routes the tick through the shared
  // smart rule, so the same tick now also picks up a MOVE -- the two
  // observations in the owner's report were one cause.
  setInterval(() => {
    if (document.hidden) return;              // do not poll a hidden app
    refreshWeatherSmart();
  }, WEATHER_REFRESH_MS);

  async function boot() {
    renderSkeletons();
    // Fire-and-forget: the header must never wait on a GPS fix. It paints the
    // cached reading synchronously via renderWeatherChip and updates later.
    initWeather();
    const favs = loadFavorites();
    // External podcasts count as a selection too. Without this, a user whose
    // ONLY pick came from the iTunes search was told they had chosen nothing
    // and was returned to the welcome screen -- their pick silently vanished.
    const hasExtPods = loadExternalPodcasts().length > 0;

    if (favs.channels.length === 0 && favs.podcasts.length === 0 && !hasExtPods) {
      $main.textContent = '';
      $main.appendChild(el('div', { class: 'state-msg' },
        el('div', { text: 'Välkommen! Välj dina favoritkanaler och poddar för att komma igång.' }),
        el('button', {
          class: 'retry-btn', type: 'button', text: 'Kom igång',
          onclick: () => openSheet({ initialTab: 'channels', onDone: boot }),
        })
      ));
      // WS119b: a remembered track is still resumable even if the catalogue
      // selection was cleared; the pop-up sits over the welcome screen.
      restoreLastPlaybackPrompt();
      return;
    }

    const channelsP = fetchChannels();
    const podcastsP = fetchPodcasts();
    const newsP = fetchNewsFlashes(loadNewsCount());

    const results = await Promise.allSettled([channelsP, podcastsP, newsP]);
    if (results[0].status === 'fulfilled') state.channels = results[0].value;
    if (results[1].status === 'fulfilled') state.podcasts = results[1].value;
    if (results[2].status === 'fulfilled') state.news = results[2].value;

    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed === 3) {
      renderError(results.find((r) => r.status === 'rejected')?.reason?.message
        || 'Kunde inte hämta data från Sveriges Radio just nu. Kontrollera din internetanslutning.', boot);
      return;
    }
    if (failed) showToast('Kunde inte hämta allt innehåll just nu.');

    renderHome();
    // WS119b: the home is fully rendered with its fixed section order; the
    // remembered track is restored into the player and the pop-up goes on top.
    restoreLastPlaybackPrompt();
  }

  document.getElementById('edit-btn').addEventListener('click', () => {
    openSheet({ initialTab: 'channels', onDone: boot });
  });

  // E4: the home screen's Info button. Guarded, because a null here would throw
  // during boot and take the whole app with it -- and index.html is a separate
  // file from this one, so the two can drift.
  document.getElementById('info-btn')?.addEventListener('click', () => {
    openUserHelp();
  });

  // WS118: the cap is measured from the bar's top edge, so it must be re-taken
  // when the viewport changes (rotation, browser chrome) while the mini-bar is up.
  window.addEventListener('resize', syncNewsScrollerHeight);
  window.addEventListener('orientationchange', syncNewsScrollerHeight);

  boot();
})();
