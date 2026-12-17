import Toybox.Lang;
import Toybox.Media;

// Supplies the downloaded episodes to the native media player, in the order
// chosen in Configure Playback or (when no playlist is set) in sync order.
class ContentIterator extends Media.ContentIterator {
    private var mPlaylist as Array;
    private var mIndex as Number;

    function initialize(startRef as String or Null) {
        ContentIterator.initialize();
        mIndex = 0;
        mPlaylist = [] as Array;

        var playlist = MinRadioStore.getPlaylist();
        if (playlist != null && playlist.size() > 0) {
            for (var i = 0; i < playlist.size(); i++) {
                if (playlist[i] != null) {
                    mPlaylist.add(playlist[i].toString());
                }
            }
        } else {
            var refs = MinRadioStore.getQueueRefIds();
            for (var i = 0; i < refs.size(); i++) {
                if (refs[i] != null) {
                    mPlaylist.add(refs[i].toString());
                }
            }
        }

        // The ref passed to Media.startPlayback() picks the start episode.
        if (startRef != null) {
            for (var i = 0; i < mPlaylist.size(); i++) {
                if (mPlaylist[i].toString().equals(startRef)) {
                    mIndex = i;
                    break;
                }
            }
        }
    }

    // getCachedContentObj throws for a stale or non-string audio refId. Never
    // let one bad entry take down the whole iterator.
    private function cachedContent(ref as Media.ContentRef) as Media.Content or Null {
        try {
            var content = Media.getCachedContentObj(ref);
            if (content != null) {
                return content;
            }
        } catch (e) {
        }
        return null;
    }

    private function matchesInfo(content as Media.Content, info as Dictionary) as Boolean {
        try {
            var md = content.getMetadata();
            var wantedTitle = info["title"];
            if (md != null && md.title != null && wantedTitle != null
                    && md.title.toString().equals(wantedTitle.toString())) {
                var wantedArtist = info["programName"];
                if (wantedArtist == null || md.artist == null
                        || md.artist.toString().equals(wantedArtist.toString())) {
                    return true;
                }
            }
        } catch (e) {
        }
        return false;
    }

    // Resolve one cached episode. First try its stored refId (normalised to a
    // String), then scan the watch's cached audio: match by id, then by the
    // episode title/program, and finally accept the only cached episode when
    // the playlist also has a single entry.
    private function contentFromCached(refId as String, info as Dictionary or Null) as Media.Content or Null {
        var direct = cachedContent(new Media.ContentRef(refId, Media.CONTENT_TYPE_AUDIO));
        if (direct != null) {
            return direct;
        }
        var only = direct;
        var count = 0;
        try {
            var iter = Media.getContentRefIter({:contentType => Media.CONTENT_TYPE_AUDIO});
            var cachedRef = iter.next();
            while (cachedRef != null) {
                count++;
                var cached = cachedContent(cachedRef);
                if (cached != null) {
                    only = cached;
                    var cachedId = cachedRef.getId();
                    if (cachedId != null && cachedId.toString().equals(refId)) {
                        return cached;
                    }
                    if (info != null && matchesInfo(cached, info)) {
                        return cached;
                    }
                }
                cachedRef = iter.next();
            }
        } catch (e) {
        }
        if (count == 1 && mPlaylist.size() == 1) {
            return only;
        }
        return null;
    }

    private function isEmpty(s as Object or Null) as Boolean {
        return s == null || (s instanceof String && s.toString().length() == 0);
    }

    private function contentAt(index as Number) as Media.Content or Null {
        if (index < 0 || index >= mPlaylist.size()) {
            return null;
        }
        var refId = mPlaylist[index].toString();
        var info = MinRadioStore.findDownloadByRefId(refId);
        var cached = contentFromCached(refId, info);
        if (cached == null) {
            return null;
        }
        var md = new Media.ContentMetadata();
        try {
            var old = cached.getMetadata();
            if (old != null) {
                md.title = old.title;
                md.artist = old.artist;
                md.album = old.album;
            }
        } catch (e) {
        }
        if (info != null) {
            try {
                if (isEmpty(md.title) && info["title"] != null) {
                    md.title = info["title"].toString();
                }
                if (isEmpty(md.artist) && info["programName"] != null) {
                    md.artist = info["programName"].toString();
                }
                if (isEmpty(md.album) && info["programName"] != null) {
                    md.album = info["programName"].toString();
                }
            } catch (e) {
            }
        }
        if (isEmpty(md.title)) {
            md.title = "Episode";
        }
        if (isEmpty(md.artist)) {
            md.artist = "Min Radio";
        }
        try {
            return new Media.ActiveContent(cached.getContentRef(), md, 0);
        } catch (e) {
            return cached;
        }
    }

    function get() as Media.Content or Null {
        var content = contentAt(mIndex);
        while (content == null && mIndex < mPlaylist.size() - 1) {
            mIndex++;
            content = contentAt(mIndex);
        }
        return content;
    }

    function next() as Media.Content or Null {
        while (mIndex < mPlaylist.size() - 1) {
            mIndex++;
            var content = contentAt(mIndex);
            if (content != null) {
                return content;
            }
        }
        return null;
    }

    function previous() as Media.Content or Null {
        while (mIndex > 0) {
            mIndex--;
            var content = contentAt(mIndex);
            if (content != null) {
                return content;
            }
        }
        return null;
    }

    function peekNext() as Media.Content or Null {
        var i = mIndex + 1;
        while (i < mPlaylist.size()) {
            var content = contentAt(i);
            if (content != null) {
                return content;
            }
            i++;
        }
        return null;
    }

    function peekPrevious() as Media.Content or Null {
        var i = mIndex - 1;
        while (i >= 0) {
            var content = contentAt(i);
            if (content != null) {
                return content;
            }
            i--;
        }
        return null;
    }

    function canSkip() as Boolean {
        return true;
    }

    function shuffling() as Boolean {
        return false;
    }

    function getPlaybackProfile() as Media.PlaybackProfile or Null {
        var profile = new Media.PlaybackProfile();
        var delta = MinRadioStore.getSkipInterval();
        profile.attemptSkipAfterThumbsDown = false;
        // Same control order as the working PocketCasts provider: the first
        // entry is the device's media hotkey, so SKIP_BACKWARD leads and
        // PLAYBACK is not first (which produced the duplicate play control).
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_SKIP_BACKWARD,
            Media.PLAYBACK_CONTROL_PLAYBACK,
            Media.PLAYBACK_CONTROL_SKIP_FORWARD,
            Media.PLAYBACK_CONTROL_PREVIOUS,
            Media.PLAYBACK_CONTROL_NEXT,
        ];
        profile.playbackNotificationThreshold = 1;
        profile.requirePlaybackNotification = false;
        profile.skipForwardTimeDelta = delta;
        profile.skipBackwardTimeDelta = delta;
        profile.skipPreviousThreshold = 4;
        return profile;
    }
}
