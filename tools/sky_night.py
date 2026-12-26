#!/usr/bin/env python3
"""夜空：把 CC0 黃昏雲圖調成月光雲層，地平線加上廠區煙塵的橘光。輸出 assets/sky_night.webp（上半球）與 .hdr（環境光）。"""
import pathlib
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
R = pathlib.Path(__file__).resolve().parents[1]; MOON = (.66, 33)          # 月亮在底圖的 u 與仰角，對應 world3.js 的 ENV.kiln
im = Image.open(R / "tools/src/cc0/sky/evening_road_01_puresky.jpg").convert("RGB")


def grade(w, h):
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); L = a @ (.2126, .7152, .0722)
    el = 90 - 180 * (np.arange(h)[:, None] + .5) / h; u = (np.arange(w)[None] + .5) / w; t = np.radians(el); m = np.radians(MOON[1])
    ang = np.degrees(np.arccos(np.clip(np.sin(t) * np.sin(m) + np.cos(t) * np.cos(m) * np.cos((u - MOON[0]) * 2 * np.pi), -1, 1)))
    red = a[..., 0] / np.maximum(a[..., 2], 1e-3); cloud = np.clip((red - .35) / .75, 0, 1) ** 1.3 * np.clip(L * 1.5, .1, 1)            # 雲偏白、天偏藍，用紅藍比分開
    hz = np.exp(-np.maximum(el, 0) / 9); lit = .16 + .9 * np.exp(-ang / 26) + 1.6 * np.exp(-ang / 7)
    glow = (.55 + .45 * np.sin(u * 2 * np.pi * 3 + 1.1) * np.sin(u * 2 * np.pi * 2 + .4)) * hz
    c = (.010, .016, .034) * np.ones((h, w, 1)) * (.6 + 1.5 * np.exp(-ang / 30))[..., None] + (cloud * lit)[..., None] * (.105, .135, .185) + (cloud * hz * 1.1 + glow)[..., None] * (.150, .058, .022)
    return np.where(el[..., None] > 0, c, np.array([.030, .017, .011]) * (1 + 2.2 * np.exp(el / 14))[..., None])


c = grade(4096, 2048)[:1086]; s = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - .055); s += (np.random.default_rng(1).random(s.shape) - .5) / 255
Image.fromarray((np.clip(s, 0, 1) * 255 + .5).astype(np.uint8)).save(R / "assets/sky_night.webp", quality=88, method=6)
a = grade(512, 256); m = a.max(-1); e = np.ceil(np.log2(m) + 1e-6); q = np.concatenate([np.clip(a * (np.exp2(-e) * 256)[..., None], 0, 255), (e + 128)[..., None]], -1).astype(np.uint8)
(R / "assets/sky_night.hdr").write_bytes(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 256 +X 512\n" + q.tobytes())
print("平均", a[:128].mean((0, 1)).round(3), (R / "assets/sky_night.webp").stat().st_size // 1024, "KB")
