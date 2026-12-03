Title: Plotter: new extension

## Plotter

Zone-based window snapping. Hold Shift while dragging a window and the zones of the
active layout appear on that monitor; dropping snaps the window into the highlighted zone.

- Drag to the line between zones (or Shift + Ctrl) to span several zones
- Restores a window's original size when it is dragged out of a zone
- Visual layout editor (split, resize, merge, delete zones), plus 9 templates
- Per-monitor layouts, keyed by connector name
- Settings for layout, hotkeys, colours, horizontal and vertical gaps, spanning distance and size restore
- All user-facing strings are translatable (po/plotter@fscopel.pot included)

### Notes for reviewers
- **Why it takes over Shift-drags:** Muffin snaps a window to screen and window edges
  while Shift is held during a move, which fights with the zones. When Shift is pressed
  mid-drag, Plotter ends Muffin's grab (`end_grab_op`) and moves the window itself
  with `Main.pushModal`. It checks every 16 ms that the mouse button is still down
  and releases the grab if not, so a missed release can't leave the desktop grabbed.
  Esc also ends the drag. Plain drags are only taken over for windows Plotter snapped,
  to restore their size (which Muffin can't do mid-move). Other drags are untouched.
- **Files written:** only `~/.config/plotter/layouts.json` (the user's layouts), plus the
  normal xlet settings. Nothing is written into the install directory. No network access,
  no external downloads, no binaries.
- **Tested on:** Cinnamon 6.6.9, X11, single monitor (5120×1440). Not tested on Wayland
  or with multiple physical monitors.
- Validated with `./validate-spice plotter@fscopel`.

Source: https://github.com/fscopel/plotter
