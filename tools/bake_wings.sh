#!/bin/bash
# 伴機烘焙並壓檔。用法：tools/bake_wings.sh id…（先跑 node tools/dump_spec.mjs）
cd "$(dirname "$0")/.."
tools/blender/run.sh wings.py bake "$@"
for i in "$@"; do python3 tools/pack.py gun_w_$i >/dev/null && python3 -c "from PIL import Image; Image.open('tools/src/thumb/gun_w_$i.png').save('assets/thumb/gun_w_$i.webp',quality=88,method=6)" && echo "PACKED $i"; done
