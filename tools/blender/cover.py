"""掩體零件：依 js/maps.js 的 props 逐一產生，外形等於碰撞盒（誤差 0.25 m 內）。SALT RIFT 與 CINDER WORKS 共用骨架、各自配色。
頂點色：R = AO、G = 白燈照度、B = 識別燈帶照度（夜景用）。材質由 js/clean.js 依名字接手。
用法：run.sh cover.py salt kiln salt_far kiln_over（可只給其中幾個）"""
import sys, json, subprocess, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from works import *

NAMES2 = "shell panel dark frame steel accent team strip team0 strip0 lamp hazard conc conc2 mark glass c0 c1 c2 pipe ember furn molten grate cool heat holo holo2 leaf wood stone brass".split()
X45 = PI / 4


def spec(mid):
    """跟遊戲讀同一份 maps.js，版面改了重跑就會對上"""
    js = "import('%s/js/maps.js').then(({getMap})=>{const s={};for(const p of getMap('%s').props){const q=v=>Math.round(v*10),n=Math.abs(p.x)<1?'n':'',k=p.k==='pillar'?`pillar_${q(p.r)}_${q(p.h)}${n}`:`${p.k}_${q(p.w)}_${q(p.d)}_${q(p.h)}_${p.v??0}${n}`;s[k]={...p,key:k,mid:!!n};}console.log(JSON.stringify(Object.values(s)))})" % (ROOT, mid)
    for node in ("node", "/opt/homebrew/bin/node", "/usr/local/bin/node"):
        try: return json.loads(subprocess.check_output([node, "-e", js]))
        except FileNotFoundError: pass
    raise SystemExit("找不到 node")


def start():
    reset(); [plain(n, "#888888") for n in NAMES2]


def emit2(name, parts, light=False, samples=32, dist=4):
    """烘 AO；light=True 再把燈帶與白燈各烘一次照度"""
    obs = [p.finish() for p in parts]; sc = bpy.context.scene; W0 = bpy.data.worlds.new("w"); sc.world = W0; W0.light_settings.distance = dist; W0.color = (0, 0, 0); sc.cycles.samples = samples; sc.cycles.use_denoising = False
    for i, o in enumerate(obs): o.location.x = i * 400; o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER"); o.data.color_attributes.active_color_index = 0
    bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]

    def grab(): return [np.array([c for d in o.data.color_attributes[0].data for c in d.color], np.float32).reshape(-1, 4)[:, 0].copy() for o in obs]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS"); ch = [grab()]
    if light:
        for on, k in ((("lamp", "cool", "holo", "holo2", "glass", "shop", "core"), 1.0), (("strip", "strip0"), 2.2)):
            for m in bpy.data.materials:
                b = m.node_tree and m.node_tree.nodes.get("Principled BSDF")
                if b: b.inputs["Emission Strength"].default_value = (k * {"glass": .12, "shop": .3, "holo": .4, "holo2": .4, "core": .6}.get(m.name, 1)) if m.name in on else 0; b.inputs["Emission Color"].default_value = (1, 1, 1, 1); b.inputs["Base Color"].default_value = (.5, .5, .5, 1)
            sc.cycles.samples = samples * 6; bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS"); ch.append(grab())
    for i, o in enumerate(obs):
        n = len(ch[0][i]); a = np.ones((n, 4), np.float32); a[:, 1] = a[:, 2] = 0
        for k, c in enumerate(ch): a[:, k] = c[i]
        o.data.color_attributes[0].data.foreach_set("color", a.ravel()); o.location.x = 0; print("EXPORT-TRI", name, o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(float(a[:, k].mean()), 3) for k in range(3)])
    # kit.export 的預設會把 COLOR_0 寫成全白、真正的烘焙值擠到 COLOR_1，遊戲端讀不到；這裡指定只輸出作用中的那一層
    bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in obs]
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{name}.glb"), use_selection=True, export_format="GLB", export_yup=True, export_apply=True, export_materials="VIEWPORT", export_animations=False, export_tangents=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True)


