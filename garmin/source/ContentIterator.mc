import Toybox.Lang;
import Toybox.Media;

// Supplies the downloaded episodes to the native media player, in the order
// chosen in Configure Playback or (when no playlist is set) in sync order.
class ContentIterator extends Media.ContentIterator {
    private var mPlaylist as Array;
    private var mIndex as Number;
    private var mResumeRefId as String or Null;
    private var mResumePos as Number;
    private var mResumePending as Boolean;
    private var mResumeAppliedRef as String or Null;
    private var mResumeAppliedPos as Number;

    function initialize(startRef as String or Null) {
        ContentIterator.initialize();
        mIndex = 0;
        mPlaylist = [] as Array;
        mResumeRefId = null;
        mResumePos = 0;
        mResumePending = false;
        mResumeAppliedRef = null;
        mResumeAppliedPos = 0;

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
            var saved = MinRadioStore.getPlaybackPosition(startRef);
            if (saved > 0) {
                mResumeRefId = startRef;
                mResumePos = saved;
                mResumePending = true;
            }
        }
    }

    private function clearResume() as Void {
        mResumePending = false;
        mResumeAppliedRef = null;
        mResumeAppliedPos = 0;
    }

    // The start position actually given to the native player for this ref, or
    // 0 if it started normally. ContentDelegate uses this when saving new
    // positions after a resume.
    function resumeStartFor(refId as Object) as Number {
        if (mResumeAppliedRef != null && mResumeAppliedRef.equals(refId.toString())) {
            return mResumeAppliedPos;
        }
        return 0;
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
        if (allowResume && mResumePending && mResumeRefId != null
                && refId.equals(mResumeRefId) && mResumePos > 0) {
            mResumePending = false;
            try {
                var ref = new Media.ContentRef(refId, Media.CONTENT_TYPE_AUDIO);
                var md = content.getMetadata();
                if (md == null) {
                    md = new Media.ContentMetadata();
                }
                var resumed = new Media.ActiveContent(ref, md, mResumePos);
                mResumeAppliedRef = refId;
                mResumeAppliedPos = mResumePos;
                return resumed;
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
            content = contentAt(mIndex, false);
        }
        if (content != null) {
            applyArtwork(content);
        }
        return content;
    }

    function next() as Media.Content or Null {
        clearResume();
        while (mIndex < mPlaylist.size() - 1) {
            mIndex++;
            var content = contentAt(mIndex, false);
            if (content != null) {
                return content;
            }
        }
        return null;
    }

    function previous() as Media.Content or Null {
        clearResume();
        while (mIndex > 0) {
            mIndex--;
            var content = contentAt(mIndex, false);
            if (content != null) {
                return content;
            }
        }
        return null;
    }

    function peekNext() as Media.Content or Null {
        var i = mIndex + 1;
        while (i < mPlaylist.size()) {
            var content = contentAt(i, false);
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
            var content = contentAt(i, false);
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
        // The first entry is the device's media hotkey. NEXT leads so the
        // watch's lower-left media button skips to the next episode. Play/pause
        // is Garmin's own hardware control; omitting PLAYBACK here avoids the
        // duplicate play control seen when PLAYBACK was placed first.
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_NEXT,
            Media.PLAYBACK_CONTROL_PREVIOUS,
            Media.PLAYBACK_CONTROL_SKIP_FORWARD,
            Media.PLAYBACK_CONTROL_SKIP_BACKWARD,
        ];
        profile.playbackNotificationThreshold = 1;
        profile.requirePlaybackNotification = false;
        profile.skipForwardTimeDelta = delta;
        profile.skipBackwardTimeDelta = delta;
        profile.skipPreviousThreshold = 4;
        return profile;
    }
}
