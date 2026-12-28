import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

// Mirrors the playlist published by the Min Radio app. The phone sends the
// SELECTED episodes as direct data (audio URL, title, podcast name, encoding),
// so this delegate downloads exactly those episodes and deletes episodes no
// longer in the playlist. An empty "v3" snapshot removes everything.
class SyncDelegate extends Communications.SyncDelegate {
    private var mQueue as Array;
    private var mIndex as Number;
    private var mFailed as Number;
    private var mArtworkRef as String or Null;
    private var mDurations as Dictionary;
    private var mRunning as Boolean;
    private var mDurationsValid as Boolean;

    function initialize() {
        SyncDelegate.initialize();
        mQueue = [];
        mIndex = 0;
        mFailed = 0;
        mArtworkRef = null;
        mDurations = {};
        mRunning = false;
        mDurationsValid = false;
    }

    function isSyncNeeded() as Boolean {
        // The playlist lives in the relay; onStartSync fetches the latest
        // snapshot and reconciles the watch downloads with it.
        return true;
    }

    function onStartSync() as Void {
        mQueue = [];
        mIndex = 0;
        mFailed = 0;
        mArtworkRef = null;
        mDurations = {};
        mRunning = true;
        mDurationsValid = false;
        Communications.notifySyncProgress(0);
        fetchQueue();
    }

    function onStopSync() as Void {
        mRunning = false;
        Communications.cancelAllRequests();
        Communications.notifySyncComplete(null);
    }

    private function fetchQueue() as Void {
        var url = MinRadioConst.RELAY_BASE + "/" + MinRadioConst.QUEUE_TOPIC + "/raw";
        var params = { "poll" => 1, "since" => "all" };
        var options = {
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_TEXT_PLAIN,
            :context => "queue",
        };
        Communications.makeWebRequest(url, params, options, method(:onQueueResponse));
    }

    function onQueueResponse(responseCode as Number, data as Communications.ContentType or Null, context as Object) as Void {
        if (!mRunning) { return; }
        if (responseCode != 200 || data == null || !(data instanceof String)) {
            Communications.notifySyncComplete("Could not reach the Min Radio playlist");
            return;
        }
        var line = lastLine(data as String);
        if (line == null || line.length() == 0) {
            Communications.notifySyncComplete("No playlist sent from Min Radio");
            return;
        }
        var parsed = parseQueue(line);
        if (parsed == null) {
            Communications.notifySyncComplete("Could not read the Min Radio playlist");
            return;
        }
        mQueue = parsed as Array;
        if (mQueue.size() == 0) {
            cleanup();
            Communications.notifySyncProgress(100);
            Communications.notifySyncComplete(null);
            return;
        }
        // The metadata line belongs to the immediately following v3 line.
        // Old watches continue to read only the final v3 line.
        var lines = splitBy(data as String, "\n");
        if (lines.size() >= 2) {
            parseDurations(lines[lines.size() - 2].toString());
        }
        if (mDurationsValid) { fetchNext(); }
        else { fetchDurations(); }
    }

    private function fetchDurations() as Void {
        var url = MinRadioConst.RELAY_BASE + "/" + MinRadioConst.QUEUE_TOPIC + "-durations/raw";
        try {
            Communications.makeWebRequest(url, { "poll" => 1, "since" => "all" },
                { :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_TEXT_PLAIN }, method(:onDurations));
        } catch (e) {
            fetchNext();
        }
    }

    private function parseDurations(line as String) as Void {
        var tokens = splitBy(line, "\t");
        // Metadata is valid only for the exact ordered playlist following it.
        if (tokens.size() != 1 + mQueue.size() * 2
                || !tokens[0].toString().equals("v1")) { return; }
        var parsed = {} as Dictionary;
        for (var i = 0; i < mQueue.size(); i++) {
            var entry = mQueue[i] as Dictionary;
            var key = tokens[1 + i * 2].toString();
            if (!key.equals(entry["key"].toString())) { return; }
            try {
                var seconds = tokens[2 + i * 2].toString().toNumber();
                if (seconds == null || seconds < 0) { return; }
                if (seconds > 0) { parsed[key] = seconds; }
            } catch (e) { return; }
        }
        mDurations = parsed;
        mDurationsValid = true;
    }

    function onDurations(responseCode as Number, data as Communications.ContentType or Null) as Void {
        if (!mRunning) { return; }
        if (responseCode == 200 && data instanceof String) {
            var line = lastLine(data as String);
            if (line != null) { parseDurations(line); }
        }
        fetchNext();
    }

    private function splitBy(text as String, sep as String) as Array {
        var out = [] as Array;
        var rest = text;
        while (rest != null && rest.length() > 0) {
            var idx = rest.find(sep);
            if (idx == null) {
                out.add(rest);
                break;
            }
            if (idx > 0) {
                out.add(rest.substring(0, idx));
            }
            rest = rest.substring(idx + 1, rest.length());
        }
        return out;
    }

