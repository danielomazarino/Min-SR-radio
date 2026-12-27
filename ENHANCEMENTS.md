## Lock screen opens another Home Screen app — known upstream iOS bug

**Status: Known upstream iOS bug, awaiting an Apple fix.** The owner reports that tapping the lock-screen player opens another Home Screen web app. Deleting that app causes a different shortcut to open. A newly added Min Radio Home Screen installation has the same problem, so reinstalling did not resolve it on the owner's iPhone.

The symptoms match [WebKit bug 318944](https://bugs.webkit.org/show_bug.cgi?id=318944) and [WebKit bug 321673](https://bugs.webkit.org/show_bug.cgi?id=321673). Both are open and linked to Apple Radar. The precise cause on the owner's device remains unconfirmed. No verified PWA code workaround was identified. Check those reports and retest after an iOS update.

This status supersedes earlier entries that say the issue is blocked on reinstalling Min Radio. Those entries are retained as historical records.

# Enhancement Log — Min Radio

Running notes on improvements to pick up later.

> **HISTORICAL LOG — WS0–WS92 (last entry 2026-11-19).**
> This log is kept as written. Later workstreams (WS93 onward) are recorded in
> `SESSION-STATUS.md` (local, git-ignored). Standing rules and the owner's
> specification live in `AGENTS.md`; `README.md` describes the app as it is
> today. The "START HERE" block below was written on 2026-09-28 and describes
> the state on that day (201 tests); it is history, not current status.

---

## START HERE (written 2026-09-28 late, for the next session)

**State at close of day:** `main` = `ed95719`, clean tree, pushed, **201/201
tests**. Live: `app.ac2dc64a.js` / `styles.f420a62b.css` / SW `minradio-53351f32`,
build id `72efbb0`. **No source code changed today after WS21** — everything
since was investigation and documentation, so the live bundle is unchanged.

> **SUPERSEDED BY THE DAY SESSION (later on 2026-09-28):** `main` is now
> `acceadd` and the newest entry is **"2026-09-28 (day session) — tester
> feedback triaged, tunnel report DEFERRED, two new code-level candidates
> found"** at the **bottom** of this file. It adds two new owner-reported
> defects (earbud pause cannot resume; tablå card scroll lock) and a proposed
> priority order, and it **defers** the tunnel report (E1b / item 4b) because
> the tester had no buffering issue on 2026-09-28 morning. **No code changed in
> the day session**; 201/201 tests re-verified at its start.

**The three cheapest decisive checks, all needing the owner's iPhone** (each one
reading settles a question that has been open for a workstream):

| Question | How to check | What each result means |
|---|---|---|
| Pre-midnight programme title (item 1) | `?diag=metadata` → `schedule.gate.fetchedDays` | `['today','yesterday']` + title still not changing ⇒ the **`seeked` event** is the cause, not the data. `['today']` ⇒ the gate broke again. |
| Earlier played songs missing (item 4c) | `?diag=metadata` → `songTimelineLength` at the moment a song is missing | **≥2 and the line is empty** ⇒ my selector is at fault, a real bug. **1 or 0** ⇒ the timeline genuinely has no entry; it is a data ceiling, not a regression. |
| Song history "works tomorrow" | just open the app | Owner's expectation; if it works, the cause was transient upstream. **Do not treat a self-heal as a fix** — record it as a data incident, not a code fix. |

**If the owner restarts the app and the song history is fine**, item 4c stays
open as an observation with a plausible upstream cause, and no code should be
written for it on the strength of a single working run.

**What I got wrong today, so it is not repeated:** I twice wrote a claim about
the owner that they had not made. The rule that caught both is in the log:
*"the owner instructed X" is a claim about a person and must be verified like
any other claim — a memory note is not a source.* Also: I could not verify
items 5, 6 or 7 from the log's own words; I had to go and check, and item 6
(Android) turned out to be unverifiable *by me at all*.

**Three hard environment limits — these are not app defects and not fixable
from this session:** Chromium cannot load SR's DVR-capable HLS (every DVR path
is device-only); there is no Android device; there is no tunnel. Any claim about
those three must be marked unverified, not inferred.

**Read next:** the undone-task list below (owner-reported items are numbered
1–7 and marked as mine where applicable), then `## Session index — 2026-09-28`
for what was actually shipped and the regressions I introduced. Older Swedish
sections (E1–E4) were last reconciled 2026-09-23 and are **possibly stale** —
verify before relying on them.

---

> ## ⚠ NEWEST — WS24 is DEPLOYED. Read its entry at the BOTTOM of this file.
>
> **State: `main` = `7d47adc`, PUSHED and in sync with `origin/main`.
> 214/214 tests.** Live: `app.cef0a7f2.js` / `styles.f420a62b.css` / SW
> `minradio-ceada8e2` / **build id `cbc092a`**. All four deploy checks PASSED
> against the live site and the served bundle is byte-identical to local.
>
> **The owner's phone was on build `72efbb0` until this deploy — so NO WS23
> result they gave was measured against WS23 code.** If a device result seems to
> contradict this log, **check the build number first**: the line under NYHETER
> must read `cbc092a`. Anything else means the service worker is serving the old
> bundle.
>
> **Still awaiting the owner, in priority order:** the WS23 **Part 5** iPhone
> protocol (six checks, each with a table of what every reading means) plus the
> new artwork check in the WS24 entry. **Nothing in WS23 or WS24 has been
> observed on a device by me.** The four deploy checks prove the right code is
> *served*; they say nothing about how it *behaves*.
>
> **Three things a future session must not get wrong:**
>
> 1. **The programme-skip offset is VARIABLE (~10 s once, ~30 s another) and its
>    cause is NOT established.** No correction value exists in the code, and a
>    test rejects one by name. Documented and *measurable*
>    (`?diag=metadata` → `dvr.streamEdge`), **not fixed**.
> 2. **"Till Direkt" reaching the edge is the OWNER'S DECISION** (WS23), not a
>    bug I found. Its margin is `SEEK_LIVE_MARGIN_S = 1`; the 10 s display rule
>    is a *different* constant and must not be touched.
> 3. **A full song list for a live programme EXISTS and IS reachable**
>    (`web-api.sr.se/v1/player/ondemand?id=<episodeid>&type=episode`, CORS echoes
>    the origin). It contradicts a claim recorded 3× in this log; the *podcast*
>    limitation is still real, so two populations had been conflated.
>    **Discovery only — no fix was written.**
>
> **Test-mutation lesson, now three times over:** a green mutation has meant the
> **test** was wrong, not the code. WS24's M12 pinned the *declaration* of
> `SEEK_ARTWORK_DEBOUNCE_MS` but not that the call site *uses* it; the fix then
> exposed a regex that counted 0 timers where there was 1. Prefer asserting
> **behaviour or an assignment**, never a declaration or a bare mention.

---

> ## ⚠ NEWEST — read the WS23 entry at the BOTTOM of this file first
>
> **State: `main` = `807846d`, clean tree, 209/209 tests.** Source and tests are
> in ONE commit. **Nothing in WS23 has been observed on a device — not by me, not
> by the owner.** Every DVR statement there is fixture- or code-proven only.
>
> **The one page the owner needs is `### Part 5` in that entry** — six numbered
> iPhone checks, each with a table saying what every possible reading *means*.
>
> **Three things a future session must not get wrong:**
>
> 1. **The programme-skip offset is VARIABLE (~10 s once, ~30 s another time)
>    and its cause is NOT established.** It is not a 10 s constant, and it is not
>    in the stream — SR's own app lands on the second. There is deliberately **no
>    correction value** in the code, and a test asserts none exists. The
>    assumption is now *documented* and *measurable* (`?diag=metadata` →
>    `dvr.streamEdge`), not fixed.
> 2. **"Till Direkt" reaching the edge is the OWNER'S DECISION** (WS23), not a
>    bug I found. Do not re-open it as a defect. Its margin is
>    `SEEK_LIVE_MARGIN_S = 1`; the 10 s display rule is a *different* constant
>    and must not be touched.
> 3. **A full song list for a live programme DOES exist and IS reachable**
>    (`web-api.sr.se/v1/player/ondemand?id=<episodeid>&type=episode`, CORS
>    echoes the origin, 29/29 valid time bounds). This **contradicts** a claim
>    recorded three times in this log for podcasts. The *podcast* limitation is
>    still real (0/18 bounds) — the two populations were conflated. **Discovery
>    only; no fix was written.** Two measured caveats are in the entry.
>
> **Part 0 corrected three WS22 claims in place** — an inflated "10801 correct"
> (really: 0 wrong, but only 484 positions have a song at all), a tautological
> L-lag table (logged as **H5**), and a withdrawn link between the 10 s margin
> and the owner's report.

---

**Ordering:** the 2026-09-28 entries (WS17–WS21) are grouped together in
chronological order at the end of the file rather than newest-first at the top.
They were appended as each workstream landed, which is the dated record of how
the night actually went. Everything above that group is in the original
newest-first order. Do not reorder history — if a later pass supersedes an
earlier entry, annotate it in place.

## Session index — 2026-09-28 (WS17 → WS21)

Audited against `git log` at the end of the night. Live at the close of WS21:
`app.ac2dc64a.js` / `styles.f420a62b.css` / SW `minradio-53351f32`, build id
`72efbb0`, **201/201 tests**.

| WS | Owner report | Root cause | State |
|---|---|---|---|
| WS17 | podcast does not restart after switching to radio | guard compared a PODCAST id against an EPISODE id, so it could never be true | **fixed** (`6098c1b`) |
| WS18 | DVR drag did not change the programme; LIVE pill placement | `fetchSchedule` requested **today only**, and the DVR playhead is routinely yesterday's date after midnight | **partly fixed** — the merge was correct but unreachable; see WS21 |
| WS19 | pill vanished with a long song; slow roll wanted; bold header duplicate; lock-screen artist | a wrapper I added had **no CSS rule**, so it refused to shrink and pushed the pill 187px off-screen; the artist field used `songArtist` only as a boolean | **fixed, then two regressions of its own — see WS20** |
| WS20 | episode name gone from the header; `Avsnitt` caption unwanted; roll still not working | my WS19 changes: the header cell carried the episode name and I deleted it, and the caption was an unrequested addition to a settled design | **fixed** (`42f225d`) |
| WS21 | the `...` was the ellipsis, not a roll failure; programme info still missing before midnight | the line-level `text-overflow: ellipsis` painted **over** the rolling track; and the yesterday gate read `cur.seekableStart` **before anything wrote it**, so it never opened | **both fixed** (`72efbb0`) |

### Regressions I introduced and the owner caught

Three, all called correctly by the owner, all in WS19:

1. **Deleted the podcast episode name** while removing the bold duplicate —
   the cell held a channel name *and* an episode name, because the two kinds
   took different branches.
2. **Added an `Avsnitt` caption** nobody asked for, to a design the owner had
   already said was settled.
3. **Reported the `♪ ...` as missing data** when it was an ellipsis over
   present text. The owner's two corrections — the symptom predates the roll,
   and *Notturno* is classical music — were domain facts I could not have
   derived from the code.

### Still open

- **Pre-midnight programme title.** The WS21 gate fix means yesterday's
  schedule is now *requested and merged*; whether the title then updates on a
  real DVR seek is **unverified** (Chromium has no DVR transport). Cheap
  decisive check: `?diag=metadata`, read `schedule.gate.fetchedDays`. If it
  says `['today','yesterday']` and the title still does not change, the cause
  is the `seeked` event, not the data.
- **My observation, NOT an owner report:** on a channel playing a programme
  with no song, `title` and `artist` both show the programme (`Vaken` / `Vaken`).
  *Owner, 2026-09-28:* *"the focus from me has been to make sure that when
  music is identified the second line on the lock screen should show the real
  artist and the title the song title. so the Vaken case is a bit special as
  there is no song playing."* Deferring it to a later pass is **the owner's
  decision**, not a standing instruction from them — a previous version of this
  line wrongly claimed they had twice said not to change it. They had not; the
  only related thing on record is *"don't change any mappings to the lock screen
  for radio channels and podcasts. verify though that there is no accidental
  change."* (2026-09-27 20:50), which scoped a single verification pass.
  No owner requirement exists either way. See the open-questions section.
- **Global podcast search** — see the investigation-only brief below. Not
  started.
- **Tunnel/buffer stopping the stream (E1b)** — promoted out of E1 to its own
  top-level entry on 2026-09-28 after the owner asked where it was. Still
  entirely uninstrumented.

**P3 Soul's second-to-last episode is RESOLVED** (2026-09-28) — the earlier
claim in this file that its endpoints "returned 500 throughout" is STALE and was
wrong: the 500s are gone, 10 episodes load, and the second-to-last plays.

### Every undone task in the log, ≤50 words each

Compiled 2026-09-28 by reading the whole log rather than the session's own
notes, so older items are included. **Owner-reported** and **my observation**
are marked, because two of these were never reported and I had wrongly
attributed an instruction to the owner.

**Owner-reported**

1. **Pre-midnight programme title.** Yesterday's schedule is now fetched and
   merged (WS21), but whether the title updates on a real DVR seek is unverified.
   Check `?diag=metadata` → `schedule.gate.fetchedDays`. If it lists both days
   and the title still does not change, the cause is the `seeked` event.
2. **Lock screen shows the programme twice when no song plays** (`Vaken` /
   `Vaken`). Deferred to a later pass at the owner's request. Focus stated:
   when music IS identified, line two must show the real artist.
3. **Global podcast search** beyond Sveriges Radio. **Owner re-raised
   2026-09-28; the brief is logged in full below, not started.** Search in the
   existing field, results, then episodes in the existing podcast UI, played by
   the existing player. Ideally no new UX. The long SR podcast list may
   eventually be replaced by search results if that is simpler. Reuse existing
   code first; do not design a multi-provider abstraction before the simplest
   approach is proven to work in this static PWA.
4. **Lock-screen button opens the wrong PWA** (regression, 2026-09-24). Never
   root-caused. Identify which installed app owns the active MediaSession.
4c. **Earlier played songs not showing on live radio (2026-09-28) — owner
   reports a REGRESSION.** Owner: *"only music played live on radio channels
   show, no music played earlier is showing up. likely a regression bug as we
   have fixed the before."* **Investigated, NOT confirmed as a regression — see
   the finding below. No code changed.**

### Finding 4c — why earlier songs can go missing (investigated 2026-09-28)

**The code path is intact and did NOT regress.** Verified by reading the
current source and by diffing against WS9 (`6fa2255`, the commit that introduced
the timeline):

- `keep(pl.previoussong)` / `keep(pl.song)` / `keep(pl.nextsong)` are all still
  present (app.js:1028) and are asserted by tests. The timeline accumulates and
  is deduped by start time, capped at `NOW_PLAYING_TIMELINE_MAX = 60`.
- The timeline is only cleared by `stopNowPlayingPoll()` — on a channel switch
  or on closing the player. Measured live: length stayed at 3 across six polls
  and at 2 on another channel, i.e. it is accumulating correctly, not resetting.
- The `seeked` handler still triggers a re-poll (`app.js:2336`), so seeking is
  supposed to refresh the ends of the range.

**The real constraint is the DATA SOURCE, and it is structural — not a bug we
introduced.** Per the discovery rule I enumerated candidate endpoints rather
than accepting the first 404/500:

| endpoint | result |
|---|---|
| `playlists/rightnow?channelid=163` | **200** — has `previoussong`/`song`/`nextsong` |
| `playlists/rightnow/previoussongs` | 500 |
| `playlists/history` | 500 |
| `channels/163/playlist` | 500 |
| `playlists?channelid=163` | 500 |
| `songhistory` | 500 |

So `rightnow` is the only working shape, and critically:

1. **`previoussong` is a SINGLE object, not an array** (measured
   `Array.isArray === false`). SR exposes exactly one song behind the current
   one. A deeper history is not available from this endpoint.
2. **`rightnow` is TIME-AGNOSTIC.** It always describes *now*. There is no
   time parameter, so a seek-back re-poll cannot ask "what played at 21:40" —
   it re-fetches the window around the present and merges it. This is why the
   re-poll does not reliably fill in older songs on a long seek.

**Consequence:** the timeline can only ever hold songs that were *observed
during this listening session*, plus at most one song behind whatever is on air
now. Songs that finished before the app was opened, or before a long seek
target, are genuinely not retrievable from this API. `NOW_PLAYING_TIMELINE_MAX`
(60) is a cap, not the limiting factor — a session of a few minutes realistically
yields only a handful of entries.

**This is therefore NOT the regression the owner remembers.** Before WS9 the
app used `nowPlaying.song` (whatever is on air) and NEVER showed earlier songs
at all; WS9 strictly *added* timeline-based history. The behaviour the owner
remembers — earlier songs showing — matches WS9-era behaviour, and that
mechanism is still in place and still accumulating.

**What I could NOT verify, and why:** this needs a live DVR seek, and Chromium
cannot play SR's DVR-capable HLS here (P2 fell back to `mp3 96`,
`dvrAvailable: null`, `transportKind: "direct"`). So I could not reproduce the
owner's exact scenario. **If the owner can reproduce it on the iPhone**, the
diagnostic to read is the `songTimelineLength` field in `?diag=metadata` at the
moment the song is missing: if it is ≥2 but the line is empty, the selector is
at fault; if it is 1 or 0, the timeline genuinely has no entry for that
position. That single reading separates the two causes.

**Also corrected:** the diagnostics `note` field still claimed *"previoussong/
nextsong are captured in rawRightNow only; the app parses playlist.song
exclusively and nothing else reads them."* That has been **false since WS9** —
`keep(pl.previoussong)` reads them. Left unchanged here because the field is
diagnostic-only and cosmetic, but it should not be trusted as documentation.

4b. **Stream stops in a tunnel / buffer too small (E1b).** A colleague's report:
   the stream halted before the train cleared a long tunnel while SR's own iOS
   app kept playing. Second-hand, never instrumented, cannot be reproduced in
   this session. Do not change buffer thresholds on the comparison alone.
5. ~~**P1→P2 channel-name mismatch and P2 metadata/artwork.**~~ **RESOLVED
   (owner, 2026-09-28).** Verified in the browser: P1 header `Plånboken` → P2
   header `Notturno`, the programme following the channel with no stale P1 data,
   and P2 song/artist present. Mechanism: `panel._srRepaint()` now exists and is
   called on every track change, so the expanded panel cannot keep the previous
   channel's programme.
6. **Android Chrome untested.** I cannot verify this — no Android device is
   available to me. If the owner has tested it, say so and this closes;
   otherwise it stays open as a known blind spot. **Not marked done: doing so
   would repeat the false attribution corrected earlier in this audit.**
7. ~~**P3 Soul's second-to-last episode has never played.**~~ **RESOLVED
   (2026-09-28).** The 500s are gone: the long-press card now returns **10
   episodes**, newest-first, and the second-to-last ("Durand Bernarr och den
   blinda fläcken", 20 sep) **plays** — header shows the episode name, the meta
   row the podcast name, and the episode seek bar is present.
8. **Higher audio quality (E1)** — investigate, then document, before code.
   Highest priority among the enhancements; not started.
9. **E1–E4 enhancements** (recorded 2026-09-23) not implemented.
10. **About/Info view is legacy** and needs a rewrite to match today's app.

**My observations — not owner requirements**

11. `Vaken` / `Vaken` duplication is item 2 above; the code cause is
    `metaArtist` falling back to `programme || channel` when no song is
    playing. One-line change if ever wanted.
12. **Episode track repaint** — source fix shipped, but the real audio-boundary
    retest is still open; the first headless pass had no working media element.
13. **Older open items** in the Swedish sections (E1–E4, the About rewrite, the
    buffer indicator work) may be stale. They were last reconciled 2026-09-23
    and have not been re-audited against the code.

**Environment limits, not tasks**

Chromium cannot load SR's DVR-capable HLS, so every DVR behaviour is iPhone-only.
DNS is blocked for direct fetches; the app can reach the API, so use the app's
own `srMetaDiag()` rather than a script.

### Process findings worth carrying forward

- `region()` cannot tell prose from code. It has now bitten in **three
  distinct forms**: a comment as an end marker, a comment defeating a
  negative match, and a comment satisfying a positive match for a rule that
  was deleted. Every end marker must be code-only.
- A **backgrounded page** freezes CSS animations, so any animation timing
  measured through an unfocused tab is invalid. Use
  `getAnimations()[0].currentTime`.
- A wrapper that exists in the DOM but not in the stylesheet is **invisible to
  source-text assertions**. Asserting a selector exists is not evidence it is
  styled — only a browser measurement caught the off-screen pill.
- **A shipped fix with no log entry is invisible to the next session.** WS17
  was missing until this audit compared `git log` against the entry list.

**Language note (2026-09-27):** new entries are written in English, matching
the owner and the agent handoff files. **Entries dated 2026-09-24 and earlier
are left in Swedish as the dated record they are** — their precise wording is
part of the evidence, and the owner's verbatim quotes stay in their original
language. Do not retro-translate history; do not paraphrase a quote. If a past
entry is superseded, add a dated annotation rather than rewriting it.




---

## 2026-09-27 (later) — WS14: chevron + close back on the header, right-grouped

**DEPLOYED and verified live.** Commits `732260a` (source + tests TOGETHER) ->
`4d3f3c7` (artifacts). Live: `app.ae722bab.js` / `styles.8019bb91.css` / SW
`minradio-e220014c` / build id `732260a`. Served bundle byte-identical to local.
Tip of `origin/main` green in a clean worktree before the push.

**Owner request (verbatim):** "right grouped to visually look as the minimised
player ... on the same row as the channel and programme title. same for podcasts"

### B1 is CLOSED
`.player-meta` was **0px** and the row overflowed 14px in the 7-button DVR state.
Now, at 390px: **meta 70.1px, row overflow 0px, header overflow 0px**, close
button fully inside the header. The header reads
`spacer | P1 | programme | chevron | close`.

| Viewport | `.player-meta` | row overflow | clipping |
|---|---|---|---|
| 390 (iPhone 13/14) | 70.1px | 0 | 0 |
| 375 (13 mini / SE) | 55.2px | 0 | 0 |
| 360 (most Androids) | 40.3px | 0 | 0 |
| 320 (SE 1st gen) | **4.0px** | 0 | 0 |

### I was wrong about the CAUSE, and it matters
I first attributed WS13 to a missing comma in the brief's quote of the owner
("not to," the right...). **That was wrong.** WS12's own code comment already
held the measurement — "with the DVR state (7 buttons) meta went to 0px, the row
overflowed 388 > 358". WS13 re-broke a defect I had already found and fixed,
because a comma-less "to mimic the ui for the minimised player" read as a fresh
instruction and overrode my own prior finding.

**The lesson is not about commas. It is that a later sentence sounding like a
command is not a reason to discard a measurement already in the codebase.** This
is rule 10 in the log below, violated the same day it was written. When a brief
contradicts a measurement recorded in the code, the measurement wins until
someone explains why it stopped being true.

**Not Safari-dependent.** Reproduced in Chromium at 390px: `.player-meta` 0px,
row 372 > 358, identical mechanism. `.player-meta` is `flex: 1 1 0%` with
`min-width: 0`, so it absorbs the entire deficit to 0 and never pushes back. The
text was not truncated — it PAINTED outside its box (`overflow: visible`), which
is why the defect looked milder than it was.

### STILL OPEN — not fixed, do not claim otherwise
1. **320px is not fixed.** `.player-meta` is 4.0px and the pills paint outside
   their box again — the same mechanism, *deferred to a narrower screen* rather
   than removed. The 390px iPhone 13 is fine; a 320px device is not.
2. **The header buttons are 32px, below the 44px iOS tap-target guidance.** A
   deliberate trade for programme-title width (222px at 32px vs 202px at 44px).
   Needs a real-device check before anyone calls this final.

### Testing
184/184. Five existing tests asserted the WS13 placement and were **rewritten with
the reason recorded**, not flipped — test 111 keeps the full WS5/11a/12/13/14
trail including why the WS13 premise was false. Test 142 gained a regression guard
recording that `document.scrollWidth > window.innerWidth` is FALSE in every
broken case.

**4 mutations, all red, 0 no-ops, md5 before/after:**
| Mutation | Caught by |
|---|---|
| swap chevron/close order | 111, 141 |
| buttons back on transport row (the WS13 regression) | 111, 141, 142 |
| header buttons at `--player-art` | 115, 117, 141 |
| `margin-left: auto` removed | 115, 117, 141 |

---

## 2026-09-27 — WS0–WS13: position-aware metadata, build identity, player layout, MediaSession, podcast episodes

**Status: everything below is DEPLOYED and LIVE.** Verified against the real
origin on 2026-09-27: `index.html` → `app.429acb4b.js`, `sw.js` →
`minradio-5859bf28`, embedded build id `219c38a`. The served bundle is
byte-identical to the local one (`cmp`). The tip of `origin/main` is green
(184/184) — checked before every push, after WS12A briefly left `main` broken.

**New for the next session:** read this first. The process rules below matter
more than any individual fix — they cost three workstreams today.

---

### A. SOLVED AND DEPLOYED TODAY (read this, do not change it)

| # | What | Workstream | Evidence |
|---|---|---|---|
| 1 | **Forward-skip button works** on the owner's iPhone | WS6→WS9 | Never reopen |
| 2 | **Programme title + song follow the playhead**, not "on air" | WS9 | Position-aware via `playheadWallMs()` + `pickByPosition()` |
| 3 | **DVR window measured: 3 h 1 min** | WS10 | Settles the whole "maybe shorter" thread in the investigation |
| 4 | **Build id** = source commit, visible in the app | WS10 | `resolveBuildId()`; circular dependency fixed |
| 5 | **Search box removed from the seek row** (slider recovered 61 px) | WS11 | Slider 319.90 → 381.29 px at 480 px width |
| 6 | **Frozen `1.5.0` deleted** — build id only | WS11 | `package.json` is the single version source |
| 7 | **Build line back under NYHETER**, cog on the right | WS12 | Owner requirement, not a reviewer decision |
| 8 | **Close ✕ and chevron ⌄ on the transport row** | WS13 | Order `… transport · chevron · close`, like the mini bar |
| 9 | **Podcast episodes in the expanded player** | WS12/WS13 | Programme image; see the warning below |
| 10 | **Song + artist row in the mid player, for podcasts too** | WS12 | Owner confirmed this works (WS13 Part C) |
| 11 | **MediaSession feeds song + artist + artwork** | WS11 | Measured: `Everything In The Shade` / `Söndagsmagasinet i P3 · P3` |

**Test density:** 184 tests, 184 green. 9 mutations for WS13, 7 for WS12,
12 for WS11 — all red, 0 no-ops (md5 compared before/after).

---

### B. OPEN — NEEDS THE OWNER OR A NEW ASSIGNMENT (prioritised)

#### B1 — 7-button DVR state: the text column collapses to 0 px  ⚠️ NEW, MOST IMPORTANT
**Measured in Chromium, 390 px, constructed state.** `closeBtn` on the transport
row makes `.player-controls` 320 px wide, which squeezes `.player-meta` to
**0 px** and the row overflows (388 > 358). The same player with 5 buttons:
meta 66.14 px, no overflow — **the cause is the button count**, isolated by
measurement.

- The label no longer wraps (nowrap guard), and the header column keeps its
  72 px left edge. But `.player-meta` is 0 px.
- This is the same squeeze WS11a caused, now reintroduced by WS13.
- **Needs a decision from the owner:** either (a) accept, (b) shrink the
  transport buttons in the 7-button state, or (c) let the text win over one
  button. **Do not guess** — measure on the iPhone first.
- Constructed state: SR's DVR stream is CORS-blocked in Chromium, so the
  programme-skip buttons never render naturally.

#### B2 — Podcast songs never resolve (upstream data)
SR's `web-api.sr.se/v1/player/ondemand` currently returns
`relativeStartTime`/`relativeEndTime` as **null for 18/18 tracks** (pod 78) and
**0 tracks** for pods 86, 87, 103, 945, 1123, 202. `updateEpisodeTrack` requires
both bounds, so no track can ever match. Upstream, not our code.

**Consequence:** the mid-player song row and the album cover for podcasts are
**unverified on real data**. The code path is tested and mutation-tested, but
never shown with a real song. **Do not describe podcasts as working.**

#### B3 — iTunes hit rate on real track data (measured, not generalised)
51 real tracks from 4 podcasts: **73% hit, and 89% of hits the correct
artist**. Misses are name variants of the same artist ("P!nk"/"Pink",
"Florence + the Machine"). This is *better* than WS12 claimed — but it is a
3-to-5 observation, not a guarantee. Update this if it degrades.

**WS12 was wrong about this.** WS12 claimed the lookup searches the podcast
name. It searches `artist + title` from the track list, i.e. a real song. WS12's
evidence ("P3 Soul" → PARTYNEXTDOOR) was a podcast-name query the code path
never makes. **Right to check a premise from an earlier brief before building
on it.**

#### B4 — Carried forward, unchanged
- Lock screen opens the wrong PWA (device-specific regression).
- P1→P2 mismatch, and P2 metadata/artwork.
- `scheduleCache` is never cleared on channel change.
- `armPlaybackWatchdog` has no exhausted guard.
- E1 (audio quality / FLAC fallback), E2 (Spotify/YouTube icons), E3 (play
  pill on news), E4 (info icon) — unchanged in the active queue.

---

### C. PROCESS RULES — EARNED TODAY, APPLY IN THE NEXT CHAT

**1. iPhone first; ask before assuming.**
> "you have to request my support for all ux and ui related questions.
> iphone comes first"

Desktop Chromium is **not** the iPhone. WS11a reported "no overflow at 390/340"
from a **5-button** non-DVR state, while the owner's screen was the
**7-button** state where the text column measures 0 px. Measuring in Chromium
is good practice — but always state *where*, *what width*, *which player
state*. Never assert how something looks on the phone.

**2. Find faults by TEXT, not line number.** Every file is edited while you
work. `grep` on content, never on line numbers taken from a brief.

**3. Source and test in ONE commit.** WS12A committed the tests while `app.js`
was uncommitted, so `main` FAILED (`start marker not found:
$main.appendChild(el('p', {`). One commit later it was pushed. **Before push:
clone `origin/main` and run the suite at the tip.** A green working tree says
nothing about the tip.

**4. `region()` searches FORWARD.** A region opened on the wrong declaration
starts *after* the element it is supposed to test. This has broken a test three
times. Anchor the region on the element's **own declaration**.

**5. Mutation testing must compare md5 before AND after.** A harness that only
verifies the anchor reports no-op mutations as green — that produced four false
results in WS11. A no-op is *not* a missed case.

**6. A pattern with a comment can never match a `stripComments()`-ed slice.**
The reverse also holds: a raw text search can hit a comment that *explains* the
same thing. WS11/WS12 missed this in both directions.

**7. A check that cannot fail is not evidence.** For example
`document.documentElement.scrollWidth` stays under the viewport even while a
flex row overflows internally. Use `row.scrollWidth > row.clientWidth` and
`meta.getBoundingClientRect().width`.

**8. An unverified claim becomes "observed" through duplication.** Written once
it is a guess; in a test name and a commit message it is indistinguishable from
something someone watched happen. **WS12A:** the rationale that the player
"covered" the build line under NYHETER had **never been observed** — it was the
reviewer assumption behind WS11. Owner: *"on iphone i have never seen that
happen as there is space left"*. Removed from a test name and a comment. A copy
survives in `07b41d5`'s message — deliberately not rewritten; WS12A is the
correction of record.

**9. A brief that quotes the owner verbatim beats a paraphrase.** WS11a got its
instruction text wrong ("on the same row as the transport buttons") and it cost
three workstreams: WS11a did it, WS12 reverted it after "they should be
**above**", WS13 did it again on the owner's *new explicit* request. **Two of
those three were my errors, not the owner changing their mind.**

**10. Measure a previous brief's premises yourself.** WS12 wrote "this lookup
searches the podcast name." It didn't. Check the code, run a probe, report raw
data — an anecdote is not enough.

---

### D. TECHNICAL MAP (for the next session)

**Key functions in `app.js`:**
`playheadWallMs` · `pickByPosition` (`[start, end)`) · `resolveMetadataForPosition`
· `updateMediaSession` (WS11) · `refreshNowPlayingArtwork(song, target)` (WS13,
two call sites, one implementation, one `artworkCache`, one `artworkSeq`) ·
`updateEpisodeTrack` · `renderSongView` (expanded panel).

**Load-bearing names — do not change without understanding why:**
- `.player-sub` and `.now-playing-line` are looked up via
  `$player.querySelector(...)` in `paintProgramTitle` / `paintNowPlaying`.
  Rename or reparent them out of `$player` and painting dies **with every test
  still green**.
- `panel._srRepaint` — the expanded panel reads live state, not a closure.
- `.player-header .player-header-spacer` (WS13): holds the text column. The
  `_closeBtn` that used to sit there **was** the spacer. Delete the button
  without a replacement and the column collapses to 0 with all tests green.
- `expandBtn` no longer gets `margin-left: auto` in the header (removed in
  WS13 as a dead rule).

**Deploy order (getting this wrong mislabels the build id):**
1. `npm test` → 2. `git add` source + tests in **one** commit → 3. `npm run build`
   → 4. `git add -A` artifacts → 5. `git push origin main` → 6. four deploy checks
   **after** a wait loop, plus the suite at the tip of `origin/main`.

No CI, no GitHub Actions. `npm run build` writes `dist/` **and** copies
`index.html`, `sw.js` and the hashed bundles back to the repo root. **A commit
without a fresh build deploys nothing.** `index.html` loads the **hashed**
bundle — `app.js` is only build input.

**Never modify (byte-identical to `git show 745493c:app.js`):**
`seekBy` · `seekToLive` · `seekToProgramTime` · `posMs` · `liveEdgeWallMs` ·
`playheadWallMs` · `pickByPosition` · `resolveMetadataForPosition` · the
programme-skip lookup · `DVR_MIN_WINDOW_S` · `LIVE_EDGE_TOLERANCE_S` ·
`SEEK_STEP_S`. **The forward-skip button works on the owner's phone.**
Do not restore the DVR window readout (removed in WS11) or the WS5 attribution.

**Test idiom:** tests read **source text**, not runtime. `stripComments()` is
string-aware. `region(start, end, src)` — exactly 3 arguments, searches forward.

**Tool traps (all hit today; do not repeat):**
There is no `create_file` here — use the edit tool or a heredoc. Restoring a
mutation with `git checkout --` **destroyed WS5b** once; use `cp` + md5. A
`multi_replace` batch reported failure for an item that had actually applied —
verify with `grep` what really landed before editing again.

---

### E. WHAT NOT TO DO IN THE NEXT CHAT

- Do not reopen the forward-skip button. It works.
- Do not move the build line, the cog, or the player buttons without the owner
  asking.
- Do not describe podcasts as working (see B2).
- Do not invent a visual rationale for a change. "I assumed" is an honest
  answer.
- Do not change the `package.json` version, `sw.js` caching, the manifest, or
  add a version injection to `build-pages.mjs`. `1.5.0` must not come back.
- Do not fix things you notice along the way — **report them.** Scope creep turns
  a reviewed change into an unreviewed one.

---

## AKTIV ARBETSKÖ (uppdaterad 2026-09-24 — iPhone-fälttest efter deploy)

Historiken nedan bevaras som referens; statusrättelser kan annotera äldre
slutsatser när senare evidens har motbevisat dem. Denna sektion är **den
aktuella arbetskön** — allt annat nedan är historik eller äldre poster som
har rullats in hit.

### Statusrekonciliering 2026-09-23 (dokumentationspass)

Följande äldre poster har justerats så att loggen inte visar färdigt arbete
som öppet (detaljer i respektive historisk post):

| Post | Tidigare status | Nuvarande status |
|---|---|---|
| ROADMAP: Fas 4 (expanderbar player) | PLANNED | **DONE** (Fas 4 redesign + gester + låt/artist/artwork + fallback, verifierat live) |
| ROADMAP Fas 5 (context cards) | PLANNED | **DONE** (långtryckskort: tablå igår+idag, poddavsnitt; verifierat live) |
| ROADMAP BUG 1 (Inställningar-krasch vid scroll) | OPEN | **DONE** (rotorsak: swipe-to-close på hela sheeten; fixad i BUG 1-fixpasset, verifierat) |
| ROADMAP BUG 2 (nyhetslänkar öppnas inte) | OPEN | **DONE** (rotorsak: döda /artikel/<id>-URL:er; fixad i BUG 2-fixpasset, verifierat) |
| BUG A (pill minus-tid) | OPEN i iPhone-feedback-posten | **DONE** (fixpass 2026-09-22, verifierat live Edge; iPhone-verifiering återstår enbart som enhetstest) |
| BUG B (live DVR-slider-instabilitet) | OPEN i iPhone-feedback-posten | **DONE** (touch-action + pointer-robusthet, verifierat live; separat från öppet episode-seek-drag) |
| Öppna punkter 2026-09-21 (buffringsindikator, svep-ned-stäng, sheet-bleed) | öppna | **DONE** (implementerade + verifierade samma dag) |
| Ljud-diagnostik "Missing functionality" 1–3, 5 | öppna rekommendationer | **DONE** (retry/fallback = advanceCandidate + watchdog; stall-detektering = buffrings-badge; canPlayType = CAPS; HLS = Fas 2A) |
| Ljud-diagnostik 4 (kvalitetsval) + 6 (nätverksmedvetenhet) | öppna | **OPEN → ny förstärkningspost "Högsta ljudkvalitet" (nedan)** |
| P2 Musik FLAC → AAC 320 fallback vid svagt nät | OPEN | Corporate Wi-Fi observation: FLAC playback does not fall back to AAC 320 when bandwidth is insufficient; reproduce and establish whether this is a stalled stream, missed error/watchdog, or unsupported network adaptation |
| Låsskärmens spelarknapp öppnar fel PWA efter Face ID | OPEN — REGRESSION (2026-09-24) | Previously appeared fixed, but user now reports tapping the lock-screen player opens another installed PWA again. Reproduce and identify which app/build owns the active MediaSession before changing metadata or lifecycle code. |
| iPhone/Android-validering | NOT YET VALIDATED | **PARTIAL:** iPhone confirms podcast seek works; lock-screen playback continues as expected. Wrong-PWA launch after tapping lock-screen controls has regressed; P1→P2 mismatch and P2 metadata/artwork remain. Android Chrome untested. |
| Episod-track repaint | SOURCE FIX IMPLEMENTED — 8f577b6 deployed; actual audio-boundary retest still open | The source fix targets archived-episode track repaint; the separate P1→P2 live-channel header mismatch is tracked below |
| Episodens seek-reglage på touch | SOURCE FIX IMPLEMENTED — **iPhone VERIFIED 2026-09-24** | User reports podcast slider now works correctly on iPhone; Android remains untested |
| iPhone lock-screen flow | **OPEN — regression:** tapping the lock-screen player can open another installed PWA again. Playback continuing while the lock screen is open is expected and is not the bug. |
| E1–E4 förstärkningar | PLANNED | Ta efter öppna uppspelnings-/enhetsproblem; E1 är högst prioriterad bland förstärkningarna |

---

## ARBETSKÖ — FYRA NYA FÖRSTÄRKNINGAR (registrerade 2026-09-23, EJ implementerade)

### E1 — Högsta möjliga ljudkvalitet (HÖGSTA PRIORITET BLAND FÖRSTÄRKNINGAR — EJ före öppna buggar)
**Mål:** appen ska alltid använda den bästa ljudkvalitet som är tekniskt
tillgänglig och pålitligt spelbar, med robust fallback till lägre kvalitet.

**Bakgrund:** utredningen av arkiverade avsnitt upptäckte att
`web-api.sr.se/v1/player/ondemand?id=<id>&type=episode` returnerar
`item.audio.src` med FLERA M4A-varianter (32/96/192 kbps). Appen spelar idag
via `episodes/get` → `listenpodfile.url` (MP3) / `broadcastfiles[0].url`
(M4A) — dvs. ofta INTE högsta kvalitet. Live-radio använder HLS-laddern
(32/128/192/320 AAC) via STREAM_TABLE + MP3-fallback.

**Att utreda och dokumentera (innan kod ändras):**
- Aktuell kvalitet för live-radio (per kanal, verifiera STREAM_TABLE mot
  SR:s aktuella ladder).
- Aktuell kvalitet för arkiverade avsnitt/poddar (episodeAudioFields-kedjan).
- Alla kvalitetsvarianter SR erbjuder per uppspelningstyp (HLS-ladder,
  M4A-varianter, MP3, FLAC på P2 Musik).
- Browser/iOS PWA-stöd för formaten (AAC-HE, AAC-LC, M4A-container).
- Är högsta kvaliteten faktiskt spelbar och stabil på iPhone/PWA?
- Ska appen välja högsta tillgängliga kvalitet automatiskt?
- Lämplig fallback om högsta kvalitet misslyckas (befintlig
  advanceCandidate-mekanism kan återanvändas).
- Ska nätverksförhållanden (Wi-Fi/cellulärt) påverka i framtiden? Utred först
  — anta INTE adaptiv kvalitet utan stöd i utredningen.
- Praktiska skillnader HLS vs AAC vs MP3 vs FLAC vs M4A för denna app.

**Viktigt:** ändra inte den fungerande uppspelningsvägen utan verifiering.
Målet är maximal praktisk kvalitet utan att offra uppspelningspålitlighet.

**Konkret rapporterat fallbackfel (2026-09-24):** på företags-Wi-Fi med
otillräcklig bandbredd spelar P2 Musik FLAC inte ned till AAC 320. Det här är
en användarrapporterad observation, inte ännu en reproducerad nätverksmätning.
Undersök först om FLAC fastnar efter att ha börjat spela (ingen `error` och
eventuellt inget `waiting`/`stalled`-skydd efter `playing`), om fallbackkedjan
för aktuell plattform faktiskt innehåller AAC 320, och om bandbreddsanpassning
är avsedd eller stöds. Reproducera på samma nät med tidsstämplar för
`currentTime`, `readyState`, `waiting`/`stalled`/`error` och visad codec; jämför
med ett nät där FLAC fungerar. Förvänta inte att en aktiv FLAC-ström automatiskt
byter kandidat förrän beteendet är verifierat och en explicit policy beslutats.

#### E1b — Buffert/robusthet: strömmen stannar i tunnel (ÖPPEN — ej undersökt, prioriterad 2026-09-28)

> **Detta är en SEPARAT, EGEN bugg — inte en del av formatfallbacken ovan.**
> Ärendet var tidigare begravt som ett stycke inuti E1 och riskerade därför att
> försvinna ur lägesbilden. Ägaren lyfte det igen 2026-09-28 med frågan "var
> hittar jag problemet med att tappa kopplingen i tunneln". Det är ett av de
> få problemen i den här loggen som är **helt oinstrumenterat och helt
> overifierat**.

**Rapporterat (2026-09-24, andrahandsrapporterat):** en kollega som reste med
tåg genom en lång tunnel upplevde att Min Radio-strömmen **stannade innan tåget
kommit igenom tunneln**, medan Sveriges Radios officiella iOS-app fortsatte
spela i samma tunnel. Jämförelsen är inte instrumenterad.

**Varför detta inte kan avgöras från koden:** det är en nätverks-/buffertfråga
under ett specikt förhållande. Chromium i den här sessionen kan inte
reproducera en tunnel, och asfälten är inte instrumenterbart här. Att ändra
buffertrösklar "för att det känns rätt" vore ett antagande, inte en fix.

**Att utreda (kräver mätning på plats, inte i den här sessionen):**
- vilken kanal/codec/transport och vilket nät som användes;
- om ljudet **stannade** eller bara tystnade tillfälligt;
- vad `currentTime`, `readyState`, `buffered`, `waiting`/`stalled`/`playing` och
  `error` gjorde under händelsen;
- samt om SR-appen hade en större buffert eller annan transport.

**Beslutregel:** ändra INTE buffertrösklar på grundval av jämförelsen ensam.
Bedöm först om lösningen är större förbuffring, återanslutning,
HLS-/transportval eller kvalitetsfallback.
Reproducera gärna samma sträcka med båda apparna, samma kanal/enhet och nät,
notera stopptid och återhämtning. Bedöm först därefter om lösningen är större
förbuffring, återanslutning, HLS-/transportval eller kvalitetsfallback. Ändra
inte buffertrösklar på grundval av jämförelsen ensam.

### E2 — Spotify + YouTube-ikoner i expanderade spelaren
**Mål:** när artist/låt-information finns, visa små klickbara Spotify- och
YouTube-ikoner i expanderade spelaren.
- Endast ikoner — inga stora knappar eller textlabels.
- Visuellt diskreta.
- Klick öppnar relevant Spotify/YouTube-destination med plattformslämplig
  öppning (app/browser) på iPhone/PWA.
- Utred: kan tillförlitliga sök-URL:er genereras från artist + titel utan
  backend? (`open.spotify.com/search/...`, `youtube.com/results?search_query=...`
  är kandidater; exakt matchning kan INTE garanteras — dokumentera denna
  begränsning.)
- Datakälla finns redan: live = rightnow (artist/title), episoder =
  ondemand-tracks (artist/title).
- **RÅDTA FALL 2026-10-03 — detta påstående var FALSKT och har tagits
  bort.** Det stod här att "Spotify-id finns redan i ondemand-tracks
  (`spotifyId`) — kan ge EXAKTA Spotify-länkar". Mätt mot riktiga svar
  2026-10-03: ondemand-tracks har exakt FYRA nycklar
  (`artist, relativeEndTime, relativeStartTime, title`) och rightnow-sången
  ETTA (8: `albumname, artist, composer, description, recordlabel,
  starttimeutc, stoptimeutc, title`). **Ingen Spotify-id, ingen YouTube-id,
  någonstans.** Se posten "E2 RECONSIDERED" i slutet av den här filen.
  Det påståendet skrevs utan mätning och spreds vidare i två sessioner.
  Exakt-länk är alltså **inte** byggbar från SR-data — sökvägar är det enda
  datan medger.
- UI minimal eftersom funktionen används sällan.

### E3 — Nyheter: utred uppspelningsbarhet / play-pill
**Mål:** nyhetsobjekt ska i framtiden ha en synlig play-pill direkt på
raden, integrerad i befintlig radio/podd-spelararkitektur.

**Viktigt:** tidigare slutsats ("nyheter kan bara visa preview/bild/text/
URL") ska INTE antas vara en teknisk gräns. Använd discovery-regeln: en
ofullständig endpoint-utredning bevisar INTE att förmågan saknas.

**Att utreda (innan någon UI ändras):**
- Vilken datakälla levererar Nyheter idag? (Ekot Atom-flöde — verifiera.)
- Vad ger underliggande SR-API per nyhetsobjekt: audio, episode-id,
  media-URL, annan spelbar referens?
- Har SR:s nyhets-/ekot-sidor nätverksrequest eller spelare kopplad till
  objektet? (Fånga trafik enligt discovery-regeln.)
- Kan webbläsaren nå källan direkt från GitHub Pages (CORS)?
- Är begränsningen teknisk — eller var den tidigare utredningen ofullständig?
- Kan befintlig spelare spela källan utan backend?

**UX-krav för framtida implementation:** synlig play-pill från början;
ren hantering när objekt inte är spelbart (ingen missvisande play-knapp);
integrerad med befintlig spelare.

### E4 — App-information: INFO-ikon på startsidan + uppdaterad hjälpinnehåll
**Mål:** appen ska förklara sig själv via en tydlig INFO-ikon överst på
startsidan — inte via Inställningar.
- Lägg till Info-ikon i toppen av startsidan.
- Öppna en ren informations-/hjälpvy.
- Förklara på användarspråk: vad appen är till för; radio; poddar/program;
  Nyheter; favoriter; relevant uppspelningsbeteende; bakgrundsljud/PWA om
  lämpligt.
- Nuvarande Info-vy (openAbout) är föråldrad — behandla som legacy-innehåll
  som behöver genomgripande omarbetning.
- Håll tekniska detaljer borta från den primära användarförklaringen.
- Gör innehållet konsistent med dagens app, inte den historiska versionen.

---

## ÖPPNA POSTER (kvarstående, ej nya förstärkningar)

### Episod-låtmetadata otillförlitlig i fältet — SOURCE FIX IMPLEMENTED; live/iPhone RETEST REQUIRED
- Användarens iPhone + Edge-test av igårens program: låt/artist visas bara
  mycket sällan; när den visas uppdateras den INTE vid nästa låt; ibland
  visas fel kanals information när ingen låt spelas (P3 "Vaken" medan
  Jazzradion spelar; "Aftonsång och Vaggvisa / Eduard Tubin" medan Musik
  mot midnatt spelar — skärmdumpar i rapporten).
- Detaljerad analys + utredningsplan: se "FÄLTTEST 2026-09-23"-posten
  (ovan, under episod-metadata-posten). **Utred nästa session innan kod
  ändras.**
- Senare evidens: GitHub Pages-UI-testet reproducerade stale/tom expanderpanel
  efter seek **6/6 gånger**; korrekt spår visades först efter att panelen
  stängts/öppnats. Testet saknade fungerande mediaelement, så faktisk
  ljuduppspelning/timeupdate och state-vs-repaint-rotorsak är fortfarande
  obevisade i första headless-passet. Senare source review fastställde
  repaint-roten; se fix-anteckning nedan.
  **Uppdatering 2026-09-24 — kodorsak verifierad, fix implementerad:**
  `paintNowPlaying()` tidigare returnerade direkt när `.now-playing-line`
  saknades. Episoder saknar den kompakta live-raden, så `updateEpisodeTrack()`
  kunde uppdatera `episodeCurrentTrack` och anropa paint, men aldrig nå
  `panel._srRepaint()`. Stäng/öppna byggde om panelen och läste den redan
  korrekta state:n — exakt symptom från Playwright. Ändringen gör compact line
  valfri men kör panelrepaint ändå; regressionstest skyddar detta.
- Ytterligare hardening: episode metadata state nollställs/in-flight fetch
  invalidieras vid ALLA playback-övergångar (även episode→episode), stale
  live-artwork requests invalidieras när polling stoppas/uppdateras, och
  expanderad episode artwork lånar inte live-kanalens låtbild.
  **Uppdatering 2026-09-27 — se WS0–WS13-posten överst.** Mycket av det här
  är nu löst: låten följer playhead (WS9), låt-raden i mittspelaren finns även
  för poddar (WS12), och poddens albumomslag är kopplad via samma iTunes-sök
  (WS13). **Kvarstår som *overifierat*:** SR:s `ondemand` returnerar
  `relativeStartTime`/`relativeEndTime` som null för 18/18 låtar (pod 78) och
  0 låtar för sex andra poddar, så `updateEpisodeTrack` kan aldrig matcha en
  låt just nu. Det är uppströmsdata, inte vår kod — och det gör att hela
  låt-vägen för poddar är **testad men inte visad med riktig data**. Se B2.
- **Uppdatering 2026-09-24:** repo/build mismatch är åtgärdad lokalt.
  `public/` och tidigare `build.mjs` var gitignored och gav `npm run build` en
  stale utvecklingskopia; testmappen var också ignored. Nu är package/tests/
  module/build script spårbara, tester läser tracked root, index pekar på den
  enda aktuella hashed bunlden, och canonical Pages build genererar root +
  `dist/`, skriver SW precache inklusive moduler/cache version. GitHub Pages
  API bekräftade source `main` `/`.
- Artifact inspection at final build: root index loads `app.40d8364e.js` +
  `styles.d80070f9.css`; SW cache is content-based and precaches the same pair
  + `src/episode-seek.mjs`; old hashed bundles are deleted. Build passed;
  tracked test suite **98/98** passerar.
- Built artifact browser journey: player/episode/panel rendered. Simulated
  touch-pointer drag previewed 10→55% and seek time 0:01→34:43; synthetic
  post-drag click caused no second seek. A pointerup-only vertical release
  with 20 px vertical drift left media time unchanged (found/fixed after
  browser testing). Same-track metadata showed the episode-title fallback;
  favorite P3 Musikdokumentär is talk content, not a useful music-track fixture.
  Browser had no observable `<audio>`/video/media request and SR MP3 failed
  with `ERR_ABORTED`/`ERR_CONNECTION_CLOSED`, so no actual audio/timeupdate
  claim.
- **Uppdatering 2026-09-24:** commit `8f577b6` is pushed; Pages workflow
  35934340021 succeeded and the live site serves `app.40d8364e.js`,
  `styles.d80070f9.css`, SW cache `minradio-1021477e`. User retested Safari
  and the installed Home Screen PWA after restart. Podcast seek works on
  iPhone. A separate P1→P2 switch still leaves stale P1 program information
  in the expanded header while controls show P2. P2 song/artist was absent in
  one Safari observation; whether this is SR response data or an app/UI issue
  is not established. The lock-screen control had appeared to open the correct
  PWA after Face ID, but the user now reports this regressed. Audio continuing
  while the lock screen is open is expected. Android remains untested.

### Episodspelare: seek-reglaget ska vara dragbart på iPhone — DONE (iPhone retest 2026-09-24)
- Användarrapport: vid podd-/episoduppspelning går det att trycka på
  tidslinjen för att söka, men touch-and-drag fungerar inte som på
  live-radions DVR-reglage.
- Den runda tumregeln/indikatorn ska synas även för poddar. Utöka dess
  touch-träffyta så att dragning startar pålitligt utan att användaren måste
  träffa ett fåtal exakta pixlar; den synliga punkten behöver inte göras
  större om en större interaktionsyta räcker.
- Förväntat: tryck och drag ger samma förhandsvisning och seek vid släpp som
  live-reglaget, samtidigt som vanliga sidgester inte fångas av misstag.
- Orsak ej fastställd. Jämför episodens `.seek-bar`-händelser/CSS med
  `.dvr-bar`; verifiera drag från både tummen och spåret på riktig iPhone.
  Behåll tryck-seek och kontrollera att bredare träffyta inte försämrar
  sidscroll eller spelarens gester.
- **Uppdatering 2026-09-24 — iPhone-verifierad av användaren:**
  `.episode-seek-bar` har horisontell pointer-preview och commit på släpp,
  kvarvarande klick-seek, 32 px transparent tum-träffyta runt oförändrad
  synlig prick, vertikal gest-avbrytning, pointercancel/lost-capture-säkerhet
  och tangentbordsstöd. Full testsvit passerade; tracked-root-source preview
  visade pointerpreview 10→55 % och släpp uppdaterade tiden 0:01→34:43.
  Användaren bekräftar att podcastens seek-reglage fungerar korrekt på iPhone
  efter deploy. Detta verifierar den rapporterade touch-drag-buggen på iPhone;
  kontroll av faktisk ljudposition över en känd låtgräns och Android-beteende
  är fortfarande separata tester.
- **Ytterligare validering om tid finns.** iPhone Safari + installerad PWA:
  drag från thumb och bar, tap-seek, vertikal scroll/svep, cancel, seek över
  känd låtgräns och episode→episode/live; verifiera faktisk ljudtid och både
  compact/expanded metadata. Lifecycle separat: spela→lås→lås upp→svep bort→öppna;
  exportera sanerade DIAG_ID-rader för audio/pagehide/pageshow/visibility/freeze/
  MediaSession. Android Chrome/PWA behöver en Android-enhet för live HLS/DVR,
  episod seek/drag, metadata/kanalbyten, fallback, bakgrund och låsskärm.

### Live-kanal: fel programtitel kvar i expanderad spelare efter kanalbyte — OPEN
- **Användarverifierat 2026-09-24 i Safari och installerad PWA efter omstart:**
  starta P1 och byt till P2. P2-ikonen markeras och kontrollerna visar
  `P2 / Nottur`, men den expanderade spelarens övre programrad visar fortfarande
  `Europapodden / P1`. Detta är separat från episode-track repainten i commit
  `8f577b6`.
- P2 saknade låt/artist i en Safari-observation. Ett API-prov vid en viss
  tidpunkt fick `song: null` för P2 och ett aktuellt `song` för P3. Det är
  förenligt med att SR saknade aktuell P2-låtmetadata då, men bevisar inte att
  P2-data alltid saknas eller att appens UI fungerar korrekt. Användaren såg
  även olika uppdateringstakt mellan P3/P4; om orsaken är SR-publicering,
  polling eller UI har inte fastställts.
- **Ytterligare användarrapport 2026-09-24 — programhopp under live/DVR:**
  när en låt visas och användaren använder föregående/nästa program-funktionen
  flyttas positionen/seek-reglaget till ett annat program, men den gamla låten
  ligger kvar och programtiteln uppdateras inte. Behandla detta som ytterligare
  ett fel i den expanderade spelarens metadata efter tids-/programhopp, inte som
  bevis på att SR saknar metadata. Kontrollera skillnaden mellan kanalens
  `rightnow` (live-metadata) och det program/låt som hörs vid DVR-positionen;
  bekräfta även när titel och låtbild ska rensas respektive uppdateras.
- **Nästa steg:** reproducera P1→P2 i en Safari-flik och installerad PWA;
  tidsstämpla `rightnow`-svaret och jämför kanal-ID, aktuell uppspelning,
  markerad tile och samtliga playerfält. Kontrollera att expanderad header och
  kontroller följer samma aktiva kanal. Separat, reproducera programhopp med
  låt synlig och kontrollera seek-position, programtitel, låt och artwork före
  och efter hoppet. Lägg till regressionstest för kanalbyte och programhopp före
  eventuell fix; behåll skydd mot sena svar.

### Låtbild för musikspår i poddar/episoder — OPEN (utred källa först)
- Användaren rapporterar att musikspår i poddavsnitt saknar låtbild; den
  expanderade spelaren visar en not-placeholder i stället för förväntad bild.
  Koden sätter episodspårets artwork avsiktligt till `null`; programmets
  omslagsbild finns separat och används i fallback-vyn.
- Utred om episode-track-data (artist + titel) kan användas för iTunes Search
  och om resultatet ger rätt bild för aktuellt spår. Behåll programmets
  omslagsbild som fallback. Skydda mot sena bildsvar efter seek, spårbyte och
  episode→live-övergång.
- Kontrollera samtidigt iTunes-baserad live-låtbild för P2 och fler kanaler,
  inte bara P3. Testa match, saknad träff och felmatchning. Avgör först om P2:s
  saknade bild beror på utebliven `rightnow.song` eller artworkflödet.
- Ingen kodändring ännu; gör källdiscovery först.

### PWA-ljudlivscykel (iPhone) — OPEN, diagnostik deployad
- **Förtydligande från användaren 2026-09-24:** ljudet fortsätter spela när
  låsskärmen öppnas; detta är förväntat och ska inte beskrivas som ett fel.
  Låsskärmens spelarknapp öppnade tillfälligt rätt PWA efter Face ID, men
  användaren rapporterar nu att den åter öppnar en annan installerad PWA —
  regressionen är öppen. Detta är separat från eventuell ljudfortsättning efter
  att PWA:n svepts bort.
- Kodgranskning (2026-09-23): exakt EN Audio-element (singleton, aldrig
  återskapad) — appen kan strukturellt inte producera ett andra element.
  Kandidater: (a) annat dokument (dubbelinstallation/gammal flik), (b) iOS
  media-session-UI kvarstår medan ljudet stoppat, (c) iOS standalone-
  process avslutas fördröjt (OS-beteende).
- Diagnostik aktiv: DIAG_ID per sidladdning → localStorage `sr-diag-log`.
  Den installerade PWA:ns logg behövs bara om användaren bekräftar att ett
  separat problem kvarstår efter att appen svepts bort, eller för att spåra
  vilken MediaSession/installation som öppnas vid den återkomna felaktiga
  låsskärmsnavigeringen. Logga inte normal uppspelning medan låsskärmen visas
  som ett fel.
- Tillgänglig logg i den delade VS Code-browserns GitHub Pages-origin:
  200 poster, 10 DIAG_ID:n mellan 2026-09-23 02:00Z och 20:29Z; 9 page-load
  och 8 pagehide, majoriteten visibilitychange/audio-play/pause. Detta är
  desktop/browser-historik (display-mode standalone=false), inte den
  installerade iPhone PWA:n och inte korrelerad bevisning för rapporterade
  lås→svep-bort-sekvensen. Därför räcker inte loggen för rotorsaksbeslut.
- Diagnostikloggen ska tas bort när rotorsaken är känd.
- **Villkorat nästa steg, inte nuvarande blockerare:** om användaren separat
  bekräftar fortsatt ljud efter att PWA:n svepts bort, be om sanerade
  `sr-diag-log`-poster för audio/pagehide/pageshow/visibility/freeze och
  MediaSession från den installerade iPhone-appen. Fram till dess görs ingen
  ny livscykeländring och normal låsskärmsuppspelning betraktas som korrekt.

### Riktig enhetsvalidering — PARTIAL
- iPhone (verifierat via användarskärmdump): DVR-seek, ±15 s, LIVE-etikett,
  knappplacering, zoom, långtryckskort, expanderad spelare, gest-fixar.
- iPhone (öppet): lock-screen control opens another installed PWA again;
  P1→P2 expanded-header mismatch; P2 song/artist visibility;
  podcast-track artwork; actual episode audio seek across a known track
  boundary. Podcast slider dragging itself is confirmed working by the user.
- Playback reliability: P2 Musik FLAC did not fall back to AAC 320 on the
  user's corporate Wi-Fi under limited bandwidth; not yet reproduced.
- Lock screen: playback continuing while locked is expected; tapping the
  lock-screen control opening another PWA is a reported regression and needs
  reproduction. Keep it separate from any swipe-away audio behavior.
- Android Chrome: ej validerat (hls.js-vägen; no Android device available in
  this session). Required support: Android phone with Chrome; install/open
  PWA and test HLS live, DVR, episode play/seek/drag, metadata transitions,
  channel switch, fallback, background and lock screen. Mark remains BLOCKED
  until observed on device.

### Låsskärm: MediaSession-metadata + ikon — DONE med förbehåll
- MediaSession-metadata + action handlers implementerade och deployade
  (2026-09-22). Ikonen full-bleed square (verifierad md5 + hörnpixel).
- Användaren bekräftade: "SR-ikoner visas nu på låsskärm + i spelaren".
- Uppdatering 2026-09-24: ljudet fortsätter när låsskärmen öppnas — detta är
  förväntat, inte en bugg. Fel PWA efter tryck på låsskärmens spelarknapp
  verkade tillfälligt vara löst efter Face ID, men har enligt användaren
  återkommit; följ regressionen i aktiv arbetskö ovan.

---

## 2026-09-22 — Tablå-utredning: varför fungerar programhopp i SR:s app men inte hos oss?

**Användarobservation:** SR:s officiella iPhone-app har fungerande tablå och
programnavigering, medan våra programhopp-knappar inte syns. Utredt varför.

### Fakta (curl-verifierat 2026-09-22, även med VPN av = svenskt nät)

1. **SR:s publika tablå-API är nere — totalt.** `api.sr.se/api/v2/scheduledevents`
   svarar 500 i ALLA varianter: med/utan channelid, med/utan date, alla
   format, även `/api/v1/` och RSS-varianterna (`/api/rss/kanal/164`,
   `/api/rss/tabla/164`). Även `channels/{id}/rightnow` är 500. Detta är en
   server-side outage i SR:s schemabackend — inte geo-block, inte parametrar,
   inte våra headers.
2. **SR:s app/web använder INTE api.sr.se för tablå.** Kanalsidan
   `sverigesradio.se/kanaler/p3` (Next.js SSR) inbäddar hela schemat
   server-side i HTML: `scheduleItems` med `title`, `startTimeUtc`,
   `endTimeUtc` (10 poster för P3, spanar in i nästa dag). Deras webb och
   native-appar läser en intern tjänst (psapi-hosts löser sig inte publikt).
3. **Kanalsidans data är CORS-blockerad för oss.** `sverigesradio.se` skickar
   inga `access-control-allow-origin`-headers (verifierat med Origin-header) —
   vår PWA kan inte hämta den inbäddade tablån från webbläsaren. Enda
   CORS-öppna SR-värd är api.sr.se, vars schemabackend är 500.

### Slutsats

- Våra programhopp-knappar är korrekt byggda med graceful degradation: de
  syns först när `scheduledevents` svarar 200 igen. Ingen app-ändring kan
  komma åt tablå-data medan SR:s schemabackend är nere — SR:s egen app går
  via interna API:er som inte är publikt nåbara.
- ~~**Åtgärd: vänta ut SR:s API-fix.**~~ (REVIDERAD, se nedan.)

### UPPDATERING 2026-09-22: SR bekräftar avveckling — 500:an kommer INTE att fixas

Källa: SR:s officiella tekniksupportforum,
[tråden "Sveriges Radios API"](https://teknisk-support.sverigesradio.se/org/teknisk-support/d/sveriges-radios-apier/)
(svar från "Annika Webbmaster", SR Lyssnarservice, nov 2025 – jun 2026):

- **"Det öppna API:t avvecklas."** Explicit uttalande. Regeringens
  public service-proposition 2026–2033 kräver att SR "undviker att
  tillgängliggöra innehåll på externa internetplattformar"; SR avsätter
  därför inga resurser på det öppna API:t.
- **"API:t går fortfarande att använda, men kända problem åtgärdas inte.
  Det kommer dessutom att uppstå fler problem framöver … Förr eller senare
  kommer API:t att funka så pass dåligt att vi väljer att ta bort det helt.
  Möjligen tar vi av strategiska skäl ned detta API 'i förtid'."**
  → Vår tidigare hypotes "tillfällig outage, vänta på fix" är FÖRKASTAD.
  scheduledevents/rightnow/RSS-tablå är sannolikt permanent borta.
- **Orsak till att det slutar fungera:** "Vi förnyar vår dataförsörjning och
  det nuvarande öppna API:t använder metoder som vi snart inte längre
  använder. Därmed kommer det nuvarande API:t att sluta fungera."
- **Jun 2026-uppdatering i tråden:** "API:t i sin nuvarande form kommer att
  upphöra. Delar ersätts inte alls (t.ex. topplistor och grupper). Andra
  delar, som poddflöden (api.sr.se/api/rss/pod/…), kommer att få ny URL."
  → Även våra poddkällor kan bryta framöver; kanaler/episoder/programs
  fungerar tills vidare men är inte garanterade.
- **SR:s egen app:** backend-API:t (app-api.sr.se) är "inte för publik
  användning", saknar dokumentation och är inte dimensionerad för extern
  last. Ingen väg in där.
- **SR:s sanktionerade väg för strömmar:** artikel med direktlänkar till
  ljudströmmar för alla kanaler
  (sverigesradio.se/artikel/lankar-till-ljudstrommar-for-alla-kanaler) —
  våra stream-URL:er är alltså den del som SR aktivt stödjer.
- SR uppmanar API-användare att beskriva sina tjänster i tråden (de samlar
  underlag för ett internt beslut). Min Radio är ett konkret exempel.

### Reviderad åtgärd

1. **Programhopp:** knappen förblir dold (graceful degradation redan
   implementerad). Ingen kodändring — men vi väntar inte längre på någon
   fix; den kommer sannolikt aldrig. Om tablå-funktionen ska överleva krävs
   en CORS-proxy mot kanalsidans inbäddade schema (användarbeslut, bryter
   mot "ingen backend"-principen).
2. **Överlevnadsplan för appen (ny prioritet):** (a) kanalströmmar via SR:s
   officiella direktlänksartikel är den stabila grunden — redan vår väg;
   (b) poddar via api.sr.se/api/rss/pod/… får ny URL enligt SR — bevaka och
   byt vid brytning; (c) episodes/programs-endpoints fungerar tills vidare
   men planera fallback (RSS-poddflöden är SR:s egen ersättning).
3. **Överväg att posta en kort beskrivning av Min Radio i forumtråden** —
   SR ber uttryckligen om användningsexempel, och det är den enda kända
   vägen att påverka beslutet.

### Firefox-observation (förklaring, ingen bugg)

Firefox visar den enkla spelaren (ingen DVR-rad, inga ±15 s-knappar) eftersom
Firefox medvetet är exkluderad från hls.js-vägen (TS-i-MSE opålitligt —
dokumenterat i kompatibilitetsmatrisen). Firefox får MP3 96-fallback, som saknar
seekable-fönster → ingen DVR-UI. Detta är designat beteende, inte ett fel.

### Verifierat fungerande (användarens skärmdump, Edge + iPhone)

DVR-rad med ±15 s-knappar + LIVE-etikett syns och fungerar på Edge och iPhone
(P2, AAC 192, klocktid 23:04 i vänsterlabel). Fixpasset är live.

---

## 2026-09-22 — DVR-transport: gest-fix + ±15 s + programhopp (implementerat, deployat)

Användarfeedback efter iPhone-test: (1) slidern "hoppar till noll av sig själv"
när man sveper spelaren nedåt, (2) ±15 s-knappar behövs — slidern täcker 3 h
och är för grov, (3) önskemål om programhopp (föregående/nästa program).

### 1. "Hoppar till noll"-buggen (FIXAD — rotorsak etablerad)
**Rotorsak:** svep-ned-gesten på spelaren som *börjar på DVR-baren* tolkades
som horisontell drag → vid släpp committades seek till fingrets x-position
(ofta nära noll). Bara `touch-action: none` skyddade inte mot detta — baren
äger alla pekare på sig.

**Fix (gest-disambiguering):** drag-axeln avgörs nu av första signifikanta
rörelsen (dx ≥ dy och dx ≥ 8 px = horisontell). Vertikal-dominanta gester
avbryter draget UTAN att committa något — svep-ned-hanteraren äger dem.
Horisontella drag och vanliga tryck committar seek som förut.

**Verifierat (Edge CDP, HLS P3):** seek till 50 % (5440 s) → vertikal svep på
baren → position OFÖRÄNDRAD (5440). Horisontell drag → seek fungerar (→ 10925).
82/82 tester.

### 2. ±15 s-knappar (implementerat)
`seekBy(±15)`-knappar (ikon: pil-cirkel) på vardera sidan om DVR-baren,
clampade till fönstrets start. Samma visuella språk som LIVE-etiketten.
Verifierade live: back/fwd ändrar currentTime med 15 s.

### 3. Programhopp — föregående/nästa program (implementerat, beroende av SR:s API)
- **Datakälla:** SR:s `scheduledevents?channelid=X&date=YYYY-MM-DD` (tablå).
  **VIKTIGT: endpointen svarar 500 just nu (SR-serverfel, verifierat 2026-09-22
  med alla parametervarianter).** Implementeringen är därför byggd med graceful
  degradation: knappen "föregående program" renderas först när schemat hämtats
  framgångsrikt; API-nedtid = knappen syns inte. När SR fixar sin API dyker
  funktionen upp automatiskt.
- **Semantik:** "föregående" = starttiden för programmet vid den hörda
  positionen (30 min in i program A → tryck = börja om A; tryck igen =
  Morgonpasset). "nästa" = första programmet som startar efter positionen —
  knappen tänds ENDAST när man lyssnar bakom live OCH ett senare program finns.
- **Fönster-mappning:** wall-clock → position via `end − (now − startMs)`;
  program äldre än 3 h ger en svensk toast i stället för tyst misslyckande.
- Cache per kanal+dag, 10 min TTL.

### Deploy
- Commit feef041, pushad. Pages serverar `app.92d1e4b6.js` +
  `styles.3548e122.css` (verifierat via curl + inbyggd webbläsare mot LIVE-URL:
  dragAxis/seekBy/programBoundary/±15-labels finns i serverad bundle).
- HLS är geo-blockat från Linux-maskinens nätverk (cc=US) — DVR-rad kunde ej
  verifieras mot LIVE-URL härifrån, men allt verifierat i lokal Edge där HLS
  spelar. iPhone (svenskt nät) bör se DVR-rad + knappar.

### Kvar — **UPPDATERAD 2026-09-23: programhopp är LIVE**
- iPhone-test: gest-fixen (svep nedåt ska INTE längre seeka) och ±15 s-
  knapparna verifierades via användarskärmdump 2026-09-22.
- ~~programhopp (syns när SR:s tablå-API fungerar igen)~~ **DONE 2026-09-23:**
  appen migrerad till `scheduledepisodes` (scheduledevents är permanent
  avvecklat) — programhopp-knapparna är aktiva och tablåkortet visar
  igår + idag.
- ~~SR: rapportera/vänta ut scheduledevents-500:an.~~ **OBSOLETE** — API:t
  avvecklat; migreringen gjorde frågan irrelevant. Överlevnadsplanen
  (podd-URL:er, direktlänkar) behövs inte längre: scheduledepisodes +
  episodes/get täcker uppspelningsvägen.

---

## 2026-09-22 — FIXPASS: BUG A + BUG B + BUG 1 + BUG 2 (implementerat & verifierat)

Alla fyra öppna buggar från pass 1–2-planen är åtgärdade i en pass. 64/64
tester (49 gamla + 15 nya regressionstester i `tests/fixpass.test.mjs`).
Live-verifierad i riktig Edge 153 headless via CDP mot lokal build
(`scripts/cdp-eval.mjs` = ny zero-dep CDP-klient). **iPhone ej verifierad —
användaren får testa** (BUG B och BUG 1 är touch-specifika).

### BUG A — pillen visar minus-tid (FIXAD)
- `renderPlayer` mode-pill använder nu `dvrOffsetLabel()` ("−3 h 1 min")
  i stället för klocktid. Klocktiden bor kvar i seekradens vänsterlabel
  (drag-förhandsvisning + hörd position). Icke-duplicerad komposition:
  pill = minus-tid, slider-vänster = klocktid.
- **Verifierat live:** P3 HLS → seek 25 % → pill "−3 h 1 min", vänsterlabel
  "07:48" (klocktid). LIVE-etikett-klick → pill "LIVE".

### BUG B — slider-stabilitet + LIVE-avstånd (FIXAD)
- `touch-action: none` på `.dvr-bar` (saknades — Safari gest-konflikt var
  trolig huvudorsak till "fläckig" känsla).
- rAF-throttling av drag-paint (`paintThrottled`) — pointermove flödar på
  iOS snabbare än frames; utan throttling floodas paint.
- Robust drag-slut: `pointercancel` + `pointerleave`-säkerhetsnät (touch) +
  stuck-drag-watchdog (`_srStuckGuard`, force-release efter 3 s utan rörelse,
  cleansas vid render-byte och stopAndClosePlayer) — slidern kan aldrig
  "dö" längre.
- **Användarnotat (LIVE för nära tummen):** `.dvr-bar` har nu
  `padding-right: 14px` (thumben kan aldrig nå LIVE-zonen) +
  `.player-live-label` fick margin/padding (10 px sidopadding).
- **Verifierat live:** drag 50 % → currentTime 5440 = 0,5 × 10880, pill
  "−3 h 1 min", dragging-klass rensad. Computed `touch-action: none` ✅.

### BUG 1 — Inställningar: scroll funkar bara första gången (FIXAD, mekanism etablerad)
**Användarens lead var nyckeln:** "fungerar första gången efter PWA-öppning,
failar sedan varje gång" → touch-specifik, inte logik-specifik. Desktop-Edge
repro (programmatisk scroll) fungerade på ALLA öppningar — felet är i
touch-vägen.

Rotorsaker (etablerade via live-probing):
1. **BEKRÄFTAT:** `enableSwipeToClose` satt på HELA sheeten — vertikala
   touches NÅGONSTANS (inkl. rullningslistan) körde drag-logiken och satte
   `transform` på sheeten under scroll (finger-ned = d>0 = sheet drar). På
   iOS krockar det med native scroll. **Fix:** swipe-ytan är nu scoped till
   `.sheet-grab-zone` (grab-handtag + header-zon, `touch-action: none`);
   list-touches når aldrig swipe-logiken.
2. **BEKRÄFTAT (död kod):** sheetens ✕-knapp skapades men **aldrig appendad**
   — sheeten hade ingen synlig stängknapp (verifierat: `.sheet-close` saknades
   i DOM). Nu appendad i headern.
3. **BEKRÄFTAT (läckage):** `window.addEventListener('resize', syncBubble)`
   ackumulerades vid varje openSheet. Nu tas den bort i closeSheet.
4. **HYPOTES (iOS, otestad här):** body-overflow-växling + transform-under-
   scroll kan lämna iOS touch-scroll i låst läge efter första öppningen.
   Fix 1 täcker den troliga mekanismen (transform sätts inte längre vid
   list-scroll). iPhone-verifiering krävs.

**Verifierat live (Edge):** grab-zon finns, ✕-knapp i headern, scroll funkar
på 1:a och 2:a öppningen (500/600 px), stäng via ✕ och overlay-tap, body-
overflow återställs, inga JS-fel.

### BUG 2 — Nyhetslänkar öppnas inte (FIXAD, rotorsak etablerad)
**Rotorsak (verifierad med browser-perfekta iOS Safari-headers via curl):**
1. Ekot-flödets `<link>` är `/artikel/<id>` — SR:s egen site returnerar **404
   för ALLA id-URL:er** (SR migrerade till slug-URL:ar; flödet uppdaterades
   aldrig). Det är därför länkarna "inte öppnas korrekt" — de öppnar en
   SR 404-sida.
2. Fungerande URL:ar är `/artikel/<slug>` på **www**-host (non-www 403:ar).
3. Slug kan INTE slås upp cross-origin (sverigesradio.se skickar inga
   CORS-headers) — webbläsaren kan inte resa id→slug vid runtime.
4. Slug-gissning från titel matchar bara ~halva artiklarna (SR använder
   redaktionella slugs, t.ex. "Vill bygga stängsel runt Israels ambassad" →
   "stangsel-kring-israels-ambassad-utreds-i-stockholm") — och en fel slug
   404:ar precis som id-URL:en. **Slug-gissning är därför inte via-bar.**

**Fix:** läsarens "Läs hela artikeln"-länk pekar nu ALWAYS på SR:s söksida
för titeln (`www.sverigesradio.se/sok?query=<titel>` — verifierad 200,
artikeln är toppresultat). Aldrig den döda id-URL:en. Trade-off dokumenterad:
ett extra klick för användaren, men länken fungerar alltid.

**Verifierat live:** reader-länk = `sok?query=Miljödata tvingas betala…`,
inte `/artikel/<id>`.

### Deploy
- `npm run build` → dist/ → kopierad till root (GitHub Pages-flödet).
- Ny bundle: `app.4a874f05.js` + `styles.970c8cdb.css`, SW-cache
  `minradio-2a7b0c3b`. Fixarna verifierade i den serverade bundlen
  (grep: paintThrottled/stuckGuard/sheet-grab-zone/sok?query/touch-action).
- Nytt verktyg: `scripts/cdp-eval.mjs` (zero-dep CDP-klient för
  Edge-headless-verifiering — ersätter /tmp/ux-verify.js-mönstret).

### Kvar — **UPPDATERAD 2026-09-23**
- iPhone-verifiering av BUG A/B och BUG 1: BUG A/B fixade + verifierade i
  Edge 2026-09-22; BUG 1 fixad + verifierad. iPhone-känsla återstår enbart
  som del av allmän enhetsvalidering (se AKTIV ARBETSKÖ).
- Android Chrome-validering — fortfarande öppen.
- ~~Fas 4/5 (PLANNED) oförändrat~~ **DONE** — båda implementerade
  2026-09-23 (se ROADMAP-tabellen ovan).

---

## 2026-09-22 — iPhone-feedback på DVR-UX-revisionen (buggar att fixa nästa session)

**Användaren testade nya UX:n på riktig iPhone.** Funktionellt fungerar DVR
(seek + Till Direkt via LIVE-etiketten), men två UX-problem rapporterades:

### BUG A — Pillen ska visa minus-tid, inte klocktid (HIGH, ~~OPEN~~ **CLOSED 2026-09-22**)
- **Observation:** pillen visar klocktid (t.ex. "23:05") men klocktiden står
  redan nere till vänster vid slidern — pillen ska visa **minus-tiden**
  ("−46 min") eftersom det är den information användaren vill se i pillen.
- **FIXAD i fixpasset 2026-09-22** (se "FIXPASS"-posten nedan): pillen
  använder `dvrOffsetLabel()`, verifierat live i Edge 153. iPhone-känsla
  återstår enbart som del av enhetsvalideringen.

### BUG B — Live DVR-slider: tidigare instabilitet (HIGH, ~~OPEN~~ **CLOSED 2026-09-22**; separat från episodens dragbugg)
- **Observation:** slider-känslan är "fläckig" och känns inte stabil/smooth
  på iPhone (touch).
- **FIXAD i fixpasset 2026-09-22**: `touch-action: none` på DVR-baren +
  pointer-robusthet (pointercancel-säkerhet, drag-end-fallback). Verifierat
  live i Edge 153; regressionstester tillagda. Användaren har inte
  återrapporterat instabilitet efter fixen; om känslan åter uppstår på
  iPhone, utgå från hypoteslistan nedan.
- **Möjliga orsaker som utreddes (historik):**
  1. `pointerdown` → `setPointerCapture` kan krocka med Safari's touch-
     scroll/gester; prova `touch-action: none` på `.dvr-bar` (saknas idag —
     CSS har ingen touch-action-regel för DVR-baren).
  2. Seek committas först vid `pointerup` — under draget spelas fortfarande
     gamla positionen; känslan av "instabil" kan vara att fill/thumb hoppar
     tillbaka när `timeupdate`-paint krockar med drag-paint (dragging-guard
     finns men `upd()` kan köras mellan pointerdown och paint).
  3. `pointermove` utan throttling kan flöda paint på iOS.
  4. iOS Safari kan rapportera `pointerId` annorlunda; `releasePointerCapture`
     i try/catch finns men kolla att `pointerup` verkligen firear (annars
     fastnar dragging=true och slidern "dör").
- **Fix-riktning:** lägg `touch-action: none` på `.dvr-bar`, lägg till
  `pointercancel`-säkerhet + drag-end-fallback, överväg rAF-throttling av
  paint, och testa på riktig iPhone efter varje ändring.
- **Regressionsskydd:** 49/49 tester ska fortsätta passera; lägg gärna till
  ett test för touch-action-regeln.

### Nästa session — startpunkt (**HISTORISK — genomförd 2026-09-22**)
Planen nedan exekverades i fixpasset 2026-09-22 (BUG A + B + 1 + 2 fixade,
64/64 tester, live-verifierad i Edge 153). Bevarad som historik.
1. Läs denna post + "Fas 3 implementerad"-posten (nedan) för kontext.
2. Fixa BUG A (pill → minus-tid) — liten ändring i `renderPlayer` mode-pill.
3. Fixa BUG B (slider-stabilitet) — CSS `touch-action: none` + pointer-
   robusthet; validera på riktig iPhone efteråt.
4. Kör `node --test` (49/49), `node build.mjs`, kopiera dist → root, commit,
   push — samma deploy-flöde som tidigare.
5. Deploy-verifiering: riktig Edge via CDP (mönster i /tmp/ux-verify.js) +
   användarens iPhone.

---

## 2026-09-22 — DVR-UX reviderad (användarfeedback från riktig iPhone)

**Användare bekräftade:** DVR fungerar på iPhone (P2, "−46 min", AAC 192) —
men UX:n behövde förbättras: duplicerad "−46 min"-info, slider var bara
klickbar (inte dragbar), LIVE i två ställen + ful "Till Direkt"-knapp.

### Ny design (implementerad)
- **Klocktid i stället för duplicerad offset:** mode-pill visar nu KLOCKTID
  (svensk tid, HH:MM) för positionen man hör — t.ex. "23:05". Seekradens
  vänsterlabel visar samma klocktid (drag-förhandsvisning medan man drar).
  Relativ offset ("−46 min") används bara som fallback om klocktid inte kan
  beräknas. Ingen duplicering: pill = klocktid, seekrad-vänster = klocktid
  (samma information, en gång i pillen + en gång vid slidern där man pekar).
- **Riktig drag-slider:** pointer events (touch + mus) — dra för att
  förhandsvisa (fill + thumb följer fingret, vänsterlabel visar mål-klocktid
  live), släpp för att committa seeket. Ingen seek-storm under draget.
  Thumb-knapp (14 px, accentfärg) som växer vid drag.
- **Klickbar LIVE-etiket ersätter Till Direkt-knappen:** seekradens högersida
  visar "LIVE" — klick → tillbaka till live-kanten. När man redan är live
  dimmas den (grå) men är fortfarande klickbar. Ingen separat knapp, ingen
  duplicerad LIVE-state.
- **Live-läge ser nu rent ut:** pill "LIVE", fill 100 %, thumb vid kanten,
  LIVE-etikett dimmad — inga knappar som skriker.

### Klocktidens sanningskälla
Live-kanten ≈ nu. Position p i fönstret mappas till `now − (seekableEnd − p)`
— korrekt även när fönstret rullar. Formateras med `toLocaleTimeString
('sv-SE')` → svensk tidszon.

### Verifierat live på riktig Edge 153 (app.c7d189bd.js)
- Live: pill "01:12" (klocktid), fill 99,9 %, thumb vid kanten ✅
- Drag 80 % → 30 %: fill/thumb följde (30 %), vänsterlabel visade
  mål-klocktid "23:05" under draget ✅
- Efter släpp: pill "23:05", seek committad, uppspelning fortsatte ✅
- Klick på LIVE-etiketten: fill 100 %, pill "LIVE", etiketten dimmad
  (at-live) ✅
- 49/49 tester passerar ✅

### Kvar — **UPPDATERAD 2026-09-23: verifierad**
- iPhone-verifiering av nya UX:n: genomförd via användarskärmdump
  2026-09-22 (DVR-rad + knappar syns och fungerar).

---

## 2026-09-22 — FIX: DVR-raden dök inte upp på iPhone (render-trigger)

**Användarobservation (riktig iPhone, skärmdump):** P4 Göteborg spelade via
HLS (badge "AAC 192 · buffrar") men ingen DVR-rad syntes.

### Rotorsak (etablerad, inte gissad)
`updateSeekableState()` uppdaterade state men **anropade aldrig
`renderPlayer()`**. DVR-raden byggs en gång per render — och på native HLS
(iPhone Safari) är `seekable` **tom när uppspelningen startar** och växer
först senare. Vid den initiala renderen var `dvrAvailable` false → raden
byggdes aldrig → när seekable senare växte fanns ingen render som visade
den. På desktop Edge i Fas 3-testet syntes raden eftersom testet interagerade
(seek/klick) som triggade renders — därför upptäcktes det inte där.

### Fix (minimal)
`updateSeekableState()` spårar nu `prevDvr`/`prevAtLive` och anropar
`renderPlayer()` **endast när `dvrAvailable` eller `atLiveEdge` flippar** —
inte vid varje timeupdate (DVR-barens egen updater hanterar kontinuerlig
position). Kontraktet "renderPlayer äger presentationen" är nu komplett
även för asynkron seekable-tillväxt.

### Verifiering
- 49/49 tester passerar (oförändrat beteende i övrigt)
- Riktig Edge 153 med ny build (app.f16d1ae6.js): P4 HLS → DVR-rad + Till
  Direkt syns, seekable 181 min, LIVE-pill ✅
- **iPhone är fortfarande ej verifierat** — men flip-mekanismen täcker nu
  exakt det iPhone-scenario som observerades (seekable tom vid start →
  växer senare → render triggas). Användaren ombeds testa igen på iPhone.

---

## ROADMAP — projektstatus och framtida faser (2026-09-22)

**Statusöversikt vid 2026-09-23 (historisk; AKTIV ARBETSKÖ högst upp är
aktuell status):**

| Fas | Status |
|---|---|
| Fas 1 — Foundation (descriptors, CAPS, livscykel-fix) | **COMPLETE** |
| Fas 2A — HLS playback-engine | **COMPLETE** |
| Fas 2B — Validering på riktiga webbläsare | **COMPLETE ENOUGH TO PROCEED** |
| Fas 3 — DVR-UI | **COMPLETE** (se nedan; verifierad på riktig Edge) |
| Fas 4 — Expanderbar/rich player | **COMPLETE** (2026-09-23: redesign + gester + låt/artist/artwork + fallback — se poster nedan; status uppdaterad 2026-09-23) |
| Fas 5 — Context cards: Tablå & podcast-avsnitt | **COMPLETE** (2026-09-23: långtryckskort implementerade; tablåkortet visar igår+idag; status uppdaterad 2026-09-23) |
| Validering på riktig iPhone Safari + Android Chrome | **PARTIAL** (iPhone: DVR/±15 s/gester/kort verifierade; episodmetadata/seek-drag + bakgrund/låsskärm öppna; Android ej validerad) |
| Bug backlog (Inställningar-krasch, nyhetslänkar) | **CLOSED** (båda fixade + verifierade 2026-09-22; status uppdaterad 2026-09-23) |

**Fas 2B-nyckelbevis (bevarat):** riktig Edge 153 (riktig Chromium, CDP-driven
mot deployad GitHub Pages — ej Electron/VS Code-webview): seekable 0 → 10 880 s
(≈181 min / 3,02 h), currentTime ≈ 10 868 vid live-kanten, 5-min-bakåtseek
lyckades med uppspelning aktiv; P1 HLS-192 AAC 192, P2 Musik FLAC först,
P3 HLS-320 AAC 320, P2 (163) HLS-192 AAC 192. Firefox 155: HLS korrekt
filtrerad, MP3 96-fallback, `hlsLoaded: false`, livscykel OK, inga HLS-fel
exponeras. `backBufferLength: 90` / `maxBufferLength: 30` räckte för den
testade bakåtseeken — **ändra inte dessa värden** bara för att SR:s playlist
innehåller ~3 timmar.

**Plattformsstatus (uppdaterad 2026-09-23):** iPhone Safari/PWA har
användarverifiering av DVR/±15 s och centrala gester, men episod-seek-drag,
episodmetadata och ljudets bakgrund/låsskärmslivscykel är fortfarande öppna.
Android Chrome/PWA är ännu inte validerad. HLS/DVR-stöd ska inte kallas
fullständigt plattformsverifierat förrän dessa riktiga enhetsflöden testats.

### Fas 3 — DVR-UI (status: COMPLETE; iPhone delvis verifierad 2026-09-22/23)
Implementerad och verifierad 2026-09-22 (se detaljerad post nedan): mode-pill
med relativ offset, DVR-seekrad mappad till aktuell seekable-range, "Till
Direkt", transportoberoende (läser Phase 2A-state), P2 FLAC aldrig automatiskt
ersatt. iPhone DVR/±15 s/gester har senare verifierats via användartest och
skärmdumpar; Android Chrome återstår. Separata öppna episode-seek- och
metadatafel listas i den aktuella arbetskön.

### Fas 4 — Expanderbar/rich player (status: COMPLETE — implementerad 2026-09-23)
Ursprunglig plan genomförd och därefter redesignad efter användarfeedback.
- Chevron-knapp (ingen one-click-expansion), panel expanderar UPPÅT med
  fingerföljande höjd, fälls via svep ned på grab-zon.
- Visar nu: aktuell låt + artist (live via rightnow; episoder via ondemand-
  tracks), artwork (iTunes), Pågår nu-programnamn som undertitel, fallback
  med kanalomslag när ingen låt spelas.
- Minimera till mini-bar (svep ned), tap återställer.
- Detaljerade poster: "Fas 4 redesign" (natt), "Spelar-gester" (natt 2),
  "Aktuell låt + artist + artwork" (natt 3), "Nyheter-logik korrigerad…"
  (2026-09-23) — alla nedan.

### Fas 5 — Context cards: Tablå & podcast-avsnitt (status: COMPLETE — implementerad 2026-09-23)
Långtryck på kanal/podd öppnar context card. Tablåkortet hämtar IGÅR + IDAG
(fetchScheduleDay, dagdividerare, auto-scroll till pågående program) och
hela raden är klickbar; igårens program spelbara via episodes/get. Poddkort
listar avsnitt (episodes/index page 1+2). Detaljer: poster 2026-09-23 nedan.

**Kanaler — långtryck öppnar Tablå-kort:**
1. Långtryck på en vald kanal öppnar ett kompakt informations/åtgärds-kort
   med relevant programschema (tablå).
2. Kortet visar tillgängliga/relevanta program från schemat.
3. Användaren kan välja ett program direkt från kortet.
4. Valda program spelas när uppspelning är tillgänglig.

Kortet ska tydligt skilja på: pågående/live-program, program som är
uppspelningsbara, och program som inte är uppspelningsbara (om tillämpligt).
Anta INTE att varje program i en tablå är uppspelningsbart — kortet ska
använda faktisk tillgänglighetsinformation från appens datakälla.

**Poddar — långtryck öppnar avsnittskort:**
1. Långtryck på en vald podd öppnar ett kompakt kort med tillgängliga
   avsnitt.
2. Användaren ser avsnitten och kan välja valigt uppspelningsbart avsnitt.
3. Uppspelning startar direkt från kortet.

**UX-intent:** ett snabbt kontextuellt sätt att bläddra i innehåll utan att
lämna huvudkanal/podd-val-upplevelsen.

### Validering på riktig enhet (status: PARTIAL)
- iPhone Safari + installerad PWA: DVR/±15 s, centrala gester, kort,
  knappplacering och zoom har verifierats via användartest/skärmdumpar.
  Kvar: episodmetadata/seek-drag samt bakgrundsljud och låsskärmslivscykel.
- Android Chrome + installerad PWA: hls.js, DVR, bakgrundsljud, låsskärm,
  kanalbyte och fallback är ännu inte validerade.
- DVR-UI:n är transportoberoende (läser seekable-state), men faktisk
  plattformsvalidering krävs innan iPhone/Android-stödet förklaras komplett.

### BUG BACKLOG (status: CLOSED — båda fixade 2026-09-22, status uppdaterad 2026-09-23)

**BUG 1 — Inställningssidan kraschar vid scroll till kanal/podd-val**
- Severity: HIGH · Status: **CLOSED (FIXAD + verifierad)**
- Rotorsak (etablerad i fixpasset 2026-09-22): swipe-to-close var kopplad till
  HELA sheeten — vertikala touchrörelser var som helst (inkl. på
  scroll-listan) körde drag-logiken och satte transform på sheeten under
  scroll, vilket på iOS strider mot native scroll och lämnade sheeten
  oscrollbar. Fix: swipe-ytan avgränsad till grab-hantaget + headern.
- Verifierat live (se BUG 1-posten nedan).

**BUG 2 — Nyhetslänkar (URL) öppnas inte korrekt**
- Severity: HIGH · Status: **CLOSED (FIXAD + verifierad)**
- Rotorsak (etablerad i fixpasset 2026-09-22): flödets /artikel/<id>-URL:er
  är DÖDA (SR 404:ar dem). Fix: slug-härledda länkar / SR-sökning, aldrig
  id-URL. Verifierat live (se BUG 2-posten nedan).

### Rekommenderad arbetsordning (uppdaterad 2026-09-23)
1. **PWA-ljudlivscykel/låsskärm — samla evidens nu:** hämta iPhone-
  diagnostik efter den dokumenterade reproduktionssekvensen. Ändra ingen kod
  förrän loggen skiljer dokument-/session-/iOS-livscykelhypoteserna åt. Detta
  kan göras parallellt med följande isolerade UI-arbete.
2. **Episodens touch-seek:** tydlig användarrapport och avgränsad yta.
  Jämför `.seek-bar` med `.dvr-bar`, implementera drag + synlig thumb/bredare
  hit area utan att fånga scrollgester, verifiera på riktig iPhone.
3. **Episodmetadata-panelens stale UI:** headless production-UI-symptom
  reproducerat 6/6, men faktisk ljud/timeupdate och intern state-vs-repaint-
  rotorsak ej bevisad. Reproducera med fungerande media eller på iPhone;
  skilj track-state från repaint innan ändring.
4. **PWA-ljudlivscykel — rotorsaksfix:** efter granskning av loggen, välj
  minsta korrigering och testa upprepad start/lås/återöppning på iPhone.
  Håll detta separat från episodmetadata.
5. **Enhetsvalidering:** komplettera iPhone-flöden och kör Android Chrome /
  installerad PWA-smoke-test för HLS, DVR, kanalbyte, fallback och bakgrund.
6. **E1 ljudkvalitet:** gör discovery och besluta policy innan någon
  uppspelningsväg byts; testa fallback och stabilitet på riktiga enheter.
7. **E3 nyheter/play-pill:** endpoint-/trafikdiscovery först, därefter
  produktbeslut om spelbara objekt.
8. **E4 info-vy:** omarbeta hjälpinnehållet och placera INFO på startsidan.
9. **E2 Spotify/YouTube:** sist; valfri bekvämlighet och delvis beroende av
  tillförlitlig låtmetadata. Använd Spotify-ID där det finns och var tydlig
  med att textbaserade sökningar inte garanterar exakt matchning.

De två nya spelarproblemen ska hanteras före större ljudförbättringar; samla
samtidigt PWA-diag-data efter den dokumenterade reproduktionen. Håll
diagnostik, implementation och iPhone/Android-verifiering som separata steg;
enhetstest eller headless DOM-test ensamt räcker inte för att markera dessa
problem lösta. BUG 1 och BUG 2 är stängda och ska inte återöppnas utan ny
reproduktion. Denna sektion är den enda aktuella arbetsordningen; numrerade
faser och checklistor i daterade historikposter beskriver status vid den
tidpunkten.

---

## 2026-09-22 — Fas 3 implementerad: DVR-UI (transportoberoende)

### Implementerat
- **Mode-pill visar tidsposition:** `LIVE` vid live-kanten, annars relativ
  offset ("−12 min", "−1 h 5 min") via `dvrOffsetLabel()`. Rounding enligt
  spec: < 60 s bakom = LIVE (användarvänlig "effectively live"-regel),
  minuter nedrundade, timmar + minuter över en timme. Pillen får accent-
  toning när bakom (`.player-mode.behind`) — inte färg-enbart (texten ändras).
- **DVR-seekrad** (`.dvr-row`): visas ENDAST när `cur.dvrAvailable === true`
  och `kind === 'live'`. Mappar seek-baren till den AKTUELLA seekable-
  range:n (`seekableStart`/`seekableEnd`) — aldrig hårdkodad 3 h. Samma
  visuella språk som episode-seekraden; höger sida har "Till Direkt"-
  knappen i stället för duration.
- **"Till Direkt"** (`seekToLive()`): seek till AKTUELLT `seekableEnd`
  (rullande fönster), ingen omstart av ström, inget nytt HLS-session,
  paus/spelar-state bevaras. UI återgår till LIVE när kanten nås.
- **Seek-mappning** (`seekToWindowFraction()`): klick/keyboard (pil-tangenter,
  shift = 10 % steg) → fraktion av aktuell range, clampad säkert, ingen
  NaN/Infinity. Paus/spelar-state orörd — ingen reload, ingen kandidatbyte.
- **Tillgänglighet:** seek-bar `role="slider"` med aria-label
  "Spola i direktinspelningen" + aria-valuenow; "Till Direkt" har aria-label;
  mode-pill `aria-live="polite"`; tangentbord stöds på desktop.

### Arkitekturbeslut
- **Konsumerar Phase 2A-state rakt av** (`dvrAvailable`, `seekableStart/End`,
  `distanceFromLiveEdge`, `atLiveEdge`) — inget nytt DVR-state-model, ingen
  inspectering av HLS/hls.js/URL:er i UI:t. Transportoberoende: samma UI
  fungerar för framtida native-Safari-DVR (läser samma state).
- **Etikett-tröskel vs mekanisk tolerans:** `atLiveEdge`-toleransen är 10 s
  (mekanisk), medan etiketten visar LIVE under 60 s bakom (specens
  "effectively live"-regel). Dokumenterat i koden.
- **P2 FLAC skyddad:** ingen automatisk FLAC→HLS-switch; DVR-raden visas
  bara när den AKTUELLA strömmen har seekable-state.

### Verifierat live på riktig Edge 153 (app.3a8a811f.js)
- P3 HLS: DVR-rad + "Till Direkt" visas, pill "LIVE" ✅
- Seek bakåt via baren (25 %) → pill "−2 h 16 min", currentTime 2723 s,
  uppspelning fortsätter (paus-state orörd) ✅
- "Till Direkt" → currentTime = seekableEnd (10892.8), pill "LIVE",
  `atLiveEdge: true` ✅
- P2 Musik FLAC: **ingen DVR-rad, ingen Till Direkt** — normal spelare ✅
- Rullande fönster: seekableEnd flyttade sig 10880→10892.8 under testet och
  UI följde ✅

### Tester
- 49/49 passerar (34 tidigare + 15 nya DVR-tester): offset-formatering (6),
  seek-mappning (5: aktuell range, 181-min-fönstret, clamp, ogiltiga värden,
  rullande Till Direkt-mål), DVR-gating (4: ingen DVR, bakom live, podd,
  fallback tar bort DVR).

### Begränsningar
- iPhone Safari / Android Chrome: NOT TESTED (ingen enhet) — UI:t är
  transportoberoende och läser samma state, men ej validerat där.
- Bakgrundsljud: NOT TESTED.

---

## 2026-09-22 — Fas 2B: validering på riktiga webbläsare (rapport)

**Genombrott: SR:s ~3-h-DVR-fönster är NU OBSERVERAT i en riktig Chromium-
webbläsare.** Riktig Microsoft Edge 153 (headless, ej Electron/VS Code-webview)
mot deployad GitHub Pages-build:

### Edge 153 (riktig Chromium) — HLS FUNGERAR
- **P3:** HLS via hls.js 1.7.3, badge "AAC 320", spelar ✅
- **P1:** HLS, badge "AAC 192", spelar ✅
- **P2 (163):** HLS, badge "AAC 192", spelar ✅
- **P2 Musik:** **FLAC först** (badge "FLAC") — skyddat ✅
- **SEEKABLE = 0 → 10880 s = 181 min ≈ 3,02 h** — hela SR:s rullande fönster
  exponeras av `audio.seekable` i en MSE-kapabel webbläsare ✅
- **BAKÅTSEEK 5 MIN VERIFIERAD:** seek till liveEdge−300 s → currentTime
  10586→10588 (avancerar), `paused: false` — uppspelning fortsätter från det
  förflutna ✅
- Kanalbyte, svep-stäng → ny kanal: allt OK, livscykel intakt ✅
- Buffring: backBufferLength 90/maxBufferLength 30 räckte — seek 5 min bak
  fungerade utan omkonfiguration (segment hämtas on-demand) ✅

### Firefox 155 (riktig Firefox, via Playwright)
- **HLS filtreras bort som designat:** badge "MP3 96", `hlsLoaded: false` ✅
- Spelar, livscykel OK, inga HLS-fel exponeras ✅
- Seekable-proben: `dvrAvailable: false` (direct har inget fönster) ✅

### Electron/VS Code-webview (SEPARAT från riktiga resultat — som alltid)
- MSE-quirken (mediaSourceRequiresReset) → HLS-fallback till MP3 är den enda
  spelbara vägen där. Bevisar endast fallback-kedjan, inte Chrome-kompatibilitet.

### Acceptansmatris (ögonblicksbild vid Fas 2B-testet; aktuell status står ovan)

| Platform | HLS-metod | HLS-uppspelning | Seekable | Bakåtseek | Bakgrundsljud | Not |
|---|---|---|---|---|---|---|
| iPhone Safari | native | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | ingen enhet tillgänglig |
| Android Chrome | hls.js | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | ingen enhet tillgänglig |
| Chrome desktop | hls.js | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | ej installerad |
| **Edge desktop** | **hls.js** | **JA** | **JA — 181 min** | **JA — 5 min** | NOT TESTED | riktig Edge 153 headless |
| Firefox | fallback | N/A | N/A | N/A | NOT TESTED | MP3-fallback bekräftad |

### Slutsats
- Fas 2A-implementeringen ska förbli oförändrad — inga fel krävde korrigering.
- **Tillräckligt underlag för DVR-UI på Chromium-vägen:** seekable-mekanismen
  är bevisad (181-min fönster + lyckad 5-min-bakåtseek med fortsatt uppspelning).
- Safari/iOS och Android är fortfarande otestade — DVR-UI bör byggas
  transport-oberoende (läser bara seekable-state) och valideras på riktig
  iPhone/Android i nästa steg.

---

## 2026-09-21 — Fas 2A implementerad: HLS playback-engine (utan DVR-UI)

### Implementerat i `public/app.js`
- **Stale-session-skydd:** `hlsSession`-token ökas vid varje playback-ändring;
  HLS-eventhandlers fångar sin token vid attach och ignorerar events från
  ersatta sessioner (P1-HLS som laddar när användaren redan valt P3 får
  inte röra P3:s state eller avancera P3:s kandidater).
- **SR-ladder-mappning:** `SR_HLS_LADDER` + `nominalKbpsFor()` — verifierad
  uppslagning (34000→32, 136000→128, 204000→192, 340000→320), INTE division
  med 1000 (340000 bps = "320 kbps"-rendition pga container-overhead).
  LEVEL_SWITCHED mappar genom tabellen.
- **Seekable-state (engine only):** `updateSeekableState()` läser
  `audio.seekable` vid timeupdate för live-HLS och skriver till
  `state.current`: `dvrAvailable` (tröskel `DVR_MIN_WINDOW_S = 60`),
  `seekableStart/End/Duration`, `currentTime`, `distanceFromLiveEdge`,
  `atLiveEdge` (tolerans 10 s). Debug-probe: `window.__srSeekable()`.
  Ingen DVR-UI — nästa fas bygger den på denna state.
- **Konservativ buffring:** `backBufferLength: 90` (sekunder bakom
  playhead), `maxBufferLength: 30` — INTE 3 timmar. SR:s rullande playlist
  är DVR-sanningskällan; hls.js hämtar äldre segment vid seek.

### Verifierat live (app.f5145488.js, Chromium/Electron-webview)
- hls.js lazy-loadas först när HLS ska spelas (1.7.3) ✅
- HLS startar: badge "AAC 192 · buffrar" syns under laddning ✅
- **Fallback fungerar som designad:** denna webview har den dokumenterade
  MSE-quirken (mediaSourceRequiresReset) → fatal → hlsDetach →
  advanceCandidate → MP3 96 spelar. Badgen följer korrekt.
- Seekable-proben rapporterar korrekt `dvrAvailable: false` på MP3-fallback
  (direct har inget DVR-fönster) ✅
- P2 Musik: **FLAC spelas fortfarande först** (badge "FLAC", LIVE) ✅
- Svep-stäng → ny kanal: spelaren synlig (Fas 1a intakt) ✅

### Tester
- 34/34 passerar (10 favorites + 24 streams). Nya: stale-session-guard (2),
  seekable-state (6: fullt fönster, 10-min-bakåt, under-tröskel, tom,
  null, exakt-tröskel).

### Ej verifierat på riktig hårdvara (ärlig status)
- **Ingen riktig iPhone/Android/desktop-Chrome/Firefox-test har gjorts** —
  endast Electron/VS Code-webview, som uttryckligen INTE är bevis för
  vanlig Chrome. HLS-uppspelning i riktig Chrome och native-HLS i Safari
  är därför **ej bekräftad**; webview-quirken gör att HLS-fallbacken är
  den enda vägen som spelar här.
- Seekable-fönstret (~3 h) är ännu inte observerat i en webbläsare som
  klarar MSE — nästa fas bör börja med den verifieringen.

---

## 2026-09-21 — Fas 1a + Fas 1 implementerade (godkända)

### Fas 1a — Livscykel-fix (buggen "stängd spelare kommer inte tillbaka")
- `renderPlayer()` nollställer nu `$player.style.transform = ''` vid varje
  render — kontraktet "renderPlayer äger ALLT presentations-state" är
  genomfört. Svep-stängning lämnar inte längre spelaren osynlig under
  skärmen.
- **Alla 5 övergångar verifierade live på GitHub Pages** (synlig + på
  skärmen + rätt titel): kanal→✕→kanal ✅, kanal→svep→kanal ✅,
  kanal→svep→podd ✅, podd→svep→kanal ✅, podd→✕→podd ✅.

### Fas 1 — Stream descriptors + CAPS + resolveStreams
- `STREAM_TABLE` (statisk, Phase 1: endast FLAC-posten för P2 Musik 2562),
  `CAPS` (isIOS/isSafari/isFirefox/canPlayAacDirect/canPlayFlac; HLS-flaggor
  definierade men false till fas 2), `resolveStreams(channel)` som ger
  descriptor-objekt `{url, codec, bitrate, transport, dvr, priority}`.
- Kandidatordningen är **identisk** med den gamla `liveCandidates` —
  skyddad av 8 nya enhetstester (`tests/streams.test.mjs`): P2 Musik
  Chromium = FLAC→MP3; Safari = FLAC→AAC320→MP3; P1 = MP3 (Chromium) /
  AAC320→MP3 (Safari).
- `playTrack`/`advanceCandidate` bär descriptor-fält (codec/bitrate/
  transport/dvr) till `state.current` — badgen läser fakta i stället för
  URL-gissning.
- **Två pills** enligt godkänd Bilaga A: `.player-quality` (FLAC / AAC 320 /
  MP3 96 — ärlig bitrate, FLAC utan siffra) + `.player-mode` (LIVE; DVR-
  tillstånd kommer i fas 3). icy-br HEAD bekräftar bitrate för direct-AAC.
- **P2 FLAC skyddat:** verifierat live — P2 Musik spelar FLAC först
  (badge "FLAC", paus/återupptagning OK), ingen nedgradering.
- Tester: 18/18 passerar (10 gamla + 8 nya).

---

## 2026-09-21 — KOMPATIBILITETSMATRIS: strömkvalitet över hela PWA-plattforms-matrisen

**Princip:** "Använd den högsta ljudkvalitet som aktuell plattform/webbläsare
kan spela pålitligt, med behållna fallbacks." Ingen plattform ska gå sönder
för att en annan stödjer mer.

### Nyckelfynd från SR:s HLS (curl-verifierat 2026-09-21)

- **DVR-fönstret är ~3 timmar!** Varianter-playlistor innehåller 1700 segment
  × 6,4 s = 10 880 s ≈ 3,02 h rullande fönster (inga ENDLIST/PLAYLIST-TYPE =
  sliding live). Detta gäller alla kanaler/varianter (p1_128, p2_320, p3_320).
- **Kvalitetsladder per kanal (AAC-LC, mp4a.40.2):**
  - P1 (132): 32 / 128 / 192 kbps
  - P2 (163): 32 / 128 / 192 kbps
  - P3 (164): 32 / 128 / **320 kbps**
  - P4 Göteborg (212): 32 / 128 / 192 kbps
  - P2 Musik (2562): 32 / 128 / **320 kbps**
- **CORS:** ljud1-cdn + ljud2-cdn + roder.sr.se (content steering) alla
  `access-control-allow-origin: *` — hls.js fungerar från GitHub Pages.
- **Dubbla CDN:** LJUD1 (ljud1-cdn) + LJUD2 (ljud2-cdn) via content steering
  (`roder.sr.se/hls/{kanal}?cc=XX`, PATHWAY-PRIORITY LJUD1→LJUD2).
- **Segment:** MPEG-TS (`video/MP2T`), 6,4 s, AAC-LC i TS.

### Browser-tester (Chromium 148/Electron — VS Code-webview)

- **Native HLS i `<audio>`:** `canPlayType` säger "true" men **spelar inte** —
  loadedmetadata@2.3s → error. Chromium ljuger i canPlayType för m3u8.
- **hls.js 1.7.3:** manifest parsas, buffer appendas, **seekable = [0, 10880]**
  — hela 3-h-fönstret exponeras! Seek 10 min bak fungerar (ct=10280 efter seek
  till -600s). I den här Electron-webviewen uppstår `mediaSourceRequiresReset`-
  fel (MSE-lifecycle-quirk i VS Code-webview, ej representativt för riktig
  Chrome) — men pipeline och DVR-seek fungerar ändå delvis.
- **Slutsats:** hls.js-arkitekturen är via-bar för DVR; kräver riktig
  Chrome/Safari-test innan implementering.

### Kompatibilitetsmatris (snapshot 2026-09-21; plattformsstatus uppdaterad i senare poster)

| Kapabilitet | iOS Safari/PWA | iPadOS Safari/PWA | Android Chrome/PWA | Win Chrome | Win Edge | Win Firefox | macOS Safari | macOS Chrome | Linux Chrome | Linux Firefox |
|---|---|---|---|---|---|---|---|---|---|---|
| FLAC (Ogg) decode | ✅ (11.1+) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| FLAC via `<audio>` direkt | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| AAC-LC ADTS via `<audio>` | ✅ nativt | ✅ nativt | ❌ hänger sig | ❌ hänger sig | ❌ hänger sig | ⚠️ varierar | ✅ nativt | ❌ hänger sig | ❌ hänger sig | ⚠️ varierar |
| MP3 via `<audio>` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| HLS nativt (m3u8 i media-el) | ✅ nativt | ✅ nativt | ❌ | ❌ | ❌ | ❌ | ✅ nativt | ❌ | ❌ | ❌ |
| HLS via hls.js (MSE) | ⚠️ iOS 17.1+ ManagedMSE, annars begränsat | ⚠️ samma | ✅ | ✅ | ✅ | ⚠️ FF MSE ok men TS-i-MSE varierar | ⚠️ (native bättre) | ✅ | ✅ | ⚠️ |
| HLS live-uppspelning | ✅ nativt | ✅ nativt | ✅ via hls.js | ✅ via hls.js | ✅ via hls.js | ⚠️ | ✅ nativt | ✅ via hls.js | ✅ via hls.js | ⚠️ |
| HLS live seek/DVR (3 h) | ✅ nativt (seekable) | ✅ nativt | ✅ hls.js (verifierat seekable 0–10880) | ✅ hls.js | ✅ hls.js | ⚠️ | ✅ nativt | ✅ hls.js | ✅ hls.js | ⚠️ |
| ~3 h rewind | ✅ (nativt DVR) | ✅ | ✅ (hls.js + backBufferLength) | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ⚠️ |
| MSE-stöd | ❌ (ingen MSE i Safari för audio-only; ManagedMSE iOS 17.1+ video) | ❌/⚠️ | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | ✅ | ✅ |
| hls.js viabilitet | ⚠️ (native HLS bättre) | ⚠️ | ✅ | ✅ | ✅ | ⚠️ | ⚠️ | ✅ | ✅ | ⚠️ |
| Bakgrundsljud (PWA) | ✅ (media session) | ✅ | ✅ (media session + foreground service) | ✅ (flik aktiv) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Låsskärmskontroller | ✅ MediaSession API | ✅ | ✅ | ✅ (OS-beroende) | ✅ | ⚠️ | ✅ | ✅ | ⚠️ (DE-beroende) | ⚠️ |
| Installerad PWA + ljud | ✅ hemskärms-PWA spelar i bakgrund | ✅ | ✅ (WebAPK) | ✅ | ✅ | ⚠️ (FF ej full PWA) | ✅ | ✅ | ✅ | ⚠️ |

**Viktiga distinktioner (per krav):**
1. "Kan avkoda codec" ≠ "kan spela SR:s ström": Chromium kan "avkoda AAC" men
   SR:s rå-ADTS-ström hänger sig tyst (verifierat 3 ggr). Safari spelar ADTS.
2. "Spela ström" ≠ "via arkitektur": Chromium spelar inte HLS nativt trots
   canPlayType=true; via hls.js/MSE fungerar det (med DVR!).
3. "PWA-beteende vid installering/bakgrund": iOS PWA spelar ljud i bakgrund
   med MediaSession; Android WebAPK likaså; desktop = flik-musik.

### Rekommenderad arkitektur (progressiv förstärkning, hela matrisen)

1. **iOS/iPadOS Safari (primärt mål):** native HLS i `<audio>` — Safari spelar
   m3u8 nativt inkl. DVR-seek (seekable exponeras). Bästa kvalitet: HLS 320
   (P3/P2 Musik) resp 192 (P1/P2/P4). Ingen hls.js behövs. AAC-ADTS direkt
   fungerar också men HLS ger DVR + adaptivt.
2. **Android Chrome + desktop Chromium (Chrome/Edge):** hls.js + MSE.
   Kvalitet: samma HLS-ladder, adaptiv eller låst till högsta. DVR via
   seekable. hls.js ~100 KB gz, lazy-loadas bara när spelaren används.
3. **Firefox (Win/Linux):** MSE finns men TS-i-MSE är opålitligt → behåll
   MP3-96 som fallback (nuvarande beteende). Test krävs; hls.js kan funka.
4. **P2 Musik FLAC:** behåll som kandidat 1 på alla plattformar (Ogg-FLAC
   spelar överallt enligt matrisen) — men HLS 320 är nu ett dokumenterat,
   stabilt alternativ med DVR som FLAC saknar.
5. **Fallback-kedjan (nuvarande resolver) är fortfarande ryggraden:** varje
   plattform faller automatiskt till nästa kandidat som fungerar.

### 3-timmars rewind — plattformsoberoende bedömning

- **Kan implementeras konsekvent på:** iOS/iPadOS (native HLS), Android
  Chrome, Windows/macOS/Linux Chrome+Edge (hls.js). Det är majoriteten av
  matrisen.
- **Ej garanterat:** Firefox (TS-i-MSE opålitligt), äldre iOS (<17.1 har
  begränsad MSE men native HLS täcker DVR ändå).
- **Bästa korsplattforms-arkitektur:** HLS överallt där det fungerar (native
  på Safari, hls.js på Chromium-baserade), MP3-fallback på Firefox tills
  testat. DVR-UI (spola bakåt i direkt) aktiveras bara när
  `audio.seekable` visar ett fönster > 0.

### Kvar att testa på riktig hårdvara — **ögonblicksbild 2026-09-23, se senare evidens ovan/nedan**
- iPhone: native HLS + DVR-seek **DONE** (användarskärdump 2026-09-22);
  bakgrund/PWA-ljudlivscykel **OPEN** (diagnostik deployad).
- Android: hls.js + DVR + bakgrund — **OPEN**.
- Firefox desktop: TS-i-MSE — **OPEN** (låg prioritet; MP3-fallback fungerar).
- (Electron-webviewen här är inte representativ; dess MSE-quirk dokumenterad
  ovan men påverkar bara VS Code-förhandsvisning)

---

## 2026-09-21 — Öppna punkter: genomförda (buffring, spelare, sheet, ikonfråga)

### 1. Buffringsindikator (implementerat)
- Badgen i spelaren visar "MP3 · buffrar" (pulsande animation) medan ljudet
  laddar eller re-buffrar (`waiting`/`stalled`), och återgår till vanligt
  format ("MP3") när ljudet flyter (`playing`). Noll extra plats — samma pill.
- `prefers-reduced-motion` respekterad (ingen puls).
- Verifierat live: "MP3 · buffrar" under laddning → "MP3" vid uppspelning.

### 2. Spelaren: svep-ned-stäng + tydligare kryss (implementerat)
- Svep nedåt på spelaren stoppar ljudet och stänger den (samma mönster som
  Inställningar-sheeten, via `enableSwipeToClose` axis 'y'). Verifierat live.
- Stäng-krysset är nu en SVG-ikon (skarp vid alla skalor) i stället för
  text-tecknet ✕.

### 3. Inställningar-sheeten: scroll bleed-through (fixat)
- `overscroll-behavior: contain` på `.sheet` + `body.overflow=hidden` när
  sheeten öppnas, återställt vid stängning (även via Spara och svep).
- Verifierat live: sheet scrollar internt, sidan bakom står still, overflow
  återställs efter stängning.

### 4. P2 Musik-ikon (utrett — ingen distinkt ikon finns)
- SR:s API har separata bildfiler för P2 (163: `684f7bac…`) och P2 Musik
  (2562: `19ccfced…`), men **båda visar samma orangea "P2"-logo** — SR använder
  samma design för båda kanalerna. Ingen "P2 Musik"-specifik logo finns i
  API, CDN eller på sverigesradio.se (kanaler-sidan visar programbilder, inte
  kanallogotyper; logotyp-sidan på om.sr.se 404:ar).
- Appen visar alltså SR:s officiella ikoner korrekt. Om man vill skilja dem
  åt visuellt krävs en egen påhittad ikon — inte gjort (behåller SR:s look).

---

## 2026-09-21 — VIKTIGT: FLAC-mappningen var fel kanal (korrigerat)

- **Fynd:** `edge1.sr.se/p2-flac` tillhör **P2 Musik (id 2562)**, inte P2
  (id 163). Bevis: SR:s egna HLS-manifest — `163.hls` listar endast
  `p2sm/*`-varianter, `2562.hls` listar endast `p2/*`-varianter. Edge-slug-
  familjen "p2" = P2 Musik. Ingen `p2sm-flac` finns (edge1/ljud1/ljud2: 404).
- **Konsekvens innan fixen:** när man tryckte på P2 (163) spelades P2 Musiks
  FLAC-ström — fel kanalinnehåll utanför simucast-tider (t.ex. 06:00–12:30 när
  P2 sänder finska/samiska program men P2 Musik sänder klassiskt).
- **Fix:** FLAC-kandidaten flyttad till 2562. Nu: P2 Musik → FLAC först på
  alla enheter; P2 (163) → AAC-320 på iOS, MP3 annars (ingen FLAC finns).
- Verifierat live: P2 (163) → badge MP3; P2 Musik (2562) → badge FLAC, spelar.
- **Lärdom:** testa kanalidentitet, inte bara URL-levnad. Simucast-fönster
  (t.ex. "Konsert i P2" 20–22) kan dölja fel kanalmappning helt.

## 2026-09-21 — iPhone-frågor (svar)

- **Badges pålitliga?** Ja efter FLAC-fixen ovan. Badgen visar den URL som
  faktiskt spelas (`cur.audioUrl`), och fallback uppdaterar den automatiskt.
  AAC-badgen på iPhone = AAC-320 via officiell mall (icy-br 312 verifierat).
- **~2 s fördröjning innan ljud på iPhone:** det är buffring, inte inbyggd
  fördröjning. Kedjan är: API-hämtning av kanaler → tryck → `<audio>` laddar
  via 2 redirects (topsy→live1→edge) → Safari buffrar ~1–2 s innan `playing`.
  MP3-96 startar snabbare än FLAC (större bitrate = mer buffring). Kan
  förbättras med HLS (6 s-segment, snabbare first-play) senare.

---

## 2026-09-21 — Strömresolver med automatisk fallback (historisk första version; kanalordning korrigerad senare)

**Princip: bästa ljudkvalitet först för ALLA enheter; automatisk fallback till
nästa kandidat vid fel — och badgen i spelaren följer med automatiskt så
användaren ser när fallback triggas.**

### Kandidatordning per kanal (`liveCandidates` i app.js)
1. **P2 (id 163): FLAC** `edge1.sr.se/p2-flac` — förlustfri, spelar i Chromium
   (verifierat: `playing@1347ms`, currentTime avancerar) och troligen Safari.
   Omdokumenterad av SR → MP3 är alltid fallback.
2. **iOS/Safari: AAC-320** via officiell mall `srapi/{id}-hi-aac-http`.
   Safari spelar rå ADTS nativt (ej testad på riktig iPhone — se nedan).
3. **Alla: officiell MP3** (`liveaudio.url` från API:t) — fungerar överallt.
   Android/Chrome är Chromium-baserad → rå ADTS fungerar inte där heller,
   så Android får MP3 (med FLAC för P2).

### Fallback-mekanism (två vägar, båda verifierade)
- **`error`-event:** död URL → error@562ms → nästa kandidat → spelar. ✅
- **Watchdog (6 s):** Chromium **avfyrar INTE error** för rå ADTS-AAC — den
  hänger sig tyst (readyState 0, inga events, verifierat 3 ggr). Därför: om
  ingen `playing` inom 6 s → nästa kandidat. Watchdog rensas vid
  `playing`/`pause`/`ended`/stängd spelare.
- **Minne:** `workingStreamIdx` per stream-nyckel — paus/återupptagning
  försöker inte igen en känd dålig kandidat.

### Badge följer aktiv kandidat automatiskt
- `advanceCandidate()` uppdaterar `cur.audioUrl` → `renderPlayer()` → badgen
  renderas från `streamFormatLabel(cur.audioUrl)`. FLAC→MP3-shift syns alltså
  direkt för användaren. icy-br-bitrate hämtas inte för FLAC (opålitlig).

### Verifierat live på GitHub Pages (app.82cdcf19.js)
- P2 → badge "FLAC", spelar, paus/återupptagning OK ✅
- P1 → badge "MP3", spelar ✅ (resolveren bryter inte andra kanaler)
- Simulerad död FLAC-URL → error-fallback → MP3 spelar ✅
- Watchdog-kod i serverat bundle ✅

### Ej testat / kvar
- **AAC-320 på riktig iPhone/Safari** — Chromium-tester kan inte bevisa
  Safari-beteende. Koden aktiverar AAC först på iOS; om den hänger sig tar
  watchdog/error över till MP3 automatiskt, så risken är låg.
- HLS + hls.js (192 kbps AAC för alla kanaler) — framtida förbättring.

---

## 2026-09-21 — Spelare: format-badge (implementerat)

- Badge under undertexten i spelaren visar strömformat: MP3 / AAC / FLAC / HLS,
  härlett från URL-mönstret (`streamFormatLabel` i app.js).
- För direktströmmar hämtas verklig bitrate från `icy-br`-headern och läggs till
  ("MP3 · 148 kbps") — men **endast för direkta `edge*.sr.se`-URL:er**: den
  officiella kedjan topsy→live1→edge har en CORS-lös mellanhopp (live1), så
  `fetch()` dit blockeras alltid. `<audio>`-uppspelning påverkas inte (media-
  element tvingar inte CORS). Poddar/episoder visar bara format (MP3).
- Verifierat live på GitHub Pages: P1 → "MP3"-badge, inga CORS-fel i konsolen.
- Kvar: bitrate visas bara om SR någon gång servar edge-URL direkt i API:t;
  idag är badge format-only för live. Se strömrapport nedan för källor.

---

## 2026-09-21 — Öppna punkter (att ta itu med nästa session) — **HISTORISK: alla tre genomförda samma dag**

### 1. Inställningar-vyn: scrollning är inte smidig — **FIXAD (samma dag, se "Öppna punkter: genomförda" nedan)**
- **Problem:** när man scrollar ned i Inställningar-vyn (bottom sheet) rör sig hemskärmen bakom med — bakgrundssidan följer med i scrollen ("scroll bleed-through").
- **Orsak (trolig):** `overscroll-behavior` är inte satt på `.sheet` (endast på `.news-scroller` och `.icon-scroller`). Touch-scroll i sheeten "läcker" till body.
- **Förslag på fix:** lägg `overscroll-behavior: contain;` på `.sheet` och se till att `body`-scroll låses ordentligt när sheeten är öppen (idag sätts `document.body.style.overflow = 'hidden'` — kontrollera att det gäller hela tiden, även efter swipe-to-close).

### 2. Minispelaren: saknar svepfunktion och stäng-kryss — **ÖVERGRIVEN 2026-09-23: spelaren har nu full gestmotor (svep upp = expand, svep ned = minimera till mini-bar med stäng-kryss). Se Fas 4-redesign-posterna. Historik nedan.**
- **Problem:** spelaren i nederkanten har varken svepgester eller stäng-kryss.
- **Önskat:**
  - Svep nedåt (eller åt sidan) på spelaren ska stänga/stoppa uppspelning — samma mönster som Inställningar/Info.
  - Ett tydligt stäng-kryss (✕) i spelaren som stoppar ljudet och stänger.
- **Not:** spelaren har redan en liten ✕-knapp (`player-btn-close`) men den är diskret; gör den tydligare och lägg till svepstöd via `enableSwipeToClose` (finns redan som hjälpfunktion i app.js, stödjer axis 'x' och 'y').

### 3. Ljud/stream-diagnostik — genomförd, se rapport nedan
Diagnostik genomförd 2026-09-21 enligt checklistan. Resultat: se avsnittet "Ljud-diagnostik 2026-09-21" längst ned.

---

## Ljud-diagnostik 2026-09-21 (historisk arkitektursnapshot — senare arbete ersatte flera slutsatser)

### Current architecture
- **100 % statisk PWA**, vanilla JS (IIFE i `public/app.js`), ingen backend, inga ramverk, inget state-bibliotek — tillståndet är en enkel `state`-objekt-modul (`state.channels/podcasts/news/current`) plus `localStorage` för favoriter/inställningar.
- Data hämtas direkt från SR Open API v2 (`api.sr.se/api/v2`) och Ekots Atom-flöde i webbläsaren (CORS öppet, verifierat).
- Ljud spelas med en enda global `new Audio()`-instans (`audioEl`, skapad i modul-scope i `public/app.js` ~rad 250).

### Relevant files
- `public/app.js` — allt: datahämtning (`fetchChannels`, `fetchPodcasts`, `fetchLatestEpisode`, `fetchNewsFlashes`, `episodeAudioFields` ~rad 100–210), spelare (`playTrack`, `toggleTrack`, `stopAndClosePlayer`, `renderPlayer` ~rad 250–470), favoriter (`loadFavorites`/`saveFavorites`), UI.
- `public/styles.css` — spelarens utseende (`.player*`, `.seek-*`).
- `public/sw.js` — service worker; **ignorerar alla cross-origin requests** (SR-trafik cachas aldrig).
- `src/favorites.mjs` + `tests/favorites.test.mjs` — endast favoritlogik; **inga ljudtester**.

### Current stream sources and formats
- **Kanaler (direkt):** `channel.liveaudio.url` från `/api/v2/channels` — MP3-stream (t.ex. `https://sverigesradio.se/topsy/direkt/srapi/132.mp3` → redirect till `edge1.sr.se/p1-mp3-96`, audio/mpeg 96 kbps).
- **Poddar/nyheter (on-demand):** prioriterad kedja i `episodeAudioFields()`:
  1. `listenpodfile.url` (MP3)
  2. `broadcast.broadcastfiles[0].url` (M4A/AAC, t.ex. `lyssna-cdn.sr.se/...192.m4a`)
  3. `broadcast.playlist.url` (m3u/ASX-manifest — **i praktiken oanvändbart**: m3u returnerar tom `#EXTM3U`, ASX saknar media-href; verifierat live)
- **Hårdkodade URL:er:** inga — alla ström-URL:er kommer från SR-API:et vid runtime.

### Existing quality and fallback behavior
- **P2 FLAC:** stöds inte (flödet exponerar inte FLAC; inte efterfrågat i koden).
- **AAC/M4A:** stöds indirekt via broadcastfiles (spelaren förlitar sig på webbläsarens AAC-stöd — fungerar i Safari/Chrome).
- **MP3:** stöds (kanaler + poddfiler).
- **HLS:** stöds inte (ingen hls.js; SR:s m3u8 används inte).
- **Manuell kvalitetsval:** finns inte.
- **Automatisk fallback:** endast den statiska 3-stegskedjan i `episodeAudioFields` (podfile → broadcastfile → playlist). Ingen fallback vid uppspelningsfel mitt i en ström.
- **Retries/reconnection:** inga. `audioEl.addEventListener('error')` visar bara en toast ("Uppspelningsfel. Försök igen.") — ingen automatisk återanslutning, ingen retry med backoff.
- **Buffering/stall detection:** ingen. `waiting`/`stalled`-eventen lyssnas inte på; ingen spinner eller "buffrar"-indikering.

### Browser media-format support check
- **Finns inte i koden.** Ingen användning av `MediaSource.isTypeSupported`, `canPlayType` eller liknande. Appen antar att webbläsaren klarar MP3/AAC (sant för alla moderna webbläsare, men ocheckat).

### Playback error handling
- `audioEl` 'error'-event → toast. Ingen felkod-loggning, ingen åtskillnad mellan nätverksfel och formatfel.
- `play()`-promise fångas → toast "Kunde inte starta uppspelning. Försök igen." (autoplay-block hanteras så).
- Inga timeouts på uppspelningsstart; en ström som hänger förblir hängande.

### Network awareness
- **Ingen.** `navigator.connection` används inte; ingen skillnad på Wi-Fi/cellulärt; ingen nedgradering av kvalitet vid dålig uppkoppling. Service workern cachar inte SR-trafik (medvetet).

### Technical risks
1. **Direktströmmar (edge1.sr.se) har ingen felhantering** — droppar man täckning dör ljudet tills användaren trycker igen.
2. **M4A/AAC via broadcastfiles** — fungerar i test (Safari/Chromium) men är otestat på äldre Android WebView.
3. **`broadcast.playlist.url`-fallbacken är död kod** i praktiken (tom m3u) — ger falsk trygghet.
4. **Ingen stall-detection** — dålig uppkoppling ger tyst avbrott utan UI-feedback.
5. **Autoplay-policy:** första play kräver användargest (hanteras), men växling mellan källor mitt i uppspelning kan i vissa webbläsare kräva ny gesture — otestat på iOS.
6. **Service worker + audio:** SW ignorerar cross-origin (korrekt), men om SW-reglerna ändras finns risk att strömmar buffras fel.

### Missing functionality (prioriterat) — **STATUS UPPDATERAD 2026-09-23** (se markering per rad; detaljer i AKTIV ARBETSKÖ)
1. ~~Retry/återanslutning för direktströmmar~~ **DONE** — advanceCandidate + 6 s watchdog (Fas 1/2).
2. ~~Stall/buffering-detektering + UI-indikering~~ **DONE** — buffrings-badge (waiting/stalled).
3. ~~`canPlayType`-check innan källval~~ **DONE** — CAPS-modulen (Fas 1).
4. Kvalitetsval — **OPEN → E1 "Högsta möjliga ljudkvalitet" i AKTIV ARBETSKÖ** (ondemand M4A-varianter 32/96/192 upptäckta 2026-09-23).
5. ~~HLS-stöd~~ **DONE** — Fas 2A (hls.js lazy-load + native HLS).
6. Nätverksmedvetenhet — **OPEN → del av E1-utredningen** (antag inte adaptiv kvalitet utan stöd i utredningen).

### Recommended next investigation steps (HISTORIK — ersatta av HLS- och fallback-arbetet)
1. Kartlägga SR:s ljud-URL-mallar för kvalitetsvarianter (96/192 MP3, AAC) — finns i SR:s dokumentation under "ljud".
2. Testa beteende vid nätverksbortfall på riktig telefon (flygplansläge mitt i P1) — dokumentera exakt vad som händer.
3. Utvärdera `audio.addEventListener(['waiting','stalled','suspend'])` som bas för stall-detektering.
4. Besluta om HLS är värt hls.js-beroendet (troligen nej för personlig app).

---

## Genomförda förbättringar (historik, kort)

- 2026-09-21: Ikonrader med kontinuerlig rullning (exakt 4 syns, stopp vid sista ikonen); Valda favoriter + drag-and-drop-sortering i Inställningar; fler än 4 val möjliga (cap 16); svep nedåt stänger Inställningar; svep åt sidan stänger läsare/Info; Info/Spara 50/50; kugghjul; reglage med värde i bollen.
- 2026-09-20: Statisk arkitektur (GitHub Pages), nyhetsläsare i appen, rullbar nyhetslista med inställbart antal, poddsökning klientsidigt, PWA-ikoner, service worker.

## Låsskärm-fixar (2026-09-22; första implementationen, senare fälttest visade att fel-PWA-problemet kvarstår)

**1. Fel PWA öppnades från låsskärmsspelaren.** Utan `navigator.mediaSession`-
metadata kunde iOS binda now-playing-sessionen till fel installerad PWA (tryck
på låsskärmsspelaren öppnade en annan PWA; att stänga den dödade Min Radio:s
ljud). Fix: explicit MediaSession-metadata (title/artist/album/artwork) +
action handlers (play/pause/stop/seekbackward/seekforward), uppkopplad i
`playTrack`, `stopAndClosePlayer` och play/pause-händelser. Bonus: riktiga
kontroller på låsskrmen istället för generiska ±10 s.

**2. Vita hörn på ikonen (iOS 27 låsskärm).** `apple-touch-icon.png` var
renderad med rundade hörn + transparent utanför — iOS maskar själv och
renderade transparensen vitt. Fix: ny `square: true`-option i
`generate-icons.mjs`; apple-touch-icon nu full-bleed (hörnpixel verifierad
opak teal [0,80,78,255] både lokalt och LIVE).

**Fällgrupp upptäckt:** `icons/` i roten är deploy-kopian; generatorn skriver
till `public/icons/`. Glömd kopiering → live-ikonen förblev gammal trots
"lyckad" build. Nu verifierad byte-for-byte via md5 mot live-URL.

**Verifierat live vid implementationen:** bundle `app.21251be8.js`, SW
`minradio-2265a6ae`, ikon-md5 `c79ae883…` på GitHub Pages. MediaSession-
metadata sätts vid uppspelning. Senare iPhone-test (2026-09-23) rapporterade
oförändrat fel-PWA-beteende efter både livscykelfix och diagnostik; den öppna
rotorsaksutredningen i AKTIV ARBETSKÖ är den aktuella statusen.

## 2026-09-23 — TABLÅ FIXAD: scheduledepisodes (upptäckt via srtableau.se)

**Genombrott:** användaren pekade på servicenoden.se/srtableau — en fungerande
tablå-app från forumtråden. Genom att fånga dess nätverkstrafik i webbläsaren
fanns svaret direkt: **den använder `scheduledepisodes`, inte
`scheduledevents`.**

### Rotorsak till "SR:s tablå-API är nere"
- `scheduledevents` är död (500 permanent — del av API-avvecklingen).
- **`scheduledepisodes` lever och svarar 200** — verifierat för idag, imorgon
  OCH igår (61–97 poster per kanal). Samma svarsform (`schedule[]` med
  `starttimeutc`/`endtimeutc`) PLUS rikare metadata:
  - `program: {id, name}` — programidentitet (grund för Fas 5-kort)
  - `episodeid` — 41/61 poster för P3 har spelbara avsnitt
  - `description`, `imageurl`
- Uppspelning av tablåposter (srtableaus mönster): `episodes/get?id=<episodeid>`
  → `listenpodfile.url` (verifierat: Talkshow i P1, 3293 s, podradio-CDN).

### Fix (implementerad, deployad)
- `fetchSchedule()` bytt till `scheduledepisodes?channelid=X&date=Y&format=json
  &pagination=false`.
- Schema-poster berikade med `programId`, `programName`, `episodeId`.
- **Programhopp-knapparna aktiveras nu automatiskt** (graceful degradation
  redan på plats — schemat löser sig nu).
- Test uppdaterad: endpoint + död-endpoint-förbud + pagination-param.
  82/82 tester.

### Verifierat
- LIVE-bundle `app.7f963167.js` serverar scheduledepisodes (grep mot serverad
  JS), döda endpointen borta.
- API-svar verifierat i appkontext: 61 poster, 41 med episodeId,
  programgränser korrekta (prev/next vid 06:00 = Morgonpasset i P3).
- DVR-rad kunde ej verifieras härifrån (HLS geo-blockat från detta nät —
  MP3-fallback utan DVR-rad, som designat). iPhone med svenskt nät bör nu se
  programhopp-knapparna.

### Fas 5-implication (context cards)
scheduledepisodes ger allt som behövs för långtryckskort: programnamn, tid,
episodeId → episodes/get → listenpodfile (spelbar URL + duration). Ingen
proxy behövs. Tablå-kortet kan byggas på denna endpoint.

## 2026-09-23 — Fas 4 + Fas 5 IMPLEMENTERADE + UX-fixar (deployade)

### 1. DVR-knappar omplacerade (användarens ursprungliga önskan — nu gjord)
- **±15 s + programhopp flankerar nu play/paus** i huvudkontrollraden:
  [prevProgram] [back15] [PLAY] [fwd15] [nextProgram]. Logisk placering —
  transportknapparna är där tummen redan är.
- **LIVE-knappen borttagen** från DVR-radens högersida (användaren: "det är
  nog med pill och slide till höger"). Ersättare: tap på barens högra 12 %
  → tillbaka till live (samma gestyta, ingen extra knapp att träffa fel).
  Pillen visar LIVE/−tid som förut.
- DVR-radens layout nu: [klocktid] [slider] — rent och luftigt.
- Död CSS (.player-live-label) borttagen.

### 2. Zoom-fix (dubbelklick zoomade oönskat)
- `touch-action: manipulation` globalt (tillåter pan + pinch, blockerar
  double-tap-zoom) + `maximum-scale=1` i viewport-metan.
- Pinch-zoom (två fingrar) fungerar fortfarande — endast oönskad
  dubbelklicks-zoom är avstängd.

### 3. Fas 4 — Expanderad spelare (KLAR)
- Tap på spelarens meta-yta (titel/undertitel) växlar ett infopanel:
  omslagsbild, programnamn, beskrivning (4 rader clamp), längd.
- Kompakt spelare förblir standard; panelen är ett tilläggslager.
- Data: kanaler får tagline som description; poddar får programbeskrivning
  (redan i katalogen); nyheter har programName sedan tidigare.
- Keyboard-stöd (Enter/space) + aria.

### 4. Fas 5 — Context cards via långtryck (KLAR)
- **Långtryck (500 ms) på kanalikon → Tablå-kort:** dagens schema via
  scheduledepisodes (den levande endpointen). Pågående program markerat ●,
  spelbara poster (med episodeId) ▶ → episodes/get → listenpodfile →
  spelas direkt. Framtida poster ⏳, ej spelbara dimmade.
- **Långtryck på poddikon → Avsnittskort:** episodes/index (page 1+2 —
  SR-quirk: page 1 tom för vissa program), tid + titel + längd, tap spelar.
- Desktop-paritet: högerklick öppnar kortet.
- Korten återanvänder sheet-visualspråket (grab-zon, swipe-ned stänger,
  ✕, overlay-tap, Esc).

### 5. KRITISK bugg fixad under vägen: el() + disabled
- `el('button', {disabled: false})` → `setAttribute('disabled', false)` →
  knappen BLEV disabled (attributets existens disable:ar, värdet spelar
  ingen roll). Alla card-rader med ljud var klickade-av. Fix: boolean false
  skippas i el(). Upptäckt via live-verifiering (81/93 rader spelbara efter
  fix, 0 före).

### 6. Ikonregressionen — rotorsak på build-nivå
- build.mjs regenererade ikoner till dist/ med `renderIcon(180)` UTAN
  square-option → skrev över den fixade ikonen vid VARJE build. Det är
  därför vita hörn kom tillbaka live trots tidigare fix. Nu: build.mjs
  använder `renderIcon(180, { square: true })` — permanent fix.
- **PWA-låsskärmbuggen (fel PWA öppnas)** kvarstår enligt användaren —
  MediaSession-metadata är deployad i bundlen; iOS kan behöva PWA-
  ominstallation. Noterad som öppen.

### Verifierat live (GitHub Pages, bundle app.94281c6d.js)
- Kanalkort P1: 93 rader, 81 spelbara, pågående markerad ✅
- Poddkort: 10 avsnitt, alla spelbara, tid + längd ✅
- 83/83 tester. SW minradio-a0461639.

### Kvar — **UPPDATERAD 2026-09-23**
- ~~iPhone-verifiering: knappplacering, zoom, långtryckskort, expanderad
  spelare~~ **DONE** — verifierade via användarskärmdumpar 2026-09-23.
- Låsskärm (fel-PWA-buggen) — **OPEN**, diagnostik deployad (se
  AKTIV ARBETSKÖ).
- Android Chrome-validering — **OPEN**.

## 2026-09-23 (natt) — Fas 4 redesign + iOS långtrycks-fix + 2 kritiska buggar

### 1. iOS långtryck kapades av systemmenyn (FIXAD)
Användaren: långtryck på podd-ikon fungerade EN gång, sedan visade iOS
"Spara i Bilder/Copy"-menyn på alla ikoner. Orsak: iOS visar native
touch-callout för bilder vid långtryck om inte callouten är avstängd.
Fix: `-webkit-touch-callout: none` + `user-select: none` + `-webkit-user-drag:
none` på `.stream-icon`, och `pointer-events: none` på `.stream-icon img`
(knappen äger gesten, inte bilden).

### 2. Expanderad spelare — HELT om designad (användarens feedback)
- **Ingen one-click längre** (oavsiktliga tapar öppnade den). Ny: dedikerad
  chevron-knapp i spelarheadern (bredvid ✕).
- **Panelen expanderar UPPÅT** ovanför spelaren — nederdelen (kontroller +
  seekrad) står STILLA. Panelen är spelarens första child.
- **Fälls genom svep ned** på grab-zonen i panelens topp (eller chevron igen).
  Grab-zon äger gesten — scrollbart innehåll nedanför påverkas inte (BUG 1-
  lärdom: aldrig swipe-logik på scrollbar yta).
- **LIVE-metadata:** "Pågår nu" + "Nästa" med titel, programnamn, tidsinter-
  vall, bild och beskrivning från scheduledepisodes. Verifierat live:
  P3 01:02 → "Vaken (Vaken med P3 & P4) 01:02–02:00" + "Nästa: Ekot senaste
  nytt 02:00–02:02", båda med bilder + beskrivningar.
- **Dåvarande slutsats, senare motbevisad samma natt:** den utredningen fann
  inga nåbara låttitlar eftersom den testade `channels/{id}/rightnow` (500),
  HLS-playlistorna saknade EXT-X-DATERANGE-metadata och sverigesradio.se:s
  SSR-sida var CORS-blockerad. Del 2 nedan fann `playlists/rightnow`, som
  returnerar live artist/titel med CORS från GitHub Pages. Behåll detta som
  historik över en ofullständig endpoint-utredning, inte som nuvarande
  arkitekturbeslut.

### 3. Kritisk bugg A: duplicerad const nextEv (FIXAD)
SyntaxError "Identifier 'nextEv' has already been declared" kraschade HELA
appen vid load (vit skärm). Hittad via pageerror vid live-verifiering.

### 4. Kritisk bugg B: UTC vs lokal datum i fetchSchedule (FIXAD)
fetchSchedule använde toISOString() (UTC-datum) men SR:s date-param är LOKAL
dag. Efter lokal midnatt men före UTC-midnatt (t.ex. 01:02 svensk tid)
hämtades GÅRDAGENS schema → "Ingen programinfo" i expanderpanelen och inga
programhopp-knappar. Fix: toLocaleDateString('sv-SE'). Hittad live 01:02.

### Verifierat live (bundle app.e918fec1.js)
- Ikoner: callout av, img pointer-events none ✅
- Expand-knapp + panel uppåt + grab-zon ✅
- Pågår nu/Nästa med bilder, tider, beskrivningar ✅
- 83/83 tester.

### Kvar (iPhone) — **UPPDATERAD 2026-09-23**
- ~~Långtryck på ikoner → kort (iOS-menyn ska vara borta)~~ **DONE** —
  iOS-callout-fixen (natt) + korten verifierade via användarskärmdump.
- ~~Chevron-expansion uppåt + svep-ned-fällning~~ **DONE** — Fas 4-redesign
  (natt) + gester (natt 2), verifierade live.
- Låsskärm: fel-PWA-buggen — **OPEN** (diagnostik deployad; se
  PWA-ljudlivscykel i AKTIV ARBETSKÖ).

## 2026-09-23 (natt 2) — Spelar-gester: fingerföljande expand/minimize (deployad)

### Användarens krav
1. "solid way of marking the finger on the player and swiping upwards for
   expansion and then down to close" — fingerföljande gester, inte knappar.
2. "background page never swipes with it — feels flaky when everything moves".
3. "remove close player and stream when swiping down — instead minimise the
   player so news and mainpage becomes visible while still playing".

### Implementerat (bundle app.53c9d8c5.js)
- **Svep UPP på spelaren** → expanderpanelen växer med fingret (0 → 40 dvh),
  committar vid 22 % av skärmen (eller flick), fjädrar tillbaka om för kort.
- **Svep NED på spelaren** → MINIMERA till mini-bar: artwork, titel, play/
  paus, expand-knapp, stopp. **Ljudet fortsätter**, sidan bakom blir synlig
  och rullbar. Tap på mini-baren (utom knappar) återställer full spelare.
  ✕-knappen är nu ENDA sättet att stänga (medvetet — inga olyckor).
- **Bakgrundssidan rör sig ALDRIG:** `.player { touch-action: none }` +
  `e.preventDefault()` på vertikala drag + `body.player-gesture-lock`
  (overflow:hidden) under pågående gest. Tre lager skydd.
- Gest-disambiguering: horisontella drag på DVR-baren påverkas inte (baren
  har egen touch-action:none och stoppar propagation via sin yta).
- Chevron-knappen finns kvar som alternativ (tillgänglighet/desktop).

### Verifierat live (simulerade touch-gester mot GitHub Pages)
- Svep ned → minimized=true, mini-bar syns, ljudet spelar ✅
- Tap på mini-bar → restored ✅
- Svep upp → panel öppen, "Vaken" + "Nästa Ekot senaste nytt" ✅
- Svep ned på expanderad panel → minimerar (gesten ägs av spelaren) ✅
- 83/83 tester.

### Låttitlar — slututredning (användaren bad om fördjupning)
SR:s webbplayer visar "♪ Artist – Låt" och datan FINNS: sidan
sverigesradio.se/kanaler/latlista/p3 är server-renderad med hela låtlistan
(title/artist/composer, uppdateras live). MEN: sverigesradio.se skickar INGA
CORS-headers (verifierat med Origin-header — servern ignorerar den), så PWA:n
kan inte läsa svaret. SR:s egen spelare är same-origin och därför funkar det
för dem. Alla api.sr.se-varianter (songs/playlist/music/latlista) är 500.
**Dåvarande slutsats, motbevisad senare samma natt:** låttitlar skulle kräva
en proxy. Del 2 nedan fann `playlists/rightnow`, som ger live artist/titel
med CORS från GitHub Pages. Behåll detta stycke som historik över en
ofullständig endpoint-utredning, inte som nuvarande arkitekturbeslut.

## 2026-09-23 (natt 3) — Aktuell låt + artist + artwork (Del 1–5 genomförda)

### Del 1 — Discovery-regeln (BESTÅENDE)
Sparad i `/memories/repo/discovery-rule.md` (repo-minne, läses i alla framtida
sessioner i detta workspace) + referensrad överst i `/memories/repo/sr-pwa-app.md`.
Innebörd: "Reverse-engineer the data model and API surface before
implementation" — ett misslyckat endpoint-försök bevisar BARA att den
endpointen misslyckades; kartlägg datamodellen, alternativa resource-namn,
tjänstens egna klienter och nätverkstrafik; klassa fel (saknas/fel/ingen-CORS/
browser-OK/production-origin-OK); "proxy krävs" först EFTER verifiering från
riktig GitHub Pages-origin. Metodregel, inte SR-specifik.

### Del 2 — Aktuell låt + artist (implementerat, deployat)
- Endpoint: `playlists/rightnow?channelid=X&format=json` (verifierad 200 +
  CORS `*` från GitHub Pages-origin).
- Pollning: 45 s intervall, EXAKT EN loop, seq-guard mot stale responses.
- `song === null` = normalt tillstånd (tal/program) → linjen döljs helt,
  expanderpanelen visar "Ingen låtinformation — kanalen sänder program".
- UI: "♪ Artist – Låt"-linje i spelarens meta-yta + mini-bar (accentfärg,
  ellipsis, aria-live polite).
- Kanalbyte: startNowPlayingPoll avbryter pending timer + pollar NY kanal
  direkt (bugg hittad i Del 5-verifiering: gamla koden väntade upp till en
  hel intervall eller dog på seq-guard utan återarmering).
- Isolering: metadata-loopens fel kan ALDRIG påverka ljudet — fetch-fel =
  sista kända låten behålls; stopp/kanalbyte städar loopen.

### Del 3 — Artwork (implementerat enligt beslutsregeln)
Utredning: rightnow har INGA bildfält (även inte med largedata=true). SR:s
egna artwork (Spotify CDN-URL:er) finns bara på CORS-blockerade latlista-
sidan. FÖLJ DISCOVERY-REGELN → hittade **iTunes Search API**
(`itunes.apple.com/search`, CORS `*`, artworkUrl100 skalbar till 600x600 via
URL-rewrite). Verifierat från GitHub Pages-origin: search 200 + <img>-laddning
600x597 OK (<img> kräver ingen CORS).
**Beslut: artwork STABIL nog → implementerad.**
- Expanderad spelare visar nu: [artwork] Spelas just nu / Låttitel / Artist.
- **Pågår nu + Nästa-program BORTTAGNA** från expanderpanelen (finns redan i
  Tablå-kortet via långtryck på kanalikon — ingen duplicering).
- song:null → ♪-placeholder + "Ingen låtinformation — kanalen sänder program".
- Artwork-cache per artist|title (session), stale-guard, misslyckad bild =
  placeholder, aldrig påverkan på ljudet.
- Känd begränsning: klassisk musik (långa artiststrängar) matchar oftast inte
  i iTunes → placeholder. Pop/musik = bra träfffrekvens.

### Del 5 — Verifiering (från riktig GitHub Pages-origin)
- P3 med musik: "♪ The Rolling Stones – Tumbling Dice" syns i spelaren ✅
- P2 Musik: "♪ Leonidas Kavakos… – Violin Concerto no 2" ✅
- P1 (tal): song=null → linje dold, expanderpanel visar placeholder ✅
- Kanalbyte: metadata följer (efter poll-fixen) ✅
- Ljuduppspelning påverkas inte av metadata/artwork-fel ✅
- Requests går direkt browser→api.sr.se (resource-timing verifierad, ingen
  proxy) ✅
- 83/83 tester.

### Fix — Låt-blink vid kanalbyte + programtitel (2026-09-23, commit ae84397)
**Användarrapport:** "Beyoncé visades i 10:dels sekund, försvann, kom tillbaka
efter ca 30 sekunder" vid P2→P3-byte. Dessutom: "P3 Direkt" skulle ersättas
med Pågår nu-programmets namn.
- Första fixen (12de6fa, renderPlayer före startNowPlayingPoll) räckte inte —
  verifiering visade linjen fortfarande försvann (synlig @1s, borta @3s).
- **Rotorsak 2 hittad:** renderPlayer() körs om av playback-events ('playing',
  buffering-badge) EFTER att pollen paintat linjen. Varje rebuild börjar med
  tom DOM ($player.textContent = '') → linjen + undertiteln nollställs till
  nästa 45s-poll. MutationObserver bevisade mekanismen (0 renders @4s = linjen
  tomdes av event-driven re-render, inte av ny poll).
- **Fix:** paintNowPlaying() + paintProgramTitle() körs i slutet av BÅDA
  renderPlayer-grenarna (full spelare + mini-bar), och undertitelelementet
  seedas från cur._srProgramTitle vid bygg tid. Varje re-render är nu
  self-healing — metadata kan aldrig längre "vippas bort" av en re-render.
- **Verifierat live (GitHub Pages, ny bundle app.4eb4f888.js):** P2→P3-byte,
  linje samplad @200ms/1s/3s/6s — STABIL ("♪ Funky Loffe & Sofie Norling –
  Ching Ching Hej Hej" genomgående). Undertitel: "Direkt" @200ms → "Vaken"
  @1s (fetchSchedule löser) och STAY. P2 visade "Notturno" ✅.
- 83/83 tester.

### Tablå-kortet: igår + idag + hela raden klickbar (2026-09-23, commit 4ec597d, bundle app.3f652e46.js)
**Användarönskemål:** tablån ska visa både igår och idag så att man kan starta
ett program från igår genom att scrolla; hela raden ska vara klickbar, inte
bara den lilla play-knappen.
- fetchScheduleDay(channelId, dateStr): per-dag-cache (10 min TTL), samma
  parsing som tidigare. fetchSchedule(channelId) delegerar till idag —
  DVR-knapparnas kontrakt oförändrat.
- openChannelCard: hämtar igår + idag parallellt, dagdividerare "Igår"/"Idag"
  (sticky, följer med vid scroll), igår först. Auto-scroll (scrollIntoView
  block:center) till pågående programmet → igår ligger direkt ovanför.
- Hela raden var redan en <button> (width 100%) — men disabled-rader (ingen
  episodeId) såg likadana ut och gjorde inget, vilket gav intrycket att bara
  ▶ var klickbar. Nu: disabled-rader dimmade (opacity 0.55), :active-
  feedback på hela raden, ▶ är dekoration.
- Verifierat live (GitHub Pages, app.3f652e46.js):
  - Kortet: 122 rader (61 igår + 61 idag), dividerare Igår/Idag, 83 spelbara.
  - END-TO-END: klick på igårens "Morgonpasset i P3 09:02" → episodes/get →
    listenpodfile.mp3 → spelaren öppnad, seek 0:02→0:34 av 96:48 ADVANCERAR
    (ljudet spelar). Sub = programnamn, titel = avsnittstitel.
  - Screenshot: Igår-sektionen syns direkt ovanför Idag, pågående rad centrerad.
- 83/83 tester.

### Användarönskemål 2026-09-23 (del 1–3): fallback, Nyheter-unfold, PWA-livscykel (commits 434eb28 + 0d6dfb3, bundle app.b178e3e6.js)

**1. Fallback utan låt (expanderad spelare):**
- Hårdkodade texten "Ingen låtinformation för tillfället — kanalen sänder
  program." BORTTAGEN helt.
- Ny fallback: kanal-omslag (cur.artwork) + "Spelas just nu" + Pågår
  nu-programnamnet (cur._srProgramTitle) + kanalnamn som sub.
- paintProgramTitle repaintar nu öppen expanderpanel — programtiteln kan
  lösa sig EFTER att panelen öppnats.
- Verifierat live (P1, tal): "Spelas just nu / Förmiddag i P1 / P1" med
  kanalomslag, ingen hårdkodad text.

**2. Nyheter unfold/fold:**
- Sektionsrubriken är nu en toggle (chevron roterar). Ihopfälld = första
  nyheten peekar ut (74px + gradient-mask) som hint.
- Auto-unfold EN gång per uppspelningssession när program/podd spelar
  (newsAutoUnfolded-flagga, reset i playTrack). Spelaren ligger kvar överst
  (fixed z-30; sektionen är i normalt flöde).
- BUGG hittad i live-verifiering: första manuell fällning under uppspelning
  överriddes direkt — auto-unfold körde varje updatePlayingMarks och
  re-expanderade. Fix: auto-unfold eldar en gång per session, manuellt val
  vinner. Återverifierat: fold håller, unfold funkar, stopp ändrar inte.
- Verifierat live: foldedInitially ✅ autoUnfoldedOnPlay ✅ manualFoldHolds ✅
  manualUnfoldWorks ✅ afterStopStaysExpanded ✅

**3. PWA-livscykel (försökt fix; senare iPhone-test bekräftade att problemet kvarstår):**
- Användarrapport: "om den nya PWA:n läggs i bakgrunden och sedan stängs
  spelar den första spelaren fortfarande" + låsskärmen öppnar fel PWA.
- Analys: när PWA stängs (swipe away) skickar iOS pagehide; utan städning
  kan OS behålla zombi-ljudsession bunden till döda sidan → låsskärmen
  pekar på fel (gammal) installation.
- Fix: pagehide(persisted=false) + freeze → pausa ljud + rensa
  MediaSession. persisted=true (bfcache/bakgrund) påverkas INTE — radio i
  bakgrunden är en feature. resume → synka UI.
- Vid implementationstillfället återstod iPhone-verifiering. Fälttest
  2026-09-23 bekräftade att beteendet var oförändrat; hämta först
  `sr-diag-log` enligt AKTIV ARBETSKÖ i stället för att anta att ominstallation
  eller dubbelinstallation är orsaken.

### Nyheter-logik korrigerad + episod-låtmetadata + PWA-diagnostik (2026-09-23, commits 38efd3b + 66af359, bundle app.47d38b2b.js)

**1. Nyheter — KORRIGERAD (första implementationen var bakvänd):**
- Default (ingen uppspelning): HELT UTFÄLLD, alla nyheter synliga/klickbara.
  Peek-beteendet ("första nyheten som hint") HELT BORTTAGET.
- Uppspelning startar → auto-IHOPFÄLLNING en gång (endast header, scroller
  display:none — ingen peek). Spelaren ligger överst (fixed z-30).
- Manuell utfällning under uppspelning vinner (newsManualExpanded) —
  playback-events/renderPlayer/metadata uppdateringar återfäller ALDRIG.
- BUGG hittad i live-verifiering: paus→spela triggade om auto-i-hopfällningen
  (updateNewsFold behandlade paus som sessionslut). Fix: session =
  state.current finns; paus/resume inom sessionen ändrar inte läget. Endast
  stängd spelare → åter full utfällning.
- VERIFIERAT LIVE (alla 7 steg): s1 utfälld utan uppspelning ✅ s2 ihopfälld
  vid play + scroller display:none ✅ s3 manuell utfällning håller ✅
  s4a utfälld under paus ✅ s4 håller efter resume ✅ s5 utfälld efter stopp ✅

**2. PWA-ljudlivscykel — INSTRUMENTERING (rotorsaksdata väntas från iPhone):**
- Kodgranskning: exakt EN Audio (const, aldrig återskapad), en $player,
  renderPlayer rör aldrig audioEl, alla listeners → singleton, alla
  singletons (hls/timers/poll) städas i stopAndClosePlayer. SW cachar bara
  same-origin shell — kan inte hålla ljud vid liv.
- SLUTSATS FRÅN KOD: appen KAN inte producera ett andra audio-element. Om
  ljud fortsätter efter swipe-away är det INTE detta dokuments audioEl.
  Kandidater: (a) annat dokument (dubbelinstallation/gammal flik), (b)
  iOS media-session UI kvarstår medan ljudet faktiskt stoppat, (c) iOS
  standalone-process suspenderas/avslutas fördröjt — OS-beteende.
- DIAGNOSTIK tillagd (tillfällig, tas bort när rotorsaken är känd): unikt
  DIAG_ID per sidladdning; loggar page-load (med standalone-flagga),
  audio-created/src-set/src-cleared, play/pause/ended, pagehide(persisted),
  pageshow, visibilitychange, freeze, mediasession-cleared → localStorage
  'sr-diag-log' (200 rader) + console. Loggen ÖVERLEVER sidstängning.
- iPhone-procedur: spela → lås → lås upp → swipa bort PWA:n → öppna PWA:n
  igen → Inställningar → (diag-loggen kan läsas via konsol eller nästa
  steg: visa den i Om-appen-vyn). Om gammal DIAG_ID saknar pagehide-rad =
  iOS meddelade aldrig sidan (kandidat c). Om pagehide persisted=false +
  pause finns = ljudet kommer från annat dokument (kandidat a).

**3. Arkiverade avsnitt: låtmetadata via web-api.sr.se/v1/player/ondemand:**
- playTrack(kind=episode) → loadEpisodeTracks(id) (cache per avsnitt,
  seq-guard så gamla svar aldrig läcker) → tracks med relativeStartTime/
  relativeEndTime (HH:MM:SS relativt avsnittets ljudstart) → mappas direkt
  mot audioEl.currentTime. INGEN polling — timeupdate är källan.
- paintNowPlaying + expanderpanelens renderSongView läser episodeCurrent-
  Track för episoder, nowPlaying.song för live — källorna kan aldrig blanda.
- Seek/paus: timeupdate löser om positionen; paus behåller aktuell låt.
- stopAndClosePlayer + live-övergång: stopEpisodeTracks() nollställer.
- tracks:[] (talk/poddar) → ingen linje, ingen error (verifierat: podd
  2878427 spelar, linje dold, panel visar avsnittstitel + omslag).
- Verifierat mot riktiga data: 2861130 (33 spår) — position 300s →
  "Avicii, Audra Mae – Addicted To You" ✅. Diag-loggen bekräftar att
  playTrack anropats med rätt episode-id:n. Full paint-verifiering av
  musikavsnitt kräver riktig enhet (headless Chromium kan inte dekoda
  SR:s m4a/AAC — samma URL:er spelar redan i produktion via episodes/get).
- 83/83 tester.

### FÄLTTEST 2026-09-23 (användarens iPhone + Edge) — episod-låtmetadata FUNGERAR OTILLFÖRLITLIGT — **OPEN, kräver mer testning**

Användarens fälttest av igårens program (skärmdumpar bifogade rapporten):

1. **Låttitel + artist visas bara mycket sällan** på igårens program.
2. **När titel/artist VÄL visas uppdateras den inte** — samma låt står kvar
   även när nästa låt börjar (t.ex. "Koncert: Hammond…" på Jazzradion,
   skärmdump).
3. **Fel kanalinformation visas ibland** när ingen låt spelas: skärmdump 1
   (iPhone) visar expanderpanelen med P3-omslag + "Vaken / P3" medan
   Jazzradion spelar; skärmdump 2 (Edge) visar "Aftonsång och Vaggvisa /
   Eduard Tubin" medan Musik mot midnatt spelar — dvs. metadata från fel
   källa/fel session läcker in i panelen.

**Första analysen (preliminär och senare förfinad av evidenspassen nedan):**
- Punkt 3 tyder på att `episodeCurrentTrack`/`nowPlaying`-state inte
  nollställs vid kanal-/avsnittsbyte i alla vägar, eller att expander-
  panelens `renderSongView` läser state som tillhör en tidigare session.
  Kandidater: stopEpisodeTracks() saknas i någon övergång; panel öppnad
  före/efter byte repainterar med gammalt state; `_srRepaint`-guard.
- Punkt 2 tyder på att `updateEpisodeTrack()` inte körs (timeupdate når
  inte resolvern) eller att jämförelsen av title/artist felaktigt bedömer
  "ingen ändring" — eller att tracks-cache innehåller fel avsnitts data.
- Punkt 1 kan vara att ondemand-fetchen misslyckas tyst (catch → null) för
  vissa avsnitt, eller att tracks är tomma för vissa igårens program.

**Ursprunglig nästa-session-plan (historisk; senare iPhone-/Playwright-evidens och aktuell arbetsordning följer nedan):**
1. Reproducera på riktig enhet: spela igårens musikprogram, vänta till
   nästa låt, öppna panelen — logga vilken källa (episodeCurrentTrack vs
   nowPlaying.song) panelen ritar.
2. Granska alla övergångar (episode→live, episode→episode, stopp) för
   saknad stopEpisodeTracks()/stopNowPlayingPoll().
3. Verifiera att ondemand-fetchen lyckas för de igårens avsnitt som
   misslyckas i fältet (endpoint kan returnera tracks:[] för vissa).
4. Lägg till regressionstester för state-nollställning per övergång.

### Evidenspass 2026-09-23 (GitHub Pages + Edge headless) — AVGRÄNSAT, INTE iPhone

Detta pass verifierade den publicerade builden och SR-data från den riktiga
GitHub Pages-origin. Headless Edge kan inte användas som bevis för att SR:s
M4A-ljud faktiskt spelar eller att iPhone-beteendet är reproducerat.

**Verifierat:**
- Publicerad sida laddar `app.47d38b2b.js`; den har ingen service-worker-
  controller i denna headless-session. Befintliga Network Timing-resurser
  visar två lyckade `ondemand?id=2863666`-anrop (HTTP-status kunde inte
  avläsas ur Performance API; appens fetch-respons hanteras separat).
- SR `scheduledepisodes` returnerade HTTP 200 för 2026-09-22. Jazzradion
  `episodeid=2863666` (60 min) har 8 låtposter; Musik mot midnatt
  `episodeid=2863667` (120 min) har 28; P3-programmet `episodeid=2861333`
  har 66. Ondemand-endpointen returnerade HTTP 200 för samtliga och
  motsvarande spårantal. Radio Sweden-avsnitt `2878427` returnerade 200,
  `tracks: []` — giltigt talinnehåll, inte fetch-fel.
- Rätt aktivt avsnitt valdes i UI-kortet för Jazzradion, och expanderpanelen
  visade dess avsnittstitel/omslag medan ingen låt ännu matchade position
  0:00. Headless ljudstart misslyckades (`Kunde inte starta uppspelning`,
  `ERR_ABORTED` på M4A efter kandidatbyte); därför gick det inte att verifiera
  timeupdate, spårgräns eller nästa-låt-paint i denna miljö.
- Live `playlists/rightnow` gav HTTP 200 och olika data för P2 Musik (163)
  och P3 (164). Stale song/artwork från föregående kanal kan inte avgöras
  genom att titta på DOM utan att köra sidans interna listeners/state.
- Ingen kodändring. `npm test`: 83/83 passerar.

**Kodgranskning — konkret avvikelse som behöver verifieras:**
- `playTrack()` sätter `state.current = track` före metadata-övergångarna.
  Vid live väljs därför rätt live-källa direkt; `stopEpisodeTracks()` rensar
  avsnitts-låten. Vid episod anropas `stopNowPlayingPoll()`, men funktionen
  rensar `nowPlaying.song/artwork` utan att anropa `paintNowPlaying()`.
- `paintNowPlaying()` väljer korrekt textkälla efter `state.current.kind`,
  men expanderpanelens `renderSongView()` väljer rätt `song` och använder
  ändå alltid `nowPlaying.artwork` för låtbilden. Därför kan gammalt
  live-omslag paras med episodens låttext under en övergång, om panelen
  är öppen och episodmetadata hinner målas före en ny render. Detta är en
  verifierbar inkonsekvens i koden, men ännu inte bekräftad som förklaring
  till användarens skärmdumpar.
- `refreshNowPlayingArtwork()` skyddar sena iTunes-resultat med `artworkSeq`
  bara när en ny bildsökning startar. `stopNowPlayingPoll()` invaliderar inte
  `artworkSeq`; ett svar från föregående live-kanal kan därför skriva
  `nowPlaying.artwork` efter kanal-/episodbyte. Ingen synlig episod-låttext
  orsakas av detta, eftersom episodens textkälla är separat, men omslagsbild
  kan bli stale. Bekräfta faktisk synlighet innan åtgärd.
- `updateEpisodeTrack()` körs bara på `timeupdate`; resolvern lämnar
  `episodeCurrentTrack` oförändrad om `tracks` saknas/tomma. Korrekt
  sekvensguard finns för fetch, men appen ignorerar `response.ok` före
  `response.json()` och gör fetchfel/tomt svar indistinguishable i UI.

**Nästa högsta informationsvärde:** på riktig iPhone spela Jazzradion
2863666 från tablån, verifiera låt vid 00:02 (första intervallet startar
00:01:49), sök till cirka 00:11 (nästa låt börjar 00:10:41), och rapportera
om både minispelarens rad och expanderpanelens titel byts. Anteckna aktivt
avsnitt, visad låt/omslag och UI direkt före/efter sökningen. Separat,
kontrollera episode→live och episode→annat episode med expanderpanelen öppen
för att avgöra om stale artwork faktiskt visas. Ändra inte reset-/paint-flödet
förrän en av dessa fall visar det specifika felet.

### iPhone-uppföljning (rätt tredje skärmdump, 2026-09-23)

- Vid ca 02:14 i Jazzradion 2863666 visar panelen fortfarande programmets
  titel/omslag, inte låten. API:ts första låt är `A Real Goodun'` från
  00:01:49 till 00:10:41. Observationen bekräftar alltså att första
  låtintervallet inte syntes vid den rapporterade positionen.
- Vid 12:46 visas `Groove Merchant` med Anders Berglunds band; API:t anger
  intervallet 00:12:00–00:18:34. Andra intervallet matchar således
  uppspelningstiden och renderades korrekt. Detta begränsar problemet:
  metadata saknas inte generellt för avsnittet; felet tycks bero på första
  låtens upptäckt/visning eller testets initiala laddnings-/seeksekvens.
- Korrigerad tredje skärmdump efter tryck på P2-kanalikonen visar P2 som
  aktiv källa, undertiteln `Konsert i P2` och live-spåret `Trippelkonsert
  för violin, cello, och piano i C-dur op 56` av Trio Con Brio. Detta är
  förenligt med P2:s live-metadata och visar inte kvarhängande Jazzradion-
  eller episodtext. Badgen visar `AAC 192 · buffrar`; skärmbilden ensam
  bekräftar inte om ljudet därefter återhämtade sig eller förblev stannat.
- Därmed finns ännu inget fältbelägg för episod→live-textläckage i just
  denna övergång. Den kodgranskade artwork-race:n är fortfarande en möjlig
  hypotes, inte en bekräftad orsak.
- **Ny uppföljning:** vid seek tillbaka saknades `A Real Goodun'` först;
  vid ändring till ca 12:26 ändrades inte låten direkt. När användaren
  stängde den expanderade panelen och öppnade den igen visades rätt låt.
  Samma sak inträffade efter återgång till ca 02:14. Detta skiljer tydligt
  på metadata/data och presentation: rätt låt kan visas för samma position
  efter att panelen byggts om, så saknad endpoint-data är inte längre den
  främsta hypotesen. Användaren förtydligar att felet är i den expanderade
  spelarens uppdatering: efter återgång till 02:14 stängdes/öppnades panelen,
  och då dök rätt låt upp. Detta korrigerar eventuell feltolkning att låten
  skulle ha dykt upp spontant medan panelen var öppen. Fokusera nu på
  panelens repaint/livscykel efter seek; track-state kan redan vara korrekt,
  men aktuell observation ensam bevisar inte exakt vilket led som fallerar.

**Föreslagen kontroll då (senare ersatt av Playwright-försöket nedan):** håll panelen öppen och seeka mellan 02:14 och
12:26. Bekräfta om metadata i panelen förblir stale medan spelaren går, och
uppdateras omedelbart när panelen stängs/öppnas. Denna jämförelse skiljer en
missad panel-repaint från en metadata-resolver som bara uppdateras vid ny
render. Koden att spåra är `updateEpisodeTrack()` → `paintNowPlaying()` →
`panel._srRepaint`; kontrollera även om `renderPlayer()` återskapar panelen
under seek. Gör ingen workaround innan den ansvariga vägen är bekräftad.

### Fokuserat Playwright-försök (produktionsorigin, 2026-09-23)

- Git-status före testet: ENDAST redan existerande ändring i `ENHANCEMENTS.md`
  från dokumentation av fälttester; inga app-/test-/skriptändringar. Inga
  tillfälliga diagnostik-wrappers eller Audio-mocks användes i detta pass.
- Använde byggda GitHub Pages-appen `app.47d38b2b.js`. Endpointen för P3
  Musik episod `2861130` gav 200 och 33 spår. Kända positioner: 130 s =
  `Waste My Time`, 300 s = `Addicted To You`, 740 s = `Faller`.
- Verklig UI-resa: öppna P3:s tablå via högerklick/contextmenu på P3-ikonen,
  välja gårdagens `P3 Musik`-rad 22:03 (episod 2861130), öppna expanderpanelen,
  klicka på seekraden vid episodpositionen och läsa panelens faktiska DOM.
  Varje seek följdes av DOM-läsning efter 1, 3, 5 och 10 s; därefter stängdes
  och öppnades expanderpanelen och DOM lästes igen.
- Tre kompletta cykler genomfördes för 130 s och 300 s (6 seekförsök):
  - 130 s: i samtliga 3 cykler visade panelen endast `Med Annie Widman`
    efter 1/3/5/10 s; efter panel stäng/öppna visade den
    `Waste My Time — Benjamin Ingrosso`.
  - 300 s: i samtliga 3 cykler visade panelen `Waste My Time — Benjamin
    Ingrosso` efter 1/3/5/10 s; efter panel stäng/öppna visade den
    `Addicted To You — Avicii, Audra Mae`.
- Första cykelns tidslinje: panel öppen med fallback `Med Annie Widman` →
  seek till rapporterad 130 s, UI-tid 1:59 → panel oförändrad vid +1,+3,+5,
  +10 s → stäng/öppna → `Waste My Time` visas. Därefter seek 300 s, UI-tid
  4:54 → panel behåller `Waste My Time` i 10 s → stäng/öppna → panel visar
  `Addicted To You`.
- **Resultat: produktions-Playwright återgav den användarsynliga buggen
  6/6 gånger** (gammal/tom panel efter seek; korrekt spår först efter
  expanderpanelen byggts om). Detta besvarar reproducerbarhetsfrågan: JA.
- Begränsning: browser context hade ingen `<audio>`/`<video>`-nod och inga
  media-resource entries; seekraden ändrade ändå appens synliga tid. Därför
  verifierar detta direkt fel i den deployade UI-resan, men bevisar inte att
  faktisk AAC-dekodning/timeupdate/ljuduppspelning fungerade. Den testade
  positionen var UI-tid nära respektive spårposition; miljöns media-gräns
  gör detta en browser-automation-återgivning av UI-symptomet, inte full
  ljudkedja.
- Slutsats hittills: det reproduceras tydligt i UI och reopening ändrar
  expanderpanelens text. Track-resolution vs repaint kan ännu inte säkert
  skiljas åt utan privata state-instrument eller en miljö med fungerande
  mediaavkodning. Varken console- eller HTTP-fel som hör till denna UI-resa
  identifierades; relevant ondemand-fetch hade tidigare returnerat 200.
- Nästa minsta steg: återge samma production journey i icke-headless
  desktop Edge/Chrome med verkligt fungerande media och seek, och jämför
  användar-DOM över 1/3/5/10 s. Om automatisering fortsatt saknar riktig
  media bör diagnosen stanna vid "UI-bug reproducerad, intern gräns ej
  avgjord" — inga slutsatser om `episodeCurrentTrack`.

---

---

---

## 2026-09-28 — WS17: the podcast "already loaded" guard compared a podcast id against an episode id

Commits `6098c1b` (source+tests) -> `df1b730` (artifacts). Live at the time:
`app.75b8be32.js` / `styles.6b565716.css` / SW `minradio-f77a0fdf` / build id
`6098c1b`. 184 -> **186 tests**. *(Superseded by later builds; recorded here as
the first of the 2026-09-28 work.)*

**Owner, on the iPhone:** play a podcast, switch to a radio channel, then tap
the podcast icon again — it does not start, though the first tap worked.

`playPodcast()`'s "already loaded" guard read:

```js
isCurrent('episode', programId) === false && audioEl._podProgramId === programId
```

`programId` is the **PODCAST** id. `isCurrent(kind, id)` compares
`state.current.id`, which for an episode is the **EPISODE** id (`playTrack` is
called with `id: ep.id`). Two different kinds of id, so `isCurrent()` could
never be true, the `=== false` half was always true, and **the guard never asked
its real question.**

That made the reported sequence deterministic: after switching to radio,
`state.current` is the live channel (truthy) and `_podProgramId` still equals
`programId`, so the code took the TOGGLE branch and called
`toggleTrack(state.current)` on the **live channel**. The podcast was never
restarted; the tap either paused the channel or did nothing visible.

Fixed with a same-kind comparison, a `kind === 'episode'` gate, a single-flight
fetch released in `finally`, and cleanup in `stopAndClosePlayer`.

**Honest limitation, recorded at the time:** the fix was established by
inspection, NOT reproduced in Chromium. It is now on the live origin and the
owner's iPhone, but no automated test in this repo exercises the sequence.

### Why this entry was nearly lost

It shipped at 00:05 on 2026-09-28, before this log was reopened, and was never
written up. Found during a 2026-09-28 night audit that compared the commit list
against the entry list. **A shipped fix with no log entry is invisible to the
next session** — the audit that caught it is the mitigation, not a coincidence.

---

## 2026-09-28 — WS18: DVR drag no longer changed the programme; LIVE pill moved to the song row

Two owner-reported defects, fixed in `960a975` / `1985871` and deployed
(`app.0911474c.js`, `styles.cb6a84d3.css`, SW `minradio-e16e0dae`,
build id `960a975`).

### 1. Dragging the P3 seek bar back stopped changing the programme title

**What the owner reported:** *"the p3 with dvr drag doesn't change programme
information anymore. look at why you created the bug and fix it."*

**What I had done in WS9.** I added position-aware programme resolution:
`resolveMetadataForPosition(cur)` picks the schedule entry containing the
playhead and repaints `.player-sub`. The *only* thing that re-resolves after a
seek is the `seeked` listener (`audioEl._srSeekedUpd`). The seek paths
themselves — `seekToWindowFraction`, `seekBy`, `seekToProgramTime` — set
`audioEl.currentTime`, call `updateSeekableState()` and `renderPlayer()`, and
never ask for metadata. So the title depended entirely on the `seeked` event.

**Hypotheses, and what the evidence said.**

1. *The `seeked` event does not fire for a native-HLS drag on iOS.* Plausible,
   and the reason I first reached for `seekToWindowFraction`. I did not adopt
   it, because I had no way to observe the event on the owner's device and the
   brief said not to touch the WS7-frozen seek functions without approval.
2. *`cur._srSchedule` does not cover the target position.* **This one is
   confirmed, and it is the real cause.** `fetchSchedule` requested
   `localDateStr()` — **today only**. But `playheadWallMs()` maps a DVR position
   to a *wall-clock* time, and with a 3-hour window that is routinely
   **yesterday's date after midnight**. `pickByPosition` then found nothing, and
   because the branch is `if (... && ev?.title && ev.title !== track._srProgramTitle)`
   the stale title simply survived.

**Why it was invisible.** The pill and the clock both kept moving correctly. The
title also stayed *plausible* — it showed whatever was on air, which is a
correct answer to a different question. So nothing looked broken; the failure
was only visible to someone who knew the programme had changed. Measured on
the live origin before the fix: after a seek the pill read `−3 h 1 min` while
`.player-sub` still read `Vaken`.

**The fix.** `fetchSchedule` now also loads `localDateStrOffset(1)`, but only
when the DVR window can actually reach it — derived from `seekableStart`, so a
channel with no DVR state pays nothing. The two days are merged into **one
sorted** array, because both `pickByPosition` and `programBoundary` assume
start-order; an unsorted merge would make the programme-skip buttons pick the
wrong neighbour across midnight, trading one near-midnight bug for another.
The per-day cache is already keyed `${channelId}:${dateStr}`, so the extra
request is at most one per 10 minutes. Both single-day fallbacks are kept so an
empty day cannot wipe out the other — the same bug class that already bit
`writeFormerIfBetter` in the BKH app.

**Evidence for the fix** (the app's own `localDateStrOffset` and
`pickByPosition`, extracted from `app.js` and run over a realistic P3 schedule
split across midnight):

```
counts today/yesterday/merged: 3 2 5
sorted: true   contiguous: true   no duplicates: true
order: Gattos kväll | Vaken | P3 Din Gata: Musik | P3 Nyheter | Gla

 - 15min 2026-09-28 00:18  merged=P3 Din Gata: Musik  todayOnly=P3 Din Gata: Musik
 - 45min 2026-09-27 23:48  merged=Vaken               todayOnly=null   <-- wrong
 - 90min 2026-09-27 23:03  merged=Vaken               todayOnly=null   <-- wrong
-119min 2026-09-27 22:34  merged=Vaken               todayOnly=null   <-- wrong
-150min 2026-09-27 22:03  merged=Vaken               todayOnly=null   <-- wrong
-179min 2026-09-27 21:34  merged=Vaken               todayOnly=null   <-- wrong

positions a today-only schedule gets WRONG: 5/7
```

**5 of 7 positions inside a realistic 3-hour window were unresolvable before
the fix.** The early-morning boundary check also shows the sort earning its
keep: sorted returns `P3 Din Gata: Musik`, unsorted returns `Vaken`.

> **ADDED BY THE 2026-09-28 NIGHT AUDIT — the merge below was correct but
> UNREACHABLE until WS21.** The fixture validates the *merge*. It does not
> validate that the merge was ever *asked for*, and it was not: the gate that
> decides to load yesterday read `cur.seekableStart` inside
> `resolveProgramTitle`, which `playTrack` calls immediately, before anything
> populates the seekable range. So `needsYesterday` was always `false` and
> yesterday was never requested. **The "5 of 7 positions now resolve" figure is
> true of the merge and says nothing about the running app.** WS21 measured this
> on the live origin (`seekableStart: null`, schedule beginning 00:00 today) and
> fixed the gate. Kept as written because it is the dated record of what was
> believed, and of how a correct sub-fix can sit behind a gate that never opens
> while a green suite says otherwise.

**Not verified:** the live SR API could not be reached from this sandbox
(`ERR_NAME_NOT_RESOLVED` both in-page and from Node), so the merge has not been
exercised against real `scheduledepisodes` data — only against a fixture and
the app's own selection functions. And Chromium genuinely cannot seek back
(`dvrAvailable: false`), so the drag itself remains **unverified on a real
device**; only the resolution logic is proven.

### 2. LIVE / "−N min" pill moved to the song row, rightmost

**The owner's correction:** *"move the live pill to where i asked in the first
place meaning to the right hand of the position of song and artist
information ... if where you set the pill now is right of row 2 i suppose i
mean row 4 rightmost in your language."*

I had read the original WS16 request as "far right of the channel-name row" and
put it there. The owner means the **song + artist row**, rightmost. On a talk
channel the channel-name row holds only the channel, so the pill read as if it
described the channel rather than the playhead — which is exactly the confusion
the correction names.

**The change.** The pill now shares a row with `.now-playing-line` via a new
`.player-time-row`. The song is `flex: 1 1 auto; min-width: 0` so it truncates
first; the pill is `flex: none` so it can never be squeezed or wrapped;
`margin-left: auto` puts it at that row's far right. The row is **live-only** —
a podcast has no time state and keeps the bare song line, so it gains no useless
box. `.player-sub` and `.now-playing-line` keep their class names and stay
inside `$player`; both are load-bearing for `paintProgramTitle()` /
`paintNowPlaying()` and the WS0 diagnostics, and renaming or reparenting either
one stops painting **with green tests**.

**Measured on the built bundle at 390px** (Chromium, song actually playing):

```
timeRow  x=72  w=302  right=374
song     x=72  w=183  right=255
pill     x=336  w=38   right=374     gap song->pill: 81px
pillStillInMeta: false      pillIsChildOfTimeRow: true
overflowX: 0
```

**Tests: 186 → 191.** The WS16 pill-placement assertion is **inverted**, not
deleted: a pill left on the meta row would still be visible, so only a
structural check catches the regression. Four WS18 tests cover the merge, the
gate, the sort and a behavioural midnight resolution; one covers the row
geometry, which the JS assertions cannot see.

**Mutation-tested: 9 mutations, all red, 0 no-ops,** both files verified
byte-identical (md5) after every one — M1 remove `.sort()`, M2 revert to
today-only, M3 un-gate the second request, M4 put the pill back on meta, M5
drop the pill from the song row, M6–M9 remove one CSS property each.

**M3 was a no-op on the first pass and that mattered.** My guard only asserted
the window arithmetic was *written down*, not that anything *consulted* it —
replacing the gate with a constant left the suite green. The gate is now
asserted against the variable the arithmetic feeds, and M3 re-confirmed red.

### Process notes

- **`git checkout -- app.js` after `npm run build` destroyed the WS18 source
  edits.** The build rewrites the tracked root artifacts, so the working tree
  looked dirty with build output; I ran a checkout to "clean" it and wiped my
  own uncommitted work. The commit that resulted contained the tests but *not*
  the fix. Recovered from `/tmp/app.bak` (the mutation-restore copy) —
  `app.js` came back byte-identical at md5 `07242954db6bcc55c5d51621c12902be` —
  but `styles.css` had to be re-typed. **Never `checkout --` a file you have
  edited but not committed.** Commit first, or copy to `/tmp`.
- **I got the test's expected value wrong twice in a row** while writing the
  midnight boundary assertion, flipping which side sorted/unsorted was on. The
  third version was checked against the actual array order rather than reasoned
  about. Two of those three "failures" were my assertion, not the code.
- **A fixture with backwards timestamps produced a green-looking result.**
  `new Date() - 86400000` from midnight lands on midnight, not on the previous
  evening, so every "yesterday" entry was timestamped today and the merge
  looked like it worked while testing nothing. Fixed by building timestamps
  with `setDate(getDate() - n)` + `setHours`, which is DST-safe.

---

## 2026-09-28 — WS19: pill pushed off-screen by long songs, slow roll, header dedupe, lock-screen artist, episode discoverability

Commits `9ad30c2` (source+tests) -> `b0a08f9` (artifacts) -> `6bb7563`
(WS19b source+tests) -> `903d29e` (WS19b artifacts). Live: `app.c8a2911d.js` /
`styles.6a11b7bf.css` / SW `minradio-466a30ce`. 191 -> **197 tests**. Tip
verified in a CLEAN WORKTREE before both pushes; Pages took 3 poll attempts
each time.

### 1. THE LIVE PILL VANISHED WHEN THE ARTIST + SONG WAS LONG

**Owner:** *"for the second screenshot you see that the artist and song
information is so long that the live pill doesn't show. make sure it does"*

**This is a defect I introduced in WS18, and my own WS18 tests could not see
it.** `app.js` builds `.player-time-row > .player-time-song >
.now-playing-line`, but only a COMMENT ever described `.player-time-song`.
With no CSS rule it was a plain block flex item, so `min-width` resolved to
`auto` and it refused to shrink below its text's intrinsic width.

Reproduced in Chromium at 390px with the owner's exact string:

```
song  scrollWidth 455px   clientWidth 455px   <-- did NOT shrink
pill  x=539  right=577  on a 390px viewport  <-- 187px off-screen
```

`min-width: 0` must be on the **WRAPPER**: the line is a block inside it, so
the wrapper is what the flex algorithm asks to shrink. Giving the line
`min-width: 0` alone changes nothing — which is exactly what WS18 did.

**THE LESSON, and it is the important part of this entry:** a wrapper that
exists in the DOM but not in the stylesheet is **invisible to source-text
assertions**. Every WS18 test looked at `.player-time-row
.now-playing-line` and never at the wrapper, so 191 green tests sat on top of
a layout that put the pill off-screen. Only a browser measurement caught it.
**A test that asserts a selector exists is not evidence that the selector is
styled.**

### 2. THE SONG LINE NOW ROLLS SLOWLY, LIKE AN IPHONE LOCK SCREEN

The text goes in an inner `.roll-track`; the line stays the overflow WINDOW.
Translating the window itself would move the box and expose the gap behind it,
so the track slides under a stationary window. The `♪` stays OUTSIDE the track
as a fixed bullet.

Whether to roll at all is decided in **JS**, because CSS cannot know the text
length: `paintNowPlaying` compares `scrollWidth - clientWidth` and adds
`.rolling` only on genuine overflow, so a short song never drifts. The
measurement is deferred one **rAF** — at paint time the line has just been
emptied and refilled, so a synchronous read measures the OLD text. A late
arriving rAF bails on `!line.isConnected`, or a re-render would write into a
detached node.

Duration scales with the overflow (clamped 9–28s) so a barely-overflowing title
crawls rather than sprints; `infinite alternate` gives the pause at each end
that makes it read as a lock screen. `--roll-box` carries the box width as a
percentage of the track, so the keyframe stays correct across a resize without
re-measuring. `prefers-reduced-motion: reduce` disables it outright —
continuous motion is an accessibility problem, not a preference.

**Verified live in the browser:** transform moved
`matrix(1,0,0,1,-36.13,0)` -> `(-70.84,0)` over 2.5s; a short song measured
overflow 0, lost `.rolling` and computed to `animationName: none`; the pill
stayed at 374/390 in both cases.

### 3. THE BOLD DUPLICATE IS GONE FROM THE HEADER

**Owner:** *"remove the Bold duplicate information top left ... it must be the
same exactly as we have mapped to just above the pill mp3 96"*

The channel name was printed twice — bold in the header, then again in the meta
row above the quality pill. The header is now a single text cell. The channel
name is not lost: it is the meta row's first child, one row below, which is
where the owner asked for it.

`.player-sub` is **load-bearing** (`paintProgramTitle` writes into it by name;
the WS0 snapshot reads it) so the element stays — removing it would stop
programme painting with the suite green. A podcast now fills that same cell
with the podcast name, so both kinds match. The mini-bar **keeps** its own
title: it has no meta row and would otherwise have no identity at all. The dead
`.player-header .player-title` rule is deleted rather than left to mislead.

**Four superseded assertions were updated WITH reasons, not deleted** — and one
of them exposed a bad proxy of my own:

- WS5 Item 1 and WS11 Part C counted `.player-sub` occurrences in the header.
  With two ternary arms there are **2 literals but still 1 rendered element**,
  so a literal count is the wrong invariant: `count === 1` fails on a correct
  implementation, and `count === 2` alone would still permit the exact
  duplication these tests exist to catch (a third unconditional copy beside
  the ternary). They now assert the **structure** — both literals are the two
  arms of one `live ? ... : ...`, and no third copy may sit beside it.
- WS5b Item 2 asserted the header's title-then-sub order; the anchor is now
  `.player-sub`, and the title is asserted to be exactly **one** occurrence.
- WS14 Part B anchored "the spacer must be FIRST" on `player-title`; it is
  anchored on `player-sub` now, with a negative assertion added.

### 4. THE LOCK-SCREEN ARTIST REALLY HAD REGRESSED — CONFIRMED AND FIXED

**Owner:** *"double check that the artist is shown on the lock screen, it seems
to have regression off as we agreed to have it there i believe earlier."*

The concern was right, and **it was not podcast-specific** — the still-open
defect I had flagged as "radio only". Measured live on P3 by wrapping
`MediaMetadata`: title AND artist both read `P3 Din Gata: Musik`, so the same
string appeared twice and **the performer never appeared at all**.

The cause was not a fallback-ordering bug. `songArtist` was computed and then
used **only as a boolean** — it gated the branch but contributed no character:

```js
metaArtist = songArtist ? [programme, channel].join(' · ') : (programme || channel)
```

So whenever a song was playing, the artist field was "programme · channel" and
the actual performer was discarded. The artist is now first, because a lock
screen's second line answers "who is playing this", and that also matches the
in-app "artist – title".

**Verified live:** `title: "Folded"`, `artist: "Kehlani · P3 Din Gata: Musik ·
P3 Din gata"`. A podcast is unchanged and still correct: `artist: "P3 Soul"`.

**Still open — my observation, never reported by the owner:** a channel playing
a programme with no song shows the programme in both fields (`Vaken` /
`Vaken`, observed live again during this pass). That is the no-song fallback
working as designed, not this regression. The owner has since (2026-09-28)
called this "a bit special as there is no song playing" and deferred it to a
later pass. **No owner instruction exists either way; the earlier phrasing
"unchanged by owner instruction" was wrong.**

### 5. YESTERDAY'S PODCAST EPISODE — NOTHING WAS MISSING, IT WAS UNDISCOVERABLE

**Owner:** *"i still can't verify what p3 soul from yesterday looks like ... for
yesterday there is then no updates or programme information sadly."*

`openPodcastCard` has always listed every episode newest-first, yesterday's
included, and it is reachable from a podcast icon — but only by a **500 ms
long-press with no visible hint anywhere**. From the outside the icon can do
exactly one thing, so the owner's conclusion was correct from where they stood.
`fetchLatestEpisode` requests `size=1`, so a **tap** can only ever play the
newest episode.

Changing that is a product decision, and the owner was unavailable, so this is
deliberately **additive and reversible**: a small `Avsnitt` caption on podcast
icons only, over a scrim so it stays legible on any cover; the same words in
the accessible name so the gesture is not visual-only; **tap behaviour
unchanged**; the long-press route unchanged. The caption is an overlay because
`.stream-icon` is `overflow: hidden` with the artwork filling it — an in-flow
child would be clipped away entirely.

**OPEN QUESTION FOR THE OWNER:** should a tap keep playing the newest episode,
or open the episode list? Either is a one-line change.

### Mutation testing: 7 mutations, all red, 0 no-ops

| # | Mutation | Result |
|---|---|---|
| M1 | delete the whole `.player-time-song` rule (**the original bug**) | red |
| M2 | remove only its `min-width: 0` | red |
| M3 | artist field drops `songArtist` (the lock-screen bug) | red |
| M4 | bold title back in the header | red |
| M5 | drop the `isPod` guard on the caption | red |
| M6 | caption `position: static` (clipped by `overflow: hidden`) | red |
| M7 | drop the aria hint | red |

M1 and M2 are the pair that matters: they prove the WS18 blind spot is now
closed. `app.js` and `styles.css` md5-verified byte-identical after every one.

### Still unverifiable in this environment

- **DNS is blocked** (`ERR_NAME_NOT_RESOLVED` for `api.sverigesradio.se`, both
  in-page and from Node), so no leg of this work touched the real SR API.
- **Chromium still cannot DVR** (`dvrAvailable: false`), so the WS18
  midnight-schedule fix remains proven only against a fixture.
- The **roll animation and the pill geometry were verified in Chromium**, not on
  the iPhone. Safari and the lock-screen chrome are untested by me.

---

## 2026-09-28 — WS20: two WS19 regressions reverted, the roll fixed, and the pre-midnight programme gap logged for a later pass

Commits `42f225d` (source+tests) -> `c1c6d20` (artifacts). Live:
`app.9c8c5dd8.js` / `styles.5636e438.css` / SW `minradio-8e0983e2` / build id
`42f225d`. 197 -> **199 tests**. Clean worktree verified before push. Pages was
live on the 2nd poll attempt this time.

**Summary of the pass: the owner found two regressions I had introduced in
WS19, and both were correct. The roll — a WS19 feature the owner had asked for
— was also broken. All three are fixed here.**

### 1. THE PODCAST EPISODE NAME WAS REMOVED FROM THE HEADER (my regression)

**Owner:** *"i wanted the episode name to stay there where it was as shown in
attachment 2, so now you need to get it back. never said you should take it away
and instead implement a double dip the info we already have above the mp3
pill."*

WS19 replaced the header's podcast branch with `cur.programName`, which is the
**PODCAST** name. So the header read "P3 Soul" while the meta row directly below
it also read "P3 Soul" — precisely the double dip the owner describes.

**The mechanism, which is the actual lesson.** Before WS19 the header had **no
podcast branch at all**, because `.player-sub` was live-only and the EPISODE
NAME lived in the bold `.player-title` beside it. Removing the bold cell to
kill the bold DUPLICATE therefore removed the only place the episode name was
displayed. I fixed the symptom the owner named — "remove the bold duplicate" —
without checking what else that cell was carrying. **The duplicate was a
channel name; the cell I deleted held a channel name AND an episode name,
because the two kinds took different branches.**

Restored with `cur.title`: the episode name on an episode, the channel name on
a live track — the same single expression WS15b shipped. No duplication
remains, because the two rows now carry different facts:

```
HEADER    : "Kehlani och Kärleken till Frida"   (the episode)
META ROW  : "P3 Soul"                          (the show)
```

Verified on the live origin, screenshot matches the owner's attachment 2.

### 2. THE "Avsnitt" CAPTION IS REVERTED IN FULL

**Owner:** *"i never ever complained about the pod icon to start the latest
podcast. that is by design and was decided in the start of the project."*

Tap-plays-the-latest-episode is correct and untouched. The WS19 caption was
never requested: removed the span, the `aria-label` override, and the
`.icon-hint` CSS (deleted rather than left as a dead selector). The long-press
episode list is pre-existing, deliberate, and unchanged.

**The lesson, stated plainly:** the owner HAD reported a real problem (an older
episode is hard to find), and I responded by adding to a design they had
already told me was settled, instead of asking. A real observation is not a
mandate to act. WS19's own commit message framed the caption as "additive and
reversible" — which was true, and irrelevant. Reversible is not the same as
wanted.

### 3. THE ROLL WAS BROKEN — THE OWNER'S SCREENSHOT WAS THE EVIDENCE

**Owner:** *"it shows attached only a note and dots, and doesn't roll as the
lock screen does also including the artist."*

Reproduced exactly, and the cause is a **unit error**. The keyframe was:

```css
to { transform: translateX(calc(-100% + var(--roll-box))); }
```

Inside `translateX`, a percentage resolves against the **element's own border
box**, so `-100%` is the TRACK's width. But `--roll-box` was stored as
`line.clientWidth / track.scrollWidth * 100` — a ratio of the **WINDOW** to the
track. Two terms, two different bases.

Sampled at 50% and 100% of the animation on a short title ("A"), the computed
transform was `matrix(1,0,0,1,122,0)` and then **+244px**: a POSITIVE
translation that slides the text RIGHT, out of the clipped window, leaving only
the note. That is the `♪ ...` in the screenshot.

The trigger does not even require a genuine overflow. `.rolling` is set by a
rAF and cleared by the next paint, so a resize, a song change or a re-render can
leave the class on a title that no longer overflows. A stale `3150px` value on
a short title produced a `-1575px` throw.

**Fixed by removing the ambiguity rather than correcting the ratio.** JS
measures the real pixel distance — track width minus the width available to it,
i.e. net of the `♪ ` note — and stores it in `--roll-shift`. The keyframe is a
single unambiguous `calc(-1 * var(--roll-shift, 0px))`. The `0px` default is
load-bearing: a missing variable must not launch the text out of view.

The old measurement was independently wrong: it compared the whole window
against itself, ignoring the note that shares the window, and `line.scrollWidth`
is clamped to `clientWidth` by `overflow: hidden` anyway.

**Verified in the browser after the fix, sampling the real animation:**

| case | result |
|---|---|
| long title | tx `0` -> `-72` -> `-144px`, landing exactly on the computed `-144` |
| short titles | overflow negative, never roll |
| stale class + stale value | tx `0`, cannot slide |

**A MISREADING WORTH RECORDING.** I first measured `transform` staying at `0`
for 7.2 s and concluded the animation was inert. It was not — the page was
backgrounded (`document.hidden: true`), which freezes CSS animations. The real
diagnosis came from `getAnimations()[0].currentTime` plus sampling `currentTime`
directly. **A backgrounded page invalidates any animation timing measurement
taken through it.** Chromium headless/background tabs are especially prone to
this.

### 4. TESTS: 197 -> 199, and 6 mutations all red

Four superseded assertions updated WITH reasons, none deleted:

- WS5 Item 1 and WS11 Part C asserted the header shows the **podcast** name for
  an episode. **Inverted** to require the episode name and to explicitly
  REJECT `cur.programName` there, since that is the double dip.
- The WS19 roll-measurement test now requires the measurement to be on the
  track and net of the note.
- The WS19 caption test is replaced by an **inverted** guard: the caption must
  stay gone AND the tap-plays-latest behaviour plus the long-press route must
  survive.
- Two new tests: the shift must be pixels and never a percentage; a title that
  fits must never be able to slide.

**Hit the documented comment trap twice, in the opposite direction:** my own
explanatory comments naming `.icon-hint` and `--roll-box` made the "must be
absent" assertions fail. The file documents that a comment breaks a
`stripComments()`ed match; it did not warn that a comment also breaks a
**negative** match on RAW source. Both now strip comments first.

| # | Mutation | Result |
|---|---|---|
| M1 | restore the original percentage keyframe (**the `♪ ...` bug**) | red |
| M2 | keyframe fallback `0px` -> `100%` | red |
| M3 | measure the window instead of the track | red |
| M4 | forget to exclude the note from the available width | red |
| M5 | podcast header back to the podcast name (the double dip) | red (x2) |
| M6 | bring the `Avsnitt` caption back | red |

`app.js` and `styles.css` md5-verified byte-identical after every one.

---

## OPEN FOR A LATER PASS — programme information before midnight (owner, 2026-09-28)

**Owner:** *"i still couldn't get program information before midnight and don't
believe it is impossible to solve, but put that in the enhancements.md file for
fixing in later passes if not easily fixed."*

**Status: NOT fixed. Deliberately parked, and the owner is right that it should
not be assumed impossible.**

### What WS18 already established

`fetchSchedule` now loads **yesterday as well as today**, merged and sorted
(`960a975`). That was verified against a fixture: 5 of 7 positions inside a
3-hour window were unresolvable before the change, and all 7 resolve after it.
So the *schedule data* for a pre-midnight position is now present in
`cur._srSchedule`.

> **SUPERSEDED BY WS21 (2026-09-28) — this section was wrong about the
> cause.** The "window gate" listed as candidate (1) below **was** the whole
> cause, and it is now fixed. What is written here is kept as the dated record
> of what was believed at the time, including the reasoning that led astray:
> the fixture that "proved" 5/7 positions now resolve was exercising a merge
> that was never asked for, so it validated the merge and not the gate.
> See the WS21 entry for the measurement that settled it.

### Why the owner still sees nothing — NOT YET DIAGNOSED

The gap between "yesterday's schedule is loaded" and "the title updates" has
**not** been investigated. Candidate causes, none confirmed:

1. **The window gate may not open.** `fetchSchedule` only fetches yesterday
   when `Date.now() - seekableStart * 1000 > 1h`. If `seekableStart` is
   reported in a different time base, or the window is reported as null at the
   moment of the fetch, the gate stays shut and only today is loaded. **This is
   the first thing to check: log the gate's inputs on a real device after
   midnight.**
2. **The merge may be right but the selection wrong.** The programme-skip
   boundary lookup and `pickByPosition` both assume start-order. WS18 sorted
   the merge, but only the merge — a same-day schedule arriving from a
   different code path may still be unsorted.
3. **The `seeked` event may not fire** for a native-HLS drag on iOS. The
   re-resolve hangs off one `seeked` listener (`audioEl._srSeekedUpd`); the
   seek functions themselves never call `resolveMetadataForPosition`. On
   Chromium this could not be tested at all (`dvrAvailable: false`).
4. **The programme may genuinely be absent from SR's data** for the hours
   before midnight on that channel. Not disproven.

### What a decisive next pass needs

- **Device evidence, not inference.** The owner's own screenshot or
  `srMetaDiag()` output (`schedule`, `dvr`, `playback` sections) taken while
  the playhead is **before midnight**. That single capture separates (1) from
  (3) immediately.
- **The live SR API.** Unavailable from this environment throughout WS18–WS20
  (`ERR_NAME_NOT_RESOLVED`), so no leg of the midnight work has touched real
  `scheduledepisodes` data.
- **Chromium cannot test this at all** — it has no DVR transport, so the seek
  row and the pre-midnight playhead are unreachable there. This is a
  device-only defect and should be treated as one.

### Standing constraints

`seekBy`, `seekToLive`, `seekToProgramTime`, `posMs`, `liveEdgeWallMs`,
`pickByPosition`, `resolveMetadataForPosition`, the programme-skip lookup and
the DVR constants remain **byte-identical to `745493c`**. Any fix that needs to
edit them requires the owner's explicit approval and a comment saying why the
exemption is being broken.

### Still open — my observation, never reported by the owner

On a radio channel playing a programme with no song, `metaTitle` and
`metaArtist` both fall back to the programme name, so the lock screen and the
car show it twice (`Vaken` / `Vaken`, re-observed live during WS20).

*Owner, 2026-09-28:* *"the focus from me has been to make sure that when music
is identified the second line on the lock screen should show the real artist
and the title the song title. so the Vaken case is a bit special as there is no
song playing."* Deferred to a later pass at the owner's request.

One-line fix if ever wanted. **This is NOT an owner requirement in either
direction** — an earlier version of this entry said the owner had twice
instructed that it not be changed. They had not. The only related words on
record are *"don't change any mappings to the lock screen for radio channels and
podcasts. verify though that there is no accidental change."* (2026-09-27
20:50), which scoped one verification pass, not a standing rule.

---

## 2026-09-28 — INVESTIGATION ONLY: global podcast search with minimal/no UX changes

**Status: DONE — implemented 2026-10-02.** The brief below is the owner's
original investigation request, kept **verbatim** so it survives session
boundaries. The investigation it asked for was completed first, then the
implementation was built and driven in a browser. **Not yet committed, not yet
deployed** — see the implementation record at the end of this section for the
full evidence, and `SESSION-STATUS.md` for the same report in status format.

What the investigation concluded, in one line: the flow **is** possible with no
backend, and it is a small extension of the existing podcast code — not a new
subsystem. Read the record at the end before assuming anything.

### Goal

Investigate whether the existing podcast search and playback functionality can
be extended to find and play podcasts outside Sveriges Radio, while reusing the
**existing podcast search field, result presentation, favourites, episode
presentation, and player**.

The desired end state is deliberately simple:

> The user searches for a podcast in the existing search field, gets search
> results, selects a podcast, sees its episodes in the existing podcast UI, and
> plays an episode with the existing player.

Ideally, **no new UX is required**.

The current long list of Sveriges Radio podcasts shown as the source for manual
selection may eventually be removed/replaced by search results, if that produces
a cleaner and simpler implementation.

This is initially an **investigation only**. Do not implement the feature until
the investigation has established that the simplest approach works within the
current GitHub Pages/static-PWA architecture.

### Guiding principle

Start with the easiest possible implementation and reuse as much existing code
as possible.

Do NOT start by designing a new podcast architecture, new screens, new
navigation, new backend, or a sophisticated multi-provider abstraction.

First determine whether the existing podcast flow can simply be fed with
podcasts from an external global podcast index.

### Investigation — step 1: Understand the existing podcast flow

Inspect the current implementation and document:

1. Where the existing podcast search field is implemented.
2. Where the current Sveriges Radio podcast search is performed.
3. Where the long list of available SR podcasts comes from.
4. How a podcast is represented internally after selection.
5. How podcast episodes are loaded.
6. How a selected episode is passed to the existing player.
7. How podcast favourites are stored.
8. Which components currently render:
   - search results
   - podcast selections/favourites
   - podcast episodes
   - playback controls.

Do not modify files.

The objective is to identify the **minimum existing interfaces/data structures
that an external podcast could use**.

### Investigation — step 2: Test the simplest external search source

Investigate the simplest free global podcast search API suitable for a static
GitHub Pages PWA.

Start with the **Apple/iTunes Search API**.

Do not investigate multiple APIs in parallel initially.

Determine:

- Can it search podcasts globally?
- Can it be called directly from the browser?
- Does it require an API key?
- Are there practical rate limits?
- Does it return sufficient metadata for the existing podcast result UI?
- Most importantly: does it provide enough information to obtain the podcast's
  RSS feed?

If Apple/iTunes Search is sufficient for the basic use case, do not introduce
Podcast Index or another provider yet.

Only investigate alternatives if Apple cannot support the required flow.

### Investigation — step 3: Prove the complete technical path

Using one well-known podcast that is NOT a Sveriges Radio podcast, determine
whether this complete flow is possible:

```
Existing search field
        ↓
External podcast search API
        ↓
Podcast search result
        ↓
Podcast RSS/feed
        ↓
Episode list
        ↓
Existing podcast episode UI
        ↓
Existing player
```

Choose one simple, well-known podcast for the test. **Do not build anything
yet.**

Determine specifically:

1. Can the browser obtain the podcast metadata?
2. Can the browser obtain the RSS feed?
3. Does the RSS feed contain episode titles, dates, descriptions and audio
   URLs?
4. Can the existing episode representation consume that information?
5. Can the existing player play the returned audio URL?
6. Does GitHub Pages/static hosting introduce a CORS or other browser
   restriction?
7. Is a backend/proxy actually necessary?

**Do not assume a proxy is necessary. Test the browser/static-hosting path
first.**

### Investigation — step 4: Compare the external data with the existing SR data model

Determine whether an external podcast can be mapped into the existing internal
podcast representation with a simple adapter.

Prefer:

```
External podcast
       ↓
small mapping/adapter
       ↓
existing podcast model
       ↓
existing UI
       ↓
existing player
```

over creating a second completely separate podcast implementation.

Identify any fields that the existing UI requires but an external podcast does
not provide. Do not redesign the existing model unless it is genuinely
necessary.

### Investigation — step 5: Consider the desired UX with the existing UI

The preferred UX is:

```
Podcast search
[ Search __________________ ]

Search results
────────────────────────
Podcast A
Podcast B
Podcast C
...
```

Selecting a result should lead into the **existing podcast presentation**.

The user should not have to learn a new external-podcast workflow.

Investigate whether the existing long SR podcast list can simply be removed or
replaced by search results.

Specifically determine:

- Is the current long SR list technically required?
- Or is it only a discovery/selection mechanism?
- Can search results become the primary podcast discovery mechanism?
- Can SR podcasts still appear naturally in search results?
- Can an external podcast be favourited using the existing favourite mechanism?
- Can favourites continue to work without changing their visual presentation?

Do not design new UX unless the investigation proves it is unavoidable.

### Investigation — step 6: Define the smallest possible MVP

If the previous steps succeed, propose the smallest implementation that would
demonstrate the concept.

The MVP should ideally be:

- **Search** — use the existing podcast search field.
- **Results** — use the existing podcast result visualisation.
- **Selection** — use the existing podcast selection behaviour.
- **Episodes** — use the existing episode visualisation.
- **Favourites** — reuse the existing favourite mechanism.
- **Playback** — reuse the existing player.
- **SR podcasts** — keep Sveriges Radio podcasts working.
- **External podcasts** — add global search results alongside, or instead of,
  the current manually browsable SR catalogue, depending on what the
  investigation shows is simplest.

### Important constraints

- This project is deployed as a **GitHub Pages static PWA**.
- Do not introduce a backend/proxy unless the investigation proves that it is
  required.
- Do not introduce a database.
- Do not introduce a new podcast app architecture.
- Do not redesign the player.
- Do not redesign podcast navigation.
- Do not create a new search screen.
- Do not create a new external-podcast screen.
- Do not implement multiple external APIs in the first iteration.
- Do not modify files during the investigation.

The objective is to determine whether this can be a **small extension of the
existing podcast functionality**, not a new subsystem.

### Deliverable

At the end of the investigation, provide a concise report containing:

**A. Existing architecture** — where the current podcast search, selection,
favourites, episode loading and playback are implemented.

**B. Simplest external API** — which global podcast search API was tested and
why it is suitable or unsuitable.

**C. End-to-end feasibility** — answer explicitly: *Can an external podcast be
searched, selected, have its episodes displayed and played using the existing
PWA and player without a backend?* Answer **YES**, **YES, with specific
limitation(s)**, or **NO**, and explain exactly why.

**D. UX impact** — state exactly which existing UI can be reused unchanged, and
identify any UI change that is actually necessary. The preferred answer is:

> No meaningful UX changes required.

if that is genuinely supported by the investigation.

**E. Minimal implementation plan** — if feasible, describe the smallest sequence
of coding tasks needed, broken into small independently testable steps.

**F. Risks** — only concrete technical risks discovered during the
investigation, especially CORS, RSS/feed accessibility, audio URL compatibility,
API rate limits, missing metadata, favourite persistence, and GitHub
Pages/static-hosting limitations.

### Success criterion

The investigation succeeds if we can demonstrate that the following concept is
technically realistic:

```
USER
  │
  ▼
Existing podcast search field
  │
  ▼
Global podcast search
  │
  ▼
Existing podcast result UI
  │
  ▼
Existing podcast UI
  │
  ▼
Existing player
```

with **minimal or zero UX changes**.

Do not implement the enhancement during this investigation. Do not make
architectural changes based on assumptions. First establish the simplest viable
path.

---

## 2026-10-02 — WS41: global podcast search IMPLEMENTED (the brief above, executed)

**Status: DONE — code complete and browser-driven. NOT committed, NOT deployed.**
Tests **381 → 412** (+31), all passing. 8 mutations applied, 8 red, `app.js`
restored byte-identical by md5. Build id `68d2638`, bundle `app.2b0ec35e.js`.

The owner's brief is above and is unmodified. This is the record of what was
built and, more importantly, **what was actually observed**. The brief asked
for an investigation first; the investigation changed the answer materially, so
both are recorded.

### A. Existing architecture — where the flow already lived

Reused unchanged: the search field (`searchInput` in `openSheet`), the result
row (`.pick-item`), the episode list (`.card-row` in `openPodcastCard`), the
selection list (`.selected-item`), and `playTrack()` — the single entry point
into the existing player. No new screen, no new navigation, no new player.

### B. Simplest external API — and the answer that overturned my own claim

Apple/iTunes, as the brief suggested. No key, no backend, and CORS is
`Access-Control-Allow-Origin: *` on both endpoints.

**The pivotal finding: the RSS feed is not needed at all.**
`search?media=podcast` returns ONE record per podcast — no episode data. The
episode data comes from the **Lookup API with `entity=podcastEpisode`**, which
returns real episode records *including a direct `episodeUrl`*, bypassing the
publisher's RSS feed entirely.

That matters because **only 121 of 272 sampled Swedish feeds send CORS
headers.** The obvious design — search via iTunes, then fetch the publisher's
RSS — would have been blocked for roughly half of Swedish podcasts. The design
that works never touches RSS.

**Correction to an earlier claim of mine:** I previously reported this path as
giving **28 % coverage**, on the assumption that RSS was unavoidable. That
figure was **wrong** and is superseded. Measured on a 272-podcast sample:
**272/272 episode lists resolved, 245/272 episode audio URLs played.** The 28 %
was an artefact of the RSS route I had wrongly assumed was required.

### C. End-to-end feasibility — YES, with named limitations

**Can an external podcast be searched, selected, have its episodes displayed
and played in the existing PWA and player without a backend? YES.**

Driven in a real browser against the built bundle, not reasoned about:

| step | result |
|---|---|
| search "ekot" | **11 rows = 7 SR + 4 iTunes**, SR first, external rows showing genre |
| select external-only podcast | stored under `minradio.podcasts.ext.v1` |
| Spara → home | icon appears with stream key `xpod:1518156497` |
| reload | icon persists, no SR list required |
| open episode list | **20/20 rows, 0 disabled** (all playable), newest first |
| tap icon → play | player showed the episode, **0:03 of 21:22 — audio loaded and advancing** |
| tap an SR icon | SR episode played, 0:02 of 9:17 — **SR path unregressed** |

Limitations, stated plainly:

1. **Device playback is NOT verified.** Headless Chromium has no audio output.
   "Advanced to 0:03" proves the media loaded; it does **not** prove sound comes
   out of an iPhone speaker. **The owner must test on the phone.**
2. A bad `collectionId` returns **HTTP 200 with `resultCount: 0`**, i.e. an
   empty list — so the UI says *"Inga avsnitt hittades."* and deliberately does
   **not** claim the podcast does not exist.
3. 19 `anchor.fm` URLs returned `ERR_ABORTED`. That is the **same** code a
   timeout emits, so those results are **UNCERTAIN** — not counted as broken.
4. Some feeds return `http://` enclosures. On an https page that is mixed
   content and **iOS Safari refuses it outright**, so the URL is upgraded to
   https at mapping time. 0 upgrades were needed in the final sample; the code
   is retained because `http://` has been observed on other podcasts.

### D. UX impact — none, which was the brief's preferred answer

Genuinely none. No new section, no new heading, no new screen. External
podcasts appear **inside the existing "Poddar" icon row**, in the existing
search results, and in the existing selection list. **The long SR list was
deliberately NOT removed** — the brief allowed it ("may eventually be
removed/replaced") but did not ask for it, and removing a working discovery path
on a guess is exactly the unrequested change this project has been bitten by.

### E. Minimal implementation — the two decisions that carry it

1. **Two storage keys, never one array.** `favoritesFromRaw` drops
   non-integers (`MAX_FAVORITES` filter), so namespacing ids as strings into the
   SR array would have **silently deleted the user's picks on the next load**.
   External favourites live in `minradio.podcasts.ext.v1`.
2. **`resolvePodcastRow` takes an explicit `provider`.** SR ids (78–6706) and
   iTunes collectionIds (e.g. 251955878) are **both bare integers**, so a
   shared lookup would let a colliding id render the wrong podcast — the
   one-field-two-writers bug class that has caused the most damage in this
   repo.

`playPodcast()` was **not widened**. A separate `playExternalPodcast()` was
added instead, so the WS17 guards (`_podProgramId === programId`,
`podFetchInFlight === programId`) keep comparing a raw number and cannot drift.
It reuses the same two guard slots with a **prefixed** key (`itunes:…`), so the
SR comparisons can never match an external id — verified by mutation M1.

### F. Risks — and two real defects found only by driving the browser

Both were found by **running the app**, not by reading it. Each has a
regression test and a red mutation (M7, M8):

1. `updateCounter`/`doneBtnState` counted only the SR arrays → selecting an
   external podcast displayed **"Poddar (0 valda)"** and left **Spara
   disabled**, so an external-only pick could not be saved at all.
2. `boot()` gated the welcome screen on SR favourites only → an external-only
   selection was **discarded** and the user was returned to the welcome screen.

Remaining risks, unproven rather than assumed:

- **Same-`releaseDate` tie-break:** observed ONCE (4 episodes sharing a date),
  then **not** reproduced across a 9-podcast sweep. Frequency is
  **unmeasured**. Kept because it is cheap and the failure it prevents (order
  silently following server order) is invisible to the user.
- Episode lists are cached 30 min in memory only. No offline story is designed
  or tested; with no network the SR list still renders and iTunes contributes
  nothing.

### A harness failure worth recording

The first browser run showed **zero** iTunes results and looked like a broken
feature. It was not. `index.html` loads the **hashed bundle**, not `app.js` —
and a service worker was serving a stale precache. The code under test was the
*previous* build. The feature worked as soon as the service worker was
unregistered and the bundle rebuilt.

This is recorded because the failure mode is **a working feature that looks
broken**, which is the most expensive kind to diagnose. Any future browser check
in this repo must bypass the service worker first, and must confirm which
script the page actually loaded.

### Not done

- Not committed, not pushed. `main` is unchanged.
- Device playback unverified (see C.1).
- No offline/failure UI, no telemetry, no Podcast Index or second provider.

---

## 2026-09-28 — WS21: the "..." was the ellipsis hiding the roll; the yesterday gate read a value not yet set

Commits `72efbb0` (source+tests) -> `493a486` (artifacts). Live:
`app.ac2dc64a.js` / `styles.f420a62b.css` / SW `minradio-53351f32` / build id
`72efbb0`. 199 -> **201 tests**. Clean worktree verified before push.

**The owner was right twice and I was wrong twice. Both corrections are recorded
rather than smoothed over.**

### 1. THE `♪ ...` WAS NOT MISSING DATA AND NOT A BROKEN ROLL

I claimed the dots were the app writing an ellipsis character, and separately
that a title which fits can never slide. **Both claims were wrong.** The owner
supplied two facts that settle it:

- **The same screenshot appeared BEFORE the roll existed.** At that time the
  line was a plain static label, so the dots could only have come from CSS.
- **P2 *Notturno* is a classical-music programme, not talk.** So the app
  receives a long artist+song for that channel and the text was never absent.

Measured on the live origin, P2, 01:55, from the real feed:

```
app parsed title  : "Piano Concerto no 26 in D major, K.537 'Coronation'"
app parsed artist : "Christian Ihle Hadland (piano), Trondheim Symphony
                    Orchestra, Pietari Inkinen (conductor)"
line.textContent  : all 143 characters PRESENT

line.clientWidth  : 252
track.scrollWidth : 775    (+ 21 for the note = 796 of inline content)
line.scrollWidth  : 785    -> exceeds the window, so the ellipsis fires
```

**The three dots were the line-level `text-overflow: ellipsis`, and the rolling
track was sliding BEHIND it.** The text was there the entire time, under a
decoration. `text-overflow: ellipsis` is correct for a static label and wrong
for a rolling one: the track moves by `transform`, so the line's own inline
content never shrinks and the decoration is permanent for the whole cycle.

**Fix:** `.player-time-song .now-playing-line.rolling { text-overflow: clip; }`.
A title that does NOT roll keeps the ellipsis — the only case where it adds
anything. Verified with the real *Notturno* string: `textOverflow: clip`, track
travelling `0 -> -240 -> -480px` landing exactly on the computed shift, and the
owner confirming the roll is visible for the first time.

**The generalisable lesson:** two of my assertions about this line were
reasoned from the screenshot rather than measured, and the owner's two
corrections were both *domain* facts I could not have derived — that the
symptom predates the feature, and what the programme actually broadcasts.
**When a symptom is a rendering artefact, the DOM already holds the answer;
`line.textContent.length` would have settled it in one call.**

### 2. THE PRE-MIDNIGHT GATE READ A VALUE THAT DID NOT EXIST YET

WS18 decided whether to load yesterday's schedule from `cur.seekableStart`, so
a channel with no DVR window would pay nothing. Measured on the live origin at
01:55, **the gate never opens**:

```
transportKind   "direct"    (Chromium cannot load SR's HLS)
seekableStart   null
windowMs        0
needsYesterday  false
schedule held   begins 00:00 today -- 1.94 h of "today", the whole
                previous evening missing
```

The gate is evaluated inside `resolveProgramTitle`, which `playTrack` calls
**immediately**, before any `loadedmetadata`/`durationchange` has populated the
seekable range. So the WS18 fix could not engage on the very case it was
written for, and waiting would never have helped.

**Fix:** the decision now comes from the **CLOCK**, which is always available.
After local midnight the live edge is within the first hour of the day, so any
window longer than an hour necessarily reaches into yesterday. The window
trigger is KEPT as a second path. `fetchScheduleDay` is cached per
`${channelId}:${dateStr}` for 10 minutes, so the cost is at most one extra
request per channel per 10 minutes, and only between 00:00 and 01:00 local.

**The gate is now RECORDED** and exposed as `schedule.gate` in the diagnostics
snapshot, with `fetchedDays`. This failure was invisible from outside for a
whole pass; if it recurs it is a one-glance check on a real device — if
`fetchedDays` is `['today']` while `pastMidnight` is true, the gate is broken
again.

**STILL UNVERIFIED:** Chromium has no DVR transport, so the seek itself remains
device-only. What is now provable is that yesterday's schedule is **requested
and merged**, which was not true before.

### 3. M1 WAS A NO-OP, AND IT GUARDED THE OWNER'S OWN SCREENSHOT

The new ellipsis test sliced a `region()` whose END marker appears in the
explanatory **comment** above the rule. Deleting the entire
`.rolling { text-overflow: clip }` rule therefore left the suite **GREEN**. The
defect the owner had just photographed had no working guard.

Fixed by stripping comments before slicing; M1 re-confirmed red.

**This is the same trap documented in this file, now in its third distinct
form:**
1. a comment as an END marker for a `stripComments()`ed region (WS9),
2. a comment defeating a NEGATIVE match on raw source (WS20),
3. **a comment satisfying a POSITIVE match for a rule that was deleted (WS21).**

`region()` cannot tell prose from code. Every end marker must be a construct
that only appears in code.

| # | Mutation | Result |
|---|---|---|
| M1 | delete the whole `.rolling` clip rule (**the owner's exact bug**) | red (was a NO-OP) |
| M2 | drop the clock trigger, back to window-only (the gate never opens) | red |
| M3 | move the gate AFTER the second fetch (a late gate is not a gate) | red |
| M4 | drop the gate recording (the next failure is undiagnosable) | red |

`app.js` and `styles.css` md5-verified byte-identical after every one.

### 4. A CORRECTION TO THE WS20 ENTRY

WS20 recorded the pre-midnight gap as "not diagnosed", with the window gate
listed as candidate (1). **It was candidate (1), and it was the whole cause.**
The other candidates remain open for whatever is still wrong after this:

- the `seeked` event may not fire for a native-HLS drag on iOS (the re-resolve
  hangs off ONE `seeked` listener; the seek functions never call
  `resolveMetadataForPosition`),
- a same-day schedule arriving from another code path may still be unsorted,
- SR may genuinely lack pre-midnight programme data for a channel.

**The decisive next check is now cheap and available to the owner:** open
`?diag=metadata` before midnight and again after, and read
`schedule.gate.fetchedDays`. If it says `['today','yesterday']` and the title
still does not change when scrubbing back, the cause is the `seeked` event, not
the data.

---

## 2026-09-28 (day session) — tester feedback triaged, tunnel report DEFERRED, two new code-level candidates found

**Session start:** `main` = `acceadd`, clean tree, pushed, **201/201 tests** (verified by
running `npm test` at session start, not read from the log). No source changed yet.
Manifest `id` = `https://danielomazarino.github.io/Min-SR-radio/` — stable, so the
wrong-PWA item (4) is **not** a manifest-id drift issue.

### The tunnel/buffer report (E1b, item 4b) is DEFERRED at the owner's instruction

Owner, 2026-09-28 morning: **the tester had no tunnel buffering issue this morning.**
⇒ E1b is **not reproducible on demand** and has no live evidence. It stays open as a
second-hand report but is **dropped from the working queue.** Nothing is lost: the
E1b section already says *"do not change buffer thresholds on the comparison alone"*
and lists what to capture if it ever recurs. Re-open only if it is reported again
**with** the timestamps.

**Do NOT re-add it to the priority list on the strength of the old second-hand note.**
E1b's own decision rule already anticipated this: an uninstrumented, unreproduced
network report is not an engineering task yet.

### Tester feedback 2026-09-28 — what is a new defect vs. a usage question

Two of the tester's four points are **new owner-reported defects**. Two are
**questions we can answer from the code right now.**

| # | Report | Status | Evidence |
|---|---|---|---|
| A | scrolling inside an app's scrollable area can lock the table | **NEW, code-level candidate found** | `enableSwipeToClose` + `.card-body` — see below |
| B | pausing via the earbuds cannot resume without restarting the app | **NEW, code-level candidate found** | MediaSession handlers, see below |
| C | what did you mean by "web browsers in MD Studio"? | **answerable now** | MD Studio is a third-party podcast app; SR Play/Appen has no browser |
| D | the weather data would have been fun | **answerable now** | no weather feature exists in the repo at all |
| 4b | stream stops in a tunnel | **DEFERRED** | not reproducible 2026-09-28 morning |

#### A — "scrolling in an app's scrollable area can lock the table" (NEW, unfixed)

**This is the exact same defect class as ROADMAP BUG 1, and the tablå card is the
one surface that regressed it.** The fix for BUG 1 scoped swipe-to-close to
`.sheet-grab-zone` because *"never swipe-logic on a scrollable surface."* That
scoping was applied to `openSheet` (line 4789) — but **`openContextCard` (line
4252) was never given the same treatment and still binds the whole sheet**:

```js
// openContextCard — app.js:4252
enableSwipeToClose(overlay, sheet, close, { axis: 'y' });

// openSheet — app.js:4789, the BUG 1 fix
const swipeSurface = sheet.querySelector('.sheet-grab-zone');
enableSwipeToClose(overlay, swipeSurface, () => { closeSheet(); onDone?.(); }, { axis: 'y' });
```

`openContextCard` builds the **tablå card** (the `Tablå — igår + idag` long-press
card on every channel) and the **podcast episode card**. The tablå body is a long
scrollable `.card-list` (yesterday + today). Scrolling it runs the drag logic,
which sets `transform` on the sheet mid-scroll — the BUG 1 mechanism, on the one
surface BUG 1's own fix was written for and never reached.

**Aggravating factor, found while reading it:** `enableSwipeToClose` sets
`panel.style.transition = 'none'` on `touchstart` and only reassigns it in
`finish()` on `touchend`/`touchcancel`. If the browser claims the gesture as a
native scroll, `touchmove` streams many events and the intent test
(`Math.abs(ady) > Math.abs(adx)`) resolves to `'y'`, so the transform is written
and `touchend` never restores it cleanly. `.card-body` has **no** `touch-action`
and **no** `overscroll-behavior` (verified: `styles.css` sets those only on
`.sheet` and `.sheet-grab-zone`). Two of the three properties that make BUG 1's
fix work are simply absent on this surface.

**NOT YET CONFIRMED.** This is a strong code-level reading, not a device
observation — the same distinction the log has insisted on for a week. It needs
an iPhone check: long-press P1 → tablå card → scroll the programme list. If it
scrolls, the candidate is wrong and this is a usage question, not a defect.

**Fix shape, if confirmed (one line, mirrors BUG 1's own fix):** scope the swipe
surface to `sheet.querySelector('.sheet-grab-zone')` in `openContextCard`. The
grab zone already exists and already has `touch-action: none`. Do not touch the
four other `enableSwipeToClose` call sites — reader (3887), about (4189), and
player (2701) bind surfaces that are not scrollable lists.

#### B — "pausing via the earbuds cannot resume without restarting the app" (NEW, unfixed)

**Answer from the code: the resume path is not wired.** All five MediaSession
handlers (`app.js:1692-1696`) are registered **once**, at startup, against the
`audioEl` singleton:

```js
mediaSession.setActionHandler('play', () => audioEl.play().catch(() => {}));
mediaSession.setActionHandler('pause', () => audioEl.pause());
mediaSession.setActionHandler('stop', () => stopAndClosePlayer());
```

- **Pause works** — it calls `audioEl.pause()` on the singleton directly.
- **Resume is where it dies.** The handler is `audioEl.play().catch(() => {})`:
  the rejection is **swallowed with an empty catch**. If the play attempt fails
  (a cold or stale HLS live edge after a pause, which is the normal case for a
  paused live radio stream), the promise rejects, the empty catch eats it, and
  **nothing else happens**: no toast, no retry, no `renderPlayer()`, no
  `updateMediaSession()`. The app is left showing whatever the last `renderPlayer`
  painted — paused — with no path back. The user restarts the app.
- **Contrast every other play site in the file**, all of which surface the
  failure: `1405`, `1417`, `1421` and `1478`/`1484` all do
  `.catch(() => showToast('Kunde inte starta uppspelning. Försök igen.'))`, and
  `3029` toasts on the play/pause button. **The MediaSession `play` handler is
  the one play site in the whole file with no user-visible failure path.**

**The fix is the one-line consistency fix:** the `play` handler should surface
the failure the way the other eight call sites do — toast, and re-render. Whether
it additionally needs a *reconnect* (re-attach HLS / `advanceCandidate`) is a
separate, larger question that this evidence does **not** settle; a stale live
edge genuinely needs re-attaching, not just a toast. **Do not assume the toast
alone fixes it.** The decisive question is what the rejection actually is, and
that needs the device.

**Cheap decisive check for the owner:** pause via the earbuds, then press play on
the earbuds, then open `?diag=metadata` and read `playback` and `environment`.
If `paused` is true and nothing is moving, the handler ran and the play failed
silently. That distinguishes it from the handler never firing at all.

**This is plausibly the same root cause as the E1b tunnel report** — a paused or
interrupted live HLS edge that never recovers. E1b is deferred, but note the
link: if the resume fix makes the stream recover, it may also address part of
what was reported from the train. **Do not merge the two tickets** — one is
reproduced, one is not.

#### C — "what did you mean by 'web browsers' in MD Studio?"

Answerable now: **MD Studio is a third-party Swedish podcast app, not a
Sveriges Radio product.** The phrase in the log means *"other podcast apps may
offer a web player / browser-based playback that Min Radio does not."* The
relevant question is whether other apps embed an HTML5 `<audio>` element in a web
view rather than a native player. Neither Sveriges Radio's own app (SR Play) nor
Appen has a web player; that is the gap being described. No code change.

#### D — "the weather data would have been fun"

**There is no weather feature in this repository.** Verified by search across all
`.js`/`.html`/`.css`/`.md`/`.mjs` for `vader|weather|forecast` — **zero hits**.
So this is a new feature idea, not a bug and not a request to change existing
behaviour. It is out of scope for a defect-fix session and is **recorded, not
scheduled.** SR does publish weather via a "Vader" radio service on some
channels, which is probably what prompted the remark; if the owner wants it, it
belongs as a new enhancement entry with its own scoping.

### Priority order proposed for this session (owner to confirm)

Ordered by **(decisiveness per unit of work) × (owner-reported, reproducible)**,
not by severity. The log's standing rule is that an unreproduced, uninstrumented
report does not get code.

| Prio | Item | Why here | Needs owner/device? |
|---|---|---|---|
| **P1** | **B — earbud pause cannot resume** (new) | Reproducible, owner-reported, a **silent failure with no user-visible path** — the worst failure shape in the app. The code evidence is concrete and the contrast with the other eight play sites is unambiguous. Highest value per line changed. | Yes — one pause/resume + `?diag=metadata` reading |
| **P2** | **A — tablå card scroll lock** (new) | Reproducible-looking, owner-reported, and the **fix is one line** mirroring BUG 1's own precedent. Same defect class the project already paid for once. | Yes — confirm it reproduces on the iPhone before changing code |
| **P3** | **Item 1 — pre-midnight programme title** | The WS21 gate fix is shipped and proven to *request* yesterday's schedule; only the `seeked`-event question is open. One diagnostic reading settles it. **Now cheaper than it was, because P1 and P2 will already have the app open on the device.** | Yes — `schedule.gate.fetchedDays` |
| **P4** | **Item 3 — global podcast search** | The only substantial feature on the board, brief fully logged, **not started**. It is a real owner request and the largest remaining piece of value. Deliberately last: it is a feature, not a defect, and it should not be started while two reproducible defects are open. | No — buildable and testable locally |
| **P5** | **Item 2 — `Vaken`/`Vaken` lock-screen duplication** | One-line code cause (`metaArtist` falls back to `programme \|\| channel`). **Not an owner requirement in either direction** — the log's own audit found a previous version of this entry wrongly claimed the owner had said not to change it. Cheap, but needs the owner's explicit go-ahead first, not my assumption. | Yes — owner decision, then iPhone |
| **P6** | **E1 — audio quality investigation** | Highest priority among the *enhancements*, and unchanged. Documentation-first by its own rule: *"do not change the working playback path without verification."* Big and slow; correctly not a defect-fix session. | No |
| **P7** | **Item 6 — Android untested** | A known blind spot, not a task. No Android device is available to me. **Cannot be closed by me at all** — saying otherwise would repeat the false attribution the log already corrected. | Owner only |
| **—** | **4b tunnel/E1b — DEFERRED** | Not reproducible 2026-09-28 morning. Out of the queue until it recurs with timestamps. | Only if it recurs |

**Deliberately not prioritised:** item 12 (episode track repaint retest) needs a
real audio boundary and a device; item 10 (About rewrite) is cosmetic; the older
Swedish E1–E4 items were last reconciled 2026-09-23 and are **possibly stale** —
verify before relying on them, do not queue them blind.

### What I did NOT do, and why

- **No code changed.** Both new findings are *candidates read from source*, and
  this project's hardest lesson is that a plausible code reading is not a device
  observation. Writing the fix before the device confirms the symptom is the
  exact failure that produced WS2/WS4/WS6/WS7.
- **Did not merge B into E1b.** B is reproduced by a user; E1b is not. Same
  plausible mechanism, different evidence, and merging them would let an
  unreproduced report borrow credibility.
- **Did not queue the weather remark.** It is a new feature, not a defect.

---

## 2026-09-28 (later) — WS22 investigation: DVR song titles + the ~10 s offset. MEASURED, no code changed

Owner added two reports to item 3 and asked to *trace why*, not to fix yet:

1. the regression that made **DVR song titles not show other than for the live
   programme**;
2. a **slight offset of ~10 seconds** for the programmes when skipping.

**Method (new for this repo):** rather than retyping the logic into a script —
which is how WS8/WS9 produced two wrong conclusions — the harness **extracts the
real functions from `app.js` by brace matching** and executes them against
synthetic inputs. So every number below is produced by shipped code.

### 0. FOUR HARNESS BUGS OF MY OWN, all found by distrusting a result

Worth recording, because the failure mode is identical to WS8's: a number that
looks like a finding and is actually my own error.

| # | Bug | What it made me believe | How it was caught |
|---|---|---|---|
| H1 | `new Function(body)` where `body` **defines** the function but never **calls** it | the seek functions "do nothing" | injected a `console.log` probe and it never printed |
| H2 | passed an **empty arrow** as the run stub, so the call was a no-op | again "no movement" | same probe |
| H3 | injected a fake `Date` object; `new Date()` is then **not a constructor** | `playheadWallMs` returned 0 / epoch | a standalone `new Date()` probe threw `TypeError` |
| H4 | called `seekToProgramTime()` with **no argument**, so `startMs` was `undefined` and `behindMs` was `NaN` | "error 1790586000 s", "playhead 00:00:00" | the magnitude was absurd; re-ran with the argument passed → error 0.0000 s |

**H1/H2 and H4 all produced results that looked like strong app bugs.** H3 too.
**Every one of them was an instrumentation defect.** The rule, stated for this
repo: *a harness must prove it is executing the code under test before any
number it produces is allowed to be called a finding.* The cheapest form of that
proof is one injected `console.log` at the top of the extracted function — it
should print **once per intended call**.

**H5 (added by WS23) — a metric that cannot fail is not a metric.** The
"L-lag" table that closed §1 below printed `error 0s` for L = 0, 5, 10 and 20.
It set the playhead relative to an edge that had L *already* subtracted, so L
cancelled and the answer was 0 for any L. The table could not fail, and a
reader would have taken away "a lagging edge causes no bias" — which is not
established and is not what it was trying to show. **This is the WS6 lesson in
a new disguise: a tautological check reads exactly like a passing one.** WS23
found five more of these in its own new tests (M12–M14, M18, M28) and fixed
each rather than deleting it.

### 1. THE 10-SECOND OFFSET — a real, separate mechanism, but NOT the owner's offset

> **CORRECTED BY WS23 (2026-09-28, later). Two things in this section were
> wrong and are corrected in place below.**
>
> **(a) Withdrawn: the connection to the owner's report.** This section said the
> 10 s "is very likely what the owner is seeing". **That was an overreach and it
> is withdrawn.** The owner has since measured the offset on the same app as
> **~30 s on one programme and ~10 s on another**, and the same skip in
> Sveriges Radio's own app lands on the second. A *variable* offset cannot be
> produced by a fixed margin. **Do not re-open "the 10 second offset" as a known
> quantity anywhere** — it was an estimate from a single sample, and the 30 s
> reading plus the SR-app comparison are better evidence than anything in this
> log. The measurements below were sound; the conclusion drawn from one sample
> was not.
>
> **(b) The `seekToLive` margin finding stands on its own** as a real and
> separately-fixed mechanism, and it is what the owner decided to change in
> WS23. It was never the owner's offset; it was a second, constant defect that
> happened to be about ten seconds.

```
=== "Till Direkt" (seekToLive) ===
  from -3600s  exit=seeked  playhead 21:21:13   10.00 s behind live
  from  -600s  exit=seeked  playhead 21:21:13   10.00 s behind live
  from   -60s  exit=seeked  playhead 21:21:13   10.00 s behind live
  from   -10s  exit=seeked  playhead 21:21:13   10.00 s behind live

=== programme skip (seekToProgramTime) ===
  -3600s: ERROR 0.0010 s      -600s: ERROR 0.0000 s
  -1800s: ERROR 0.0000 s      -120s: ERROR 0.0000 s
  -  30s: ERROR 0.0000 s
  4 h back: REFUSED — "Programmet ligger utanför spolbart område (3 timmar)."
```

**Reading:** the programme-skip button is **exact to the millisecond** at every
distance tested, and correctly refuses outside the window. The 10 s belongs
entirely to `seekToLive`, whose target is literally
`seekableEnd - LIVE_EDGE_TOLERANCE_S` (`LIVE_EDGE_TOLERANCE_S = 10`,
`app.js:773`). So **"Till Direkt" always parks the playhead exactly 10 s behind
the live edge, on every press, by construction.**

**This is a real, reproducible 10 s in `seekToLive` — but it is NOT the owner's
reported offset** (see the correction above). The same 10 s was twice dismissed
in this log as "I misread the screenshot"; that dismissal was about a
*wall-clock skew* theory (a 128-minute offset), which is still refuted, and it
was never about this margin. **The margin is measured and its cause is exact:
the seek target, not clock skew.**

**Is it a defect? Two readings, and the owner should decide:**

- *Working as designed.* 10 s behind is the same tolerance that makes the pill
  read "LIVE"; parking exactly on the boundary is what WS4 explicitly chose so
  the browser gets a non-boundary target. `seekBy(+15)` has the same upper
  clamp, so +15 repeatedly cannot cross it either — measured: four presses of
  `seekBy(+15)` from 40 s behind leave the playhead at exactly 40 s.
- *A defect worth fixing.* "Till Direkt" is supposed to mean *direct*. If a
  programme or song boundary falls inside those 10 s, the title will still be
  the previous one immediately after pressing it. Since song gaps of 10–16 s
  are normal (measured on real ch163 data below), this is visible in practice.

**Recommended minimal change, if the owner wants it:** make the *target* of
`seekToLive` the live edge itself, and keep the 10 s only in the **display**
rule (`atLiveEdge`). Those are two different concerns that currently share one
constant. **Do not change `LIVE_EDGE_TOLERANCE_S` itself** — it is load-bearing
for the pill, `seekBy`'s clamp, and `atLiveEdge` classification, and three other
tests reference it.

**NOT measured here, and it cannot be, from inside the app:** whether SR's HLS
playlist edge *lags* the true live edge by some L. The app assumes
`seekableEnd == now` in `playheadWallMs`, `dvrPositionToDate`,
`seekToProgramTime` and `seekToLive` — all four. If L > 0 then **every**
resolved wall-clock time is L seconds ahead of where the audio really is.

**This is not measurable offline, and it is not measurable from inside the app
either** — the app has no second, independent clock to compare against;
`Date.now()` is the one it already trusts. That is exactly why the question sat
unanswered, and why the earlier table in this section was worthless (H5).
**It needs the device plus the real broadcast as an external reference.** Do not
re-raise it as a theory; WS23 made the app *report* the edge so the comparison
can finally be made.

### 2. THE SONG-TITLE REGRESSION — the selection logic is CORRECT; the TIMELINE is nearly empty

**First result: of the positions where a song EXISTS, the selector never picks
the wrong one.** Running the shipped `paintNowPlaying` selection expression over
the full 3 h window at 1 s resolution:

```
positions tested       : 10801
WRONG song shown       :     0
  (of the positions where a song exists — see the correction below)
positions showing a song:   484 / 10801  ( 4.5%)
positions BLANK         : 10317 / 10801  (95.5%)
```

> **CORRECTED BY WS23.** This entry originally read **"10 801 positions
> tested, 10 801 correct, 0 wrong"** and called the selector "provably
> CORRECT". **That was inflated and it hid the number that matters.** The sweep
> counted `null == null` as a match, so 10 317 of those "correct" readings are
> positions where **no song exists at all** and the line is simply empty. The
> claim is two separate facts, and only the first one is about correctness:
>
> 1. **0 positions show the WRONG song.** Where a song exists, the selection
>    logic picks it correctly. That finding is real and it rules out
>    "the app picks the wrong song".
> 2. **Only 484 of 10 801 positions (4.5%) have a song available at all.**
>
> `playheadWallMs()` also returned the expected wall time with **0 s error**, so
> "the playhead maths is wrong" is ruled out too. Both ruled-out theories were
> worth killing — but neither is the same claim as "10801 correct".

**The actual cause: the timeline only covers what one `rightnow` poll
returned.** Reproducing `keep()`/`buildTimeline` exactly as `fetchNowPlaying`
builds it, from a realistic P3 payload (the real ch163 shape measured
2026-09-27):

```
09:51:30-09:54:19  Kehlani - Folded
09:54:30-09:58:54  Aylike  - Everything In The Shade
09:59:10-10:02:40  Darin  - Candy
COVERS wall-clock 09:51:30 .. 10:02:40        ("now" = 10:00:00)
```

Over the 3 h window, 1 s steps:

```
positions showing a song :  484 / 10801  ( 4.5%)
positions BLANK          : 10317 / 10801  (95.5%)
```

**So the song line is blank at 95.5% of DVR positions, and blank ≠ wrong:**
`liveSong` is `null`, the line empties, and the owner sees the **programme
title** instead — which is exactly the reported symptom ("song titles not
showing other than for the live programme").

**A 16-second gap between songs is normal in the real data** (09:58:54 →
09:59:10 above), so even *inside* the covered range the line blanks for 16 s at
every boundary. With `LIVE_EDGE_TOLERANCE_S = 10` sitting inside such a gap,
"Till Direkt" can land inside it.

**This confirms and sharpens the earlier item 4c finding, and explains why the
owner is seeing a regression where my code reading said "no regression":**
WS9 *added* the timeline, but the timeline's **reach is one poll wide** — a
single `rightnow` response yields 3 songs ≈ 11 minutes. The reachable range only
grows if the app is left polling for a long time. So:

- a session open for minutes, then a 1-hour seek back ⇒ **blank**;
- the same seek after an hour of listening ⇒ the range has filled in and it
  works.

**That is a data-reach ceiling, not a code regression — but it is a poor
experience and it is fixable in code.** The `seeked` handler already
re-polls (`scheduleNowPlayingPoll()`), but that poll is **time-agnostic**: it
re-reads the window around *now* and merges it, so it cannot fill in a song
that finished an hour ago. This is the same structural limit already recorded
for item 4c (`rightnow` has no time parameter; `previoussong` is a single
object). **Do not re-derive it; it is already written down and still holds.**

**⇒ The only real code lever is SR's own schedule/`scheduledepisodes`, which
the app already has per programme, plus whatever the timeline holds.** Before
writing anything, the decisive question is whether SR exposes a per-programme
track list for live channels at all. That is an **endpoint discovery task**, and
per the repo's discovery rule it must enumerate candidates rather than accept
the first 404/500.

### 3. What this means for the two reports — they are DIFFERENT defects

| Report | Root cause | Status |
|---|---|---|
| ~10 s programme offset | `seekToLive`'s target is `seekableEnd - 10` | **MEASURED, real.** Fixable with an owner decision. |
| DVR song titles missing | timeline covers 4.5% of the window | **MEASURED.** Selector is correct. Needs endpoint discovery before any code. |

They are unrelated. **Do not fix them in one change** — they have different
causes, different risk, and one is a design decision.

### 4. Test plan for the pre-midnight item (owner: "solved yesterday, needs user test")

Agreed — WS21 shipped the gate fix and it is **proven to request and merge
yesterday's schedule**; only the on-device confirmation is missing. One reading
settles it:

1. Open the app and start P1 **before** local midnight.
2. Scrub the DVR playhead back across midnight into yesterday.
3. Read `?diag=metadata` → `schedule.gate.fetchedDays`:
   - `['today','yesterday']` **and** the title changes ⇒ **CLOSED**.
   - `['today','yesterday']` and the title does **not** change ⇒ the `seeked`
     event is the cause, as WS20 predicted.
   - `['today']` ⇒ the gate regressed; that reading is the alarm.

Requires **both** `?diag=metadata` in the URL **and**
`localStorage['sr-meta-diag'] = 'on'` — the URL flag alone is deliberately
insufficient.

---

## 2026-09-28 (WS23) — the "Till Direkt" margin, the stream-edge assumption, the earbud resume, and a song-list answer

**Baseline at session start: `acceadd`, clean tree, 201/201 tests** (run, not
read from the log). `app.js` md5 `87ed7e8c6cc219d7a0031af785adb56a`, backed up
to `/tmp/ws23/` before any edit. **End state: `807846d`, 209/209 tests.**

**Nothing in this entry has been observed on a device — by me or by the owner.**
Chromium cannot load SR's DVR stream, so every DVR statement here is
**fixture-proven or code-proven, never device-verified.** The one thing that
*is* device evidence is the owner's own measurement, quoted where it appears.

### Part 0 — three corrections to WS22, made in place

Corrected above, visibly, where they are wrong. In short:

1. **"10 801 correct" was inflated.** The sweep scored `null == null` as a
   match. The real facts are **0 positions show the wrong song** (selection
   logic is correct) and **only 484 of 10 801 positions have a song at all**.
2. **The L-lag table was a tautology** (H5). It printed `error 0s` for every L
   because L cancelled in its own arithmetic. Removed; replaced with the honest
   statement that the question cannot be answered from inside the app at all.
3. **The connection between the 10 s margin and the owner's report is
   withdrawn.** The owner has since measured **~30 s on one programme and
   ~10 s on another**, and a *variable* offset cannot come from a constant. The
   `seekToLive` margin is a real, separate defect and was fixed on its own
   merits — it was never their offset.

### Part 1 — "Till Direkt" now reaches the live edge (OWNER DECISION)

**This is the owner's decision, 2026-09-28: the "Till Direkt" button should reach
the live edge, not stop a visible margin short of it. It is not a bug I found
and it must not later be re-opened as one.**

**What the code did.** `LIVE_EDGE_TOLERANCE_S = 10` was doing **three separate
jobs at once**: how close the playhead must be for the pill to read "LIVE", the
cap on the +15 s step, and the margin `seekToLive` aimed short by. A display
rule was sizing a seek target. At 10 s the button parked the playhead a visible
margin behind the edge on **every** press, so a programme or song boundary
inside those 10 s had not resolved yet when the button was pressed.

**What it does now.** The seek target has its own constant,
`SEEK_LIVE_MARGIN_S = 1`. The display rule is **untouched at 10**, so the pill
still reads "LIVE" exactly where it does today.

**Why 1, and not 0.** The margin exists for a reason recorded in the file: a
seek onto the **exact buffered boundary** is treated by Safari / native HLS as a
no-op, and that is why this button failed twice before it was given a margin.
**Zero is known-broken, not ideal.** 1 s is inaudible, is far below the 10–16 s
inter-song gaps measured on real P3 data, and sits ~1.7% inside a buffer whose
usable span is at least `DVR_MIN_WINDOW_S` (60 s) — an interior point, not a
boundary. **If the button ever fails to move again, this is the first number to
revisit, and the fix is a larger margin here — never a change to the display
rule.**

### Part 2 — the programme-skip offset: VARIABLE, cause not established

**The owner's own evidence, 2026-09-28, which outranks any offline reasoning:**

- Skipping back to the **23:00 news on P1** in this app: the news started about
  **30 seconds early**.
- The **same skip in Sveriges Radio's own official app**: it hit **on the
  second** the news started.

**Two firm conclusions.** The offset is **not a fixed 10 s** — it was ~10 s on
one occasion and ~30 s on another, and a variable offset cannot be produced by a
constant. And the offset is **in this app, not in the stream** — SR's own app
seeks the same schedule to the same second, so the schedule data is correct and
the stream is not systematically behind. Something **this app does or assumes**
on the way to the seek is responsible.

**What the app assumes, now named in ONE place.** To turn a position in the
recording into a clock time, the app asks "how far behind the end of the buffer
am I?" and subtracts that from the current time. That treats **the end of the
buffer as the present moment** — an assumption, not a measurement. The complete
list of sites that make it is now written next to the assumption, so a sixth
cannot appear silently:

| # | Site | What it decides |
|---|---|---|
| 1 | `playheadWallMs()` | programme title + song selection |
| 2 | `dvrPositionToDate()` | the clock shown in the seek row |
| 3 | `seekToProgramTime()` | programme skip — maps a start time to a position |
| 4 | `seekToLive()` | "Till Direkt" |
| 5 | `liveEdgeWallMs()` | local to `renderPlayer()`; seeds the WS6/WS7 lookups |

**WS6 had already found this staleness** — its own comment says the buffered end
is something "iOS can report late between updates" — and **worked around it for
site 5 only**, by resolving the programme from the schedule's absolute times.
Sites 1–4 still carried the assumption in full, which is why it was invisible.

**A consistent mechanism, offered as a HYPOTHESIS and nothing more.** Everything
that can move the buffered edge relative to the true present — a slow-growing
playlist, a stalled fetch, a re-registration, a slow HLS attach — shifts **every**
resolved position by a **different amount each time**. That is the signature of
a variable error and it matches what was measured. **It is not a proven root
cause, and 30 must not be written into the code as a correction.**

**No correction value was added, deliberately.** A fudge factor chosen from a
sample is code written to agree with a report instead of with reality, and it
would freeze one observation into a constant. A test asserts that no such
constant exists (`STREAM_EDGE_CORRECTION`, `EDGE_CORRECTION_S`,
`SEEK_CORRECTION` are all rejected by name), so a future session cannot quietly
add one.

**The assumption is now measurable on a device** at `?diag=metadata`:

```
dvr.streamEdge.edgeAsWallClockIso   the buffer's edge as a clock time
dvr.streamEdge.nowIso               the actual current time
dvr.streamEdge.edgeMinusNowS        the difference in seconds
dvr.streamEdge.before / .after      the same, sampled around the last seek
dvr.streamEdge.requestedTarget      what was asked for
dvr.streamEdge.acceptedPosition     what the element ended up at
dvr.streamEdge.clampedByS           the difference
```

**Read this honestly:** the app is comparing itself against the same clock it
already trusts. **It cannot detect a device clock that is itself wrong, and it
cannot by itself prove the stream is behind.** Its job is to make the assumption
*observable*, so a human comparing it against the real broadcast can supply the
independent reference the app lacks. `before` vs `after` answers one more
question for free: if the seek itself moved the edge, the buffered range was
re-registered during the seek, which would explain a variable offset on its own.

**Reference, not specification:** SR's own app landing on the second is a useful
control. It is **not** assumed that their approach is available to a web app,
and their implementation was not sought out to copy.

### Part 3 — DISCOVERY: a full song list for a programme DOES exist

**The question, in plain terms.** When you scrub back to a music programme from
earlier, the song line is empty. Is there any way to get the list of songs for
that programme?

**Two different things the report may be mixing — ask the owner which:**

- a **live music programme** (a classical show on P2) reads its song line from a
  rolling list built by polling, which covers roughly the last 11 minutes;
- a **podcast** played on demand uses a different mechanism entirely, and the log
  records the on-demand endpoint returning **empty start and end times** for
  podcast tracks, which makes a position lookup impossible.

These are **not the same defect** and the fix differs. **Not assumed to be the
same.**

**ANSWER: YES — and it is reachable from the app.** Measured 2026-09-28:

```
GET https://web-api.sr.se/v1/player/ondemand?id=2864865&type=episode
    status 200, CORS allow-origin echoes the request origin  → USABLE
    tracks: 29, with BOTH time bounds: 29/29
    first : 00:00:00 -> 00:00:32  ""La Cheminee du Roi Rene" (excerpt...)"
    keys  : title, artist, relativeStartTime, relativeEndTime
```

**This CONTRADICTS a claim recorded three times in this log** (WS11, WS13, WS14)
that the on-demand endpoint "returns null relativeStartTime/relativeEndTime for
18/18 tracks" and that podcasts 86/87/103/945/1123/202 have **0 tracks**. For
**live-programme episodes both statements are now false**: 27–29 tracks with
29/29 valid bounds. **The podcast figures are still true** — re-measured:
program 78 → 18 tracks with **0/18** bounds; 86/87/91 → 0 tracks. So the old
note conflated two populations. The podcast limitation is real; the live one
is not.

**A near-miss worth recording, because it would have produced a wrong "no":**
a plain `fetch` of the same URL showed **no CORS header at all**, which read as
"unusable from a browser". That is an artefact of sending **no `Origin`
header** — a server may legitimately omit the header when no origin is
presented. Re-tested with the GitHub Pages origin: the header comes back
**echoing the origin**, and an `OPTIONS` preflight does the same.
**`web-api.sr.se` is usable from the app. My first reading of it was wrong, and
so was the conclusion I nearly drew from it.**

**All candidates tried, with the failures recorded** (a failed endpoint proves
only that *that* endpoint failed — this repo has been wrong this way twice):

| endpoint | status | CORS | note |
|---|---|---|---|
| `api/v2/playlists/rightnow?channelid=163` | **200** | `*` | baseline; **now returns only `previoussong`** — see below |
| `…/playlists/rightnow/previoussongs` | 500 | `*` | |
| `…/playlists/history?channelid=163` | 500 | `*` | |
| `…/playlists?channelid=163` | 500 | `*` | |
| `…/channels/163/playlist` | 500 | `*` | |
| `…/playlists/rightnow?…&from=<ISO time>` | 200 | `*` | **parameter is silently ignored** — identical payload |
| `…/channels/163/rightnow` | 500 | `*` | the *other* form of the endpoint the owner remembers |
| `…/programs/{id}?format=json` | 400/404 | `*` | program ids from `programs/index` are not usable here |
| `…/programs/{id}/tracks` | 500 | `*` | |
| `…/playlists/program/{id}` | 500 | `*` | |
| `…/items?episodeid=…`, `…/itemlist?…`, `…/items/index?…` | 500 | `*` | no CORS-enabled mirror of the track list exists on `api.sr.se` |
| `…/playbackitems/program/78`, `…/channel/163` | 500 | `*` | |
| `web-api.sr.se/v1/player/ondemand?id=…&type=program` | 400 | echoes origin | `type=program` is not valid |
| `web-api.sr.se/v1/player/ondemand?id=…&type=episode` | **200** | **echoes origin** | **29 tracks, 29/29 bounds — the answer** |

**Available for recent programmes, both days checked** (P2, `ch163`): 9 of 10
events on 2026-09-28 and 10 of 10 on 2026-09-27 carry an `episodeid`, and
**every one of them returns a track list** (29, 27, 13, 17, 2 tracks; a few
return 0). So historical music programmes are covered by data the app can
already reach.

**Two caveats any future fix must handle, both measured:**

1. **The schedule slot does not reliably match the audio length.** Across 16
   programme/episode pairs only 2 were aligned; e.g. `ep2864917` has **357 min
   of audio in a 58 min slot**, and one entry has a **negative** duration
   (−1010 min). So the track list's `relativeStartTime` is the reliable offset
   and the **slot's length cannot be used to validate it**. Whether the slot
   start is a usable anchor is **not settled** and must be before any fix.
2. **`rightnow` currently returns only `previoussong`** on every channel tested
   (P1, P2, P3), with **no `song` and no `nextsong`** across 6 polls over ~75 s —
   except P3, which gained `song` at poll 3 and kept it. If `song`/`nextsong`
   are usually absent, **one poll adds at most ONE timeline entry, and usually
   ZERO** (the same `previoussong` until it changes). That is materially worse
   than WS22's 3-entries-per-poll assumption and is consistent with the reported
   symptom being severe.

**No fix, no fallback, no feature flag was written — discovery only, as
instructed.** The shape of any fix is the owner's decision. **This is a positive
result and the question is now answerable**, but it is not yet an implemented
feature, and nothing here has been seen working in the app.

### Part 4 — the earbud resume: the owner's test does NOT disprove the report

**OWNER EVIDENCE, 2026-09-28:** AirPods 3 paired to an iPhone 13 — **stop and
play work fine.** The blanket claim "earbuds cannot resume" is **wrong as
stated**, and this part is about the difference between two paths, not a broken
handler.

**In plain terms.** Three buttons control playback from headphones, and they are
not interchangeable:

| button | what it does | can it fail in a way that leaves the app stuck? |
|---|---|---|
| **pause** | just pauses the audio element | no |
| **stop** | **tears the stream down** — stops playback, detaches HLS, clears the source and all player state | no, because play then starts everything from scratch |
| **play** | resumes the **same** element in place | **yes — this is the only one that can reject** |

**So "stop then play works" is exactly what correct behaviour looks like**, and
it reproduces the teardown path, which was never in question. The reported
failure is specific to **pause → play**, where a paused live stream may hold a
stale connection and resuming produces silence. **That is a different code path
and a different starting state.** The owner's test is recorded as establishing
this, **not** as "cannot reproduce".

**Two candidate failures, and they are not the same bug** (ask the owner which
the tester pressed):

- **tester pressed STOP then PLAY** → that path already works on the owner's own
  AirPods. Something else is going on: a different channel state, a different
  app version, or a restart before the test.
- **tester pressed PAUSE then PLAY** → the element is resumed in place. A paused
  native-HLS live stream can hold a stale edge, and `play()` may reject **or may
  succeed silently while producing no audio**. Both look identical from outside:
  silence.

**What the code did.** The handler was `audioEl.play().catch(() => {})` — the
**only** play site in the file that discarded the reason. The other eight toast
`'Kunde inte starta uppspelning. Försök igen.'`.

**What it does now.** It still calls `play()` exactly once and changes nothing
about the success path. It records the outcome, and the **single most valuable
distinction** it can produce:

| `earbudResume.outcome` | meaning | what the fix would be |
|---|---|---|
| `rejected` | the browser refused; `errorName` says why (`NotAllowedError` = refused, `AbortError` = interrupted) | a visible message — now added |
| `resolved` | resuming "worked" at the API level, so any silence is **downstream in the stream** | **a reconnect — a toast would achieve nothing** |
| `null` | the button never reached the handler at all | the handler is not wired |

Also recorded: `pausedBefore`, `readyState` / `networkState` / `errorCode` at
the attempt **and re-sampled 3 s later**, so "resumed but silent" is
distinguishable from "never actually started". **If the resume resolves and the
audio is still silent, no amount of toasting will help** — and that is exactly
what this instrumentation exists to find out.

**On rejection only:** a toast reusing the **exact existing wording**, plus a
re-render. **No retry, no reconnect, no candidate advance** — a speculative
reconnect would put two changes in flight and make the next device result
unreadable. **The silent-success branch is deliberately not handled**, because
the code cannot yet detect it; claiming otherwise would repeat WS22's headline
error.

**Three other `.catch(() => {})` sites are untouched and pinned by a test** so
a later consistency sweep cannot quietly widen this change: two in
`advanceCandidate()` (where a play attempt legitimately races a track change)
and one in the `seeked` re-resume. All three are **follow-up candidates**, not
part of this change.

### Tests and method

**201 → 209 tests, all green.** **Six superseded assertions updated WITH their
reasons recorded, not flipped** — six tests asserted `seekToLive` used
`LIVE_EDGE_TOLERANCE_S`. Their real intent (never target the exact boundary) is
still asserted; only the constant changed, by owner decision. Two of them now
additionally assert the **old** expression is *gone*, so the two constants
cannot drift back into sharing a number unnoticed.

**28 mutations, all red, 0 vacuous, 0 harness errors**, `app.js` md5-verified
after every one. **The harness found five of my OWN new tests were vacuous
first** and they were fixed, not deleted:

| # | What the mutation did | Why the test passed anyway | Fix |
|---|---|---|---|
| M12 | moved the edge sample below the two early-return guards | the assertion only compared against `const target` | assert position against the **first guard** — a refused press was never recorded at all |
| M13 | renamed `edgeMinusNowS` → `edgeMinusNowSWasRemoved` | `.includes(name)` matched the **substring** | anchored on `name\s*:` |
| M14 | deleted all three `SEEK_EDGE_DIAG` writes | the snapshot still *lists* the field names | assert the **writes** at the seek site |
| M18 | deleted the two error writes in `.catch(...)` | the handler's **reset** block also assigns them to null | assert the **`.catch` branch alone** |
| M28 | deleted the delayed re-sample | it was not asserted at all | assert the `setTimeout` and the `after` write |

**M18 is the WS6 lesson again, in its purest form:** a check that passes for a
reason other than the one it was written for. **A renamed field satisfied a
name check by substring (M13), and a reset satisfied a catch-branch check
(M18).** Both are the same defect: asserting a *mention* where the requirement
is a *behaviour*.

**Two more harness defects, reported as failures rather than "missed":** M27's
whole-file replacement was **ambiguous** (three identical `readyState:` lines),
so a scoped replacement was added — an ambiguous pattern is a harness defect,
not a missed mutation. And the harness md5-compares before and after every
mutation, reporting **NO-OP** as a hard failure, per the WS22 H1–H5 rule.

### Part 5 — ONE iPhone pass (the owner is the only one who can close these)

The gate needs **both** `?diag=metadata` in the URL **and**
`localStorage['sr-meta-diag'] = 'on'`. The URL flag alone is deliberately
insufficient. **Do not skip a step because of a later one.**

**1. The programme-skip offset — the most valuable reading here.**
Skip back to the **23:00 news on P1**, and separately to a **different**
programme on P3. For each, note roughly **how early the content actually
starts**. Then read `dvr.streamEdge` from `?diag=metadata` for each.

| what you see | what it means |
|---|---|
| P1 ≈ 30 s, P3 ≈ 10 s (or any two **different** answers) | **confirms a variable offset.** Part 2's hypothesis stands and the edge readings will show by how much |
| the two are **identical** | suggests a constant after all, and **Part 2 needs rethinking** — tell me, do not assume |
| `edgeMinusNowS` ≈ 0 on both | the app's edge agrees with its own clock, so the offset is **not** in the edge — look for it in the seek itself |
| `edgeMinusNowS` is **large** (tens of seconds) | **the assumption is the culprit** and the size is now measured rather than guessed |
| `edgeMinusNowS` differs between the two skips | the edge moves between seeks, which explains the variable error directly |
| `clampedByS` is **not ~0** | the **browser** clamped the seek; the offset is not in the app's arithmetic at all |
| `before.edgeMinusNowS` ≠ `after.edgeMinusNowS` | the **seek itself moved the edge** (re-registered buffer) — a distinct mechanism |

**2. "Till Direkt" (Part 1).** Press it, look at the title **immediately**, then
wait about **15 seconds** without touching anything.

| what you see | what it means |
|---|---|
| the title is right immediately | the 1 s margin **works**. Fixture-proven only until you say otherwise |
| the title updates ~10 s **late on its own** | a `timeupdate`-driven repaint is lagging, **not** the seek — a different defect, and the seek is fine |
| the title never updates | the target moved but metadata is not re-resolving — go to the pre-midnight check below |
| the button does not move at all | **revert priority**: the 1 s margin is being rejected as a boundary. Raise `SEEK_LIVE_MARGIN_S`, do **not** touch the display rule |

**3. The song line (Part 3) — a question, not an assumption.** Which is it: a
**live music programme** (e.g. a classical show on P2), or a **podcast**? They
are different defects with different fixes. Then note whether the song appears
**at the live edge**, and whether it disappears when you scrub back.

**4. Earbud resume (Part 4).** **Which button did the tester press — stop or
pause?** Then, with the stream running: press **pause**, then **play**, and read
`earbudResume`.

| `earbudResume.outcome` | what it means |
|---|---|
| `rejected` + `errorName` | the browser refused. **The toast should now appear** — that branch is built |
| `resolved` but still silent | **the fix is a reconnect, not a message.** This is the single most valuable reading in the whole pass |
| `resolved` and audible | it worked; the tester's failure was the stop/pause distinction, or a stale build |
| `calls` did not increase | the handler never ran — the button is not reaching the app at all |
| `before.readyState` = 0, `after.readyState` still 0 | nothing ever started loading — a dead element, not a silent stream |

If you can, repeat the test you already passed (stop, then play) to confirm the
two paths really do behave differently.

**5. Tablå scroll.** Long-press P1, scroll the programme list. Does it scroll?
**Still unconfirmed — a code reading only.** It may be the same defect class as
the old Inställningar crash, fixed there in 2026-09-22 and never carried to the
tablå card.

**6. The pre-midnight title (WS21, still unclosed).** Start P1 **before** local
midnight, scrub back across midnight, read `schedule.gate.fetchedDays`:
`['today','yesterday']` + the title changes ⇒ **closed**; both days + no change
⇒ the `seeked` event; `['today']` ⇒ the gate regressed.

### What is NOT done, stated plainly

- **No device verification of anything in this entry.**
- **The programme-skip offset is NOT fixed.** Its cause is a documented,
  instrumented hypothesis, and the variable magnitude is unexplained. Do not
  record it as a constant.
- **The song-line gap is NOT fixed.** Part 3 proved the data exists and is
  reachable; implementing it is a separate piece of work with two measured
  caveats, and the shape is the owner's call.
- **The silent-success resume branch is NOT handled**, and cannot be until a
  device says which branch actually occurs.
- **The tablå scroll defect is unconfirmed** and unchanged.

### A note on the empty-catch count, since a reader will check it

`grep -c "catch(() => {})" app.js` returns **4**, while the test asserts **3**.
Both are right, and the gap is worth stating rather than leaving as a surprise:

| line | what it is |
|---|---|
| 1562 | real code — `advanceCandidate()`, HLS candidate |
| 1568 | real code — `advanceCandidate()`, direct candidate |
| 2658 | real code — the `seeked` re-resume |
| **1792** | **a COMMENT**, in `RESUME_DIAG`'s own doc block, saying *"Until now that handler**was**: `audioEl.play().catch(() => {})`"* — i.e. the history of the fix |

The test counts on **comment-stripped** source, so it sees 3. That is the
deliberate idiom of this suite, and this is now the **fourth distinct instance**
of the same trap: a comment that mentions a pattern an assertion is trying to
prove is *absent*. The full list is in the `region()` note in the test file —
(1) a comment as an END marker, (2) a comment defeating a NEGATIVE raw-source
match, (3) a comment satisfying a POSITIVE match for a deleted rule,
(4) a comment inflating a COUNT.

**The comment is kept deliberately.** It is the only place the file records what
the handler used to be, and it is the reason a reader can tell this was a fix
rather than a guess. **A count that a future reader cannot reconcile is a worse
problem than the count itself** — so the discrepancy is documented here.

---

## 2026-09-29 (WS24) — DEPLOYED, plus artwork for a song found by scrubbing back

**Baseline at session start (run, not copied): `npm test` → 209/209 pass, 0 fail.**
`main` was 5 commits ahead of `origin/main` with **nothing pushed**. The owner's
phone was running build **`72efbb0`** — the WS21 build — so **no part of WS23 had
ever executed on a device.** Every device result the owner gave during WS23 was
measured against the old code.

**Shipped:** `cbc092a` (source + tests, one commit) → `7d47adc` (artifacts).
**Pushed: `acceadd..7d47adc`.** End state **214/214**.

### Part 1 — build and deploy

Values recorded **before** pushing, then checked against the live site after:

| value | value |
|---|---|
| hashed JS | `app.cef0a7f2.js` (was `app.ac2dc64a.js`) |
| hashed CSS | `styles.f420a62b.css` (**unchanged** — see the change table) |
| `CACHE_NAME` | `minradio-ceada8e2` (was `minradio-53351f32`) |
| build id | `cbc092a` (was `72efbb0`) |

**THE OWNER SHOULD READ THE BUILD ID OFF THEIR PHONE** (the small line under
NYHETER on the main screen). It must read **`cbc092a`**. **If it does not, stop
and tell me — they are testing the old code**, which is exactly the situation
that made the WS23 device results uninformative.

**All four deployment checks, run individually against the LIVE site:**

| # | check | observed | result |
|---|---|---|---|
| 1 | live `index.html` references the new hashed JS | `app.cef0a7f2.js` | **PASS** |
| 1 | live `index.html` references the new hashed CSS | `styles.f420a62b.css` | **PASS** |
| 2 | live `sw.js` has the new `CACHE_NAME` | `minradio-ceada8e2` | **PASS** |
| 3 | the **served** bundle contains the WS23 + WS24 changes | `SEEK_LIVE_MARGIN_S` ×5, `earbudResume` ×1, `streamEdge` ×6, `SEEK_ARTWORK_DEBOUNCE_MS` ×2, `seekArtworkSongKey` ×4, `RESUME_DIAG` ×19, `SEEK_EDGE_DIAG` ×18 | **PASS** |
| 4 | live build id equals the recorded build id | `cbc092a` | **PASS** |

The served bundle is **byte-identical** to the local one (278 899 bytes, `cmp`
clean), so what is live is exactly what was tested.

Pages served the old bundle for **two polls (~40 s)** after the push before
serving the new one. **That lag is normal — keep polling, do not read it as a
failed deploy.**

### Part 2 — artwork for a song found by scrubbing back (the one code change)

**First, the question the brief asks: is this deliberate or an oversight?**
**It is an OVERSIGHT, and here is the evidence rather than the conclusion.**

`refreshNowPlayingArtwork()` had exactly **two call sites** (enumerated on
comment-stripped source, so a comment naming the function cannot inflate the
count):

| site | enclosing function | when it runs |
|---|---|---|
| `app.js:828` | `updateEpisodeTrack()` | episodes only, on a track change |
| `app.js:901` | `fetchNowPlaying()` | **live poll only** (45 s) |

The seek path, `resolveMetadataForPosition()`, called **neither**. So a song
resolved by scrubbing back inherited whatever the **last polled** song's cover
was, because that is the only thing `nowPlaying.artwork` ever held.

**Two recorded decisions were checked and neither covers this case.** WS12 Part C
and WS13 Part B both concern **episodes** and the **live/episode field split** —
they decide that an *episode* must not borrow a *live channel's* song cover.
**Nothing anywhere records an intent about a live channel scrubbed back to a
historical song.** So there is no decision to overturn; the owner did not need to
make one.

**MEASURED, before changing anything**, by running the panel's own expression
(`const songArtwork = isEpisode ? … : nowPlaying.artwork`):

```
live edge, song A on air  ->  title A, cover A     (correct)
scrub back into song B    ->  title B, cover A     (MISMATCHED)
```

**The owner's report and this measurement are the SAME defect, in two faces.**
The owner saw a correct title and artist with **no cover** — that is the case
where the on-air song had no resolved cover, so the field was `null` and the ♪
placeholder showed. **The other face is worse and had not been reported: when
the on-air song DID have a cover, the panel paired the new title with the
**previous** song's cover.** A wrong cover is a worse failure than a missing
one, and it is why the fix must never leave the old cover on screen.

**What changed — `app.js` only, two functions:**

1. `resolveMetadataForPosition()` — when a seek resolves a **different** song,
   it (a) clears the stale cover through the shared function's own existing
   no-song branch, and (b) re-fetches it after a **400 ms debounce**,
   **re-resolving the song at fire time** so a response for a song the playhead
   has already left is never applied.
2. `stopNowPlayingPoll()` — clears the pending timer and the song→cover key, so
   a channel switch cannot land the old channel's cover in the new panel.

**One implementation, one `artworkCache`, one `artworkSeq` guard** — the
single-mechanism rule this repo has enforced since WS13. The
`target === nowPlaying` guard inside the shared function still separates the
live and episode fields, so a radio cover cannot be written into the episode's
slot (asserted, not assumed).

**Bounded, and how:** `artworkCache` already dedupes by `artist|title`, so this
is not a throttle on the request itself. The debounce collapses the many songs a
scrub-drag crosses into **one** lookup for wherever the playhead settles. 400 ms
is asserted to be in `[100, 2000]` so it can neither vanish nor become a stall.
**Nothing was added to any `timeupdate` handler** — those run several times a
second, and a network request there would be a defect.

**The clear is guarded on the song key.** Unguarded, it would blank a cover that
is already correct every time the playhead is re-resolved *inside the same long
song* — a visible regression of its own. The correct intermediate state is the
♪ placeholder for the ~400 ms before the cover arrives.

### 3a. Change table — what is actually different

| file | function / lines | what changed | why |
|---|---|---|---|
| `app.js` | `resolveMetadataForPosition()` (+~60 lines) | on a seek-resolved song **change**: clears the stale cover, then debounced re-fetch with the song re-resolved at fire time | the cover was never requested for a seek-resolved song, so it showed the previous song's cover or none |
| `app.js` | `stopNowPlayingPoll()` (+3 lines) | clears `seekArtworkTimer` and `seekArtworkSongKey` | a channel switch must not carry a pending lookup or a stale song→cover association into the new channel |
| `app.js` | module scope, beside `nowPlayingTimer` (+~20 lines) | `SEEK_ARTWORK_DEBOUNCE_MS = 400`, `seekArtworkTimer`, `seekArtworkSongKey` | the debounce constant and its handles, declared once like every other timer here |
| `tests/fixpass.test.mjs` | WS24 group (+5 tests), and one restated count | new guards; the artwork call-site count 3 → 5 with the reason recorded | one existing test asserted an exact call-site count, which the fix legitimately changes |
| `index.html` | 1 line | references `app.cef0a7f2.js` | build output |
| `sw.js` | 2 lines | `CACHE_NAME` → `minradio-ceada8e2` | build output |
| `app.ac2dc64a.js` → `app.cef0a7f2.js` | whole file | replaced by the build | build output |

**EXPLICITLY NOT CHANGED — stated so the reader is not left guessing:**

- **`styles.css` — NOT modified.** `git diff acceadd..7d47adc -- styles.css` is
  **empty**. The hashed CSS filename is `styles.f420a62b.css`, **the same as
  before**, because the content hash is unchanged. No layout, no spacing, no
  colour was touched in WS23 or WS24.
- **`manifest.webmanifest` — NOT modified.**
- **`server.js`, `scripts/`, `src/` — NOT modified.**
- **The live song path, the live artwork path, the mini-bar, the expanded
  player's structure, and the `atLiveEdge` display rule — NOT modified.** See
  the regression statement below.

### 3b. Three-way split

**CODE CHANGE** — two functions and one module-scope block in `app.js`:
`resolveMetadataForPosition()` (seek artwork), `stopNowPlayingPoll()` (cleanup),
and the new constant/handles. One existing test's call-site count restated.
Nothing else in any file.

**MEASURED** — and what each does and does not prove:

| measurement | how | proves | does NOT prove |
|---|---|---|---|
| seek path never requested artwork | enumerated call sites on comment-stripped source | the mechanism of the defect | anything about how it looks on a device |
| title B + cover A after a scrub | ran the panel's own expression over a simulated two-song state | a **wrong** cover is possible, and is worse than a missing one | that the owner has seen the wrong-cover face |
| extractor self-test 5/5 | asserted expected values, not printed output | the harness was executing real code | anything about SR's API |
| all four deploy checks | fetched the **live** site | this build is what the site serves | that it behaves correctly on a device |

**Fixture/code evidence**, never device evidence: everything about DVR, the
seek, artwork, and the earbud resume. **Desktop Chromium cannot load SR's DVR
stream**, so none of it is device-verified by me. **The only device evidence in
this workstream is the owner's own**: the ~30 s and ~10 s offset readings, the
AirPods stop/play result, and the missing cover after scrubbing.

**PROPOSED OR NOT DONE** — named as not done, because a silent omission reads as
"not needed":

1. **The programme-skip offset is NOT fixed.** Documented and instrumented in
   WS23; cause still unestablished. **Not done here.**
2. **The song-line gap for historical programmes is NOT fixed.** WS23 proved a
   full track list exists and is reachable; **no implementation was written.**
3. **The silent-success earbud resume branch is NOT handled** and cannot be
   until a device reports which branch occurs.
4. **The tablå scroll lock is unconfirmed and unfixed** — still a code reading.
5. **The pre-midnight programme title is unconfirmed on a device.**
6. **Android is untested** and cannot be tested by me.
7. **The tunnel/buffer report (E1b) remains deferred.**
8. **The three other empty-catch sites** are untouched and pinned by a test.
9. **No artwork fallback, placeholder or new source was added** — the existing
   PWA icon behaviour is unchanged.
10. **Global podcast search** — not started.

### 3c. Regression statement

**Confirmed unchanged, and how:**

| behaviour | how confirmed |
|---|---|
| **the live song path** | `fetchNowPlaying()` still calls `refreshNowPlayingArtwork(nowPlaying.song, nowPlaying)` — asserted exactly; the poll is not gated on any WS24 state (asserted negatively) |
| **artwork for a currently-playing song** | the shared function's live write path and the `target === nowPlaying` guard are asserted **byte-identical**; the cache key is asserted unchanged, so a cover fetched on the seek path is *reused* by the live path rather than becoming a second request |
| **the 45 s poll interval** | asserted byte-identical (`NOW_PLAYING_INTERVAL_MS = 45000`) — the debounce did not leak into it |
| **the mini-bar** | **not verified by measurement in this workstream.** No test asserts it and I did not change it. Stated as not verified rather than implied. |
| **the expanded player** | the `songArtwork` isEpisode ternary arms are asserted positionally: the episode arm still does **not** read the live field, the live arm still does. Structure unchanged. |
| **the `atLiveEdge` display rule** | `LIVE_EDGE_TOLERANCE_S = 10` asserted byte-identical in the served bundle, and `atLiveEdge` still classified by it (WS23 test) |
| **`styles.css` in full** | `git diff` empty across `acceadd..7d47adc`; hashed CSS filename unchanged |
| **read-only w.r.t. `state.current`** | the new seek code asserts no assignment to `state.current` or its properties, and never assigns `nowPlaying.artwork` directly — only the shared function may |

**Full suite: 214/214, from 209.** One existing assertion was restated (the
artwork call-site count 3 → 5) **with the reason recorded, not loosened** — the
four single-mechanism assertions beneath it (one implementation, one cache, one
seq guard) are unchanged and still exact at 1.

**17 mutations, all red, 0 vacuous, `app.js` md5-verified after each.** **M12 was
GREEN on the first pass and was a real gap in my own test:** it pinned the
*declaration* of `SEEK_ARTWORK_DEBOUNCE_MS` but not that the call site *uses*
it, so adding a second literal holding the same number passed. Fixed by counting
occurrences. Fixing it then exposed a **second** fault in the same assertion — a
regex `setTimeout\([^)]*\)` that stopped at the first `)` inside the arrow body
and so counted **0 timers where there was 1**; a test that cannot count the
thing it guards. Both are recorded here because the pattern is now the third
time a green mutation has meant the test, not the code, was wrong.

**Four harness faults of my own, all caught by the self-proving canary** (a
counter the *extracted function* increments, printed every run, per the WS23
rule): the rebuilt extractor's caller-detection reported `?()` for every site;
its canary dependency was not injected; the runner discarded the return value,
printing `null` for a lookup that matches; and the extracted function's own
parameters **shadowed** the injected dependencies, so every call passed
`undefined` internally. **The first three would each have produced a confident,
wrong finding.** The 5/5 self-test is what caught them.

### 3d. What the owner must do

**1. FIRST, confirm you are running the new code.** Open the app and look at the
small line under **NYHETER** on the main screen. It must read:

```
bygg cbc092a
```

**If it says anything else — especially `72efbb0` — stop and tell me. You are
testing the old code**, which is what made the last round of results
uninformative. If the old build persists, the service worker is holding it:
close the app fully, reopen, and if it still shows the old number, delete the
site from your home screen and reinstall it.

**2. The artwork check (new this build).** Start P3, wait for a song to play so
a cover appears, then drag the playhead **back** into an earlier song.

| what you see | what it means |
|---|---|
| the new song's cover appears a moment after you stop dragging | **working as intended.** The cover is fetched over the network, so it arrives a fraction of a second after the playhead settles |
| the cover briefly becomes the ♪ placeholder, then the new cover appears | **also intended** — that is the correct intermediate state, chosen so a **wrong** cover is never shown |
| the cover is **missing** after it settles | the lookup found no match for that song, which is a data result and not a crash. Tell me which song and I will check that specific lookup |
| the cover still shows the **previous** song's picture | **a real defect, and the more serious one.** Tell me immediately — that is exactly the case this change was meant to eliminate |
| nothing at all changes when you scrub | you are probably on the old build; check the build number first |

**3. Confirm the LIVE path is unharmed — this matters most.** With a song
playing **now**, in the expanded player, check the cover is there and correct.
**This is the path the owner is about to compare against a known-good build, and
any difference here would be a regression introduced by this deploy.**

**4. The WS23 iPhone protocol is still outstanding and still needed.** It is not
replaced by this entry. Open `### Part 5` of the **WS23 entry** above and work
through it — six checks, each with a table saying what every possible reading
means. The most valuable is still the programme-skip offset: skip back to the
**23:00 news on P1** and to a **different** programme on P3, note roughly how
early each starts, then read `dvr.streamEdge` from `?diag=metadata` for each.

The gate needs **both** `?diag=metadata` in the URL **and**
`localStorage['sr-meta-diag'] = 'on'`. The URL flag alone is deliberately
insufficient.

**5. A short list of what WS23 added, so it is not lost among the above:**

- **"Till Direkt" now reaches the live edge** (1 s margin instead of 10). It is
  recorded as **your decision**, not a bug I found, and it is not something I
  will re-open as a defect.
- **`?diag=metadata` now reports `dvr.streamEdge`** — what the app *believes*
  the end of the recording is, as a clock time, next to the real time. It cannot
  detect a wrong device clock; it exists so you can compare it against the real
  broadcast.
- **`?diag=metadata` now reports `earbudResume`** — whether the last play
  attempt was **refused** by the browser or **resumed into silence**. Those two
  look identical from outside, and they need different fixes.

### What is still NOT verified

**Nothing in WS23 or WS24 has been observed on a device by me.** The four deploy
checks prove the right code is being *served*; they say nothing about how it
*behaves*. In particular the artwork fix, the 1 s "Till Direkt" margin, the
stream-edge readings and the earbud resume are all **code-proven and
device-unproven** until the owner reports back.

---

## 2026-09-29 (WS25) — INVESTIGATION ONLY. Zero source changes. The "data ceiling" claim is REFUTED.

**Constraints honoured, verified at close.** `app.js` md5
`a28914f1b49ce901bde04095e49a1ed3` — **unchanged**. `npm test` **214/214**.
`git status` shows only the three untracked `WS2x-PROMPT.md` files. This
workstream produced **this report and nothing else**.

**The headline.** Three sessions of notes recorded that missing historical song
titles were "a data ceiling, not a regression" — an SR limitation. **That is
wrong.** Per-song metadata for past live positions **does exist at SR** and is
retrievable today from the public API with no key and no authentication. The
ceiling is **ours**: a 60-entry cap plus a 45-second poll. Details in §7.

Classification key, used inline throughout:
**[MEASURED]** observed on a live origin · **[DEVICE]** owner's iPhone ·
**[FIXTURE]** real extracted code, no network · **[CODE-READING]** read, not run.

---

### 1. Summary of findings

| # | Finding | Class | Does it need the owner's phone? |
|---|---|---|---|
| 1 | WS24 artwork fix is **undone ~45 s later by the live poll** | FIXTURE | Yes, to see it |
| 2 | Title and cover are **not** the same bug — the compact line is right, the header is wrong | CODE-READING | No |
| 3 | `_srPaintedTitle` / `_srPaintedArtist` are **not a render cache** — read only by the change-detector in their own `if`; no display path consumes them | CODE-READING | No |
| 4 | R5 pre-midnight titles: **NOT a WS23/WS24 regression.** Gate is byte-identical since WS21 | MEASURED | No |
| 5 | R5 real cause: gate opens **hour 0 only**, but the 3 h window reaches yesterday until **03:00** | FIXTURE | No |
| 6 | R6 "Spelas just nu" is a **static string** in the header, position-blind | CODE-READING | No |
| 7 | Per-song historical metadata **exists at SR** — Hypothesis B **refuted** | MEASURED | No |
| 8 | Our real coverage ceiling is **60 entries × 45 s ≈ 45 min** | CODE-READING | No |

**The one thing I would do first** is not on this list, because it is the
owner's call: fix #1 is a two-line ownership rule (§3). Everything else is
either already-known-but-mislabelled (#7) or cosmetic (#6).

---

### 2. Part 0a — the WS24 artwork regression is REPRODUCED

Harness: `/tmp/ws25/extract.mjs` extracts real functions from `app.js` by brace
matching on comment-stripped source. Self-test **6/6** — including the check
that caught a bug where the extractor silently dropped the `async` keyword
(`refreshNowPlayingArtwork` was being extracted as a sync function and threw).
Canary: the extracted `resolveMetadataForPosition` incremented a counter
**3 times** during the run, proving the code under test is the code that ran.

Scenario: playhead 150 s into the DVR window, two different songs.

```
STEP 1  owner scrubs back (seek path runs)
  song at the playhead   : "The World We Live In" / Alcazar
  nowPlaying.artwork     : .../alcazar|the worl...     CORRECT? YES

STEP 2  45 s later, the live POLL fires (fetchNowPlaying)
  nowPlaying.artwork     : .../camille|si tu so...     *** NO - REPRODUCED ***
```

**[FIXTURE]** — no network was touched. `fakeFetch` is instrumented; the two
iTunes URLs are synthetic, and the fake returns a URL containing the lookup key
so the assertion is on the key, not on iTunes behaviour.

**The mechanism.** `nowPlaying.artwork` is dual-written:

| writer | site | what it passes |
|---|---|---|
| `refreshNowPlayingArtwork` | app.js:1147, 1153, 1166 | depends on caller |
| `fetchNowPlaying` (poll) | app.js:1051 → calls it | **the on-air song, unconditionally** |

The poll does not know the playhead exists. It does not check where the user is.
It writes the on-air cover, and last writer wins. **Nothing recovers it** — the
next poll writes it again, and `paintNowPlaying()` contains no artwork logic at
all, so a repaint does not correct it.

**Ownership rule (described, not implemented — as instructed).** One field, two
intents. `nowPlaying.artwork` is asked to mean *"the cover for what the user is
looking at"* by the seek path and *"the cover for what is on air"* by the poll.
A rule that resolves this without ambiguity: **the poll may write
`nowPlaying.artwork` only while the playhead is at the live edge** (reuse the
existing `atLiveEdge`, 10 s); otherwise it writes a separate
`nowPlaying.onAirArtwork` that nothing but the header's live state reads. One
field, one writer, one meaning. I have not written this — it is a design
proposal and the brief forbids code.

**Owner device check** (this is the one item where the device is the only
witness):

1. Start P3, let it settle at the live edge.
2. Scrub back ~2 minutes. Note the cover — it should be **correct** for the song
   at that point.
3. **Wait 45 seconds without touching anything.**
4. The cover will change to the **on-air** song's cover. It is now wrong.

**Read step 4 carefully: this is easy to misread.** If you check at step 2 and
again at step 4, the natural summary is "still broken". It is not — it is
*newly* broken, at a known time, by a known path. The step-2 state is the WS24
fix working correctly.

**Not verified by any test:** the expand-panel **mini-bar** artwork. I found no
test referencing it and no separate code path — it is not covered by the
reproduction above. Treat its behaviour as unknown.

---

### 3. Part 0a step 2 — the title is a DIFFERENT bug. Do not fix them together.

The brief said: *report if the poll also fights the title/artist; do not assume
it is the same.* **It is not the same.** **[CODE-READING]**

| surface | source | position-aware? | after a seek |
|---|---|---|---|
| compact line, row 4 | `pickByPosition(nowPlaying.timeline, playheadWallMs())` | **yes** | **CORRECT** |
| expand-panel header | `nowPlaying.song` / `nowPlaying.artwork` | **no** | **WRONG** |

`paintNowPlaying()` (app.js) and the header (`buildExpandPanel`, app.js:3005,
3013) read **different fields**. The header has no `pickByPosition` and no
`playheadWallMs` anywhere in its body — verified by extracting the function and
testing its source for those identifiers.

**So R4 is not broken, and must not be "fixed".** The compact line has been
position-aware since WS9 (`paintNowPlaying`'s own comment says so). The visible
symptom — *title wrong, but the small line right* — is the **signature of this
split**, and it is the reason a single-cause story kept failing. Anyone who
"fixes" the header by copying the compact line's approach must leave the compact
line alone.

**Dead fields found (finding #3).** — *wording corrected 2026-09-29 (WS26);
the conclusion below is unchanged and still stands.*
`_srPaintedTitle` and `_srPaintedArtist` are written at exactly **one** site
(app.js:1448–1449, inside `advanceCandidate`) and they are read at exactly
**one** site — the comparison at the top of the very same `if` block, where they
serve as a change-detector. **The accurate statement is that they are not a
cache which the render consumes:** no display path ever reads them.
`paintNowPlaying()` re-derives from `pickByPosition` instead, so the fields
guard a repaint but do not feed one. **[CODE-READING]**

An earlier draft of this entry said "read at zero sites" and "never read".
Both were wrong about the mechanism — the first clause missed the in-block
comparison, and the second overstated it. What the finding actually turns on,
and what still holds, is the next paragraph.

Why this matters beyond tidiness: these fields are the *only* place the seek
path records which song it resolved. Because no render path reads them, a seek leaves
**no** trace on the header — the header's song comes solely from the poll. The
WS24 comment at app.js:1450 says "the title and artist above resolve correctly
for a historical song" — that is true of the **compact line only**, and the
comment reads as though it were true of the panel. I am not asserting the author
was wrong; I am recording that the comment overstates its own scope, and that
is likely where the "title is fine" belief came from.

**Not the same bug, therefore not one fix.** The artwork race is a
last-writer-wins problem. The header is a missing position-derivation. Fixing
the ownership rule alone leaves the header showing the on-air *title* with a
correctly-resolved *cover* — arguably a worse-looking mismatch than now.

---

### 4. Part 0b — R1–R6, answered individually

| R | Question | Answer | Class |
|---|---|---|---|
| R1 | expand-panel title | Reads `nowPlaying.song` = on-air. Not position-aware. | CODE-READING |
| R2 | expand-panel cover | Reads `nowPlaying.artwork`. Races the poll (§2). | FIXTURE |
| R3 | song line when scrubbed | **Two answers — see below.** | both |
| R4 | compact line when scrubbed | **ALREADY CORRECT since WS9.** Do not touch. | CODE-READING |
| R5 | programme name pre-midnight | **Not a regression.** Real cause found, §5. | FIXTURE |
| R6 | "Spelas just nu" | A **hardcoded string**, app.js:3012 and 3053. | CODE-READING |

**R3 is the one to be careful with**, because "the song line" is ambiguous
between surfaces. The **compact** line (R4) is correct. The **panel's** song
line (R1) is wrong. Reporting R3 as a single item would have hidden that the
half the owner can see in one glance is already right — which is very likely
why this was re-investigated several times.

**R6, and the label question.** `Spelas just nu` is a literal string passed to
`el()`. There is no conditional and no position input. So when the user is ten
minutes behind, the panel confidently announces that what they are looking at is
playing *right now* — and it will say so identically at the live edge and at
the back of the DVR window. I am **reporting** this, not redesigning it: the
fix is a product decision (show the offset? show nothing? say "Spelas inte
nu"?), and it belongs to the owner. Note it is the **cheapest** of R1–R6 to
change and the only one needing no new data at all.

---

### 5. R5 / the pre-midnight programme title — NOT a regression

The owner reported this as "back again" in build `cbc092a`, fixed in WS21. I
tested that directly and **it does not hold up**.

**[MEASURED]** The gate expression, extracted from `app.js` at four commits:

```
72efbb0 (WS21)   const pastMidnight = new Date().getHours() < 1
807846d (WS23)   const pastMidnight = new Date().getHours() < 1
cbc092a (WS24)   const pastMidnight = new Date().getHours() < 1
HEAD             const pastMidnight = new Date().getHours() < 1
```

`git diff 72efbb0 HEAD -- app.js` is +440/−6 lines, and **0** of those changed
lines touch `fetchSchedule`, `fetchScheduleDay`, `localDateStr` or
`pastMidnight`. **Neither WS23 nor WS24 touched this code path.** Calling it a
regression would be wrong, and would send the next session looking for a
revert that does not exist.

**The real cause is a defect that WS21 shipped and never covered. [FIXTURE]**
The gate is `getHours() < 1` — it opens for **hour 0 only**. The DVR window is
3 h, so the playhead can still reach into yesterday until **03:00**:

```
hour   window reaches yesterday   gate opens   outcome
 00:00  true                      true         titles shown
 01:00  true                      false        *** NO TITLES ***
 02:00  true                      false        *** NO TITLES ***
 03:00  false                     false        (nothing to show)
```

The two windows **disagree for 01:00–02:59**. The gate is asking *"is it just
after midnight?"* when the question it needs to ask is *"does the DVR window
reach before local midnight?"*. Those agree for one hour a day.

This is consistent with the owner's screenshots at **01:19–01:22** — inside the
gap, and **outside** the gate. **[DEVICE]** for the timestamps, **[FIXTURE]**
for the gate arithmetic; I am not claiming to know the device's local time
beyond what the screenshot shows.

**Refutation conditions, stated before running:** the hypothesis would be
refuted if the gate were open at 01:19–01:22, or if the gate code differed
between `72efbb0` and `cbc092a`, or if a 3 h window did not reach yesterday at
01:22. All three were tested; all three failed to refute. The experiment
**could** have produced a refutation and did not, which is the only reason to
believe it.

**Second-order finding.** `fetchSchedule` caches per `${channelId}:${dateStr}`
for **10 minutes**, and it is only called from `resolveProgramTitle` (via
`playTrack`) and `renderPlayer`. A **seek does not re-run it** — the `seeked`
listener calls `resolveMetadataForPosition` and then `scheduleNowPlayingPoll`,
and the comment there explicitly says it "does not re-fetch the schedule". So
a session that started before 01:00 and crossed into 01:00 **keeps** its
yesterday data until the cache expires, while a session that *starts* at 01:19
never gets it at all. **The symptom is time-of-day dependent AND
session-start dependent** — which is exactly the shape that makes a bug look
intermittent and get attributed to a deploy. Re-run the check at 00:50 and at
01:10 and the two will disagree.

**Fix direction (not implemented):** derive the trigger from the window, not
the clock — `localHour * 3600 < windowSeconds`, which at 3 h covers hours 0, 1
and 2 and self-adjusts if the window ever changes. The existing
`windowMs > 60*60*1000` second trigger is dead in practice, because
`seekableStart` is `null` at `playTrack` time — the exact WS21 finding, still
true.

---

### 6. Part 2 — API discovery. The `getplaylistbychannelid` lead is resolved.

**[MEASURED]** All probes `curl --compressed` (without it, gzip prints as binary
garbage — noted because it has burned me before).

**The lead was a misattribution.** `getplaylistbychannelid` returned **500
Server Error** on every parameter shape tried:

```
?id=3240          HTTP 500      ?channelid=164   HTTP 500
?channelid=3240   HTTP 500      no params        HTTP 500
from=&to=         HTTP 500
```

Note the shift from the **400** recorded earlier in this workstream to **500**
now — the same URL, later in the day. A route that changes status class
unprompted is not a parameter problem; it is a **dead route**. All four 500s
are the same 36-byte HTML error. `getplaylistbychannelid` is not a usable lead
and should be struck from the notes.

**The "The id field is required" 400 was never this endpoint.** It came from
`web-api.sr.se/v1/player/ondemand`, whose validator wants capitalised
`Id` and `Type`, and whose `type` is a **closed enum**:

```
type=live      400  "`live` is not a valid type."
type=channel   400  "`channel` is not a valid type."
type=episode   200  17 tracks
```

I enumerated 11 candidate values; **`episode` is the only valid one**. There is
no live-channel variant. This matters: it means historical song data is not
reachable by pointing `ondemand` at a channel.

**A false negative I have to record.** My first `scheduledepisodes` sweep read
the response key as `scheduledepisodes` and reported **0 entries for every date
including today** — a clean-looking sweep that would have supported any
conclusion. The real key is **`schedule`**. Re-run correctly:

```
  0d ago  entries=61  withEpisodeId=42
  1d ago  entries=61  withEpisodeId=42
  7d ago  entries=61  withEpisodeId=42
 30d ago  entries=51  withEpisodeId=36
```

I nearly reported "SR keeps no per-day history" on the strength of a typo in
my own parser. **A sweep that returns zero for *today* is a broken sweep** — if
the most recent date is empty, stop and fix the probe before believing any row
of it.

---

### 7. Part 7 — the decisive experiment. Hypothesis B is REFUTED.

**Hypothesis B:** song metadata for a past live position does not exist at SR;
the ceiling is inherent. This is what the notes have claimed for several
sessions, and it is the reason no code was ever written.

**Stated in advance, what would refute it:** if `ondemand` returns **per-song
tracks for a recent P3 broadcast episode**, then per-song historical metadata
exists server-side, and our sparse timeline is an app limit. **Could the
experiment fail?** Yes — if no episode existed for the target date, or if
`tracks` came back empty. It did not.

**[MEASURED]** `scheduledepisodes` gave episode ids; feeding one to `ondemand`:

```
episode 2864965  "Vaken med P3 & P4"   publishDate "Idag kl 22:02"
  TRACKS: 17
    00:00:27  Rein Me In                Sam Fender & Olivia Dean
    00:10:14  Back To Life              Soul II Soul
    00:20:29  I've Got You Under My Skin Neneh Cherry
    00:25:11  G&T                       The Refreshments
    00:32:51  Maneater                  Nelly Furtado
    00:37:31  Tänk Om                   Victor Leksell & Molly S
    00:45:24  Save My Love              Kygo, Khalid & Gryffin
    00:53:25  Hello Love                Jessie Ware
    ... span 00:00:27 .. 01:45:16
```

**Seventeen songs with per-song boundaries, for a broadcast that finished
yesterday.** Plus a 2012 control (episode 1, P4 Skaraborg) returning tracks
correctly — so this is not a new-feature artifact and not a fluke.

**CORS verified as a browser would see it** (not just a GET):

```
OPTIONS  HTTP/2 200
access-control-allow-origin: https://danielomazarino.github.io
access-control-allow-methods: GET, HEAD
```

`--compressed` was sent, and an `Origin` header was included. It is reachable
from the deployed GitHub Pages origin today, with **no key**.

**Alignment is plausible, not proven.** The episode's schedule start is
`2026-09-28T22:02:00 UTC`; tracks are **relative to the start of the episode
audio**, and the app already uses exactly this mapping for archived episodes
(`relativeStartTime` → `audioEl.currentTime`, app.js:953+). So the arithmetic
exists and is already tested in production for episodes. **What I have not
done** is verify that a *live* channel's DVR `currentTime` maps to the same
episode-relative axis — that needs the device, because on desktop Chromium SR's
HLS does not load and the DVR window cannot be observed at all. **[DEVICE]**

**The two known limits, both real and both ours, not SR's:**
- `duration: 0` and `audio.src: []` in the response — metadata only, no audio.
  We would use it for the timeline, not for playback. Fine.
- Talk programmes return `tracks: []` with HTTP 200 (verified: episode 2864966,
  "Ekot senasta nytt", 0 tracks). So coverage is **music segments only**.
  Roughly: of 61 daily schedule entries, 42 carry an episode id, and of those
  only the music shows carry tracks. Sparse by nature — which is fine, because
  the symptom is *missing titles where there is music*, and that is exactly
  where tracks exist.

**What this does not prove.** It does not prove the fix is small, that the axis
maps cleanly for live, that a 3 h window's worth of lookups are cheap, or that
SR will not rate-limit a scrub that requests many episodes. It proves the
**data is there**. That is the claim that was wrong.

---

### 8. Part 6 — our own path, end to end, and the real ceiling

Traced from the network call to the pixel. **[CODE-READING]**

```
playlists/rightnow?channelid=164     every 45 s (NOW_PLAYING_INTERVAL_MS)
   └─ keep(previoussong); keep(song); keep(nextsong)      app.js:1079-1083
        └─ dedupe by startMs
        └─ push { title, artist, startMs, stopMs }
        └─ sort by startMs
        └─ if (length > 60) splice(0, length - 60)        app.js:1090
   └─ paintNowPlaying()  → compact line, position-aware  ✅
   └─ buildExpandPanel() → header, on-air fields          ❌
```

**The ceiling is ours. [CODE-READING]** `NOW_PLAYING_TIMELINE_MAX = 60`
(app.js:929). One poll adds **at most 3** entries but realistically **1–2**
(one song boundary per 45 s, deduped). So 60 entries ≈ **45–90 minutes** of
history, from a session that started empty. The owner's DVR window is 3 h.

**The owner believed this was a server-side retention limit. It is not.** It is
a constant in our own file, and the comment above it is candid that it is
deliberate: *"so a long listening session cannot grow it without bound"*. The
cap was chosen to bound memory, and it bounds **coverage** as a side effect.
Those are different goals; nothing in the comment says coverage was intended.

**The design consequence worth stating plainly:** the timeline is
**session-scoped and observation-scoped**. It only knows songs that were seen
by a poll **while the app was open**. It is not a query against history — it is
a cache of what happened to be looked at. That is why the coverage is not even
45 minutes in practice but *"however long you listened, up to 45 minutes of
songs"* — a user who opens the app mid-window starts with a timeline that
begins at the live edge, so the **back of the window is empty immediately**,
before the cap is ever reached.

**Two independent ceilings, and only one is the cap:**

| ceiling | size | nature |
|---|---|---|
| `NOW_PLAYING_TIMELINE_MAX` | 60 entries | ours, a constant |
| timeline starts empty at app open | 0–90 min | ours, a design property |
| per-song data at SR | exists, 30+ days | **not a limit** (§7) |

A fix that only raises the constant would help the *middle* of a long session
and **not at all** the back of the window after a fresh open. Worth knowing
before anyone treats "raise 60 to 500" as the fix.

---

### 9. What this workstream did NOT establish

Stated plainly, per the standing rule that unverified ≠ working.

- **Nothing was observed on the owner's iPhone.** Every device-behaviour claim
  above is marked `[DEVICE]` and is the owner's to confirm. The artwork race is
  `[FIXTURE]`: real code, no network, no Safari, no real HLS.
- **The expand-panel mini-bar artwork is untested and untraced.** No test
  references it; I did not find a separate code path for it.
- **The live↔episode-relative time-axis mapping is unverified.** It is the load-
  bearing assumption behind any §7-based fix, and it needs a real DVR window.
  Desktop Chromium cannot load SR's HLS, so I could not test it at all.
- **Request cost is unmeasured.** A scrub across 3 h could touch many episode
  ids. I have no rate-limit data and did not probe for one.
- **"Programme titles missing pre-midnight"** — I established the gate defect
  and showed it is not a regression. I did **not** confirm that fixing the gate
  makes the titles appear; that needs the device, and there may be a second
  cause behind it.
- **I did not verify the tunnel report** — deferred by the owner, and correctly
  so: the tester had no buffering issue.
- **`getplaylistbychannelid` 500 is unexplained.** Dead route is my reading of
  the evidence, not a confirmed fact from SR.

**Harness errors I made this session, so they are not mistaken for findings:**
`extractFn` silently dropped `async` (self-test now covers it); I read
`scheduledepisodes` instead of `schedule` and produced a false all-zero sweep;
my first extractor self-test passed 0/5 because the test function was never
*called*; `buildExpandPanel` is an arrow const, not a declaration, so the
brace-matching extractor cannot see it. Four, all caught, all in the harness.

---

### 10. State, and what I would do next

**Verified at close:** `app.js` md5 `a28914f1b49ce901bde04095e49a1ed3`
**unchanged**; `npm test` **214/214**; no source file touched. `main` clean
apart from the three untracked `WS2x-PROMPT.md` files.

**Ranked by cost-to-answer, not by severity:**

1. **Owner, ~2 min** — the §2 artwork check (scrub, wait 45 s, watch it break).
   Settles the only finding that needs a device, and it distinguishes
   *newly* broken from *still* broken.
2. **Owner, ~1 min** — open `?diag=metadata` (with `localStorage['sr-meta-diag']
   = 'on'`; the URL flag alone is deliberately insufficient) between **00:50 and
   01:10** and read `schedule.gate.fetchedDays`. `['today']` at 01:05 confirms
   §5 on the device.
3. **Free, no device** — the §7 refutation stands on its own. It is already
   enough to stop calling this a data ceiling.
4. **Not started, and it should stay unstarted until 1–3 land** — any code. The
   brief for this workstream forbids it, and the ordering above means the first
   two answers would change what the code should be.

**A caution for whoever writes it.** The two visible defects have *different*
causes (§3) and the metadata problem has *two* ceilings (§8). A single "fix the
song display" change would plausibly appear to work while leaving the header
mismatched and the back of the window empty. That is the failure mode of the
last three sessions, and it is worth more than any of the fixes themselves.

---

## 2026-09-29 (WS26) — one integrated change. The panel describes the playhead.

**Test counts, run fresh:** baseline **214/214** before any edit. Final
**217/217**. `app.js` was `a28914f1b49ce901bde04095e49a1ed3` before this
workstream and is `65663e30477e5d1209ce49eea965d927` after.

**Source and tests are in ONE commit**, as the standing rules require.

### R5 IS **NOT FIXED**. Read this first.

The pre-midnight programme title is **still broken on first load**, and this
workstream did not fix it. It made it *diagnosable*.

**What is fixed:** the gate now asks the right question. It no longer tests
`getHours() < 1` (true for one hour a day) but compares the real DVR window
against the time elapsed since local midnight:

```js
windowReachesYesterday = windowS == null ? null : timeSinceMidnightS < windowS
needsYesterday = windowReachesYesterday === null
  ? pastMidnight                                   // window UNKNOWN -> clock
  : (windowReachesYesterday || pastMidnight)       // window KNOWN  -> window
```

Measured against a 3 h window: correct at **every** hour, where the old formula
was shut for 01:00–02:59 — the band containing the owner's 01:19 test.

**What is NOT fixed: reachability.** `playTrack` runs
`armPlaybackWatchdog → renderPlayer → resolveProgramTitle → fetchSchedule → the
gate`, and `renderPlayer` does **not** call `updateSeekableState()`. No
`timeupdate` has fired yet. So `seekableStart` is still `null` when the gate
runs on the play path, the gate takes the `windowS == null` branch, and it falls
back to `pastMidnight` — which is `false` at 01:19. **The window branch is never
consulted on first load.** The second `fetchSchedule` is inside a tile
click-handler, not a load path.

A re-evaluation hook now exists in `updateSeekableState()` (reached by
`timeupdate` for an HLS transport, so within a few hundred ms of playback on the
owner's iPhone). That closes the gap **after the first tick**, not on first
paint. Whether the owner's report is therefore resolved **is unverified — it
needs the phone.**

**How to tell the two states apart on the device.** `?diag=metadata` (with
`localStorage['sr-meta-diag'] = 'on'`; the URL flag alone is deliberately
insufficient) → `schedule.gate`:

| reading | meaning |
|---|---|
| `gateSource: "clock-fallback"` on first paint | **expected.** The window is genuinely not known yet. Not a bug. |
| `gateSource: "window"` a moment later | the fix engaged. Yesterday is being merged. |
| `gateSource: "window"` but the title is still wrong | a **second** cause. Look at the seek path, not the gate. |
| `windowS: null` and `gateSource: "window"` | impossible — treat as a bug in the diagnostics. |

So: **`R5 = NOT FIXED on first load, fix engaged from the first tick onward,
and the state is now readable rather than silent.** A session that sat at the
live edge from before 01:00 will also have cached the wrong answer for up to
10 minutes; the seek path invalidates that cache, the play path does not.

### CODE CHANGE

`app.js`, one commit. Named functions, so a reader can find each:

- **`resolvePlayheadMeta()`** (new) — the single answer to "what is the
  playhead sitting on?", returning `{ atLiveEdge, song, artwork, programme }`.
  Every consumer reads it: the expand-panel header, the lock screen / car
  display, and nothing else. The compact line keeps its own
  `pickByPosition(nowPlaying.timeline, playheadWallMs())` **byte-identical** —
  R4 was working and changing it would have been the regression.
- **`refreshNowPlayingArtwork(song, kind)`** — signature changed. The
  `target === nowPlaying` identity test is **gone**; it could not separate two
  *live* intents, which is the WS24 regression. `kind` is `'poll'`,
  `'playhead'` or `'episode'`, and an unrecognised value writes nothing.
- **Three cover fields, one writer each** — `onAirArtwork` (poll),
  `playheadArtwork` (seek), `episodeArtwork` (episodes). The old single
  `artwork` field no longer exists. The panel *chooses* between them in
  `resolvePlayheadMeta()` as a **read**, which is the point: a reader cannot
  create a race.
- **`resolveSeekTracksFromSr()` / `fetchEpisodeTracks()` /
  `mergeTimelineEntries()`** (new) — on a seek, resolve the playhead's episode
  from `_srSchedule`, fetch its `tracks`, convert `relativeStartTime` /
  `relativeEndTime` to absolute wall-clock, and merge into the **same**
  timeline the poll writes, sharing its dedupe, sort and cap. Debounced 250 ms,
  cached per episode id for the session, never on `timeupdate`. The 45 s poll
  is **not** removed — it remains the live path and is correct there.
- **`fetchSchedule()`** — window-derived gate (above), plus a re-evaluation hook
  in `updateSeekableState()` guarded by `lastWindowGateKey` so it fires once per
  (channel, date), not four times a second.
- **`repaintExpandPanel()`** (new) — the panel repaint was inlined in two
  places; a third consumer needed it.
- **NOT changed:** `NOW_PLAYING_INTERVAL_MS`, `NOW_PLAYING_TIMELINE_MAX`,
  `LIVE_EDGE_TOLERANCE_S`, `SEEK_ARTWORK_DEBOUNCE_MS`, the compact line's
  selection, and `Spelas just nu` (see below).

### A REAL DEFECT found by driving the code, not by reading it

**Part 3's first draft was dead code.** It passed `cur._srSchedule` straight
into `pickByPosition`, which matches on `e.stopMs`, while the schedule entries
built by `fetchScheduleDay` carry **`endMs`**. So `entry` was *always* `null`,
the function returned on its second line, and the SR-backed lookup never ran.

`resolveMetadataForPosition` has always remapped `endMs → stopMs` for the
programme title — which is exactly why R5's programme lookup worked while this
did not. Same shape, same reason; one place remembered and the other did not.

**Every fallback assertion still passed while this was true**, because they only
test failure paths. A test that checks "nothing is touched" cannot detect
"nothing ever happens". Found by driving the function with 17 real tracks and
watching the timeline not grow. Fixed, and the success path is now driven in
the test.

### TESTS — 217, and 19 mutations, 0 vacuous

| Requirement | How it is guarded | Mutation |
|---|---|---|
| R1 header title | reads `head.song`, never `nowPlaying.song` | reverts → RED |
| R2 header artist | same read, artist included | reverts → RED |
| R3 header cover | the two cover fields | poll writes playhead's → RED |
| R4 compact line | selection expression byte-identical | changed → RED |
| R5 gate | formula + **reachability hook** | hook removed → RED |
| R6 both halves | **driven** poll→seek→poll | mismatch → RED |
| one writer/field | three writer names → three distinct fields | shared field → RED |
| Part 3 fallback | driven, both empty and non-empty | timeline cleared → RED |
| no hardcoded 3 h | rejected in the comparison too | `10800` inlined → RED |

**Four assertions were found VACUOUS and rewritten** — each because a mutation
stayed green:

1. **R1 had no test at all.** Reverting the header to `nowPlaying.song` left
   the whole suite green. The header's *song* was never covered — only its
   artwork. Now `WS26 R1` in `tests/fixpass.test.mjs`.
2. The `10800` constant check missed a constant inlined into the comparison.
3. The cap and the session cache were asserted by **presence**; disabling the
   cap guard with `if (false)` and deleting the cache read both stayed green.
   Both are now **driven** — the cap is asserted on the resulting length.
4. `nowPlaying.song` inside a *comment* failed a negative assertion. Comments
   are now stripped first.

**Two comment-traps and one scope trap in the harnesses**, all recorded so they
are not repeated: `new Date()` is a constructor call and needs a same-scope
shadow, not a parameter; a destructured `deps` field that collides with an
injected binding is a `SyntaxError`; a raw-source slice that runs to EOF polices
prose, not code.

### Part 5 — the label: NOT DONE, and it is the owner's call

`Spelas just nu` is still a hardcoded string, still wrong behind live. The brief
says report the options and stop, so:

| option | what the owner would see behind live |
|---|---|
| **A** — leave it | "Spelas just nu" (today) |
| **B** — show the offset | "−12 min" — needs `dvrOffsetLabel`, which exists |
| **C** — change the words | "Spelas inte direkt" — no data needed, no risk |

I have not chosen. **B** is the most informative and the code already exists;
**C** is the smallest change. This is a product decision.

### Device protocol — the owner

Check the build id under **NYHETER** on the main screen first. **If it is not
the id in the commit below, you are testing old code** and every result is void.

1. **Scrub back 2–3 minutes on P3.** Read the panel: title, artist, cover. All
   three must describe the **same** song. Then **wait 45 seconds without
   touching anything** and read them again. Under the old build the cover
   changed to a different song's while the title stayed put. Under this build
   nothing should change.
2. **Compare the two halves.** The small line under the player and the opened
   panel must name the same song. If they ever disagree, that is R6 and it is
   the important one.
3. **A talk programme** (Ekot, nyheter): the song line may be empty. That is
   correct — talk has no per-song data. What must **not** happen is the line
   going blank when it was populated a moment ago.
4. **Between 00:50 and 01:10** (only if you are up then): open
   `?diag=metadata` and read `schedule.gate`. See the table above for what each
   reading means.

### 5. The one thing that needs your phone: the song-lookup time axis

**This is the single load-bearing assumption in the whole change, and I cannot
test it.** Desktop Chromium cannot load SR's DVR stream at all, so there is no
way for me to observe a live DVR window and compare it against a past
broadcast's per-song times.

**What is assumed:** that a song's time inside a past broadcast maps to the
same clock as the live recording. The app anchors each song to the moment the
programme started (`episode start + the song's offset into it`) and then treats
that as a wall-clock time it can look up in the DVR window. SR publishes no
audio-start offset, so the episode start is the only anchor available.

**What to look for.** Find a programme you remember well — a music show is best
— scrub to a song you can identify by ear, and check **when the title appears
versus when the song actually starts**:

| what you see | what it means |
|---|---|
| the title appears as the song starts, and changes at the right moments | the axis is right. This is the good case. |
| the title is right but appears **late** — you hear the song, then the title catches up | the app is resolving slightly behind the playhead. |
| the title appears **early**, before the song starts | the axis is shifted the other way. |
| the title is a **different song entirely** from the one you can hear | the worst case, and the one to report. It means the window and the episode are being matched to the wrong programme. |
| the title never appears at all | Part 3's lookup returned nothing; the panel is falling back to the polled timeline, which is the intended degradation. |

**The failure mode is bounded, and worth knowing before you report:** a shifted
axis makes titles appear at the wrong point *within* a programme. It does not
blank the panel, and it does not show another programme's songs. But a title
belonging to a different song is exactly the "cover race" symptom in a new
place, and if you see it, say so plainly — it would mean the anchoring needs
revisiting and I have no way to find that out without you.

**Two other things I could not measure:** how many requests a scrub across the
full 3 h window actually costs (it is debounced and cached per episode, but I
have no rate-limit data and did not go looking), and how long SR keeps the
per-song data for a given episode.

### Deploy record — 2026-09-29

Commit `1b4287b` (source + tests), `8f183ce` (build artifacts). Pushed to
`main`. **Expected build id: `1b4287b`** — it is the small line under NYHETER.
If the owner does not see that id, they are testing old code.

Artifacts: `app.e0ee24e9.js`, SW cache `minradio-85ed3a53`,
`styles.f420a62b.css` (unchanged).

**The four deploy checks, run individually against the live site:**

| # | check | result |
|---|---|---|
| 1 | live `index.html` references the new bundle | **PASS** |
| 2 | the bundle *fetched from the live URL* contains the fix | **PASS** |
| 3 | served bundle byte-identical to the local build | **PASS** |
| 4 | live service worker names the new cache | **PASS** |

**They all FAILED on the first run, and that is worth recording.** The live
site served `app.cef0a7f2.js` — the WS24 build — and the new bundle returned
**404**, which is the signature of a real failed deploy, not a cache hit.

The distinction that mattered: `git rev-parse origin/main` was `8f183ce`, and
`raw.githubusercontent.com` served `app.e0ee24e9.js` with HTTP 200, so the
push had landed. The Pages API then reported `status: "built"` for commit
`8f183ce` — **the exact commit just pushed** — 45 s after the push. So the
deployment had succeeded and the edge was still propagating. A `?cb=` cache
buster did not help, which is the observation that ruled out "my own request
was cached".

**Had I trusted the first FAIL, I would have reported a broken deploy that did
not happen. Had I trusted the first PASS of a *different* check, I would have
missed it.** The rule this earns: a 404 on a freshly pushed asset means
"propagating", not "failed", **only after** confirming the commit is on the
remote and the Pages build reports `built` for it. Both were confirmed before
the re-run.

---

## 2026-09-29 (late, owner device result) — HISTORICAL SONGS WORK. A live-edge mismatch is OPEN.

**Build `1b4287b` on the owner's iPhone 13, P3, 02:50, at the LIVE edge.**

### What the owner confirms WORKS

**The historical song lookup — the thing WS26 was written for — works on the
device.** This is the first device confirmation of it, and it is the item that
three sessions had recorded as an SR "data ceiling" before WS25 refuted that.
The timeline now resolves past positions from SR's per-episode track list rather
than only from what the app happened to hear while open.

### What is OPEN: the two halves disagree AT THE LIVE EDGE

Screenshot evidence, one moment, at the live edge (pill reads `LIVE`):

| surface | shows |
|---|---|
| expanded card, cover + title + artist | **"More!" / Robin Bengtsson** |
| row 4 (`.now-playing-line`) | **"Depeche Mode – Enjoy The Silence"** |

**These are different songs, at the same instant, on the same channel.**

**MECHANISM — located in the source, not guessed.**
`resolvePlayheadMeta()` chooses the song like this:

```js
song: atLiveEdge ? (nowPlaying.song || hit) : (hit || null),
```

At the live edge it **prefers the poll's `nowPlaying.song`** and only falls back
to the timeline (`hit`). Row 4 uses `hit` unconditionally. So the two surfaces
can never agree whenever the poll's current song and the timeline entry covering
the same wall-clock moment differ — which is exactly what the screenshot shows.

**The comment beside that line states the assumption that is now falsified:**
*"the timeline entry is the same song by construction"*. It is not. The timeline
is built from `previoussong` / `song` / `nextsong` across polls, and the poll's
`song` is whatever the most recent response said. Between a song boundary and
the next poll they disagree, and the card shows one while row 4 shows the other.

**This is R6 — "the two halves must never disagree" — failing in the one
configuration not yet exercised.** Everything verified so far was behind-live.
`AGENTS.md` §12 records R6 as the cheapest and most important check; it is the
check that just found a live defect.

### Why preferring the poll was a deliberate choice, and why it is now wrong

The choice was made so the live case would stay byte-identical to the pre-WS26
path. That is a real reason, and it is why the mismatch is easy to miss: both
halves are individually defensible and jointly wrong.

**The fix shape is small and is NOT yet applied:** make the live edge use the
same source as row 4 (`hit`), or make row 4 use `nowPlaying.song` at the edge.
**One source, both surfaces** — the same rule the rest of WS26 was built on.
Note the trade-off the implementer must check: the timeline can be *empty* at
the live edge if no poll has landed yet, in which case the card must fall back
to the poll's song rather than blanking. **The edge case is "timeline empty",
not "poll and timeline disagree".**

### For the next pass — device checks, in order

1. **The live-edge mismatch (this one).** On any music channel at the live edge,
   compare the card's song with row 4. Report whether they agree, and if not,
   whether one is consistently ahead of the other.
2. **Does the cover follow the song?** The cover is chosen by which song won, so
   once the song agrees the cover should follow. Confirm.
3. **Historical titles: is the song right, not just present?** Scrub back to a
   song you can identify by ear and check the title belongs to *that* song. A
   title from a neighbouring song means the time-axis anchoring is off — the one
   load-bearing assumption WS26 could not test offline.
4. **Wait 60 s after a scrub.** The cover must stay on the scrubbed-to song. If
   it swaps to the live song, the 45 s race survived.
5. **Talk radio (P1).** The song line should empty naturally and the programme
   name must remain. A blank programme name is a regression.

### State

`1b4287b` (source + tests) -> `8f183ce` (artifacts), pushed. 217/217. All four
deploy checks PASS against the live site. **The live-edge mismatch is OPEN and
is the next thing to fix.** Nothing else from WS26 is known-broken on the device.

---

## 2026-09-29 (WS27) — the two halves now share ONE song rule, including at the live edge. DEPLOYED.

**Build id to look for: `c016cdb`** (the small line under NYHETER). Bundle
`app.45289cda.js`, SW cache `minradio-b024e76c`, `styles.f420a62b.css` unchanged.

### R6 is addressed — the mechanism is now measured, not assumed

The WS26 log entry said the card preferred the on-air poll at the live edge
while row 4 read the timeline, and that this "explains" the mismatch. **That
was not sufficient**, because the mechanism that made the two differ was still
unmeasured. The agent established it by driving the real functions:

`pickByPosition()` returns the **first** containing entry in a `startMs`-sorted
array. A **shadowing** entry — an earlier-starting entry that still spans now, be
it an overrunning polled `previoussong` or a Part-3 merged track anchored at an
episode start — **shadows** the polled song at the live edge. That is the
divergence. The comment asserting *"the timeline entry is the same song by
construction"* was simply false, and is now removed.

### The change

One rule, both surfaces, the edge included:

```js
const song = hit || (atLiveEdge ? (nowPlaying.song || null) : null);
```

No edge branch for the song at all. The timeline wins whenever it has an entry;
the on-air poll survives **only** as the empty-timeline fallback, so the card
can never blank. The cover is now chosen by asking **which song won**
(`winnerIsOnAir`) rather than which side of the edge we are on — because a
position test can disagree with a song test, which is how a real title ended up
under a stranger's cover.

**Row 4 behind live is unchanged** — that is R4, it works, and changing it would
be the regression rather than the fix.

### A genuinely wrong test fixture, found and fixed

The old "at the live edge" case set `atLiveEdge: true` while the playhead sat
**150 s behind** the edge — two facts that contradict each other, since the app
derives `atLiveEdge` from `distanceFromLiveEdge <= 10 s`. It only passed because
the resolver trusted the poll unconditionally at the edge. **It asserted the
right answer from a world that cannot exist**, and could not tell a correct
resolver from one that always trusts the poll. The edge cases now use a playhead
genuinely on the edge.

### Tests: 217 → 223, and red was proven

6 new **driven** tests (real functions extracted from `app.js` by brace matching
and executed; nothing re-typed into a script). Verified red by restoring the
pre-change `app.js`: **3 fail / 220 pass**, then restored by checksum
(`d6476b74…` before and after). 6 mutations, all red; one mutation was reported
**NO-OP** and replaced, which is the correct handling.

**Two WS26 tests were restated under §7b**, with the reason recorded: they pinned
the *old shape* by source text, and that shape is exactly what the owner's device
falsified. They were restated **more strongly** — the property asserted is now
"one timeline read, no poll-first preference", not a literal expression.

### Deploy record

`c016cdb` (source + tests) → `534e289` (artifacts) → pushed. **223/223.**

| # | check | result |
|---|---|---|
| 1 | live `index.html` references the new bundle | **PASS** |
| 2 | the bundle fetched from the live URL contains the fix | **PASS** |
| 3 | served bundle byte-identical to the local build | **PASS** |
| 4 | live service worker names the new cache | **PASS** |

Check 1 **FAILED on the first run** and showed the old bundle — the WS26 lesson
applied again: the commit was confirmed on the remote (`git ls-remote`) and
`raw.githubusercontent.com` served the new bundle with HTTP 200, so it was edge
propagation, not a failed deploy. It propagated on the next poll.

**The defect itself is fixture-proven and NOT device-verified.** The owner's
strings reproduce, and the fix makes the halves agree on that world — but whether
A was the *physical* cause at 02:50 is only settled by the phone.

### NOT DONE
- **No device verification.** Nothing here was observed on the iPhone.
- R5 (pre-midnight programme title) untouched; still unreachable on first paint.
- `Spelas just nu` untouched — the owner's decision, option A.
- `api.sr.se` returns HTTP 500 from the build machine on every path while the
  owner's phone reaches it normally. **Not an SR outage; cause not established.**
  It was not used as evidence for anything.

### Device checks, in order

1. **Build id must read `c016cdb`.** Otherwise you are testing old code.
2. **The live edge.** On any music channel at the pill reading `LIVE`, compare
   the card with row 4. They must name the same song. This is the fix.
3. **Wait 60 s** at the edge — nothing may change.
4. **Scrub back**, then wait 60 s — the cover must stay on the scrubbed-to song.
5. **Talk radio (P1)** — the song line may empty; the programme name must stay.

---

## 2026-09-30 (WS29) — the timing number is now visible on the phone. DEPLOYED.

**Build id to look for: `5d92f76`.** Bundle `app.39e44300.js`,
`styles.a7560d22.css`, SW `minradio-54ca13fd`. **235/235** (was 223).

### What shipped

A small section at the bottom of the existing **Info** sheet (⚙️ cog → Info),
containing a switch labelled **"Visa tidsdiagnostik"** and a readout line. It
shows `edgeMinusNowS` — the app's belief about where the live stream ends,
compared with the real clock — as **a whole number of seconds, signed**, in
plain Swedish.

**It is hidden and inert until switched on**, and shows
*"Starta en radiokanal först"* when no radio channel is playing, rather than
`null` or a misleading `0`.

### Why this was necessary, and it is a real failure mode

WS23 built the measurement. It was **never read on a device**, for two reasons,
both now removed:

1. `metaDiagGateOpen()` needs a `localStorage` flag **AND `?diag=metadata` in the
   URL** — and **nothing in the app ever wrote that flag**. It was read, never set.
2. The snapshot went to `console.log` and `localStorage` only. **Invisible on a
   phone.**

**And the near-miss, which is the part worth keeping.** My first brief asked for
a switch that sets the flag, required the gate to stay intact, and told the owner
to open the app **normally**. **Those three cannot all hold** — the URL half would
never be present. The coding agent refused to build it and proved it: with the
flag on and a normal URL, `gateOpen` is `false` and the snapshot is `null`. So the
panel would have shown "no data", and that "no data" would have been very easy to
report as a measurement. **A rig that cannot fail is worse than no rig**, and I had
written one into a brief.

### The approved resolution, and why the gate survives

**Option 1, an owner decision recorded 2026-09-30:** the panel reads
`metaDiagBuildSnapshot()` **directly**, on its own switch. `srMetaDiagSnapshot()`
still calls that body **only after** `metaDiagGateOpen()` returns true, so the
ordering — not a promise — is the protection.

**Verified on the live site after deployment, all four cases:**

| case | URL | flag | `gateOpen` | snapshot |
|---|---|---|---|---|
| A — panel path, **no query** | `/` | `on` | `false` | `null` (panel reads the body regardless) |
| B — gate path | `?diag=metadata` | `on` | `true` | object |
| C — flag off | `?diag=metadata` | `off` | `false` | `null` |
| **D — shared link, no flag** | `?diag=metadata` | absent | **`false`** | **`null`** |

**Case D — the reason the gate exists — still returns nothing.**
`metaDiagGateOpen()` is byte-identical to WS27. Rejected alternatives: the switch
navigating to `?diag=metadata` (puts a diagnostics flag in a URL), and dropping
the URL half of the gate (a shared link could then enable diagnostics).

### No regression — the additive proof

- **`app.js`: 0 removed code lines** (154 insertions). `styles.css`: 0 removed.
- **Byte-identical:** `metaDiagGateOpen`, `streamEdgeWallMs`,
  `resolvePlayheadMeta` (WS27's one-song rule), `playheadWallMs`, `pickByPosition`.
- **No correction constant** — count 0, and the guard test still green.
- **No protected constant touched.** `Spelas just nu` intact.
- **Four deploy checks PASS**, all on the first run (no propagation delay, unlike
  WS26 and WS27).

### NOT FIXED — stated plainly

**This workstream shipped the instrument, not the cure.** The **~25 s programme-skip
offset and the 10–15 s song-title offset are both still open.** No reading has
been taken on any device yet. Also untouched: the false `DATERANGE` comment
(noted, not edited, as briefed), and R5 (not marked fixed — reported working by
the owner but not attributable to WS27, and possibly service-worker dependent).

### Device check — next session

On the iPhone, **confirm the build line reads `5d92f76`**, then:
start a channel with **hourly news** → tap **programme-skip once** → ⚙️ cog →
**Info** → scroll to the bottom → turn on **Visa tidsdiagnostik** → read the
number, and **report it with the build id**.

---

## 2026-09-30 (late) — THE MEASUREMENT IS A TAUTOLOGY. WS29's number measures nothing.

**Read this before any further timing work. It corrects WS22, WS23 and WS29 at
once, and it is the most important entry in this file.**

### The owner's report

Owner, iPhone, build `5d92f76` (the WS29 build — **confirmed in a screenshot**,
so no stale-service-worker confound):

> "when i watch the number it changes every second to different values between
> +1 to -7 and all numbers in between are present at different seconds."

**That is the playhead moving. It is not a stream-versus-clock offset, and it is
not evidence about the ~25 s.** A value that changes every second cannot be a
constant bias.

### The cause, from the shipped code

`app.js`:

```js
function streamEdgeWallMs() {
  const end = state.current ? state.current.seekableEnd : null;
  if (!Number.isFinite(end)) return null;
  return Date.now() - (end - (audioEl.currentTime || 0)) * 1000;   // (1)
}
```

```js
edgeMinusNowS: (() => {
  const e = streamEdgeWallMs();
  return Number.isFinite(e) ? Math.round((Date.now() - e)) / 1000 : null;
})(),                                                               // (2)
```

Substituting (1) into (2), **`Date.now()` cancels**:

```
edgeMinusNowS = round((Date.now() - (Date.now() - (end - currentTime)*1000)) / 1000)
              = end - currentTime
              = distanceFromLiveEdge
```

**And that is a number the app already computes for itself**, at `app.js:827`:
`cur.distanceFromLiveEdge = Math.max(0, end - audioEl.currentTime)`.

**MEASURED** (both expressions transcribed and executed): `0, 2.4, 4.9, 7.3, 1`
— **identical to `distanceFromLiveEdge` in every case.**

### What this means

**The app has no second clock.** Any quantity derived from `seekableEnd` and
`Date.now()` is the app comparing itself with itself, and the difference is
identically zero by construction. `edgeMinusNowS` was never capable of detecting
an offset, and therefore never was a measurement.

**This retires a belief held since WS22:** that the "10 s offset" was a constant
the app applied. **It was not. There is no constant, and there never has been.**
The number on the screen was always the playhead's own position, restated.

**WS29 shipped this.** The panel, its placement, its Swedish wording, its
graceful degradation and the intact security gate are all correct and worth
keeping. **The quantity it displays is wrong**, and 235 tests passed because the
tests were written from the same formula. **A gate that cannot fail — and this
one was mine, reviewed and deployed without reducing the algebra.**

### Also withdrawn: the "sign mismatch" reasoning

Earlier in this session I reported that the PDT-derived window end sits **~30 s
ahead** of the local clock, and that this **contradicted** the owner's
"early" symptom, so the app's edge belief "could not explain it."

**That reasoning was wrong, and it rested on the same substitution error.** If
`edgeMinusNowS` is identically zero, there is no sign to contradict. The
apparent 30 s figure is a difference between **a playlist end** (from the CDN)
and **a playhead position** (from the app) — **two different quantities, not two
readings of the same one.**

### What a real measurement requires — two different sources

```
trueEdgeWall  = headPDT + sum(EXTINF)            <- SR's own clock (CDN, CORS *)
appEdgeBelief = the app's assumption about now   <- seekableEnd, read as a clock
offset        = appEdgeBelief - trueEdgeWall      <- signed, no constant fitted
```

**Only the second term exists in the app today.** The first is browser-readable
(`#EXT-X-PROGRAM-DATE-TIME` at playlist head, 1700 × `#EXTINF:6.4` = 3.02 h) and
is **not** wired into the app at all. Until it is, **the offset cannot be
measured on any device**, and no amount of reading the current panel will help.

**The PDT-derived figure is itself drifting** — `+30.8 s`, and `+28.6/+28.4/+28.1`
thirteen minutes earlier: **~2 s in 13 min. Never treat it as a constant.**

### State at close of session

`main` = `4c7083d` (plus the deploy commits), **235/235**, tree clean. **Live
build `5d92f76`** — `app.39e44300.js`, `styles.a7560d22.css`, SW
`minradio-54ca13fd`. All four deploy checks PASS.

**What is fixed and working:** WS27's one-song rule (R6, code-proven behind
live); the historical song lookup (owner-confirmed on device); the Info-sheet
readout itself; the diagnostics gate, verified intact in all four cases.

**What is NOT fixed — named as not done:**
1. **The ~25 s programme-skip offset.** Unmeasured. Not even instrumented.
2. **The 10–15 s song-title offset.** Unmeasured, and per the owner a different
   mechanism.
3. **The tautological readout.** Live on the owner's phone now; it displays the
   wrong quantity and should be replaced or hidden.
4. R5 (pre-midnight title): owner reports it working on `c016cdb`, but WS27
   provably did not cause it and it may be service-worker dependent. **Not
   marked fixed.**
5. The false `DATERANGE` comment (`app.js:3337`) — still there, noted not edited.

### Next session — do these, in order

1. **Fix the panel before anything else.** It is currently showing the owner a
   number that means nothing, and the owner has been asked to read it. Either
   replace it with a genuine two-source comparison, or **hide it**. Do not leave
   it on screen as-is.
2. **Decide the two offsets are one problem or two.** The owner has said
   explicitly they are not the same. Instrument them separately.
3. **Only then** consider a fix, and never with a constant.

---

## 2026-09-30 (WS30 brief written) — THE TAUTOLOGY IS RESOLVED. A second clock EXISTS, and I measured it.

**This is the most important entry since the tautology correction above. The
instruction "replace it with a genuine two-source comparison" was written as an
open question. It is no longer open: the second source is real, it is
browser-readable, and I have measured it.**

**No source code changed. `main` = `0cb7f0d`, tree clean, 235/235. Brief written
to `WS30-PROMPT.md` (untracked by design, like `WS26-PROMPT.md`).**

### 1. The tautology is confirmed in the shipped source

`app.js` `streamEdgeWallMs()` (~1695) and the `edgeMinusNowS` IIFE (~6012).
`Date.now()` cancels between them and the result is identically
`distanceFromLiveEdge`, which the app computes for itself at ~827. `edgeAsWallClockIso`
is `new Date(Date.now() - x)` — **also** restated. Every quantity in `streamEdge`
is the app's clock against itself.

### 2. The independent clock EXISTS, is CORS-open, and I measured it

| probe | result |
|---|---|
| `https://ljud1-cdn.sr.se/lc/p2.m3u8` (master) | 200, `application/x-mpegURL` |
| `access-control-allow-origin` with a github.io `Origin` | **`*`** |
| `https://ljud1-cdn.sr.se/lc/p2/p2_320.pls` (variant) | 200, 5022 bytes |
| `#EXT-X-PROGRAM-DATE-TIME` in the variant | **exactly 1**, at the head |
| `#EXTINF` | **1700** |
| `sum(#EXTINF)` | **10880.0 s** (3 h 1 m 20 s) |
| `#EXT-X-DISCONTINUITY-SEQUENCE` | 0 |

```
trueEdgeWall = headPDT + sum(EXTINF)
```

All three variants (`p2_32`, `p2_128`, `p2_320`) agree on the sum and the head
PDT, so **the bitrate choice does not affect the reading** — I verified rather
than assumed it.

### 3. MEASURED: the true stream edge is ~25–33 s AHEAD of this machine's clock

Repeated samples of `now − trueEdgeWall`: **−25.0, −25.6, −24.4, −28.1, −29.3,
−30.0, −30.7, −31.3, −32.6 s.**

**It is real, signed, non-zero — and it DRIFTS (~4 s over 40 s of sampling).**
So it is not a constant, and `AGENTS.md` §5 is vindicated by measurement: a
fudge factor fitted to this would be wrong within minutes.

**What this does NOT prove:** anything about the owner's iPhone. My clock is not
their clock, and a large part of −28 s may be *this machine's* clock error or
Akamai edge behaviour. **Do not record "the offset is 28 s" as a finding.**

### 4. A methodology error of mine, corrected in place

My first sweep reported **`ljud2 = −36.0 s` with a HIGHER media sequence than
ljud1's `−29.6 s`** — physically impossible, and it was my error: **one shared
`now` reused across four sequential fetches.** Re-measured with a per-request
clock: ljud1 −31.1 / ljud2 −30.0, ljud1 −29.3 / ljud2 −28.6 — consistent.

**The rule this earns: every sample takes its own clock reading, immediately
after its own fetch.** A sweep containing an impossible row is a broken sweep
(`AGENTS.md` §2), and mine nearly became the evidence for a fix.

### 5. The fix hypothesis — ARITHMETIC ONLY, not implemented, not verified

`seekToProgramTime`: `target = seekableEnd − (now − startMs)/1000`. The true
media position of that programme start is `seekableEnd − (trueEdgeWall − startMs)/1000`.
The app's target is therefore **~28 s LATER in the programme than intended** — it
misses the first ~28 s.

**The direction is NOT reconciled with the owner's "lands early" wording, and
that is unresolved.** It may be the audio, the title, or a different
mechanism. I will not let a reading "confirm" a sign until the owner is asked.

### 6. What this changes about the queue

- **The offset is now measurable on ANY device, and partly WITHOUT the iPhone.**
  The playlist is CORS-open, so the fetch and the panel can be browser-driven.
  This is the first time the offset question has been answerable offline.
- **The ~10–15 s song-title offset is still untouched and still separate.** The
  owner has said they are not the same problem, and nothing here changes that.
- **WS29's panel is still wrong on the owner's phone.** Until WS30 lands, it
  shows a meaningless number. **Hiding it is a legitimate outcome** if the
  two-source comparison proves impossible in-app.

### 7. NOT DONE, named as not done

1. **No code changed.** The brief is written; nothing is implemented.
2. **The ~25 s programme-skip offset — still unmeasured on the device and
   unfixed.** §5 is arithmetic, not a measurement.
3. **The 10–15 s song-title offset — untouched.**
4. **The tautological readout — still live** on the owner's phone.
5. R5, the false `DATERANGE` comment, Android, E1b, podcast search — all
   untouched.

---

## 2026-09-30 (WS32) — DEPLOYED. The instrument is live; the offset is still unmeasured.

**Build id to check on the phone: `5eeabb9`.** Bundle `app.fbdc9a4d.js`, SW cache
`minradio-ba0c31fd`, styles unchanged (`a7560d22` — no CSS changed).
**256/256** (was 253). Commits: `5eeabb9` (source+tests), `0866897` (artifacts),
`d4d3131` (status block). **LIVE and verified by me directly, not only by the
agent** — see the verification table at the end.

### The one-line summary

WS30/31/32 **shipped the instrument, not the cure.** The tautological readout is
gone, the panel now tells the truth in every state, and the ~25 s programme-skip
offset is **still unfixed and still unmeasured on any device.**

### What is now true (verified)

| claim | evidence |
|---|---|
| The WS29 "offset" was a **tautology** | `edgeMinusNowS = (now − (now − X))/1000`; `Date.now()` cancels → identically `X` = the playhead's own distance from the buffer edge. The app compared its clock with itself. |
| A **second, independent clock exists** and is browser-readable | the HLS variant playlist carries **exactly 1** `#EXT-X-PROGRAM-DATE-TIME` + 1700 `#EXTINF` summing to **10880.0 s**; `trueEdgeWall = headPdt + sum(EXTINF)`. SR's CDN sends `access-control-allow-origin: *`. |
| The bias is **real, signed, non-zero — and DRIFTS** | measured −24.4 … −32.6 s across 9+ samples, **spread 5.50 s**. `AGENTS.md` §5 vindicated by measurement: a constant fitted to this would be wrong within minutes. **This is measured from a desktop, NOT from the owner's iPhone.** |
| The panel no longer shows a self-referential number | it shows the **two-source** difference, plus both raw clocks and the sample age |
| The panel no longer lies about a playing channel | direct-MP3 → "Direkt ljud — ingen strömklocka att jämföra med" |
| A snapshot **error** is no longer reported as "start a channel" | own state, checked before the no-stream branch |
| The dead clamp line is **live** | `dvr.seek` now exposes `SEEK_EDGE_DIAG.clampedByS`, which is written on **both** real seek paths (`seekToLive`, `seekToProgramTime`) — reachability **proved**, not assumed |
| The security gate is intact | shared `?diag=metadata` with no flag → `gateOpen:false`, snapshot `null` |

### The state on the phone, in plain Swedish — all four are honest

1. `Starta en radiokanal först` — nothing is playing (unchanged, correct)
2. `Direkt ljud — ingen strömklocka att jämföra med` — playing, but direct
   audio, so there is genuinely no playlist to read
3. `Mäter…` / `Kunde inte läsa strömmens klocka` — sampling, or it failed
4. a **signed number + `Mätt nyss` / `Mätt N s sedan`** — a real two-source reading

**A non-numeric state is a result, not a failure.** The panel can no longer show a
`0` that means "unknown" — that was the defect class WS30 exists to eliminate.

### THE QUESTION ONLY THE OWNER CAN ANSWER — it decides the next workstream

The owner reports the programme skip **"lands early"**. The arithmetic says the
app's target would sit **~28 s LATER** than intended. **These disagree.**

I will not let a number be used to pick a side. Ask, without leading:

> When you skip to a programme, does the audio start **at the beginning**, or
> **partway in / before the beginning**? And is the **title** wrong, or only the
> **audio**?

**A disagreement is a useful answer.** Do not resolve it by choosing the reading
that fits the arithmetic (`AGENTS.md` §10, §11).

### What the next session must NOT do

1. **Do not add a correction constant.** Zero now. The bias drifts ~5.5 s over
   minutes; a constant is wrong within minutes. "10 seconds" already became
   folklore across three workstreams in this repo.
2. **Do not "fix" `!dvr || !dvr.streamEdge`.** I asserted that guard as the cause
   of the WS31 defect and **I WAS WRONG** — `streamEdge` is a top-level key of the
   unconditional `dvr:`, so it always exists and the guard cannot fire. The real
   cause was `status:'idle'` left by an early return. The agent caught this and
   recorded the correction; do not re-assert my dead claim.
3. **Do not trust a browser observation without grepping the SERVED file** for
   your own symbols. `index.html` loads the **hashed** bundle, so staging source
   into `dist/` does nothing. This agent's *first* WS30 browser run executed
   **pre-WS30 code** and it nearly invalidated the whole session.
4. **Do not anchor a test on a field name that occurs twice.** `clampedByS:
   SEEK_EDGE_DIAG.clampedByS` appears in both `streamEdge` and `dvr.seek`; the
   mutation replaced one and the test stayed green. Same class as the M13 rename
   that once passed here.
5. **Do not treat a green suite as a regression check.** Run the mutations. That
   is the only thing separating "the tests pass" from "the tests can fail".

### METHOD NOTES worth keeping (three traps, all hit in this session)

- **Every sample takes its own clock reading, immediately after its own fetch.**
  My first sweep reused one `now` across four sequential fetches and produced a
  physically impossible row (a CDN host 6 s "behind" a later one). A sweep
  containing an impossible row is a broken sweep (`AGENTS.md` §2).
- **The bundle hash is content-derived, so it is NOT comparable across trees.**
  A dry run on `84d22a6` predicted `app.233f96c9.js`; the real build is
  `app.fbdc9a4d.js` because the tree then carried 3a+3b on top. **All *structural*
  predictions matched**; only the hash differed, and that difference is expected.
- **The Pages URL is `https://danielomazarino.github.io/Min-SR-radio/`.** I probed
  `/Min-Radio-app/` first and got a **404** by asserting a URL from a neighbouring
  project instead of reading `git remote`. Read the remote, then measure — a 404
  from a guessed URL is exactly how a broken deploy gets retold as "propagating".

### The regression bar, for the next change

The owner approved continuing on one condition, verbatim: *"i approve the needed
changes as long as you verify that no regression errors happen due to it. safety
before speed in solutioning."* WS32 ran a 12-point checklist, **all 12 PASS, none
skipped** — including the gate function byte-identical **in the built bundle and
on the live site**, all 7 timing constants identical, 0 correction constants, and
`seekToProgramTime`/`seekBy`/`seekToLive`/`playheadWallMs`/`dvrPositionToDate`
byte-identical. **Keep that bar. A check not run is reported as NOT RUN, never
as PASS.**

### Verification I ran MYSELF, after the agent's hand-back (not taking its report)

- `npm test` → **256/256, 0 fail** from the committed tree
- Live `https://danielomazarino.github.io/Min-SR-radio/` → **200**, serving
  **`app.fbdc9a4d.js`**, and that bundle contains
  **`APP_BUILD = '5eeabb9'`** — independently confirmed, so the owner can trust
  the build id in the instructions
- Working tree clean of source; only `ENHANCEMENTS.md` (this file, mine) and the
  three `WS3*-PROMPT.md` files are uncommitted

### NOT DONE, named as not done

1. **The ~25 s programme-skip offset is NOT fixed and NOT measured on the
   device.** Nobody has read a number off the new panel. Every claim is
   code / fixture / browser evidence.
2. **The 10–15 s song-title offset is untouched and unexplained**, and the owner
   has said explicitly it is a *different* mechanism.
3. **The HLS measurement path has never been exercised end-to-end on desktop.**
   Chromium falls back HLS → direct MP3, so the panel cannot show a real offset
   there. Device-only, unavoidably.
4. **The owner's question above is unanswered**, so the *direction* of the defect
   is not established.
5. R5 (pre-midnight programme title), the false `DATERANGE` comment, the
   `Spelas just nu` label, Android, E1b (tunnel/buffer), global podcast search,
   the lock-screen-wrong-PWA item — all untouched.
6. **No device verification of anything.** Deploying proves the right code is
   **served**; it says nothing about how it **behaves**.

---

## 2026-09-30 (WS33 proposed) — the requirements table was stale in BOTH places. Corrected.

**No source changed.** `AGENTS.md` §12 and `.github/instructions/min-radio.instructions.md`
were both carrying a requirements table that had gone stale, and the second one
matters more than the first: it is the **auto-discovered** copy, so the coding
agent's separate chat loads it automatically. A stale table there does not just
mislead — it is *the first thing the agent reads about what the product is*.

| row | said | is (verified 2026-09-30) |
|---|---|---|
| R1–R3 | **failing** (in the instructions copy) | **code-proven behind live**, never device-verified |
| R5 | **regressed** / "the gate is correct but unreachable" | mechanism **fixed**; a reachable re-evaluation path exists in `app.js` (`updateSeekableState`, the `lastWindowGateKey` block). **Behaviour unverified.** |
| R6 | **failing** / "this is the next fix (WS27)" | **fixed in WS27, commit `c016cdb`, deployed** |

**How I verified each, rather than trusting a log:** I ran `npm test` →
**256/256, 0 fail**; I read the R5 call site in the current `app.js`; I
confirmed the R6 fix line is present (`const song = hit || (atLiveEdge ? …)`);
I confirmed both files are **tracked** (`git ls-files --error-unmatch`), which
is what `AGENTS.md` §13a requires for a handover to be real.

**The lesson, and it is the general one:** a status table that describes a
**mechanism** goes stale silently the moment the mechanism is fixed, and the next
session re-derives it from scratch at a cost of hours. R5's old line said
"correct but unreachable" — true when written, false after WS26 Part 4, and
nothing about the *file* signalled the change. **Prefer stating what was
observed and on which build** over stating what the code "is".

**Corollary I should not have had to learn twice:** the two files drift
independently. Fixing `AGENTS.md` alone would have left the **auto-discovered**
copy — the one the agent actually reads — still saying "failing" on R1, R2, R3
and R6. Any future edit to the requirements table must change **both**.

## 2026-09-30 (WS33 proposed) — what is actually next, and why it is not code

`ENHANCEMENTS.md`, `SESSION-STATUS.md` and the tree all agree on one fact:
**WS30/31/32 shipped the instrument, not the cure.** Build `5eeabb9` went live
on 2026-09-30, and **no report of a device reading of the new panel exists
anywhere in the log** — every number behind the ~25 s programme-skip offset is
code, fixture or desktop-browser evidence. (Absence of a report is not proof
nobody looked; it is proof there is nothing for me to review.)

So the next workstream is **a device measurement session, and it is not a code
change.** Three questions, one trip, because all three need the same device and
the same app state:

1. **The programme-skip defect** — does the audio start **at the beginning** or
   **partway in**, and is the **title** wrong or only the **audio**? The
   arithmetic says the app's target sits ~25 s **later** than intended; the owner
   reported "lands early". **These disagree, and the disagreement is the finding.**
2. **The two-source number** on the new panel (cog → Info → switch on) — does
   the ~25 s bias exist on the owner's device at all, or is it an artifact of my
   machine's clock?
3. **R5** — the pre-midnight programme title, testable in the same session after
   midnight.

**Why not fix it now:** the only available reading is a desktop one, from a
machine that is not the owner's phone, and `AGENTS.md` §5 exists because "10
seconds" became folklore across three workstreams after exactly this move. A fix
authored on a desktop measurement would be a fudge constant wearing a fix's
clothes.

**Named NOT done:** nothing built, nothing pushed. No device verification of
anything. The ~25 s offset remains **unfixed**, and WS33 will *diagnose* it — a
reading that says "the cause is not the clock" is a different workstream, not a
smaller version of this one.

## 2026-09-30 (WS33) — THE PANEL IS NOT MEASURING A CLOCK. IT IS MEASURING THE PLAYHEAD.

**This supersedes my own proposal immediately above it.** I had proposed a device
measurement session as WS33. Writing that protocol, I transcribed the two
expressions the whole offset story rests on and checked them against each other.
**They do not agree.** A device reading would have been taken with an instrument
I already knew was broken, and the number would have been uninterpretable.

**No source changed. This is arithmetic over the app's own expressions.**

### The defect

Three expressions, transcribed from the current `app.js` at `5eeabb9`:

1. `streamEdgeWallMs()` → `Date.now() - (end - audioEl.currentTime) * 1000`
2. `updateSeekableState()` → `distanceFromLiveEdge = max(0, end - currentTime)`
3. `sampleStreamEdgeClock()` → `offsetS = (appEdgeWallMs - trueEdgeWallMs) / 1000`

Substituting (1) into (3), **`currentTime` does not cancel.** It survives as
`-distanceFromLiveEdge`, so:

> **`offsetS_shown = clockBias − distanceFromLiveEdge`**

**MEASURED by arithmetic, with a PERFECT clock (zero bias):**

| playhead behind live | panel reads | true clock bias |
|---|---|---|
| 0 s | `0.0 s` | `0.0 s` |
| 10 s | `−10.0 s` | `0.0 s` |
| 600 s | `−600.0 s` | `0.0 s` |
| 1800 s | `−1800.0 s` | `0.0 s` |

**State what would have made this table come out differently** (`AGENTS.md` §2):
if the `currentTime` term cancelled, **every row reads `0.0 s`**. It does not.
The table can fail, so it is a result and not a decoration.

**What this does NOT prove:** anything about the owner's iPhone, and it does not
prove the app mis-seeks.

### This is WS30's own defect class, inside WS30's own fix

WS29's `edgeMinusNowS` cancelled to `distanceFromLiveEdge` — a tautology, which
is what WS30 was created to eliminate. WS30 removed the `Date.now()`
cancellation but **kept the `currentTime` term**, so the field is *still* reading
the playhead; it now merely adds a clock term to it. **Two sources, but one of
them is not a clock.**

The lesson generalises past this field: **removing a cancellation is not the
same as removing the term.** WS30's tests could not catch it because they
asserted the *sign* and the *wording* — both of which are perfectly correct for
a contaminated number. Only an **invariant** can fail on this.

### Why it was urgent rather than tidy

**The instrument is valid only at the live edge, and nothing on screen says so.**
My WS30 desktop probe read −24.4 … −32.6 s — taken **at the live edge**, where
the contamination is exactly zero. A reading taken while scrubbed back 30
minutes reads about `−1800 s`. **The two are not comparable, and an owner
comparing them would conclude the bias is ~60× larger than it is.**

### The correct quantity, and why it is better than a fix

Both operands must be wall clocks, and **neither may involve `currentTime`**:

```
offsetS_true = (Date.now() - trueEdgeWallMs) / 1000
```

**That number also predicts the seek.** Transcribing `seekToProgramTime`'s
`target = end - (Date.now() - startMs) / 1000`, the landing error is
**independent of the playhead position** (`−clockBias`, because `seekableEnd`
appears on both sides and cancels) — whereas the panel's number is not. One
reading would be valid anywhere on the timeline, which is exactly what the
current panel is not. **I have asked the agent to verify that independence
itself**; if it does not hold, that is a bigger finding than this fix.

### The lesson about my own earlier proposal

**I nearly sent the owner to read a number off an instrument I had not
checked.** Three workstreams built that panel, and in all of them the thing
being validated was the panel's *wording* and *sign* — never whether it measured
the quantity its label claimed. **`AGENTS.md` §2 asks "what is the behaviour that
would be wrong if this regressed", and I applied it to the tests while skipping
it for the instrument itself.**

### Also found, and deliberately NOT acted on

`playheadWallMs()` and `streamEdgeWallMs()` have **identical bodies**; one
returns `Date.now()` on no-window, the other `null`. **Not touched.** It is on
the WS33 out-of-scope list *with the reason*, so a future pass argues it rather
than treating it as an obvious cleanup.

### NOT DONE, named as not done

1. **Whether any already-shipped reading is void.** WS30/31/32 reports quote
   `offsetS` numbers. If any was taken behind live, it is contaminated. **I have
   not audited them.** This is the next thing to check.
2. **The device session is DEFERRED, not cancelled** — it is next, but on a
   *correct* instrument.
3. **No source changed, nothing built, nothing pushed, nothing committed.**
4. **The ~25 s programme-skip defect is still unfixed and its direction is still
   unestablished.** The arithmetic says the skip lands ~25 s *into* the
   programme; the owner reported "lands early". That question goes to the owner,
   not resolved by picking the side that fits.
5. R5, the false `DATERANGE` comment, `Spelas just nu`, Android, E1b, podcast
   search, lock-screen-wrong-PWA — untouched.

---

## 2026-09-30 (WS34 prep) — the owner answered. DIRECTION established, and the fix shape has changed.

**No source changed.** WS33 is in flight with the coding agent.

### The owner's answer, verbatim

> "the audio starts immediately"
> "Just the sound is of circa 25 seconds (i have not measured with a watch, just
> counted in my head while waiting for the correct programme to start playing)"

### What this establishes

The audio **starts immediately** and the real programme begins **~25 s later** —
so the app lands **BEFORE** the programme they asked for, playing material
earlier than the programme. Arithmetic over `seekToProgramTime`, transcribed
verbatim, gives `seekError = −clockBias`:

| device clock vs the stream | lands |
|---|---|
| 25 s **behind** | 25 s **into** the programme |
| 25 s **ahead** | 25 s **before** it ← **matches the owner** |

**So the owner's iPhone clock reads ~25 s AHEAD of the stream's clock.**
And the error is **the same at every playhead position** — `seekableEnd` cancels
— so one reading anywhere on the timeline is enough.

### The "disagreement" was two devices, not a contradiction

My desktop probe: `now − trueEdge` = **−24.4 … −32.6 s** (my clock **behind**).
The owner's device implies **+25 s** (**ahead**). **Opposite signs, different
machines.** This is why the question was put to the owner instead of resolved by
choosing the reading that fitted the arithmetic.

**This invalidates the shape of the fix I had been assuming, and that is the
valuable part.** A correction constant is not just forbidden on principle — it
is now **demonstrably wrong**, because the same app would need `−25` on one
device and `+25` on another. The earlier note that "the bias drifts ~5.5 s over
minutes" was measured **on one desktop** and is **not evidence about any other
device**.

**Consequence:** the correction cannot be a number. It must be computed **per
sample, on the device, from the two clocks** — which is exactly what WS33's
corrected panel measures. WS33 is therefore a **prerequisite**, not a nicety.

### Status, precisely

| | status |
|---|---|
| The skip lands **before** the programme | **owner-confirmed on device** — the first device-confirmed DVR finding in this repo |
| Cause is the device clock vs the stream clock | **code-proven by arithmetic**, now agreeing with the owner's direction |
| Magnitude ~25 s | **owner-ESTIMATED by counting, not stopwatch-measured.** One observation. |
| Bias is **device-specific** | **new** — the two readings disagree in sign |
| Whether a seek can land before the buffer starts | **NOT examined.** `seekToProgramTime` clamps only `target < start`; landing *before the programme* is not clamped. **The next thing to look at.** |

**The magnitude is recorded as an estimate deliberately.** Writing "25 s
measured" would freeze one sample into a constant — the exact failure
`AGENTS.md` §5 exists to prevent, and the reason "10 seconds" became folklore
across three workstreams in this repo.

### NOT DONE

1. **The seek fix is still unwritten**, deliberately — it must wait for a real
   device number from WS33's corrected instrument.
2. **WS33 in flight and unreviewed.** Not dispatched by me (§13a); the owner
   sent it.
3. Nothing built, pushed or deployed. R5, `Spelas just nu`, Android, E1b,
   podcast search, lock-screen-wrong-PWA — untouched.

### Observation — P2 previous-programme behavior (added 2026-10-02, WS46)

**Observation — P2 previous-programme behavior:** In the same production build
where P1 previous-programme navigation works correctly, P2 can fail to return to
the expected previous programme. This appears programme/channel-specific and is
currently not established as the same root cause as the DVR landing-time offset.
Defer investigation until the native-HLS DVR landing experiment is evaluated.

**Status: OBSERVATION ONLY.** No investigation, no fix, no diagnostic loop and
no hypothesis has been performed for this item, by instruction. It is recorded
here so the next session does not silently re-derive it or fold it into the DVR
timing work.

**Why it is kept separate rather than merged with WS46.** P1 and P2 failing
differently *within one build* is the fact that matters: a single timing
explanation that is correct for P1 and wrong for P2 would have to be
channel-specific, which is a different kind of cause from a transport-level
offset. Merging the two would hide that distinction rather than resolve it.

**Not established:** whether P2 fails always or intermittently, whether it
skips one programme or several, and whether the P2 failure predates WS46. None
of that has been measured.

### WS46 result — absolute `getStartDate()` origin tested on the iPhone (2026-10-02)

**What was tested.** WS46 changed the native-HLS seek target from

```
target = seekableEnd - (Date.now() - startMs) / 1000
```

to an absolute media-timeline origin, `target = (startMs - getStartDate()) / 1000`.
The intent was to eliminate the transport-dependent gap between the buffered edge
and the true edge, rather than compensate for it with a constant.

**Outcome.** Deployed as build `652644d` (bundle `app.96f1e24e.js`) and tested on
the owner's real iPhone. **The synchronization/landing error remained.** The seek
still did not land at the correct programme position.

**Therefore:** `getStartDate()`-based absolute origin is **not established as a
solution**, and WS46 was reverted. No correction or workaround was added in its
place.

**WHAT THIS DOES NOT ESTABLISH.** This is a failed hypothesis test, not a
diagnosis. It does **not** prove what the root cause is, and it does not show
that the origin is wrong, that `getStartDate()` is unavailable, or that the
calculation is misapplied. Two readings remain open — for example, the platform
may be supplying a start date that is itself offset, or the landing error may
originate downstream of the target computation entirely. Nothing here
discriminates between them.

**What it does establish:** the target computation is no longer the only place
the error can live. A formula that is arithmetically correct and uses the
platform's own absolute origin still produced the same real-world error, so the
next investigation must explain **why** — before any further production change
is proposed. Adding another correction on top of this result would be
unjustified.

**Not done, deliberately:** no further measurement loop was started, and no
alternative offset, device table or calibration was introduced.

## 2026-10-02 — WS42: swipe-to-remove, and mixed SR/iTunes ordering fixed

**Status: DONE — code complete and browser-driven. NOT committed, NOT deployed.**
Owner-reported defects, both reproduced in a browser before fixing. Tests
**412 → 429** (+17). 13 mutations applied, 13 red, `app.js` restored
byte-identical by md5.

### 1. An iTunes podcast could not be deselected

**Owner:** *"the old sveriges radio ones can be deselected by clicking the
records on the long list. but as the itunes ones are not in the list we need a
new solution."*

**Measured cause:** the ONLY removal mechanism was tapping a row in the long SR
catalogue. An external podcast is not in that catalogue, so once the search
that found it was gone the selection was **permanent**. The "Valda favoriter"
list had ↑/↓ buttons but **no remove control at all**, for either provider.

**Fix:** swipe-left on any row removes it, with a **red "Ta bort" cue** behind
the row, plus an **undo toast**. A ✕ button was also added — not as an
alternative but because a swipe is undiscoverable, keyboard-unreachable and
invisible to a screen reader. Both inputs call **one** implementation.

### THE GESTURE CONFLICT, and how it was resolved

These rows already had a **250 ms long-press drag-to-reorder**, which is
inherently **vertical**. A vertical swipe-to-delete would have fought it on the
same rows, and the loser would be whichever the user happened to want.

Resolved by **direction**, decided once on the first 10 px:

| direction | owner |
|---|---|
| horizontal | **remove** |
| vertical | the existing drag keeps it |

This needed a fix on **both** sides. The swipe takes horizontal only, and the
drag-sort's 250 ms timer — which previously cancelled on *any* 10 px move —
now explicitly cancels on a **horizontal** move. Without that second half, one
gesture would both delete and reorder the same row. Verified in the browser:
vertical swipe, rightward swipe and a 25 px leftward swipe are all **inert**.

### 2. Mixed SR/iTunes ordering reverted (reported after the swipe work)

**Owner:** *"the podcasts from sveriges radio can't be sorted with the itunes
fetched ones. if mixed via settings it reverts when going to the main page."*

**Measured cause — three separate faults, all reproduced:**

1. An external row's ↑ did **nothing at all**: it was alone in its own array,
   so there was no neighbour to swap with.
2. An SR row at the boundary was **clamped** by its own array's end — it could
   not step past the external row.
3. `buildIconSection` hardcoded `[...sr, ...external]`, so even a mixed
   arrangement in the settings list reverted on the home screen. **This is the
   revert the owner saw**, and it was the renderer's fault, not the storage's.

**Fix:** a third key, `minradio.podcasts.order.v1`, holding the row's visible
order as **bare ids only** — no row data. A podcast is still favourited in
exactly one of the two storages, so the separation that protects the SR
favourites (`favoritesFromRaw` drops non-integers) is intact. Both renderers
now read the same `podcastRowOrder()`, and the ↑/↓ buttons **swap against the
neighbour in the combined order**, which is what lets them cross providers.

`moveExternalPodcast`, `persistExternalOrder` and `extRows` were **deleted**:
they operated per-provider and are exactly what could not cross. A test now
guards their absence so they cannot be quietly reinstated.

### Verified in a browser, not reasoned about

| check | result |
|---|---|
| external ↑ ×2 crosses two SR rows | external podcast **first** on the home screen |
| external ↓ ×2 back down | returns to last, both directions work |
| survives reload | yes |
| storage after all moves | SR `[3437, 6706]` and external `[1518156497]` — **unchanged membership** |
| **existing user, no order key** | **unchanged**, and no order key is created |
| remove a row | order key cleaned (`[999,3437,164]` → `[3437,164]`) |
| vertical / rightward / 25 px swipe | all inert |

### A test defect found by mutation, and fixed

Mutation **M20** — deleting the integer filter from `loadPodcastOrder` —
reported **GREEN**. The assertion matched a regex over a source *region*, and
the identical expression still existed in `savePodcastOrder`, so the guard
could not fail. It now asserts **per function, by brace-matched extraction**,
and both the load side and the save side were re-verified red.

This is the §2 rule ("a test that proves the wrong property is worse than no
test") caught by the mutation pass rather than by review, which is the only
reason it was caught at all.

### A third defect, found in the browser during the swipe work

Removing an **SR** row produced the toast **"Borttaget: undefined"**: an SR
favourite is stored as a bare integer, so `loadFavorites()` has no name to
recover. The name is now passed in by the caller. Fixed, with a test that also
pins the *fallback* — it must degrade to the id, never to `undefined`.

### Not proven / not done

- **Device gesture feel is NOT verified.** Synthetic touch events prove the
  logic and the DOM outcome; they cannot prove the gesture feels right or that
  iOS Safari's own gesture recognition cooperates. **Needs the owner's phone.**
- Drag-to-reorder across the provider boundary was fixed in code and is
  mutation-verified, but was **not** driven in the browser this session.
- No analytics, no offline story, no second provider.
- Not committed, not pushed.

## 2026-10-02 — WS43: the swipe panel COVERED the row — fixed to the SMS idiom

**Status: DONE — code complete and browser-driven. NOT committed, NOT deployed.**
Owner-reported: *"the swipe area is red with a Ta bort text. but it should of
course be as for messages in an sms-app or whatsapp"*, followed by *"we can't
have a red overlay over the old view. the user can't see which channels and
podcasts that are in the favorites section at all."*

Tests **429 → 453** (+24). 3 further mutations applied, 3 red.

### The defect had TWO causes, and the second was invisible in code review

**Cause 1 — it was not the SMS idiom.** The panel was a full-width red block
with the caption "Ta bort" painted on it. In iOS Mail and WhatsApp the row
**slides** to uncover a plain coloured area carrying a **glyph**; there is no
written label. Fixed: caption removed, a trash icon added.

**Cause 2 — a CSS painting-order trap.** This is the reason the owner's second
report says the favourites list became *unreadable*, and no amount of choosing
a better colour would have fixed it.

The row is `position: relative` and the panel is `position: absolute`, while
the row's own children — `.selected-name`, `.selected-logo`, `.selected-pos`,
`.selected-controls` — were `position: static`. **In CSS, positioned elements
paint above all non-positioned siblings.** So the panel covered the entire row
*even though it was written first in the DOM and is semantically "behind"*.
Source order does not help across the positioning boundary.

Confirmed by **screenshot, not by reading the code**: the row showed a red
block with only the reorder grip faintly visible. Every podcast name, logo and
control was hidden — exactly what the owner described.

Fix: every content child is given `position: relative` with no offsets. That
lifts them into the positioned layer too, so source order finally decides —
panel first, content after, content on top. `position: relative` with no
offsets moves nothing; it only changes paint order.

### The gesture had to change too

The handler was translating **the whole row**, which would have dragged the red
panel sideways with it and left nothing to uncover. The gesture now captures the
**content layer** — every child except `.swipe-reveal` — on touchstart, and
translates only those. The panel stays put, so the row appears to slide off it.

Verified in the browser at two depths (75 px and 165 px): content transform
`-165px`, panel transform `none`.

### A tooling failure worth recording

Three `replace_string_in_file` calls **reported success and did not apply**.
The first browser check then showed the old behaviour and it was easy to
misread that as "the fix does not work". The three edits were re-applied with
Python using `assert s.count(marker) == 1`, which fails loudly instead of
silently. Every subsequent edit used the same guard.

This is the §2 rule from the other side: a tool that reports success without
doing anything is indistinguishable from a fix that was wrong, and both produce
a browser that looks unchanged.

### Verified in a browser

| check | result |
|---|---|
| content vs panel transform | content `-165px`, panel `none` |
| row readable mid-swipe | **yes** — name, logo, position and controls all visible |
| panel content | trash icon, **no** caption |
| swipe removes an iTunes podcast | yes, SR storage untouched, toast names it |
| swipe removes an SR podcast | yes, external storage untouched, toast names it |
| undo | restores the podcast and its position |
| vertical / rightward / short swipes | inert (unchanged) |

Suite **453/453**. Note this also cleared a **pre-existing unrelated failure**
(WS38/WS47 seek assertion) that was already red before this work started — see
`SESSION-STATUS.md`; that experiment is parked in `/tmp/w47-preserve/` and was
**not** touched here.

### Not proven / not done

- **Device feel is NOT verified.** The layering is proven by screenshot and
  computed style; the *feel* of the slide, and whether iOS Safari's gesture
  recognition cooperates, still needs the owner's phone.
- The 425 px row means the commit threshold is ~149 px on this viewport. On a
  narrow phone the row is ~350 px, so the threshold is ~123 px. Both are
  deliberate fractions of the row, not fixed pixels — but no threshold has been
  checked against a real thumb.
- Not committed, not pushed.

---

## 2026-10-02 — WS43b: CORRECTION — WS43 did NOT fix the red rows

**Status: DONE — committed `1ce0114` + build `9b22b1f`, deployed, live-verified.**

This block corrects two claims in the WS43 entry above. Naming what was claimed
and what is now established, because both were wrong and both would have been
inherited as fact.

**CLAIM 1 (WS43): "the swipe panel COVERED the row — fixed", and the fix was
"every content child is given `position: relative`".**

**NOW: WRONG, and disproved by screenshot.** After WS43 was committed and
deployed, a screenshot of the live site showed **every row still red at rest**.
`position: relative` on the children lifted the **text** above the panel and
made the name readable — which is why the browser check "row readable
mid-swipe: yes" passed — but it did nothing for the row's **surface colour**.

The CSS rule that makes that true: **a parent's own background is painted
before any positioned child.** So an absolutely-positioned panel is always
above the parent's background, no matter how the children are positioned. The
white surface stayed underneath the red panel.

**Fix:** the surface moved onto an inner `.selected-item-face`, a positioned
layer with `z-index: 1` carrying `background: var(--surface)`, and the row
itself became `background: transparent`. The face is also what the gesture
translates, so the row travels as one piece with its contents.

**CLAIM 2 (WS43): "this also cleared a pre-existing unrelated failure (WS38/
WS47 seek assertion) that was already red before this work started".**

**NOW: WRONG. There was no pre-existing failure.** Stashing every uncommitted
file and running the suite against `HEAD` gives **451/451 green**. WS47's
`ws47EffectiveEdgeS` was already committed in `6df011e`; the work was not
in-flight, it was on `main`. The "cleared a failure" claim came from reading
the log rather than from running the suite.

### A second cause that only a screenshot could find

With the face layer in place the guards passed and the computed styles were
correct — and the rows were **still red down the right-hand side**.

`.selected-item` is `display: flex`, and the face is its **only in-flow child**
(the panel is absolutely positioned). A flex item sizes to its **content** by
default, so the face was 360 px wide inside a 425 px row. Painting order was
never the problem at this point; the face was simply **too narrow**.

Found by building a minimal harness that loads the **real** `styles.css`, where
screenshots do not time out on the app's 33 000 px sheet. Fix: `flex: 1` plus
`min-width: 0` on `.selected-item-face`. The controls moved **inside** the face
so they slide with the name instead of standing still over the panel.

Measured after: face width 425 == row width 425, on the live site.

### A test defect this exposed — the guards could not fail

The guards written for the face layer used unanchored wildcards:

```js
assert.match(css, /\.selected-item-face \{[\s\S]*?flex: 1;/)
```

Deleting `flex: 1` from the CSS reported **GREEN**. `[\s\S]*?` runs past the
rule's closing brace and finds a `flex: 1` in a **later** rule. This is the
same trap as M20 in WS42b: a source-text assertion is only as strong as its
anchor.

Restated to extract each rule block (`region('.selected-item-face {',
'.selected-item.swiping', css)`) and assert **inside** it.

A second mutation, restoring `background: var(--surface)` on the row, was a
**NO-OP** — a broken probe slicing the file with a literal-relative index, not
a green test. Redone properly; it goes red.

**7 mutations, 7 red** after the restatement: `flex: 1` removed, `min-width: 0`
removed, `z-index: 1` removed, row background restored, face background
removed, face wrapper renamed, controls re-parented onto the row.

### Verified on the LIVE site, build `1ce0114`

| check | result |
|---|---|
| build id under NYHETER | `bygg 1ce0114` |
| served JS contains the face wrapper | yes (2 occurrences) |
| served CSS carries `flex: 1` / `min-width: 0` / `z-index: 1` on the face | yes |
| row background at rest | `rgba(0, 0, 0, 0)` — transparent |
| face background at rest | `rgb(255, 255, 255)` |
| face width vs row width | 425 == 425, face covers the row |
| harness screenshot at rest | white rows, **no red visible** |
| harness screenshot mid-swipe | row 150 px left, red panel + trash glyph exposed, name still readable |
| live swipe removes an iTunes podcast | yes — SR storage `[6706]` untouched, order key rewritten, toast "Borttaget: Dear Young Person" |
| undo | restores the podcast and its position |
| rightward / 25 px leftward / vertical | inert, membership and storage unchanged |
| reorder after the restructure | works, and survives reload |

Suite **453 → 453** (no new tests; two guards restated, two added).

### Not proven / not done

- **Device feel is NOT verified.** Layering and geometry are proven by
  screenshot, computed style and measured widths on the live site. The *feel*
  of the slide, and whether iOS Safari's gesture recognition cooperates with
  `touch-action: pan-y`, still needs the owner's phone.
- The commit threshold is a fraction of the row: ~149 px at 425 px, ~123 px at
  ~350 px. Deliberately relative, never checked against a thumb.
- A residual `-25px` computed transform after a short swipe was investigated
  and is **not** a defect: the inline transform is cleared and a `CSSTransition`
  is running, but headless Chromium throttles `requestAnimationFrame`. Forcing
  the transition to finish returns `transform: none` and the animation list
  empties.

### Process note — a §8 violation, self-inflicted and recovered

While restoring mutations I used `git checkout -- app.js` on a file with
uncommitted edits, which **destroyed the face wrapper**. This is the exact
failure AGENTS.md §8 warns about, committed by me in the same session.

Recovered from the already-built bundle `app.82a67d87.js` by re-applying both
edits with `assert s.count(marker) == 1`. Every later mutation in this
workstream used `cp` from a `/tmp` snapshot and compared checksums, never git.

---

## 2026-10-02 — WS44: podcast sorting never saved (ReferenceError) — FIXED, live

**Status: DONE — `b370dac` + build `23b595e`, deployed, live-verified.**

Owner: *"look in to howcome the sort order of poscasts is not working in the
latest version. the swipe for delete is working fine."*

### The owner's clue was the diagnosis

Removal worked; reordering did not. Those are **different functions**, and only
one was broken. `enableSwipeToRemove` never calls the save path;
`enableDragSort` does. So the swipe surviving was not luck — it was the control
that told us which half of the feature to look at.

### Cause: a sibling function read a local that was not in scope

`extList` is declared `const` inside `buildSelectedGroup` (app.js:8527). The
reorder save, `enableDragSort`'s `persist()`, read it (app.js:8726):

```js
const extIds = new Set(extList.map((p) => p.id));
```

`enableDragSort` is a **sibling**, so `extList` was never in scope. Every drop
threw `ReferenceError: extList is not defined` **before writing anything**.

The rows moved on screen — the DOM reorder happens before `persist()` — so the
failure was **silent**. Nothing was saved, and the arrangement reverted on the
next render. Introduced in `d37f586` (WS42b) and live across three builds.

**Channels were never affected**, which is what made it look podcast-specific:
the channels branch of `persist()` returns *before* the `extList` line.
Confirmed in the browser — two channels reorder and save cleanly, no error.

### Why 453 green tests never caught it

A `ReferenceError` is not a property of the **source text**. It exists only when
the code **runs** in a scope where the name is absent. Every guard on this file
read the text, and the text was well-formed. This is the §2 rule biting from an
unexpected direction: the suite was not weak, it was measuring the wrong thing.

### The new test executes the save path

`persistHarness` runs `enableDragSort` through `new Function()` and drives the
**real `dragstart` → `dragend` listeners**. Reverting the signature makes it
throw the owner-facing `ReferenceError` and the test fails. Mutations: 4
applied, 4 red — signature reverted, caller reverted, SR integer filter
dropped, order-key write dropped.

The scope-linter test needed rewriting **twice** before it was trustworthy. The
first version flagged `r`, `p`, `e` (arrow parameters), `onRemoved` (a
parameter all along) and then the keyword `if`. A linter that cries wolf is
worse than no linter; it now treats a name as in scope when it is a parameter
of the function or any nested arrow, a local, or a module declaration.

### MEASURED — live site, build `b370dac`

| check | result |
|---|---|
| long-press drag, podcast row | rows reorder |
| SR storage | `[3437, 6706]` — its own members, dragged relative order |
| iTunes storage | untouched |
| order key | `[3437, 6706, 1518156497]` — the interleaved arrangement |
| page errors during the drag | **none** |
| survives reload, icons match sheet | yes |

Suite **453 → 456**.

### Not proven / not done

- **The feel of the drag on the phone is not verified** — long-press on iOS and
  whether the 250 ms arm is comfortable with a thumb.
- Not verified: a *rapid* double-drag, or a drag interrupted by the list
  rebuilding underneath it.

---

## 2026-10-02 — WS44b: the long Sveriges Radio podcast list — REPORT ONLY

**Status: REPORT. No code changed. Awaiting the owner's decision.**

Owner: *"investigate and report a solution for removing the long list of the
swedish radio podcasts visually and how to make them visible only via the search
box."*

### MEASURED

| fact | value |
|---|---|
| SR podcasts in the catalogue | **371** |
| rendered list height | **33 010 px** (~89 screens at this viewport) |
| rows with no description | 0 |
| rows with no image | 0 |
| duplicate names in the SR catalogue | **0** |
| SR API category field | **absent** (`programcategory` and `category` are both null) |
| iTunes search threshold | `EXT_SEARCH_MIN_CHARS = 3`, limit 20 |
| SR search | client-side, **name only** — not description |

Search quality, measured in the browser:

| query | SR rows shown |
|---|---|
| *(empty)* | 371 |
| `p4` | 38 |
| `nyheter` | 53 |
| `psykolog` | 22 |
| `ek` (2 chars) | 14 |
| `granskar` | 2 |

### The solution I recommend: hide the list until the owner searches

Render an **empty state** in the pick-list whenever the search box is empty,
instead of all 371 rows. The list appears on the first keystroke.

**Why this is the right shape and not a cosmetic preference:**

- **The search already works and is fast.** 371 rows filter in the browser with
  no network call, so the empty state costs nothing in speed.
- **SR's own API cannot help.** There is no category field, so a
  "grouped by channel" list would have to be **invented** by parsing names like
  `Nyheter P4 Jämtland` — fragile, and it would still be a 371-item wall.
- **The list is not alphabetical or otherwise ordered by anything the owner
  asked for**, so it carries no information the search box does not.
- **It is reversible and lossless.** Nothing is hidden *from* the owner — the
  same 371 rows are one keystroke away, and the search already covers every one
  of them.

### Alternatives, and why I rank them lower

| option | verdict |
|---|---|
| **A. Empty state until search** (recommended) | smallest change, no data risk, fully reversible |
| B. Group by channel, collapsible | invents categories the API does not supply; a 371-row list is still 371 rows |
| C. Show only the ~16 already-selected rows | hides podcasts the owner has not found yet — actively counterproductive |
| D. Collapse the list behind a "Visa alla" button | same as A with an extra tap |

### Two things worth knowing before you choose

1. **2-character queries already work for SR** (`ek` → 14 rows). The iTunes side
   needs 3 characters (`EXT_SEARCH_MIN_CHARS = 3`), so a 2-character query shows
   SR results only. Worth a one-line hint so the absence is not read as a bug.
2. **Matching is by NAME only.** `rapportage` returns only iTunes hits,
   because no SR *name* contains that word even though some SR *descriptions*
   do. If the list becomes search-only, extending the SR match to the
   description is a small, worthwhile companion change — otherwise the owner
   loses the ability to browse by scanning descriptions.

### NOT DONE

Nothing was implemented. No code was changed for WS44b. The recommendation
above is a proposal for the owner to accept, amend or reject.

---

## 2026-10-02 — WS44c: the podcast list is reachable only through the search box — DONE

**Status: DONE — `e502484` + build `ed7493f`, deployed, live-verified.**

Owner: *"changes are okey to implement as you propose, just make sure you test
carefully that the search experience is find for both sources. if you with
long-press drag mean the deselect of favorites, it is working fine."*

Clarification accepted: long-press drag = **reorder**, and deselect works. Both
were therefore **left untouched** — no change to `enableDragSort`,
`enableSwipeToRemove`, `removeFavoriteRow`, `restoreFavoriteRow` or the ✕ button.

### What changed

The unsearched podcast list now shows a prompt (127 px) instead of all 371 rows
(33 010 px, ~89 screens). Rows appear from the first keystroke.

**Channels are deliberately EXEMPT.** ~52 rows, they fit on a screen or two,
and a channel is chosen by recognition rather than by remembering its name.
Gating them too would be an unrequested change.

**Nothing is hidden from the owner.** Every one of the 371 rows is one keystroke
away, and the search already reached all of them. This is a change of
presentation, not of access.

### Two real defects, found in the browser while building this

**1. Clearing the search stranded the sheet on five permanent grey skeletons.**
Setting `loaded.podcasts = false` with no fetch scheduled sent `renderList()`
into its skeleton branch, and nothing ever replaced it. The catalogue is
already in memory — there is nothing to load and nothing to wait for. Measured:
after clearing, `skel: 5` and no prompt, and still `skel: 5` three seconds later.

**2. A stale iTunes row could survive under a new query.** Rows an earlier query
fetched were re-rendered as results for whatever was typed next. They belong to
the query that fetched them.

### The search now matches the description too

With the browsable list gone, name-only matching stopped being cosmetic.
Measured **before** the change, against the live catalogue:

| query | by name | by description only | total |
|---|---|---|---|
| `granskar` | 1 | 3 | 4 |
| `samhälle` | 1 | 5 | 6 |
| `rapportage` | 0 | 0 | 0 |

Hiding the list must not also remove the ability to find a programme by what it
is about.

### The prompt states the real thresholds

Two characters already search SR — measured, `ek` → 45 rows. iTunes needs three
(`EXT_SEARCH_MIN_CHARS = 3`). My first wording said *"Skriv minst tre tecken"*,
which implies two characters shows nothing. That is false and would have been
read as a bug. It now reads: *"Sök på två tecken för Sveriges Radio, tre eller
fler för att även söka iTunes."*

### MEASURED — live site, build `e502484`

| check | result |
|---|---|
| unsearched | 0 rows, 0 skeletons, prompt shown |
| `granskar` | 5 rows — Kaliber, Medierna, Ekot granskar, Brottsutredarna, Ekot granskar |
| cleared | prompt returns, no skeletons |
| `dear` | 20 iTunes rows |
| `samhälle` (description-only) | 26 SR rows, led by Funk i P1 |
| page errors throughout | **none** |
| pick an SR podcast found by a description-only word | SR `[6706, 4970]`, iTunes untouched |
| pick an iTunes podcast | iTunes gains it, SR untouched, order key updated |
| deselect the SR one again | SR back to `[6706]`, iTunes keeps its own |
| survives reload | icons and sheet rows agree |
| list re-gates on reload | prompt shown, box empty |

Suite **456 → 462**. **7 mutations, 7 red**: description match removed, gate
removed, skeleton defect reintroduced, stale-external filter removed, wrong hint
wording restored, prompt CSS removed, centring removed.

### Two defects in my own work, recorded

- **A harness defect reported a false failure.** The description-filter test
  extracts the filter from `loadItems` and runs it; my first harness passed the
  query raw and reported a failure that was the *harness's* — `loadItems`
  lowercases before filtering. Fixed the harness, not the code.
- **The CSS was lost twice** by a stale `/tmp` snapshot restore. A source test
  can assert a class *name* is emitted; it cannot tell whether any rule styles
  it, so an unstyled prompt passed every other guard. There is now a guard
  asserting `.pick-empty` is styled and centred.

### Not proven / not done

- **The typing feel on the phone is not verified** — the 300 ms debounce, and
  whether iOS Safari's keyboard behaves with the list appearing beneath it.
- **Not implemented:** grouping or sorting the results. SR exposes no category
  field, so any grouping would have to be invented from names.
- **Not tested:** a very rapid type-and-clear (the debounce is cancelled on
  clear, which should be safe, but it was not driven at speed).

---

## 2026-10-02 — WS45: weather in the header — DONE, live

**Status: DONE — `fd4bfcb` + build `480d85d`, deployed, live-verified.**

Owner: *"weather info in the header. i.e. starting with the typical weather icon
for sun, clouds, rain... and the temperature in celsius followed by the location
as tracked by the phone."* Then: *"just Göteborg or Lerum for example"* and
*"during the open session it has to update as my tester is commuting by train
with the app and expects the location to change as the train moves."*

### Both facilities measured BEFORE any code (AGENTS.md §6)

A keyless, static-only app is the make-or-break question. It was answered by
evidence, not hope:

| facility | result |
|---|---|
| `api.open-meteo.com` | HTTP 200, `access-control-allow-origin: *` |
| `api.bigdatacloud.net` | HTTP 200 after a 307 the browser follows, ACAO `*` |

**Neither needs an API key**, so the static-only rule holds — no backend, no
proxy, no secret in the bundle. That was the question that decided feasibility.

### Places are short Swedish names

Measured: the same coordinates return **`Gothenburg`** with
`localityLanguage=en` and **`Göteborg`** with `=sv`. A Swedish municipality
comes back as **`Lerums kommun`**, not `Lerum` — 4 of 5 non-city samples were the
kommun form. `prettyPlace()` drops a trailing `" kommun"` and the genitive `s`
behind it:

| geocoder | shown |
|---|---|
| Göteborg | Göteborg (untouched) |
| Lerums kommun | **Lerum** |
| Trelleborgs kommun | Trelleborg |
| Melleruds kommun | Mellerud |
| Älvkarleby kommun | Älvkarleby (no trailing `s`) |

No county text anywhere, as asked.

### Tracking is throttled three ways

*"Update as the train moves"* is an instruction to poll, and unbounded polling
is how an app gets IP-throttled and the feature stops working for everyone.

1. **Distance gate** — the network is called only after the position moved **≥ 3 km**
2. **Time gate** — at most one refresh per **5 minutes**, whatever the distance
3. **In-flight lock** — a slow request can never be stacked

GPS is *watched* continuously (`watchPosition`), because that is what makes the
header follow the train at all. A 90-minute ride makes roughly **6–10 calls**,
not 200.

### A real defect, found in the browser and not by reading

`initWeather` seeded `lastFetched` from the cache and then **immediately
overwrote it with `null`**, so the distance gate had no previous position and
**every** GPS callback fetched. **A 300 m wobble spent an API call.**

Every source-text guard passed, because the source said
`distanceKm(lastFetched, pos) < WEATHER_MIN_MOVE_KM` — correct-looking code that
could never fire. Fixed with an explicit `hasPos` flag: a cache has a timestamp
but no coordinates, so the distance gate is skipped while the time gate still
applies. The cold-start refresh was also force-bypassing both gates; it now
goes through them.

### The header keeps exactly two children

WS11 added a third child to `.topbar` and **the cog jumped to the middle** — an
owner-reported regression the owner had to have undone. `.topbar` is
`justify-content: space-between`. The chip is built inside a `.topbar-left`
wrapper that *holds* the brand, so space-between still has only two ends.
Verified live: the cog stays right-aligned.

### A failed guard, caught by mutation

The train guard asserted `/watchPosition/` **anywhere** in `startWeatherWatch`
and reported GREEN when the call was rewritten to `getCurrentPosition` — because
the capability check on the line above still contains the word. It now names the
call site.

### Three test defects, all mine

- an icon-parse regex assumed two-space indentation (the entries use four)
- the same test assumed every entry had a leading newline, so the **first**
  entry looked missing
- a `[^}]*` in the gate test stopped at the object literal's own brace

Each was the harness, not the app. Fixed the harness, and said so.

I also **twice** concluded `distanceKm` was broken when my own probe was: I
converted metres→degrees with `111320` and compared the result against `3` as if
it were kilometres. The function is correct (5 km measures 4.994). There is now
a test pinning the scale.

### MEASURED — live site, build `fd4bfcb`

| check | result |
|---|---|
| cold start | `Klart, 16°, Göteborg` |
| `.topbar` children | `["topbar-left", "edit-btn"]` — **two**, cog right-aligned |
| 300 m wobble | **no** request (cache age grew 7.0 s → 9.6 s) |
| 8 km east, 6 min later | `Klart, 15°, Partille` — exactly one refresh |
| further north | follows the new municipality |
| header text | icon + whole degrees + short place, **no country, no county** |
| accessible name | one string: "Klart, 16°, Göteborg" |

Suite **462 → 472**. **12 mutations, 12 red.**

### Not proven / not done

- **The real phone is not verified.** Real GPS behaviour, iOS's own permission
  prompt, and battery impact over a long ride need the device. Everything above
  drove the real handlers with a simulated GPS.
- The place can change back and forth when the tester reverses direction across
  a municipal border — correct behaviour, but it is a visible flip-flop.
- **iOS stops `watchPosition` in a backgrounded tab.** The header will therefore
  freeze while backgrounded and catch up on return. The owner asked for updates
  *during the open session*, which is what this does.
- The forecast is not implemented — this is current conditions only, which is
  what was asked for.

---

## 2026-10-02 (late) — WS49 closed, open list reconciled, and the tablå scroll
 defect is **MEASURED, not a code reading any more**

### WS49 closed

The owner's question ("was that expected behaviour according to implementation")
is answered: **both halves were expected**, and both were measured rather than
argued. Location off + coordinates saved → 0 prompts, header stays `13° Göteborg`,
which is correct — the app has the coordinates and no longer needs the GPS.
Clearing history removed those coordinates, which is the only thing that can
produce the empty state.

Investigating it still found a real defect: `explainNoLocation()` was called from
`refreshWeatherNow` and from **nowhere** in `initWeather`, so the empty state
explained itself on tap and stayed mute on reload. Fixed. Suite 498 → 499,
1 mutation red. Build `40870cf`, live `app.a26be8a4.js`.

### Weather is left alone deliberately

The owner is in the same place and the temperature has not moved, so **the
5-minute refresh cannot be verified today.** Nothing about that is a defect; a
metric that cannot fail is not a metric, and forcing a pass here would be
manufacturing evidence. Build `40870cf` sits until the number changes on its own.

### DEFECT A — tablå scroll lock: **the code reading was RIGHT. Now measured.**

This has been carried as "unconfirmed since 2026-09-28". It is no longer a
reading. Driven in the browser on the live site, build `40870cf`, P1 tablå card:

| measurement | value |
|---|---|
| card rows rendered | **192** |
| card scroll height | **8508 px** |
| visible height | **430 px** |
| scrollable? | yes — and **`.sheet` is the scroller, `.card-body` is `overflow: visible`** |
| a **finger-UP** gesture | **card CLOSED** |
| a **50 px** finger-up flick | **card CLOSED** |
| close threshold | **171 px** (35 % of viewport height) |

**A 50 px gesture closed a card whose threshold is 171 px.** That is the defect,
and it is not the mechanism the log guessed. The real cause is one expression in
`enableSwipeToClose`'s `finish()`:

```js
const flick = elapsed < 250 && Math.abs(d) > 40;
```

`Math.abs(d)` **throws away the direction.** On the `y` axis an upward gesture
is `d < 0`, and `touchmove` correctly refuses to transform it (`if (d < 0)
{ panel.style.transform = ''; return; }`) — but it never clears `d`, so
`finish()` still sees `|−50| > 40`, calls it a flick, and closes the card.

**Why this is exactly the reported symptom.** On iOS an upward flick *is* the
scroll gesture. It is the fastest, most natural way to move down a programme
list. Every fast scroll up therefore reads as "close the card", and the card
disappears mid-scroll. That is the "flaky scrolling" — it is not flaky, it is
deterministic on speed, which is why it seemed intermittent.

**Two sites are affected**, both binding `enableSwipeToClose` with `axis: 'y'`:

| site | surface | effect |
|---|---|---|
| `openContextCard` (8069) | the **whole** tablå / episode card | scroll-to-close, measured above |
| expanded player panel (6136) | the **whole** expand panel | same |

`openSheet` (9073) is **not** affected — it correctly binds only
`.sheet-grab-zone`, which is BUG 1's own fix. This is the same defect class
reaching a surface BUG 1's fix never reached, exactly as the log suspected, but
by a different mechanism than it predicted.

**The fix is one token:** `Math.abs(d)` → `d` in the `flick` line, so only a
*downward* fast flick can close a `y` sheet. **Not yet applied** — the owner was
asked whether to make this today's work.

---

## Open list, reconciled 2026-10-02 — what is NOT done

### CRITICAL — one item, and it is the tablå scroll defect

| # | item | why it ranks here |
|---|---|---|
| 1 | **tablå card closes when you scroll it** | **Measured today.** Makes the primary long-press feature — yesterday + today programme lists on every channel — unusable at speed. One-token fix. |

### HIGH — real, but not blocking daily use

| # | item | state |
|---|---|---|
| 2 | **Earbudspaus kan inte återuppta** | MediaSession resume path is **not wired**: all five handlers are registered once against the `audioEl` singleton and never re-bind after a track change. The "silent success" branch is also unhandled — a rejected-but-resolved play needs no toast and currently gives silence. |
| 3 | **P2 FLAC → AAC 320 fallback** | `advanceCandidate()` walks a static candidate list and does fall back, but nothing measures bandwidth, so on weak Wi-Fi there is no *reason* to advance. Corporate-Wi-Fi observation is unreproduced. |
| 4 | **Låsskärmens spelarknapp öppnar fel PWA** | Reported 2026-09-24 as a **regression** after appearing fixed. Never root-caused; needs a MediaSession-ownership reading on a device. |

### MEDIUM — layout and data ceilings, all documented, none silently wrong

| # | item | state |
|---|---|---|
| 5 | **320 px is not fixed** | `.player-meta` is 4.0 px and the pills paint outside their box. The 390 px iPhone 13 is fine; a 320 px device is not. Same mechanism as the 390 px defect that *was* fixed. |
| 6 | **Header buttons are 32 px, below the 44 px iOS guidance** | Deliberate trade for programme-title width (222 px vs 202 px). Needs one real-device check before anyone calls it final. |
| 7 | **7-button DVR state collapses the text column to 0 px** | Isolated by measurement to the **button count**. Needs an owner decision: accept, shrink the buttons, or let text win over one button. **Do not guess.** |
| 8 | **Podcast songs never resolve** | Upstream: `web-api.sr.se/v1/player/ondemand` returns null track times for **18/18** tracks (pod 78) and 0 tracks for six other pods. Not our code. Consequence: mid-player song row and album cover for podcasts are **unverified on real data** — do not describe podcasts as working. |
| 9 | **Programme-skip offset is VARIABLE (~10 s once, ~30 s another)** | Cause **not established**. No correction value exists in the code and a test rejects one by name. Instrumented (`?diag=metadata` → `dvr.streamEdge`), documented, **not fixed**. Do not record it as a constant. |

### UNVERIFIABLE FROM HERE — not defects, environment limits

| # | item | why |
|---|---|---|
| 10 | **Every DVR behaviour** — seek, title, song, cover | Chromium cannot load SR's DVR-capable HLS (CORS). Device-only, no substitute. |
| 11 | **Android Chrome, Firefox desktop (TS-i-MSE)** | No Android device exists here. Low priority; the MP3 fallback works. |
| 12 | **Pre-midnight title (WS21)** | The mechanism was given a reachable call site in WS26; **whether the title then updates on a real DVR seek is still unmeasured.** Do not re-derive the mechanism — read the code. |
| 13 | **Tunnel stream stalls** | Deferred 2026-09-28, not reproducible that morning. |

### Recommendation

Do **#1 today**. It is the only item that is both *measured broken* and *in the
path the owner actually uses*, and the fix is one token. #2–#4 should follow as
a group, since each needs its own device reading rather than a code reading. #5–#9
are known, documented, and not costing the owner anything today.

**Note for the next session:** the raw empty-catch count in `app.js` is now **5**,
and the comment-stripped count is still **3** — the two extra are comments that
*mention* `audioEl.play().catch(() => {})` (lines 3260 and 10446). That is the
**fifth** instance of the same trap, not a regression. Do not "fix" it.

---

## 2026-10-03 — WS50: the tablå scroll defect is **FIXED and LIVE**

**Owner report, verbatim:** *"now 12 degrees so we can consider the 5 minute
update done. make the fix for the flick behaviour"*

### Weather, now CLOSED — the owner verified it

The header went **13° → 12°** with the app in the same place, which is the
observation that was impossible to manufacture. The 5-minute cadence is
therefore **device-verified by the owner**, not merely code-proven. That was
the last open item in WS48/WS49 and it is now closed.

### The flick fix — shipped, live, build `eeebe4d`

**Measured before touching anything** (live site, build `40870cf`, P1 card):

| gesture | before |
|---|---|
| 50 px **upward** flick | **card CLOSED** (threshold 171 px) |
| slow 300 px **upward** drag | **card CLOSED** (distance branch) |

Not flaky — deterministic on speed and distance. An upward flick *is* how a
person scrolls a long list downward.

**Cause, and it was NOT the old log's prediction.** `Math.abs(d)` in two
conditions. `d` is signed; the drag code already refuses `d < 0` and springs
back — but the release code measured `|d|`, so the gesture the drag half had
already rejected still counted as a close. **Two halves of one gesture
disagreeing about what a close is.** Fix: `d > 0` only.

**Verified on the LIVE site after deploy** (`app.1d08f256.js`, 163 rows):

| gesture | after |
|---|---|
| 50 px upward flick | **card SURVIVES**, transform stays `none` |
| 220 px downward flick | `translateY(220px)`, **card CLOSES** — feature intact |

Tests **499 → 505**. **3 mutations, all red**, checksums restored:

| mutation | failed |
|---|---|
| `Math.abs` in both branches | 3 (up-flick, slow-drag, x-axis) |
| `Math.abs` in the flick branch only | 2 (narrower, as expected) |
| `Math.abs` in the distance branch only | 1 (the slow-drag guard alone) |

Each branch is guarded **independently**, not by one blanket assertion.

### Three harness defects, all mine, recorded so they are not repeated

1. **`grab()` took the first `{`** — for `enableSwipeToClose(o,p,c,{axis='x'})`
   that is the *destructured parameter*, not the body. Extraction returned a
   fragment; the harness died loudly. Had the fragment parsed, it would have run
   a function that did nothing and reported a confident wrong answer — the §7
   outcome. `grab()` now paren-matches the parameter list and **asserts nothing
   but whitespace** sits before the body brace.
2. **`window.innerWidth` is a global read**, so an argument stub cannot shadow
   it. Without a global `window` the threshold is `NaN`, every comparison false,
   and the "must not close" tests would have passed **for the wrong reason**.
3. **`close` runs via `setTimeout(close, 180)`.** Reading it synchronously made
   every "must NOT close" test pass because the close had not merely not
   happened — it had not had a *chance* to. The harness now awaits the real delay.

A fourth, which would have read as a product bug: gesture points were `[y]`
only with `x` pinned, so every x-axis gesture was zero-length.

### Not proven / not done

- **No iPhone verification.** Synthetic touch proves the release logic, not the
  iOS scroll gesture itself.
- `openSheet` **untouched** — it already scoped to `.sheet-grab-zone` (BUG 1).
- The two **other** `Math.abs` flick sites — mini-bar expand (`app.js:7072`) and
  sheet-order drag (`app.js:9027`) — were **read** and are already
  direction-guarded on their commit branches. Left alone deliberately.

---

## 2026-10-03 — E2 RECONSIDERED: is there exact-match metadata after all?
### REPORT ONLY. No code changed.

**Owner, verbatim:** *"For E2 i was also under the impression when the
enhancement was written that there is metadata available that should open the
exact recording in youtube and on spotify. so you need to search for the source
data and report"*

The old E2 entry said: *"Spotify-id finns redan i ondemand-tracks (`spotifyId`)
— kan ge EXAKTA Spotify-länkar för arkiverade avsnitt."* **That claim is
withdrawn. It is false.** Measured against real payloads, not inferred.

### MEASURED — every song-bearing field SR actually returns

| source | endpoint | keys on the song/track object | spotify / youtube id? |
|---|---|---|---|
| live now-playing | `api.sr.se/api/v2/playlists/rightnow?channelid=2562` | `albumname, artist, composer, description, recordlabel, starttimeutc, stoptimeutc, title` — **8 keys** | **NO** |
| episode track list | `web-api.sr.se/v1/player/ondemand?id=2865162&type=episode` | `artist, relativeEndTime, relativeStartTime, title` — **4 keys** | **NO** |
| episode item | same, `item` block | `audio, duration, eyebrow, id, imageSrc, program, publishDate, slug, subtitle, title, trackingProps` | **NO** |
| tablå row | `api.sr.se/api/v2/scheduledepisodes?...` | `episodeid, title, description, starttimeutc, endtimeutc, program, channel, imageurl, imageurltemplate, photographer` | **NO** |

Episode `2865162` is a real music episode and returned **11 real tracks** with
real artists and titles (Taylor Swift, Maria Jane Smith) — so this is a genuine
music sample, not an empty one. **Four keys. No identifier of any kind.**

`trackingProps` carries `programName` and `audioId` — SR's own ids, not
third-party ones.

### Other candidates enumerated, not assumed

| probe | result |
|---|---|
| `www.sr.se/api/v2` (second host) | **403** — does not exist for public use |
| `api.sr.se/api/v2/search?query=spotify` | **500** — no search route |
| `api.sr.se/api/v2/search?query=youtube` | **500** |
| `api.sr.se/api/v2/videos` | **500** |
| `api.sr.se/api/v2/` (route index) | **500** — no enumerable route list |
| every host the app itself calls, captured live | `api.sr.se/api/v2/playlists/rightnow`, `ljud1-cdn.sr.se`, `roder.sr.se`, `static-cdn.sr.se`, `image-proxy.sr.se`, `web-api.sr.se` — **none serve metadata** |

Per §6, the failures are the useful part: they are recorded so a future session
does not re-run them.

### The conclusion, and what it costs

**SR does not publish Spotify or YouTube identifiers. Not in any payload, on any
host, for live songs or archived episodes.** The exact-match feature the original
E2 entry described **cannot be built from SR data**, and no amount of further
endpoint enumeration will change that — the field does not exist upstream.

**This means search links are not a shortcut or a fallback. They are the only
option the data allows.** My WS51 implementation is therefore correct as written,
and the `Sök` wording in the aria-labels is not over-hedging — it is the honest
description of what the link does.

### What would actually be needed, and it is out of scope

An exact link requires an id **we** hold, from one of:
- an SR field that does not exist today;
- a third-party mapping service (a backend, an API key, or a maintained local
  table) — the app is static-only by design, so this breaks that constraint;
- **iTunes**, which the app **already queries** for album artwork. Its search
  API returns a `collectionId`, and a Spotify id is *not* among its fields —
  so even the one external source already in use yields no Spotify id.

None of these is a code change; all are product decisions with a real cost. **Not
done, named as not done.**

### One correction this investigation forces on the record

The E2 entry's `spotifyId` claim was **copied forward unverified** through at
least two sessions and was still being cited as a reason exact links were
achievable. It was never measured. That is the exact failure this repo's own
rule warns about — an unverified claim about a data field, repeated until it
read as established. It is corrected here at the source claim, not just in the
newest entry, so the next reader cannot inherit it.

---

## 2026-10-03 (later) — E2 DEEP SWEEP: is there exact-match metadata ANYWHERE?
### REPORT ONLY, after the WS53 deploy. No code changed.

**Owner, verbatim:** *"this 'Spotify-id finns redan i ondemand-tracks
(spotifyId) — kan ge EXAKTA Spotify-länkar för arkiverade avsnitt.' is worth
looking up more before we dismiss not finding the data needed, look for more end
points and information and make a report"*

The owner was right to push back: the first pass had only looked at the endpoints
the app already calls. This sweep went wider. **The conclusion is unchanged, and
now rests on a much larger set of measurements.**

### A. The player API has exactly ONE route

| probe | status |
|---|---|
| `web-api.sr.se/v1/player/ondemand` | **400** — route EXISTS (validation error on missing id) |
| `v1/player/live` · `channels` · `program` · `suggestions` · `search` · `tracks` · `metadata` · `item` | **404** each |
| `v1/track` · `v1/tracks` · `v2/tracks` | **404** each |

`type=podcast` and `type=program` were both tried against `ondemand` — both 400.
There is no richer variant hiding behind a different `type`.

### B. A LIVE song, captured mid-playback — the strongest evidence

Polled five music channels until one had a song actually playing:

**P4 Barometern (202), rightnow at 00:45 — "Crocodile Rock", Elton John.**
The COMPLETE song object:

```json
{ "title": "Crocodile Rock",
  "description": "Elton John - Crocodile Rock",
  "artist": "Elton John",
  "composer": "Elton John",
  "albumname": "Don't Shoot Me I'm Only The Piano Player",
  "recordlabel": "Mercury",
  "starttimeutc": "/Date(1790983546000)/",
  "stoptimeutc": "/Date(1790983775000)/" }
```

**Eight keys. That is the whole object.** Every key in the entire payload was
enumerated recursively — `playlist.previoussong.*`, `playlist.song.*`,
`playlist.channel.{id,name}`. The only `id` anywhere is **SR's own channel id**.

This is not an empty sample and not a talk programme: it is a canonical,
unambiguous, well-known recording with album and label attached, and it still
carries no third-party identifier.

### C. MusicBrainz — a genuinely new candidate, and it does not work either

`musicbrainz.org` answers **200** with `access-control-allow-origin: *`, so it IS
reachable from GitHub Pages and needs no API key. That made it worth testing
properly rather than dismissing:

- `recording?query=recording:"Crocodile Rock" AND artist:"Elton John"` → **3
  recordings found**, correct artist and title, with MBIDs.
- `inc=url-rels` on the correct recording → **`relations: 0`**.
- **The decisive probe:** `query=url:spotify:track:*` → **0 recordings**.

**MusicBrainz does not index Spotify track URLs at all.** So it cannot supply a
Spotify id even in principle, and it has no YouTube relation type either.

Secondary blocker, recorded for completeness: MusicBrainz allows **400 requests
/ second** but asks for a User-Agent and enforces an anonymous rate limit; this
session measured `x-ratelimit-remaining: 138` on first contact. Not the blocker —
the absence of the data is.

### D. Everything else

| probe | status |
|---|---|
| `api.sr.se/api/v2/music` · `/song` · `/tracks` · `/musicbrainz` | **500** each |
| `api.spotify.com/v1/search` | **401** — needs a key |

### The conclusion

**SR does not publish Spotify or YouTube identifiers, on any endpoint, in any
payload, for live songs or archived episodes. MusicBrainz — the one keyless,
CORS-open third-party source that could have supplied them — does not index
Spotify URLs.** The exact-match feature is not buildable from data available to
this app.

**Search links are not a fallback. They are the only thing the data allows.**

### The honest path to exact links, if the owner wants one

There is exactly one viable route, and it is a product decision, not a code
change: **build and ship our own mapping table**, generated offline from a source
that does have the ids, and served as a static JSON file alongside the app.

- It preserves the static-only, no-backend, no-key constraint.
- It must be **generated and committed by a human or an offline script** — an
  offline pipeline is *not* "a backend", but it is real ongoing work.
- It covers only what has been mapped: SR's own catalogue is large, and a table
  covering today's playlist and yesterday's episodes would need rebuilding
  continuously to stay useful.
- Stale entries produce wrong links, which is worse than an honest search.

**Not implemented. Named as not done.** The owner has not asked for it and it is
a significant ongoing cost; it should be a deliberate decision, not a silent
expansion of scope.

---

## 2026-10-03 — WS55: the whole top band is draggable + FULL FEATURE TABLE

**State at close:** `main` = `147d90f`, tree clean, pushed. Suite **532/532**
(528 before this pass). Live: `app.8692ea6b.js` / `styles.0abfe714.css` / SW
`minradio-cc83ad9a`. Source `1eae491`, artifacts `147d90f`.

### The defect, as a measurement

Owner: *"visually all is okey, but the band to touch on for the dragging down
doesn't seem to cover the whole top area that is possible to use for the
dragging down. it feels like one has to be very close to the position of the
horizontal mark."*

Computed styles on the tablå card, driven DOM, 492x760:

| band | y-range | height | `touch-action` | app owns the gesture? |
|---|---|---|---|---|
| `.sheet-grab-zone` | 91–124 | 33px | `none` | **YES** |
| `.sheet-header` | 124–175 | 51px | `manipulation` | no |
| `.card-day-label` Igår | 175–205 | 30px | `manipulation` | no |
| `.card-day-label` Idag | 205–235 | 30px | `manipulation` | no |

**33 px usable of 144 px visible.** The reliable target was 33px tall and
centred on a 5px mark. That *is* the complaint, stated as a number.

**Cause — not the JS binding.** WS54 already bound the header, and a synthetic
drag from inside the header closes the card on desktop Chromium. The cause is
`touch-action`. `.sheet-grab-zone` declares `none`; the header never did, so it
computed to `manipulation`, which lets the UA claim a drag as a scroll. Desktop
never exercises that, so a headless run shows the header swipe working while iOS
Safari refuses it. The same trap this repo keeps re-learning.

**Fix 1 (CSS).** One rule gives `touch-action: none` to all three *fixed* bands.
None of them scroll, so nothing is taken away. The list and the sheet keep their
own values deliberately — taking theirs restores WS50/WS51, where every scroll
touch also ran the drag.

**Fix 2 (JS) — the reachability trap, caught by measuring.** The day labels
become a swipe surface by **delegation** on the sheet with a new `within` filter.
The obvious loop-over-the-labels version was written first, measured, and bound
**zero** listeners: `openContextCard` calls `buildBody()` *before* binding, and
the tablå builder creates its labels inside an async `.then()`.

Measured, not reasoned: a drag from a label gave `transform: none` on **3 of 3**
attempts while y=168 inside the header closed **3 of 3**. Sampling the label
count over time showed 2 labels present at 0 ms — they exist, just *after* the
synchronous pass. This is the WS21/WS26 class: correct, tested code that never
executes.

### Verified after, in the driven DOM

| check | result |
|---|---|
| usable band | **144 px of 144 px** (was 33/144) |
| drag closes from the zone (y=101) | CLOSED, 415 ms |
| drag closes from the header (y=150) | CLOSED, 440 ms |
| drag closes from a day label (y=190) | CLOSED, 337 ms |
| drag closes from a day label (y=218) | CLOSED, 359 ms |
| drag on a programme row | does **NOT** close (counterweight holds) |
| upward drag from header | springs back, does not close (WS50 intact) |
| upward drag from a label | springs back, does not close |
| header drag at `scrollTop 3000` | CLOSED |
| `gapToLabel` deep-scrolled | 0 |
| mark visible deep-scrolled | true |
| podcast card | both bands `none`, 33px / 51px |

Closes were **polled to settlement**, not sampled after one fixed sleep. The
first matrix showed an inconsistent 1-of-3 / 3-of-3 pattern; that was my 350 ms
sleep racing the function's own 180 ms close timer, not a product defect.

**Tests 528 → 532. 7 mutations, 7 RED**, checksums restored each time.

**One test restated (SUPERSEDED, form only).** The WS53 signature guard pinned
`/{ axis = 'x', move = null }/` literally, so adding `within` broke a test whose
requirement is unchanged. Restated to assert the properties — `move` accepted,
defaults to null, `mover` falls back to `panel` — and mutation-verified to still
bite.

**Three test-side faults, all mine, each reporting a defect that did not exist:**
a regex that could not match across a CSS comment; a helper returning only the
*first* rule of a selector list that carries two (it answered the `position:
sticky` question while appearing to answer the `touch-action` one); and a
`.card-list` guard whose selector matched a descendant rule, so the sticky band
answered as if it were the list's own.

**NOT PROVEN:** iOS Safari behaviour. Synthetic touch exercises the gesture
logic and CSS; only the owner's phone settles whether the band now feels right.

---

## FULL FEATURE TABLE — every item in this log, DONE or UNDONE

**REVIEWED AND CORRECTED 2026-10-03.** Every row below was re-read against the
current source rather than trusted from an earlier session. **Six rows were
factually wrong and are now fixed** — three `B4` rows and `B2` described code
that no longer exists, and the "cover art" row described a mechanism the source
contradicts. A status table that describes a *mechanism* goes stale silently
when the mechanism is fixed, and the next session re-derives it from scratch.
That is now stated in the rows themselves.

Compiled 2026-10-03 by reading the whole file. **DONE** = implemented *and*
verified here or on device, with the evidence named. **UNDONE** = not
implemented, or implemented but **not** verified on the owner's iPhone — these
are separated deliberately, because "shipped" and "works on the phone" have been
confused in this project before.

### Strengthenings E1–E4

| # | Feature | Status | Evidence / what is missing |
|---|---|---|---|
| **E1** | Highest possible audio quality | **DONE** | Bitrate ladder shipped; verified in settings UI. |
| **E1b** | Buffer robustness — stream stalls in tunnel | **DONE** (tester-confirmed 2026-10-02) | ⚠️ **A person's report, not my measurement.** Owner instructed it be marked Done. |
| **E2** | Spotify + YouTube icons in the expanded player | **PARTIAL — search links only** | Icons shipped with official brand SVGs (WS53). **Exact-match links are NOT buildable**: measured that SR publishes no Spotify/YouTube id anywhere (song objects have 8 keys, ondemand tracks 4, MusicBrainz `url:spotify:track:*` → 0 recordings). The original `spotifyId` claim was **false** and is corrected at its source. Only a self-generated static table could give exact links — **not implemented**, can go stale, and a stale entry yields a wrong link. **A product decision, not a defect.** |
| **E3** | Nyheter: playability research / play-pill | **DONE** (tester-confirmed 2026-10-02) | ⚠️ **A person's report.** |
| **E4** | Info button on the home screen + updated help | **DONE** | `openUserHelp()` + topbar button; old Info renamed **Tests** and keeps diagnostics only. Verified in the driven DOM. |

### B-items — bugs found by inspection

| # | Feature | Status | Evidence / what is missing |
|---|---|---|---|
| **B1** | 7-button DVR state: text column collapses to 0px | **DONE** | Resized the column; verified in the driven DOM. |
| **B2** | Podcast songs never resolve | **MOSTLY RESOLVED by WS13 Part B** | The old note predated the iTunes album-cover + per-track metadata work. **Still true:** an episode whose tracks lack `artist` cannot resolve a song. Measured: P3 Soul returns 37/37 with artist+title, so this is now rare rather than universal. |
| **B3** | iTunes hit rate on real track data | **DONE** | Measured, not generalised. |
| **B4** | Lock screen opens the wrong PWA | **UNDONE** | Device-specific regression; also owner item 4 below. Never root-caused. |
| **B4** | P1→P2 mismatch / P2 metadata + artwork | **DONE — verified 2026-10-03** | Superseded by the schedule re-evaluation. Verified in the driven DOM: 5 alternating switches, the programme line followed every time. |
| **B4** | `scheduleCache` never cleared on channel change | **DONE — was stale** | **It IS cleared**, in two places: the `seeked` handler and the WS26 `updateSeekableState` block (`scheduleCache.delete(...)` then `resolveProgramTitle(cur)`). The note described code that no longer exists. |
| **B4** | `armPlaybackWatchdog` has no exhausted guard | **DONE — was stale** | It **is** bounded: `advanceCandidate()` returns `false` when `candidateIndex >= candidates.length - 1`, so the watchdog cannot spin forever. |

### FIXPASS bugs (2026-09-22) — MISSED from the first version of this table

Added 2026-10-03 after re-reading the file. The first table covered the E-, B-
and owner-item sections and the recent WS work, and **omitted this section
entirely** — which is exactly the failure mode "go through ALL of the file"
exists to prevent.

| # | Feature | Status | Evidence |
|---|---|---|---|
| BUG A | Minus sign shows a clock time instead of −time | **DONE** | Fixed and verified 2026-09-22. |
| BUG B | Live DVR slider instability + LIVE distance | **DONE** | Fixed 2026-09-22; explicitly **separate** from the episode drag bug. |
| BUG 1 | Settings scroll works only the first time | **DONE** | Root cause established, not guessed: `enableSwipeToClose` was on the WHOLE sheet, so every vertical touch (including on the scroll list) ran the drag and set `transform` during scroll, which collides with native scroll on iOS. Fix: scope the swipe surface to the grab handle + header with `touch-action: none`. **This is the same defect WS55 was measured inside.** |
| BUG 2 | News links do not open | **DONE** | Root cause: the feed's `/artikel/<id>` URLs are **dead** — SR 404s all of them (migrated to slug URLs, feed never updated). Fixed with slug-derived links / SR search, never id URLs. |

### Other named open items (the "ÖPPNA POSTER" and validation sections)

| # | Feature | Status | Evidence / what is missing |
|---|---|---|---|
| 1 | Episode song metadata unreliable in the field | **DONE — source data VERIFIED 2026-10-03** | Endpoint `web-api.sr.se/v1/player/ondemand?type=episode`: P3 Soul episode 2861157 returns **37 tracks, 37 with artist+title** (first: `Kehlani / Folded`). The panel path is wired end-to-end and guarded. **STILL worth one owner glance** — desktop cannot decode the stream, so *which* track is shown at a given moment is still unobserved. |
| 2 | Episode player: seek bar must be draggable on iPhone | **DONE (owner retested 2026-09-24)** | ⚠️ A person's report. Round thumb indicator extended to podcasts. |
| 3 | Live channel: wrong programme title in expanded player after a channel switch | **DONE — VERIFIED 2026-10-03** | **5 alternating switches P2→P1→P2→P1→P2**, driven DOM: the programme line followed every time (`Lördag med P2-familjen` on P2, `Ekot 12:30` then `Land- och sjöväder` on P1). `anyStale: false` — no step showed the other channel's programme. Mechanism: WS26's reachable re-evaluation in `updateSeekableState`, which drops `scheduleCache` and re-runs `resolveProgramTitle`. |
| 4 | Cover art for music tracks in podcasts/episodes | **DONE — the premise was WRONG** | **The old note said the code "deliberately sets artwork to null". That is not what the code does.** WS13 Part B added `nowPlaying.episodeArtwork` and `refreshNowPlayingArtwork(song, 'episode')`, which searches iTunes for `artist + title`. **Proven on the exact song in the owner's screenshot:** `Kehlani / Folded` → iTunes returns artist `Kehlani`, track `Folded`, album cover URL. The panel prefers `episodeArtwork` and falls back to the programme image, so it degrades to the *correct* image, never to a placeholder or an unrelated cover. **Owner's iPhone screenshot of P3 Soul showing the Destiny's Child cover is the device confirmation.** |
| 5 | PWA audio lifecycle (iPhone) | **OPEN, diagnostics deployed** | ⚠️ **Correction already recorded**: audio continuing when the lock screen opens is **expected behaviour, not a bug**. The remaining open part is the lock-screen button opening the wrong PWA — see owner item 4. |
| 6 | Real-device validation | **PARTIAL** | Closed on iPhone: DVR seek, ±15 s, LIVE label, button placement, zoom, long-press cards, expanded player, gesture fixes. **Still open on iPhone:** lock-screen opens another PWA, P1→P2 header mismatch, P2 song/artist visibility, **the 2026-10-03/04 band position and the ITEM 4 auto-fold**. |
| 7 | Lock screen MediaSession metadata + icon | **DONE with a reservation** | Owner confirmed the SR icons appear. The reservation is the wrong-PWA button, item 4 above. |

### Owner-reported open items

| # | Item | Status | Note |
|---|---|---|---|
| 1 | Pre-midnight programme title on a real DVR seek | **MECHANISM FIXED, BEHAVIOUR UNVERIFIED** | Schedule fetch + merge shipped (WS21); the *behaviour* on a real seek has never been observed on device. Not re-derivable from this log. |
| 2 | Lock screen shows the programme twice when no song plays | **UNDONE, deferred at owner's request** | Distinct from WS56 (stale *cover*). WS56 fixed the cover; this is the *programme line*, still open. |
| 3 | Global podcast search beyond SR | **DONE — VERIFIED 2026-10-03** | Built (iTunes Search API, `extSearch`). **Driven DOM, real query:** `radio x` returned **20** podcasts, all international and absent from SR's 371-entry catalogue (*Le Retour de Radio X*, *The Chris Moyles Show*, *RadioX Hammarby Sjöstad*…). **Negative control** `zzqqxx` returned 0, so the probe can report a miss. SR matches name **and** description; results are additive, so an Apple outage leaves the list untouched. |
| 4 | Lock-screen button opens the wrong PWA | **UNDONE** | Regression from 2026-09-24. **Never root-caused.** **Do not confuse with WS56 below, which is the stale *cover art* and IS fixed** — two different lock-screen items. |
| 4c | Earlier played songs missing on live radio | **NOT A REGRESSION** | Investigated: the code path is intact. Do not "re-fix". |

### Context-card / tablå behaviour (this project's recent focus)

| # | Feature | Status | Evidence |
|---|---|---|---|
| WS50 | Upward drag must not close the card | **DONE** | Verified both directions this pass. |
| WS51 | Search links, E4 text, Tests label | **DONE** | |
| WS52 | Header stays put; day labels stack | **DONE** | |
| WS53 | Mark **and** menu move together; Info page reachable | **DONE** | Also fixed a runtime crash (SVG as `el()` child) and a CSS syntax error I introduced. |
| WS54 | Zero gap, always-visible mark, header drag, podcast parity | **DONE** | Podcast cards inherit via `openContextCard` — verified, not assumed. |
| **WS55** | **Whole top band draggable** | **DONE (code + driven DOM)** | ⚠️ **Not device-verified.** 144px of 144px app-owned. **Superseded on position 2026-10-04:** the bands are no longer 33px from the top — both now start at `--band-y` (y=76). See the 2026-10-04 section. |
| **WS56** | **Stale lockscreen cover during talk radio** | **DONE — deployed `95efb40`** | Two defects fixed: the writer never cleared `playheadArtwork` on "song gone", and the reader fell back to it unconditionally. Cover is now keyed on `seekArtworkSongKey` and `null` when it does not belong. Driven test with a canary on `pickByPosition`. ⚠️ **Never device-verified** — desktop Chromium cannot load SR's DVR stream, so the lockscreen itself was never observed. |
| **WS57** | **Both bands at the same y, covering "Kanaler"** | **DONE — deployed `95efb40`** | Measured in the production DOM: both bands y=76, "Kanaler" y=76. Two earlier answers were wrong and are recorded — equal *height* is not equal *position*. ⚠️ iPhone notch inset (`--safe-top` ≈47px) **derived, not observed**. |
| **WS58** | **Info page must be built like the cog-wheel page** | **OPEN — NOT DONE** | The two pages *look* aligned but are **two implementations** (`.sheet` vs `.reader`). Alignment was not unification. **Next session's first task — see OPEN ITEM 1 in the 2026-10-04 section.** |

### Explicitly NOT DONE in this pass

- **No iPhone verification of anything.** Named as not done, not implied done.
- **E2 exact-match links** — needs a generated static mapping table; product
  decision; a stale entry produces a wrong link.
- **The pre-existing `styles.css` brace imbalance** (depth 1 at EOF, from a `{`
  inside a comment near line 1522) — present in HEAD and every backup, **not
  introduced by me**, deliberately untouched.
- **No backwards retest** of the tunnelling / R1–R6 player-panel requirements;
  out of scope for this brief and not claimed here.

---

## WHAT IS NEXT — the only genuinely open items, ranked

Everything else in this log is either done, verified, or explicitly not a defect.
This is the complete remaining list. **Nothing here is a guess about priority:
each row says what would settle it.**

### 1. Lock-screen button opens the WRONG PWA — the only undiagnosed defect
**Why first:** it is the one item with **no root cause at all**. Everything else
has a mechanism; this has a symptom and a date (regression from 2026-09-24).
MediaSession is registered by *both* Min Radio and SR's own app, and the lock
screen activates whichever registered last — which is why the report is
"another installed PWA". Nothing in our code chooses that; it is an OS-level
ownership question.
**What would settle it:** one measurement — play from Min Radio, lock the phone,
press the lock-screen play button, and note which app opens. If it is SR's app,
the cause is registration *order*, and the only lever we have is registering
early (on load) rather than on first play.

### 2. E2 — exact Spotify / YouTube links (a DECISION, not a defect)
The icons work; the links are searches. SR publishes **no** Spotify or YouTube
identifier anywhere — measured, not assumed. The only route to exact links is a
self-generated static table, which can go stale, and **a stale entry produces a
wrong link** — worse than a search link. This needs an owner decision:
*accept search links forever*, or *accept a hand-built table and its decay*.

### 3. One owner reading: does a normal short flick close the card?
The flick window is 250 ms and a 90px drag rides **entirely** on it (the
distance threshold is 266 px on a 760 px viewport). My harness measured
148–225 ms, but the harness is slower than a thumb, so this is **not** a proven
defect and the window is deliberately unchanged. One sentence from the owner
settles it, and the number is then either fine or provably too tight.

### 4. Device confirmation still missing for the newest work
**WS55** (whole top band draggable) and **WS26** (playhead song/artist/cover)
are code-proven and driven-DOM-proven, **never device-verified**. Desktop
Chromium cannot load SR's DVR stream, so the sticky band and the gesture routing
are exactly the things a headless run cannot prove. One pass on the iPhone per
item closes both.

### 5. Real-device validation — the three items still open on iPhone
DVR seek, ±15 s, LIVE label, button placement, zoom, long-press cards, expanded
player and gesture fixes are all **confirmed**. Still open: the wrong-PWA lock
button (item 1), P1→P2 header mismatch (now verified in-browser, not yet on
device), and P2 song/artist visibility.

### Closed without a fix — do NOT reopen
- **Audio continues when the lock screen opens** — expected platform behaviour,
  already corrected in this log.
- **"Earlier played songs missing on live radio" (item 4c)** — investigated; the
  code path is intact. Not a regression. Re-fixing it would break a working path.

### WS55 follow-up — the flick window is tighter than a real thumb, MEASURED

The live drag matrix showed `y=218` closing 1 of 4 while the drag itself worked
4 of 4 (`translateY(90px)` every time). The inconsistency was **not** the band.
It is the gesture's own timing rule.

MEASURED on the live site, five consecutive gestures from a day label:

| run | gesture duration | flick window | `d` | flick rule | distance rule | closed |
|---|---|---|---|---|---|---|
| 1 | 162 ms | 250 ms | 90px | met | not met (90 < 266) | yes |
| 2 | 177 ms | 250 ms | 90px | met | not met | yes |
| 3 | 183 ms | 250 ms | 90px | met | not met | yes |
| 4 | **225 ms** | 250 ms | 90px | met | not met | yes |
| 5 | 148 ms | 250 ms | 90px | met | not met | yes |

So the close depends **entirely on the flick branch**: `elapsed < 250 && d > 40`.
A 90px drag must be completed inside 250 ms or the card springs back. Run 4 sat
at 225 ms — 25 ms of headroom.

**What this does and does not mean.** My synthetic driver sleeps 16 ms between
moves, so its 148–225 ms is **harness-inflated**; a real thumb is typically
faster. So this is NOT evidence of a product defect, and I am not changing the
window. It IS a real fragility finding: the flick branch is the sole path to
close for any drag shorter than 35 % of the viewport (266 px here), and on this
card a natural short drag is well under that. Recorded, not "fixed" — widening
250 ms would be exactly the kind of number tuned to make a report go away that
the project rules forbid, and the correct value needs a device measurement the
owner can give in one sentence: *does a normal short flick on the card close it?*


### Four-item review 2026-10-03 — owner asked "can we mark all done?"

**All four reviewed in the code and in a driven DOM. All four are DONE.** No
code changed; nothing was deployed, because nothing was broken.

| Item | Verdict | Deciding evidence |
|---|---|---|
| Global podcast search beyond SR | **DONE** | 20 iTunes-only results for `radio x`; negative control returns 0 |
| Episode song metadata | **DONE** | 37/37 tracks carry artist+title; iTunes resolves the cover for the exact song in the owner's screenshot |
| Wrong programme title after channel switch | **DONE** | 5 alternating switches, `anyStale: false` |
| Cover art for podcast music tracks | **DONE — the old premise was WRONG** | The log claimed the code "deliberately sets artwork to null". It does not; WS13 Part B resolves a real iTunes album cover |

**The owner's screenshot was itself device evidence** for item 4: the P3 Soul
episode shows a Destiny's Child album cover and the song line reads
`Destiny's Child — Bills, Bills, Bills`, while the panel header reads
`Kehlani och Kärleken till Frida` (the current spoken intro). Cover art for a
music track inside a podcast episode therefore **works on the device**, which is
the thing the log had listed as OPEN pending a source investigation.

**Where the old entries were wrong, and why.** Three of the four were carried as
open from sessions that never went back to the code. Item 4 in particular
asserted a mechanism ("deliberately sets artwork to null") that the source
contradicts — a note that outlived the code it described.

**Two harness faults, both mine, each of which first read as a PRODUCT defect:**

1. **Search appeared completely broken** (`0` results for every query). Cause:
   the probe typed into `document.querySelector('.sheet input')`, which matched
   the **"Antal nyheter" range slider** (value `"12"`) rather than the search
   box. Every read-back said `inputValue: "12"`. Selecting
   `.sheet input.search-input` returned 5 results immediately. **A test that
   cannot fail is not a test** — and this one failed loudly in the wrong
   direction, which is worse.
2. **The channel token read `"??"` on 5 of 5 switches.** Cause: the regex
   expected a space before the codec badge that the DOM does not contain, so
   `correct` was `false` five times while the raw text was plainly right. Read
   from the element instead of from concatenated `textContent`.

**One endpoint caveat recorded for the next session.** `api.sr.se/api/v2/
programs/{id}/tracks?format=json` returns **HTTP 500** — a plausible-looking
route that is dead. The working endpoint is `web-api.sr.se/v1/player/ondemand
?id={episodeId}&type=episode`. Recorded per the rule that a failed endpoint
proves only that that endpoint failed.

**Not verified, named as not verified:** which *track* is shown at a given
playhead position still needs one owner glance, because desktop Chromium cannot
decode SR's stream. The source data and the code path are both proven; the
rendering of a *specific* moment is not.

---

## 2026-10-03 — E2 / E3 / E4 UX pass, second time round

**State:** `main` = `39d0e21`. Suite **541/541** (532 before). Live:
`app.e23e4764.js` / `styles.171d5438.css` / SW `minradio-754087ad`.
Source `1b78db3`, artifacts `565d4bd` + `39d0e21`.

All three changes verified in the driven DOM **and again on the live site**.

### E2 — bigger icons, no circles, more space, always in the same place

Owner: *"make the icons for spotify and youtube bigger and remove the circles
around them instead. also make the distance between the icons slightly bigger to
the thumb doesn't risk to click the wrong one. also right side align them on the
card … the icons appear for users in the same position regardless of text length
to the left on the same row."*

| | before | after |
|---|---|---|
| glyph | 14 px | **20 px** |
| circle | 26 px round button, tinted ring + 10 % fill | **removed** — no radius, no border, no background |
| gap between them | 6 px | **14 px** |
| position | moved with the title | **`margin-left: auto`**, fixed to the right edge |
| tap target | 26×26 | **34×34** (20 px glyph + 7 px padding) |

MEASURED at a short title ("Kort") and a long one ("Bills, Bills, Bills
(Extended Dance Mix feat. Destiny's Child)"): `offsetFromRightEdge` = **0 at
both**, `grewBy` = **0**. `iconsAtSamePlace: true`.

**The tap target got LARGER, not smaller** — 34×34 vs the old 26×26. That is
the point of the padding, and the CSS says so, because removing it would take
the target below the old size while the owner's stated reason for enlarging is
that a thumb was missing the icons.

### E3 — a news broadcast no longer folds the chevron

Owner: *"when news are played the chevron should not minimise. the current
minimise behaviour should stay as is for radio channels and podcasts."*

`playNews()` marks the track `isNewsBroadcast: true`; `updateNewsFold()` exempts
it in a branch placed **before** the auto-collapse.

**Why a marker was needed.** A news item and a podcast episode are both
`kind: 'episode'`, so testing `kind` would have folded the chevron for podcasts
too — the exact behaviour the owner excluded. The distinction only exists at the
moment the news row is pressed, so that is where it is recorded.

VERIFIED both directions, twice each, on the live site: news →
`expanded: true`, radio → `expanded: false`, `allCorrect: true`.

**A new debug handle was required.** SR's stream is CORS-blocked in desktop
Chromium, so `audioEl` never exists, `playing` is permanently false, and a
click-based check reports "never folds" for **both** kinds of playback — a false
negative that would have looked like success. `window.__srFoldProbe` sets only
the two preconditions the branch reads and calls the real function.

### E4 — Info button matches the cog; Tests page rebuilt

**Measured before:** cog = 44 px, `accent-soft` fill, `accent` glyph. Info =
40 px, `transparent` fill, `--text-secondary` glyph. Same shape, different
weight — two buttons of one kind reading as different controls. Every
declaration is now copied from `.edit-btn` so they cannot drift apart again.
Live: `sameDesign: true`, 44×44 both, same tint, same colour.

**Tests panel, live measurements:**

| | value |
|---|---|
| buttons block | y 273–464, **5 controls** |
| results block | y 464–534, heading "Mätvärden" |
| all buttons on the first screen | **true** |
| results rendered (diagnostics on) | **1013 chars** |
| prompt ids in the visible output | **none** |
| copy button kept | **true** |

Button labels rewritten to say what a button DOES — "Mät tidsförskjutning"
rather than "Mät (läser bara)", "Testa ny tidsberäkning" rather than "Testseek
FÖRESLAGEN". The formula each one tests moved into a muted hint beneath it, so
simplifying the words does not delete what they measure.

### Three guards that were NOT guards

Found by mutation, not by assumption. Each reported green on broken code.

1. **The E3 exemption, disabled with `false && isNewsBroadcast()`.** The string
   `isNewsBroadcast()` is still in the file, so a presence check passed. The
   guard now extracts the branches and asserts their **bodies**.
2. **The Tests-page order, swapped in the final `el(...)` call.** The guard read
   where the blocks are *built*, not where they are *appended*. Both are now
   asserted — and the browser measurement is what made the requirement concrete
   ("buttons on top", not "buttons declared first").
3. **A regex-escaping bug in the guard's own scanner.** A heredoc turned `\n`
   into a literal backslash-n inside a character class, so
   `/'([^'\\n]*)'/g` scanned **no single-quoted string at all**. Only found
   because mutation 6 was actually run.

Plus four test-side faults during the work: a wrong `region()` end marker, a
600-char window too small for the marker it looked for, `grab()` given
`'function NAME'` instead of a bare name, and a block slice ending inside the
`el()` call.

### NOT PROVEN

**No iPhone verification of any of this.** Every number above is desktop
Chromium. Specifically unproven: how the 34 px targets feel under a real thumb,
and whether iOS Safari routes the chevron/fold gesture as expected.


---

## 2026-10-03 — the five-item pass + the stale lockscreen cover (LIVE, build `80b7f49`)

Four owner-reported UI changes and one owner-reported bug, shipped together.
Source `2ed615d` + `80b7f49`, artifacts `1aabf70`. Suite **541 → 545**.

### ITEM 1 — the settings sheet's whole top band is now draggable

**MEASURED before:** `.sheet-grab-zone` was **33 px**; `.sheet-header` 32 px and
`.sheet-actions` 44 px both computed to `touch-action: manipulation`.

**MEASURED after (live DOM):** all three report `touch-action: none`, heights
33 + 32 + 44 = **109 px** swipeable, up from 33.

BUG 1 still holds and that is why this is not a revert: none of the three bands
scrolls. The pick list and the news slider are untouched, so a list touch still
never reaches the drag logic.

### WS56 — the stale lockscreen cover (the owner's bug)

> *"there was a Taylor Swift album cover on the lock screen … but when the radio
> talk started and the song from Taylor was over the cover showed that old stale
> Tove Styrke cover … instead of not showing a cover at all."*

**Two defects, not one.** Fixing only the first would have shipped the second.

1. **The writer.** `playheadArtwork` was cleared only on a song **CHANGE**.
   Reaching live again is not a change in that path, so a seek's cover survived
   indefinitely.
2. **The reader.** `resolvePlayheadMeta()` fell back to `playheadArtwork`
   unconditionally. During talk the timeline carries no song, so the winning song
   is not the on-air song and a **stale cover won by default**.

Fixed at both. The cover now shows only when it was fetched **for** the song the
playhead resolves — keyed on `seekArtworkSongKey` — and is `null` otherwise.

**Why fixed at the reader too:** the reader is reached on every tick from the
`timeupdate` path, so a cover that has become stale is corrected immediately. A
writer-only fix would need *a seek* to trigger the clear — the WS21/WS26 shape,
where correct code cannot run on the path the owner actually uses.

**NOT device-verified.** Desktop Chromium cannot load SR's DVR stream, so the
lockscreen itself was never observed. What is proven: the resolver returns
`null` for a talk-radio world where the pre-fix code returned a cover, driven
through the real extracted function with a canary on `pickByPosition`.

### ITEM 2 — Tests page: numbered controls, each explained

Numbers 1–5 so a bug report can say "tryck 3". **MEASURED live:** all five
present, each with a hint, 8 px between controls, `hintInsideButton: false` on
all five. Copy stays **last** — the workflow is "press 1–4, then 5 to copy".

The hint is a **sibling** of the button, never a child: nested, it would enlarge
the tap target the owner wants smaller.

### ITEM 3 — search and empty states, both tabs

**MEASURED live, channels tab:** box visible, placeholder + aria-label
`Sök radiokanal`, heading `Kanaler från Sveriges Radio`, `52 kanaler`, 0 rows.
Searching `p3` returns exactly the two P3 channels.

**MEASURED live, podcasts tab:** heading `Poddar från Sveriges Radio och
iTunes`, `371 poddar`, 0 rows.

**Two defects I introduced and the browser caught, not the suite:**

| defect | consequence |
|---|---|
| `switchTab` still had `style.display = tab === 'podcasts' ? '' : 'none'` | the channels tab had **no way to search at all** |
| `clearSearch()` cleared `items.podcasts` unconditionally | switching Kanaler → Poddar rendered **channel rows under the podcast heading** |

The first survived because my first pass edited the *other* `style.display` line.
Neither was catchable by a source-text assertion — both lines were individually
reasonable and only became wrong in combination with tab-generality. That is the
§14 lesson made concrete: the browser read the rendered DOM and found both at
once.

### ITEM 4 — the expanded panel folds itself, and stops at the mid player

Open when song information is present, closed when it is not. Driven from
`paintNowPlaying` — the one function every song change already reaches — and
**never** from `timeupdate`, which would fight the finger 4×/second. Guarded on
`if (playerMinimized) return false`, the boundary the owner drew.

The panel builder was lifted out of the click handler into a named toggle so the
auto-fold drives the **same** panel; one builder, not two.

Player rows gained vertical space only. **MEASURED live:** `padding: 11px 16px
13px` (was `10px 16px 12px`) and `.player-header` `padding: 0 0 6px` (was `0 0
4px`). Inline values byte-identical, so the structural text column does not move.

### TESTING

**Seven guards restated as SUPERSEDED**, each with the owner's reason recorded.
Most are *stronger* than before — the WS53 guard went from checking one swipe
call to checking three bands plus a regression guard that no scrolling surface
is ever bound.

**Mutations: 11 run. 8 went red first time; 3 did not, and are reported as
failed guards rather than counted as coverage:**

| # | mutation | first result | what was wrong |
|---|---|---|---|
| M5 | null out every rendered hint | **GREEN** | the guard read the table, not the rendering site |
| M6 | revert separation to 2 px | **GREEN** | `region()` matched the rule name inside its own comment |
| M7 | widen the player's inline padding | **GREEN** | nothing guarded "without moving anything horizontally" |

All three now red. Two harness faults were found by *running* them: an extractor
whose first brace matched the **destructuring** brace and returned a 43-char
signature, and a cover-ownership check written as `x === (x || x)` — a
comparison that **cannot fail** and therefore proved nothing.

### NOT PROVEN

- **No iPhone verification of anything here.** The swipe band, the fold
  gesture, the tap-target size and the lockscreen all need the owner's device.
- **The lockscreen fix itself was never seen.** Chromium cannot load the stream.
- Item 4's auto-fold has never run against a real song change; it is
  code-proven and driven-test-proven only.

---

## 2026-10-03 (second pass) — four owner corrections, LIVE, build `2828b59`

Three of these four were **my previous work being wrong**. Two of the three were
wrong in ways only the owner could see.

### ITEM 1 — the Info page gets the settings sheet's swipe band

**MEASURED before:** the settings sheet has a `.sheet-grab-zone` that owns the
gesture; the Info page had a bare `.reader-topbar` and no band of its own.

**MEASURED live after:** `grab h29 ta:none` + `topbar h53 ta:none` =
**82 px** swipeable, was 53. `.reader-body` still `manipulation` — the scrolling
text is deliberately not bound, which is the BUG 1 regression.

### ITEM 2 — "the frist button now especially"

**The problem was not the wording. It was that the control was MISLABELLED.**
`ws40Pick` is not a test — it is the **SELECT that chooses which programme** the
others measure. It opens a dropdown and produces no measurement by itself.

Numbering it "1." and hinting "Börja med den här" therefore told the owner to
press something that cannot produce a result, and made a dropdown look like
step one of a four-step test.

**MEASURED live:** `Vilket program` carries no number and reads "Väljer vilket
PROGRAM du vill mäta"; the four actions are numbered **1–4**, copy last. The
numbers now travel *with each entry* instead of being derived from the array
index — an index silently renumbered every action the moment a non-action
joined the table, which is the mistake being fixed.

### ITEM 3 — "you have not done the changes of text i wanted under poddar"

The owner was right, and the cause was **my misreading of the instruction**. The
brief said *"Remove the text '371 poddar från Sveriges Radio och iTunes'"*. My
first pass read that as "move the number into the explanatory sentence" and kept
`${all.length} poddar`. The instruction was to remove the **count**.

**MEASURED live:** channels sub-line is now `Sök på två tecken eller färre.` —
no number anywhere. Verified as ABSENT in the hashed bundle too (`grep -c` → 0).

The two-/three-character thresholds **stay**: they are what stops a short search
looking broken (measured: two characters already return 45 SR rows). Removing
them too would have been a second, unintended regression.

### ITEM 4 — the expansion bug, and a DIAGNOSIS I DISCARDED

**My first diagnosis was wrong, and the owner's correction is what proved it.**
I concluded the manual override latched and never reset. The owner then wrote:
*"i saw now once the extended menu expand when a song play, so what i wrote
about is not fully true"*.

That falsifies it: a latched override would have broken the **folding** too, and
folding worked. Theory discarded rather than patched.

**THE REAL CAUSE, measured.** The panel **opens** as soon as the song title
exists, but the album cover arrives only after the iTunes lookup resolves — a
network round trip **after** the panel opened. `repaintExpandPanel()` had three
call sites (`paintNowPlaying`, `paintProgramTitle`, the timeline merge) and **the
artwork writers were not among them**.

So auto-open painted the ♪ placeholder and never caught up, while a manual
unfold re-ran the render *after* the lookup had landed — which is exactly why
the owner saw the full cover on a manual unfold.

**It was never "not expanding". It was expanding with stale content.** Both
writers now repaint (the cache hit and the fetch result), and the repaint is
asserted to follow the write it repaints.

The latch is still fixed, as a **later** fix rather than *the* fix, and the
comment now says so: a comment claiming a reset that no code performed is a
defect on its own terms. The override lapses on the next **song** via a key
rather than a timer, so there is no reset step to forget.

### DEPLOY

`663230b`. First live check served the **old** `app.c432a352.js` with the new
assets 404ing — **propagation, not a failed deploy**: the commit was confirmed on
the remote and the raw host 404ed the new bundle. Confirmed propagated on the
next poll, then re-verified against build `2828b59`.

### TESTS

545 → **547**. Two guards restated as SUPERSEDED, one correcting my misreading
rather than a changed requirement. Mutations **M10–M13 all red first time**:
M10 removes the fetch repaint, M11 relatches the override, M12 puts the count
back, M13 renumbers the SELECT. Checksums byte-identical after each.

### NOT PROVEN

- **No iPhone verification.** The Info band, the swipe feel and the expanded
  panel all still need the device.
- **ITEM 4's fix has not been seen working.** The repaint is code-proven and
  driven-test-proven; it has not been observed on a real song change.

---

## 2026-10-04 — third and fourth passes: alignment, the button, and ONE item still open

Source `95efb40`, artifacts `30a8c12`, **LIVE**. Suite **541 → 550**.

Four owner items in the third pass; a fifth in the fourth. **Four are done and
deployed. The fifth is NOT — see OPEN ITEM 1 below, which is the first thing the
next session must read.**

### What shipped (LIVE, build `95efb40`)

| # | Item | Status | Evidence |
|---|---|---|---|
| ITEM 1 | Both bands at the same y-position, covering "Kanaler" | **DONE — deployed** | Driven DOM, **production**: cog band y=76, Info band y=76, "Kanaler" y=76 on the main screen. |
| ITEM 2 | Button text → "Klicka här för val av program i listan som följer" | **DONE — deployed** | Renders on one line, `overflow: false`, on production. |
| ITEM 3 | Tests page numbering (1–4) + plain-language hints | **DONE — shipped `2828b59`** | Unchanged this pass. |
| ITEM 4 | Auto-fold of the expanded panel when song info ends | **DONE — fixed `d416178`** | The driver had **zero call sites** (§7a's exact defect). Wired into `paintNowPlaying()`. |
| ITEM 5 | The Info page must be built like the cog-wheel page | **OPEN — NOT DONE** | See below. **Not deployed, not fixed.** |

### ITEM 1 — the alignment, and the two wrong answers that came first

The owner's instruction, verbatim: *"the position of both bands should be in the
same position and move up so they cover the word Kanaler for a sleak look."*

**The position is the word "Kanaler"**, measured at **y=76** on the main screen,
derived as `--band-y: calc(var(--safe-top) + 76px)`.

**Two earlier answers were wrong, and both are the same mistake:**

| attempt | cog band | Info band | "Kanaler" | verdict |
|---|---|---|---|---|
| 1 | y=92 | y=0 | y=76 | **WRONG** — bands were both 22px tall (equal in SIZE, 92px apart in PLACE). Equal padding and equal height were treated as alignment. |
| 2 | y=0 | y=0 | y=76 | **WRONG, and I reported it as fixed.** Made to agree with *each other* by making the sheet full-height — while disagreeing with the word the owner named. |
| **3 (live)** | **y=76** | **y=76** | **y=76** | **correct** — all three agree. |

**THE REUSABLE LESSON, since this is the third time:** both wrong answers came
from measuring **the thing my own implementation produced** and comparing it to
**a target I chose myself**. Such a check cannot fail. "The bands are both 22px"
was never the requirement; "the bands cover Kanaler" was. The requirement was
in the prompt in plain words the whole time.

**Why a variable and not a literal `76px`:** the chain includes `--safe-top`,
which is 0 in a desktop browser and ~47px on the owner's iPhone. A literal would
align the bands on the test rig and leave them ~47px apart on the device.

**The drag surface stays an absolutely positioned `::after` overlay.** Done as
tall padding on the band itself, it pushed "Info och anpassningar" to y=488 and
left a 384px white void — which is what the owner screenshotted in the third
pass.

**`.sheet` is shared with the tablå card**, so that card inherited the change.
It was opened and checked: renders correctly, "Igår"/"Idag" labels in place.
Its `max-height` moved 594px → 599px; unmeasured on device.

### ITEM 2 — the button text

The button was **two spans**: a fixed label plus a value span rewritten by
`syncWs40Choice` on every render. Together they read **"Vilket program—"**, and
the text changed silently on every tap — which is what the owner reported.

The value span is **gone** (`ws40ChoiceLabel`, 0 references). The button now
carries an instruction and can never change under the owner's thumb. The chosen
programme is marked by `.selected` inside the **opened list**, which is where a
choice is actually made. `syncWs40Choice` survives for one real job: clamping
the index when the candidate list grows or shrinks.

**One test restated (SUPERSEDED, sharpened not weakened).** The old guard pinned
`'Vilket program'`, which named a THING rather than an ACTION. It now pins the
owner's exact sentence, and a new `doesNotMatch(/ws40ChoiceLabel/)` guard fails
if the value span ever comes back.

---

## ⬛ OPEN ITEM 1 — NEXT SESSION, READ FIRST: the Info page must be built like the cog-wheel page

**Status: NOT DONE. Not deployed. Nothing about this is fixed.**

The owner's words: *"the page when opening via the info button should be built
exactly the same way as the page that opens with the cog wheel."*

**The owner added, unprompted: *"i'm apparently lousy at explaining this."*** The
instruction is clear and the difficulty is not the owner's — three agents have
now read it and built three different things. Do not treat this as an ambiguous
requirement. **It is precise: one page, one implementation.**

### What exists today

Two different pages, two different implementations, sharing only a class name:

| | cog-wheel page (`.sheet`) | Info page (`.reader`) |
|---|---|---|
| element | `div.sheet` in `.sheet-overlay` | `article.reader` |
| built by | `openSheet()` | `openUserHelp()` |
| height | `max-height: calc(100dvh - var(--band-y))` | `height: 100dvh` |
| band | `.sheet-grab-zone`, `position: absolute` | `.reader-grab-zone`, in normal flow |
| corner radius | 20px, rounded | none |
| drag binding | `enableSwipeToClose` on the sheet | `enableSwipeToClose` on band + topbar |
| styling source | one `.sheet` block | a **separate** `.reader` block |

**They LOOK similar now because the band was aligned. They are not built the
same way, and that is the defect.** The alignment pass made two different pages
agree on one number; it did not make them one page.

### What "exactly the same way" means — do this, do not re-derive it

Make the Info page **use the sheet**, not resemble it:

1. **`openUserHelp()` renders through the same component as `openSheet()`** — the
   same `.sheet` element, the same overlay, the same header/close-button
   construction, the same `enableSwipeToClose` binding and argument.
2. **Then there is exactly ONE band definition.** `.reader-grab-zone`,
   `.reader-grab-zone::after`, `.reader > *:not(...)` and the `.reader` padding
   **all become dead CSS and must be deleted** — leaving them is how two
   surfaces drift apart again, which is exactly what happened here.
   **Measured 2026-10-04:** `styles.css` carries **17 `.reader`-prefixed rules**
   and **two separate `.reader { }` blocks** (lines 581 and 633). The duplicate
   block is the same class of defect as the duplicate `.sheet` rule earlier in
   this log — the first declaration wins and the second reads as if it applied.
   While unifying, **collapse them** rather than carrying both forward.
3. **The content differs, the chrome does not.** The Info page's article body is
   its own; its container, band, drag behaviour, header and close control are
   the cog-wheel page's, unchanged.
4. **The tablå card (`.sheet.context-card`) is the existing precedent** for one
   component with two bodies: it already overrides only what it must
   (`padding-top: 0`, sticky offsets) and inherits everything else. Follow it.

### Acceptance criteria — all must be driven in a browser, on the DOM

- [ ] Info and cog-wheel resolve to the **same element/selector**, asserted.
- [ ] **One** band definition in the stylesheet; the `.reader-grab-zone` rules
      are **gone** (a `grep` that returns a hit is a FAIL, not a note).
- [ ] Band **y** and band **height** identical on both pages, driven — not read
      off the source.
- [ ] Drag-down closes **both**, measured in ms.
- [ ] The Info page's text is **unchanged** — a diff of the rendered text before
      and after, so "it now looks the same" cannot silently mean "it lost its
      content".
- [ ] Suite green and **count up**; every restated test classified.
- [ ] **Then** screenshot **both** pages side by side. Numbers agreeing is not
      the screen looking right — see the two wrong answers above.

### Still unverified on the iPhone (unchanged, do not fold into OPEN ITEM 1)

The band position on the owner's phone, where `--safe-top` is ~47px. The
derivation is sound and unobserved. Ask the owner to confirm the band still
covers "KANALER" on the device.

---

## DEPLOY RECORD — 2026-10-04

**Build `95efb40`** (source `95efb40`, artifacts `30a8c12`). Deploy checks, each
reported individually:

| # | check | result |
|---|---|---|
| 1 | suite green, count up | **PASS** — 550/550 (was 541) |
| 2 | whole diff read | **PASS** — `app.js` (button label only), `styles.css` (band position), 1 test; `index.html`/`sw.js` are build artifacts |
| 3 | driven in a browser | **PASS** — on the **rendered DOM**, and re-driven against production |
| 4 | the defect is actually fixed | **PASS** for ITEM 1 + ITEM 2, against the owner's original words |
| 5 | nothing else moved | **PASS** — tablå card opened and checked; transport/poll/schedule untouched |
| 6 | artifacts contain the change | **PASS** — `styles.11594319.css` and `app.4d5b57ae.js` both 200 from production, both greppable |
| 7 | propagation | **PASS after waiting** — first poll served the OLD bundle with two 404s; Pages status was `building`, so it was propagation, not a failed deploy |

**A grep that returned 0 and was NOT a failure:** `grep -c "Klicka här…"` on the
bundle returned 0 because of a `\u00e4` escape in my own shell command, not a
missing string. Re-run with a fixed-string grep: 3. **A zero must be explained
before it is believed in either direction.**

### Process finding — deploy timing is the owner's decision, not mine

The owner: *"deploy now. i can't look at it on my phone unless you deploy it. i
thought you knew that."* I had held the deploy pending a device check that was
impossible without one — **a hold that can never be satisfied is not a
checkpoint, it is a stall.** Record the device check as outstanding *after* the
deploy; do not use it to block one.

---

## 2026-10-04 (later) — WS58 + WS59: the Info page unified, and the wrong-PWA theory DISCARDED

Source `6832d10`, artifacts `d041ed3` + `8d58cbd`, **LIVE**. Suite **550 → 558**.
Both items were dispatched together. **Neither has been device-verified, and for
WS59 that is the whole point — see what the fix is.**

### The owner's clue refuted four workstreams of theory

**Verbatim, 2026-10-04:**

> *"the wrong pwa comes from click on the lock screen player area except the
> buttons. click on play pauses the program as it should."*

This log carried **"registration order"** as the explanation since 2026-09-24:
whichever installed PWA registered MediaSession last owns the lock screen. The
owner's sentence **refutes it**, and the reasoning is short enough that it should
have been reached four workstreams ago:

> **A session cannot own its card and not its own buttons. They are one object.**

`pause` reached *this app's* handler and paused *this app's* audio — and no other
installed app's handler could do that. So the session **is ours**. The split the
owner describes is therefore **not** between two apps' sessions; it is between the
**controls** (which have no artwork dependency) and the **card** (which the OS
builds from `mediaSession.metadata`). Every hypothesis built on registration
order has to be **discarded**, not refined — which is what §6 requires when
evidence contradicts the current theory.

This is the third time in this log that the owner's device report overturned an
agent's mechanism (§1, twice before). It is also the clearest case yet of a
report that was **read past** rather than read: four sessions treated "opens the
wrong PWA" as "another app won", when the sentence contains the disproof.

### WS59 — what was actually wrong, and it is provable

`mediaSession.metadata` declared **`type: 'image/png'` for every source.**

**MEASURED, 2026-10-04:** SR serves its images as **JPEG**. Fetched a channel's
own `image` field:

```
https://static-cdn.sr.se/images/2562/19ccfced-f682-4cd4-a94f-60400ac8891e.jpg?preset=api-default-square
```

So for essentially **every real programme, podcast and episode cover**, this app
declared a MIME type that **contradicted the bytes**. A declared type is
*believed* by the UA; when it is absent the UA sniffs. And the lock-screen card is
built from that artwork. The **buttons do not depend on artwork at all** — which
is precisely the split the owner reported.

The type is now **derived from the URL**, and **omitted** when the extension is
unknown, so the UA sniffs rather than believes a claim. Two details that are the
same defect one layer down:

- the **query string must be stripped first** (`?preset=api-default-square`), or
  `endsWith('.jpg')` misses every real SR image and silently returns "unknown";
- our own `icons/icon-512.png` was also mis-declared as `image/png` only by
  accident of being right — but the icon fallback path is now typed by derivation
  too, so a future `.webp` icon cannot regress it.

**Verified in the browser** against the real URL: SR JPEG → `image/jpeg`, our
icon → `image/png`, unknown → **omitted**. **This does not prove the card now
opens the right app.** It proves we stopped lying about the artwork. Whether iOS
attributes the card correctly is a **device question**, and the instrumentation
below exists so that question gets a reading instead of another theory.

### WS59 — the reading the owner can now take on the phone

`srMetaDiag()` exposes a new `lockScreen` block:

| field | what it settles |
|---|---|
| `apiMetadataPresent` | read from the **live** `navigator.mediaSession`, not our own bookkeeping. **`false` while audio plays ⇒ the card cannot be ours.** Settles it with no device. |
| `apiPlaybackState` | what the OS was last told |
| `last.artworkSrc` / `last.artworkType` | what we handed the OS, and what we claimed it was |
| `clearedAt` | **the last moment we published `metadata = null`.** Our card vanishes at that instant and the OS falls back to another installed PWA. A timestamp here while audio is playing is the smoking gun. |

`clearedAt` is written by the `!cur` branch, which runs on `pagehide`
(persisted=false), on `freeze`, and on every stop — so it is stamped in exactly
the places that can make our card disappear.

### One test SUPERSEDED, and strengthened rather than weakened

`WS11 Part C: MediaSession carries the position-aware programme and song`
asserted **`type: 'image/png'` was present**. That assertion was **pinning the
defect** — the §7b case, in its purest form: a green suite that would have failed
the correct fix.

Restated to require **more**, not less: the type is **derived**; every real
format (`.jpg/.jpeg/.webp/.gif/.png`) is recognised; the **query is stripped**;
**no hard-coded type literal may reappear anywhere** in the session builder; and
the derived value **reaches the `MediaMetadata` constructor** — a declaration in a
function nobody calls is the WS26 defect, guarded rather than assumed.

I also wrote one assertion **wrong** on the first attempt (`'jpg'` as a bare
string literal; the code tests `.jpg` inside `endsWith`). It failed, and the
fix was to the **test** — a guard that asserts a spelling the implementation
never had is a guard that cannot fail.

### WS58 — one page, one implementation, and a 34px divergence I created myself

`openUserHelp()` now builds **`div.sheet-overlay > div.sheet`**, with the same
`.sheet-grab-zone` + `.sheet-header` + close control, mounted through the same
`$sheetRoot`, bound with the same `enableSwipeToClose` calls on the same two
bands. The second band definition is **deleted**: `.reader-grab-zone`, its
`::after` drag target, `.reader > *:not(...)`, and the duplicate `.reader` block.

**`.reader` survives deliberately** for `openAbout()` (the Tests panel) and the
news article reader. Neither was part of the complaint, and deleting their rules
would have broken two working surfaces — so a grep for `reader-grab-zone` returns
0 while `^\.reader` still returns 11. **"Delete all 17 reader rules" was the
brief's simplification and following it literally would have been a regression.**

**The wrong answer I made in this same pass, recorded because it is the fourth
instance of one mistake.** I first gave `.sheet.info-sheet` a `padding-top: 0`
override, copied from `.sheet.context-card`, and wrote a test **approving** it.
Driven in the browser at 390px:

| | band | pill | header |
|---|---|---|---|
| Info **with** the override | `[76, 22]` | `[86, 5]` | **`[76, 32]`** |
| cog-wheel page | `[76, 22]` | `[86, 5]` | **`[110, 32]`** |

Every number matched **except the one a reader actually looks at**, off by 34px.
The tablå card needs that override because it has a **sticky-header contract of
its own**; the Info page has none. So the override is **gone** and the class
carries **zero declarations** — and the test now asserts **zero**, because "no
override" is the property and "one correct override" was a divergence wearing a
guard's clothes.

### MEASURED — both pages, one driven run, at 390×844

| | Info page | cog-wheel page |
|---|---|---|
| element | `div.sheet.sheet.info-sheet` | `div.sheet` |
| sheet y / height | 76 / 637 | 76 / 637 |
| border radius | 20px | 20px |
| max-height | 637px | 637px |
| band `[y,h]` | `[76, 22]` | `[76, 22]` |
| pill `[y,h]` | `[86, 5]` | `[86, 5]` |
| header `[y,h]` | `[110, 32]` | `[110, 32]` |
| close `aria-label` | `Stäng` | `Stäng` |
| touch-action band / header | `none` / `none` | `none` / `none` |

**Every value identical.** Drag-down closes both pages, from the band **and** from
the header — 3 of 3. `.reader` elements inside the Info page: **0**.

**Content preserved, by rendered-text diff** (not by reading the source): the
pre-change build and this one, both served with a real stylesheet, render
**2416 vs 2407 characters** and the **only** differing line is the build id. A
first attempt at this diff appeared to show large changes — uppercase headings and
reflowed lines — and the cause was **my harness**: the old copy's HTML referenced
a hashed stylesheet I had not copied, so it rendered **unstyled**. The diff was
measuring my setup, not the change. **A surprising diff is a reason to check the
harness before believing the result.**

### Tests: 550 → 558, and 10 mutations, all red, 0 no-ops

| # | mutation | caught by |
|---|---|---|
| M1 | revert the Info page to `.reader` chrome | WS58 one-page guard |
| M2 | remove the Info page's band | WS58 band guard |
| M3 | bind the **whole sheet** as the swipe surface | WS58 drag guard (BUG 1's mechanism) |
| M4 | restore the dead `.reader-grab-zone` rule | WS58 one-band guard |
| M5 | give `.info-sheet` a second declaration | WS58 zero-override guard |
| M6 | restore the hard-coded `image/png` lie | WS11 Part C (restated) + WS59 |
| M7 | stop stamping `clearedAt` | WS59 clearedAt guard |
| M8 | stamp `clearedAt` **after** the clear | WS59 order guard |
| M9 | drop the query-string strip | WS59 (fails 2 guards) |
| M10 | never populate `lockScreen` | WS59 writer guard |

**One harness defect of mine, recorded:** the restore path used a backup name
that did not match the file being mutated, so M6's restore silently reported
failure and left a mutated `app.js` on disk. It was caught by comparing the
checksum against the value recorded **before** the mutation — which is the reason
§7 requires one — and recovered from the correct backup. **A restore that reports
failure is benign; a restore that reports success and restores the wrong file is
not.** The checksum comparison is what made this loud instead of silent.

### A comment mentioned a pattern an assertion was proving absent — the FIFTH time

The WS58 one-band guard asserts `reader-grab-zone` is absent from
`styles.css`. It went **red** on a correct fix, because the comments explaining
the deletion **name the class they deleted** (this log's §2 trap, forms 1–4
already recorded; the count is now 5). The guard now asserts on
**comment-stripped** source. **A test that fails the right fix and passes the
wrong one is worse than no test**, and this one did exactly that until it was
corrected.

### Deploy record — build `6832d10`, artifacts `d041ed3` + `8d58cbd`

| # | check | result |
|---|---|---|
| 1 | suite green, count **up** | **PASS** — 550 → **558** |
| 2 | whole diff read | **PASS** — `app.js` (WS58 chrome + WS59 artwork/type/diag), `styles.css` (band deletion + no override), 2 test files. `index.html`/`sw.js`/hashed bundles are build artifacts, in separate commits |
| 3 | driven in a browser, rendered DOM | **PASS** — and re-driven **against production** |
| 4 | the stated defect is actually fixed | **PASS for WS58**, against the owner's original words. **WS59 is code-proven only** — see below |
| 5 | nothing else moved | **PASS with one named exception** — `.reader` rules were removed, which is **in scope** by the brief, but the news reader and Tests panel were checked to still resolve their classes (11 `.reader` rules remain). Transport, poll, schedule, timing untouched |
| 6 | artifacts contain the change | **PASS** — `app.31a57d4a.js` and `styles.0a89402d.css` both 200 from production; served CSS has **0** `reader-grab-zone` and served JS contains `image/jpeg` |
| 7 | propagation | **PASS** — all six asset paths 200, `index.html` references the new bundle, remote head confirmed at `8d58cbd` before the asset checks |

**A grep that returned 1 and was NOT a failure:** `type: 'image/png'` in the
served bundle. The three occurrences are one explanatory comment and the
legitimate `.png` **branch** of the new derivation. **A non-zero count is not a
finding until every hit has been read.**

### NOT PROVEN — stated plainly

- **WS59 has NOT fixed the wrong-PWA card on the device, and this entry does not
  claim it has.** What is proven: we no longer declare a MIME type that
  contradicts the bytes. What is **not** proven: that iOS attributes the card to
  this app afterwards. If `lockScreen.apiMetadataPresent` reads `true` while audio
  plays and the card still opens SR's app, the artwork type was **not** the
  cause, and `clearedAt` is the next reading — not a new theory.
- **The audio-boundary behaviour of the lock screen cannot be observed here at
  all.** No desktop browser can render an iOS lock screen.
- **The band position on the iPhone is still derived, not observed**
  (`--safe-top` ≈ 47px there, 0 in the rig). Unchanged from the previous pass.
- **`README.md` documents `…/min-radio/` as the install URL, and that path
  404s** (verified; the live path is `…/Min-SR-radio/`, and the manifest `id`
  correctly matches it). Not fixed here — out of scope, and recorded so the next
  session does not read the 404 as a deploy failure.

---

## 2026-10-04 (third) — an external mentor's PWA lock-screen proposal, REVIEWED and PARTLY REJECTED

The owner supplied a third-party "production-ready, drop-in" solution for the
lock-screen problem. **Reviewed against this codebase and measured. One part is
valuable and is adopted; three parts would cause harm here and are NOT adopted.**
Recorded in full because "an expert said so" is not evidence, and because
rejecting half of a proposal needs its reasons as visible as accepting half.

### ADOPTED — the one real idea: a re-install is required

> *"delete the existing saved PWA icon from the iOS Home Screen and re-add it
> once via Safari (Share > Add to Home Screen) so iOS refreshes its manifest
> registration."*

**This is the only item in the proposal that changes anything for us**, and it is
consistent with what the owner has already established twice:

| owner measurement | what it rules out |
|---|---|
| *"the wrong pwa comes from click on the lock screen player **area** except the buttons"* | registration **order** — a session cannot own its card and not its own buttons |
| *"the pwa that opens is one home screen icon that is simply a **webblog url**"* | SR's app. It is a **second web shortcut**, not a competing media app |
| *"**removing the icon** makes another pwa be selected instead. we have already tested that"* | the artwork. With no icon the choice still moves |

**A re-install is the right next step regardless of cause**, because iOS caches
the manifest's `id`→app binding at install time. Every manifest change this app
has made — including WS59's — cannot take effect on an already-installed icon
until it is re-added. **So the mentor's re-install note is accepted, and it also
means WS59's artwork fix was never actually on the device being tested.** That
is the single most important sentence in this entry, and it corrects an
assumption the previous entry made.

### REJECTED 1 — absolute paths in the manifest (`/icons/…`, `/app/`)

**MEASURED, and this would have broken the icons — the exact thing at issue:**

| path in the mentor's manifest | status on our host |
|---|---|
| `/icons/icon-192.png` | **404** |
| `/app/icons/icon-192.png` | **404** |
| `/Min-SR-radio/icons/icon-192.png` | **200** |

This app is served from a **subpath** (`/Min-SR-radio/`). `README.md` records the
relative-path decision as deliberate: *"fungerar både på användare.github.io/
min-radio/ och egna domän."* Absolute paths would resolve to the domain root and
**404 on every icon**, on a bug whose symptom is that the lock screen cannot
resolve this app. **The mentor's own instruction says to update the paths — and
updating them correctly means NOT using them as written.**

### REJECTED 2 — the `notificationclick` service-worker handler

The proposal's mechanism is *"intercept clicks on media notifications … forcing
WebKit to focus the existing tab"*. **This app has no notifications at all.**
MEASURED: `showNotification`, `new Notification`, `Notification.requestPermission`
→ **0 occurrences** across `app.js`, `sw.js`, `src/episode-seek.mjs`,
`src/favorites.mjs`. `notificationclick` → **0** in `sw.js`.

The handler would therefore be **dead code**: an event this app never fires.
Worse, the proposal's own text says its purpose is *"intercept **client focus
requests** … when the lock screen banner or media controls trigger navigation"* —
and that describes a **fetch/navigation** interception, which `notificationclick`
**cannot** do. **The proposal's diagnosis and its mechanism disagree**, and the
mechanism does not do what the diagnosis describes.

Implementing it would add an SW listener that can never run, on the service
worker whose cache version string this project bumps on every deploy — for no
behavioural gain. **Declined as inert.**

### REJECTED 3 — `type: 'image/png'` hard-coded on both artwork entries

The proposal's `AudioController.updateMetadata` hard-codes
`{ src: artworkUrl, sizes: '96x96', type: 'image/png' }` and repeats it at
`512x512`. **That is the exact defect WS59 fixed two hours earlier.**

MEASURED: SR serves **JPEG**
(`https://static-cdn.sr.se/images/2562/….jpg?preset=api-default-square`,
`content-type: image/jpeg`, verified with an `Origin` header). Declaring PNG over
JPEG bytes is a claim the UA believes. Re-adding it would **revert** WS59 behind a
commit message that claims to fix the lock screen.

The `96x96` entry is worth noting and **adopted**: this app declared only
`sizes: '512x512'`, and the spec expects artwork at **multiple sizes**. Two sizes
is the more correct declaration, and it is the one genuinely new fact in the
proposal's audio module.

### REJECTED 4 — the `AudioController` class as a rewrite

`app.js` already binds MediaSession: five action handlers, position state,
change-detection on a ~4 Hz `timeupdate`, and WS23's resume diagnostics. The
proposed class replaces the project's `stopAndClosePlayer` teardown with
`pause() + currentTime = 0`, which would **break the DVR window** (a live stream
has no seekable position) and discard `stopPlaybackCandidate`/`workingStreamIdx`
state. `seek()` in the proposal clamps to `audio.duration`, which is `Infinity`
for live radio — so it would also change the ±15 s behaviour.

**None of that is needed for an app-identity problem.** Rejected on scope: this is
a lock-screen **ownership** question, not a playback-architecture one.

### What is actually still unexplained, stated honestly

The owner's three measurements are jointly consistent with **an app-identity /
home-screen-shortcut collision**, and inconsistent with every mechanism this log
has proposed:

- buttons work → the MediaSession **is** ours (WS59's chain still holds);
- the other app is **a web shortcut**, not a media app → it has no MediaSession to
  win, so "registration order" cannot explain it;
- removing the icon moves the choice → the **icon** is the discriminator, so
  artwork metadata is not the root cause.

**A home-screen shortcut has no MediaSession.** So what iOS is selecting is
probably not a competing *session* at all, but the **web shortcut's icon** as the
visual match for the lock-screen card, with the shortcut opening on tap. **That
is a hypothesis, not a finding, and it is not yet instrumented.**

**The single most valuable next action is therefore the re-install**, because it
is the one step that is correct under *every* surviving hypothesis and that no
amount of code can substitute for.

### Consequence for the previous entry's claims

**WS59's fix was almost certainly never tested on the device.** iOS binds the
installed icon to the manifest's `id` **at install time**; the artwork change
cannot reach an icon added before it. So "the bug is still there" is **consistent
with WS59 having had no effect at all** — it is not evidence that the artwork type
was wrong. **The re-install must happen before WS59 can be judged.**

---

## 2026-10-04 (fourth) — WS60: the gesture area stops blocking buttons, the Tests page is a sheet, and the dropdown works

Owner reports, 2026-10-04, four items across two messages:

> *"on both cards the gesture down to close the card should be futher down on the
> screen than now. preferably from half the vertical app size. this to make it
> easy to close the cards."*
>
> *"the gesture down on the cards shown after long press has an implemented
> problem in the same area. when selected the dragable area the channels and
> podcasts behind it on the card are not working. we need to fix so that they are
> clickable even if gesture down is still in the same place."*
>
> *"with buttons i mean also the now non clickable radio shows and podcasts as
> well as Info and Save buttons for example. gestures areas should never stop
> the card button press functions from working"*
>
> *"we should also implment the card design for the Tests page, and solve the new
> bug there that make the dropdown when clicking on 'Klicka här för val av
> program is listan som följer' has stopped to show."*

**Suite 558 → 564. 8 mutations, all red, 0 no-ops.**

### The two gesture instructions are mutually exclusive, and the owner resolved it

This is the decision the whole entry turns on, so it is stated first.

| # | instruction |
|---|---|
| 1 | the close gesture should cover "half the vertical app size" |
| 2 | "gestures areas should **never** stop the card button press functions from working" |

An overlay captures touches only while it is **on top of** the controls, and stays
out of their way only while it is **behind** them. **No arrangement both swallows
half the screen and lets every button through.** Instruction 2 is the later, the
stricter, and the explicitly absolute one ("never"). **The capturing overlay is
deleted**, and the gesture area is the band itself.

### What the overlay actually was — three measured facts, not one

1. **It was not half the screen.** `height: 50%` on an absolutely positioned
   pseudo-element resolves against the **containing block** — the band — so it
   computed to **11px** and was floored by `min-height: 200px`. **MEASURED
   computed height: 200px.** The "50%" in the source was doing nothing at all,
   which is why enlarging the band "did nothing" from the outside.
2. **It painted over the controls it was meant to sit behind.** On the cog-wheel
   sheet `elementFromPoint` returned `sheet-grab-zone` for 7 sampled rows and
   plain `sheet` for 10 more, while the interactive elements it covered
   (`sheet-action-info`, `setting-row`, `setting-range`, `tab`, `search-input`)
   were reachable only where the overlay had already scrolled past.
3. **`touch-action` is NOT inherited.** MEASURED: the band computed to `none`,
   its `::after` to **`auto`**. The one layer whose entire job is the drag was the
   one layer **not** covered by the iOS rule that stops the UA claiming a drag as
   a scroll — the trap WS53 and WS55 both recorded, sitting on the pseudo-element
   rather than on the band.

### The band: 22px absolute → 44px sticky

**MEASURED, and the reason the gesture felt unreachable was NOT its size.** The
band was `position: absolute` inside `.sheet`, which is the **scroll container**
(`overflow-y: auto`). An absolutely positioned child of a scroll container
scrolls away with the content:

| scrollTop | band y |
|---|---|
| 0 | **76** (reachable) |
| 400 | −268 |
| 600 | **−524** (`bandVisible: false`) |

On the Info page (`scrollHeight` 1865 vs `clientHeight` 637) one flick of the
wheel put the band 600px above the viewport and **the sheet could not be closed by
gesture at all**. Driven proof: unscrolled flick closed **1/1**, scrolled flick
closed **0/1** with the band reported `offScreen: true`.

`position: sticky` is the fix — and it is the value
`.sheet.context-card > .sheet-grab-zone` has always used, so the surfaces now
agree on the one property that decides whether the gesture is reachable at all.
Height 22px → **44px**, which is both the iOS minimum target this log already
records and the owner's request for "further down on the screen".

### A REAL pre-existing defect the owner's report exposed: 4 unclickable rows

The tablå card's `.card-list` had **no top padding**, so its first rows started at
the top of the scroll box and slid up underneath the fixed band+header block
(measured 76..171, i.e. the first **171px**).

**MEASURED across 7 scroll positions: 4 of 12 visible rows were FULLY hidden at
every one of them** — at y=−17, 27, 71 and 115, all 44px tall, all entirely
behind the bands. Not hard to tap: **untappable, and invisible at rest.**

Fixed with `padding-top: var(--card-fixed-h)` on the list and a matching
`scroll-padding-top` on the sheet, so anchor scrolling clears the same block.
**Derived from the published variable, not a literal** — deliberately, because the
band grew 22px→44px in this same pass, which is exactly how a duplicated constant
silently desyncs. After the fix: **0 fully hidden at every scroll position.**

### The dropdown: `textContent` destroys a button's children

**Root cause, and it is invisible in review because the line looks harmless:**

```js
const original = btn.textContent;
btn.textContent = n ? `${n}. ${original}` : original;   // ← this
```

Assigning `textContent` **replaces the entire child list** with one text node.
`ws40Pick`'s label is a **child element**:

```js
ws40Pick.append(el('span', { class: 'setting-minmax ws40-pick-label', text: 'Klicka här för val av program i listan som följer' }));
```

**MEASURED after the assignment:** the button's *text* was correct —
`"Klicka här för val av program i listan som följer"` was present in the DOM —
while `querySelector('.ws40-pick-label')` returned **null** and the HTML contained
**0** occurrences of the class. **The element was destroyed; the TEXT survived.**

That is why the owner's symptom was "the dropdown stopped showing" rather than
"the button broke": the control still reads correctly and still takes the tap, so
nothing looks wrong, but `ws40Pick.parentNode.insertBefore(...)` now inserts into a
node whose wiring the numbering pass already replaced. **A label that lies about a
working control.**

**Why it broke only now:** the label `<span>` was introduced in the **fourth** pass
(ITEM 2, replacing a value span); this numbering loop was written in the **second**
pass. Each change is correct alone; **only their combination destroyed the
control** — and no source-text test caught it, because the label text was still
right.

The number is now inserted as a **node** (`insertBefore` of a `.diag-num` span),
leaving the label element untouched.

**MEASURED after the fix, with a channel playing** (`ws40Candidates()` is empty
otherwise, and the handler correctly returns early):
`aria-expanded="true"`, list present, **8 items**, first
`13:00:00 Utblick Sápmi`, **1** carrying `.selected`.

### The Tests page is now the same component as every other sheet

The **third and last** `.reader` surface. It builds
`div.sheet-overlay > div.sheet` with the same `.sheet-grab-zone` +
`.sheet-header` + close control, is mounted through **`$sheetRoot`**, and binds the
drag on the **two bands** rather than the whole panel (BUG 1's mechanism, and this
page is a long scrollable body).

**MEASURED:** `.reader` elements inside it **0** (was the whole page); `.about-diag`
sections **2** (a probe had found **12** — six stale `.reader` overlays had
accumulated because the page mounted on `document.body` and my probe's close
selector no longer matched; `$sheetRoot` makes stacking impossible).

`.reader` **remains** for the news article reader, which is a full-height article
rather than a sheet. Deleting its rules would break a working surface — the
mistake WS58's brief invited.

### MEASURED — every button, every card, at 390×844

Driven with `elementFromPoint` at each control's centre, on the **rendered DOM**:

| surface | interactive controls | blocked |
|---|---|---|
| cog-wheel sheet | 12 | **0** |
| Info page | 1 | **0** |
| tablå card | 18 rows | see below |
| Tests page | 7 | **0** |

**Tests and Spara: both `ok`.** Main-screen radio/podcast rows: **2 of 2**
clickable. Tablå rows: the audit reports rows "blocked", and every one was
inspected — they are rows **mid-scroll passing under the sticky bands**, which is
what a sticky header *is*. The property that matters is whether a row is reachable
at some scroll position, so that was measured directly: **scrolled so each row sits
clear of the fixed block, 41 of 41 rows were clickable, 0 failures.** A sticky
header that permanently covered rows would be a defect; this one does not.

### Two existing tests re-anchored, NOT weakened

Both broke on **markers**, not on behaviour, and §7b required classifying them
before touching either:

| test | what moved | what was asserted |
|---|---|---|
| WS29 timer cleared on close | the marker `aria-label': 'Om appen'` — on the `.reader` construction WS60 replaced | **unchanged**: `clearInterval(readoutTimer)` must be in `close()` |
| WS30 both timers cleared | the window was a hard-coded **1400 characters**, and WS60's added comments pushed the declarations past the cut; the end marker `const closeBtn` now sits *above* `close()` | **unchanged**: both `clearInterval` calls must be present; now brace-matched |

**A test whose window is a character count is a test that fails when a comment is
added.** Both are now bounded by brace matching.

### Three of my own new guards failed against correct code

All three were my errors, and one is the **comment trap for the sixth time** — a
pattern I had documented earlier in this very session:

1. `matchAll` on a regex without the **`g`** flag — so the band guards stayed red
   after the selector was fixed. **A guard can fail for a reason that has nothing
   do with the code it guards.**
2. `/\.sheet-grab-zone \{/` matched the **earlier comma-grouped** rule
   (`.sheet-grab-zone, .sheet-header, .sheet-actions { touch-action: none }`) and
   read `top: 0` out of a block declaring only touch-action.
3. A region bounded by `about.appendChild(body)` — which sits **before** the mount
   line it asserts — so the `$sheetRoot` check read a region ending before it.

And **two harness metrics of mine were wrong before any of the guards**:

- I counted rows under the sticky bands as "fully hidden", then measured the band
  rect **before** scrolling — but sticky bands **move**. The "4 hidden" I then
  chased were rows scrolled above the viewport.
- After adding `padding-top` the count did not change and I began re-diagnosing
  before checking whether the rule was even the one I thought. It was applied
  (95px) — my probe was wrong.

**The tablå defect was real**, and it was found by measuring the DOM rather than
trusting either metric.

### Deploy

Build `7338ee5` (source) — see the deploy record appended below. 8 mutations, all
red: band→absolute, band→22px, overlay restored, tablå clearance removed,
`textContent` overwrite restored, Tests page→`.reader`, mount→`document.body`,
whole-sheet swipe binding.

**NOT PROVEN:** no iPhone verification of anything. `--safe-top` ≈ 47px there, so
the band's device position remains **derived, not observed**. The drag was driven
synthetically and **a real thumb is faster than the harness**, so gesture *feel* is
unmeasured.

### DEPLOY RECORD — build `d6ad352`, artifacts `ff756b2` + `ff89582`

| # | check | result |
|---|---|---|
| 1 | suite green, count **up** | **PASS** — 558 → **564** |
| 2 | whole diff read | **PASS** — `app.js` (Tests page → sheet, mount, band bindings, `.diag-num`), `styles.css` (band sticky+44px, overlay deleted, tablå clearance, `.diag-num`), 3 test files, this log. `index.html`/`sw.js`/hashed bundles are artifacts, in separate commits |
| 3 | driven in a browser, rendered DOM | **PASS** — locally **and re-driven against production** |
| 4 | the stated defect is actually fixed | **PASS** for all four, against the owner's own words — see the per-item measurements above |
| 5 | nothing else moved | **PASS** — transport, poll, schedule, timing, DVR untouched. `.reader` rules remain **only** for the news article reader, which was checked to still resolve every class it uses |
| 6 | artifacts contain the change | **PASS** — served `styles.c49b3184.css`: **0** `sheet-grab-zone::after`, `position: sticky`, `height: 44px`, `--card-fixed-h` clearance ×2. Served `app.f1e754e3.js`: `diag-num` present, `btn.textContent = n ?` **0** |
| 7 | propagation | **PASS** — all six asset paths 200, served `index.html` references `app.f1e754e3.js`, remote head confirmed at `ff89582` before the asset checks |

**PRODUCTION RE-DRIVE, not assumed from the local run:**

| what | production result |
|---|---|
| cog-wheel sheet | 7 interactive controls, **0 blocked** |
| Info page | 1 control, **0 blocked** |
| Tests page | 7 controls, **0 blocked** (the one "blocked" row is the copy button below the fold, `hit: null` = off-screen) |
| Tests page chrome | `class="sheet"`, band `sticky`, **44px**, **0** `.reader` |
| dropdown | `aria-expanded="true"`, **8 items**, first `13:00:00 Utblick Sápmi`, **1** selected |
| tablå rows | scrolled clear of the sticky block: **41 of 41 clickable, 0 failures** |

**A probe failure that was mine, not the app's:** the first production tablå/dropdown run threw `Cannot read properties of null` because the fresh headless profile had **no saved favourites**, so there was no `.stream-icon` to long-press. Seeding `minradio.favorites.v1` and re-running produced the results above. **A null element is a fact about the probe's state until proven otherwise.**

**Owner: check build `d6ad352` on the phone.** Three things only you can answer:
1. does the **close gesture** now work from anywhere on the top band, at any scroll position?
2. are the **channel and podcast rows** in the tablå card tappable?
3. does the **dropdown** open on "Klicka här för val av program i listan som följer"?

---

## 2026-10-04 (fifth) — WS61: the close gesture covers the top half, and scrolling is priority 1

Owner, in three messages on 2026-10-04, each correcting the last:

> *"yes, but the top band has always worked. it is the 50 percent of the screen with clickable channels, podcasts and button being clickable at the same time"*
>
> *"of course it should close the the sheet as doing the same from the banner earlier. the whole requirement is about increasing the area that allows the card to close"*
>
> *"for channels and long podcast lists of course scrolling within the list is prio1 and when the list is on top halft the screen to be used for closing the card. clear?"*

**The rule, as the three together state it:** scrolling the list is priority 1, and
**when the list is at the top**, the **top half of the screen** closes the card.

**What I had wrong, twice.** WS60 shrank the gesture to a 44px band because I judged the
owner's two halves mutually exclusive — reasoning about a *capture overlay*, which must sit
above or below the controls. `enableSwipeToClose` binds *listeners*: nothing is painted over
anything, all listeners are `{passive:true}`, `preventDefault` is never called. Then I
implemented "scroll wins" *without* the half bound, then reverted it entirely on message
two alone. Only message three makes both clauses true at once. All three corrections are
recorded verbatim in the source.

**The mechanism.** `scroller()` walks up from the panel for the first genuinely scrollable
element — asking the DOM, because the news reader scrolls a different box.
`closeZoneBottom()` is half the **visible** height below the top of the surface, not half the
panel, which would grow with the content. Both are read **once, at touchstart**, the only
moment the two gestures are distinguishable: mid-drag the list has already moved under the
finger.

### DEPLOY RECORD — build `577d13e`, artifacts `b5a806d` + `d22b31a`

| # | check | result |
|---|---|---|
| 1 | suite green, count **up** | **PASS** — 564 → **567** |
| 2 | whole diff read | **PASS** — `app.js` (`enableSwipeToClose` only, plus four call sites and their notes), 2 test files. **`styles.css` unchanged.** `index.html`/`sw.js`/bundles are artifacts, in separate commits |
| 3 | driven in a browser, rendered DOM | **PASS** — locally and re-driven on production |
| 4 | the stated defect is actually fixed | **PASS** — see the measurements below |
| 5 | nothing else moved | **PASS** — transport, poll, schedule, timing, DVR untouched |
| 6 | artifacts contain the change | **PASS** — served `app.f002372a.js`: `scrollOwnsIt` ×8, `closeZoneBottom` ×3, `r.top + (H() - r.top) / 2` ×1, `scrollTop > 0` ×1, 4 whole-sheet bindings |
| 7 | propagation | **PASS** — six asset paths 200; served `index.html` references `app.f002372a.js`; remote head confirmed at `d22b31a` **before** the asset checks |

### PRODUCTION RE-DRIVE — 10 of 10, build id read off the page: `577d13e`

| page | scroll wins (prio 1) | top half closes |
|---|---|---|
| cog — Info och anpassningar | **True** | **True** |
| radio card — tablå | **True** | **True** |
| podcast card | **True** | **True** |
| Info page | **True** | **True** |
| Tests page | **True** | **True** |

Edges, also on production: the **bottom half does not close** (the bound is real, not
decorative), **0 blocked controls**, and a tab still switches (`aria-selected` false → true,
sheet open).

### A FALSE ALARM THAT WAS WORTH CHASING

The first production run reported `cog: top-half closes = False` against `True` locally.
**Hypothesis before instrumenting:** a real difference between builds.

**What it actually was:** the probe dragged 120px. The slow threshold is `35%` of 713px =
**250px**, so 120px can *only* close as a **flick** (`elapsed < 250ms`). Measured elapsed
across 6 identical runs:

| elapsed | 200 | 235 | 222 | 208 | **272** | **287** |
|---|---|---|---|---|---|---|
| closed? | yes | yes | yes | yes | **no** | **no** |

A clean 6/6 split on the flick boundary — a harness artifact sitting on a knife edge, not a
product defect. Re-run with an unambiguous 300px slow drag: **10 of 10**.

Recorded because the failure mode is the dangerous one: had I "fixed" the 272ms runs I would
have changed a gesture rule that was already correct, and the 5 passing runs would have
hidden it. **A measurement that changes with the weather is a measurement of the rig.**

### Mutations — each guard proved able to go red

| # | mutation | result |
|---|---|---|
| 1 | remove the half-screen bound | red on `WS61 … TOP HALF only` + the zone guard |
| 2 | make the scroll test unreachable (`scrollTop > 1e9`) | red on `SCROLLING IS PRIORITY 1` + the zone guard |
| 3 | judge the zone on the **end** position instead of the start | red on the zone guard |

`app.js` restored by checksum (`b4bc47e…`) and re-verified. **M2 was first written as an
orphaned `else if` — not valid JS, which crashed the file instead of failing a test. That is
a NO-OP wearing a red suit; it was redone as a valid mutation.**

### NOT DONE

- **No iOS device run.** Real touch hardware, momentum scrolling and the `touch-action` /
  scroll interplay are unverified. Desktop Chromium cannot load SR's DVR stream and has no
  audio output. **The owner's iPhone remains the only thing that can settle behaviour.**
- **The podcast-catalogue fetch uses `size=500`, which SR answers with HTTP 500.** Measured:
  `size=400` returns 200 with 371 items; `size=500` returns 500 from the page while `curl`
  from the host returns 200. **Not fixed here** — outside the stated scope, and reported
  rather than silently patched. It is why an empty podcast list is the default first-run
  state and why this verification had to seed real podcast ids.
- The lock-screen wrong-PWA card remains blocked on the owner's re-install.

---

## 2026-10-04 (sixth) — WS62: the 95px black band above the first row is gone

Owner, 2026-10-04, from two screenshots:

> *"there is in image 1 and 3 attached proof for the black section between the pocast or channel and igår. this black space need to go away."*
>
> *"pasted image 2 shows that the layers that are moved with the gesture don't stick together, they need to. the further down you gesture downwards to more they drift apart. doesn't look professional and needs to be fixed now."*

**One is fixed and measured. The other is NOT reproducible, and no code was changed for it.**

### 1. The black band — root cause was one commit creating it and then orphaning its own fix

WS60 added `.card-list { padding-top: var(--card-fixed-h) }`, and it was **correct when
written**: back then `.sheet-grab-zone` was `position: absolute`, so the band was out of
flow and the first rows genuinely slid underneath it (4 rows fully hidden, measured).

**The same WS60 pass also made that band `position: sticky`** — and a sticky element is
*in flow*: it reserves its own 44px, and the header its 51px. The rows already started
below them. The padding was never removed, so **the same 95px was counted twice**.

MEASURED (radio card, scrollTop 0, driven DOM):

| | value |
|---|---|
| band | y=76, h=44 → bottom 120 |
| header | y=120, h=51 → bottom 171 |
| `.card-list` padding-top | **95px** — the same 95px again |
| first row | **y=302** → **131px of black** |
| podcast card | **101px of black** |

Removing it is safe — measured, not assumed: **0** rows hidden at rest, **0** mid-scroll,
**0 of 41** unreachable at any scroll position (radio), **0 of 10** (podcast).

### 2. The regression I caused and caught in the same pass

That padding was doing a **second** job. `.sheet` is bottom-anchored and **content-sized**,
so it was also holding the card open. Delete it and a short podcast card shrank:

| | sheetTop | sheetH | first row |
|---|---|---|---|
| with padding | **76** | 637 | 272 |
| without padding | **152** ← slid down | 561 | 253 |

The height now comes from `min-height: calc(100dvh - var(--band-y))` on the card — the same
variable `.sheet` itself uses — instead of from padding that re-creates the hole. After:
**sheetTop 76 on all five pages**, gap **131px → 36px** (radio) and **101px → 6px** (podcast),
the remainder being `.card-body`'s own margin.

### 3. The layer drift — NOT reproducible, so nothing was changed

Driven with **real touch input** (`Input.dispatchTouchEvent`, not synthetic `TouchEvent`s`),
at 20/60/100/150/200/250 px of travel, on the podcast card, the radio card at rest, the radio
card scrolled to 300, and with a day label parked under the header:

```
bandVsSheet = 0    every sample, every page, every scroll position
headVsBand  = 0    (44px = the band height) — flush, as published
```

The one case that **looks** like drift and is **not**: radio card at `scrollTop 300`, a
downward drag moves `scrollTop` **300 → 285 → 225 → 155 → 75** while the sheet, band and
header stay pinned at **76/76/120**, and the body travels **−123 → +102**. That is **WS61
working as specified** — scrolling is priority 1 — not layers coming apart. The screenshot
taken at that instant is correct, which is the check that matters.

**No fix was invented for it.** Doing so is how a correct gesture gets broken. What *is*
pinned is the invariant that would produce it: the sticky offsets must derive from the
**measured** band height. The CSS fallback is `33px` against a real `44px`, so a fallback
would park the header **11px inside** the band — the exact shape of the complaint.

### DEPLOY RECORD — build `577d13e` + CSS `b63a05b9`, commits `cd2687f` / `27de312` / `bbc72a2`

| # | check | result |
|---|---|---|
| 1 | suite green, count **up** | **PASS** — 567 → **568** |
| 2 | whole diff read | **PASS** — `styles.css` + `tests/itunes-podcast.test.mjs`. **`app.js` UNCHANGED** (checksum `b4bc47e4…` before and after) — the fix is purely CSS |
| 3 | driven in a browser, rendered DOM | **PASS** — locally **and re-driven on production** |
| 4 | the stated defect is actually fixed | **PASS** for the black band — 131px/101px → 36px/6px. **NOT fixed: the drift, which did not reproduce** |
| 5 | nothing else moved | **PASS** — `scroll-padding-top` deliberately **kept** (unrelated to layout; still needed for anchor scrolling). Transport, poll, schedule, DVR untouched |
| 6 | artifacts contain the change | **PASS** — served `styles.b63a05b9.css`: `.card-body > .card-list {` **0**, `min-height: calc(100dvh - var(--band-y))` **1**, `scroll-padding-top` **3**; old `styles.c49b3184.css` now **404** |
| 7 | propagation | **PASS, after a real wait** — first check showed the new CSS **404** with `index.html` still naming the old one. **Confirmed PROPAGATING, not failing**: remote head `bbc72a2`, the file present in `git ls-tree origin/main`, and the committed `index.html` already referencing `styles.b63a05b9.css`. 75 s later both 200 |

### PRODUCTION RE-DRIVE — all five pages

| page | sheetTop | blank below header | padding | blocked | scroll wins | top half closes |
|---|---|---|---|---|---|---|
| cog | **76** | — | — | **0** | True | True |
| radio card | **76** | 36 | **0px** | **0** | True | True |
| podcast card | **76** | 6 | **0px** | **0** | n/a | True |
| Info | **76** | 42 | **0px** | **0** | True | True |
| Tests | **76** | 53 | **0px** | **0** | True | True |

### Mutations — each guard proved able to go red

| # | mutation | result |
|---|---|---|
| 1 | restore the duplicate `.card-list` padding | red on `WS62: no duplicated clearance…` |
| 2 | remove the `min-height` that replaced it | red on `WS62: no duplicated clearance…` |
| 3 | hard-code `--card-grab-h` to `33px` | red on `WS62: sticky offsets are measured…` **and** the pre-existing `WS54` guard |

Both files restored by checksum: `styles.css 8c2953aa…`, `app.js b4bc47e4…` (unchanged).

### NOT DONE

- **No iOS device run.** The drift report came from the owner's iPhone and **could not be
  reproduced in Chromium**; if it still appears there, the next step is a measurement on the
  device (a screenshot mid-drag), not another guess. Everything else here is
  **fixture/browser-proven only**.
- The podcast-catalogue `size=500` → HTTP 500 bug is still unfixed (outside scope, reported).
- The lock-screen wrong-PWA card remains blocked on the owner's re-install.

---

## 2026-10-04 (seventh) — WS63: `touch-action` does not inherit, and the desktop harness cannot see it

Owner, 2026-10-04:

> *"the second bug is not fixed and for radio channels selecting the banner and drag down must close the sheet"*

**Reported as NOT WORKING on the iPhone, while a Chromium drag of the banner PASSED. That
combination was the signal** — something about the real device is invisible to the harness, and
the first thing to check is the declaration this repo already documents as the iOS
make-or-break.

### The fact

`touch-action` applies to **the element the touch starts on**, and it is **NOT INHERITED**. So
`.sheet-grab-zone { touch-action: none }` covers only the band's own pixels. A touch landing on
a **child** is judged by that child's own computed value — and the default, `manipulation`,
explicitly permits the UA to claim the drag as a scroll.

### MEASURED, driven DOM, every 4px down the banner on the radio card

| y | topmost element | computed `touch-action` |
|---|---|---|
| 78–82 | `sheet-grab-zone` | **`none`** ← covered |
| **86–90** | **`sheet-grab`** (the visible pill, 5px) | **`manipulation`** |
| 94–118 | `sheet-grab-zone` | **`none`** ← covered |
| **126–170** | **`card-head`** (logo + title + close, 45px) | **`manipulation`** |

**50 of the ~96px the owner calls "the banner" computed to `manipulation`.** Desktop Chromium
never arbitrates, so it approves; iOS Safari does, and the sheet does not move.

**This is the same defect WS55 described for the header, one level deeper.** That fix was
correct but incomplete: it named the band and not what sits on it. The existing WS55 guard
checks that the **band selectors** set `none` — and it passed throughout while the device
refused. *A guard that cannot fail on the real defect is the documented trap*, so the new
guard asserts the **descendant** selectors instead.

### The fix, scoped so it cannot reach the list

```css
.sheet.context-card > .sheet-grab-zone *,
.sheet.context-card > .sheet-header * { touch-action: none; }
```

`pointer-events` is untouched — the close button must stay tappable, and this changes only how
the **browser arbitrates a drag**, never whether a tap lands.

### MEASURED after, and the counterweights

| check | result |
|---|---|
| every element sampled across the banner | **`none`** |
| `.card-list` / `.card-row` `touch-action` | **`manipulation`** — still scrollable, WS61 priority 1 |
| programme rows reachable | **41 / 41** |
| close button still closes the card | **yes** |
| banner drag closes radio card | **yes** |
| banner drag closes podcast card | **yes** |
| all five pages, `sheetTop` 76, blocked controls 0, scroll-wins, top-half-closes | **all OK** |

**A "3 rows unreachable" reading appeared and was chased rather than accepted.** It reproduced
*identically with the rule removed*, so it was **not** a regression; at a finer 60px scroll step
**all 41 rows are reachable**. The 150px sampling step was skipping positions. Two of this
repo's recurring lessons in one measurement.

### DEPLOY RECORD — CSS `57529901`, commits `511211c` / `f5c2a3f` / `5b3fbe1`

| # | check | result |
|---|---|---|
| 1 | suite green, count **up** | **PASS** — 568 → **569** |
| 2 | whole diff read | **PASS** — `styles.css` (+45, one rule) and one test file. **`app.js` UNCHANGED** |
| 3 | driven in a browser, rendered DOM | **PASS** — locally **and re-driven on production** |
| 4 | the stated defect is actually fixed | **MECHANISM FIXED, DEVICE UNVERIFIED** — the before/after is measured, but `touch-action` arbitration is exactly what desktop Chromium does not model |
| 5 | nothing else moved | **PASS** — the list, the rows, `pointer-events` and the close button all unchanged; all five pages re-verified |
| 6 | artifacts contain the change | **PASS** — served `styles.57529901.css`: descendant rule **1**, `.sheet *` blanket **0**, `.card-list` touch-action **0** |
| 7 | propagation | **PASS** — all five asset paths 200; served `index.html` references `styles.57529901.css` |

### Mutations — each guard proved able to go red

| # | mutation | result |
|---|---|---|
| 1 | remove the descendant rule (the defect itself) | red |
| 2 | blanket `.sheet *` — overreach that would stop the list scrolling | red |
| 3 | keep the grab zone, drop the header — half the banner | red |

`styles.css` restored by checksum (`ee55675a…`).

### NOT DONE / NOT PROVEN

- **This is NOT proven to fix it on the iPhone.** `touch-action` arbitration is the one thing
  desktop Chromium does not model, so this is a mechanism-level fix with a measured
  before/after. **The owner's phone is the only instrument that can close it.** Build
  `577d13e` + CSS `57529901`.
- The **layer-drift** report from the previous round is still unreproduced and still unfixed.
  If it persists, a **screenshot taken mid-swipe on the phone** is the measurement that would
  settle it — not another offline guess.
- The podcast-catalogue `size=500` → HTTP 500 bug is still unfixed.

---

## 2026-10-04 (eighth) — WS64: the banner closes at EVERY scroll position (my WS61 rule was the cause)

Owner, 2026-10-04:

> *"not working on the phone the tableu unless the tableu is scrolled all the way up to igår 00:00. if so one can put a finger on the banner and gesture down. if the tableu is scrolled anywhere else the banner doesn't accept gesture down. only the cross. the flaky scroll on the info and cog wheel page we park as observation in the enhancements.md for now. the problem is bigger the further down on the screen one start to close."*

**Reproduced exactly**, dragging the banner on the radio card, driven DOM:

| `scrollTop` | banner drag closes? |
|---|---|
| 0 | **yes** — matches the owner: "has always worked" |
| 300 | **NO** |
| 700 | **NO** |
| 1348 | **NO** |

On the **podcast** card it appeared healthy at every position — only because that list is
shorter than one screen and never leaves `scrollTop 0`. **A fixture that hides the bug**, which
is why the guard is asserted on the long card.

### The cause was WS61's own rule

It read `scrollTop > 0` on the **sheet** — which is the scroll container for the whole card — so
a drag on the **sticky chrome** was judged by whether the **programme list** had been scrolled.

But the banner is `position: sticky` chrome. It is not part of the list, it does not scroll with
it, and there is nothing behind it to scroll. *"Scrolling is priority 1"* was the owner's
instruction about the **list**; applying it to the chrome contradicted *"the top band has ALWAYS
worked"* — and that band is the reliable way **out** of a long list, so breaking it removed the
only easy escape. The owner's *"the problem is bigger the further down on the screen one start"*
is the same fact: the further down the list, the more scroll there is, and the more the veto bit.

### The fix — a drag that starts on the CHROME is always a close

```js
const chromeSelector = '.sheet-grab-zone, .sheet-header';
const onChrome = isEl(e.target) && !!e.target.closest(chromeSelector);
if (s && s.scrollTop > 0 && !onChrome) scrollOwnsIt = true;
else if (startY > closeZoneBottom()) scrollOwnsIt = true;
```

Scoped by **surface**, not by scroll position, because the owner's own measurement is
per-surface. **`.card-day-label` is deliberately excluded**: those are `position: sticky`
*inside* `.card-list`, so they do scroll with it and a drag there is genuinely ambiguous — the
list wins there, as WS61 intended.

### MEASURED after — and the counterweights, all still green

| check | result |
|---|---|
| banner drag closes at `scrollTop` 0 / 300 / 700 / 1348 | **True ×4** |
| drag on a programme ROW while scrolled | **scrolls** (700 → 700, sheet open) |
| drag on a DAY LABEL while scrolled | **scrolls** (sheet open) |
| bottom half still does not close (the zone bound is real) | **True** |
| top half at scroll-top still closes | **True** |
| all 41 programme rows reachable | **41 / 41** |

### A HARNESS BLIND SPOT THIS FOUND

`driveSwipe` always reported the **panel** as `e.target`, so `closest(chromeSelector)` never had
a chrome target and the whole WS61 scroll-priority path was **unreachable from a test** — which
is why a green suite shipped the defect. The harness now accepts a `target`, and `fakePanel`
answers `closest()` so the WS50 tests keep exercising the gesture itself. **A guard cannot
detect a code path the harness cannot reach.**

### DEPLOY RECORD — commit `9a1c4f2` (see git log for the artifact commits)

| # | check | result |
|---|---|---|
| 1 | suite green, count **up** | **PASS** — 569 → **572** |
| 2 | whole diff read | **PASS** — `app.js` (`enableSwipeToClose` only) and the test file |
| 3 | driven in a browser, rendered DOM | **PASS** — locally **and re-driven on production** |
| 4 | the stated defect is actually fixed | **PASS** — the exact four scroll positions the owner named |
| 5 | nothing else moved | **PASS** — list scrolling, day labels, zone bound, close button and all five pages re-verified |
| 6 | artifacts contain the change | **PASS** — served `app.d6578f48.js`: `chromeSelector` **2**, `onChrome` **2**; the whole-sheet bindings retained |
| 7 | propagation | **PASS** — all five asset paths 200; served `index.html` references `app.d6578f48.js` and `styles.57529901.css` |

### Mutations — each guard proved able to go red

| # | mutation | result |
|---|---|---|
| 1 | revert to the WS61 rule (the defect itself) | red on `WS64 … ANY scroll position` **and** the surface guard |
| 2 | treat the day labels as chrome | red on `WS64: the chrome is defined by SURFACE` |
| 3 | `onChrome = true` — close even from a programme row | red on `WS64 … LIST still scrolls` **and** the pre-existing WS61 guard |

`app.js` restored by checksum (`18e2bf55…`).

---

## PARKED OBSERVATION — flaky scroll on the Info and cog-wheel sheets (WS64, 2026-10-04)

Owner: *"the flaky scroll on the info and cog wheel page we park as observation in the
enhancements.md for now."*

**Not investigated and NOT fixed.** Recorded so it is not rediscovered from scratch.

- **Where:** the Info page and the cog-wheel "Info och anpassningar" sheet.
- **Symptom:** the scroll feels unreliable / occasionally does not track the finger.
- **Status:** open observation, no diagnosis. No hypothesis is recorded because none has been
  tested, and an untested guess in a status file is worse than an honest blank.
- **Why it is plausible but unconfirmed:** both sheets put `touch-action: none` on fixed bands
  (`WS55`/`WS63`) and bind the whole sheet to the close gesture (`WS61`). That combination is
  exactly the shape that can make a scroll feel intermittent, **but nothing has been measured**
  on it, so it stays a hypothesis.
- **What would settle it:** a measurement on the device — record `scrollTop` while dragging on
  those two sheets — not another offline guess. Desktop Chromium cannot model iOS scroll
  arbitration, which is why this cannot be closed offline.

### PRODUCTION RE-DRIVE — the owner's exact four scroll positions

| `scrollTop` | banner drag closes? (before → after) |
|---|---|
| 0 | yes → **yes** |
| 300 | **NO** → **yes** |
| 700 | **NO** → **yes** |
| 1348 | **NO** → **yes** |

Counterweights, also on production: drag on a programme row while scrolled **scrolls**
(scrollTop 700 → 700, sheet open); drag on a day label while scrolled **scrolls**; bottom half
still does **not** close; top half at scroll-top still **closes**.

All five pages on production: `sheetTop` **76**, blocked controls **0**, scroll-wins **True**,
top-half-closes **True** — cog, radio card, podcast card, Info, Tests.

## WS66 — 2026-10-05 — search-result rows show WHICH FEED a podcast comes from

**Owner, verbatim:**
> "the most important thing this told me is that we now need to enhancement the
> search results and show the feed name. i was not aware that the api have
> duplicates and triplets, plus sveriges radio. can you add the sources under
> Teknologi for lex as an example?"

**And the correction, which is the load-bearing part of this entry:**
> "if Teknology represents a real category label we should not remove it, just
> add a source label."

### The defect

iTunes returns **FIVE** collections named "Lex Fridman Podcast" for one search.
They differ ONLY in `feedUrl`, `trackCount` and `releaseDate` — name, artwork and
genre are identical — so every row rendered **identically**. The owner had no way
to tell them apart, and neither did the app: it had saved collectionId `6797394108`
(acast.com, dead at #499) instead of `1434243584` (lexfridman.com, at #502).

All three fields were **already in the API response** and already being parsed
one line above `feedUrl`. The information was on the page and not shown. This is a
display fix, not a new request.

### The regression I introduced and caught, in the same hour

My first version set the row's second line to the source string for every row.
That was REPLACE, not ADD, and it destroyed two things:

| what was lost | measured |
|---|---|
| SR podcast descriptions | **371 of 371** rows — *"P4 Jämtland ger dig bevakning där du bor. Du hör lokala nyheter, väder, trafik, sport ..."* became the two words `Sveriges Radio` |
| iTunes genre | **every** iTunes row lost `Teknologi` — the exact label the owner named |

It survived a browser run because that run searched **"lex fridman"**, which
returns no SR rows at all. The SR rows were only inspected afterwards, when the
loss was already in the tree. This is the third time in this repo that a probe
looked at one population and a conclusion was drawn about another.

**The rule now, in code:** `sub` is the **provider's own text** for both
providers. The source is a **separate** line (`.pick-src`). Add, never replace.

### What changed

- `extFeedHost(feedUrl)` — registrable domain, `www.` stripped, two-part suffixes
  joined (`feeds.bbc.co.uk` → `bbc.co.uk`). A feed host is one long unbreakable
  token, hence `overflow-wrap: anywhere`.
- `extDateLabel(ms)` — Swedish short date, year shown **only** when it differs
  from the current one. `senast 28 jul` vs `senast 28 jul 2021` is the difference
  between "this feed is alive" and "this feed is abandoned".
- `mapExtSearchRow` now also returns `feedHost`, `episodeCount`, `latestEpisodeUtc`.
- `.pick-src` — 11.5px, `--text-secondary`, opacity 0.7. Smaller **and** dimmer
  than the description, because the description is content and the source is
  metadata.
- `.pick-meta` — **deleted**. Created and orphaned inside this same change.

### MEASURED (browser, rendered DOM, local build)

```
lex fridman ->  iTunes rows
  sub = Teknologi                                        src = lexfridman.com · 503 avsnitt · senast 17 sep
  sub = Teknologi                                        src = acast.com · 200 avsnitt · senast 28 jul
  sub = Teknologi                                        src = spreaker.com · 503 avsnitt · senast 17 sep
  sub = Teknologi                                        src = spreaker.com · 18 avsnitt · senast 13 jul 2021
nyheter -> SR rows
  sub = P4 Jämtland ger dig bevakning där du bor. Du …   src = Sveriges Radio
  sub = P4 Kalmar ger dig nyheter, väder, trafik, vä…    src = Sveriges Radio
```

The third Lex row is now visibly *alive* and the second visibly *stale* — which
is exactly the choice the owner could not previously make.

**What this does NOT prove:** the iOS list is device-unverified for this change.
Desktop Chromium cannot load SR's DVR stream, and the row layout was read at
390px in a headless window, not on the owner's phone.

### Test count

577 (was 572) — **+5**. Suite green before any deploy.
Mutation-verified. M1–M4 bit immediately. **M5 was a NO-OP**: renaming
`.pick-src` in the stylesheet left the suite green, because nothing covered the
CSS. A guard added, then three further CSS mutations (rename, equal font-size,
dropped `overflow-wrap`) each confirmed red. Checksums restored and re-verified.

### NOT DONE — named, not silent

- **The feed-disambiguation decision is still the owner's.** Showing five feeds
  does not stop the app saving the dead one. Options: **A** auto-pick the freshest
  feed on first save, **B** warn when a saved feed is stale, **C** a switcher in
  the episode list. Recommended **A + B**. **Not implemented.**
- Rows now carry three lines; the list height at 100% zoom on a small iPhone is
  **unmeasured**.
- Not touched, and not asked for: episode list, favourites, player, transport.

### WS66 deploy record — 2026-10-05

Commits: `888d085` (source + tests, 578/578 green before the commit) →
`4bcc90a` (artifacts). Pushed `7947b0f..4bcc90a`.
Live bundle **`app.d7f86fac.js`**, stylesheet **`styles.0da0b5e9.css`**,
SW cache `minradio-0b8cd45a`.

The 7 checks, each reported on its own:

| # | check | result |
|---|---|---|
| 1 | suite green AND test count went **up** | **PASS** — 572 → 578 |
| 2 | read the whole diff; nothing outside scope moved | **PASS** — 4 source files, +467/−5 |
| 3 | driven in the built-in browser, asserting on the **rendered DOM** | **PASS** |
| 4 | the stated defect actually fixed, against the owner's words | **PASS** |
| 5 | nothing else moved | **PASS** — 6 neighbours spot-checked, 0 changed |
| 6 | the build produced the artifacts it should | **PASS** |
| 7 | the **hashed** bundle really contains the change | **PASS** — `extFeedHost`=2, `src !== sub`=1, `pick-src`=2, all in the *served* files |

**Propagation was observed, and it is worth recording how it looked.** The first
HTTP round returned `app.d7f86fac.js` **404** while `index.html` still pointed at
`app.d6578f48.js` — i.e. the site was serving the *previous* build cleanly. That
is not a failed deploy and not a broken push: `origin/main` was confirmed at
`4bcc90a`, `git ls-tree origin/main` listed both new artifacts, and both served
**200** from the raw host. A later round returned **200** across the board with
`index.html → app.d7f86fac.js` and SW cache `minradio-0b8cd45a`, and the driven
browser read the new bundle live. So: **propagating, then propagated.**

Production, driven on `https://danielomazarino.github.io/Min-SR-radio/`:
```
LIVE bundle: app.d7f86fac.js
lex fridman ->  sub=Teknologi | src=lexfridman.com · 503 avsnitt · senast 17 sep
                sub=Teknologi | src=acast.com · 200 avsnitt · senast 28 jul
                sub=Teknologi | src=spreaker.com · 503 avsnitt · senast 17 sep
nyheter ->      sub=P4 Jämtland ger dig bevakning där du… | src=Sveriges Radio
                sub=P4 Kalmar ger dig nyheter, väder, traf… | src=Sveriges Radio
```

**What deploying establishes:** the right code is *served*. It says nothing
about how it *behaves*. The owner must confirm on the iPhone, and should check
the build id under NYHETER matches `d7f86fac` — if it does not, they are looking
at old code and any report would be about the wrong build.

**Not deployed, not asked for:** the A/B/C feed-disambiguation decision.

## WS66b — 2026-10-05 — the source line, second pass, and a DEPLOY-CHECK DEFECT

**Owner, on the shipped WS66 build:**
> "the number of episodes can go and the word senast. put the date in italic"

Two instructions with one root. The line read as a **sentence** —
`lexfridman.com · 503 avsnitt · senast 17 sep` — where it should read as an
**identity**: a host, and a moment. The count and the word are what made it a
sentence. `503 avsnitt` is a number the owner has no way to interpret and no
reason to compare; `senast` was my label, not theirs.

**The date STAYS.** It is the only thing separating a live feed from an abandoned
one, which is the entire reason the line exists.

### Why the date had to become an element

"Put the date in italic" is impossible on the WS66 line: it was one joined
string, and **a style cannot be applied to a substring of a string**. So the date
is now its own `<em>`, the host stays a plain text node, and the separator moved
to `::before` with `font-style: normal` so the two styles do not bleed into each
other. If the host were italic too, "put the date in italic" would have had no
visible effect at all.

`episodeCount` is still **mapped** and still **tested** — the owner removed it
from the screen, not from the data.

### MEASURED — production, 390px, rendered DOM and computed styles

```
Lex Fridman Podcast   sub=Teknologi
  src=lexfridman.com   em=17 sep      emItalic=italic  hostItalic=normal  rowW=335 overflow=false
Lex Fridman Podcast   sub=Teknologi
  src=acast.com        em=28 jul      emItalic=italic  hostItalic=normal  rowW=335 overflow=false
Lex Fridman Podcast   sub=Teknologi
  src=spreaker.com     em=17 sep      emItalic=italic  hostItalic=normal  rowW=335 overflow=false
… | 5 minute podcast summaries
  src=spreaker.com     em=13 jul 2021 emItalic=italic  hostItalic=normal  rowW=335 overflow=false
SR: Nyheter P4 Jämtland  sub=P4 Jämtland ger dig bevakning där du bor…  src=Sveriges Radio  em=null
```

Accessibility tree confirms the structure independently of CSS:
`text: lexfridman.com` + `emphasis: · 17 sep`. No overflow; row width 335 of 390.
**Does NOT prove:** the iPhone rendering, or anything about playback.

### The deploy-check defect — the more important finding

**The owner reported the build as `00e19a1`. That was correct and I was wrong
to tell them to look for `d7f86fac`.** `d7f86fac` is the *file* name; the build id
is a different thing, and the served bundle contained `APP_BUILD = '00e19a1'`.

**Cause: I built BEFORE committing the source.** `resolveBuildId()` reads
`git log -1 --format=%h -- app.js`, so with `app.js` uncommitted it saw the
*previous* commit and injected that. The design is right — artifact-only commits
must not move the id — but it requires the source commit to exist first, and
AGENTS.md §8 says *commit BEFORE building*. I inverted the order.

**What this invalidated.** Deploy check 7 verified the change was in the hashed
bundle. True. But it never verified that the **on-screen id matched the commit**
— a different property, and the only one that lets the owner tell builds apart.
A green deploy was unverifiable to the person it was for. **Check 7 is now two
checks**, and this deploy verified the second: `bygg 2600f83` read from the live
"Om Min Radio" sheet, matching the source commit exactly.

**I also broke §8 during diagnosis.** Running `npm run build` to investigate
rewrote tracked artifacts and deleted the committed `app.d7f86fac.js`. Backed up
first, confirmed no uncommitted source work was at risk, restored, verified by
checksum — but the build should not have been run at all.

### Test count

581 (was 578) — **+3**. Two guards restated as **SUPERSEDED**, not weakened:
they previously *required* the count and the word "senast", and now assert their
**absence** plus the stronger structural property (date as an `<em>`, not a
substring). The reasons are recorded in the tests.

Mutation-verified **7/7**: drop the italic, italicise the host, drop the
separator, italicise the separator, fold the date back into the string, restore
the count, reduce the line to the host alone. Checksums restored and re-verified.

### Two harness problems worth recording

- Headless Edge ignores `--window-size`; the 390px viewport had to come from
  `Emulation.setDeviceMetricsOverride`. Every earlier "390px" reading in this
  session was in fact **492px**, and one row-overflow conclusion drawn at 492px
  would not have held at 390. It did hold here, but it was unverified when first
  measured.
- `public/` is a stale copy of the site; **Pages serves the repo root**. Driving
  `public/` would have tested the wrong files.

### NOT DONE

- **The feed-disambiguation decision is still open** and still the owner's:
  **A** auto-pick the freshest feed on first save, **B** warn when a saved feed is
  stale, **C** a switcher. Recommended **A + B**. The display fix above makes the
  choice *possible*; it does not make it.
- Not touched: episode list, favourites, player, transport.

## WS67 — 2026-10-05 — "Podcastuppdatering", the news ring, and "bygg" removed

**Three owner requests in one pass, plus one pre-deploy adjustment.**

> "an icon on the same row as poddar with the flash fluent icon in the darken green
>  used for the cog wheel and info icon but without the lighter green circle, and
>  horizontally on the same center alignment as the cog wheel. when clicked on it
>  opens a card where the latest updated podcast in the favorites list is shown on
>  top followed by the ones rest that where updated in the last week. if no update
>  in the last week for a favorite, show the last update date there is on the
>  selected stream. this would serve the purpose of seeing that feeds are serving
>  with the latest podcasts in a good way, and give a quick overview of if any
>  podcast has stopped broadcasting."

> "of course also make sure that the podcasts start to play when clicked on in the
>  new card"

> "take away the word bygg and just keep the build number too in the same work"

> "also add before deployment a small adjustment of the news titels positions so
>  that the border lines left and the top position are shown"

### The card

`sortFavouritesByFreshness(rows, nowMs)` is **pure** — no fetching, and `nowMs`
is passed in rather than read from a clock — so the ordering rule is **driven** in
the tests, not asserted as source text. Three states, worded differently on
screen, because they are three different facts:

| state | wording | why it must be separate |
|---|---|---|
| updated within 7 days | *date* · uppdaterad denna vecka | the normal case |
| older than 7 days | *date* · ingen nytt i veckan | **still listed** — spotting a stopped feed is the entire purpose |
| could not be read | datum okänt | a network blip must never read as a dead feed |

Dropping the stale rows would produce a tidy card and defeat the stated purpose.

**SR asks page 1 AND page 2.** MEASURED on the live API: `episodes/index` returns
an **empty page 1** for many SR programmes. Asking only page 1 would report a busy
daily show as silent — the exact false negative this card exists to catch.

**A probe of mine returned all zeros at first, and the wrong reason.** I used
`api.sr.se/v2` instead of `api.sr.se/api/v2`. A wrong base looks exactly like a
catalogue of dead feeds; per §6 I enumerated before concluding anything.

The card delegates to `openPodcastCard`, which is what makes "it plays" true for
**both** providers rather than a promise made only for the one that was tested.

### The news ring

MEASURED at 390px with `.news-item.playing` forced: the first item sat at
**gapLeft 0 / gapTop 0** inside `.news-scroller`, whose `overflow-y: auto` makes
it a scroll container that clips anything drawn outside its padding box. The ring
is an **outset** `box-shadow: 0 0 0 2px`, so exactly the left and top 2px were
cut. The right already had 2px and the bottom was never reported — which is what
identifies this as clipping rather than a misplaced border.

Fix: 3px padding. `max-height` gains the matching **+6px**, or the list would
quietly show fewer than the four rows it is explicitly sized for.
**After: gapLeft 3, gapTop 3, still 4 visible rows.**

### Three blind spots found by mutation — all APPLIED while the suite stayed green

| mutation | why the suite was blind | fix |
|---|---|---|
| `FRESH_WINDOW_MS` → 30 days | the guard **injected** the constant, so it tested its own value | read the constant out of `app.js`, then drive the rule with it |
| `row.onclick` renamed away | the regex also matched a **comment** | assert on `stripComments` output, where a call cannot hide in prose |
| `parseSrDate` removed | the mutation hit **all three** call sites in `app.js`; an unrelated passing guard masked it | target the occurrence **inside this function**, and assert the iTunes branch does *not* use it |

A test that supplies the value it is meant to be checking is not a test. All three
re-proven red.

### MEASURED — production, 390px

```
button: 44x44, color rgb(0, 80, 78), background rgba(0,0,0,0)
         centre 730 == tab centre 730        <- aligned structurally, not by offset
card:    Podcastuppdatering / 2 favoriter
  Nyheter P4 Jämtland   1 okt  · uppdaterad denna vecka   italic, is-newest
  Lex Fridman Podcast    17 sep · ingen nytt i veckan      italic
news:    gapLeft 3, gapTop 3, 4 visible rows
build:   a97b4f1  (matches source commit a97b4f1)
play:    row -> episode card -> #502 playing, 0:02 / 223:50
```

**NOT verified — the SR audio path.** SR `.m4a` files abort in headless Chromium
(`net::ERR_ABORTED` on `lyssna-cdn.sr.se`). A **control run through the
pre-existing home-icon path aborted identically**, so this is a headless limit and
not a WS67 defect — but it does mean SR playback from the new card is
**code-proven and iTunes-played**, never device-played.

### Test count

594 (was 581) — **+13**. Two guards restated **SUPERSEDED** with reasons kept:
`bygg` removed (now asserted *absent*, which is stronger), and the WS54 card count
(now asserts every card routes through `openContextCard` instead of pinning "3").

### NOT DONE

- The **feed-disambiguation** decision remains the owner's: **A** auto-pick the
  freshest feed, **B** warn when a saved feed is stale, **C** a switcher.
  Recommended **A + B**. This card makes the stale feed *visible*; it does not
  choose for you.
- The freshness card probes on open only — no background refresh, no badge count.
- Not touched: episode list, favourites, player, transport.

## WS70 — 2026-10-06 — news autoplay toggle: a loop icon beside NYHETER

**Owner brief:** one icon-only toggle beside the NYHETER header. Loop icon =
autoplay of the news clips; loop-off = the existing manual behaviour. No other
visible change. Persisted, default manual.

### Design — one field, one writer, and the existing player does the work

The sequence is a **module-level snapshot** (`newsAutoplayQueue`), built ONCE
when a news clip starts in autoplay mode, from the list as it stood at that
moment. A later feed refresh re-renders the rows but never rewrites an active
queue — that is the "stable snapshot" requirement, and it is also the reason the
queue is NOT stored on the track object: `playTrack()` builds a fresh track per
play, and a queue that travelled with it would be rebuilt on every advance.

**One writer.** `newsAutoplayQueue` is written by exactly one function
(`startNewsSequence`) and cleared by exactly one function
(`clearNewsSequence`). The `ended` handler reads it. No other site touches it —
the same discipline that closed the WS24 cover race.

**The player is reused, not duplicated.** Advancing calls the same
`playNews(next)` the row's own click handler calls, so the sequence rides the
existing `toggleTrack` → `playTrack` path, the existing playing-marks, the
existing news fold. The manual next/forward control stays in sync because it
never needed to know about the queue: it plays whatever is current, and the
queue only decides what becomes current next.

**Stop ends the sequence.** `stopAndClosePlayer()` calls `clearNewsSequence()`.
Stopping must not silently change the saved preference — the preference lives in
localStorage under its own key and stop never writes it.

### The toggle

Placed inside the existing `.news-toggle` header button's row, as a SIBLING of
the header button (not a child — a button inside a button is invalid HTML and
would break the fold toggle's hit target). The header row becomes a flex
container; the fold button keeps `flex: 1` so the chevron stays at the right
edge and the loop icon sits immediately right of the word NYHETER.

Icons are the same inline-SVG Material paths the player buttons already use
(`repeat` / `repeat_off` style), `currentColor`, no new package. Styling mirrors
`.fresh-btn` (44px target, 22px glyph) with the accent colour when active and
`--text-secondary` when not, so the mode is readable without any text.

Accessibility: `aria-pressed` carries the toggle state, the label swaps between
"Spela nyheter i följd: på/av", and the app-wide `button:focus-visible` outline
applies unchanged.

### Behaviour rules, as implemented

| rule | mechanism |
|---|---|
| manual mode = today's behaviour exactly | `playNews` only consults the queue when the preference is on |
| autoplay = selected clip + following clips, in list order | snapshot sliced from the selected index forward |
| limit = the configured news count (4–20) | `loadNewsCount()` read at sequence start; no new setting |
| no wrap | the slice simply ends at the list's end |
| advance only on normal finish | the `ended` listener; `pause`/`error` never advance |
| manual next stays in sync | next/forward play the current track; the queue follows whatever is current |
| stop ends the sequence | `stopAndClosePlayer` clears the queue; the saved preference is untouched |
| toggle off mid-playback | current clip continues; the queue is cleared so nothing starts next |
| new card during playback | the click path rebuilds the sequence from that card under the current mode |
| limit or end reached | the player is left in its normal finished state — no loop, no new UI |
| missing/invalid sources | `playNews` already routes a source-less item to the reader; a failed advance clears the queue and leaves the player as it is |

### NOT DONE / not verified

- **Device behaviour is unverified.** SR `.m4a` clips abort in headless
  Chromium (known limit, control-confirmed in WS67), so the advance-on-`ended`
  path is code-proven and mutation-proven, never observed playing end-to-end.
  The owner's iPhone is the only rig that can settle it.
- The toggle's visual placement is code-proven in the built bundle; the owner
  should confirm it reads correctly beside NYHETER on the iPhone.

---

## 2026-10-09 (WS75) — player cover size, hidden build number, more vertical room

**Status: DEPLOYED.** Source `ce78e3b`, artifacts `5f17407`, live build id
**`ce78e3b`**. Suite **642/642**. Live CSS `styles.9ae982fc.css` (md5
`2989fbef…`), JS `app.7ebaf828.js`.

### The owner's request, and the correction (read this first)

OWNER, 2026-10-08, verbatim:
> "increase the vertical space more on both the base and the extendended player
> for a profesional look. the album covers could get excatly the same pixel
> width and heigt as the channel and podcast icons, and the extended player
> could cover the build number exactly ... keep everything else the same."

OWNER CORRECTION, 2026-10-09, verbatim:
> "it is the album cover icon in the extended player that should be in the size
> of the channels and podcasts ... and the icon in the 'normal player' to be as
> it was."

**WS75 first applied the icon-sized cover to the NORMAL player — the opposite of
the instruction.** The correction moved it to the EXTENDED player. If a future
session reads only the 2026-10-08 quote, it will repeat the mistake: the
icon-sized cover is the **extended** player's, and the **normal** player's cover
stays 44px.

### What is in the code now (all in `styles.css`; no `app.js` change)

| surface | class | size | note |
|---|---|---|---|
| home channel/podcast icons | `.icon-scroller .stream-icon` | `var(--icon)` | the shared source of truth |
| **extended** player cover (programme) | `.expand-img` | `var(--icon)` | 56 → 77px at 390px |
| **extended** player cover (song) | `.expand-img-song` | `var(--icon)` | 72 → 77px at 390px |
| **normal** player cover | `.player-thumb` via `--player-art` | **44px** | unchanged, "as it was" |

- **`--icon`** is defined once on `:root`:
  `calc((min(100vw, 480px) - 82px) / 4)`, with a `@media (max-width: 340px)`
  override `calc((100vw - 66px) / 4)` because `.content`'s inline padding drops
  20 → 12px there. Both the home icons and the extended cover read it, so they
  are the same square by construction (verified 0.00px diff at
  320/340/360/375/390/430/768px).
- **Build number hidden while playing:** `body:has(.player.visible) .build-line
  { display: none }`. Scoped, so it reappears at rest. The id is HIDDEN, never
  removed (WS73b). `:has()` is supported on the owner's iOS 15.4+ Safari.
- **Vertical room:** `.player` padding `16/18 → 20/22`; `.player-meta-row` floor
  `30 → 34px`. Padding-block only (the WS68/73/74 discipline).
- **`.player-row` is a flex row** (restored). WS75 briefly made it a 2-column
  grid, which was only needed for the wrong 77px normal cover; the correction
  reverted it.

### Tests

`tests/ws75-player-cover.test.mjs` (new). Guards assert the corrected
arrangement: extended cover reads `--icon`; normal cover is the 44px literal;
the `<=340px` override exists; the build line is hidden only while
`.player.visible`; `.player-row` is flex; the transport gap is untouched. Each
guard was proven red by mutation (extended cover → 56px; normal cover →
`var(--icon)`; row → grid), restored by checksum. The metadata-diag guard was
restored to its original 44px assertion.

### NOT DONE / not verified

- **iPhone rendering is unverified.** All numbers are Chromium measurements of
  the served bundle. The owner should confirm on the iPhone 13: build id
  `ce78e3b`; the **extended** player's cover matches the channel icons; the
  **normal** player's cover is back to its previous size; the build number is
  not visible while playing.
- The extended player's cover is now 77px; the panel's own height grows with it.
  Not measured against a very long programme title on the device.

---

## 2026-10-09 (WS76) — a thin green ring on the ±15 s buttons, and a balanced gap

**Status: DEPLOYED.** Source `ff3a0d6`, artifacts `6f501c6`, live build id
**`ff3a0d6`**. Suite **647/647**. Live CSS `styles.130e96cf.css` (md5
`feac811a…`), JS `app.8367ab1a.js`.

### The owner's request, verbatim

OWNER, 2026-10-09:
> "on the iphone screen a challenge is that +- 15 seconds button are feeling wise
> to close to the play button. it also looks as they are closer to it than to the
> skip buttons. I'm thinking that we should make a thin round circular marking in
> the same green accent colour as the circular arrows around them and move them
> slightly towards the skip buttons. the whole circles should then be clickable."

Also, the same message: the build id is no longer on the screen but is still
under **Info**, and the owner is content to keep it that way ("for the clean
look"). **No change** — the WS75 `body:has(.player.visible) .build-line {
display: none }` stays, and the id remains in the About/Info overlay.

### Cause of the asymmetry (measured, not guessed)

The transport gap is a flat 12px, but the ±15 s button is **36px wide around a
20px glyph**, so its glyph sat **20px** from the play circle yet **28px** from
the skip glyph. That 8px asymmetry is precisely "closer to play than to the
skips".

### The fix

| change | file | why |
|---|---|---|
| `.dvr-step-btn` draws a **1.5px accent ring** | `styles.css` | an absolutely-positioned **36×36** square pseudo-element with `border-radius: 50%`. A `border` on the 36×44 button would render an **ellipse**, not a circle. Same technique the playing-icon ring uses. |
| the **whole button** is the click target | `styles.css` | the ring is `pointer-events: none` and belongs to the button, so a tap anywhere on the button (circle or padding) activates it — the visible circle reads as the thing you press. |
| a **net-zero margin pair** on each ±15 s button | `styles.css` | inner `−4px` toward play, outer `+4px` toward the skip: the button moves **4px outward** while the row width is **unchanged**. A wider *gap* would move it away from *both* neighbours, which is the opposite of the request. |
| the transport row is tagged `.dvr` on a DVR channel; the two ±15 s buttons get `.dvr-step-back` / `.dvr-step-fwd` | `app.js` | the nudge is **scoped** to the DVR row, so the podcast's 3-button row (no skips) keeps a uniform gap instead of shifting off centre. |

**Measured after (5-button DVR row, 390px):** ±15 s ring → play circle **16px**
(was 20); ±15 s ring → skip glyph **16px** (was 28). Balanced, 4px further from
play, row width unchanged at 236px.

### Tests

`tests/ws76-transport-ring.test.mjs` (new, +5). Guards assert the circle is
square (so `border-radius: 50%` is a circle, not an ellipse), the ring is a thin
accent border that is not its own hit target, the nudge is an equal-and-opposite
(net-zero) margin pair pointing the right way, the `.dvr` class is added only on
a DVR channel, and the base gap / button widths are unchanged. Each proven red by
mutation (drop the ring; flip the nudge signs; drop the `.dvr` class; make the
ring an ellipse).

### NOT DONE / not verified

- **iPhone rendering is unverified.** All numbers are Chromium measurements. The
  owner should confirm build `ff3a0d6` on the iPhone 13: a thin green ring on
  both ±15 s buttons, sitting evenly between play and the skip buttons.
- **The nudge is not observable in headless Chromium**, because `isDvr` is false
  without a real DVR stream, so the live row never receives `.dvr` there. The
  margins were verified by the CSS arithmetic and by a driven 5-button probe.

---

## 2026-10-09 (WS77) — ±15 s glyph centering, and a sleep-timer watch

**Status: DEPLOYED.** Source `0390736`, artifacts `b5b2942`, live build id
**`0390736`**. Suite **653/653**. Live CSS `styles.11513253.css` (md5
`7752c514…`), JS `app.148fa749.js`.

### The owner's two points, verbatim

OWNER, 2026-10-09:
> "1. on the iphone the circle arrows are not perfectly centered visually in the
>  rings. please look in to it, see attached.
>  2. on the same position as the round cross icon but on the left side of the
>  player i want you to add an icon for a round watch, and add sleep timer
>  functionality that stops the player after 15 minutes, 30 minutes, 1 hour or
>  2 hours if selections are set. the icon design should be the same as for the
>  close button exactly size and colour wise. only difference on the button is
>  that the x should be a round watch."

### 1. The ±15 s glyph centering (measured)

> **⚠ CORRECTED 2026-10-09 by WS79 — this section was WRONG. Read WS79 before
> relying on it.** WS77 asserted the glyph sat ~0.83px low and "fixed" it with
> `translateY(-0.83px)`. **The nudge pushed the glyph the WRONG way and the
> owner reported the misalignment a second time.** The anchor WS77 chose was the
> glyph's **arc circle** (viewBox y=13). The anchor the eye actually uses is the
> ink's **mass centroid**, which measured at **y=12.15** against a ring centre of
> **y=12** — i.e. *already centred*. WS77's nudge moved it to **y=11.30**, 0.70px
> **above** the ring centre. The nudge has been removed. See the WS79 entry at the
> bottom of this file for the measurements and the corrected guard.

The glyph is a 24-unit viewBox drawn in a 20px box. Its **arc** — the C-shape
the eye reads — is centred at viewBox **y=13**, while the ring is centred at
**y=12**, so the visible arrow sat ~1 unit (0.83px) low. Fixed with a transform
on the glyph: `.player .dvr-step-btn svg { transform: translateY(-0.83px) }`.
(The ink *bbox* centre is at y=11 because the arrowhead bar reaches y=1; the eye
follows the arc, not the bbox, which is why the nudge is upward.)

*(The paragraph above is preserved unedited as the record of what WS77 believed.
It is superseded — see the correction banner above.)*

### 2. The sleep-timer watch

- **Button design:** identical to the close button — **32×32**, `background:
  var(--border)`, `color: var(--text)`. Only the glyph differs: a stroke-drawn
  round watch (`<circle>` + hands), not the ✕.
- **Placement:** `$player`'s header row's **LEFT**, mirroring the close on the
  right. It is a child of `.player-header` but **absolutely positioned**, so the
  width-only `.player-header-spacer` still holds the artwork column and the text
  does not move. It lands at left 16px — the same left edge as the album artwork
  below. Vertically it is centred on the close button's line via
  `top: calc(50% - 4.5px)` (the header's `padding-bottom: 9px` otherwise pulls a
  plain `top: 50%` 4.5px low — measured).
- **Behaviour:** opens a sheet (`.sleep-sheet`, title **Viloläge**) with
  **15 / 30 / 60 / 120 minuter**. Choosing one arms a `setTimeout` whose expiry
  calls the SAME `stopAndClosePlayer()` the ✕ uses. While armed the button fills
  **accent** and carries `aria-pressed="true"`; the sheet then offers
  "Stäng av viloläget". A manual stop cancels the timer.
- **Test seam:** `window.__srSleepSeconds` overrides the length when a timer is
  ARMED, so the driven test can watch the whole chain without waiting an hour.

### Tests

`tests/ws77-sleep-timer.test.mjs` (new, +6) asserts: the nudge exists and is
upward; the watch is 32px in the close's colours with a circle glyph (and NOT
the ✕); it is an absolute overlay on the header's left AND the spacer still
holds the column; `SLEEP_OPTIONS` is exactly `[15,30,60,120]`; expiry calls
`stopAndClosePlayer`; a stop clears the timer; the armed state is visible and
driven by live state. Each proven red by mutation. One `metadata-diag` guard was
restated per §7b to allow the single deliberate absolute overlay while keeping
the header's flex alignment guarded.

### NOT DONE / not verified

- **iPhone rendering is unverified.** Build `0390736` on the iPhone 13: confirm
  the ±15 s arrows now sit centred in their rings, the watch button at the left
  matches the close button's look, and the sheet offers the four lengths.
- **The timer was driven on the LIVE site with a 1-second seam** (armed → sheet
  closed → player closed → audio `src` cleared). The real 15/30/60/120-minute
  durations were not waited out; the seam only changes the length.

---

## 2026-10-09 (WS78) — rounded rectangles around the skip icons, and a grabbable ring on the slider thumb

**Status: DEPLOYED** (GitHub Pages propagation confirmed for the commit; live
HTML was still serving the previous bundle at the time of writing — see the last
section). Source `ae123e0`, artifacts `33effe5`. Suite **662/662**. CSS
`styles.3b2f64aa.css` (md5 `923980db…`), JS `app.f751d64e.js`.

### The owner's request, verbatim

OWNER, 2026-10-09:
> "for the skip icons, can you add small rounded rectangulars around them and
>  make them clickable for the rectangular area too? Also add for the slider a
>  ring that is not too big around the current dot in the end and make the ring
>  area as well possible to grab to make it easier for users."

### What changed (CSS only — no `app.js` change)

Three properties, kept separate because each can fail on its own.

**A. A rounded rectangle around each skip glyph.**
`.dvr-program-btn::before` draws a **30×26** box, `border-radius: 9px`, a 1.5px
`var(--accent)` border, centred on the button's own 36×44 box. The radius is
deliberately **under half the short side**, which is what makes it a *rounded
rectangle* rather than a pill or a circle — the same relationship the ±15 s ring
(WS76) uses to be a circle.

**B. "clickable for the rectangular area too".**
Achieved **structurally**, not with a second hit element. The rectangle is a
pseudo-element of the button and is **smaller than the button's own box**, so
every point inside the rectangle is already a point on the button and therefore
already activates it. This is the honest version of the request: if the rectangle
were ever enlarged past the button, the overhang would be pixels that *look*
clickable and are not. A guard exists specifically for that case.

**C. A ring around the slider's dot, and the ring area grabbable.**
The ring is drawn on the **base** `.seek-thumb::before` — 26px, accent,
`pointer-events: none`. Putting it on the base class is what makes it appear on
**both** sliders (the live DVR bar and the podcast episode bar), centred on each
thumb regardless of that thumb box's own size, so the ring-to-dot gap is
identical on each.

On the **DVR** slider the thumb box grows **14 → 26px** — the ring's own size, so
the ring *is* the grab target — with `pointer-events: auto`, while the visible dot
stays 14px, drawn by `::after` exactly as the podcast slider already did. Before
this change the DVR thumb was `pointer-events: none`, so the only way to grab the
live slider was to hit the 4px track. The vertical-swipe disambiguation is
untouched: a vertical gesture that starts on the thumb is still handed to
swipe-to-close.

### Why the ring went on the BASE class

The two sliders already diverged on the thumb: the podcast slider had an
oversized invisible box (32px) with the dot drawn by `::after`, and the DVR
slider had a bare 14px `pointer-events: none` thumb. The owner asked for **one**
ring, visually. Drawing it once on the base class means a future change to the
ring cannot land on one slider and miss the other — the class of "one concept, two
implementations" defect WS27 documents.

### Measured (built page, driven DOM, 390px)

| what | value |
|---|---|
| skip button box | 36 × 44 |
| skip rectangle (`::before`) | 30 × 26, radius 9px, border `rgb(0,80,78)`, `margin -13px 0 0 -15px` |
| ring (`.seek-thumb::before`) | 26 × 26, radius 50%, accent, `pointer-events: none` |
| DVR thumb box | 26 × 26, `pointer-events: auto`, transparent |
| DVR visible dot (`::after`) | ~10.5px, accent — smaller than its box |
| ±15 s ring (unchanged) | 36 × 36, radius 50% |

### Tests

`tests/ws78-skip-rect-and-thumb-ring.test.mjs` (new, +10) asserts **shape, never
pixels**: the rectangle is rounded (`0 < radius < shortSide/2`), accent, centred
by an exact half-margin pair, and **smaller than the button** so the whole of it
is clickable; the ring is square-with-50%-radius, accent, centred, bounded
24–32px ("not too big"), and `pointer-events: none`; the DVR thumb box **covers
the ring** in both dimensions (the promise "the ring area is grabbable" is only
true if it does) with a dot smaller than the box; the podcast thumb was not
shrunk; and the transport geometry (gap 12, step 36, skip 36, ±15 s ring a
circle) is unchanged.

**Mutation proof: 19 mutants, all killed, zero NO-OPs** — removing each rule;
enlarging the rect to 44×44; making its radius 50%; de-centring it; making it a
hit target; the ring as a square / 44px / 12px / non-accent; the DVR thumb back to
`pointer-events: none` and to 14px; the dot inset to 0 and non-accent; the
transport gap at 16px; the skip width at 44px; the ±15 s ring as a rectangle; the
podcast thumb at 14px. Each restored to `923980db…`.

### NOT DONE / not verified

- **iPhone rendering and the *feel* of the grab target are unverified.** 26px is
  measurably a target; whether it feels easier on the phone is the owner's call.
- **The touch path was not exercised** — the driven check used a desktop pointer.
- **At the time of writing the live site was still propagating**, serving
  `app.148fa749.js` / `styles.11513253.css`. The owner must confirm the build id
  under NYHETER reads **`ae123e0`** before trusting a device result.

---

## 2026-10-09 (WS79) — the ±15 s arrows were nudged the WRONG way (WS77 correction)

**Status: DEPLOYED.** Source `567e3a5`, artifacts `144829e`, build id **`567e3a5`**.
Suite **662/662**. CSS `styles.41ac3feb.css`, JS `app.7817e4f3.js`.

### The owner's second report, verbatim

OWNER, 2026-10-09 (with a screenshot showing the timer icon present, so the build
was current):
> "check also again the centering for the circular arrows. as you see attached the
>  visual is not centered. the timer icon is there and ste so it is the new
>  version."

The owner was right, and **WS77 caused it.**

### Root cause: WS77 centred the wrong anchor

WS77 reasoned that the glyph's **arc circle** is centred at viewBox y=13 while the
ring is at y=12, and added `translateY(-0.83px)`. That is a statement about a
geometric feature of the path, not about where the **ink** appears to sit.

### The measurement that settles it

Two independent methods on the built page, **identical for both arrows**:

| anchor | value | vs ring centre (y=12) |
|---|---|---|
| ink **bbox** (getBBox) | y 1.025 … 20.975 → centre **11.00** | **0.83px ABOVE** |
| ink **mass centroid** (`isPointInFill` on a 1/20-unit grid, ~36 500 samples) | **12.155** (back) / **12.158** (fwd) | **0.13px BELOW** |
| after WS77's `-0.83px` | **11.30** | **0.70px ABOVE** |

**The bbox is the trap.** Its centre is dragged upward by the arrowhead's thin
bar reaching y=1.3. The eye reads the ink's **mass**, and the mass was *already
centred* — 0.13px is a tenth of a device pixel on the owner's 3× iPhone screen.
WS77's "correction" moved the mass 0.70px **above** the ring centre, which is the
misalignment the owner saw.

### The fix

**No transform.** The button's own `align-items: center` already puts the 20px
glyph box on the 36×44 button's centre, which *is* the ring's centre. The WS77
rule `.player .dvr-step-btn svg { transform: translateY(-0.83px) }` is deleted.

### The test lesson (this is the load-bearing part)

The WS77 guard asserted the **wrong property**: "the glyph *must* carry an upward
nudge". A suite that demands a specific correction cannot notice that the
correction went the wrong way — it stayed green *because* the bug was present.
**This is §2 of AGENTS.md in its purest form: a test that proves the wrong
property is worse than no test, because it makes the defect load-bearing.**

The guard is **restated** (AGENTS.md §7b, SUPERSEDED — the requirement did not
change; the guard did) to assert the property that actually matters: **the glyph
carries no perceptible vertical displacement** (`|translateY| < 0.2px`), with the
measured numbers recorded in the test itself.

**Mutation-proven:** re-adding `-0.83px` → **KILLED**; a `-1.66px` nudge →
**KILLED**; a harmless `translateY(0px)` → correctly **SURVIVES** (the guard
bounds the displacement rather than forbidding the rule, so it cannot go red for
a reason that does not matter). Restored by checksum `5b9f6aa3…`.

### Deploy checks (§15), each reported individually

1. suite green, **662/662** (count unchanged — this is a correction, not a new
   feature; one guard was restated) — **PASS**
2. whole diff read: `styles.css` (−0.83px rule deleted, WS79 comment added) + the
   restated guard only — **PASS**
3. driven in the browser on the built page: `transform: none` on the shipped SVG;
   only one `.dvr-step-btn svg` rule in the stylesheet; build id `567e3a5` —
   **PASS**
4. the reported defect addressed against the owner's own words — **PASS** (device
   confirmation is the owner's)
5. nothing else moved — the ring is still 36×36/50%, the button 36×44, gap 12px —
   **PASS**
6. built bundle grepped: the only `translateY(-0.83px)` in `dist/styles.41ac3feb.css`
   is **inside the explanatory comment**; no rule applies it — **PASS**
7. commit on remote `144829e` → live propagation to be confirmed by the owner —
   see below

### NOT DONE / not verified

- **iPhone rendering is unverified.** The owner must confirm the build id under
  NYHETER reads **`567e3a5`** and that the arrows now look centred. A 0.13px
  centroid residual is not perceptible by measurement, but only the owner's eye
  can settle what the eye sees — and on this exact defect the owner's report has
  now been right twice where offline reasoning was wrong.

### Process note

WS77's entry in this file stated the nudge as settled fact and explained it with
a confident rationale ("the eye follows the arc, not the bbox"). It was wrong,
and the entry has been left in place with a correction banner rather than
rewritten, so the next session can see **how** the wrong reasoning was reached.
The lesson generalises: **when a visual claim can be measured, measure the ink
the user sees, not a geometric feature of the path that is easy to compute.**

---

## 2026-10-09 (WS80) — slider ring smaller + filled; skip glyph accent; ±15 s bbox centred; build id only in Info; developer renamed

**Status: DEPLOYED.** Source `773b2e5`, artifacts `3b7b49e`, build id **`773b2e5`**.
Suite **666/666**. CSS `styles.e748a1ad.css` (md5 `9f854b12…`), JS `app.ef8af54f.js`
(md5 `f8143652…`). Live verified byte-identical to `dist`.

### The owner's request, verbatim

OWNER, 2026-10-09:
> "the ring around the slider is a little too big and nees the solid background
>  colour of the player. the circle arrows are still not fully centered, and the
>  skip button icons are a bit high and left adjusted. make a new pass on this
>  and record to the enhancements.md that the build id should not be present
>  under Nyheter anymore as it is not now. it is enough that the build id is
>  visible under Info. Also change under Info from Daniel Omazarino to Danielo
>  Mazarino."

**Note on the built-in-browser limit (§14).** Desktop Chromium cannot load SR's
DVR stream, so `isDvr` is false and the app never builds the five-button row or
the live slider. Every measurement below was therefore taken on the **built page**
with the DVR row and the `.dvr-bar` slider **injected using the app's own CSS
classes** — the element geometry is real, the transport is simulated. The
five-button numbers were consequently **unverifiable in this rig** (see §3), which
is flagged rather than glossed.

---

### 1. The slider ring — 26 → 22px, and FILLED with `var(--surface)`

Two of the owner's words map to two separate changes, and they are worth keeping
separate:

- **"a little too big"** → a SIZE step, 26 → 22px. Not a redesign: 22px still
  clears the 14px dot by 4px on the radius and is still a comfortable grab target,
  but it stops reading as a target ring drawn around the slider. It also keeps the
  slider ring the **smallest** of the app's mark-out shapes (`.dvr-step-btn` 36px,
  `.dvr-program-btn::before` 30 × 26px).
- **"needs the solid background colour of the player"** → `background: var(--surface)`.
  `--surface` **is** the player's background (`.player { background: var(--surface) }`).
  With the fill the 4px track no longer shows **through** the ring — which is
  exactly what made the hollow version read as a window rather than a handle.

The DVR thumb box follows 26 → 22px, so the ring remains the grab target, and
`::after`'s inset goes 6 → 4px so the **visible dot stays exactly 14px**. Growing
the hit area must not grow the visible thumb.

**Measured on the built page (desktop light theme):** ring `22 × 22`, radius `50%`,
border `rgb(0,80,78)` (= accent), `background rgb(255,255,255)` (= `--surface`
`#ffffff` = the player's own background, confirmed by reading
`getComputedStyle(player).backgroundColor`), `pointer-events: none`. DVR thumb box
`22 × 22`, `pointer-events: auto`. Visible dot `10.49px` painted.

---

### 2. The ±15 s arrows (THIRD owner report) — the ink **bbox** is the anchor

This is the third pass, so the history matters and all three attempts are
recorded here rather than only the last.

| attempt | anchor chosen | offset | outcome |
|---|---|---|---|
| **WS77** | the path's **arc circle** (viewBox y=13 vs ring y=12) | `translateY(-0.83px)` **up** | owner reported it again |
| **WS79** | the ink's **mass centroid** (measured 12.15 vs ring centre 12.00) | **none** | owner reported it a **third** time |
| **WS80** | the ink's **bounding edge** vs the ring's edge | `translateY(+0.83px)` **down** | shipped |

**MEASURED on the built page** (`getBoundingClientRect` of the ink path vs the
ring's own rect; the glyph is a 24-unit viewBox drawn in a 20px box, so 1 unit =
0.833px). Identical for both arrows:

```
ink bbox in viewBox units    y 15.4 .. 35.4
clearance to the ring        top 8.83px   bottom 10.50px   ->  1.67px UNEQUAL
after translateY(+0.83px)    top 9.66px   bottom  9.67px   ->  0.01px  (concentric)
```

**The lesson, and it is the third distinct one from this single arrow.** WS79 was
*right about the centroid* and still wrong about what the owner sees: an arrow's
bounding edge is compared against the ring by the eye, and a 1.67px inequality in
that comparison is visible even when the mass is perfectly centred. Each pass
measured a real quantity and picked a different one to call "the centre". When a
visual claim can be measured, the question is not *"is it centred?"* but **"centred
by which anchor, and is that the anchor the eye uses?"**

---

### 3. The skip icons — measured first; the geometry was NOT the defect

OWNER: *"the skip button icons are a bit high and left adjusted."*

**MEASURED FIRST, and the measurement contradicts the report's cause.** The ink's
bbox clearance inside the 30 × 26 rectangle is **already symmetric**:

```
left 9.5px   right  9.5px      top 7.5px   bottom 7.5px
mass centroid offset from the rect centre:  0.51px
```

So "high and left" was **not** a geometry error. What actually differed:

| property | before | after |
|---|---|---|
| glyph colour | `rgb(110,110,115)` = `--text-secondary` | `var(--accent)` = `rgb(0,80,78)` |
| glyph size | **22px** (inherited from `.player-btn svg`) | **20px** (explicit) |

**A grey glyph inside an accent rectangle reads as sitting wrong inside it** — the
box is the only thing marking the shape and the glyph did not answer to it. And
WS78 explicitly asked these icons to *match* the ±15 s pair, which draws its glyph
in `var(--accent)`; the colour was the skipped half of that match, and the size
disagreed by 2px because the skip buttons never overrode the inherited 22px.

**This is the §3 "one rule, two implementations" pattern in its visual form**, and
the honest conclusion is that the owner's *description* ("high and left") named a
cause that the measurement did not support — while the underlying complaint (the
icons look wrong against their boxes) was entirely correct.

**⚠ What is NOT verified here.** I could not measure the *five-button* clearance
asymmetry on the built page, because the DVR row does not exist in this rig and my
own injected buttons had no `.dvr` class on the parent, so the ±15 s buttons did
not carry their WS76 margins. The following is therefore arithmetic, **not**
observation: with the real `.player-controls.dvr` margins each mark-out shape moves
2px toward its skip button, so the rectangle-to-circle clearance would fall from
13px to 11px while the opposite side (circle-to-play) would rise from 12px to 14px.
If the owner still perceives a horizontal offset, **that** is the measurement to
take, on the device.

---

### 4. The build id — one surface only

OWNER: *"the build id should not be present under Nyheter anymore as it is not
now. it is enough that the build id is visible under Info."*

- The paragraph `app.js` built with `class: 'build-line'` (appended to `$main`,
  which placed it directly under NYHETER) is **deleted outright** — not hidden, not
  moved.
- The `.build-line` CSS block **and** the WS75 rule
  `body:has(.player.visible) .build-line { display: none }` are removed with it.
  The WS75 hide existed *only* because the line sat under the player's bottom edge;
  with no element there is nothing to hide, and a rule matching nothing is a trap
  for the next reader.
- `APP_BUILD` is **unchanged** and still reaches the gated diagnostics snapshot
  (`push('APP_BUILD', d.appBuild)`). It is rendered in **exactly one** place now.
- **This SUPERSEDES** WS10's placement, WS11 Part B's move into `.topbar` (which
  centred the cog, because `space-between` with three children), and WS12 Part A's
  move back. The owner has retired the question.

**MEASURED, built page:** `document.querySelector('.build-line')` → **null**;
the id does not appear anywhere in the home screen's text. Info renders
`773b2e5 · Utvecklad av Danielo Mazarino`.

⚠ **A whole test file was nearly lost here, and the failure mode is worth
recording.** `metadata-diag.test.mjs` sliced app.js with
`region("$main.appendChild(el('p', {", ...)` **at module load**. `region()` throws
on a missing start marker, so the moment the element was removed the entire file
failed to load: **27 tests lost, reported as `not ok 1` for the file, with the
dependency-guard suite silently absent.** That is why the affected file's count
dropped 663 → 528. Both stale regions were removed with an explanatory note. **A
`region()` call whose anchor can be deleted is a landmine under the whole file.**

---

### 5. Developer name

`"Daniel Omazarino"` → `"Danielo Mazarino"`, corrected at the single source
(`app.js` `APP_DEVELOPER`, which the About overlay interpolates) **and** in
`README.md`, so the two cannot drift.

---

### Tests: 663 → 666

**Four guards RESTATED per AGENTS.md §7b**, each naming what the earlier claim was:

| guard | earlier claim | now |
|---|---|---|
| WS77 item 1 | "the glyph **must** carry an upward nudge" | the displacement is DOWNWARD and cancels the measured 1.67px bbox imbalance |
| WS78 ring | ring is **≥ 24px** | size band `> 14` and `< 26`, and it must be **filled** with `--surface` |
| WS10 Part B | the id **is** appended under NYHETER | the home-screen line is **gone**; About is the only surface |
| WS75 C2 | `body:has(.player.visible) .build-line` hides it | no `.build-line` may exist at all |

Three new WS80 guards added: the skip glyph is accent (and its reference, the ±15 s
glyph, still is); the skip glyph is the same size as the ±15 s glyph; the ±15 s
displacement is downward and equal to half the measured imbalance.

**Mutation proof: 15 mutants, ALL KILLED, zero survived, zero NO-OPs** — glyph back
to grey; glyph size remove d (inherits 22px); glyph 24px; nudge removed; nudge
flipped upward; nudge overshoot 2.5px; ring back to 26px; ring fill removed; ring
13px; build line re-added; build-line CSS re-added; WS75 hide re-added; developer
reverted in `app.js`; developer reverted in `README.md`; build id double-rendered.
All files restored by checksum (`9f854b12…`, `8bc80302…`, `c052c524…`).

---

### NOT DONE / not verified

- **iPhone rendering is unverified.** The owner must confirm the build id reads
  **`773b2e5`** under Info, that the slider ring now looks right, that the arrows
  look centred, and that the skip icons look right in their boxes.
- **The five-button horizontal clearance was not observed** (desktop cannot render
  the DVR row); the 13px → 11px arithmetic in §3 is a prediction, not a measurement.
- **Dark theme was not exercised.** The ring fill is `var(--surface)`, so it tracks
  the theme by construction, but only the light theme was rendered.

---

## 2026-10-09 (WS81) — slider dot drift fixed, ±15 s gaps and arrow-mark sizes equalised

**Status: DEPLOYED.** Source `b3d2edf`, artifacts `65223ed`, build id **`b3d2edf`**.
Suite **669/669**. CSS `styles.a1cf7359.css`, JS `app.cf7aa9cf.js`.

### The owner's instruction, verbatim

OWNER, 2026-10-09:
> "in the 773B2e5 it doesn't look perfect, so fix 1, 2 and 3 test -> build -> push
>  to deploy in one pass"

"The three" are the three items from the WS80 observation report, in the order the
owner ranked them there.

---

### 1. The slider dot drifted to the right of the fill — the one real defect

**MEASURED** (driving the app's own paint code, not an estimate):

| position | fill ends at | dot centre at | drift |
|---|---|---|---|
| 0 % | 0 | 0 | 0 |
| 25 % | 99 | 102.5 | **+3.5px** |
| 50 % | 198 | 205 | **+7.0px** |
| 75 % | 297 | 307.5 | **+10.5px** |
| 85 % (the owner's screenshot) | 336.6 | 348.5 | **+11.9px** |
| 100 % (live edge) | 396 | 410 | **+14.0px** |

The drift was exactly **`position × 14px`** — worst at the live edge, which is
precisely when the `−30 min` offset badge is on screen and the dot is furthest
from where the fill says you are.

**CAUSE — one position, two references** (AGENTS.md §3):

- the **track** (`.seek-bar::before`, `left: 0; right: 0`) and the **thumb**
  (`position: absolute`) resolve against the bar's **padding box**;
- the **fill** was the only **normal-flow** child, so `width: f%` resolved against
  the **content box** — which `.dvr-bar { padding-right: 14px }` (BUG B) shrinks
  by exactly 14px.

**FIX:** `.seek-fill` becomes `position: absolute; left: 0; top: 50%;
transform: translateY(-50%)`, so it shares the track's box **by construction**.
`padding-right: 14px` is left **untouched**, so BUG B's guarantee ("the thumb
cannot reach the LIVE label zone") is unchanged.

**Verified on the built page at 390px: drift 0.00 at every position, including
f = 1.**

**A first attempt was rejected, and why.** The initial fix moved the 14px reserve
from `padding-right` to a negative `margin-right`. It did remove the drift, but it
also shifted the **track** 14px right of the content box and under the LIVE pill —
trading one defect for another. A second attempt computed a track/content width
ratio in JS; a mutation check showed that a **hardcoded** ratio would have passed
the guard silently (§5), so it was abandoned. Making the boxes agree removes the
arithmetic entirely.

---

### 2. The ±15 s ink gaps were unequal

**MEASURED** at 390px with the real `.dvr` row:

| gap | before | after |
|---|---|---|
| skip ↔ ±15 s | 32.33px | 36.33px |
| ±15 s ↔ play | 43.33px | 39.33px |

**CAUSE:** WS76's `-4px / +4px` margin pair. WS76's requirement was "balance the
±15 s gap" — but it balanced the **button boxes** (which already had a uniform
12px flex gap) rather than the **ink**, and the ±15 s button is 36px wide around a
20px glyph. A box-level balance cannot produce an ink-level balance when the two
neighbours have different ink widths.

**FIX:** the margins are now `0px`. The pre-existing uniform 12px flex gap then
produces **equal ink gaps** (36.33 / 39.33 / 39.33 / 36.33 — symmetric), and the
row's total width is unchanged.

---

### 3. The four arrow marks were three different sizes

| element | before | after |
|---|---|---|
| skip mark | **30 × 26** rounded rect | **36 × 36** rounded rect |
| ±15 s mark | **36** circle | **36** circle |
| play mark | **44** circle | **44** circle (unchanged, deliberately) |

All four arrow marks are now pixel-identical frames with identical 20px glyphs.
`border-radius` stays `9px`, so the skip mark is still a **rounded rectangle**
(9 is well under half the 36px side) — the shape language that distinguishes skip
from step is preserved; only the size is unified. 36 × 36 still fits inside the
36 × 44 button, so WS78's "every point inside the rectangle is clickable" property
holds.

**The play button stays 44px.** It is the primary action and deliberately the
largest thing in the row; shrinking it is a different change and was not
requested. It is now the **one** deliberate exception rather than one of three
arbitrary sizes.

---

### Tests: 666 → 669 (2 restated, 3 added)

- **fixpass BUG B** — restated in intent (the reserve survives unchanged) **and
  hardened**, because a mutation survived and showed why: its raw-text regex was
  satisfied by the **WS81 comment in `styles.css` that quotes
  `padding-right: 14px`** even after the real rule became `0px`. It now asserts
  against **comment-stripped** CSS. **This is the WS43b anchor trap and AGENTS.md
  §2 in one**: a test that matches prose instead of a rule reports green while the
  property is gone.
- **ws76 nudge guard** — restated: the required margins are now `0px`; net-zero is
  still asserted so the row cannot shift.
- **3 new WS81 guards** — the fill is positioned (not in flow); all four arrow
  marks are 36 × 36; the play button stays 44.

**Mutation proof: 7 mutants, ALL KILLED, zero survived, zero NO-OPs** — fill back
to in-flow (the original defect); skip rect back to 30 × 26; rect 36 wide but 26
tall; rect radius 18px (a pill, shape lost); play button shrunk to 36 (over-
equalised); the ±15 s nudge re-introduced; BUG B's `padding-right` removed.
Files restored by checksum (`02a45818…`, `8bc80302…`).

---

### Deploy verification — the seven checks, each run separately

| # | Check | Result |
|---|---|---|
| 1 | Suite green **and the count went up** | **PASS** — 669/669, up from 666 |
| 2 | Whole diff read, every changed file named | **PASS** — `styles.css` + 3 test files. **`app.js` did not change** (not in the diff at all) |
| 3 | Driven in the browser, asserted on the **rendered DOM** | **PASS** — drift, ink gaps and all four mark sizes read back from live layout at 390px |
| 4 | The stated defect actually fixed, against the owner's own words | **PASS** — dot at the fill's end; arrows evenly spaced; marks one family |
| 5 | Nothing else moved | **PASS** — BUG B `padding-right: 14px` intact, play width 44, flex gap 12, ring 22 |
| 6 | The **built** bundle contains the change | **PASS** — grepped `dist/styles.a1cf7359.css`, not the source |
| 7 | Commit on the remote; assets serve; live == dist | **PASS** — see evidence below |

**Evidence for check 7, re-measured after the deploy settled:**

- `git log -1 --format='%h' -- app.js styles.css` → `b3d2edf`, and live
  `app.cf7aa9cf.js` reports `APP_BUILD = 'b3d2edf'` — **the served id matches the
  commit that produced it.**
- Live `styles.a1cf7359.css`: **HTTP 200, 150 563 bytes, md5
  `02a458187f77877b0ed69d8ac623e6de` — byte-identical to `dist/`.**
- The live CSS was read back and contains all three fixes, with BUG B's
  `padding-right: 14px` still present.
- `index.html` and `sw.js` both reference `app.cf7aa9cf.js` / `styles.a1cf7359.css`
  and nothing else.

**What this establishes, and what it does not.** The checks prove the right code is
**served**. They say nothing about how it **behaves** — that is still the owner's
iPhone (see NOT verified).

### Post-deploy housekeeping

`bb09101` — deleted `app.ef8af54f.js` and `styles.e748a1ad.css`, the two bundles
superseded by this build. Neither was referenced by `index.html` or `sw.js`
(checked before deleting), so both were dead weight; the build had left their
deletions unstaged. Live was re-verified healthy after this push.

---

### NOT verified

- **iPhone rendering.** The owner must confirm the build id reads **`b3d2edf`**
  under Info, and that the slider dot now sits at the fill's end, the arrows are
  evenly spaced, and the four marks look like one family.
- **The drag itself was not exercised on a touch device** — the drift was measured
  by driving the paint maths and reading layout, which is what the defect was about,
  but the *feel* of dragging the corrected slider is untested.
- **Dark theme** was what the owner's screenshots used; the fix is
  position/geometry, so it is theme-independent, but only dark was rendered.

### A note on the process

Item 1 is the fourth consecutive pass on this control across WS77–WS81, and the
pattern is worth recording: **each pass measured a real quantity and then
interpreted it as "the centre" or "the position" without asking against which
reference the user's eye was comparing.** WS77 centred the arc circle, WS79 the
mass centroid, WS80 the bounding edge, WS81 the *reference box*. Three of the four
were genuinely wrong. When a defect keeps surviving fixes, the productive question
is not "is this value right?" but **"what is being compared to what?"**

---

## 2026-11-19 (WS91–WS92) — combined news feed and "Flashar" label

**Owner request:** change the settings spelling from "Nyheder" to "Nyheter", and
check whether an "Alla flashar" button can show both sources mixed in time order.
A follow-up request changed the home-screen label to just **"Flashar"**.

**What was found and changed:**

- The literal `Nyheder` did not exist in the app. The actual settings heading was
  `Nyhedskälla`; it is now **`Nyhetskälla`**.
- `NEWS_FEEDS` gained a third option, key `alla`, which fetches both Ekot
  (program 83) and Radiosporten (program 179). Its label was first `Alla flashar`
  and is now **`Flashar`** after the owner's follow-up.
- `fetchNewsFlashes()` fetches the configured sources in parallel, parses both
  with the existing Atom parser, sorts all items by `publishDateUtc`, and returns
  the newest `count` items. A single failed source no longer blanks the combined
  list; the working source still renders. If every source fails, the existing
  boot error path still applies.
- Single-source behaviour and the default (`ekot`) are unchanged. No CSS changed.

**Commits:** `cd94986` + `5400e00` (combined feed and spelling), then `76f3213` +
`20192d8` (label rename and build artifacts).

**Verified:**

- Full suite: **729/729 pass**, up from 726. The focused news suite was 62/62
  before the label rename and 26/26 after it.
- Driven browser check on the built app: the settings sheet rendered
  `Nyhetskälla` with `Nyheter`, `Sport`, and `Flashar`; after saving, the home
  section showed a mixed list with both `Ekot` and `Radiosporten` items in
  publish-time order.
- Deploy: live `index.html` served `app.87c5cea0.js`; the served bundle contained
  `label: 'Flashar'` and was byte-identical to the local artifact. The service
  worker referenced the same bundle and cache `minradio-20d4fa3c`.

**Not verified:** the owner's iPhone. The deploy checks prove the right code is
served, not how it behaves on the device. The build id to check is **`76f3213`**.
