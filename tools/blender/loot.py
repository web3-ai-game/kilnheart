"""資源與儲值包的實體圖：廢鋼、合金零件、鈾晶六種份量。只出透明底縮圖，不進遊戲場景。
用法：run.sh loot.py OUTDIR [樣本數]"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from guns import *


def crystal(g, p, h, r, tilt=(0, 0), a=0, n=6):
    """六角柱晶體，尖端不對稱"""
    g.push(at(*p) @ M.Rotation(tilt[0], 4, "X") @ M.Rotation(tilt[1], 4, "Y") @ rz(a)); bm = bmesh.new(); L = []
    for z, k in ((-.12 * h, .72), (.08 * h, 1.0), (.70 * h, .92)): L.append([bm.verts.new((math.cos(i * 2 * PI / n) * r * k, math.sin(i * 2 * PI / n) * r * k, z + (.05 * h * math.cos(i * 2 * PI / n + 1) if k == .92 else 0))) for i in range(n)])
    t = bm.verts.new((r * .18, -r * .1, h)); b = bm.verts.new((0, 0, -.2 * h))
    for q, w in zip(L, L[1:]):
        for i in range(n): bm.faces.new((q[i], q[(i + 1) % n], w[(i + 1) % n], w[i]))
    for i in range(n): bm.faces.new((L[-1][i], L[-1][(i + 1) % n], t)); bm.faces.new((L[0][(i + 1) % n], L[0][i], b))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); g.bevel(bm, r * .035, 1); g.add(bm, "ura", 5); g.pop()


def cluster(g, o, s, seed, n=7):
    rnd = random.Random(seed); crystal(g, o, 1.5 * s, .30 * s, (.05, -.06), .3)
    for i in range(n):
        a = i / n * 2 * PI + rnd.uniform(-.3, .3); k = rnd.uniform(.42, .85); crystal(g, (o[0] + math.cos(a) * .30 * s, o[1] + math.sin(a) * .30 * s, o[2]), 1.25 * s * k, .20 * s * rnd.uniform(.7, 1.1), (-math.sin(a) * rnd.uniform(.3, .7), math.cos(a) * rnd.uniform(.3, .7)), rnd.uniform(0, 1))


def tray(g, w, d, h=.42):
    """鉛襯容器：厚框、掛鉤、警示帶"""
    g.slab([(-w, -d + .15), (-w + .15, -d), (w - .15, -d), (w, -d + .15), (w, d - .15), (w - .15, d), (-w + .15, d), (-w, d - .15)], .14, "frame", o=(0, 0, .07), u=X, v=Y, b=.03)
    for s in (-1, 1): g.box((0, s * (d - .07), h / 2 + .1), (w * 2 - .3, .14, h), "skin", b=.03); g.box((s * (w - .07), 0, h / 2 + .1), (.14, d * 2 - .3, h), "skin", b=.03); g.box((0, s * (d + .005), h * .5 + .1), (w * 1.1, .02, h * .4), "hazard", b=.004); g.pipe([(s * w, -d * .4, h * .6), (s * (w + .16), -d * .35, h * .6), (s * (w + .16), d * .35, h * .6), (s * w, d * .4, h * .6)], .035, "steel")
    for x in (-1, 1):
        for y in (-1, 1): g.box((x * (w - .1), y * (d - .1), h / 2 + .12), (.26, .26, h + .14), "trim", b=.04)
    g.box((0, 0, .18), (w * 1.8, d * 1.8, .06), "dark", b=.01)


def gear(g, c, r, th, m, rot=(0, 0, 0), teeth=14):
    g.push(at(*c) @ M.Rotation(rot[0], 4, "X") @ M.Rotation(rot[1], 4, "Y") @ rz(rot[2])); p = []
    for i in range(teeth): p += [(math.cos((i + q) / teeth * 2 * PI) * r * k, math.sin((i + q) / teeth * 2 * PI) * r * k) for q, k in ((0, .84), (.18, 1), (.45, 1), (.63, .84))]
    g.slab(p, th, m, u=X, v=Y, b=.012); g.lathe([(r * .30, -th * .8), (r * .46, -th * .8), (r * .46, th * .8), (r * .30, th * .8), (r * .30, -th * .8)], "steel", None, 24); g.bolts((0, 0, th * .55), Z, r * .62, 6, r * .05, "bolt"); g.pop()


def scrap():
    g = Gun("scrap"); rnd = random.Random(3); gear(g, (-.25, .25, .75), .85, .22, "skin", (1.15, .15, .2)); gear(g, (.75, -.25, .34), .55, .2, "trim", (.25, .2, .5), 11); gear(g, (-.85, -.55, .22), .46, .18, "steel", (.05, -.1, .1), 10)
    for i in range(9): g.push(at(rnd.uniform(-1.1, 1.1), rnd.uniform(-.7, .7), .1 + i * .035) @ rz(rnd.uniform(0, 3)) @ M.Rotation(rnd.uniform(-.35, .35), 4, "X")); g.slab([(-.5, -.2), (.42, -.24), (.55, .1), (.2, .26), (-.44, .2)], .06, rnd.choice(("skin", "frame", "acc", "steel")), u=X, v=Y, b=.012); g.pop()
    g.rod((-1.1, -.2, .2), (.9, -.75, .32), .09, "steel", seg=14); g.rod((.2, .5, .2), (1.35, .2, .75), .08, "frame", seg=14)
    for i in range(7): c = (rnd.uniform(-1.1, 1.1), rnd.uniform(-.95, -.5), .09); g.rod(c, (c[0] + .06, c[1], c[2] + .15), .10, "bolt", seg=6)
    return g


def alloy():
    g = Gun("alloy")
    for x, y, z, a in ((-.52, 0, .2, 0), (.52, 0, .2, 0), (0, .02, .62, .06), (0, -.8, .2, .5)):
        g.push(at(x, y, z) @ rz(a)); g.slab([(-.44, -.19), (.44, -.19), (.34, .19), (-.34, .19)], 1.25 if y > -.5 else .8, "copper", u=X, v=Z, b=.035); g.box((0, 0, .195), (.42, .8 if y > -.5 else .5, .03), "steel", b=.008); g.box((0, -.632 if y > -.5 else -.405, 0), (.40, .02, .14), "dark", b=.004); g.pop()
    return g


def ura(k):
    g = Gun(f"ura{k}")
    if k == 1: cluster(g, (0, 0, .1), .8, 2, 5)
    elif k == 2: cluster(g, (-.25, 0, .1), 1.0, 5, 7); cluster(g, (.62, -.3, .06), .55, 9, 5)
    elif k == 3: tray(g, .95, .7); cluster(g, (-.3, 0, .2), .85, 3, 7); cluster(g, (.42, .05, .2), .7, 7, 6)
    elif k == 4: tray(g, 1.3, .85); [cluster(g, (x, y, .2), s, i + 3, 7) for i, (x, y, s) in enumerate(((-.68, 0, .82), (.05, .12, 1.1), (.72, -.05, .85)))]
    elif k == 5: tray(g, 1.6, 1.1, .6); [cluster(g, (x, y, .3), s, i + 13, 8) for i, (x, y, s) in enumerate(((-1.0, .1, .95), (-.35, .35, 1.35), (.45, .3, 1.25), (1.05, -.05, .95), (-.35, -.5, .8), (.45, -.5, .85)))]
    else:
        tray(g, 2.0, 1.35, .8); [cluster(g, (x, y, .4), s, i + 23, 9) for i, (x, y, s) in enumerate(((-1.35, .2, 1.15), (-.65, .55, 1.6), (.2, .55, 1.95), (1.0, .45, 1.55), (1.45, -.2, 1.05), (-.95, -.55, 1.0), (-.1, -.55, 1.15), (.75, -.6, 1.0)))]
        for i, (x, y) in enumerate(((-1.9, -1.75), (.2, -1.95), (1.9, -1.7))): crystal(g, (x, y, .14), .62, .16, (1.35, .2), i)
    return g


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; out = pathlib.Path(a[0]); out.mkdir(parents=True, exist_ok=True); sm = int(a[1]) if len(a) > 1 else 64
    for n, fn in [("res_p", alloy)] + [(f"res_k{k}", lambda k=k: ura(k)) for k in range(1, 7)]:
        try:
            reset(); MATS.clear(); k = n[4] == "k"; paints(*(("#41464b", "#2a2d30", "#8b8f92") if k else ("#7a4a22", "#3a3f43", "#c98a3a")), (.3, 1, .45) if k else (1, .6, .2), gloss=.36, wear=1.0, rust=.25 if k else .7); m = plain("ura", "#1fae45", rough=.10, emit=.0)
            for mt in [x for x in bpy.data.materials if x.name.startswith("ura")]:
                b = next(q for q in mt.node_tree.nodes if q.type == "BSDF_PRINCIPLED"); b.inputs["Base Color"].default_value = (.004, .16, .035, 1); b.inputs["Roughness"].default_value = .06; b.inputs["Coat Weight"].default_value = 1; b.inputs["Emission Color"].default_value = (.03, 1, .16, 1)
                nt = mt.node_tree; lw = nt.nodes.new("ShaderNodeLayerWeight"); lw.inputs[0].default_value = .35; no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 3.2; mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = .38; mr.inputs["From Max"].default_value = .72; mm = nt.nodes.new("ShaderNodeMath"); mm.operation = "MULTIPLY_ADD"; mm.inputs[1].default_value = .55; nt.links.new(no.outputs[0], mr.inputs[0]); nt.links.new(mr.outputs[0], mm.inputs[0]); m2 = nt.nodes.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; m2.inputs[1].default_value = .30; nt.links.new(lw.outputs[1], m2.inputs[0]); nt.links.new(m2.outputs[0], mm.inputs[2]); nt.links.new(mm.outputs[0], b.inputs["Emission Strength"])
            plain("team", "#ff9a3a", emit=1.5); o = [fn().finish()]; fit(o, (480, 400), sm, out / f"{n}.png", (.3, 1, .45) if k else (1, .6, .3)); print("EXPORT-DONE", n, flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", n, repr(e), [f.lineno for f in traceback.extract_tb(e.__traceback__)], flush=True)
