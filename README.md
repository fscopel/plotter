# Plotter

FancyZones-style window zones for the Cinnamon desktop.

## v0.1
- Hold **Shift** while dragging a window: the zones appear and the one under the pointer lights up.
- Release the mouse to snap the window into that zone. If you let go of Shift first, the drag behaves normally.
- One hard-coded layout (25% / 50% / 25% columns), edit `LAYOUT` and `GAP` in `plotter@fabio/extension.js`.
- Works on whichever monitor the pointer is on.

## Development
The extension folder is symlinked into `~/.local/share/cinnamon/extensions/`.
After editing, reload it with:

    gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon \
      --method org.Cinnamon.ReloadXlet 'plotter@fabio' 'EXTENSION'

Logs go to `~/.xsession-errors` (or Looking Glass: Super+L).
