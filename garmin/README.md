# Min Radio for Garmin (modern Connect IQ models)

A small Connect IQ **audio content provider** app, in the same family as the
PlayRun watch app: it appears in the watch's **Media Player as a music source**
and mirrors the **episode playlist** built in the Min Radio app. No Min Radio
account and no Min Radio server are involved.

**Built package in this repository:** [MinRadio-1.10.0.iq](MinRadio-1.10.0.iq).
It is compiled with Connect IQ SDK 9.3.1 for the modern Garmin models that
support the Audio Content Provider API (API level 5.0–6.0). Forerunner 965 is
the device-verified model; the same source is compile-tested across the other
modern audio-provider models.

## How it works

1. In the Min Radio app, open a podcast episode's information card and tap the
   Garmin watch icon. Tapping it adds **that selected episode** to the
   persistent **Garmin-kö** playlist (localStorage, up to 12 episodes) and
   opens the queue card. The watch icon is on the episode card, not on every
   podcast episode row.
2. The queue card lists the selected episodes. Rows are removed by swiping left
   or with the trash button, with an undo. **Skicka till klockan** re-publishes
   the current queue.
3. Every addition and deletion saves the playlist and **immediately publishes
   the whole playlist as one tab-separated snapshot line (`v3`)** to a random
   public ntfy topic on ntfy.envs.net (no account). The playlist is never cleared by a send: it is
   the source of truth. **Skicka till klockan** re-publishes the current
   snapshot; opening the app also publishes the current snapshot (including an
   empty `v3`), so a removed or old snapshot does not linger on the relay.
   Payload format:

   ```
   v3 <TAB> <kind> <TAB> <episodeId> <TAB> <title> <TAB> <podcastName> <TAB> <audioUrl> <TAB> <artworkUrl|-> <TAB> <mp3|m4a> ...
   ```

   `<kind>` is `sr` or `it` (external iTunes). Every selected episode carries
   its own direct audio URL, so the watch never looks up "the latest episode"
   of a show. An empty playlist is just `v3`. Only public episode IDs, titles,
   podcast names, audio URLs and cover image URLs are sent. The topic is random and the same
   string lives in `app.js` (`GARMIN_RELAY_TOPIC`) and `source/Constants.mc`
   (`QUEUE_TOPIC`).
4. On the watch, connect to Wi-Fi and open Min Radio (Music Controls → Music
   Providers → Min Radio, or the Min Radio music app). The top-level menu has
   **Playlist**, **Settings** and **Sync**. Choose **Sync** to pull the current
   playlist from the phone (pressing **Back** on the sync configuration screen
   also starts sync; **START** remains a fallback from the empty screen).
   Confirm the sync prompt. `SyncDelegate` fetches
   `https://ntfy.envs.net/<topic>/raw?poll=1&since=all` as `text/plain`, takes
   the latest line and mirrors the playlist:
   - downloads each selected episode directly from its `audioUrl` using
     Garmin's audio content response type (`mediaEncoding` MP3 or M4A); the
     download reports byte progress and accepts Garmin's `-400` response when
     it still carries a valid ContentRef;
   - writes the queued episode title and podcast name onto the cached content
     before the player reads it, so external podcasts without ID3 tags show
     the same name and artist as SR episodes;
   - downloads each episode's cover image (scaled to 100×100) and shows it with
     that episode in the player (`Media.setAlbumArt`), falling back to the
     system placeholder when there is no cover;
   - skips an episode that is already downloaded;
   - deletes cached episodes whose keys are no longer in the playlist, and
     removes everything when the snapshot is an empty `v3`.
5. The watch keeps the playlist order in `queueOrder`. In the playback
   configuration view the top-level menu is rebuilt every time it is shown, so
   the episode count is current after returning from a sync. It has three
   entries:
   - **Playlist** — the downloaded episodes (with their saved cover art) plus
     **Play all**. Choosing any episode starts the whole downloaded playlist
     from that episode, so next/previous skip between all downloaded episodes.
     The chosen content-ref id is passed to `Media.startPlayback(ref)` and
     selected by `getContentDelegate(args)`; the iterator returns the cached
     `Media.Content` directly for a fresh start. If that episode has a saved
     playback position, only the first track is returned as
     `Media.ActiveContent` with that start position so playback resumes where
     it was paused. Pause, stop, skip, periodic playback notifications and
     completion keep per-episode positions in `Application.Storage`; a saved
     position therefore survives a watch shutdown or battery loss. Completing
     an episode clears its position, and deleting/replacing a download clears
     its old position too.
   - **Settings** — **Skip interval** (15/30/45/60 s). Choosing a value updates
     the Settings row immediately and applies the new ± skip interval to the
     native player. Version 1.9 uses Garmin's built-in skip controls (the
     built-in graphic still shows 30 s; the actual jump uses the chosen
     interval) while the custom icon replacement is isolated.
   - **Sync** — starts a playlist sync directly.

   The first playback control is **Next episode**, so the watch's lower-left
   media hotkey skips to the next episode; **Previous**, **Skip forward** and
   **Skip backward** are in the player's control menu, and play/pause is
   Garmin's native hardware control. The app applies the episode's saved cover
   when the player requests the item and again on start/resume.

   Pause/resume and interruptions (headphone/phone/activity) are handled by
   Garmin's native media player; the app does not pause, stop or seek playback
   itself.

