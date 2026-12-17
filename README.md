# Min Radio — personlig Sveriges Radio-PWA

En liten, personlig radiostartskärm byggd på Sveriges Radios öppna data. Installerbar som app på iPhone och Android. **Helt statisk** — ingen server behövs, distribueras på GitHub Pages eller vilken statisk värd som helst.

- **Version:** 1.5.0

  `package.json` är den enda versionskällan. Appen visar ingen fast versionssträng; i stället visar **Om Min Radio** en **build-id** — kortformen av den senaste commit som rörde `app.js` eller `styles.css` — så att man alltid kan se vilken kod telefonen kör.

- **Utvecklare:** Danielo Mazarino
- **Status:** Personlig app, ej affilierad med Sveriges Radio
- **Språk:** Svenska och engelska (EN/SV-knappen i inställningarna)

## Hemskärmen

![Min Radio — hemskärmen](screenshots/home.png)

*Exempel på hemskärmen med favoritkanaler, favoritpoddar och de senaste nyhetsflasharna.*

---

## Funktioner

### Hemskärm

| Område | Beskrivning |
|---|---|
| **Kanaler** | Dina favoritkanaler som logotypikoner i en vågrät rad: Sveriges Radios kanaler, Bauer-stationerna (Mix Megapol, Rockklassiker, NRJ, Radio Nostalgi) och internationella (BBC World Service, FIP, NPR News). Tryck = spela/stoppa. Långtryck = öppna kanalkortet med tablå och låtlista. |
| **Poddar** | Dina favoritpoddar som omslagsikoner: SR-program och externa poddar via Apples iTunes-sökning. Tryck = spela senaste avsnittet. Långtryck = öppna poddkortet med alla avsnitt och sparade avsnitt. |
| **Flashar / Nyheter** | Senaste nyhetsflasharna, nyaste först. Välj en eller flera källor: Ekot, Radiosporten, Kulturnytt och Vetenskapsradion. Tryck = spela flashen; långtryck (eller ⓘ på kortet) = öppna artikelkortet med inledning och länk till Sveriges Radio. Upprepa-knappen bredvid rubriken spelar flasharna i följd. Rubriken fälls ihop/ut med ett tryck och hålls ihop under uppspelning. |
| **Vädret** | Temperaturen och platsen visas bredvid appnamnet. Frågar om platsen en gång och följer sedan med när du flyttar på dig. |

Rubrikerna **KANALER** och **PODDAR** kan långtryckas för att flytta ikonerna direkt på hemskärmen. En rund knapp med kugghjul och pilar bredvid rubriken öppnar sorteringskortet, där du också kan söka och lägga till nya kanaler och poddar.

### Spelare
- En spelare längst ned som kan fällas ut och minimeras med svep; ljudet fortsätter när den minimeras.
- **Direktsänd radio med DVR:** spola tillbaka i sändningen (SR:s fönster är cirka 3 timmar), tryckbara tidslinjer, ±15 sekunder, hoppa mellan program (tablå för igår och idag) och en genväg tillbaka till direktsändning.
- **Poddar och inspelade program:** pausa/fortsätt, spola med tidslinjen och ±15 sekunder, uppspelningshastighet 0,8–1,2 och viloläge (15/30/60/120 min).
- **Flashar:** spela, pausa och hoppa mellan flashar i spelaren; repetera en hel lista i följd.
- **Låtlista och låtsökning:** i kanal- och programkort finns låtlistan (igår + idag); varje låt kan sökas på YouTube eller Spotify.
- **Bild i fullskärm:** tryck på omslaget i spelaren.
- **Låsskärm och mediasession:** titel, artist, omslag och uppspelningsposition skickas till systemets mediasession (Web Media Session API).
- **Dela:** varje avsnittskort har en delningsknapp (systemets delningsmeny eller kopierad länk) och en knapp som delar en länk som öppnar denna app direkt på avsnittet (`?ep=…`).
- **Fortsätt där du var:** appen minns senaste uppspelningen (och positionen för avsnitt) och erbjuder *Fortsätt* när du öppnar appen igen.
- **Sparade avsnitt:** bokmärk ett avsnitt och hitta det under PODDAR.
- **Stäng spelaren med ✕.**

