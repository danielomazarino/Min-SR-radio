import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

// Shown when the Media Player opens Min Radio to configure playback.
// Lists the downloaded episodes; selecting one starts playback of it (or "Play
// all" plays every downloaded episode in sync order).
class ConfigurePlaybackView extends WatchUi.View {
    private var mMenuShown as Boolean;
    private var mMessage as String;

    function initialize() {
        View.initialize();
        mMenuShown = false;
        mMessage = "";
    }

    function onShow() as Void {
        if (!mMenuShown) {
            var downloads = MinRadioStore.getDownloads();
            if (downloads.size() == 0) {
                mMessage = "No episodes yet\nChoose episodes on your phone\nPress START to sync";
            } else {
                var menu = new WatchUi.Menu2({:title => "Min Radio"});
                var keys = downloads.keys();
                for (var i = 0; i < keys.size(); i++) {
                    var info = downloads[keys[i]];
                    var refId = info["refId"];
                    var label = info["title"];
                    if (label == null || label.equals("")) {
                        label = info["programName"];
                    }
                    var sub = info["programName"];
                    menu.addItem(new WatchUi.MenuItem(
                        label.toString(),
                        sub == null ? null : sub.toString(),
                        refId,
                        null
                    ));
                }
                if (downloads.size() > 1) {
                    menu.addItem(new WatchUi.MenuItem("Play all", null, "all", null));
                }
                menu.addItem(new WatchUi.MenuItem("Skip interval", MinRadioStore.getSkipInterval().toString() + " s", "skip", null));
                WatchUi.pushView(menu, new ConfigurePlaybackDelegate(), WatchUi.SLIDE_IMMEDIATE);
            }
            mMenuShown = true;
        } else {
            WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        }
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_BLACK);
        dc.clear();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.drawText(dc.getWidth() / 2, dc.getHeight() / 2, Graphics.FONT_XTINY, mMessage,
            Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }
}

// Root input for the empty/downloaded playback view. Without a BehaviorDelegate
// the watch buttons do nothing while this view is open, so the user cannot
// leave with Back or reach the Music Providers sync menu.
class ConfigurePlaybackInputDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    function onBack() as Boolean {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        return true;
    }

    // The empty screen is the natural place to start a sync: press START
    // (select) and Garmin switches this provider into sync mode.
    function onSelect() as Boolean {
        Communications.startSync();
        return true;
    }

    function onMenu() as Boolean {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        return true;
    }
}

class ConfigurePlaybackDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    private function pushSkipMenu() as Void {
        var menu = new WatchUi.Menu2({:title => "Skip interval"});
        var current = MinRadioStore.getSkipInterval();
        var values = [15, 30, 45, 60];
        for (var i = 0; i < values.size(); i++) {
            var seconds = values[i];
            menu.addItem(new WatchUi.MenuItem(
                seconds.toString() + " s",
                seconds == current ? "current" : null,
                seconds,
                null
            ));
        }
        WatchUi.pushView(menu, new ConfigureSkipDelegate(), WatchUi.SLIDE_IMMEDIATE);
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == null) {
            return;
        }
        if (id.toString().equals("skip")) {
            pushSkipMenu();
            return;
        }
        if (id.equals("all")) {
            MinRadioStore.clearPlaylist();
        } else {
            // Start the WHOLE downloaded playlist at the chosen episode so
            // next/previous can skip between all downloaded podcasts.
            var refs = MinRadioStore.getQueueRefIds();
            var selected = -1;
            for (var i = 0; i < refs.size(); i++) {
                if (refs[i].toString().equals(id.toString())) {
                    selected = i;
                    break;
                }
            }
            var list = [] as Array;
            if (selected >= 0) {
                for (var i = 0; i < refs.size(); i++) {
                    list.add(refs[(selected + i) % refs.size()]);
                }
            } else {
                list.add(id);
            }
            MinRadioStore.setPlaylist(list);
        }
        Media.startPlayback(null);
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}

class ConfigureSkipDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id instanceof Number) {
            MinRadioStore.setSkipInterval(id as Number);
            Media.requestPlaybackProfileUpdate();
        }
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}
