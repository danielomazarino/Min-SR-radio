import Toybox.Lang;
import Toybox.Media;

class ContentDelegate extends Media.ContentDelegate {
    // PLAYBACK_NOTIFY fires frequently. Persist only when the position moved
    // this far, or on explicit pause/stop/skip checkpoints, to limit flash
    // writes while still surviving a battery shutdown during playback.
    private const WRITE_THRESHOLD = 10;

    private var mIterator as ContentIterator;
    private var mResumeRef as String or Null;
    private var mResumeStart as Number;
    private var mResumeDetected as Boolean;
    private var mResumeOffset as Number;
    private var mLastSavedRef as String or Null;
    private var mLastSavedPos as Number;

    function initialize(startRef as String or Null) {
        ContentDelegate.initialize();
        mIterator = new ContentIterator(startRef);
        mResumeRef = null;
        mResumeStart = 0;
        mResumeDetected = false;
        mResumeOffset = 0;
        mLastSavedRef = null;
        mLastSavedPos = -1;
    }

    function getContentIterator() as Media.ContentIterator or Null {
        return mIterator;
    }

    // The system calls this when the playback playlist changes; build a fresh
    // iterator so old indexes/playlists cannot go stale.
    function resetContentIterator() as Media.ContentIterator or Null {
        mIterator = new ContentIterator(null);
        mResumeRef = null;
        mResumeStart = 0;
        mResumeDetected = false;
        mResumeOffset = 0;
        mLastSavedRef = null;
        mLastSavedPos = -1;
        return mIterator;
    }

    function onAdAction(adContext as Object) as Void {
    }

    function onThumbsUp(contentRefId as Object) as Void {
    }

    function onThumbsDown(contentRefId as Object) as Void {
    }

    function onShuffle() as Void {
    }

    private function showArtwork(contentRefId as Object) as Void {
        try {
            Media.setAlbumArt(MinRadioStore.getArtworkBitmap(contentRefId));
        } catch (e) {
        }
    }

    private function saveProgress(refKey as String, position as Number, force as Boolean) as Void {
        if (position <= 0) {
            return;
        }
        if (!force && mLastSavedRef != null && mLastSavedRef.equals(refKey) && mLastSavedPos >= 0) {
            var moved = position - mLastSavedPos;
            if (moved < WRITE_THRESHOLD && moved > -WRITE_THRESHOLD) {
                return;
            }
        }
        MinRadioStore.setPlaybackPosition(refKey, position);
        mLastSavedRef = refKey;
        mLastSavedPos = position;
    }

    function onSong(contentRefId as Object, songEvent as Media.SongEvent, playbackPosition as Number or Media.PlaybackPosition) as Void {
        var refKey = contentRefId.toString();

        if (songEvent == Media.SONG_EVENT_START) {
            showArtwork(contentRefId);
            var resumeStart = (mIterator != null) ? mIterator.resumeStartFor(contentRefId) : 0;
            if (resumeStart > 0) {
                mResumeRef = refKey;
                mResumeStart = resumeStart;
                mResumeDetected = false;
                mResumeOffset = 0;
                mLastSavedRef = refKey;
                mLastSavedPos = resumeStart;
            } else {
                mResumeRef = null;
                mResumeStart = 0;
                mResumeDetected = false;
                mResumeOffset = 0;
                mLastSavedRef = refKey;
                mLastSavedPos = 0;
            }
            return;
        }

        if (songEvent == Media.SONG_EVENT_RESUME) {
            showArtwork(contentRefId);
            return;
        }

        if (songEvent == Media.SONG_EVENT_COMPLETE) {
            MinRadioStore.clearPlaybackPosition(refKey);
            mLastSavedRef = refKey;
            mLastSavedPos = -1;
            if (mResumeRef != null && mResumeRef.equals(refKey)) {
                mResumeRef = null;
                mResumeStart = 0;
                mResumeDetected = false;
                mResumeOffset = 0;
            }
            return;
        }

        var isCheckpoint = songEvent == Media.SONG_EVENT_PAUSE
            || songEvent == Media.SONG_EVENT_STOP
            || songEvent == Media.SONG_EVENT_SKIP_NEXT
            || songEvent == Media.SONG_EVENT_SKIP_PREVIOUS
            || songEvent == Media.SONG_EVENT_SKIP_FORWARD
            || songEvent == Media.SONG_EVENT_SKIP_BACKWARD;
        if (!isCheckpoint && songEvent != Media.SONG_EVENT_PLAYBACK_NOTIFY) {
            return;
        }
        if (!(playbackPosition instanceof Number)) {
            return;
        }
        var raw = playbackPosition as Number;
        if (raw < 0) {
            // PLAYBACK_POSITION_END and other non-offset sentinels are negative.
            return;
        }

        var absolute = raw;
        if (mResumeRef != null && mResumeRef.equals(refKey)) {
            if (!mResumeDetected) {
                // Some firmware reports onSong positions relative to the
                // ActiveContent start; others report absolute track position.
                // The first real offset tells which one this device uses.
                mResumeOffset = (raw + 2 < mResumeStart) ? mResumeStart : 0;
                mResumeDetected = true;
            }
            absolute = raw + mResumeOffset;
        }
        saveProgress(refKey, absolute, isCheckpoint);
    }
}
