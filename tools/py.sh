#!/bin/sh
# Einheitlicher Python-Starter für npm-Skripte. Das Projekt nutzt für Pillow
# und numpy die lokale .venv; auf Hosts ohne venv bleibt python3 der Fallback.
if [ -x .venv/bin/python ]; then
  exec .venv/bin/python "$@"
fi
exec python3 "$@"
