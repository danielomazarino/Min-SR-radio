import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;

class ContentDelegate extends Media.ContentDelegate {
    private var mIterator as ContentIterator;

    function initialize() {
        ContentDelegate.initialize();
        mIterator = new ContentIterator();
    }

    function getContentIterator() as Media.ContentIterator or Null {
        return mIterator;
    }

    // The system calls this when the playback playlist changes; build a fresh
    // iterator so old indexes/playlists cannot go stale.
    function resetContentIterator() as Media.ContentIterator or Null {
        mIterator = new ContentIterator();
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

    function onSong(contentRefId as Object, songEvent as Media.SongEvent, playbackPosition as Number or Media.PlaybackPosition) as Void {
        if (songEvent == Media.SONG_EVENT_START) {
            // Show the episode's cover while it plays (null falls back to the
            // system's default music-note placeholder).
            try {
                var art = MinRadioStore.getArtwork(contentRefId);
                if (art != null) {
                    Media.setAlbumArt(art as Graphics.BitmapType);
                } else {
                    Media.setAlbumArt(null);
                }
            } catch (e) {
                Media.setAlbumArt(null);
            }
        }
    }
}