### Val av favoriter och inställningar (kugghjulet)
- Inställningarna sparas direkt vid tryck — ingen Spara-knapp.
- **Flashar:** välj nyhetskällor (flera samtidigt) och antal 4–20.
- **Välj favoriter:** flikar för Kanaler och Poddar med sökfält; sökningen täcker SR:s kanaler och program, Bauer- och internationella kanaler samt externa poddar.
- **Valda favoriter:** byt ordning med drag eller pilar, ta bort med ✕ eller svep; ångra-toast. Ordningen gäller både här och på hemskärmen.
- **Sidhuvudet:** genvägar för att söka bland favoriter och hoppa till Valda favoriter, samt språkpillret **EN/SV** som byter språk direkt.
- **Tekniskt → Tests:** tidsdiagnostik och mätverktyg; diagnostiken är avstängd som standard.

### Om Min Radio (ⓘ i sidhuvudet)
- Build-id och utvecklare: `<build> · Utvecklad av Danielo Mazarino`.
- **Det här är nytt:** kort med de senaste månadernas nya funktioner.
- Vad appen kan göra, bra att veta, hur långtryck fungerar, en teknisk förklaring och datakällor/villkor.

### Integritet & persistens
- Favoriter, inställningar, sparade avsnitt, positioner, språk och väder sparas lokalt i `localStorage` — inga konton, ingen databas, inga kakor.
- Besök och vad som spelas räknas med **Umami Cloud** — en cookiefri besöksräknare utan personuppgifter: sidvisningar plus vilken kanal, podd eller nyhetskälla som startades (bara namnet, aldrig vem du är). Den laddas från `cloud.umami.is`, räknar bara på `danielomazarino.github.io` och sätter inga kakor; därför behövs ingen samtyckesfråga.
- Valet överlever omstart, uppdatering och appinstallation.
- Skadad eller saknad lagring återställs automatiskt till förstagångsvyn.

### Felhantering
- Alla anrop har tidsgräns (10 s) och vänliga felmeddelanden på valt språk.
- Kanaler, poddar och nyheter laddas oberoende av varandra; ett fel stoppar inte de andra.
- Skelettladdning under laddning; en vakt i `index.html` laddar om sidan med backoff om den hashade modulen inte hinner publiceras efter en deploy.
- Service workern cachar aldrig felaktiga svar; navigering hämtar alltid skalet från nätet först (med cache-fallback offline).

---

## Teknisk arkitektur

Helt statisk vanilla JS/CSS/HTML. Ingen backend och inga byggberoenden (Node ≥ 18 används bara för bygget och testerna).

```
Telefon/dator (PWA, vanilla JS/CSS + små ES-moduler)
   │  fetch direkt till:
   ├─ SR Open API v2 (api.sr.se/api/v2) ... kanaler, program, avsnitt, tablå, låtlistor, rightnow
   ├─ SR RSS/Atom-flöden (Ekot 83, Radiosporten 179, Kulturnytt 478, Vetenskapsradion 406)
   ├─ SR:s webbspelar-API (web-api.sr.se/v1/player/ondemand, /v1/search/article) ... flashljud, arkivljud, låtmetadata
   ├─ SR HLS-strömmar (ljud1-cdn.sr.se/lc/<slug>.m3u8) + hls.js (lazy-laddad från jsDelivr)
   ├─ Bauer-strömmar, BBC World Service, FIP, NPR News
   ├─ Apples iTunes Search API (externa poddar, avsnitt, låtsökning)
   ├─ MusicBrainz / Cover Art Archive (omslag fallback)
   └─ Open-Meteo + BigDataCloud (väder och ort)
   │
   ▼
localStorage (favoriter, ordning, inställningar, språk, sparade avsnitt, positioner, väder)
```

**Ingen backend.** api.sr.se och de andra tjänsterna har CORS öppet, så webbläsaren pratar direkt med dem. Full artikeltext på sverigesradio.se saknar CORS; artikelkortet visar flödets inledning och en länk till SR:s sökning efter originalartikeln.

### Datakällor