The Min Radio app publishes the current playlist on app open and on every
change, but **Garmin decides when the watch syncs** (the web page cannot wake
the watch remotely). Open Media Player → Min Radio on the watch and sync to
pull the latest playlist. The public ntfy relay caches the latest messages for about 12
hours; opening the Min Radio app or pressing Skicka till klockan refreshes the
snapshot.

## Files

- `manifest.xml` — audio-content-provider app for the modern audio-provider
  models, minimum API level `4.2.4`, permission `Communications`.
- `monkey.jungle` — Connect IQ project file.
- `source/MinRadioApp.mc` — app entry and delegates.
- `source/SyncDelegate.mc` — reads the relay playlist and mirrors episode
  downloads.
- `source/ContentDelegate.mc`, `source/ContentIterator.mc` — serve downloaded
  episodes to the watch media player in playlist order, with string-normalised
  ref IDs and a cached-audio fallback for older sync entries.
- `source/ConfigureSyncView.mc` — sync configuration screen.
- `source/ConfigurePlaybackView.mc` — refreshed Playlist / Settings / Sync menu and its delegates.
- `source/Store.mc` — persistent object-store helpers (downloads, queue order,
  selected playback track).
- `source/Constants.mc` — relay host and queue topic.
- `resources/` — app name and the Min Radio PWA logo (65×65, the Forerunner 965 launcher-icon size) used as both the launcher icon and the audio-provider icon.

## Creating a Garmin developer account and installing the SDK Manager

1. Go to **https://developer.garmin.com/connect-iq/sdk/** and download **Connect
   IQ SDK Manager** for your OS (macOS `.dmg`, Windows `.zip`, Linux `.zip`).
   The Linux download is `connectiq-sdk-manager-linux.zip`.
2. Install/run SDK Manager and sign in. You can create a Garmin account from
   the sign-in screen (the same account works at
   `https://apps.garmin.com/en-US/developer/upload` — Garmin uses SSO for
   Connect IQ developers).
3. In SDK Manager: accept the license, download a Connect IQ SDK (the app was
   compiled against **9.3.1**), and download the device libraries for the
   modern models you want to build for (Devices tab).
4. Generate your personal developer key once (never commit it):

   ```bash
   openssl genrsa -out developer_key.pem 4096
   openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt
   ```

5. From this `garmin/` folder, with the SDK `bin/` on `PATH`:

   ```bash
   # one device, e.g. Forerunner 965
   monkeyc -f monkey.jungle -d fr965 -o MinRadio.prg -y developer_key.der

   # the multi-model .iq package checked into this repository
   monkeyc -e -r -f monkey.jungle -o MinRadio-1.10.0.iq -y developer_key.der
   ```

   The source here compiles cleanly against SDK 9.3.1 with
   `project.typecheck = 1` for the modern audio-provider models.

## Publishing / installing on the watch

1. Sign in at **https://apps.garmin.com/en-US/developer/upload** (Garmin
   developer account), open the existing Min Radio beta app and upload the new
   `.iq` build as version **1.10.0** (the built file is
   [MinRadio-1.10.0.iq](MinRadio-1.10.0.iq)). Garmin validates the binary, then
   asks for the description, screenshots and privacy details. The manifest
   carries the fixed app id (`a37031ddc99046db93fac17f794fcd12`).
2. While approval is pending the developer can download the app on their own
   watch; after approval it appears in the Connect IQ Store.
3. The alternative — installing an unsigned/local build via USB — is limited on
   modern watches; the store upload is the reliable route and needs the
   developer account.

## Not included

- **Live radio** — Connect IQ's audio content provider model is download-then-
  play; SR live channels are not part of this app.
- **Device testing:** build **1.8.0** was synced and played on a physical
  Forerunner 965, with playback and artwork confirmed by the owner. Version
  **1.9.0** adds the newer UI/metadata fixes and the wider modern-model package.
  Version **1.10.0** adds persistent per-episode resume positions; it is
  compile-tested for the supported modern models and still needs the owner's
  check on the Forerunner 965 after installing build 1.10.0.
