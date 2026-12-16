import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Shown when the Garmin Media Player opens Min Radio to configure sync.
// It triggers the Garmin Connect web-view flow, which shows the Min Radio
// Garmin page on the phone; the chosen podcast ids come back through the
// OAuth callback in MinRadioApp.
class ConfigureSyncView extends WatchUi.View {
    private var mStarted as Boolean;

    function initialize() {
        View.initialize();
        mStarted = false;
    }

    function onShow() as Void {
        if (!mStarted) {
            mStarted = true;
            requestPodcastSelection();
        }
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_BLACK);
        dc.clear();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        var ids = MinRadioStore.getSyncIds();
        var count = ids == null ? 0 : ids.size();
        var status = count > 0 ? ("Selected podcasts: " + count) : "Choose podcasts on your phone";
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2 - 30, Graphics.FONT_SMALL,
            "Min Radio", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2 + 10, Graphics.FONT_XTINY,
            status, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2 + 50, Graphics.FONT_XTINY,
            "Press Back when done", Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    function requestPodcastSelection() as Void {
        var params = {
            "client_id" => "minradio",
            "response_type" => "token",
            "redirect_uri" => MinRadioConst.RESULT_URL,
        };
        Communications.makeOAuthRequest(
            MinRadioConst.SYNC_PAGE_URL,
            params,
            MinRadioConst.RESULT_URL,
            Communications.OAUTH_RESULT_TYPE_URL,
            { MinRadioConst.SYNC_PARAM => MinRadioConst.SYNC_PARAM }
        );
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
