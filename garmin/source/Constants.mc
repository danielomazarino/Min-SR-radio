// Constants shared by the Min Radio Connect IQ app.
//
// The web side (garmin.html on the Min Radio GitHub Pages site) must keep in
// step with SYNC_PARAM / RESULT_URL: the Garmin Connect web view redirects to
// RESULT_URL?sync=<comma-separated Sveriges Radio programme ids> and Garmin
// hands that value back through the OAuth callback registered below.
module MinRadioConst {
    const SYNC_PAGE_URL = "https://danielomazarino.github.io/Min-SR-radio/garmin.html";
    const RESULT_URL = "http://localhost";
    const SYNC_PARAM = "sync";
    const EPISODES_API = "https://api.sr.se/api/v2/episodes/index";
}
