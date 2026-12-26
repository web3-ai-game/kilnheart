#!/usr/bin/env python3
"""天空：上半球底圖 webp + 512×256 環境光 .hdr（RGBE 不壓縮）。sky_pack.py 來源名 輸出名"""
import pathlib, sys
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
R = pathlib.Path(__file__).resolve().parents[1]; src, out = sys.argv[1:3]
im = Image.open(R / f"tools/src/cc0/sky/{src}.jpg").convert("RGB"); w, h = im.size
im.crop((0, 0, w, int(h * .53))).resize((4096, 1086), Image.LANCZOS).save(R / f"assets/{out}.webp", quality=84, method=6)
a = np.load(R / f"tools/src/bake/{src}.npy"); m = a.max(-1); e = np.where(m > 1e-9, np.ceil(np.log2(np.maximum(m, 1e-9)) + 1e-6), -128); s = np.exp2(-e) * 256
rgbe = np.concatenate([np.clip(a * s[..., None], 0, 255), np.clip(e + 128, 0, 255)[..., None]], -1).astype(np.uint8)
(R / f"assets/{out}.hdr").write_bytes(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 256 +X 512\n" + rgbe.tobytes())
print(out, *(f"{(R / f'assets/{out}.{x}').stat().st_size // 1024} KB" for x in ("webp", "hdr")))
