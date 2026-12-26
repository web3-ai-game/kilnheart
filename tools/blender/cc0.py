"""把 Poly Haven 掃描模型減面、置底置中，輸出 assets/{短名}.glb（貼圖由 cc0_tex.py 處理）。"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *

SRC = ROOT / "tools/src/cc0/models"
WANT = dict(rock_a=("namaqualand_boulder_02", 2200), rock_b=("namaqualand_boulder_03", 1800), rock_c=("namaqualand_boulder_05", 900), cliff=("namaqualand_cliff_01", 5200), barrel_a=("barrel_03", 900),
            barrel_b=("Barrel_01", 1000), barrier_a=("concrete_road_barrier", 900), barrier_b=("concrete_road_barrier_02", 800), tyre=("old_tyre", 700), log=("dead_tree_trunk", 700), snag=("dead_quiver_trunk", 700),
            box=("utility_box_01", 900), car=("covered_car", 2600), compressor=("old_military_compressor", 5000), stones=("namaqualand_stones_01", 900))
for out, (src, tris) in WANT.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SRC / src / f"{src}.gltf"))
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mats = [m.name for m in o.data.materials]
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n > tris:
        d = o.modifiers.new("d", "DECIMATE"); d.ratio = tris / n; d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier="d")
    vs = [v.co for v in o.data.vertices]; lo = V([min(v[i] for v in vs) for i in range(3)]); hi = V([max(v[i] for v in vs) for i in range(3)])
    o.data.transform(M.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))); o.name = o.data.name = out
    print("SIZE", out, [round(v, 2) for v in hi - lo], mats)
    export([o], out)