    private function lastLine(text as String) as String or Null {
        var lines = splitBy(text, "\n");
        for (var i = lines.size() - 1; i >= 0; i--) {
            var s = lines[i].toString();
            if (s.length() > 0) {
                return s;
            }
        }
        return null;
    }

    // v3 payload: v3 <TAB> kind <TAB> episodeId <TAB> title <TAB> podcastName <TAB> audioUrl <TAB> artworkUrl <TAB> encoding ...
    // kind is "sr" or "it"; artworkUrl "-" means no artwork; an empty playlist is just "v3".
    private function parseQueue(payload as String) as Array or Null {
        var tokens = splitBy(payload, "\t");
        if (tokens.size() == 0) {
            return null;
        }
        var version = tokens[0].toString();
        var isV3 = version.equals("v3");
        if (!isV3 && !version.equals("v2")) {
            return null;
        }
        var stride = isV3 ? 7 : 6;
        var out = [] as Array;
        var i = 1;
        while (i < tokens.size()) {
            if (i + stride - 1 >= tokens.size()) {
                return null;
            }
            var kind = tokens[i].toString();
            var provider = "";
            if (kind.equals("sr")) {
                provider = "sr";
            } else if (kind.equals("it")) {
                provider = "itunes";
            } else {
                return null;
            }
            var episodeId = tokens[i + 1].toString();
            var title = tokens[i + 2].toString();
            var programName = tokens[i + 3].toString();
            var audioUrl = tokens[i + 4].toString();
            var artworkUrl = isV3 ? tokens[i + 5].toString() : "-";
            var encoding = tokens[i + (isV3 ? 6 : 5)].toString();
            if (episodeId.length() == 0 || audioUrl.length() == 0) {
                return null;
            }
            out.add({
                "provider" => provider,
                "key" => provider + ":" + episodeId,
                "episodeId" => episodeId,
                "title" => title,
                "programName" => programName,
                "audioUrl" => audioUrl,
                "artworkUrl" => artworkUrl,
                "encoding" => encoding,
            });
            i += stride;
        }
        return out;
    }

    private function progressPercent() as Number {
        if (mQueue.size() == 0) {
            return 100;
        }
        return (100 * mIndex) / mQueue.size();
    }

    private function fetchNext() as Void {
        if (mIndex >= mQueue.size()) {
            cleanup();
            Communications.notifySyncProgress(100);
            if (mFailed > 0) {
                Communications.notifySyncComplete("Some episodes could not be downloaded");
            } else {
                Communications.notifySyncComplete(null);
            }
            return;
        }
        var entry = mQueue[mIndex] as Dictionary;
        var key = entry["key"].toString();
        var existing = MinRadioStore.getDownload(key);
        if (existing != null && existing["episodeId"] != null
                && existing["episodeId"].toString().equals(entry["episodeId"].toString())) {
            // Episode audio is already cached; still fetch its cover if the
            // previous sync did not have artwork URLs yet.
            if (mDurationsValid && existing["refId"] != null) {
                var duration = mDurations.hasKey(key) ? mDurations[key] : 0;
                try { MinRadioStore.setDuration(existing["refId"], duration); } catch (e) {}
            }
            var existingArtUrl = entry["artworkUrl"];
            if (existingArtUrl != null && existingArtUrl.toString().length() > 8
                    && !existingArtUrl.toString().equals("-")
                    && existing["refId"] != null
                    && MinRadioStore.getArtwork(existing["refId"]) == null) {
                mArtworkRef = existing["refId"].toString();
                startArtwork(existingArtUrl.toString());
            } else {
                advance();
            }
            return;
        }
        var encoding = Media.ENCODING_MP3;
        if (entry["encoding"].toString().equals("m4a")) {
            encoding = Media.ENCODING_M4A;
        }
        var pending = {
            "key" => key,
            "episodeId" => entry["episodeId"],
            "title" => entry["title"],
            "programName" => entry["programName"],
            "artworkUrl" => entry["artworkUrl"],
            "oldRefId" => existing == null ? null : existing["refId"],
        };
        startAudio(entry["audioUrl"].toString(), encoding, pending);
    }

    private function startAudio(audioUrl as String, encoding as Media.Encoding, pending as Dictionary) as Void {
        var options = {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_AUDIO,
            :mediaEncoding => encoding,
            :context => pending,
            :fileDownloadProgressCallback => method(:onAudioProgress),
        };
        Communications.makeWebRequest(audioUrl, null, options, method(:onAudio));
    }

    // Public so the indirect callback lookup can find it.
    function onAudioProgress(bytesTransferred as Number, fileSize as Number or Null) as Void {
        if (mQueue.size() == 0) {
            return;
        }
        var fraction = 0.0;
        if (fileSize != null && fileSize > 0) {
            fraction = bytesTransferred.toFloat() / fileSize.toFloat();
        }
        var percent = (((mIndex.toFloat() + fraction) * 100.0) / mQueue.size().toFloat()).toNumber();
        if (percent > 100) {
            percent = 100;
        }
        Communications.notifySyncProgress(percent);
    }

