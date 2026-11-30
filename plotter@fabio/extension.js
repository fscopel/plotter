// Plotter v0.1 — hold Shift while dragging a window to snap it into a zone.
//
// v0.1 uses one hard-coded layout (LAYOUT below) on every monitor.
// Zones are fractions of the monitor's work area (the screen minus panels),
// so the same layout works at any resolution.

const { Clutter, GLib, Meta, St } = imports.gi;
const Main = imports.ui.main;

// Gap in pixels around and between zones.
const GAP = 8;

// How often (ms) to check pointer position / Shift while dragging.
const POLL_MS = 16;

// "Priority grid": narrow left, wide centre, narrow right.
// x, y, w, h are fractions (0..1) of the work area.
const LAYOUT = [
    { x: 0.00, y: 0, w: 0.25, h: 1 },
    { x: 0.25, y: 0, w: 0.50, h: 1 },
    { x: 0.75, y: 0, w: 0.25, h: 1 },
];

class Plotter {
    constructor() {
        this._signalIds = [];
        this._window = null;       // window currently being dragged
        this._pollId = 0;
        this._overlay = null;      // full-screen container for zone actors
        this._zoneActors = [];
        this._zones = [];          // pixel rects for the current monitor
        this._monitorIndex = -1;
        this._activeIndex = -1;    // zone under the pointer
    }

    enable() {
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
        this._stopPolling();
        this._destroyOverlay();
        this._window = null;
    }

    // ---- drag tracking -------------------------------------------------

    _onGrabBegin(window, op) {
        // Only mouse-driven moves; ignore resizes and keyboard moves.
        if (op !== Meta.GrabOp.MOVING)
            return;
        if (!window || window.get_window_type() !== Meta.WindowType.NORMAL)
            return;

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
        const zone = this._activeIndex >= 0 ? this._zones[this._activeIndex] : null;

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
        if (!this._isShiftHeld()) {
            this._destroyOverlay();
            return;
        }

        const [x, y] = global.get_pointer();
        const monitorIndex = this._monitorAt(x, y);
        if (!this._overlay || monitorIndex !== this._monitorIndex)
            this._buildOverlay(monitorIndex);

        const index = this._zones.findIndex(z =>
            x >= z.x && x < z.x + z.width && y >= z.y && y < z.y + z.height);
        this._setActive(index);
    }

    // ---- geometry ------------------------------------------------------

    _monitorAt(x, y) {
        for (const m of Main.layoutManager.monitors) {
            if (x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height)
                return m.index;
        }
        return Main.layoutManager.primaryIndex;
    }

    _computeZones(monitorIndex) {
        const ws = global.workspace_manager.get_active_workspace();
        const wa = ws.get_work_area_for_monitor(monitorIndex);
        const half = GAP / 2;

        // Inset the whole area by half a gap, then each zone by half a gap:
        // gives an even GAP at screen edges and between zones.
        const ax = wa.x + half, ay = wa.y + half;
        const aw = wa.width - GAP, ah = wa.height - GAP;

        return LAYOUT.map(z => {
            const x0 = Math.round(ax + z.x * aw);
            const y0 = Math.round(ay + z.y * ah);
            const x1 = Math.round(ax + (z.x + z.w) * aw);
            const y1 = Math.round(ay + (z.y + z.h) * ah);
            return {
                x: x0 + half,
                y: y0 + half,
                width: x1 - x0 - GAP,
                height: y1 - y0 - GAP,
            };
        });
    }

    // ---- overlay -------------------------------------------------------

    _buildOverlay(monitorIndex) {
        this._destroyOverlay();
        this._monitorIndex = monitorIndex;
        this._zones = this._computeZones(monitorIndex);

        this._overlay = new St.Widget({
            reactive: false,
            x: 0,
            y: 0,
            width: global.stage.width,
            height: global.stage.height,
        });

        this._zoneActors = this._zones.map((z, i) => {
            const actor = new St.Widget({
                style_class: 'plotter-zone',
                reactive: false,
                x: z.x,
                y: z.y,
                width: z.width,
                height: z.height,
                layout_manager: new Clutter.BinLayout(),
            });
            actor.add_child(new St.Label({
                style_class: 'plotter-zone-label',
                text: String(i + 1),
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            this._overlay.add_child(actor);
            return actor;
        });

        Main.uiGroup.add_child(this._overlay);
        this._activeIndex = -1;
    }

    _destroyOverlay() {
        if (this._overlay) {
            this._overlay.destroy();
            this._overlay = null;
        }
        this._zoneActors = [];
        this._zones = [];
        this._monitorIndex = -1;
        this._activeIndex = -1;
    }

    _setActive(index) {
        if (index === this._activeIndex)
            return;
        if (this._activeIndex >= 0)
            this._zoneActors[this._activeIndex].remove_style_class_name('plotter-zone-active');
        if (index >= 0)
            this._zoneActors[index].add_style_class_name('plotter-zone-active');
        this._activeIndex = index;
    }

    // ---- snapping ------------------------------------------------------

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

function init(metadata) {
}

function enable() {
    plotter = new Plotter();
    plotter.enable();
}

function disable() {
    if (plotter) {
        plotter.disable();
        plotter = null;
    }
}
