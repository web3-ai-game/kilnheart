#!/bin/bash
# Blender 排隊：GPU 記憶體只夠一個工作，後來的等前一個做完。用法：run.sh script.py args…
D="$(cd "$(dirname "$0")" && pwd)"; L="$D/.lock"
while ! mkdir "$L" 2>/dev/null; do
  P=$(cat "$L/pid" 2>/dev/null); if [ -n "$P" ] && ! kill -0 "$P" 2>/dev/null; then rm -f "$L/pid"; rmdir "$L" 2>/dev/null; fi; sleep 2
done
echo $$ > "$L/pid"; trap 'rm -f "$L/pid"; rmdir "$L"' EXIT
S="$1"; shift; /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P "$D/$S" -- "$@" </dev/null 2>&1 | grep -E 'EXPORT-|Error|line [0-9]+, in|FAIL|rror:'
