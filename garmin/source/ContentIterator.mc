import Toybox.Lang;
import Toybox.Media;

// Supplies the downloaded episodes to the native media player, in the order
// chosen in Configure Playback or (when no playlist is set) in sync order.
class ContentIterator extends Media.ContentIterator {
    private var mPlaylist as Array;
    private var mIndex as Number;

    function initialize() {
        ContentIterator.initialize();
        mIndex = 0;
        mPlaylist = [] as Array;

        var playlist = MinRadioStore.getPlaylist();
        if (playlist != null && playlist.size() > 0) {
            for (var i = 0; i < playlist.size(); i++) {
                mPlaylist.add(playlist[i]);
            }
        } else {
            var keys = MinRadioStore.getQueueOrder();
            if (keys != null) {
                for (var i = 0; i < keys.size(); i++) {
                    var info = MinRadioStore.getDownload(keys[i].toString());
                    if (info != null && info["refId"] != null) {
                        mPlaylist.add(info["refId"]);
                    }
                }
            } else {
                var downloads = MinRadioStore.getDownloads();
                var dkeys = downloads.keys();
                for (var i = 0; i < dkeys.size(); i++) {
                    var info = downloads[dkeys[i]];
                    if (info instanceof Dictionary && info["refId"] != null) {
                        mPlaylist.add(info["refId"]);
                    }
                }
            }
        }
    }

    private function contentAt(index as Number) as Media.Content or Null {
        if (index < 0 || index >= mPlaylist.size()) {
            return null;
        }
        var refId = mPlaylist[index];
        var ref = new Media.ContentRef(refId, Media.CONTENT_TYPE_AUDIO);
        var content = Media.getCachedContentObj(ref);
        if (content != null) {
            var info = MinRadioStore.findDownloadByRefId(refId);
            if (info != null) {
                try {
                    var md = new Media.ContentMetadata();
                    md.title = info["title"];
                    md.artist = info["programName"];
                    md.album = info["programName"];
                    content.setMetadata(md);
                } catch (e) {
                }
            }
        }
        return content;
    }

    function get() as Media.Content or Null {
        return contentAt(mIndex);
    }

    function next() as Media.Content or Null {
        if (mIndex < mPlaylist.size() - 1) {
            mIndex++;
            return contentAt(mIndex);
        }
        return null;
    }

    function previous() as Media.Content or Null {
        if (mIndex > 0) {
            mIndex--;
            return contentAt(mIndex);
        }
        return null;
    }

    function peekNext() as Media.Content or Null {
        return contentAt(mIndex + 1);
    }

    function peekPrevious() as Media.Content or Null {
        return contentAt(mIndex - 1);
    }

    function canSkip() as Boolean {
        return true;
    }

    function shuffling() as Boolean {
        return false;
    }

    function getPlaybackProfile() as Media.PlaybackProfile or Null {
        var profile = new Media.PlaybackProfile();
        profile.attemptSkipAfterThumbsDown = false;
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_PLAYBACK,
            Media.PLAYBACK_CONTROL_PREVIOUS,
            Media.PLAYBACK_CONTROL_NEXT,
            Media.PLAYBACK_CONTROL_SKIP_FORWARD,
            Media.PLAYBACK_CONTROL_SKIP_BACKWARD,
        ];
        profile.playbackNotificationThreshold = 1;
        profile.requirePlaybackNotification = false;
        profile.skipPreviousThreshold = null;
        return profile;
    }
}
