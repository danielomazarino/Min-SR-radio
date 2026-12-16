# Min Radio for Garmin (Forerunner 965)

A small Connect IQ **audio content provider** app, in the same family as the
PlayRun watch app: it appears in the watch's **Media Player as a music source**
and downloads the latest episode of the podcasts in your Min Radio **Garmin
queue**. No Min Radio account and no Min Radio server are involved.

## How it works

1. In the Min Radio app, the Garmin watch icon on a podcast card (SR or
   external) adds the podcast to a persistent **Garmin-kö** (localStorage,
   up to 12 podcasts). The queue card can also add podcasts by searching all
   SR podcasts + iTunes podcasts, and rows are removed by swiping left (or
   with the trash button).
2. **Skicka till klockan** in the queue card resolves each external podcast's
   latest episode, then publishes the queue as **one tab-separated line** to a
   random ntfy.sh topic (no account). On success the local queue is cleared.
   Payload format (version `v1`):

   ```
   v1 <TAB> sr <TAB> <programId> <TAB> ... <TAB> it <TAB> itunes:<id> <TAB> <episodeId> <TAB> <title> <TAB> <programName> <TAB> <audioUrl> <TAB> <mp3|m4a>
   ```

   Only public podcast IDs, titles and audio URLs are sent. The topic is
   random and the same string lives in `app.js` (`GARMIN_RELAY_TOPIC`) and
   `source/Constants.mc` (`QUEUE_TOPIC`).
3. On the watch, open **Media Player → Min Radio**. The sync configuration
   view says "Queue from the Min Radio app — Press Back to sync". `SyncDelegate`
   fetches `https://ntfy.sh/<topic>/raw?poll=1&since=all` as `text/plain`,
   takes the latest line, and downloads the latest episode of each entry:
   - **SR** entries: `https://api.sr.se/api/v2/episodes/index?programid=<id>&size=1&format=json`;
   - **external** entries: the direct audio URL + title/programme sent by the
     phone (the watch cannot accept Apple's `text/javascript` JSON as `application/json`).
4. Downloads use Garmin's audio content response type (`mediaEncoding` MP3 or
   M4A), set title/artist metadata, keep the latest episode per podcast and
   remove episodes for podcasts no longer in the queue.
5. In the playback configuration view, choose a downloaded episode (or **Play
   all**); the media player plays it with play/pause, ±15 s and next/previous.

ntfy.sh caches messages for about 12 hours, so start the watch sync the same
day you press Skicka till klockan. If the watch syncs when no message is
cached, it reports "No queue sent from Min Radio".

## Files

- `manifest.xml` — audio-content-provider app, product `fr965`, permission
  `Communications`.
- `monkey.jungle` — Connect IQ project file.
- `source/MinRadioApp.mc` — app entry and delegates.
- `source/SyncDelegate.mc` — reads the relay queue and downloads episodes.
- `source/ContentDelegate.mc`, `source/ContentIterator.mc` — serve downloaded
  episodes to the watch media player.
- `source/ConfigureSyncView.mc` — sync configuration screen.
- `source/ConfigurePlaybackView.mc` — choose an episode to play.
- `source/Store.mc` — persistent object-store helpers (downloads, playlist).
- `source/Constants.mc` — relay host, queue topic and SR episodes API.
- `resources/` — app name, launcher/provider icon.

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
- **Multiple episodes per podcast** — each sync keeps the latest episode per
  queued podcast.
- **Album artwork** from the podcast feed is not set on the watch player yet
  (title and programme name are).
- **Not run on a physical Forerunner 965 yet** — the code compiles for the
  device profile; the real watch sync (relay fetch + Wi-Fi/Bluetooth download)
  must be checked on the owner's watch after installing a build.
