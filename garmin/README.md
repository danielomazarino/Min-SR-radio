# Min Radio for Garmin (modern Connect IQ models)

A small Connect IQ **audio content provider** app, in the same family as the
PlayRun watch app: it appears in the watch's **Media Player as a music source**
and mirrors the **episode playlist** built in the Min Radio app. No Min Radio
account and no Min Radio server are involved.

**Version 1.13.2** starts a separate beta with app ID
`a6d6bf8208aa455685727ca835136fc8`. The beta export uses SDK 9.3.1 and the
37 profiles in beta-devices.txt, including Forerunner 965. The full source
manifest retains all 61 targets. The old 1.9 and 1.10 packages belong to
a different app and signing key.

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

   New phone builds publish duration metadata as a separate message on the
   existing topic immediately before the v3 playlist. Older watches continue
   to read the last v3 message. The watch accepts durations only when the
   metadata keys match the following playlist and keeps saved durations if
   metadata is missing. Where durations are absent, the phone attempts a
   bounded lookup from the episode provider before publishing.

   The current watch provider is named **Min Radio watch**, to distinguish
   it from older installations named **Min Radio**.

   The watch Settings menu offers **Hide completed**. It hides finished
   episodes on the watch while retaining their downloaded audio and leaving
   the phone playlist unchanged. Turn it off to show them again. Full
   removal is still performed from the phone playlist.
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
     A specific selection takes precedence over the last played episode.
     The player reads each saved position on selection and Next/Previous.
     Pause, stop and skip save the position Garmin reports. Zero at a
     checkpoint resets the bookmark. Completion, deletion and replacement
     clear it. Garmin's played notification is requested at 10 seconds.
     An abrupt shutdown may lose progress after the last event.
   - **Settings** — **Skip interval** (15/30/45/60 s). The forward and back
     icons and native skip durations use the same interval.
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
4. Use the existing beta signing key. Keep it outside the repository and
   retain an encrypted offline backup. From the repository root with the
   SDK bin directory on PATH and the beta devices installed, run
   `garmin/build-beta.sh /secure/path/developer_key.der MinRadio-beta.iq`.
   The script checks the public key fingerprint before compiling.

## GitHub Actions

Create the **garmin-beta** environment under repository Settings → Environments.
Restrict deployment to the main branch and require the owner to approve runs.
Add an environment secret named `GARMIN_DEVELOPER_KEY_BASE64` containing the
single-line base64 encoding of the original beta DER file. Base64 is sensitive.
Never expose it in logs. The key cannot be downloaded from GitHub later.

Set a separate strong download password in the environment secret
`GARMIN_BETA_PASSWORD`. Save that password in your password manager.

Once the workflow is on main, use Actions → Garmin private beta → Run workflow
on main. Review the commit before approving. The job downloads a checksum-pinned
Garmin SDK and device profiles from a pinned granbike-face-builder commit.
Download the MinRadio-beta artifact. Unzip the outer archive, then open
MinRadio-beta.zip with 7-Zip and your download password to extract the .iq.
Only the AES-encrypted archive is uploaded to this public repository.

## Publishing / installing on the watch

For the first upload, create a **new beta** on the Garmin developer dashboard
at https://apps.garmin.com/en-US/developer/upload. Choose beta distribution
before submitting, keep the test link private and install via Connect IQ.
Use the same beta listing, application ID and signing key for later updates.

## Not included

- **Live radio** — Connect IQ's audio content provider model is download-then-
  play; SR live channels are not part of this app.
- **Device testing:** build **1.8.0** was synced and played on a physical
  Forerunner 965, with playback and artwork confirmed by the owner. Version
  **1.9.0** adds the newer UI/metadata fixes and the wider modern-model package.
  The owner installed **1.13.2** on a Forerunner 965 and reported that playlist
  progress works after sending episodes from the updated phone app. An initially
  full bar was reported while audio was playing; a subsequent test after
  pausing worked. The cause of the initial full bar was not established, so
  playback and progress while the menu is open still merit device testing.

## Forerunner 965 test

1. Install the new 1.13.2 beta through Connect IQ and sync the watch.
2. Pause a few minutes into episode A, resume, skip back and pause again.
   Reopen A and compare its position with the last pause.
3. Switch to B, then back to A. Check both bookmarks. Restart at zero,
   pause and reopen. Check that completing an episode clears its position.
4. Try 15, 30, 45 and 60 seconds in Settings. Check both icon numbers
   and actual jumps away from track boundaries. Check the hardware
   play/pause key, a headphone disconnect and a watch restart.
