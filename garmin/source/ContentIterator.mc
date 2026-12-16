import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

class SkipButton extends Media.SystemButton {
    private var mIcon;

    function initialize(type as Media.PlaybackControl, icon) {
        Media.SystemButton.initialize(type, null);
        mIcon = icon;
    }

    function getImage(image as Media.ButtonImage, state as Media.ButtonState, highlighted as Boolean) as Graphics.BitmapType or Graphics.ColorType or Null {
        return WatchUi.loadResource(mIcon) as Graphics.BitmapType;
    }
}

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
            var refs = MinRadioStore.getQueueRefIds();
            for (var i = 0; i < refs.size(); i++) {
                mPlaylist.add(refs[i]);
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

    private function skipButton(forward as Boolean, seconds as Number) as Media.SystemButton {
        if (forward) {
            if (seconds == 15) {
                return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_FORWARD, Rez.Drawables.SkipForward15);
            } else if (seconds == 45) {
                return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_FORWARD, Rez.Drawables.SkipForward45);
            } else if (seconds == 60) {
                return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_FORWARD, Rez.Drawables.SkipForward60);
            }
            return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_FORWARD, Rez.Drawables.SkipForward30);
        }
        if (seconds == 15) {
            return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_BACKWARD, Rez.Drawables.SkipBack15);
        } else if (seconds == 45) {
            return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_BACKWARD, Rez.Drawables.SkipBack45);
        } else if (seconds == 60) {
            return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_BACKWARD, Rez.Drawables.SkipBack60);
        }
        return new SkipButton(Media.PLAYBACK_CONTROL_SKIP_BACKWARD, Rez.Drawables.SkipBack30);
    }

    function getPlaybackProfile() as Media.PlaybackProfile or Null {
        var profile = new Media.PlaybackProfile();
        var delta = MinRadioStore.getSkipInterval();
        profile.attemptSkipAfterThumbsDown = false;
        profile.playbackControls = [
            Media.PLAYBACK_CONTROL_PLAYBACK,
            Media.PLAYBACK_CONTROL_PREVIOUS,
            Media.PLAYBACK_CONTROL_NEXT,
            skipButton(true, delta),
            skipButton(false, delta),
        ];
        profile.playbackNotificationThreshold = 1;
        profile.requirePlaybackNotification = false;
        profile.skipForwardTimeDelta = delta;
        profile.skipBackwardTimeDelta = delta;
        profile.skipPreviousThreshold = 4;
        return profile;
    }
}
