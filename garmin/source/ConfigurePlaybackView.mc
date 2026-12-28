import Toybox.Communications;
import Toybox.Lang;
import Toybox.Graphics;
import Toybox.System;
import Toybox.Media;
import Toybox.WatchUi;

// Initial playback-configuration view. Rebuilt every time it is shown so the
// downloaded-episode count is current after returning from a sync.
class PlaybackMenu extends WatchUi.Menu2 {
    private var mItemCount as Number;

    function initialize() {
        Menu2.initialize({:title => "Min Radio"});
        mItemCount = 0;
        fill();
    }

    function onShow() as Void {
        while (mItemCount > 0) {
            deleteItem(0);
            mItemCount--;
        }
        fill();
        Menu2.onShow();
    }

    private function add(item as WatchUi.MenuItem) as Void {
        addItem(item);
        mItemCount++;
    }

    private function fill() as Void {
        var downloads = MinRadioStore.getDownloads();
        var count = downloads.size();
        var countLabel = "No episodes yet";
        if (count == 1) {
            countLabel = "1 episode";
        } else if (count > 1) {
            countLabel = count.toString() + " episodes";
        }
        add(new WatchUi.MenuItem("Playlist", countLabel, "playlist", null));
        add(new WatchUi.MenuItem("Settings", "Skip interval", "settings", null));
        add(new WatchUi.MenuItem("Sync", "Get playlist from phone", "sync", null));
        add(new WatchUi.MenuItem("About", "Version 1.13.1", "about", null));
        setFocus(0);
    }
}

class ConfigurePlaybackDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    private function pushPlaylistMenu() as Void {
        var rowHeight = (System.getDeviceSettings().screenWidth * 0.30).toNumber();
        if (rowHeight < 72) { rowHeight = 72; }
        var menu = new WatchUi.CustomMenu(rowHeight, Graphics.COLOR_BLACK, {});
        var refs = MinRadioStore.getVisibleQueueRefIds();
        var count = 0;
        for (var i = 0; i < refs.size(); i++) {
            var refId = refs[i].toString();
            var info = MinRadioStore.findDownloadByRefId(refId);
            if (info != null && !(MinRadioStore.hideCompleted() && MinRadioStore.isCompleted(refId))) {
                var label = info["title"];
                if (label == null || label.toString().equals("")) {
                    label = info["programName"];
                }
                var sub = info["programName"];
                menu.addItem(new PlaylistArtworkItem(
                    label == null ? "Episode" : label.toString(),
                    sub == null ? "" : sub.toString(), refId, refId));
                count++;
            }
        }
        if (count == 0) {
            menu.addItem(new PlaylistArtworkItem("No episodes yet", "Use Sync to add episodes", "noop", null));
        } else {
            menu.addItem(new PlaylistArtworkItem("Play all", "Every downloaded episode", "all", null));
        }
        WatchUi.pushView(menu, new ConfigurePlaylistDelegate(), WatchUi.SLIDE_IMMEDIATE);
    }

    private function pushSettingsMenu() as Void {
        var menu = new WatchUi.Menu2({:title => "Settings"});
        var current = MinRadioStore.getSkipInterval();
        var skipItem = new WatchUi.MenuItem("Skip interval", current.toString() + " s", "skip", null);
        menu.addItem(skipItem);
        var completedItem = new WatchUi.MenuItem("Hide completed", MinRadioStore.hideCompleted() ? "On" : "Off", "completed", null);
        menu.addItem(completedItem);
        WatchUi.pushView(menu, new ConfigureSettingsDelegate(skipItem, completedItem), WatchUi.SLIDE_IMMEDIATE);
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
        } else if (key.equals("about")) {
            var menu = new WatchUi.Menu2({:title => "About"});
            menu.addItem(new WatchUi.MenuItem("Min Radio watch", "Version 1.13.1", "about-info", null));
            WatchUi.pushView(menu, new AboutDelegate(), WatchUi.SLIDE_IMMEDIATE);
        }
    }

    function onBack() as Void {
        if (MinRadioStore.getDownloads().size() > 0) {
            WatchUi.popView(WatchUi.SLIDE_RIGHT);
        } else {
            Media.startPlayback(null);
        }
    }
}

// Read the stored image only while the row is drawn. This avoids holding
// every bitmap in memory and never makes network requests while scrolling.
class PlaylistArtworkItem extends WatchUi.CustomMenuItem {
    private var mEpisodeLabel as String;
    private var mEpisodeSub as String;
    private var mEpisodeRef as String or Null;

    function initialize(label as String, sub as String, id as String, refId as String or Null) {
        CustomMenuItem.initialize(id, {});
        mEpisodeLabel = label;
        mEpisodeSub = sub;
        mEpisodeRef = refId;
    }

    private function fit(dc as Graphics.Dc, text as String, font as Graphics.FontType, width as Number) as String {
        var out = text;
        while (out.length() > 0 && dc.getTextWidthInPixels(out, font) > width) {
            out = out.substring(0, out.length() - 1);
        }
        return out;
    }

