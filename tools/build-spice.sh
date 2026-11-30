#!/usr/bin/env bash
# Assemble the Cinnamon Spices folder for Plotter in dist/<uuid>/.
# Copy that folder into a fork of linuxmint/cinnamon-spices-extensions and
# run its ./validate-spice <uuid> before opening the pull request.
set -euo pipefail
cd "$(dirname "$0")/.."
UUID=plotter@fscopel
OUT="dist/$UUID"
rm -rf "$OUT"
mkdir -p "$OUT/files/$UUID/po"
cp spices/info.json spices/README.md screenshot.png "$OUT/"
for f in metadata.json extension.js editor.js templates.json settings-schema.json stylesheet.css icon.png; do
    cp "$UUID/$f" "$OUT/files/$UUID/"
done
cp "$UUID"/po/*.pot "$OUT/files/$UUID/po/"
cp "$UUID"/po/*.po "$OUT/files/$UUID/po/" 2>/dev/null || true
echo "Built $OUT:"
find "$OUT" -type f | sort | sed "s|^dist/||"
