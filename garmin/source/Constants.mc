// Constants shared by the Min Radio Connect IQ app.
//
// The Min Radio app publishes the Garmin queue as ONE tab-separated line to
// this random ntfy.sh topic (see GARMIN_RELAY_TOPIC in app.js — the two must
// match). The watch reads the latest line from the same topic and downloads
// the latest episode of every entry directly from Sveriges Radio (or the
// episode URL the phone resolved for an external podcast).
module MinRadioConst {
    const RELAY_BASE = "https://ntfy.sh";
    const QUEUE_TOPIC = "minradio-garmin-dde01e03342e3d03564d";
    const EPISODES_API = "https://api.sr.se/api/v2/episodes/index";
}
