#!/usr/bin/env python3
"""極地暮光天空：借 CC0 雲圖的雲形，重新配成深藍天頂、桃色日暈與反日側的粉紫帶。輸出 assets/sky_polar.webp（上半球）與 .hdr（環境光）。極光由 world_snow.js 即時畫。"""
import pathlib
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
R = pathlib.Path(__file__).resolve().parents[1]; SUN = (.66, 9)            # 太陽在底圖的 u 與仰角，對應 world_snow.js 的 ENV.snow
im = Image.open(R / "tools/src/cc0/sky/evening_road_01_puresky.jpg").convert("RGB"); mix = lambda a, b, t: a + (b - a) * t[..., None]
V = lambda *c: np.array(c, np.float32)


def grade(w, h):
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); L = a @ (.2126, .7152, .0722)
    el = np.broadcast_to(90 - 180 * (np.arange(h)[:, None] + .5) / h, (h, w)); u = (np.arange(w)[None] + .5) / w; t = np.radians(el); m = np.radians(SUN[1]); da = np.cos((u - SUN[0]) * 2 * np.pi)
    ang = np.degrees(np.arccos(np.clip(np.sin(t) * np.sin(m) + np.cos(t) * np.cos(m) * da, -1, 1))); near = np.exp(-ang / 38); e = np.maximum(el, 0)
    c = mix(V(.30, .46, .66), V(.050, .115, .27), 1 - np.exp(-e / 24)); c = mix(c, V(.46, .36, .50), .75 * np.exp(-((e - 9) / 7) ** 2) * (.5 - .5 * da)); c = mix(c, V(.16, .23, .37), .8 * np.exp(-e / 3.2) * (.5 - .5 * da))
    c = c + (np.exp(-ang / 16) * 1.1)[..., None] * V(1.0, .52, .24) + (np.exp(-e / 7) * np.maximum(da, 0) ** 2 * .75)[..., None] * V(1.0, .47, .20) + (np.exp(-ang / 3.2) * 3)[..., None] * V(1, .72, .42)
    red = a[..., 0] / np.maximum(a[..., 2], 1e-3); cloud = np.clip((red - .38) / .75, 0, 1) ** 1.2 * np.clip(L * 1.4, .1, 1) * np.clip(e / 6, 0, 1)
    c = mix(c, V(.34, .32, .42) * 1.0 + near[..., None] * V(1.5, .74, .42), np.clip(cloud * .85, 0, .8))
    return np.where(el[..., None] > 0, c, V(.42, .50, .62) * (1 + .4 * np.exp(el / 14))[..., None])     # 地平線下是雪地反光


c = grade(4096, 2048)[:1086]; c = c / (1 + np.maximum(c - .6, 0) * .55); s = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - .055); s += (np.random.default_rng(1).random(s.shape) - .5) / 255
Image.fromarray((np.clip(s, 0, 1) * 255 + .5).astype(np.uint8)).save(R / "assets/sky_polar.webp", quality=88, method=6)
a = grade(512, 256); m = a.max(-1); e = np.ceil(np.log2(m) + 1e-6); q = np.concatenate([np.clip(a * (np.exp2(-e) * 256)[..., None], 0, 255), (e + 128)[..., None]], -1).astype(np.uint8)
(R / "assets/sky_polar.hdr").write_bytes(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 256 +X 512\n" + q.tobytes())
print("平均", a[:128].mean((0, 1)).round(3), (R / "assets/sky_polar.webp").stat().st_size // 1024, "KB")
