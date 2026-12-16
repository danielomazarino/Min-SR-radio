# Min Radio for Garmin (Forerunner 965)

A small Connect IQ **audio content provider** app, in the same family as the
PlayRun watch app: it appears in the watch's **Media Player as a music source**
and downloads the latest episode of the Sveriges Radio podcasts you choose.
No Min Radio account, no backend and no podcast proxy are involved — the watch
talks directly to Sveriges Radio's public API and audio files.

## How it works

1. On the watch, open **Media Player → Min Radio**. The app asks Garmin Connect
   to open the Min Radio Garmin page on the phone (`garmin.html` in this repo)
   through `Communications.makeOAuthRequest`.
2. On the phone page, pick up to 12 SR podcasts and tap **Skicka till klockan**.
   The page redirects to `http://localhost?sync=<comma-separated programme ids>`;
   Garmin Connect catches that redirect and hands the value back to the watch.
3. In the watch's sync flow, `SyncDelegate` asks
   `https://api.sr.se/api/v2/episodes/index?programid=<id>&size=1&format=json`
   for the latest episode of each chosen podcast, downloads its MP3/M4A as a
   Garmin **audio content** response, sets the title/artist metadata and keeps
   the latest episode per podcast on the watch (older ones are removed).
4. In playback configuration, choose a downloaded episode (or **Play all**);
   the native media player plays it and the watch controls handle play/pause,
   skip ±15 s and next/previous.

The page and the watch only share two values, defined in
`source/Constants.mc` and used by `garmin.html`:

- page URL: `https://danielomazarino.github.io/Min-SR-radio/garmin.html`
- result: `http://localhost?sync=<ids>`, parameter `sync`

## Files

- `manifest.xml` — audio-content-provider app, product `fr965`,
  permission `Communications` (the only permission PlayRun's app requests too).
- `monkey.jungle` — Connect IQ project file.
- `source/MinRadioApp.mc` — app entry, OAuth callback, content/sync delegates.
- `source/SyncDelegate.mc` — downloads the latest episode of each selected
  podcast from Sveriges Radio (`Communications.SyncDelegate`).
- `source/ContentDelegate.mc`, `source/ContentIterator.mc` — serve downloaded
  episodes to the watch media player, with metadata.
- `source/ConfigureSyncView.mc` — the sync configuration view that starts the
  phone web flow.
- `source/ConfigurePlaybackView.mc` — choose an episode to play.
- `source/Store.mc` — persistent object-store helpers (selection, downloads).
- `source/Constants.mc` — the page URL, result URL and sync parameter.
- `resources/` — app name, launcher/provider icon.

## Building

Requires the Garmin Connect IQ SDK Manager (a free Garmin account is needed
in SDK Manager to download the SDK and the Forerunner 965 device library) and
Java 21. Create a developer key once:

```bash
openssl genrsa -out developer_key.pem 4096
openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt
```

Then, from this `garmin/` folder, with the SDK `bin/` on `PATH`:

```bash
monkeyc -f monkey.jungle -d fr965 -o MinRadio.prg -y developer_key.der
```

The app was compiled cleanly against Connect IQ SDK 9.3.1 for `fr965` with
`project.typecheck = 1`.

## Installing / publishing

- **Publishing to the Connect IQ Store** needs a Garmin developer account
  (the owner plans to create one; the manifest already has a fixed app id,
  `3669a707175909a9c71e8deedfa72036`). Upload the built PRG with the store
  listing and screenshots.
- **Personal sideloading** of a PRG is up to Garmin's current Connect IQ
  install rules; the Connect IQ Store route is the one to use for the phone to
  receive updates reliably.

## Not included

- **Live radio.** Connect IQ's audio content provider model is download-then-
  play; live SR channels are not part of this app.
- **Multiple episodes per podcast.** Each sync keeps the latest episode of
  each chosen podcast; choosing how many episodes to keep is a later addition.
- **Album artwork** from the podcast feed is not set on the watch player yet
  (title and programme name are).
- It was **not run on the physical Forerunner 965 yet** — the code compiles for
  the device profile, but Garmin Connect's web-view flow and a real Wi-Fi /
  Bluetooth download need the owner's watch once the build is installed.
