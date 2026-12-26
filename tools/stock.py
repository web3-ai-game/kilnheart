#!/usr/bin/env python3
"""材質庫：抓一批 Poly Haven 的 CC0 平鋪材質，轉成引擎直接可用的三張 webp（_c 基色、_n 法線、_m = AO/粗糙/金屬）。
放 assets/stock/，遊戲不會主動載入，要用時 look.js 的 stock('名稱') 取材質。用法 python3 tools/stock.py"""
import concurrent.futures as cf, hashlib, io, json, pathlib, urllib.request
from PIL import Image

R = pathlib.Path(__file__).resolve().parents[1]
RAW, OUT = R / "tools/src/cc0/stock", R / "assets/stock"
UA = {"User-Agent": "asset-fetch/1.0"}
# 名稱: (來源, 說明, 一張圖蓋幾公尺)
SET = {
    "plate_tread": ("metal_plate", "防滑鋼板", 2), "plate_worn": ("metal_plate_02", "磨損鋼板", 2), "grate_rust": ("metal_grate_rusty", "鏽蝕格柵", 1.5),
    "paint_rust": ("rusty_painted_metal", "剝漆鏽鋼", 2), "shutter": ("painted_metal_shutter", "烤漆捲門", 2.5), "corr_rust": ("rusty_corrugated_iron", "鏽浪板", 2.5),
    "corr_iron": ("corrugated_iron", "舊浪板", 2.5), "corr_worn": ("worn_corrugated_iron", "磨損浪板", 2.5), "rust_a": ("rusty_metal_03", "重鏽鋼 A", 2), "rust_b": ("rusty_metal", "重鏽鋼 B", 2),
    "rust_grid": ("rusty_metal_grid", "鏽網格板", 1.5), "rust_sheet": ("rusty_metal_sheet", "鏽薄板", 2), "box_sheet": ("box_profile_metal_sheet", "箱型鋼板", 2.5), "factory_wall": ("factory_wall", "工廠牆", 3),
    "conc_paint": ("painted_concrete", "漆面混凝土", 2.5), "conc_hangar": ("hangar_concrete_floor", "機庫地坪", 4), "conc_rebar": ("rebar_reinforced_concrete", "露筋混凝土", 2.5), "conc_crack": ("cracked_concrete_wall", "開裂混凝土牆", 3),
    "conc_floor": ("damaged_concrete_floor", "破損地坪", 3), "conc_slab": ("concrete_slab_wall", "預鑄板牆", 3), "conc_dirty": ("dirty_concrete", "髒污混凝土", 3), "asph_a": ("asphalt_01", "瀝青", 3),
    "asph_worn": ("worn_asphalt", "龜裂瀝青", 4), "road_dmg": ("road_damaged", "破損路面", 4), "bitumen": ("bitumen", "柏油防水層", 3), "gravel": ("gravel_concrete", "碎石混凝土", 3),
    "brick_fire": ("brick_wall_006", "耐火磚牆", 2.5), "red_ground": ("cracked_red_ground", "龜裂紅土", 4), "rock_dry": ("rock_boulder_dry", "乾裂岩面", 4), "trail": ("rocky_trail_02", "碎石小徑", 4),
}


def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read()


def one(item):
    name, (src, label, m) = item
    d, size = json.loads(get(f"https://api.polyhaven.com/files/{src}")), 0
    for out, key, q in (("c", "Diffuse", 82), ("n", "nor_gl", 86), ("m", "arm", 78)):
        if key not in d: return name, None, f"缺 {key}"
        f = d[key]["1k"]["jpg"]; p = RAW / f"{src}_{out}.jpg"
        if not (p.exists() and hashlib.md5(p.read_bytes()).hexdigest() == f["md5"]):
            b = get(f["url"])
            if hashlib.md5(b).hexdigest() != f["md5"]: return name, None, "md5 不符"
            p.write_bytes(b)
        o = OUT / f"{name}_{out}.webp"; Image.open(io.BytesIO(p.read_bytes())).convert("RGB").save(o, quality=q, method=6); size += o.stat().st_size
    return name, dict(label=label, m=m, src=src), size


RAW.mkdir(parents=True, exist_ok=True); OUT.mkdir(parents=True, exist_ok=True)
man, tot = {}, 0
with cf.ThreadPoolExecutor(6) as ex:
    for name, info, r in ex.map(one, SET.items()):
        if info: man[name] = info; tot += r
        else: print("略過", name, r)
(OUT / "index.json").write_text(json.dumps(man, ensure_ascii=False, indent=1))
print(len(man), "種", round(tot / 1e6, 1), "MB")