    function onAudio(responseCode as Number, data as Communications.ContentType or Null, context as Object) as Void {
        // Some devices return -400 together with a valid ContentRef.
        var okCode = responseCode == 200 || responseCode == -400;
        if (!okCode || data == null || !(context instanceof Dictionary)) {
            mFailed++;
            advance();
            return;
        }
        var ctx = context as Dictionary;
        // An audio response hands back a Media.ContentRef, not bytes (the SDK's
        // callback type union does not list it, so recover it by cast).
        var rawData = data as Object;
        if (!(rawData instanceof Media.ContentRef)) {
            mFailed++;
            advance();
            return;
        }
        var contentRef = rawData as Media.ContentRef;
        var rawRefId = contentRef.getId();
        if (rawRefId == null) {
            mFailed++;
            advance();
            return;
        }
        // Audio ContentRef ids are strings. Older sync builds stored whatever
        // getId() returned, so normalise here and in the store/iterator too.
        var refId = rawRefId.toString();
        var oldRefId = ctx["oldRefId"];
        if (oldRefId != null) {
            try {
                Media.deleteCachedItem(new Media.ContentRef(oldRefId.toString(), Media.CONTENT_TYPE_AUDIO));
            } catch (e) {
            }
            try {
                MinRadioStore.deleteArtwork(oldRefId);
            } catch (e) {
            }
            try {
                MinRadioStore.clearPlaybackPosition(oldRefId.toString());
                MinRadioStore.setCompleted(oldRefId.toString(), false);
                MinRadioStore.setDuration(oldRefId.toString(), 0);
            } catch (e) {
            }
        }
        try {
            var ref = new Media.ContentRef(refId, Media.CONTENT_TYPE_AUDIO);
            var content = Media.getCachedContentObj(ref);
            if (content != null) {
                var md = new Media.ContentMetadata();
                md.title = ctx["title"];
                md.artist = ctx["programName"];
                md.album = ctx["programName"];
                content.setMetadata(md);
            }
        } catch (e) {
        }
        var info = {
            "episodeId" => ctx["episodeId"],
            "refId" => refId,
            "title" => ctx["title"],
            "programName" => ctx["programName"],
        };
        MinRadioStore.setDownload(ctx["key"].toString(), info);
        if (mDurationsValid) {
            var duration = mDurations.hasKey(ctx["key"].toString()) ? mDurations[ctx["key"].toString()] : 0;
            try { MinRadioStore.setDuration(refId, duration); } catch (e) {}
        }
        MinRadioStore.clearPlaylist();
        var artUrl = ctx["artworkUrl"];
        if (artUrl != null && artUrl.toString().length() > 8 && !artUrl.toString().equals("-")) {
            mArtworkRef = refId;
            startArtwork(artUrl.toString());
        } else {
            advance();
        }
    }

    private function startArtwork(url as String) as Void {
        var options = {
            :maxWidth => 100,
            :maxHeight => 100,
            :dithering => Communications.IMAGE_DITHERING_NONE,
        };
        Communications.makeImageRequest(url, null, options, method(:onArtwork));
    }

    // Public so the indirect callback lookup can find it (private callbacks crash).
    function onArtwork(responseCode as Number, data as WatchUi.BitmapResource or Graphics.BitmapReference or Null) as Void {
        // Some devices return -400 together with a valid bitmap.
        var okCode = responseCode == 200 || responseCode == -400;
        if (okCode && data != null && mArtworkRef != null) {
            try {
                MinRadioStore.setArtwork(mArtworkRef, data);
            } catch (e) {
            }
        }
        mArtworkRef = null;
        advance();
    }

    private function advance() as Void {
        mIndex++;
        Communications.notifySyncProgress(progressPercent());
        fetchNext();
    }

    private function cleanup() as Void {
        var active = [] as Array;
        for (var i = 0; i < mQueue.size(); i++) {
            var entry = mQueue[i] as Dictionary;
            active.add(entry["key"].toString());
        }
        var downloads = MinRadioStore.getDownloads();
        var keys = downloads.keys();
        var changed = false;
        for (var i = 0; i < keys.size(); i++) {
            var key = keys[i].toString();
            if (active.indexOf(key) == -1) {
                var info = downloads[keys[i]];
                if (info instanceof Dictionary && info["refId"] != null) {
                    try {
                        Media.deleteCachedItem(new Media.ContentRef(info["refId"].toString(), Media.CONTENT_TYPE_AUDIO));
                    } catch (e) {
                    }
                    try {
                        MinRadioStore.deleteArtwork(info["refId"]);
                    } catch (e) {
                    }
                    try {
                        MinRadioStore.clearPlaybackPosition(info["refId"]);
                        MinRadioStore.setCompleted(info["refId"], false);
                        MinRadioStore.setDuration(info["refId"], 0);
                    } catch (e) {
                    }
                }
                downloads.remove(keys[i]);
                changed = true;
            }
        }
        if (changed) {
            MinRadioStore.saveDownloads(downloads);
        }
        MinRadioStore.setQueueOrder(active);
    }
}
