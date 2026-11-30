// Plotter — FancyZones-style window zones for Cinnamon.
//
// Hold Shift while dragging a window: the active layout's zones appear on
// the monitor under the pointer, and dropping snaps the window into the
// highlighted zone.
//
// Layouts come from two JSON files with the same format:
//   templates.json                    built-in templates, shipped here
//   ~/.config/plotter/layouts.json    the user's own layouts (reloaded on save)
// Zone coordinates are fractions (0..1) of the monitor's work area, so every
// layout works at any resolution. A user layout with the same id as a
// template replaces it.

const { Clutter, Gio, GLib, Meta, St } = imports.gi;
const Main = imports.ui.main;
const Settings = imports.ui.settings;

const POLL_MS = 16;            // pointer/Shift polling interval while dragging
const PREVIEW_MS = 1200;       // how long the layout preview stays up
const RELOAD_DEBOUNCE_MS = 300;

const USER_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), 'plotter']);
const USER_FILE = GLib.build_filenamev([USER_DIR, 'layouts.json']);

const EXAMPLE_USER_FILE = {
    _help: 'Add your own layouts here. x, y, w, h are fractions (0 to 1) of the ' +
           'screen area. Save the file and Plotter picks the changes up right ' +
           'away; pick the layout in System Settings > Extensions > Plotter.',
    layouts: [
        {
            id: 'example-30-70',
            name: 'Example: 30 / 70',
            zones: [
                { x: 0.0, y: 0, w: 0.3, h: 1 },
                { x: 0.3, y: 0, w: 0.7, h: 1 },
            ],
        },
    ],
};

// ---- layouts -------------------------------------------------------------

function readJson(path) {
    const [ok, bytes] = GLib.file_get_contents(path);
    if (!ok)
        throw new Error(`could not read ${path}`);
    return JSON.parse(new TextDecoder().decode(bytes));
}

function isFraction(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

// Returns an error message, or null if the layout is usable.
function validateLayout(layout) {
    if (!layout || typeof layout.id !== 'string' || layout.id === '')
        return 'layout needs a non-empty "id"';
    if (!Array.isArray(layout.zones) || layout.zones.length === 0)
        return `layout "${layout.id}" needs at least one zone`;
    for (const [i, z] of layout.zones.entries()) {
        const ok = z && isFraction(z.x) && isFraction(z.y) &&
            isFraction(z.w) && isFraction(z.h) && z.w > 0 && z.h > 0 &&
            z.x + z.w <= 1.001 && z.y + z.h <= 1.001;
        if (!ok)
            return `layout "${layout.id}", zone ${i + 1}: x, y, w, h must be ` +
                   'fractions between 0 and 1 that stay inside the screen';
    }
    return null;
}

class LayoutStore {
    constructor(extensionPath, onChanged) {
        this._templatesPath = GLib.build_filenamev([extensionPath, 'templates.json']);
        this._onChanged = onChanged;
        this._monitor = null;
        this._reloadId = 0;
        this.layouts = [];
    }

    start() {
        this._ensureUserFile();
        this.reload();

        const file = Gio.File.new_for_path(USER_FILE);
        this._monitor = file.monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', () => this._scheduleReload());
    }

    stop() {
        if (this._monitor) {
            this._monitor.cancel();
            this._monitor = null;
        }
        if (this._reloadId) {
            GLib.source_remove(this._reloadId);
            this._reloadId = 0;
        }
    }

    get(id) {
        return this.layouts.find(l => l.id === id) || this.layouts[0] || null;
    }

    reload() {
        const templates = this._load(this._templatesPath, 'templates.json');
        const user = GLib.file_test(USER_FILE, GLib.FileTest.EXISTS)
            ? this._load(USER_FILE, '~/.config/plotter/layouts.json')
            : [];

        // User layouts replace templates with the same id; new ones go last.
        const byId = new Map(templates.map(l => [l.id, l]));
        for (const l of user)
            byId.set(l.id, l);
        this.layouts = [...byId.values()];
        this._onChanged();
    }

    _load(path, label) {
        let data;
        try {
            data = readJson(path);
        } catch (e) {
            Main.notifyError('Plotter: could not read layouts', `${label}: ${e.message}`);
            return [];
        }
        const list = Array.isArray(data.layouts) ? data.layouts : [];
        const valid = [];
        for (const layout of list) {
            const err = validateLayout(layout);
            if (err) {
                Main.notifyError('Plotter: skipped a layout', `${label}: ${err}`);
                continue;
            }
            valid.push({ id: layout.id, name: layout.name || layout.id, zones: layout.zones });
        }
        return valid;
    }

    _ensureUserFile() {
        if (GLib.file_test(USER_FILE, GLib.FileTest.EXISTS))
            return;
        GLib.mkdir_with_parents(USER_DIR, 0o755);
        GLib.file_set_contents(USER_FILE, JSON.stringify(EXAMPLE_USER_FILE, null, 4) + '\n');
    }

    _scheduleReload() {
        if (this._reloadId)
            GLib.source_remove(this._reloadId);
        this._reloadId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RELOAD_DEBOUNCE_MS, () => {
            this._reloadId = 0;
            this.reload();
            return GLib.SOURCE_REMOVE;
        });
    }
}

