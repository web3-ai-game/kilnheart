#!/usr/bin/env python3
"""上線前把靜態檔瘦身。只寫到輸出資料夾，不碰原始 assets/。
模型：頂點座標、法線、貼圖座標捨入到肉眼看不出的格子（仍是標準 float32 GLB，載入端不用改），gzip 才壓得動。
貼圖：低畫質檔與遠處機體只要一半或四分之一尺寸，預先縮好放 assets/h、assets/q，手機不必下載全尺寸再丟掉。
文字、模型、環境光另存一份 .gz，server.py 直接送出，不在線上即時壓縮。
用法：deploy/slim.py 輸出資料夾 [只處理檔名含此字串的模型]"""
import gzip, json, math, os, struct, sys
from array import array
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DIRS = ("js", "img", "assets", "vendor", "voice")
FILES = ("index.html", "privacy.html", "style.css", "hud.css")
GZ = {".glb", ".hdr", ".js", ".mjs", ".css", ".html", ".json"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def grid(values, key):
    """格子取 2 的次方，捨入後尾數多為零。座標誤差 ≤ 物件尺寸的 1/131072，法線 ≤ 0.03 度，貼圖座標 ≤ 1/32768"""
    if key == "NORMAL": return 2.0 ** -11
    if key.startswith("TEXCOORD"): return 2.0 ** -14
    span = max((abs(v) for v in values), default=0) or 1
    return 2.0 ** (math.ceil(math.log2(span)) - 16)


def slim(data):
    if data[:4] != b"glTF": raise ValueError("不是 GLB")
    n = struct.unpack("<I", data[12:16])[0]
    doc, head = json.loads(data[20:20 + n]), 20 + n + 8
    out, seen = bytearray(data), set()
    for mesh in doc.get("meshes", []):
        for prim in mesh["primitives"]:
            for key, i in prim["attributes"].items():
                acc = doc["accessors"][i]
                if i in seen or acc["componentType"] != 5126 or not (key in ("POSITION", "NORMAL") or key.startswith("TEXCOORD")): continue
                seen.add(i); view = doc["bufferViews"][acc["bufferView"]]; w = WIDTH[acc["type"]]
                if view.get("byteStride", w * 4) != w * 4 or "sparse" in acc: raise ValueError("沒處理過的排列方式")
                at = head + view.get("byteOffset", 0) + acc.get("byteOffset", 0); size = acc["count"] * w * 4
                a = array("f"); a.frombytes(data[at:at + size]); g = grid(a, key)
                out[at:at + size] = array("f", [round(v / g) * g + 0.0 for v in a]).tobytes()
    return bytes(out)


def shrink(src, base, name):
    """尺寸規則與 js/look.js 的 tex() 一致：寬度砍半，最小 512；天空與特效圖永遠用原尺寸"""
    if name.startswith(("sky", "puff", "fx")): return
    with Image.open(src) as im:
        im.load(); q = 92 if src.stem.endswith("_n") else 86
        for cut, d in ((1, "h"), (2, "q")):
            w = max(512, im.width >> cut); to = base / d / name; to.parent.mkdir(parents=True, exist_ok=True)
            if w >= im.width: to.write_bytes(src.read_bytes()); continue
            im.resize((w, im.height * w // im.width), Image.LANCZOS).save(to, quality=q, method=4)


def one(job):
    src, dst = job; dst.parent.mkdir(parents=True, exist_ok=True); raw = src.read_bytes()
    data = slim(raw) if src.suffix == ".glb" else raw
    if src == ROOT / "js/build.js":
        if data.count(b"SLIM = false") != 1: raise ValueError("js/build.js 格式變了")
        data = data.replace(b"SLIM = false", b"SLIM = true")
    if src.suffix == ".webp" and ROOT / "assets" in src.parents and "thumb" not in src.parts:      # thumb 是介面縮圖，不進 tex()
        rel = src.relative_to(ROOT / "assets"); shrink(src, dst.parents[len(rel.parts) - 1], str(rel))
    dst.write_bytes(data); sent = len(data)
    if src.suffix in GZ:
        z = gzip.compress(data, 9, mtime=0); sent = min(sent, len(z))
        if len(z) < len(data) * .95: Path(str(dst) + ".gz").write_bytes(z)
    return src.suffix, len(raw), sent


def main():
    out = Path(sys.argv[1]).resolve(); only = sys.argv[2] if len(sys.argv) > 2 else ""
    if out == ROOT or ROOT in out.parents: sys.exit("輸出資料夾要放在專案外")
    jobs = [(ROOT / f, out / f) for f in FILES]
    for d in DIRS: jobs += [(p, out / p.relative_to(ROOT)) for p in sorted((ROOT / d).rglob("*")) if p.is_file() and not p.name.startswith(".")]
    if only: jobs = [j for j in jobs if j[0].suffix != ".glb" or only in j[0].name]
    total = {}
    with ProcessPoolExecutor(max(1, (os.cpu_count() or 2) - 2)) as pool:
        for ext, a, b in pool.map(one, jobs, chunksize=4):
            t = total.setdefault(ext, [0, 0, 0]); t[0] += 1; t[1] += a; t[2] += b
    for ext, (n, a, b) in sorted(total.items(), key=lambda x: -x[1][1]): print(f"{ext or '無副檔名'}  {n} 個  {a/1e6:.1f} MB → 傳輸 {b/1e6:.1f} MB")
    print(f"合計 {sum(t[1] for t in total.values())/1e6:.1f} MB → 傳輸 {sum(t[2] for t in total.values())/1e6:.1f} MB")


if __name__ == "__main__": main()
