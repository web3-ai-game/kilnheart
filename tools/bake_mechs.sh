#!/bin/bash
# 逐台烘焙並壓檔。用法：tools/bake_mechs.sh id…
cd "$(dirname "$0")/.."
for i in "$@"; do tools/blender/run.sh mechs.py bake $i; python3 tools/pack.py $i >/dev/null && python3 -c "from PIL import Image; Image.open('tools/src/thumb/$i.png').save('assets/thumb/$i.webp',quality=88,method=6)" && echo "PACKED $i"; done
