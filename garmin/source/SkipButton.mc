import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

// Override only the artwork. Garmin still owns the two seek operations.
class SkipButton extends Media.SystemButton {
    private var mIcon as Graphics.BitmapType;

    function initialize(control as Media.PlaybackControl, seconds as Number) {
        SystemButton.initialize(control, null);
        var forward = control == Media.PLAYBACK_CONTROL_SKIP_FORWARD;
        var icon = forward ? Rez.Drawables.Forward30 : Rez.Drawables.Back30;
        if (seconds == 15) {
            icon = forward ? Rez.Drawables.Forward15 : Rez.Drawables.Back15;
        }
        if (seconds == 45) {
            icon = forward ? Rez.Drawables.Forward45 : Rez.Drawables.Back45;
        }
        if (seconds == 60) {
            icon = forward ? Rez.Drawables.Forward60 : Rez.Drawables.Back60;
        }
        mIcon = WatchUi.loadResource(icon) as Graphics.BitmapType;
    }

    function getImage(image as Media.ButtonImage, state as Media.ButtonState, highlighted as Boolean) as Graphics.BitmapType or Graphics.ColorType or Null {
        return mIcon;
    }
}
