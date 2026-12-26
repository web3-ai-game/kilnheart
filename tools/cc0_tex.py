#!/usr/bin/env python3
"""CC0 貼圖轉檔：模型 1K、可平鋪材質 1K（_c 基色、_n 法線、_m = AO/粗糙/金屬）、天空底圖與環境光。"""
import pathlib, re, sys
import numpy as np
from PIL import Image

R = pathlib.Path(__file__).resolve().parents[1]
S, OUT = R / "tools/src/cc0", R / "assets"
MODELS = dict(re.findall(r'(\w+)=\("(\w+)"', (R / "tools/blender/cc0.py").read_text()))
TEX = dict(t_mud="mud_cracked_dry_03", t_dirt="dry_ground_rocks", t_sand="gravelly_sand", t_cliff="cliff_side", t_conc="concrete_wall_008", t_conc2="concrete_layers_02", t_rust="rusty_metal_04", t_paint="green_metal_rust", t_plate="metal_plate")
tot = 0


def put(src, dst, res, q):
    global tot
    im = Image.open(src).convert("RGB")
    im = im.resize((res, res), Image.LANCZOS) if im.width != res else im
    im.save(OUT / dst, quality=q, method=6)
    tot += (OUT / dst).stat().st_size


for out, src in MODELS.items():
    d = S / "models" / src / "textures"
    small = 512 if out in ("tyre", "log", "snag", "stones", "box", "barrier_a", "barrier_b", "barrel_b") else 1024
    for k, pat, q in (("c", "*_diff_*", 82), ("n", "*_nor_gl_*", 84), ("m", "*_arm_*", 78)):
        f = sorted(d.glob(pat))
        if f: put(f[0], f"{out}_{k}.webp", small, q)
        else: print("缺", out, k, [x.name for x in d.iterdir()])
for out, src in TEX.items():
    for k, o, q in (("c", "diff", 82), ("n", "nor", 86), ("m", "arm", 78)): put(S / "tex" / f"{src}_{o}.jpg", f"{out}_{k}.webp", 1024, q)
print(round(tot / 1e6, 2), "MB")