// ---- overlay -------------------------------------------------------------

// Zone rectangles in pixels for one monitor. Insetting the work area by half
// a gap, then each zone by half a gap, gives an even gap at the screen edges
// and between zones.
function computeZones(layout, monitorIndex, gap) {
    const ws = global.workspace_manager.get_active_workspace();
    const wa = ws.get_work_area_for_monitor(monitorIndex);
    const half = gap / 2;
    const ax = wa.x + half, ay = wa.y + half;
    const aw = wa.width - gap, ah = wa.height - gap;

    return layout.zones.map(z => {
        const x0 = Math.round(ax + z.x * aw);
        const y0 = Math.round(ay + z.y * ah);
        const x1 = Math.round(ax + (z.x + z.w) * aw);
        const y1 = Math.round(ay + (z.y + z.h) * ah);
        return {
            x: Math.round(x0 + half),
            y: Math.round(y0 + half),
            width: Math.max(1, x1 - x0 - gap),
            height: Math.max(1, y1 - y0 - gap),
        };
    });
}

function monitorAt(x, y) {
    for (const m of Main.layoutManager.monitors) {
        if (x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height)
            return m.index;
    }
    return Main.layoutManager.primaryIndex;
}

class ZoneOverlay {
    // title: optional text shown in the middle of the monitor (layout preview).
    constructor(zones, monitorIndex, { showNumbers, title }) {
        this.zones = zones;
        this.monitorIndex = monitorIndex;
        this.activeIndex = -1;

        this.actor = new St.Widget({
            reactive: false,
            x: 0,
            y: 0,
            width: global.stage.width,
            height: global.stage.height,
        });
        // Add to the stage first so children can be styled and measured.
        Main.uiGroup.add_child(this.actor);

        this._zoneActors = zones.map((z, i) => {
            const actor = new St.Widget({
                style_class: 'plotter-zone',
                reactive: false,
                x: z.x,
                y: z.y,
                width: z.width,
                height: z.height,
                layout_manager: new Clutter.BinLayout(),
            });
            if (showNumbers) {
                actor.add_child(new St.Label({
                    style_class: 'plotter-zone-label',
                    text: String(i + 1),
                    x_expand: true,
                    y_expand: true,
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER,
                }));
            }
            this.actor.add_child(actor);
            return actor;
        });

        if (title) {
            const m = Main.layoutManager.monitors[monitorIndex];
            const label = new St.Label({ style_class: 'plotter-preview-title', text: title });
            this.actor.add_child(label);
            // Centre on the monitor once the label knows its size.
            const [, natW] = label.get_preferred_width(-1);
            const [, natH] = label.get_preferred_height(-1);
            label.set_position(Math.round(m.x + (m.width - natW) / 2),
                Math.round(m.y + (m.height - natH) / 2));
        }
    }

    zoneIndexAt(x, y) {
        return this.zones.findIndex(z =>
            x >= z.x && x < z.x + z.width && y >= z.y && y < z.y + z.height);
    }

    setActive(index) {
        if (index === this.activeIndex)
            return;
        if (this.activeIndex >= 0)
            this._zoneActors[this.activeIndex].remove_style_class_name('plotter-zone-active');
        if (index >= 0)
            this._zoneActors[index].add_style_class_name('plotter-zone-active');
        this.activeIndex = index;
    }

    destroy() {
        this.actor.destroy();
    }
}

// ---- extension -----------------------------------------------------------

class Plotter {
    constructor(metadata) {
        this._metadata = metadata;
        this._signalIds = [];
        this._window = null;       // window currently being dragged
        this._pollId = 0;
        this._overlay = null;      // drag overlay
        this._preview = null;      // layout-switch preview
        this._previewId = 0;
        this._hotkeyName = `${metadata.uuid}-cycle`;
    }

    enable() {
        this.settings = new Settings.ExtensionSettings(this, this._metadata.uuid);
        this.settings.bind('layout', 'layoutId', () => this._showPreview());
        this.settings.bind('gap', 'gap');
        this.settings.bind('show-numbers', 'showNumbers');
        this.settings.bind('cycle-hotkey', 'cycleHotkey', () => this._bindHotkey());

        this._store = new LayoutStore(this._metadata.path, () => this._onLayoutsChanged());
        this._store.start();
        this._bindHotkey();

        const display = global.display;
        // Muffin emits (display, display, window, op) here, while other
        // versions emit (display, window, op): always take the last two.
        this._signalIds.push(display.connect('grab-op-begin', (...args) =>
            this._onGrabBegin(args[args.length - 2], args[args.length - 1])));
        this._signalIds.push(display.connect('grab-op-end',
            () => this._onGrabEnd()));
    }

    disable() {
        this._signalIds.forEach(id => global.display.disconnect(id));
        this._signalIds = [];
        Main.keybindingManager.removeHotKey(this._hotkeyName);
        this._stopPolling();
        this._destroyOverlay();
        this._hidePreview();
        this._store.stop();
        this.settings.finalize();
        this._window = null;
    }

