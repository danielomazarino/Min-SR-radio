// Constants shared by the Min Radio Connect IQ app.
//
// The Min Radio app publishes its Garmin playlist as ONE tab-separated
// snapshot line to this random ntfy.sh topic (see GARMIN_RELAY_TOPIC in
// app.js — the two must match). The snapshot lists the selected episodes
// directly (audio URL, title, podcast name), so the watch downloads exactly
// what was queued and mirrors additions/deletions on every sync.
module MinRadioConst {
    const RELAY_BASE = "https://ntfy.sh";
    const QUEUE_TOPIC = "minradio-garmin-dde01e03342e3d03564d";
}