# ---------- 共用零件 ----------
class C(W):
    def oct(s, cx, cy, w, d, z0, z1, mat, c=.16, b=.02, step=1.1):
        """倒角方柱"""
        w, d = w / 2, d / 2; pts = [(-w + c, -d), (w - c, -d), (w, -d + c), (w, d - c), (w - c, d), (-w + c, d), (-w, d - c), (-w, -d + c)]
        bm = bmesh.new(); f = bm.faces.new([bm.verts.new((cx + x, cy + y, z0)) for x, y in pts]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[g for g in e["geom"] if isinstance(g, bmesh.types.BMVert)], vec=(0, 0, z1 - z0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s.bevel(bm, b, 1, 50); grid_cut(bm, step); return s.add(bm, mat)

    def corner(s, x, y, sx, sy, z0, z1, mat="strip", c=.16, w=.12):
        """倒角面上的直燈條：從兩側牆面都看得到牆角在哪"""
        s.box((x - sx * c * .5, y - sy * c * .5, (z0 + z1) / 2), (w, .05, z1 - z0), mat, b=0, rot=(0, 0, -sx * sy * X45 if sy < 0 else sx * X45))

    def edgepost(s, sx, X, D, z0, h, st, T="team", L="strip", w=.95, code="", both=True):
        """牆端：識別色腰帶 + 兩條直燈。D 是半厚"""
        cx = sx * (X - w / 2); s.oct(cx, 0, w, D * 2, z0, z0 + .34, "dark"); s.oct(cx, 0, w, D * 2, z0 + .34, z0 + 2.7, T); s.oct(cx, 0, w - .05, D * 2 - .05, z0 + 2.7, z0 + 2.82, "dark"); s.oct(cx, 0, w, D * 2, z0 + 2.82, h - .5, "shell"); s.oct(cx, 0, w - .05, D * 2 - .05, h - .5, h - .4, "dark"); s.oct(cx, 0, w, D * 2, h - .4, h, "frame")
        for sy in (-1, 1):
            s.corner(sx * X, sy * D, sx, sy, z0 + .5, h - .6, L)
            if code: s.text(code, (cx, sy * (D + .004), z0 + 1.55), .40, "mark", n=(0, sy, 0)); s.box((cx, sy * D, z0 + 1.16), (w * .62, .02, .05), "mark", b=0)
            [s.bolt((cx + q * .3, sy * D, z), (0, sy, 0), .04, "steel") for q in (-1, 1) for z in (z0 + .55, z0 + 2.5, h - .75)]
        s.box((sx * X, 0, (h + z0 + 3.2) / 2), (.05, D * 1.0, h - z0 - 4.6), "dark", b=.01); s.box((sx * (X + .02), 0, z0 + 1.5), (.05, D * 1.0, 1.5), "shell", b=.015)
        for k in range(4): s.box((sx * (X + .03), 0, z0 + 4.2 + k * (h - z0 - 6) / 3), (.05, D * .92, .16), "frame", b=.01)

    def plate(s, x, y, z, w, h, sy, mat, t=.12, bolts=True, b=.045):
        s.block((x, y, z), (w, t, h), mat, b=b, step=1.0)
        if bolts: [s.bolt((x + p * (w / 2 - .16), y + sy * t / 2, z + q * (h / 2 - .16)), (0, sy, 0), .035, "steel") for p in (-1, 1) for q in (-1, 1)]

    def skinp(s, x, y, z, w, h, sy, mat, rnd, t=.12):
        """有層次的外掛板：底板 + 內嵌二層 + 隨機細節，近看不會是一片白卡紙"""
        s.plate(x, y, z, w, h, sy, mat, t); f = y + sy * t / 2; k = rnd.randrange(5); alt = "panel" if mat == "shell" else "shell"
        if w < 1.2 or h < 1.0: s.box((x, f, z), (w - .5, .03, .05), "dark", b=0); return
        if k == 0: [s.box((x, f, z + q * h * .22), (w - .16, .02, .045), "dark", b=0) for q in (-1, 0, 1)]; s.box((x - w * .28, f + sy * .02, z + h * .33), (.34, .05, .16), "accent", b=.01)
        elif k == 1: s.block((x, f + sy * .015, z), (w - .62, .09, h - .72), mat, b=.035, step=1.0); [s.box((x, f + sy * .055, z - h * .18 + i * .15), (w - 1.1, .03, .07), "dark", b=0) for i in range(4)]
        elif k == 2: [s.box((x + q * (w * .5 - .42), f + sy * .02, z), (.12, .08, h - .5), "frame", b=.02) for q in (-1, 1)]; s.box((x, f + sy * .02, z + h * .5 - .42), (w - .72, .08, .12), "frame", b=.02); s.box((x, f + sy * .005, z - h * .12), (w - 1.1, .05, h * .42), alt, b=.02)
        elif k == 3: s.box((x, f + sy * .015, z), (w * .46, .07, min(h * .62, 1.5)), "frame", b=.03); s.box((x, f + sy * .04, z), (w * .46 - .16, .06, min(h * .62, 1.5) - .16), mat, b=.02); s.box((x + w * .12, f + sy * .09, z), (.07, .07, .34), "steel", b=.015); [s.box((x - w * .23, f + sy * .05, z + q * .4), (.10, .06, .2), "steel", b=.01) for q in (-1, 1)]
        else: s.box((x, f, z), (.045, .02, h - .2), "dark", b=0); s.box((x, f, z + h * .12), (w - .16, .02, .045), "dark", b=0); s.box((x + w * .26, f + sy * .02, z - h * .28), (w * .3, .05, h * .22), "dark", b=.01); [s.box((x + w * .26, f + sy * .05, z - h * .28 + q * h * .055), (w * .3 - .08, .03, .05), "steel", b=0) for q in (-1, 0, 1)]

    def louver(s, x, y, z, w, h, sy, n, back="dark", mat="frame"):
        """百葉：y 是外表面"""
        s.box((x, y - sy * .16, z), (w, .04, h), back, b=0); [s.box((x, y - sy * .07, z - h / 2 + h * (i + .5) / n), (w, .02, h / n * .86), mat, b=0, rot=(sy * .75, 0, 0)) for i in range(n)]
        [s.box((x + q * w / 2, y - sy * .06, z), (.08, .14, h + .1), mat, b=.01) for q in (-1, 1)]; [s.box((x, y - sy * .06, z + q * h / 2), (w + .1, .14, .08), mat, b=.01) for q in (-1, 1)]

    def window(s, x, y, z, w, h, sy, n=3, mat="glass", fr="frame"):
        s.box((x, y - sy * .10, z), (w, .04, h), mat, b=0); [s.box((x - w / 2 + w * i / n, y - sy * .05, z), (.07, .14, h), fr, b=.01) for i in range(n + 1)]; [s.box((x, y - sy * .04, z + q * h / 2), (w + .16, .18, .10), fr, b=.015) for q in (-1, 1)]

    def shutter(s, x, y, w, h, sy, z0=0, mat="panel"):
        n = int(h / .26); s.box((x, y - sy * .14, z0 + h / 2), (w, .04, h), "dark", b=0); [s.box((x, y - sy * .09, z0 + (i + .5) * h / n), (w, .07, h / n * .86), mat, b=.018, seg=1) for i in range(n)]
        [s.box((x + q * (w / 2 + .12), y - sy * .04, z0 + h / 2), (.26, .22, h + .2), "hazard", b=.02) for q in (-1, 1)]; s.box((x, y - sy * .05, z0 + h + .17), (w + .5, .24, .34), "frame", b=.03); s.box((x, y - sy * .02, z0 + h + .44), (w * .5, .14, .08), "lamp", b=0)


def tall(p, st):
    P = C(p["key"]); w, d, h = p["w"], p["d"], p["h"]; X, D = w / 2, d / 2; T, L = ("team0", "strip0") if p["mid"] else ("team", "strip"); z0 = .85; rnd = random.Random(p["key"]); pw = .95 if w > 8 else .8
    P.block((0, 0, (z0 - 3.6) / 2), (w, d, z0 + 3.6), "conc", b=.07, step=1.2)
    for sx in (-1, 1): P.edgepost(sx, X, D, z0, h, st, T, L, pw, "%s%d" % ("SK"[st == "kiln"], int(w)))
    iw = w - pw * 2; n = max(2, round(iw / 2.5)); q = iw / n; P.block((0, 0, (z0 + h - .3) / 2), (iw + .1, d - .72, h - .3 - z0), "dark", b=.01, step=1.4)
    rows = [(z0 + .1, z0 + 3.35), (z0 + 3.45, h - 3.25), (h - 3.15, h - .75)] if h > 9 else [(z0 + .1, z0 + 2.9), (z0 + 3.0, h - .75)]
    for sy in (-1, 1):
        y = sy * (D - .17); svc = n // 2
        for i in range(n):
            x = -iw / 2 + (i + .5) * q
            for r, (a, b) in enumerate(rows):
                m = "shell" if r != 1 else "panel"; H = b - a
                if st == "kiln" and r == 1: P.louver(x, sy * (D - .06), (a + b) / 2, q - .22, H - .1, sy, max(5, int(H / .36)), "ember" if i % 2 else "dark"); continue
                if i == svc and r == 0:                     # 檢修面：管閥內凹
                    P.box((x, sy * (D - .27), (a + b) / 2), (q - .1, .06, H), "dark", b=0); [P.rod((x + k * .34, sy * (D - .16), a), (x + k * .34, sy * (D - .16), b), .085, "pipe" if k else "accent", seg=10) for k in (-1, 0, 1)]; [P.box((x, sy * (D - .16), a + H * k), (q - .3, .20, .13), "frame", b=.02) for k in (.2, .8)]; P.box((x, sy * (D - .10), a + H * .5), (.55, .16, .6), "accent", b=.04); continue
                P.skinp(x, sy * (D - .27), (a + b) / 2, q - .26, H, sy, m, rnd, .16)
                if r == 0: P.box((x, sy * (D - .19), a + .20), (q - .5, .06, .20), "hazard", b=.01)
            if i: P.oct(x - q / 2, sy * (D - .15), .24, .30, z0, h - .5, "frame", .06); [P.bolt((x - q / 2, sy * D, z), (0, sy, 0), .045, "steel") for z in np.arange(z0 + .5, h - .8, 1.5)]
        P.box((0, sy * (D - .06), h - .68), (iw - .1, .08, .08), "lamp", b=0); P.block((0, sy * (D - .13), z0 + 3.40), (iw, .26, .22), "frame", b=.03); P.block((0, sy * (D - .10), h - .9), (iw, .20, .18), "frame", b=.03)
    P.block((0, 0, h - .27), (iw + .06, d - .06, .54), "frame", b=.05, step=1.2); [P.box((x, 0, h - .02), (.22, d - .3, .10), "steel", b=.02) for x in np.arange(-iw / 2 + .6, iw / 2, 1.4)]
    return P


def mid(p, st):
    """半牆：橫向燈條在頂緣，跟高牆的直燈條一眼分得出來"""
    P = C(p["key"]); w, d, h = p["w"], p["d"], p["h"]; X = w / 2; T, L = ("team0", "strip0") if p["mid"] else ("team", "strip"); e = .72
    prof = [(-.9, -3.4), (.9, -3.4), (.9, .62), (.76, .95), (.74, h - .5), (.60, h), (-.60, h), (-.74, h - .5), (-.76, .95), (-.9, .62)]; n = max(2, round((w - e * 2) / 2.2)); q = (w - e * 2) / n
    for i in range(n):
        a = -X + e + i * q; P.prism(prof, a + .02, a + q - .02, "conc", b=.035, step=1.0)
        for sy in (-1, 1):
            P.skinp(a + q / 2, sy * .775, 1.92, q - .34, 1.62, sy, "shell" if i % 2 == 0 else "panel", random.Random(i * 7 + int(w)), .10); P.box((a + q / 2, sy * .90, .34), (q - .5, .06, .22), "hazard", b=.02)
    P.box((0, 0, 1.6), (w - e * 2, 1.2, 3.2), "dark", b=0)
    for sy in (-1, 1): P.box((0, sy * .765, h - .72), (w - e * 2, .07, .11), L, b=0); P.box((0, sy * .75, h - .93), (w - e * 2, .10, .10), "frame", b=.01); P.box((0, sy * .75, h - .52), (w - e * 2, .10, .12), "frame", b=.01)
    P.box((0, 0, h + .01), (w - e * 2 - .1, .5, .07), "steel", b=.02)
    for sx in (-1, 1):
        cx = sx * (X - e / 2); P.oct(cx, 0, e, d, -3.4, .7, "conc2"); P.oct(cx, 0, e, d - .06, .7, h - .62, T); P.oct(cx, 0, e - .04, d - .1, h - .62, h - .54, "dark"); P.oct(cx, 0, e, d - .06, h - .54, h, "frame")
        for sy in (-1, 1): P.corner(sx * X, sy * (d / 2 - .03), sx, sy, .85, h - .72, L)
        P.box((sx * X, 0, 2.0), (.05, .8, 1.5), "shell", b=.015); P.box((sx * (X + .02), 0, 2.0), (.04, .5, .10), L, b=0)
    return P


def pillar(p, st):
    P = C(p["key"]); r, h = p["r"], p["h"]; T, L = ("team0", "strip0") if p["mid"] else ("team", "strip"); S = 40; R = r - .16
    P.lathe([(r, -3.6), (r, .75), (r - .08, .85), (R, .85)], "conc", seg=S); P.lathe([(R + .02, .85), (R + .08, .95), (R + .08, 3.0), (R + .02, 3.1)], T, seg=S)
    zs = [3.1 + (h - 4.2) * i / 6 for i in range(7)]; P.lathe([(R - .05, z) for z in zs], "shell", seg=S); P.lathe([(R - .05, h - 1.1), (r - .02, h - 1.0), (r - .02, h - .1), (r - .10, h), (0, h)], "frame", seg=S)
    for z in (3.18, h * .55, h - 1.2): P.lathe([(R - .06, z - .10), (R + .07, z - .10), (R + .07, z + .10), (R - .06, z + .10)], "frame", seg=S)
    for z in (3.42, h - 1.42): P.lathe([(R - .06, z - .06), (R + .045, z - .06), (R + .045, z + .06), (R - .06, z + .06)], L, seg=S)
    k = 12 if r > 2.4 else 10
    for i in range(k):                                                    # 立筋；四條寬的帶直燈
        a = 2 * PI * i / k; P.push(rz(a) @ at(R, 0, 0))
        if i % (k // 2) == 0: P.box((.03, 0, (3.6 + h - 1.6) / 2), (.16, .62, h - 5.4), "panel", b=.03); P.box((.12, 0, (3.6 + h - 1.6) / 2), (.04, .12, h - 6.0), L, b=0)
        else: P.box((.0, 0, (3.6 + h - 1.6) / 2), (.16, .14, h - 5.3), "accent" if i % 3 == 0 else "frame", b=.02)
        P.box((.07, 0, 1.95), (.06, .5, 1.5), "shell", b=.02); P.pop()
        a += PI / k; P.push(rz(a) @ at(R, 0, 0)); P.box((-.02, 0, h * .55 + (h * .45 - 1.4) / 2), (.08, .7, h * .45 - 2.6), "panel", b=.025); P.pop()
    for a in (PI / 2, -PI / 2): P.push(rz(a) @ at(R + .02, 0, 0)); P.box((.06, 0, 5.1), (.12, 1.0, 1.4), "accent", b=.04); P.pop()
    if st == "kiln": [P.lathe([(R - .03, z), (R + .02, z)], "ember", seg=S) for z in ()]
    return P


def container(i):
    """7.2 × 3.1 × 3.0 智慧貨櫃：角鑄件、波浪板、門端鎖桿、識別燈"""
    P = C("crate%d" % i); L, B, H = 3.6, 1.55, 2.98; m = "c%d" % i
    for x in (-1, 1):
        for y in (-1, 1): P.oct(x * (L - .13), y * (B - .13), .26, .26, 0, H, "frame", .05, .012); [P.box((x * (L - .15), y * (B - .15), z), (.32, .32, .24), "steel", b=.03) for z in (.12, H - .12)]
        for z in (.11, H - .11): P.box((x * (L - .10), 0, z), (.18, B * 2 - .3, .20), m, b=.02)
    for y in (-1, 1):
        for z in (.11, H - .11): P.box((0, y * (B - .10), z), (L * 2 - .3, .18, .20), m, b=.02)
        P.push(rz(0 if y < 0 else PI)); P.sheet(at(0, -B + .12, .2), L * 2 - .5, H - .4, m, .33, .07, .7); P.box((-1.9, -B + .10, 1.62), (1.9, .06, 1.1), "shell", b=.015); P.text(("KX-07", "MR-21", "TS-14")[i], (-1.9, -B + .068, 1.62), .46, "dark", n=(0, -1, 0)); P.box((2.2, -B + .10, H - .52), (1.7, .05, .16), "mark", b=0); P.pop()
    for sx in (1, -1): P.push(rz(0 if sx > 0 else PI)); [P.box((L - .09, s * .69, H / 2), (.08, 1.30, H - .46), m, b=.02) for s in (-1, 1)]; [P.box((L - .04, s * .69, z), (.05, 1.16, .12), m, b=.015) for s in (-1, 1) for z in (.6, 1.2, 1.8, 2.4)]; [P.rod((L - .02, s * y, .16), (L - .02, s * y, H - .16), .03, "steel", seg=8) for s in (-1, 1) for y in (.3, 1.05)]; P.box((L - .01, .42, 1.3), (.05, .36, .10), "steel", b=.01); P.box((L - .01, -.42, 1.3), (.05, .36, .10), "steel", b=.01); P.pop()
    P.push(at(0, -B + .14, H - .05) @ rx(-PI / 2)); P.sheet(M.Identity(4), L * 2 - .5, B * 2 - .3, m, .4, .05, .8); P.pop(); P.box((0, 0, .12), (L * 2 - .3, B * 2 - .3, .10), "dark", b=0)
    return P


def facade2(P, k, half, L, h, z0, spec, st, rnd):
    """建築立面：y=-half 是外表面（局部 -Y 朝外）。每格：D 捲門 G 玻璃帶 P 面板 L 百葉 U 管架"""
    P.push(rz(k * PI / 2) @ at(0, -half, 0)); n = len(spec); q = L / n; hz = (z0 + .1, 4.6, 7.4, h - .7)
    for i, c in enumerate(spec):
        x = -L / 2 + (i + .5) * q; w = q - .26
        if i: P.oct(x - q / 2, .13, .28, .28, z0, h - .5, "frame", .06)
        low, top = (hz[0], hz[1]), (hz[2], hz[3])
        if c == "D": P.shutter(x, 0.02, w - .6, 3.5, -1, z0)
        elif c == "U": P.box((x, .30, sum(low) / 2), (w, .06, low[1] - low[0]), "dark", b=0); [P.rod((x - w / 2 + .3 + j * (w - .6) / 4, .17, z0), (x - w / 2 + .3 + j * (w - .6) / 4, .17, 4.5), .11, "pipe" if j % 2 else "accent", seg=12) for j in range(5)]; [P.box((x, .16, z), (w, .24, .14), "frame", b=.02) for z in (1.6, 3.6)]
        elif c == "L": P.louver(x, 0.04, sum(low) / 2, w - .3, low[1] - low[0] - .3, -1, 9)
        else: P.skinp(x, .20, sum(low) / 2, w, low[1] - low[0], -1, "shell", rnd, .14); P.box((x, .03, 1.3), (w - .8, .05, .22), "hazard", b=.01)
        P.window(x, 0.03, (hz[1] + hz[2]) / 2 + .1, w - .1, hz[2] - hz[1] - .75, -1, 3) if c in "GDU" else P.skinp(x, .20, (hz[1] + hz[2]) / 2, w, hz[2] - hz[1] - .15, -1, "panel", rnd, .14)
        if c in "PL" and top[1] - top[0] > 1.5: P.louver(x, .04, sum(top) / 2, w - .3, top[1] - top[0] - .3, -1, 7, "ember" if st == "kiln" else "dark")
        else: P.skinp(x, .20, sum(top) / 2, w, top[1] - top[0], -1, "shell", rnd, .14)
    [P.block((0, .10, z), (L, .24, .24), "accent" if z == hz[1] else "frame", b=.03) for z in hz[1:3]]; P.box((0, .03, hz[1] - .18), (L, .10, .08), "lamp", b=0); P.pop()


def block(p, st):
    P = C(p["key"]); w, d, h = p["w"], p["d"], p["h"]; rnd = random.Random(p["key"]); z0 = .85; pw = 1.0; T, L = "team", "strip"
    P.block((0, 0, (z0 - 3.6) / 2), (w, d, z0 + 3.6), "conc", b=.07, step=1.2); P.block((0, 0, (z0 + h - .8) / 2), (w - .7, d - .7, h - .8 - z0), "dark", b=.01, step=1.5)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * (w / 2 - pw / 2), sy * (d / 2 - pw / 2); P.oct(cx, cy, pw, pw, z0, z0 + .34, "dark"); P.oct(cx, cy, pw, pw, z0 + .34, z0 + 3.2, T); P.oct(cx, cy, pw - .05, pw - .05, z0 + 3.2, z0 + 3.32, "dark"); P.oct(cx, cy, pw, pw, z0 + 3.32, h - .1, "shell"); P.corner(sx * w / 2, sy * d / 2, sx, sy, z0 + .5, h - .9, L)
    sp = lambda l: {1: "G", 2: "GD", 3: "PDG", 4: "GDUP", 5: "PGDUL", 6: "PGDUGP", 7: "PGDUDGP"}[max(1, min(7, round((l - pw * 2) / 2.7)))]
    for k in range(4): F, H = (w, d) if k % 2 == 0 else (d, w); facade2(P, k, H / 2 - .02, F - pw * 2, h, z0, sp(F) if k < 2 else sp(F)[::-1], st, rnd)
    # 屋頂：女兒牆頂齊碰撞高度，設備都壓在牆內
    for sy in (-1, 1): P.block((0, sy * (d / 2 - .22), h - .35), (w - pw * 2 + .1, .42, .7), "frame", b=.05, step=1.5)
    for sx in (-1, 1): P.block((sx * (w / 2 - .22), 0, h - .35), (.42, d - pw * 2 + .1, .7), "frame", b=.05, step=1.5)
    P.box((0, 0, h - .78), (w - .5, d - .5, .1), "conc2", b=0); [P.box((x, y, h - .45), (min(2.4, w * .35), min(2.6, d * .2), .62), "panel", b=.06) for x, y in ((-w * .16, -d * .2), (w * .16, d * .2))]; P.rod((w * .28, -d * .3, h - .8), (w * .28, -d * .3, h + 3.4), .05, "steel", r1=.03, seg=6); P.box((w * .28, -d * .3, h + 3.45), (.14, .14, .2), "heat", b=.02)
    return P


def deck(P=None):
    """平台與坡道側牆模組：4 m 寬、頂面 z=0、往下 8 m；頂緣燈帶標出落差"""
    P = C("wall"); P.block((0, -.42, -4.0), (3.97, .84, 7.7), "conc", b=.05, step=1.0); P.block((0, -.42, .0), (4.0, 1.0, .34), "frame", b=.05, step=1.0); P.box((0, .09, -.02), (3.96, .05, .10), "strip", b=0); P.box((0, .02, -.62), (3.5, .06, .28), "hazard", b=.01); [P.plate(x, .0, -2.35, 1.84, 2.7, 1, "shell", .10) for x in (-.97, .97)]; P.box((-1.99, .02, -4), (.16, .16, 7.6), "frame", b=.02); return P


def deckcap():
    """平台轉角與坡道接頭的收邊柱，蓋住模組接縫"""
    P = C("cap"); P.oct(0, 0, 1.5, 1.5, -8, .10, "conc", .2); P.oct(0, 0, 1.6, 1.6, .10, .34, "frame", .22, .04); P.oct(0, 0, 1.56, 1.56, -.12, -.02, "strip", .2, 0); return P


def perim(st):
    """場界牆 6 m 模組，高 5.2；朝場內是 +Y"""
    P = C("perim"); P.block((0, 0, -.6), (6, 1.3, 3.4), "conc", b=.06, step=1.2); P.block((0, -.08, 3.0), (5.96, .7, 4.0), "dark", b=.02, step=1.4)
    for i in range(2): x = -1.33 + i * 2.66; P.plate(x, .30, 2.55, 2.5, 2.7, 1, "shell", .16); P.plate(x, .30, 4.45, 2.5, .85, 1, "panel", .16); P.box((x, .42, 1.65), (1.9, .05, .20), "hazard", b=.01)
    P.oct(-3, 0, .72, 1.5, -2, 5.5, "frame", .12); P.box((-3, .77, 3.0), (.14, .05, 3.6), "strip", b=0); P.box((0, .0, 5.1), (5.9, .8, .24), "frame", b=.03); P.box((0, .40, 4.92), (5.0, .06, .08), "lamp", b=0); return P


def cover_set(mid_, pre, light):
    start(); out = []; F = dict(tall=tall, mid=mid, pillar=pillar, block=block)
    for p in spec(mid_):
        if p["k"] in F: out.append(F[p["k"]](p, mid_))
    out += [container(i) for i in range(3)] + [deck(), deckcap(), perim(mid_)]
    if mid_ == "kiln": out += furnace2()
    emit2(pre + "_cover", out, light)


# ---------- CINDER WORKS：9 m 高的加熱爐列 ----------
def furnace2():
    A = C("furn_mod"); A.block((0, 0, -1.3), (5.2, 7.2, 4.4), "conc", b=.05, step=1.3); A.block((0, 0, 5.0), (5.18, 5.3, 6.4), "dark", b=.02, step=1.5); A.box((0, 0, 8.55), (5.2, 6.6, .5), "frame", b=.03); A.box((0, 0, 8.86), (5.2, 6.9, .16), "steel", b=.02)
    for s in (-1, 1):
        for x in (-2.35, 2.35): A.ib((x, s * 3.34, .9), (x, s * 3.34, 9.0), .42, .44, "frame", .07); A.box((x, s * 3.40, 1.4), (.62, .36, 1.0), "conc2", b=.05)
        # 爐口：深凹的熾熱爐膛、耐火框、半提起的爐門
        A.box((0, s * 2.62, 2.55), (2.7, .05, 2.3), "furn", b=0); [A.box((q * 1.36, s * 2.95, 2.55), (.06, .75, 2.3), "ember", b=0) for q in (-1, 1)]; A.box((0, s * 2.95, 1.42), (2.7, .75, .06), "ember", b=0)
        for x in (-.8, 0, .8): A.box((x, s * 2.75, 1.68), (.34, 1.0, .34), "ember", b=.02, seg=1)
        [A.block((q * 1.62, s * 3.22, 2.7), (.46, .72, 2.9), "conc2", b=.05, step=.7) for q in (-1, 1)]; A.block((0, s * 3.22, 4.32), (3.7, .72, .42), "steel", b=.05, step=.8); A.box((0, s * 3.36, 1.16), (3.7, .46, .24), "hazard", b=.03)
        A.box((0, s * 3.36, 3.66), (2.74, .22, .95), "shell", b=.04); [A.box((x, s * 3.49, 3.66), (.12, .08, .9), "frame", b=.01) for x in (-.9, 0, .9)]
        # 上半：面板、燃氣總管、出渣百葉
        A.plate(0, s * 3.42, 5.35, 4.1, 1.2, s, "shell", .16); A.box((0, s * 3.52, 5.35), (2.2, .05, .34), "accent", b=.01); A.rod((-2.6, s * 3.30, 6.28), (2.6, s * 3.30, 6.28), .22, "accent", seg=16); [A.rod((x - .06, s * 3.30, 6.28), (x + .06, s * 3.30, 6.28), .29, "steel", seg=16) for x in (-1.7, 1.7)]
        for q in (-1, 1): A.pipe([(q * 1.0, s * 3.40, 6.2), (q * 1.0, s * 3.57, 5.85), (q * 1.5, s * 3.57, 5.0), (q * 1.95, s * 3.52, 4.3), (q * 1.95, s * 3.46, 3.0)], .075, "accent", seg=8, sub=4)
        A.louver(0, s * 3.50, 7.42, 3.9, 1.3, s, 6, "ember"); A.box((0, s * 3.46, 8.42), (5.2, .20, .34), "frame", b=.03); A.box((0, s * 3.57, 8.2), (4.0, .06, .08), "lamp", b=0)
    [A.box((x, 0, 8.96), (.24, 6.2, .10), "steel", b=.02) for x in (-1.6, 0, 1.6)]
    # 端牆，朝 +X；另一端轉 180° 用
    E = C("furn_end"); E.block((-.35, 0, 4.95), (.6, 5.2, 8.0), "dark", b=.02, step=1.4); E.block((-.35, 0, -1.3), (.72, 7.2, 4.4), "conc", b=.05, step=1.3)
    for s in (-1, 1):
        y = s * (3.6 - .55); E.oct(-.45, y, .95, 1.1, .85, 1.2, "dark"); E.oct(-.45, y, .95, 1.1, 1.2, 4.0, "team"); E.oct(-.45, y, .9, 1.05, 4.0, 4.12, "dark"); E.oct(-.45, y, .95, 1.1, 4.12, 9.0, "shell"); E.corner(.025, s * 3.6, 1, s, 1.4, 8.4, "strip"); E.text("K%d" % (3 + s), (.032, y, 5.2), .62, "mark", n=(1, 0, 0))
    E.push(rz(PI / 2) @ at(0, 0, 0)); [E.plate(x, -.02, 2.6, 2.2, 3.2, -1, "shell", .16) for x in (-1.15, 1.15)]; E.louver(0, -.06, 5.6, 4.2, 2.0, -1, 8, "ember"); E.plate(0, -.02, 7.75, 4.5, 1.7, -1, "panel", .16); E.box((0, -.07, 4.4), (4.6, .14, .14), "accent", b=.02); E.box((0, -.09, 6.78), (3.8, .08, .09), "lamp", b=0); E.pop(); E.box((-.35, 0, 8.85), (.7, 5.0, .3), "frame", b=.03)
    return [A, E]


# ---------- CINDER WORKS：天車、流道 ----------
def kiln_over():
    start(); out = []
    P = C("run")                                                           # 天車軌道桁架 12 m，頂面 z=0
    for y in (-.8, .8):
        for z in (-.2, -2.4): P.ib((-6, y, z), (6, y, z), .3, .34, "frame", .06)
        for i in range(6): x = -6 + i * 2; P.bar((x, y, -.3), (x + 1, y, -2.3), .07, "frame"); P.bar((x + 1, y, -2.3), (x + 2, y, -.3), .07, "frame")
    [P.box((-6 + i * 2, 0, z), (.2, 1.7, .18), "frame", b=.02) for i in range(7) for z in (-.2, -2.4)]; P.box((0, 0, -.02), (12, .5, .12), "steel", b=.01); P.box((0, 0, .1), (12, .14, .16), "steel", b=.01); [P.box((x, s * .98, -2.5), (1.6, .12, .12), "lamp", b=0) for x in (-3, 3) for s in (-1, 1)]; P.box((0, .99, -1.3), (3.4, .05, .5), "hazard", b=0); P.box((0, -.99, -1.3), (3.4, .05, .5), "hazard", b=0); out.append(P)
    P = C("pyl")                                                           # 立在爐頂的支柱：z=0 爐頂、7 m 高
    [P.ib((sx * 1.9, sy * 1.7, 0), (sx * .9, sy * .85, 6.9), .34, .38, "frame", .06) for sx in (-1, 1) for sy in (-1, 1)]; [P.box((sx * 1.9, sy * 1.7, .1), (.9, .9, .24), "steel", b=.04) for sx in (-1, 1) for sy in (-1, 1)]
    for s in (-1, 1): P.bar((-1.75, s * 1.6, .8), (1.2, s * 1.15, 4.6), .09, "frame"); P.bar((1.75, s * 1.6, .8), (-1.2, s * 1.15, 4.6), .09, "frame"); P.box((0, s * 1.2, 4.6), (2.6, .22, .26), "frame", b=.02)
    P.box((0, 0, 6.9), (2.6, 2.3, .3), "steel", b=.04); out.append(P)
    P = C("crane"); S = 23                                                 # 橋：跨 46 m，軌頂 z=0；鐵水包底 -3.6
    for s in (-1, 1): P.box((s * S, 0, .55), (1.0, 7.4, .9), "accent", b=.08); [P.rod((s * S - .2, y, .3), (s * S + .2, y, .3), .32, "steel", seg=16) for y in (-2.8, -1.8, 1.8, 2.8)]; [P.box((s * S, q * 3.75, .5), (.8, .2, .5), "hazard", b=.03) for q in (-1, 1)]
    for y in (-2.1, 2.1):
        P.block((0, y, 1.9), (47, .9, 2.0), "accent", b=.05, step=2.6); [P.box((x, y + k * .47, 1.9), (.10, .05, 1.9), "frame", b=0) for x in np.arange(-22, 22.1, 2.2) for k in (-1, 1)]; P.box((0, y, 2.98), (46.6, .16, .16), "steel", b=.01); [P.box((x, y, .80), (2.0, .5, .14), "lamp", b=0) for x in (-16, -8, 0, 8, 16)]; [P.box((x, y + math.copysign(.475, y), 1.9), (6, .04, .9), "hazard", b=0) for x in (-12, 12)]; P.rail((-22.5, y + math.copysign(1.1, y), 2.7), (22.5, y + math.copysign(1.1, y), 2.7), step=2.5, r=.04, mat="steel"); P.box((0, y + math.copysign(.8, y), 2.68), (45, .75, .07), "grate", b=0)
    P.box((3, 0, 3.5), (4.4, 5.2, .9), "shell", b=.08); P.rod((2.2, -1.5, 4.5), (2.2, 1.5, 4.5), .62, "steel", seg=20); P.box((4.3, .4, 4.4), (1.2, 1.8, 1.0), "panel", b=.06); P.box((-18.5, 0, -.5), (2.4, 2.3, 2.3), "shell", b=.1); [P.box((-18.5, s * 1.16, -.35), (1.9, .05, 1.2), "glass", b=0) for s in (-1, 1)]; [P.box((-18.5 + s * 1.21, 0, -.35), (.05, 1.8, 1.2), "glass", b=0) for s in (-1, 1)]; [P.box((-18.5 + s * .8, 0, .9), (.2, 4.6, .4), "frame", b=.03) for s in (-1, 1)]
    for sx in (-1, 1):
        for sy in (-.4, .4): P.bar((3 + sx * 1.0, sy, 3.0), (3 + sx * 1.5, sy * .5, 1.1), .04, "dark", 5)
        P.slab([(-.18, -1.6), (.18, -1.6), (.24, .9), (-.24, .9)], .16, "steel", o=(3 + sx * 1.86, 0, 0), b=.02)
    P.box((3, 0, 1.0), (4.2, .6, .6), "accent", b=.06); P.push(at(3, 0, -3.6)); r = 1.5; hh = 3.2
    P.lathe([(0, 0), (r * .8, 0), (r * .85, .12), (r * .98, hh - .35), (r * 1.1, hh - .3), (r * 1.12, hh), (r * .92, hh), (r * .88, hh - .5)], "shell", seg=32); P.lathe([(0, hh - .32), (r * .90, hh - .32)], "molten", seg=32); [P.lathe([(q - .06, z), (q + .09, z), (q + .09, z + .24), (q - .06, z + .24)], "frame", seg=32) for z, q in ((.7, r * .89), (1.9, r * .95))]; [P.rod((s * r * .85, 0, hh * .66), (s * (r + .42), 0, hh * .66), .2, "steel", seg=14) for s in (-1, 1)]; P.lathe([(r * .885, 1.35), (r * .925, 1.35), (r * .93, 1.55), (r * .89, 1.55)], "ember", seg=32); P.pop(); out.append(P)
    # 鐵水流道：10 m 模組。斷面是耐火槽，液面低於槽緣，邊緣自然被槽壁遮住
    P = C("runner"); prof = [(-2.6, -2.5), (2.6, -2.5), (2.6, .55), (2.2, .85), (1.55, .85), (1.05, -.25), (-1.05, -.25), (-1.55, .85), (-2.2, .85), (-2.6, .55)]; P.prism(prof, -5, 5, "conc2", b=.05, step=1.0); [P.box((x, s * 2.05, .62), (.36, 1.2, .62), "frame", b=.05) for x in (-4.6, -1.55, 1.55, 4.6) for s in (-1, 1)]; [P.box((0, s * 2.62, .1), (9.6, .06, .3), "hazard", b=0) for s in (-1, 1)]
    bm = bmesh.new(); nx, ny = 40, 10; vs = [[bm.verts.new((-5 + 10 * i / nx, -1.36 + 2.72 * j / ny, .32 + .05 * math.sin(j / ny * PI))) for j in range(ny + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny): bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
    P.add(bm, "molten", 60); out.append(P)
    P = C("tap")                                                          # 出鐵口牆：流道的源頭，鐵水從口裡落進流道。朝 +Y
    P.block((0, -1.2, 3.4), (9, 2.4, 11), "conc", b=.08, step=1.3); P.box((0, .06, 6.6), (8.6, .3, .5), "frame", b=.04); [P.oct(s * 4.2, 0, .9, 1.0, -2, 9.4, "frame") for s in (-1, 1)]; [P.box((s * 4.2, .53, 6.0), (.16, .06, 5.0), "strip", b=0) for s in (-1, 1)]; [P.block((s * 1.9, .1, 2.8), (.9, .9, 4.2), "conc2", b=.06, step=.9) for s in (-1, 1)]; P.block((0, .1, 5.1), (4.7, .9, .7), "steel", b=.06, step=.9); P.box((0, .03, 2.9), (2.9, .06, 3.8), "furn", b=0); [P.plate(x, .08, 8.0, 2.6, 2.0, 1, "shell", .16) for x in (-2.7, 0, 2.7)]; P.box((0, .58, 5.1), (3.6, .06, .3), "hazard", b=0); P.box((0, .12, 6.95), (7.6, .12, .1), "lamp", b=0)
    bm = bmesh.new(); vs = [[bm.verts.new((x, .1 + 1.5 * math.sin(t * PI / 2) , 2.6 - 2.3 * (1 - math.cos(t * PI / 2)))) for x in np.linspace(-.85, .85, 9)] for t in np.linspace(0, 1, 12)]
    for a, b in zip(vs, vs[1:]): [bm.faces.new((a[i], a[i + 1], b[i + 1], b[i])) for i in range(8)]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); P.add(bm, "furn", 60); out.append(P)
    P = C("basin"); [P.block((x, y, .35), d, "conc2", b=.08, step=1.2) for x, y, d in ((0, -2.3, (8, .9, 4)), (0, 2.3, (8, .9, 4)), (-3.55, 0, (.9, 3.8, 4)), (3.55, 0, (.9, 3.8, 4)))]; P.box((0, 0, 1.72), (6.4, 3.9, .04), "molten", b=0); [P.box((0, s * 2.3, 2.42), (8.1, .5, .16), "frame", b=.03) for s in (-1, 1)]; [P.box((s * 3.55, 0, 2.42), (.5, 4.2, .16), "frame", b=.03) for s in (-1, 1)]; P.box((0, 2.77, 1.6), (7.6, .06, .34), "hazard", b=0); P.box((0, 2.77, .6), (6.4, .05, .9), "shell", b=.02); out.append(P)
    emit2("kl_over", out, True, 24)


# ---------- SALT RIFT：場外的鹽廠 ----------
def salt_far():
    start(); out = []; rnd = random.Random(6)
    P = C("pile"); bm = bmesh.new(); K, N = 9, 40; R = [[bm.verts.new((math.cos(2 * PI * i / N) * r_ * (1 + .06 * math.sin(i * 1.7) * (k > 0)), math.sin(2 * PI * i / N) * r_ * .8 * (1 + .05 * math.sin(i * 2.3)), 15 * (1 - k / K) ** 1.12 - (1.5 if k == K else 0))) for i in range(N)] for k in range(1, K + 1) for r_ in [22 * k / K]]; t = bm.verts.new((0, 0, 14.6))
    [bm.faces.new((t, R[0][i], R[0][(i + 1) % N])) for i in range(N)]; [bm.faces.new((a[i], b[i], b[(i + 1) % N], a[(i + 1) % N])) for a, b in zip(R, R[1:]) for i in range(N)]; P.add(bm, "mark", 80); out.append(P)
    P = C("stacker")                                                       # 堆鹽機：斜輸送臂 + 門架
    P.ib((-34, 0, 2), (20, 0, 24), 2.2, 2.4, "shell", .3); [P.bar((x, s * 1.3, 2 + (x + 34) * .407), (x + 4, s * 1.3, 4.4 + (x + 34) * .407), .18, "frame") for x in range(-34, 18, 4) for s in (-1, 1)]; [P.ib((x, s * 4, -2), (x * .9, s * 1.2, 2 + (x + 34) * .407), .7, .8, "frame", .14) for x in (-14, 4) for s in (-1, 1)]; [P.box((x, 0, 3), (1, 8, .8), "frame", b=.1) for x in (-14, 4)]; P.box((-6, 0, 16.5), (6, 4, 4), "accent", b=.15); P.box((-6, -2.05, 17), (5, .1, 1.6), "glass", b=0); P.bar((-6, 0, 18), (-6, 0, 32), .3, "frame"); [P.bar((-6, 0, 31.5), (x, 0, z), .09, "steel", 4) for x, z in ((19, 24.5), (-30, 5), (8, 20))]; out.append(P)
    P = C("plant")                                                         # 精製廠：塔槽、廠房、管廊
    P.block((0, 6, 9), (46, 18, 22), "shell", b=.15, step=5); [P.box((-23 + i * 4.6, -3.15, 9), (.5, .4, 22), "frame", b=0) for i in range(11)]; [P.box((0, -3.1, z), (44, .15, 1.8), "glass", b=0) for z in (6, 12, 17)]; P.box((0, -3.3, 19.4), (46, .5, 1.0), "accent", b=.05); P.box((0, 6, 20.4), (47, 19, .8), "frame", b=.1)
    for x, r, h, m in ((-34, 5, 30, "shell"), (-46, 4, 38, "shell"), (32, 6, 20, "panel"), (46, 6, 20, "shell")): P.lathe([(r, -3), (r, h - 2), (r * .8, h - .4), (0, h)], m, at(x, 0, 0), 28); [P.lathe([(r - .1, z), (r + .5, z), (r + .5, z + .3), (r - .1, z + .3)], "frame", at(x, 0, 0), 28) for z in np.arange(6, h - 2, 7)]; P.lathe([(r + .03, h * .55), (r + .03, h * .55 + 1.4)], "accent", at(x, 0, 0), 28)
    [P.rod((-52, -7 + k, 6 + k * .9), (52, -7 + k, 6 + k * .9), .5, m, seg=10) for k, m in enumerate(("pipe", "accent", "shell"))]; [P.box((x, -6, 2.5), (.8, 4, 11), "frame", b=.05) for x in range(-48, 52, 16)]; P.rod((14, 14, 18), (14, 14, 48), 1.5, "shell", seg=16); P.rod((14, 14, 42), (14, 14, 44), 1.56, "accent", seg=16); out.append(P)
    P = C("tanks"); [(P.lathe([(8, -3), (8, 13), (5, 15.4), (0, 16.4)], "shell", at(x, 0, 0), 36), P.lathe([(8.03, 9), (8.05, 9), (8.05, 11), (8.03, 11)], "accent", at(x, 0, 0), 36), [P.lathe([(7.9, z), (8.4, z), (8.4, z + .3), (7.9, z + .3)], "frame", at(x, 0, 0), 36) for z in (4, 12.8)], P.lathe([(8.4, 14), (8.5, 14), (8.5, 14.12), (8.4, 14.12)], "steel", at(x, 0, 0), 36)) for x in (-20, 0, 20)]; P.rod((-28, -9.6, 1), (28, -9.6, 1), .6, "pipe", seg=12); out.append(P)
    P = C("mast"); P.lathe([(1.8, -4), (1.0, 40), (.75, 62), (0, 62)], "shell", seg=20); P.box((0, .6, 63), (2.4, 6.4, 2.6), "shell", b=.4); P.lathe([(0, 0), (1.1, .3), (1.3, 1.4), (0, 1.5)], "frame", at(0, -2.6, 63) @ rx(PI / 2), 16)                 # 風機
    for k in range(3): P.push(at(0, -3.5, 63) @ ry(k * 2 * PI / 3 + .3)); P.slab([(-.5, 1), (.9, 4), (.6, 14), (.15, 30), (-.1, 30), (-.5, 8)], .28, "shell", u=(1, 0, 0), v=(0, 0, 1), b=.08); P.pop()
    out.append(P)
    P = C("lampost"); P.oct(0, 0, .5, .5, -1, 9.0, "frame", .1); P.box((0, 1.2, 9.0), (.3, 2.6, .18), "frame", b=.04); P.box((0, 1.9, 8.9), (.24, 1.1, .05), "lamp", b=0); P.oct(0, 0, .9, .9, -1, .7, "conc", .16); out.append(P)
    P = C("rack")                                                         # 堤頂管廊 12 m
    [P.ib((x, y, -2), (x, y, 4.2), .3, .34, "frame", .06) for x in (-4, 4) for y in (-1.5, 1.5)]; [P.box((x, 0, z), (.3, 3.7, .3), "frame", b=.03) for x in (-4, 4) for z in (2.2, 4.2)]
    for y, z, r, m in ((-1, 2.8, .45, "shell"), (0, 2.65, .3, "accent"), (.9, 2.75, .4, "pipe"), (-.7, 4.7, .36, "pipe"), (.6, 4.85, .5, "shell")): P.rod((-6, y, z), (6, y, z), r, m, seg=16, bev=.01); [P.rod((x - .06, y, z), (x + .06, y, z), r * 1.15, "steel", seg=16, bev=.01) for x in (-5.9, 0)]
    out.append(P); emit2("sl_far", out, False, 24, 12)


JOBS2 = dict(salt=lambda: cover_set("salt", "sl", False), kiln=lambda: cover_set("kiln", "kl", True), salt_far=salt_far, kiln_over=kiln_over)
if __name__ == "__main__":
    for j in sys.argv[sys.argv.index("--") + 1:]:
        try: JOBS2[j](); print("EXPORT-DONE", j, flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", j, repr(e), [(f.name, f.lineno) for f in traceback.extract_tb(e.__traceback__)], flush=True)