    // Called by the "Open my layouts file" button in the settings.
    openLayoutsFile() {
        try {
            Gio.AppInfo.launch_default_for_uri(Gio.File.new_for_path(USER_FILE).get_uri(), null);
        } catch (e) {
            Main.notifyError('Plotter: could not open layouts file', e.message);
        }
    }

    // ---- layouts ----

    get _layout() {
        return this._store.get(this.layoutId);
    }

    _onLayoutsChanged() {
        const options = {};
        for (const l of this._store.layouts)
            options[l.name] = l.id;
        this.settings.setOptions('layout', options);

        // The chosen layout may have been removed or renamed.
        if (!this._store.layouts.some(l => l.id === this.layoutId) && this._store.layouts.length)
            this.settings.setValue('layout', this._store.layouts[0].id);
    }

    _bindHotkey() {
        Main.keybindingManager.removeHotKey(this._hotkeyName);
        Main.keybindingManager.addHotKey(this._hotkeyName, this.cycleHotkey,
            () => this._cycleLayout());
    }

    _cycleLayout() {
        const list = this._store.layouts;
        if (!list.length)
            return;
        const i = list.findIndex(l => l.id === this.layoutId);
        // setValue() doesn't fire the bind callback, so show the preview here.
        this.settings.setValue('layout', list[(i + 1) % list.length].id);
        this._showPreview();
    }

    _showPreview() {
        this._hidePreview();
        const layout = this._layout;
        if (!layout || this._window)
            return;
        const [x, y] = global.get_pointer();
        const monitorIndex = monitorAt(x, y);
        this._preview = new ZoneOverlay(computeZones(layout, monitorIndex, this.gap),
            monitorIndex, { showNumbers: this.showNumbers, title: layout.name });
        this._previewId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PREVIEW_MS, () => {
            this._previewId = 0;
            this._hidePreview();
            return GLib.SOURCE_REMOVE;
        });
    }

    _hidePreview() {
        if (this._previewId) {
            GLib.source_remove(this._previewId);
            this._previewId = 0;
        }
        if (this._preview) {
            this._preview.destroy();
            this._preview = null;
        }
    }

    // ---- drag tracking ----

    _onGrabBegin(window, op) {
        // Only mouse-driven moves; ignore resizes and keyboard moves.
        if (op !== Meta.GrabOp.MOVING)
            return;
        if (!window || window.get_window_type() !== Meta.WindowType.NORMAL)
            return;

        this._hidePreview();
        this._window = window;
        this._stopPolling();
        this._pollId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, POLL_MS, () => {
            this._update();
            return GLib.SOURCE_CONTINUE;
        });
        this._update();
    }

    _onGrabEnd() {
        if (!this._window)
            return;

        const window = this._window;
        const shiftHeld = this._isShiftHeld();
        const overlay = this._overlay;
        const zone = overlay && overlay.activeIndex >= 0 ? overlay.zones[overlay.activeIndex] : null;

        this._window = null;
        this._stopPolling();
        this._destroyOverlay();

        if (!shiftHeld || !zone)
            return;

        // Let Muffin finish the grab (and any edge tiling it decided on)
        // before we move the window, so our placement wins.
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
            this._snap(window, zone);
            return GLib.SOURCE_REMOVE;
        });
    }

    _stopPolling() {
        if (this._pollId) {
            GLib.source_remove(this._pollId);
            this._pollId = 0;
        }
    }

    _isShiftHeld() {
        const [, , mods] = global.get_pointer();
        return (mods & Clutter.ModifierType.SHIFT_MASK) !== 0;
    }

    _update() {
        const layout = this._layout;
        if (!layout || !this._isShiftHeld()) {
            this._destroyOverlay();
            return;
        }

        const [x, y] = global.get_pointer();
        const monitorIndex = monitorAt(x, y);
        if (!this._overlay || this._overlay.monitorIndex !== monitorIndex) {
            this._destroyOverlay();
            this._overlay = new ZoneOverlay(computeZones(layout, monitorIndex, this.gap),
                monitorIndex, { showNumbers: this.showNumbers });
        }
        this._overlay.setActive(this._overlay.zoneIndexAt(x, y));
    }

    _destroyOverlay() {
        if (this._overlay) {
            this._overlay.destroy();
            this._overlay = null;
        }
    }

    // ---- snapping ----

    _snap(window, zone) {
        try {
            if (window.get_maximized())
                window.unmaximize(Meta.MaximizeFlags.BOTH);
            // Undo Cinnamon edge tiling if the drop also triggered it.
            if (window.tile_mode !== undefined && window.tile_mode !== Meta.TileMode.NONE)
                window.tile(Meta.TileMode.NONE, false);
        } catch (e) {
            global.logError(`Plotter: could not untile window: ${e}`);
        }
        window.move_resize_frame(true, zone.x, zone.y, zone.width, zone.height);
    }
}

let plotter = null;
let extensionMeta = null;

function init(metadata) {
    extensionMeta = metadata;
}

function enable() {
    plotter = new Plotter(extensionMeta);
    plotter.enable();
}

function disable() {
    if (plotter) {
        plotter.disable();
        plotter = null;
    }
}
