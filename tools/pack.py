#!/usr/bin/env python3
"""把 Blender 烘出的 npy 壓成 assets/*.webp。用法：pack.py 名稱 [最大邊長]"""
import pathlib, sys
import numpy as np
from PIL import Image

R = pathlib.Path(__file__).resolve().parents[1]
name, res = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 0
for k, q in (("c", 86), ("m", 82), ("n", 90), ("p", 80)):
    if not (R / "tools/src/bake" / f"{name}_{k}.npy").exists(): continue        # p 只有機甲有：塗裝遮罩
    im = Image.fromarray(np.load(R / "tools/src/bake" / f"{name}_{k}.npy"))
    r = min(res or im.width, 1024 if k in "mp" else 9999)      # 遮罩與粗糙度半解析度就夠
    if im.width > r: im = im.resize((r, r), Image.LANCZOS)
    f = R / "assets" / f"{name}_{k}.webp"
    im.save(f, quality=q, method=6)
    print(f.name, im.width, f.stat().st_size // 1024, "KB")
