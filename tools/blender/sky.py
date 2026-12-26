"""讀 4K HDR，輸出縮小的線性 npy 供 sky_pack.py 使用，並印出太陽方位。"""
import bpy, sys, pathlib, numpy as np
R = pathlib.Path(__file__).resolve().parents[2]
for n in sys.argv[sys.argv.index("--") + 1:]:
    im = bpy.data.images.load(str(R / f"tools/src/cc0/sky/{n}.hdr")); im.colorspace_settings.name = "Non-Color"
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3]
    l = a.mean(-1); y, x = np.unravel_index(l.argmax(), l.shape); k = w // 512
    print("SKY", n, "太陽 u", round(x / w, 3), "仰角", round(90 - 180 * y / h, 1), "峰值", round(float(l.max())), "平均", np.round(a[: h // 2].mean((0, 1)), 3), "地平", np.round(a[int(h * .46):h // 2].mean((0, 1)), 3))
    b = np.minimum(a, 12).reshape(256, k, 512, k, 3).mean((1, 3)); np.save(R / "tools/src/bake" / f"{n}.npy", b)
