# Plotter

FancyZones-style window zones for the Cinnamon desktop.

## Using it
- Hold **Shift** while dragging a window: the active layout's zones appear on the monitor
  under the pointer, and the zone under the pointer lights up.
- Release the mouse to snap the window into that zone (dropping in a gap or at the screen
  edge picks the nearest zone). Let go of Shift first to drop the window where it is;
  **Esc** ends the drag in place.
- Drag to the line between zones to span them: every zone touching that spot lights up
  and the window stretches across them (sensitivity is in the settings; 0 turns it off).
- Add **Ctrl** while dragging (Shift + Ctrl) to span several zones: the window covers every
  zone from the one where you pressed Ctrl to the one under the pointer.
- Dragging a window Plotter snapped (with or without Shift) gives it back the size it had
  before snapping, with your grab point still under the mouse. Windows you've resized or
  maximized since are left alone. Can be turned off in the settings.
- **Super + Shift + Z** switches the layout of the monitor under the mouse and previews it for 3 seconds.

While Shift is held, Plotter moves the window itself instead of Cinnamon's window manager.
Muffin has a hard-coded "Shift = snap to edges" rule during moves that would otherwise
fight with the zones, and this also keeps Cinnamon's edge tiling out of the way.
- Pick a layout, the gaps, zone numbers and the hotkey in
  *System Settings → Extensions → Plotter*.

## Multiple monitors
The primary monitor uses the layout picked in the settings. Other monitors use it too until
you give them their own: press **Super + Shift + Z** or open the editor with the mouse on that
monitor. Per-monitor choices are remembered by connector name (e.g. `HDMI-1`), so they survive
rearranging screens. If monitors are plugged in or removed mid-drag or while editing, Plotter
ends the drag in place or closes the editor without saving.

## Appearance
Zone and highlight colours (with transparency), the horizontal and vertical gaps around and between zones, and zone numbers are in
*System Settings → Extensions → Plotter*.

## Layout editor
Press **Super + Shift + E** (or use *Edit current layout* / *Create a new layout* in the
settings) to edit layouts visually, on the monitor under the mouse.

| Action | Does |
|---|---|
| Click | Split the zone side by side |
| Shift + click | Split the zone top / bottom |
| Drag a line | Move a divider; the zones on both sides resize |
| Ctrl + click | Select / deselect zones |
| M | Merge the selected zones (they must form a rectangle) |
| Delete | Remove the selected zones |
| Ctrl + Z | Undo |
| H | Hide / show the toolbar |
| Esc | Clear the selection, or close without saving |

Splits and dividers snap to 0.5% steps and to nearby existing edges, so lines stay aligned.
Built-in templates are never changed: saving one creates a copy in your layouts.
Your own layouts can be saved in place or as a new layout.

## Layouts
Layouts are JSON. Zone `x`, `y`, `w`, `h` are fractions (0–1) of the screen area
(the screen minus panels), so a layout works at any resolution.

- `plotter@fscopel/templates.json`: built-in templates.
- `~/.config/plotter/layouts.json`: your own layouts. Created on first run with an example.
  Plotter reloads it as soon as you save it. A layout with the same `id` as a template replaces it.
  The settings page has a button that opens this file.

```json
{
    "layouts": [
        {
            "id": "my-layout",
            "name": "My layout",
            "zones": [
                { "x": 0.0, "y": 0, "w": 0.3, "h": 1 },
                { "x": 0.3, "y": 0, "w": 0.7, "h": 1 }
            ]
        }
    ]
}
```

Invalid layouts are skipped, and a desktop notification says why.

## Publishing to Cinnamon Spices
`./tools/build-spice.sh` assembles `dist/plotter@fscopel/` in the Spices layout (info.json,
README, screenshot, icon, translation template). Copy that folder into a fork of
`linuxmint/cinnamon-spices-extensions`, run `./validate-spice plotter@fscopel` there, and open
a pull request titled `Plotter: new extension`. A draft description is in
`spices/PULL_REQUEST.md`.

After changing user-facing strings, run `./tools/update-pot.sh` to regenerate the translation template.

## Development
The extension folder is symlinked into `~/.local/share/cinnamon/extensions/`.
After editing, reload it with:

    gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon \
      --method org.Cinnamon.ReloadXlet 'plotter@fscopel' 'EXTENSION'

Logs go to `~/.xsession-errors` (or Looking Glass: Super+L).