    function draw(dc as Graphics.Dc) as Void {
        dc.setColor(isFocused() ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_BLACK, Graphics.COLOR_BLACK);
        dc.clear();
        var side = dc.getHeight() - 16;
        if (side > 65) { side = 65; }
        var x = dc.getWidth() / 9;
        var y = (dc.getHeight() - side) / 2;
        // A stored image may be unavailable, corrupt, or fail to allocate
        // graphics memory. Never let a cover failure bring down the menu.
        var drawn = false;
        try {
            var art = mEpisodeRef == null ? null : MinRadioStore.getArtworkBitmap(mEpisodeRef);
            if (art != null && art.getWidth() > 0 && art.getHeight() > 0) {
                var transform = new Graphics.AffineTransform();
                transform.scale(side.toFloat() / art.getWidth(), side.toFloat() / art.getHeight());
                dc.drawBitmap2(x, y, art, {:transform => transform});
                drawn = true;
            }
        } catch (e) {
            drawn = false;
        }
        if (!drawn) {
            // Draw the placeholder with primitives. It needs no bitmap load,
            // scaling buffer or additional request.
            dc.setColor(Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
            dc.fillRectangle(x, y, side, side);
            dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
            dc.fillRectangle(x + side / 3, y + side / 3, side / 10 + 1, side / 3);
            dc.fillRectangle(x + side / 2, y + side / 4, side / 10 + 1, side / 2);
        }
        var textX = x + side + 8;
        var available = dc.getWidth() - textX - x;
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(textX, dc.getHeight() / 4, Graphics.FONT_SMALL,
            fit(dc, mEpisodeLabel, Graphics.FONT_SMALL, available), Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.drawText(textX, dc.getHeight() * 3 / 4, Graphics.FONT_XTINY,
            fit(dc, mEpisodeSub, Graphics.FONT_XTINY, available), Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        if (mEpisodeRef != null && available > 0) {
            try {
                var completed = MinRadioStore.isCompleted(mEpisodeRef);
                var duration = MinRadioStore.getDuration(mEpisodeRef);
                var position = MinRadioStore.getPlaybackPosition(mEpisodeRef);
                if (completed || (duration > 0 && position > 0)) {
                    var fraction = completed ? 1.0 : position.toFloat() / duration.toFloat();
                    if (fraction > 1.0) { fraction = 1.0; }
                    // Keep the bar inside the row and tall enough to see.
                    var barY = dc.getHeight() - 12;
                    dc.setColor(Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
                    dc.fillRectangle(textX, barY, available, 6);
                    dc.setColor(0x80CBC4, Graphics.COLOR_TRANSPARENT);
                    var filled = (available * fraction).toNumber();
                    if (filled < 2) { filled = 2; }
                    dc.fillRectangle(textX, barY, filled, 6);
                } else if (position > 0) {
                    // Without a duration there is no meaningful percentage.
                    dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
                    dc.drawText(textX, dc.getHeight() - 9, Graphics.FONT_XTINY,
                        "Started", Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
                }
            } catch (e) {}
        }
    }
}

class AboutDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() { Menu2InputDelegate.initialize(); }
    function onSelect(item as WatchUi.MenuItem) as Void {}
    function onBack() as Void { WatchUi.popView(WatchUi.SLIDE_IMMEDIATE); }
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
        var refs = MinRadioStore.getVisibleQueueRefIds();
        var list = [] as Array;
        if (key.equals("all")) {
            for (var i = 0; i < refs.size(); i++) {
                list.add(refs[i].toString());
            }
            if (list.size() == 0) {
                return;
            }
            MinRadioStore.setPlaylist(list);
            Media.startPlayback(list[0].toString());
            return;
        }
        // Start the whole downloaded playlist at the chosen episode so
        // next/previous can skip between all downloaded podcasts. The chosen
        // ref is also passed to getContentDelegate() as the start marker.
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
            MinRadioStore.setPlaylist(list);
            Media.startPlayback(refs[selected].toString());
        } else {
            list.add(key);
            MinRadioStore.setPlaylist(list);
            Media.startPlayback(key);
        }
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);
    }
}

class ConfigureSettingsDelegate extends WatchUi.Menu2InputDelegate {
    private var mSkipItem as WatchUi.MenuItem;
    private var mCompletedItem as WatchUi.MenuItem;

    function initialize(skipItem as WatchUi.MenuItem, completedItem as WatchUi.MenuItem) {
        Menu2InputDelegate.initialize();
        mSkipItem = skipItem;
        mCompletedItem = completedItem;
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
        } else if (id != null && id.toString().equals("completed")) {
            var enabled = !MinRadioStore.hideCompleted();
            MinRadioStore.setHideCompleted(enabled);
            mCompletedItem.setSubLabel(enabled ? "On" : "Off");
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
