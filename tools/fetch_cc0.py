#!/usr/bin/env python3
"""抓 Poly Haven 的 CC0 素材到 tools/src/cc0（不進 git）。逐檔比對 md5，已存在就跳過。"""
import concurrent.futures as cf, hashlib, json, pathlib, urllib.request

OUT = pathlib.Path(__file__).parent / "src" / "cc0"
UA = {"User-Agent": "asset-fetch/1.0"}
MODELS = """namaqualand_boulder_02 namaqualand_boulder_03 namaqualand_boulder_05 namaqualand_cliff_01 barrel_03 Barrel_01
concrete_road_barrier concrete_road_barrier_02 old_tyre dead_tree_trunk dead_quiver_trunk utility_box_01 covered_car
old_military_compressor namaqualand_stones_01""".split()
TEX = """mud_cracked_dry_03 dry_ground_rocks gravelly_sand cliff_side concrete_wall_008 concrete_layers_02 rusty_metal_02
rusty_metal_04 green_metal_rust blue_metal_plate container_side metal_plate rust_coarse_01 rubble""".split()
SKY = ["wasteland_clouds_puresky", "belfast_sunset_puresky", "evening_road_01_puresky", "kloofendal_overcast_puresky"]


def get(url, timeout=120):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def save(job):
    path, f = job
    if path.exists() and hashlib.md5(path.read_bytes()).hexdigest() == f["md5"]:
        return 0
    data = get(f["url"])
    if hashlib.md5(data).hexdigest() != f["md5"]:
        raise SystemExit(f"md5 不符：{f['url']}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return len(data)


def jobs(name):
    d = json.loads(get(f"https://api.polyhaven.com/files/{name}"))
    if name in MODELS:
        g = d["gltf"]["2k" if "2k" in d["gltf"] else "1k"]["gltf"]
        base = OUT / "models" / name
        return [(base / f"{name}.gltf", g)] + [(base / k, v) for k, v in g["include"].items()]
    if name in TEX:
        r = []
        for k, o in (("Diffuse", "diff"), ("nor_gl", "nor"), ("arm", "arm"), ("Displacement", "disp")):
            if k in d:
                r.append((OUT / "tex" / f"{name}_{o}.jpg", d[k]["2k"]["jpg"]))
        return r
    return [(OUT / "sky" / f"{name}.hdr", d["hdri"]["4k"]["hdr"]), (OUT / "sky" / f"{name}.jpg", d["tonemapped"])]


with cf.ThreadPoolExecutor(6) as ex:
    todo = [j for r in ex.map(jobs, MODELS + TEX + SKY) for j in r]
    n = sum(ex.map(save, todo))
print(len(todo), "檔，新下載", round(n / 1e6), "MB")
