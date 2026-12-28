import Toybox.Lang;
import Toybox.Media;

class ContentDelegate extends Media.ContentDelegate {
    private var mIterator as ContentIterator;
    private var mCompletedRef as String or Null;
    private var mLastSavedRef as String or Null;
    private var mLastSavedPos as Number;

    function initialize(startRef as String or Null) {
        ContentDelegate.initialize();
        mIterator = new ContentIterator(startRef);
        mCompletedRef = null;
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
        mCompletedRef = null;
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

    function onSong(contentRefId as Object, songEvent as Media.SongEvent, playbackPosition as Number or Media.PlaybackPosition) as Void {
        var refKey = contentRefId.toString();
        if (songEvent == Media.SONG_EVENT_START) {
            showArtwork(contentRefId);
            try { MinRadioStore.setCompleted(refKey, false); } catch (e) {}
            MinRadioStore.rememberEpisode(refKey);
            mCompletedRef = null;
            mLastSavedRef = refKey;
            mLastSavedPos = MinRadioStore.getPlaybackPosition(refKey);
            return;
        }
        if (songEvent == Media.SONG_EVENT_RESUME) {
            showArtwork(contentRefId);
            return;
        }
        if (songEvent == Media.SONG_EVENT_COMPLETE) {
            MinRadioStore.clearPlaybackPosition(refKey);
            try { MinRadioStore.setCompleted(refKey, true); } catch (e) {}
            mCompletedRef = refKey;
            mLastSavedRef = null;
            return;
        }
        // Some players finish with STOP after COMPLETE. Never resurrect a bookmark.
        if (mCompletedRef != null && mCompletedRef.equals(refKey)) {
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
        // Use the player's track position directly, even after a backward seek.
        // Zero at an explicit checkpoint clears the old bookmark via Store.
        var position = playbackPosition as Number;
        if (position < 0 || (position == 0 && !isCheckpoint)) {
            return;
        }
        // Some players report zero for STOP or a track change even when a
        // previous pause supplied a valid position. Preserve that checkpoint.
        // Explicit seek events can still clear the bookmark at the start.
        if (position == 0 && (songEvent == Media.SONG_EVENT_PAUSE
                || songEvent == Media.SONG_EVENT_STOP
                || songEvent == Media.SONG_EVENT_SKIP_NEXT
                || songEvent == Media.SONG_EVENT_SKIP_PREVIOUS)) {
            return;
        }
        if (mLastSavedRef != null && mLastSavedRef.equals(refKey) && position == mLastSavedPos) {
            return;
        }
        MinRadioStore.setPlaybackPosition(refKey, position);
        mLastSavedRef = refKey;
        mLastSavedPos = position;
    }
}
