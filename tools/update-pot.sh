#!/usr/bin/env bash
# Regenerate plotter@fscopel/po/plotter@fscopel.pot from the JS sources,
# settings-schema.json and metadata.json.
set -euo pipefail
cd "$(dirname "$0")/../plotter@fscopel"
UUID=plotter@fscopel
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
xgettext --language=JavaScript --from-code=UTF-8 --keyword=_ --add-comments=Translators \
    --package-name="$UUID" --msgid-bugs-address=https://github.com/fscopel/plotter/issues \
    --output="$TMP/js.pot" extension.js editor.js
python3 -I - "$TMP/json.pot" <<'PY'
import json, sys
def esc(s): return s.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n')
entries = [(f'metadata.json->{k}', json.load(open('metadata.json'))[k]) for k in ('name', 'description')]
for key, v in json.load(open('settings-schema.json')).items():
    for field in ('description', 'tooltip', 'units'):
        if isinstance(v, dict) and v.get(field):
            entries.append((f'settings-schema.json->{key}->{field}', v[field]))
seen = {}
for ref, s in entries:
    seen.setdefault(s, []).append(ref)
out = ['msgid ""', 'msgstr ""', '"Content-Type: text/plain; charset=UTF-8\\n"', '']
for s, refs in seen.items():
    out += [f'#. {r}' for r in refs] + [f'msgid "{esc(s)}"', 'msgstr ""', '']
open(sys.argv[1], 'w').write('\n'.join(out))
PY
mkdir -p po
msgcat --use-first "$TMP/js.pot" "$TMP/json.pot" -o "po/$UUID.pot"
sed -i 's/charset=CHARSET/charset=UTF-8/' "po/$UUID.pot"
echo "po/$UUID.pot: $(grep -c '^msgid "' "po/$UUID.pot") entries"