| Funktion | Källa |
|---|---|
| Kanaler + logotyper + live-ljud | `GET https://api.sr.se/api/v2/channels` |
| Poddkatalog | `GET https://api.sr.se/api/v2/programs/index?filter=program.haspod&filtervalue=true&size=500` |
| Senaste avsnitt per podd | `GET https://api.sr.se/api/v2/episodes/index?programid=X&size=1` |
| Avsnittsdetaljer | `GET https://api.sr.se/api/v2/episodes/get?id=X` |
| Tablå | `GET https://api.sr.se/api/v2/scheduledepisodes?channelid=X&date=YYYY-MM-DD` |
| Låtlista per kanal | `GET https://api.sr.se/api/v2/playlists/getplaylistbychannelid?id=X` |
| Spelas nu | `GET https://api.sr.se/api/v2/playlists/rightnow?channelid=X` |
| Nyhetsflashar (Atom) | `https://api.sr.se/api/rss/program/{83,179,478,406}?format=145` |
| Flashljud och artikel | `https://web-api.sr.se/v1/search/article`, `https://web-api.sr.se/v1/player/ondemand?id=…&type=article` |
| Låtmetadata för arkivavsnitt | `https://web-api.sr.se/v1/player/ondemand?id=…&type=episode` |
| Externa poddar och avsnitt | `https://itunes.apple.com/search` / `lookup` |
| Omslag (fallback) | MusicBrainz + Cover Art Archive |
| Väder | `https://api.open-meteo.com/v1/forecast` + `https://api.bigdatacloud.net/data/reverse-geocode-client` |

**Ljudkällor i prioritetsordning** (helper `episodeAudioFields`):
1. `listenpodfile.url` — podd-MP3
2. `broadcast.broadcastfiles[0].url` — direkt M4A (t.ex. lokala P4-nyheter)
3. `broadcast.playlist.url` — streammanifest

**Livekanalernas DVR:** SR:s HLS-playlistor har `#EXT-X-PROGRAM-DATE-TIME` och en rullande sökruta på cirka 3 timmar (mätt: 1700 × 6,4 s = 3,02 h). Appen läser playheaden mot den, kompenserar per kanal för kanalens utsändningsfördröjning (härledd ur spellistans kant minus lokal tid; P1, P2, P2 Musik och P4 Göteborg har uppmätt ~30 s förskjutning, P3 inget) och skickar uppspelningspositionen till mediasessionen.

### Katalogstruktur

```
├── index.html              # appskal (header, main, script-vakt, SW-registrering)
├── app.js                  # all logik: data, favoriter, spelare, kort, vyer, i18n-anrop
├── styles.css              # all stil
├── src/
│   ├── favorites.mjs       # favoritlogik (ren, testbar)
│   ├── episode-seek.mjs    # pekhantering för avsnittets tidslinje
│   └── i18n.mjs            # språk (sv/en), månadsnamn, datum- och tidsformat
├── manifest.webmanifest    # relativa sökvägar (fungerar under /repo-namn/)
├── sw.js                   # service worker (relativa sökvägar)
├── icons/                  # appikoner, favicon och P2 Musik-ikonen
├── garmin/                 # Connect IQ-appen för Garmin + byggd MinRadio-1.10.0.iq
├── scripts/
│   ├── build-pages.mjs     # produktionsbuild: hash, build-id, SW-cache, dist + root
│   ├── cdp-eval.mjs        # CDP-klient för Chrome på port 9222 (testrigg)
│   ├── generate-icons.mjs  # ren-JS PNG-ritare (inga beroenden)
│   ├── i18n-inventory.mjs  # kopia-inventering för språkguarden
│   └── normalize-line-endings.mjs
├── tests/                  # node:test-sviter
├── server.js               # valfri lokal förhandsvisningsserver (npm start)
├── package.json            # skript, version (enda versionskällan), node >= 18
├── DESIGN-HLS-DVR.md       # historisk designdokumentation (HLS/DVR, sep 2026)
├── ENHANCEMENTS.md         # historisk logg (t.o.m. WS92, nov 2026)
├── SESSION-HANDOFF.md      # historisk överlämning (sep 2026)
└── AGENTS.md               # stående regler, specifikation och deploy-krav
```

> `AGENTS.md` är den aktuella regelboken. `SESSION-STATUS.md` (lokal, git-ignorerad) loggar det senaste arbetspasset. `ENHANCEMENTS.md`, `DESIGN-HLS-DVR.md`, `SESSION-HANDOFF.md` och `WS*-PROMPT.md` är historiska dokument.

