# Min Radio for Garmin (Forerunner 965)

A small Connect IQ **audio content provider** app, in the same family as the
PlayRun watch app: it appears in the watch's **Media Player as a music source**
and mirrors the **episode playlist** built in the Min Radio app. No Min Radio
account and no Min Radio server are involved.

## How it works

1. In the Min Radio app, every podcast episode row (SR and external iTunes) has
   a Garmin watch icon beside the bookmark and info icons; the episode info
   card carries the same icon. Tapping it adds **that selected episode** to the
   persistent **Garmin-kö** playlist (localStorage, up to 12 episodes) and
   opens the playlist card.
2. The playlist card searches all SR podcasts and external iTunes podcasts.
   Tapping a result opens that podcast's episode list so you can choose an
   episode. Rows are removed by swiping left or with the trash button, with an
   undo.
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
   Providers → Min Radio, or the Min Radio music app). On the empty "No episodes
   yet" screen press **START** to start sync; on the "Playlist from the Min Radio
   app — Press Back to sync" screen press **Back**. Confirm the sync prompt.
   `SyncDelegate` fetches `https://ntfy.envs.net/<topic>/raw?poll=1&since=all` as
   `text/plain`, takes the latest line and mirrors the playlist:
   - downloads each selected episode directly from its `audioUrl` using
     Garmin's audio content response type (`mediaEncoding` MP3 or M4A);
   - sets title/artist metadata;
   - downloads each episode's cover image (scaled to 100×100) and shows it with
     that episode in the player (`Media.setAlbumArt`), falling back to the
     system placeholder when there is no cover;
   - skips an episode that is already downloaded;
   - deletes cached episodes whose keys are no longer in the playlist, and
     removes everything when the snapshot is an empty `v3`.
5. The watch keeps the playlist order in `queueOrder`; in the playback
   configuration view you can choose a downloaded episode (or **Play all**).
   Choosing any episode starts the whole downloaded playlist from that episode,
   so next/previous skip between all downloaded episodes. The menu also has
   **Skip interval** (15/30/45/60 s), which changes both the ± skip action and
   its icon. Pause/resume and interruptions (headphone/phone/activity) are
   handled by Garmin's native media player; the app does not pause, stop or
   seek playback itself, and only updates the episode's cover when a track
   starts.

The Min Radio app publishes the current playlist on app open and on every
change, but **Garmin decides when the watch syncs** (the web page cannot wake
the watch remotely). Open Media Player → Min Radio on the watch and sync to
pull the latest playlist. The public ntfy relay caches the latest messages for about 12
hours; opening the Min Radio app or pressing Skicka till klockan refreshes the
snapshot.

## Files

- `manifest.xml` — audio-content-provider app, product `fr965`, permission
  `Communications`.
- `monkey.jungle` — Connect IQ project file.
- `source/MinRadioApp.mc` — app entry and delegates.
- `source/SyncDelegate.mc` — reads the relay playlist and mirrors episode
  downloads.
- `source/ContentDelegate.mc`, `source/ContentIterator.mc` — serve downloaded
  episodes to the watch media player in playlist order.
- `source/ConfigureSyncView.mc` — sync configuration screen.
- `source/ConfigurePlaybackView.mc` — choose an episode to play.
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
   compiled against **9.3.1**), and download the **Forerunner 965** device
   library (Devices tab). SDK Manager needs the device library to compile for
   `fr965`.
4. Generate your personal developer key once (never commit it):

   ```bash
   openssl genrsa -out developer_key.pem 4096
   openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt
   ```

5. From this `garmin/` folder, with the SDK `bin/` on `PATH`:

   ```bash
   monkeyc -f monkey.jungle -d fr965 -o MinRadio.prg -y developer_key.der
   ```

   The source here compiled cleanly against SDK 9.3.1 with
   `project.typecheck = 1` for `fr965`.

## Publishing / installing on the watch

1. Sign in at **https://apps.garmin.com/en-US/developer/upload** (Garmin
   developer account) and choose **Submit an App**. Upload the `.prg`/`.iq`
   build; Garmin validates the binary, then asks for the description,
   screenshots and privacy details. The manifest already carries a fixed app
   id (`3669a707175909a9c71e8deedfa72036`).
2. While approval is pending the developer can download the app on their own
   watch; after approval it appears in the Connect IQ Store.
3. The alternative — installing an unsigned/local build via USB — is limited on
   modern watches; the store upload is the reliable route and needs the
   developer account.

## Not included

- **Live radio** — Connect IQ's audio content provider model is download-then-
  play; SR live channels are not part of this app.
- **Device testing:** earlier beta builds have been synced and played on a
  physical Forerunner 965. The newest artwork, playlist-skip and configurable
  skip-interval changes still need to be checked on the watch after installing
  the next build.
