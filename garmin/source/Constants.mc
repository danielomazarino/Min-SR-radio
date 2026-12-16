// Constants shared by the Min Radio Connect IQ app.
//
// The Min Radio app publishes its Garmin playlist as ONE tab-separated
// snapshot line to this random topic on a public ntfy relay (see
// GARMIN_RELAY_TOPIC in app.js — the two must match). ntfy.sh itself rejects
// browser publishing, so both sides use ntfy.envs.net, which accepts
// cross-origin browser POSTs. The snapshot lists the selected episodes
// directly (audio URL, title, podcast name), so the watch downloads exactly
// what was queued and mirrors additions/deletions on every sync.
module MinRadioConst {
    const RELAY_BASE = "https://ntfy.envs.net";
    const QUEUE_TOPIC = "minradio-garmin-dde01e03342e3d03564d";
}