### PWA och service worker
- `manifest.webmanifest`: standalone, porträtt, relativa sökvägar (`./`, `icons/…`) — fungerar både under en repo-underkatalog och på egen domän.
- iOS: `apple-touch-icon`, `viewport-fit=cover`, safe-area CSS, 16 px inputs (hindrar iOS-zoom).
- Service worker: network-first för appskalet med cache-fallback offline; same-origin endast — SR-trafik berörs aldrig. Navigeringar går alltid mot nätet (utan HTTP-cache) så att HTML och hashade filer hör ihop. Svarskoder som inte är 2xx cachas aldrig.
- `index.html` har en vakt som lyssnar på att modulskriptet misslyckas laddas och laddar om sidan med backoff (1–8 s, högst 6 försök; budgeten rensas när appen renderat) — för stunden då GitHub Pages publicerar nya filer över några minuter.
- Bygget behåller den föregående hashade bundlen så att en klient som fortfarande har den gamla HTML:en inte möts av 404.
- Ikoner: genererad PNG-uppsättning (equalizer-streck, inte SR:s logotyp) samt en lokal P2 Musik-ikon (SR publicerar ingen egen sådan).

### Språk
- Standardspråk svenska; EN/SV-knappen i inställningarnas sidhuvud växlar till engelska och tillbaka utan omladdning.
- Datum, relativa ord (`idag`/`igår`, `today`/`yesterday`) och månadsnamn räknas ut för hand i `src/i18n.mjs` — inte med `toLocaleString` — så att stilen blir densamma på alla enheter.
- Alla synliga texter går genom `COPY_EN`-tabellen; en guard-test läser källkoden och fäller om en sträng saknar engelsk översättning eller om en översättning blir oanvänd.

---

## Köra, testa & bygga

```bash
npm test          # node:test-sviten i tests/
npm run build     # syntaxkontroll + scripts/build-pages.mjs → dist/ och root
npm start         # lokal förhandsvisning på http://localhost:3000 (dist/ om byggd, annars root)
```

**Vad `npm run build` gör:**
1. Kör `node --check` på `app.js`, `src/episode-seek.mjs`, `sw.js` och `tests/fixpass.test.mjs`.
2. Kopierar källfiler och ikoner till `dist/`, sätter in build-id (kort git-SHA för senaste commit som rörde `app.js` eller `styles.css`) i `APP_BUILD`.
3. Hashar `app.js` och `styles.css`, skriver om `index.html` och `sw.js` till de hashade namnen, uppdaterar service workerns cache-namn och shell-lista (inkl. lokala moduler).
4. Kopierar `index.html`, `sw.js` och de hashade filerna till repo-roten och behåller en tidigare hash per filtyp.

**GitHub Pages:** Pages publicerar repositoryts **root** från `main` (branch `main`, path `/`). Det finns inget CI-flöde — en push är en deploy. Ordningen är: källkod + tester i en commit, `npm run build`, artefaktcommit, `git push origin main`. Build-id:t som telefonen visar ska matcha källcommittens short-SHA.

Alla referenser i appen är relativa, så den fungerar under vilken basväg som helst.

---

## Garmin-klocka (moderna modeller)

I Min Radio bygger du en **Garmin-spellista** av valda **avsnitt** (inte hela poddar eller "senaste avsnittet"): öppna ett avsnitts informationskort och tryck på klockikonen för att lägga just det avsnittet i spellistan (upp till 12 avsnitt) och öppna kökortet. I kökortet ser du de valda avsnitten; du tar bort ett avsnitt genom att svepa vänster på raden (eller med papperskorgen) med ångra.

Spellistan ligger kvar i telefonens `localStorage`. Varje tillägg och varje borttagning publicerar omedelbart hela spellistan som en `v3`-rad via den anonyma relay-tjänsten ntfy.envs.net (inget konto; avsnittens id, titel, poddnamn, ljudlänk och omslagsbild-URL skickas). **Skicka till klockan** publicerar om samma spellista men rensar den inte. När appen öppnas publiceras den aktuella spellistan igen, även en tom, så att relayen alltid speglar telefonens spellista.

