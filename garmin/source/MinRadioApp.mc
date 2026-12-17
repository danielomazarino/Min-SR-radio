import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

// Audio Content Provider app: Min Radio shows up as a music source on the
// Forerunner 965 and mirrors the episode playlist built in the Min Radio app
// (published to the relay topic in Constants.mc).
class MinRadioApp extends Application.AudioContentProviderApp {
    function initialize() {
        AudioContentProviderApp.initialize();
    }

    function getContentDelegate(args as Application.PersistableType) as Media.ContentDelegate {
        var startRef = args instanceof String ? args.toString() : null;
        return new ContentDelegate(startRef);
    }

    function getSyncDelegate() as Communications.SyncDelegate or Null {
        return new SyncDelegate();
    }

    function getPlaybackConfigurationView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        return [new PlaybackMenu(), new ConfigurePlaybackDelegate()];
    }

    function getSyncConfigurationView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        return [new ConfigureSyncView(), new ConfigureSyncDelegate()];
    }

    function getProviderIconInfo() as Media.ProviderIconInfo or Null {
        return new Media.ProviderIconInfo(Rez.Drawables.Logo, 0x1E9E96);
    }
}
