import Toybox.Communications;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Media;
import Toybox.WatchUi;

// Shown when the Media Player opens Min Radio to configure playback.
// Top-level menu: Playlist (downloaded episodes + Play all), Settings (skip
// interval), Sync (pull the current playlist from the Min Radio app).
class ConfigurePlaybackView extends WatchUi.View {
    private var mMenuShown as Boolean;
    private var mMessage as String;

    function initialize() {
        View.initialize();
        mMenuShown = false;
        mMessage = "No episodes yet\nChoose episodes on your phone\nRun Sync to download them";
    }

    function onShow() as Void {
        if (!mMenuShown) {
            var downloads = MinRadioStore.getDownloads();
            var count = downloads.size();
            var countLabel = "No episodes yet";
            if (count == 1) {
                countLabel = "1 episode";
            } else if (count > 1) {
                countLabel = count.toString() + " episodes";
            }
            var menu = new WatchUi.Menu2({:title => "Min Radio"});
            menu.addItem(new WatchUi.MenuItem("Playlist", countLabel, "playlist", null));
            menu.addItem(new WatchUi.MenuItem("Settings", "Skip interval", "settings", null));
            menu.addItem(new WatchUi.MenuItem("Sync", "Get playlist from phone", "sync", null));
            WatchUi.pushView(menu, new ConfigurePlaybackDelegate(), WatchUi.SLIDE_IMMEDIATE);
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

// Root input for the initial playback view. Without a BehaviorDelegate the
// watch buttons do nothing while this view is open, so the user cannot leave.
class ConfigurePlaybackInputDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    function onBack() as Boolean {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        return true;
    }

    // START on any fallback empty screen also starts a sync.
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

    private function pushPlaylistMenu() as Void {
        var menu = new WatchUi.Menu2({:title => "Playlist"});
        var refs = MinRadioStore.getQueueRefIds();
        var count = 0;
        for (var i = 0; i < refs.size(); i++) {
            var refId = refs[i].toString();
            var info = MinRadioStore.findDownloadByRefId(refId);
            if (info != null) {
                var label = info["title"];
                if (label == null || label.toString().equals("")) {
                    label = info["programName"];
                }
                var sub = info["programName"];
                menu.addItem(new WatchUi.MenuItem(
                    label == null ? "Episode" : label.toString(),
                    sub == null ? null : sub.toString(),
                    refId,
                    null
                ));
                count++;
            }
        }
        if (count == 0) {
            menu.addItem(new WatchUi.MenuItem("No episodes yet", "Use Sync to add episodes", "noop", null));
        } else {
            menu.addItem(new WatchUi.MenuItem("Play all", "Every downloaded episode", "all", null));
        }
        WatchUi.pushView(menu, new ConfigurePlaylistDelegate(), WatchUi.SLIDE_IMMEDIATE);
    }

    private function pushSettingsMenu() as Void {
        var menu = new WatchUi.Menu2({:title => "Settings"});
        var current = MinRadioStore.getSkipInterval();
        var skipItem = new WatchUi.MenuItem("Skip interval", current.toString() + " s", "skip", null);
        menu.addItem(skipItem);
        WatchUi.pushView(menu, new ConfigureSettingsDelegate(skipItem), WatchUi.SLIDE_IMMEDIATE);
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == null) {
            return;
        }
        var key = id.toString();
        if (key.equals("playlist")) {
            pushPlaylistMenu();
        } else if (key.equals("settings")) {
            pushSettingsMenu();
        } else if (key.equals("sync")) {
            Communications.startSync();
        }
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}

class ConfigurePlaylistDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == null) {
            return;
        }
        var key = id.toString();
        if (key.equals("noop")) {
            return;
        }
        var refs = MinRadioStore.getQueueRefIds();
        var list = [] as Array;
        if (key.equals("all")) {
            for (var i = 0; i < refs.size(); i++) {
                list.add(refs[i].toString());
            }
        } else {
            // Start the WHOLE downloaded playlist at the chosen episode so
            // next/previous can skip between all downloaded podcasts.
            var selected = -1;
            for (var i = 0; i < refs.size(); i++) {
                if (refs[i].toString().equals(key)) {
                    selected = i;
                    break;
                }
            }
            if (selected >= 0) {
                for (var i = 0; i < refs.size(); i++) {
                    list.add(refs[(selected + i) % refs.size()].toString());
                }
            } else {
                list.add(key);
            }
        }
        if (list.size() == 0) {
            return;
        }
        MinRadioStore.setPlaylist(list);
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
        Media.startPlayback(null);
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}

class ConfigureSettingsDelegate extends WatchUi.Menu2InputDelegate {
    private var mSkipItem as WatchUi.MenuItem;

    function initialize(skipItem as WatchUi.MenuItem) {
        Menu2InputDelegate.initialize();
        mSkipItem = skipItem;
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
        WatchUi.pushView(menu, new ConfigureSkipDelegate(mSkipItem), WatchUi.SLIDE_IMMEDIATE);
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id != null && id.toString().equals("skip")) {
            pushSkipMenu();
        }
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}

class ConfigureSkipDelegate extends WatchUi.Menu2InputDelegate {
    private var mSkipItem as WatchUi.MenuItem;

    function initialize(skipItem as WatchUi.MenuItem) {
        Menu2InputDelegate.initialize();
        mSkipItem = skipItem;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id instanceof Number) {
            var seconds = id as Number;
            MinRadioStore.setSkipInterval(seconds);
            // Update the Settings row immediately; it stays on the stack
            // behind the picker, so returning shows the new value at once.
            mSkipItem.setSubLabel(seconds.toString() + " s");
            Media.requestPlaybackProfileUpdate();
        }
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}