Klockappen i `garmin/` är en Connect IQ-app (Audio Content Provider) för moderna Garmin-klockor med musikappar. Vid synk läser den senaste spellistan från samma ntfy.envs.net-ämne, laddar ner exakt de valda avsnitten direkt från deras ljudlänkar, hämtar omslagen och raderar avsnitt som tagits bort från spellistan. Sedan spelar klockans mediaspelare upp avsnitten i spellistans ordning med avsnittets titel, poddnamn och omslag. Klockan sparar också var du pausade varje avsnitt och återupptar därifrån även efter att klockan stängts av eller batteriet tagit slut. Garmin bestämmer när klockan synkar (öppna mediaspelaren → Min Radio → synka); appen kan inte väcka klockan på avstånd. Appen är byggd med Connect IQ SDK 9.3.1, **verifierad på Forerunner 965** och kompilerad för de moderna Garmin-modeller som stöder Audio Content Provider-API:et. Byggd fil finns i repot: [MinRadio-1.10.0.iq](garmin/MinRadio-1.10.0.iq). Bygg- och publiceringssteg finns i `garmin/README.md`.

## Utveckling & verifiering

**Testerna** (`npm test`, `node --test`) är i huvudsak källkodstester och drivna modultester: de extraherar och kör riktiga funktioner ur `app.js`, läser DOM-strängar och kontrollerar byggets artefakter. De bevisar form och logik; de bevisar inte hur appen ser ut eller beter sig på en telefon. Varje ny fix ska ha ett test som kan bli rött när fixen tas bort.

**Webbläsar-riggen:** en headless Google Chrome på **port 9222** i iPhone-storlek (390×844) kan ladda SR:s HLS/DVR-ström och används för tillståndsfrågor — panelens två halvor, vilken gren som körs, renderad text och attribut. Drive med:

```bash
node scripts/cdp-eval.mjs 'document.querySelector(".section-title")?.textContent'
```

Appen exponerar några felsökningshandtag på `window` för riggen (t.ex. `__srSeekable()`, `__srFoldProbe()`, `__srCardStack()`). Riggen saknar ljudutgång, kan inte låta `currentTime` ticka och kan inte simulera riktiga touchgester.

**Telefonen är referens för:** ljud, riktiga HLS-seeks på iOS, touch, låsskärm och iOS Safari. En fix som rör DVR är inte klar förrän den är provad på enheten. Vilken build som körs ser du i **Om Min Radio** (ⓘ i sidhuvudet): `<build> · Utvecklad av Danielo Mazarino`. Det står **inte** under NYHETER längre.

---

## Verifiera på telefon (iPhone eller Android)

Appen körs direkt från GitHub Pages — inget nätverk att konfigurera, ingen server som måste köras:

1. Öppna `https://danielomazarino.github.io/Min-SR-radio/` i Safari (iPhone) eller Chrome (Android).
2. **iPhone:** Dela-knappen → *Lägg till på hemskärmen* → Lägg till.
   **Android:** Menyn (⋮) → *Lägg till på startskärmen* → Installera.
3. Appen öppnas helskärm från hemskärmens ikon.

**Checklista:**
- [ ] Första start: välkommen-skärmen → *Kom igång* → välj kanaler/poddar, sök och lägg till
- [ ] Tryck kanalikon → ljud spelas, ikonmarkering visas; tryck igen → stopp
- [ ] Långtryck kanal → tablå (igår + idag) och låtlista; långtryck podd → avsnittslista
- [ ] Direktsändning: spola tillbaka, ±15 s, hoppa mellan program, tillbaka till live
- [ ] Podd: pausa/spola, hastighet 0,8–1,2, viloläge, spara avsnitt
- [ ] Flashar: tryck spelar, långtryck/ⓘ öppnar artikelkortet; repetera-knappen och hopp mellan flashar
- [ ] Kugghjulet: källor och antal flashar, välj/ordna favoriter, EN/SV
- [ ] Stäng appen helt → öppna igen: favoriter, ordning, språk och inställningar kvar; *Fortsätt* erbjuds
- [ ] ⓘ → Om Min Radio visar rätt build-id

> Lokal förhandsvisning utan deploy: `npm start` och öppna `http://localhost:3000` (eller datorns LAN-IP från telefonen på samma Wi-Fi).

---

## Kända begränsningar

- Nyhetsartikelkortet visar flödets inledning och länkar till SR:s sökning efter originalartikeln; hela texten hämtas inte (sverigesradio.se saknar CORS).
- En del poddar saknar låtmetadata från SR (arkivavsnittens `ondemand`-svar kan sakna spår); omslag för låtar slås upp via iTunes/MusicBrainz och kan saknas.
- Android Chrome är inte verifierad på enhet; arbetet är gjort och testat mot iPhone.
- SR:s öppna API underhålls inte längre ("tillsvidare") men fungerar stabilt.
