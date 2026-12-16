import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

// Audio Content Provider app: Min Radio shows up as a music source on the
// Forerunner 965 and downloads the latest episode of the podcasts chosen on
// the Min Radio Garmin page.
class MinRadioApp extends Application.AudioContentProviderApp {
    function initialize() {
        AudioContentProviderApp.initialize();
    }

    function onStart(state as Dictionary or Null) as Void {
        Communications.registerForOAuthMessages(method(:onOAuthMessage));
    }

    // Callback for the Garmin Connect web-view flow. The garmin.html page
    // redirects to http://localhost?sync=<ids>, and Garmin returns that value.
    function onOAuthMessage(message as Communications.OAuthMessage) as Void {
        if (message == null || message.data == null) {
            return;
        }
        var data = message.data as Dictionary;
        if (!data.hasKey(MinRadioConst.SYNC_PARAM)) {
            return;
        }
        var v = data[MinRadioConst.SYNC_PARAM];
        if (v == null) {
            return;
        }
        var spec = v.toString();
        if (spec.length() > 0) {
            MinRadioStore.setSyncSpec(spec);
            MinRadioStore.clearPlaylist();
            WatchUi.requestUpdate();
        }
    }

    function getContentDelegate(args as Application.PersistableType) as Media.ContentDelegate {
        return new ContentDelegate();
    }

    function getSyncDelegate() as Communications.SyncDelegate or Null {
        return new SyncDelegate();
    }

    function getPlaybackConfigurationView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        return [new ConfigurePlaybackView()];
    }

    function getSyncConfigurationView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        return [new ConfigureSyncView()];
    }

    function getProviderIconInfo() as Media.ProviderIconInfo or Null {
        return new Media.ProviderIconInfo(Rez.Drawables.Logo, 0x1E9E96);
    }
}
