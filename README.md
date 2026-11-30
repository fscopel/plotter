# Plotter

FancyZones-style window zones for the Cinnamon desktop.

## Using it
- Hold **Shift** while dragging a window: the active layout's zones appear on the monitor
  under the pointer, and the zone under the pointer lights up.
- Release the mouse to snap the window into that zone. Let go of Shift first to drag normally.
- **Super + Shift + Z** switches to the next layout and briefly previews it.
- Pick a layout, the gap size, zone numbers and the hotkey in
  *System Settings → Extensions → Plotter*.

## Layouts
Layouts are JSON. Zone `x`, `y`, `w`, `h` are fractions (0–1) of the screen area
(the screen minus panels), so a layout works at any resolution.

- `plotter@fabio/templates.json`: built-in templates.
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

## Development
The extension folder is symlinked into `~/.local/share/cinnamon/extensions/`.
After editing, reload it with:

    gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon \
      --method org.Cinnamon.ReloadXlet 'plotter@fabio' 'EXTENSION'

Logs go to `~/.xsession-errors` (or Looking Glass: Super+L).
