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

        var visible = MinRadioStore.getVisibleQueueRefIds();
        var playlist = MinRadioStore.getPlaylist();
        if (playlist != null && playlist.size() > 0) {
            for (var i = 0; i < playlist.size(); i++) {
                if (playlist[i] != null && visible.indexOf(playlist[i].toString()) >= 0) {
                    mPlaylist.add(playlist[i].toString());
                }
            }
        }
        // Append additions even when a previous rotation was persisted.
        for (var i = 0; i < visible.size(); i++) {
            var id = visible[i].toString();
            if (mPlaylist.indexOf(id) < 0) { mPlaylist.add(id); }
        }

        // A menu selection takes precedence over restoring a previous session.
        if (startRef == null) {
            startRef = MinRadioStore.lastEpisode();
        }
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

    // The player takes the episode name and artist from the Content metadata.
    // SR's MP3s carry ID3 tags, but an external podcast's MP3 can have none, so
    // write the queued title and podcast name from the download record before
    // handing the cached content to the media player.
    private function applyInfo(content as Media.Content, info as Dictionary or Null) as Void {
        if (info == null) {
            return;
        }
        try {
            var md = content.getMetadata();
            if (md == null) {
                md = new Media.ContentMetadata();
            }
            var title = info["title"];
            var program = info["programName"];
            if (!isEmpty(title)) {
                md.title = title.toString();
            }
            if (!isEmpty(program)) {
                md.artist = program.toString();
                if (isEmpty(md.album)) {
                    md.album = program.toString();
                }
            }
            if (isEmpty(md.title)) {
                md.title = "Episode";
            }
            if (isEmpty(md.artist)) {
                md.artist = "Min Radio";
            }
            content.setMetadata(md);
        } catch (e) {
        }
    }

    private function contentAt(index as Number, allowResume as Boolean) as Media.Content or Null {
        if (index < 0 || index >= mPlaylist.size()) {
            return null;
        }
        var refId = mPlaylist[index].toString();
        var info = MinRadioStore.findDownloadByRefId(refId);
        var content = contentFromCached(refId, info);
        if (content == null) {
            return null;
        }
        applyInfo(content, info);
        // Look up each actual hand-off, including next/previous and repeated
        // get() calls. Peeking must never consume a saved position.
        var saved = 0;
        try {
            if (allowResume) { saved = MinRadioStore.getPlaybackPosition(refId); }
        } catch (e) {
            // Keep downloaded audio playable even if bookmark storage fails.
        }
        if (saved > 0) {
            try {
                // Metadata fallback may have resolved a different cached ref.
                // The native player must receive the ref of the actual audio.
                var ref = content.getContentRef();
                if (ref == null) { return content; }
                var md = content.getMetadata();
                if (md == null) {
                    md = new Media.ContentMetadata();
                }
                return new Media.ActiveContent(ref, md, saved);
            } catch (e) {
                // Construction failed: fall through to the proven plain cached
                // content so playback still starts from 0 instead of failing.
            }
        }
        return content;
    }

    private function applyArtwork(content as Media.Content) as Void {
        try {
            var ref = content.getContentRef();
            if (ref != null && ref.getId() != null) {
                Media.setAlbumArt(MinRadioStore.getArtworkBitmap(ref.getId()));
            }
        } catch (e) {
        }
    }

    function get() as Media.Content or Null {
        var content = contentAt(mIndex, true);
        while (content == null && mIndex < mPlaylist.size() - 1) {
            mIndex++;
            content = contentAt(mIndex, true);
        }
        if (content != null) {
            applyArtwork(content);
        }
        return content;
    }

    // Search each other item at most once. Peeking never changes mIndex.
    private function adjacent(step as Number, advance as Boolean) as Media.Content or Null {
        var count = mPlaylist.size();
        if (count < 2) { return null; }
        for (var offset = 1; offset < count; offset++) {
            var i = (mIndex + count + step * offset) % count;
            var refId = mPlaylist[i].toString();
            if (MinRadioStore.hideCompleted() && MinRadioStore.isCompleted(refId)) { continue; }
            // Peeks must describe the same start position as the next handoff.
            // contentAt only reads the bookmark, it never consumes it.
            var content = contentAt(i, true);
            if (content != null) {
                if (advance) {
                    mIndex = i;
                    applyArtwork(content);
                }
                return content;
            }
        }
        return null;
    }

    function next() as Media.Content or Null { return adjacent(1, true); }
    function previous() as Media.Content or Null { return adjacent(-1, true); }
    function peekNext() as Media.Content or Null { return adjacent(1, false); }
    function peekPrevious() as Media.Content or Null { return adjacent(-1, false); }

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
        // The first entry is the device's media hotkey. NEXT leads so the
        // watch's lower-left media button skips to the next episode. Play/pause
        // is Garmin's own hardware control; omitting PLAYBACK here avoids the
        // duplicate play control seen when PLAYBACK was placed first.
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_NEXT,
            Media.PLAYBACK_CONTROL_PREVIOUS,
            new SkipButton(Media.PLAYBACK_CONTROL_SKIP_FORWARD, delta),
            new SkipButton(Media.PLAYBACK_CONTROL_SKIP_BACKWARD, delta),
        ];
        profile.playbackNotificationThreshold = 10;
        profile.requirePlaybackNotification = true;
        profile.skipForwardTimeDelta = delta;
        profile.skipBackwardTimeDelta = delta;
        profile.skipPreviousThreshold = 4;
        return profile;
    }
}
