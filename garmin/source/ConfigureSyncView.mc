import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Shown when the Garmin Media Player opens Min Radio to configure sync.
// The playlist is built from selected episodes in the Min Radio app on the
// phone and kept in sync there; there is nothing to configure on the watch.
// Pressing Back ends the configuration and lets the system start the sync,
// which mirrors the current playlist.
class ConfigureSyncView extends WatchUi.View {
    function initialize() {
        View.initialize();
    }

    function onShow() as Void {
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_BLACK);
        dc.clear();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2 - 30, Graphics.FONT_SMALL,
            "Min Radio", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2 + 10, Graphics.FONT_XTINY,
            "Playlist from the Min Radio app", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2 + 50, Graphics.FONT_XTINY,
            "Press Back to sync", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }
}

class ConfigureSyncDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    function onBack() as Boolean {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        return true;
    }
}
