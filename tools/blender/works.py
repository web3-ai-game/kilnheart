"""CINDER WORKS 熔煉廠的場景物件：爐列、廠房、煙囪、鐵水包、龍門吊、高架管線、遠景。
全部輸出幾何（UV 以公尺計）＋頂點色 AO，材質由 js/world_kiln.js 依名字接手。尺寸對齊 js/maps.js 的碰撞框。
用法：run.sh works.py furnace house stack props net sky（可只給其中幾個）"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *
from props import grid_cut

NAMES = "conc conc2 brick steel rust frame skin clad yellow hazard dark slag win furn ember molten heat lamp cool".split()
X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
at, rx, ry, rz = lambda x, y, z: M.Translation((x, y, z)), lambda a: M.Rotation(a, 4, "X"), lambda a: M.Rotation(a, 4, "Y"), lambda a: M.Rotation(a, 4, "Z")


class W(Part):
    """Part 加上公尺 UV：平面用立方體投影，車削件沿圓周展開（磚縫才不會在弧面上拉歪）"""
    cyl = None

    def add(s, bm, mat, smooth=35):
        o = super().add(bm, mat, smooth); me = o.data; uv = me.uv_layers.new(name="UVMap").data; vs, ls = me.vertices, me.loops
        for f in me.polygons:
            if s.cyl:
                inv, rr = s.cyl; n = (inv.to_3x3() @ f.normal).normalized(); P = [inv @ vs[ls[i].vertex_index].co for i in f.loop_indices]
                if abs(n.z) > .75: Q = [(p.x, p.y) for p in P]
                else:
                    a = [math.atan2(p.y, p.x) for p in P]; k = max(range(len(P)), key=lambda i: P[i].xy.length); Q = [((x - 2 * PI * round((x - a[k]) / (2 * PI))) * rr, p.z) for x, p in zip(a, P)]
            else:
                n = f.normal; a = max(range(3), key=lambda i: abs(n[i])); Q = [(c.y, c.z) if a == 0 else (c.x, c.z) if a == 1 else (c.x, c.y) for c in (vs[ls[i].vertex_index].co for i in f.loop_indices)]
            for i, q in zip(f.loop_indices, Q): uv[i].uv = q
        return o

    def lathe(s, prof, mat, m=None, seg=24, a0=0, a1=2 * PI, smooth=35):
        r = max(p[0] for p in prof); s.cyl = ((s.stack[-1] @ m if m else s.stack[-1]).inverted(), r) if r > .2 else None
        o = super().lathe(prof, mat, m, seg, a0, a1, smooth); s.cyl = None; return o

    def bar(s, a, b, r, mat="rust", seg=6): return s.rod(a, b, r, mat, seg=seg, bev=.002)

    def block(s, c, d, mat, b=.05, step=1.2, tx=1, ty=1):
        """切細的方塊，大面上的頂點 AO 才有解析度"""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=M.Diagonal((*d, 1)), verts=bm.verts)
        for v in bm.verts:
            if v.co.z > 0: v.co.x *= tx; v.co.y *= ty
        s.bevel(bm, b, 1); bmesh.ops.translate(bm, vec=c, verts=bm.verts); grid_cut(bm, step); return s.add(bm, mat)

    def prism(s, pts, x0, x1, mat, b=.03, step=1.3):
        """YZ 斷面沿 X 拉伸"""
        bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x0, *p)) for p in pts]); e = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[g for g in e["geom"] if isinstance(g, bmesh.types.BMVert)], vec=(x1 - x0, 0, 0)); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s.bevel(bm, b, 1); grid_cut(bm, step); return s.add(bm, mat)

    def ib(s, a, b, w=.24, h=.3, mat="frame", t=.045):
        a, b = V(a), V(b); d = b - a; L = d.length; s.push(M.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
        s.box((0, 0, L / 2), (t, h, L), mat, b=0); [s.box((0, k * h / 2, L / 2), (w, t, L), mat, b=0) for k in (-1, 1)]; s.pop()

    def sheet(s, m, w, h, mat="clad", pitch=.30, dep=.06, row=1.4):
        """波浪板，朝 -Y"""
        n = max(2, round(w / pitch)); q = w / n; p = []
        for i in range(n): x = -w / 2 + i * q; p += [(x, 0), (x + q * .34, 0), (x + q * .5, dep), (x + q * .84, dep)]
        p.append((w / 2, 0)); st = max(1, round(h / row)); bm = bmesh.new(); R = [[bm.verts.new((u, v, h * k / st)) for u, v in p] for k in range(st + 1)]
        for a, b in zip(R, R[1:]):
            for i in range(len(p) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.transform(m); return s.add(bm, mat, 20)

    def rail(s, a, b, h=1.05, step=1.6, r=.028, mat="rust"):
        a, b = V(a), V(b); n = max(1, round((b - a).length / step)); [s.bar(a.lerp(b, i / n), a.lerp(b, i / n) + Z * h, r, mat, 5) for i in range(n + 1)]; [s.bar(a + Z * k, b + Z * k, r, mat, 5) for k in (h * .52, h)]

    def ladder(s, x, y, z0, z1, n=(0, -1), w=.5, mat="rust"):
        d = V((n[1], -n[0], 0)) * w / 2; p = V((x, y, 0)); [s.bar(p + d * k + Z * z0, p + d * k + Z * z1, .03, mat, 5) for k in (-1, 1)]; [s.bar(p - d + Z * z, p + d + Z * z, .018, mat, 4) for z in np.arange(z0 + .3, z1, .36)]

    def duct(s, pts, r, mat="clad", seg=14):
        """直管段 + 接頭環"""
        P = [V(p) for p in pts]
        for a, b in zip(P, P[1:]): s.rod(a, b, r, mat, seg=seg, bev=.01)
        for p, q in zip(P[1:-1], P[2:]): bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r * 1.02); bmesh.ops.translate(bm, vec=p, verts=bm.verts); s.add(bm, mat, 60)
        for a, b in zip(P, P[1:]):
            d = b - a; n = max(1, int(d.length / 2.2))
            for i in range(n + 1): c = a + d * ((i + .5) / (n + 1)); u = d.normalized() * .05; s.rod(c - u, c + u, r * 1.13, "rust", seg=seg, bev=.01)

    def lump(s, c, r, mat, rnd, flat=.6):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
        for v in bm.verts: v.co *= rnd.uniform(.55, 1.3); v.co.z *= flat
        bm.transform(at(*c) @ rz(rnd.uniform(0, 6))); s.add(bm, mat, 12)


def emit(name, parts, samples=32, dist=5):
    obs = [p.finish() for p in parts]; sc = bpy.context.scene
    for i, o in enumerate(obs): o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER"); o.data.color_attributes.active_color_index = 0; o.location.x = i * 400
    bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
    sc.cycles.samples = samples; w = bpy.data.worlds.new("w"); sc.world = w; w.light_settings.distance = dist; bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    for o in obs: o.location.x = 0; print("EXPORT-TRI", name, o.name, sum(len(p.vertices) - 2 for p in o.data.polygons))
    export(obs, name)


def begin():
    reset(); [plain(n, "#888888") for n in NAMES]


# ---------- 爐列：每節 5.2 × 7.2 × 5.4 ----------
def furnace():
    begin(); A = W("mod"); prof = [(-3.15, .5), (3.15, .5), (3.05, 3.3), (2.5, 4.15), (1.5, 4.7), (0, 4.9), (-1.5, 4.7), (-2.5, 4.15), (-3.05, 3.3)]
    A.block((0, 0, -.3), (5.2, 7.2, 1.6), "conc", b=.04); [A.prism(prof, a, b, "brick") for a, b in ((-2.6, -.98), (.98, 2.6))]
    A.prism([(-3.08, 2.58), (3.08, 2.58), (3.05, 3.3), (2.5, 4.15), (1.5, 4.7), (0, 4.9), (-1.5, 4.7), (-2.5, 4.15), (-3.05, 3.3)], -.98, .98, "brick"); A.block((0, 0, .78), (1.96, 6.2, .56), "brick", b=.03)
    A.box((0, 0, 1.8), (1.94, 2.6, 1.6), "furn", b=0)                              # 爐膛：前後爐口之間的熾熱爐襯，鋼坯從爐口探出頭
    for x, y in ((-.56, .1), (0, -.22), (.56, .25)): A.box((x, y, 1.23), (.26, 6.5, .24), "ember", b=.02, seg=1); [A.box((x, y + s * 3.29, 1.23), (.27, .12, .25), "rust", b=.02, seg=1) for s in (-1, 1)]
    for s in (-1, 1):
        for q in (-1, 1): A.box((q * .965, s * 2.15, 1.8), (.04, 1.75, 1.56), "ember", b=0); A.box((q * 1.10, s * 3.16, 1.78), (.26, .34, 1.86), "steel", b=.03)
        A.box((0, s * 2.15, 1.075), (1.9, 1.75, .03), "ember", b=0); A.box((0, s * 2.15, 2.565), (1.9, 1.75, .03), "ember", b=0)
        A.box((0, s * 3.18, 2.76), (2.7, .36, .30), "steel", b=.03); A.box((0, s * 3.28, .98), (2.7, .50, .16), "hazard", b=.02)
        # 爐門：半提起的耐火門板、吊鏈、配重樑
        A.box((0, s * 3.38, 3.06), (1.96, .16, 1.30), "rust", b=.03); [A.box((x, s * 3.47, 3.06), (.10, .08, 1.30), "frame", b=.01) for x in (-.72, 0, .72)]; [A.box((0, s * 3.47, z), (1.96, .07, .09), "frame", b=.01) for z in (2.55, 3.55)]; [A.bar((x, s * 3.4, 3.7), (x, s * 3.4, 4.95), .028, "dark", 5) for x in (-.6, .6)]; A.box((0, s * 3.38, 5.0), (2.0, .20, .22), "frame", b=.02)
        for x in (-2.44, -1.42, 1.42, 2.44): A.box((x, s * 3.28, 2.75), (.20, .30, 4.5), "frame", b=.015); A.box((x, s * 3.36, .72), (.42, .40, .40), "conc2", b=.03)
        for z in (1.05, 3.45): [A.box((q * 1.93, s * 3.24, z), (1.0, .16, .20), "frame", b=.01) for q in (-1, 1)]
        # 煤氣總管、燒嘴支管、閥輪、窺火孔
        A.rod((-2.6, s * 3.12, 4.78), (2.6, s * 3.12, 4.78), .21, "yellow", seg=12); [A.rod((x, s * 3.12, 4.78), (x + .07, s * 3.12, 4.78), .29, "rust", seg=12) for x in (-2.55, 2.42)]
        for q in (-1, 1): A.pipe([(q * 1.93, s * 3.14, 4.62), (q * 1.93, s * 3.44, 4.2), (q * 1.93, s * 3.46, 3.0), (q * 1.93, s * 3.42, 2.15), (q * 1.93, s * 3.0, 1.98)], .085, "yellow", seg=8, sub=4); A.lathe([(.11, 0), (.17, 0), (.17, .05), (.11, .05)], "steel", at(q * 1.93, s * 3.52, 3.0) @ rx(-s * PI / 2), 12); A.box((q * 1.93, s * 3.13, 1.98), (.40, .14, .40), "steel", b=.03); A.box((q * 1.93, s * 3.12, 1.48), (.22, .10, .13), "ember", b=.01)
    for x in (-2.44, -1.42, 1.42, 2.44): A.ib((x, -3.3, 5.02), (x, 3.3, 5.02), .16, .2)
    A.box((0, 2.95, 5.17), (5.2, 1.15, .07), "steel", b=.01); A.box((0, 3.52, 5.28), (5.2, .04, .22), "hazard", b=0); A.rail((-2.6, 3.5, 5.2), (2.6, 3.5, 5.2), step=1.3)
    A.rod((-2.6, -1.3, 5.75), (2.6, -1.3, 5.75), .60, "clad", seg=20, bev=.01); [A.rod((x - .06, -1.3, 5.75), (x + .06, -1.3, 5.75), .66, "rust", seg=20, bev=.01) for x in (-1.7, 0, 1.7)]; [A.box((x, -1.3, 5.2), (.3, 1.3, .3), "frame", b=.02) for x in (-1.7, 1.7)]
    A.rod((-2.6, .5, 5.32), (2.6, .5, 5.32), .16, "rust", seg=10); A.rod((-2.6, .95, 5.26), (2.6, .95, 5.26), .10, "skin", seg=8); A.pipe([(.4, .5, 5.4), (.4, .2, 5.9), (.4, -.4, 5.9), (.4, -.8, 5.8)], .11, "rust", seg=8, sub=4)
    # 端牆（朝 +X）
    ends = []
    for name, sx in (('end', 1), ('end2', -1)):                      # end2 是鏡像，兩端的走道與煙道才對得上
        E = W(name); E.push(M.Scale(sx, 4, (1, 0, 0))); E.prism(prof, -.10, .06, "brick", b=.02); [E.box((.08, y, 2.65), (.24, .24, 4.7), "frame", b=.015) for y in (-2.9, -1.1, 1.1, 2.9)]; [E.box((.10, 0, z), (.22, 6.0, .22), "frame", b=.015) for z in (1.0, 3.2, 4.5)]
        E.lathe([(0, 0), (.62, 0), (.62, .10), (.50, .12), (.48, .06), (0, .06)], "steel", at(.06, 0, 2.1) @ ry(PI / 2), 20); E.lathe([(0, 0), (.40, 0), (.36, .10), (0, .12)], "ember", at(.08, 0, 2.1) @ ry(PI / 2), 16); E.ladder(.24, 2.35, 0, 6.2, n=(1, 0)); E.box((.13, -2.0, 1.7), (.22, .9, 1.3), "skin", b=.03); E.box((.245, -2.0, 2.05), (.02, .5, .2), "cool", b=0); E.box((.13, 0, 4.0), (.10, 2.6, .5), "hazard", b=.01)
        E.box((.20, 0, 4.86), (.36, 1.5, .16), "frame", b=.02); E.box((.20, 0, 4.76), (.26, 1.3, .06), "lamp", b=0); E.rail((0, 2.4, 5.2), (0, 3.5, 5.2)); E.lathe([(0, 0), (.60, 0), (.60, .12), (.3, .3), (0, .34)], "rust", at(-.02, -1.3, 5.75) @ ry(PI / 2), 20); ends.append(E)
    # 爐尾煙囪，原點在爐頂
    K = W("stk"); K.block((0, 0, 5.3), (2.5, 2.7, 1.6), "brick", b=.06, step=.8); K.box((0, 0, 6.15), (2.8, 3.0, .22), "conc2", b=.04); K.lathe([(1.05, 6.2), (1.05, 6.6), (.92, 6.8), (.82, 14.3), (.95, 14.35), (.95, 14.7), (.70, 14.7), (.66, 13.8)], "rust", seg=20); K.lathe([(0, 13.8), (.68, 13.8)], "ember", seg=16)
    for z in (8.2, 10.0, 12.2): r = 1.05 - (z - 6.2) * .028; K.lathe([(r - .1, z), (r + .02, z), (r + .02, z + .16), (r - .1, z + .16)], "frame", seg=20)
    K.lathe([(.8, 10.9), (1.75, 10.9), (1.75, 10.98), (.8, 10.98)], "steel", seg=16); K.lathe([(1.70, 11.9), (1.75, 11.9), (1.75, 11.96), (1.70, 11.96)], "rust", seg=16); [K.bar((math.cos(i * PI / 6) * 1.72, math.sin(i * PI / 6) * 1.72, 10.9), (math.cos(i * PI / 6) * 1.72, math.sin(i * PI / 6) * 1.72, 11.95), .025, "rust", 4) for i in range(12)]; K.ladder(0, -1.12, 6.2, 11, n=(0, -1), w=.45); K.duct([(0, 1.0, 5.6), (-2.2, .4, 5.75)], .5, "clad", 14); K.box((.88, 0, 14.2), (.14, .14, .2), "heat", b=.03)
    emit("wk_furnace", [A, *ends, K])


# ---------- 廠房 ----------
def facade(P, k, half, L, H, spec, rnd):
    """一面牆。spec 每格一字：W 高窗 V 雙層窗 C 浪板 D 捲門 L 百葉 B 磚。局部座標 y=0 是牆面、-y 朝外"""
    P.push(rz(k * PI / 2) @ at(0, -half, 0)); n = len(spec); b = L / n; P.block((0, .10, .1), (L + .24, .44, 2.2), "conc", b=.04); P.box((0, -.02, H - .10), (L + .1, .22, .26), "frame", b=.015)
    for i in range(n + 1): P.box((-L / 2 + i * b, -.04, H / 2 + .3), (.22, .24, H - .6), "frame", b=.012)
    for i, c in enumerate(spec):
        x = -L / 2 + (i + .5) * b; w = b - .2; z0, h = 1.2, H - 1.4
        if c == "B": P.block((x, .02, z0 + h / 2), (w, .10, h), "brick", b=.01)
        elif c != "D": P.sheet(at(x, -.03, z0), w, h)
        for a, q in {"W": [(.40, .92)], "V": [(.12, .44), (.56, .90)], "B": [(.45, .85)]}.get(c, []):
            zb, zt = z0 + h * a, z0 + h * q; P.box((x, -.07, (zb + zt) / 2), (w * .86, .05, zt - zb), "win", b=0); P.box((x, -.12, zb - .06), (w * .95, .20, .10), "steel", b=.01); P.box((x, -.10, zt + .05), (w * .95, .14, .09), "frame", b=.01); [P.box((x + s * w * .45, -.09, (zb + zt) / 2), (.07, .12, zt - zb), "frame", b=0) for s in (-1, 1)]; P.box((x, -.09, (zb + zt) / 2), (.05, .10, zt - zb), "frame", b=0)
        if c == "L":
            P.box((x, -.06, z0 + h * .45), (w * .84, .06, h * .55), "dark", b=0); m = 8; [P.box((x, -.12, z0 + h * (.20 + .5 * (j + .5) / m)), (w * .82, .02, h * .5 / m * 1.1), "steel", b=0, rot=(-.7, 0, 0)) for j in range(m)]; [P.box((x, -.12, z0 + h * q), (w * .9, .14, .08), "frame", b=.01) for q in (.17, .73)]
        if c == "D":
            dh = min(4.2, H - 1.5); P.box((x, -.03, dh / 2), (w, .10, dh), "skin", b=0); [P.box((x, -.10, .25 + j * .30), (w, .05, .20), "skin", b=.02, seg=1) for j in range(int(dh / .30))]; [P.box((x + s * (w / 2 + .02), -.14, dh / 2), (.20, .22, dh), "hazard", b=.02) for s in (-1, 1)]; P.box((x, -.12, dh + .16), (w + .2, .30, .36), "steel", b=.03); P.sheet(at(x, -.03, dh + .3), w, H - dh - .4); P.box((x, -.22, dh + .52), (.9, .26, .14), "frame", b=.02); P.box((x, -.22, dh + .43), (.76, .18, .05), "lamp", b=0)
    P.pop()


def saw(P, w, d, z, rise, n):
    """鋸齒屋頂，直立面是採光玻璃"""
    t = w / n; a = math.atan2(rise - .25, t); L = math.hypot(t, rise - .25)
    P.box((0, 0, z + .06), (w + .3, d + .3, .16), "steel", b=.02)
    for i in range(n):
        x = -w / 2 + i * t; P.slab([(0, 0), (t, 0), (t, .25), (0, rise)], d, "clad", o=(x, 0, z + .1), u=(1, 0, 0), v=(0, 0, 1), b=.02, seg=1); P.box((x - .03, 0, z + .1 + rise * .5), (.05, d - .5, rise - .34), "win", b=0); P.box((x + .06, 0, z + .14 + rise), (.34, d + .2, .10), "frame", b=.015); k = max(2, round(d / 1.5)); [P.box((x - .06, -d / 2 + .25 + (d - .5) * j / k, z + .1 + rise * .5), (.07, .07, rise - .3), "frame", b=0) for j in range(k + 1)]
        P.push(at(x, 0, z + .1 + rise) @ ry(a)); [P.box((L / 2, -d / 2 + .3 + j * .6, .03), (L - .1, .05, .08), "clad", b=0) for j in range(int((d - .3) / .6) + 1)]; P.pop()


def fan(P, x, y, z, r):
    P.lathe([(r, z), (r, z + .5), (r * .92, z + .72), (r * 1.02, z + .95), (r * .94, z + .95), (r * .84, z + .72), (r * .9, z + .1), (0, z + .1)], "skin", at(x, y, 0), 20); [P.box((x, y, z + .5), (r * 1.6, .22, .03), "steel", b=0, rot=(.35, 0, i * PI / 3)) for i in range(3)]; [P.bar((x + math.cos(i * PI / 4) * r * .9, y + math.sin(i * PI / 4) * r * .9, z + .92), (x - math.cos(i * PI / 4) * r * .9, y - math.sin(i * PI / 4) * r * .9, z + .92), .018, "dark", 4) for i in range(4)]; P.lathe([(0, z + .3), (.2, z + .3), (.2, z + .7), (0, z + .74)], "dark", at(x, y, 0), 10)


def stair(P, y, x0, x1, h, s=1):
    """貼牆外梯：x0→x1 上升到 h，頂端平台"""
    n = max(4, round(h / .28)); d = x1 - x0; g = 1 if d > 0 else -1; top = x1 + g * 1.1
    for q in (-.36, .36): P.slab([(x0, 0), (x0 + g * .3, 0), (x1, h - .1), (x1, h + .05), (x0, .28)], .06, "yellow", o=(0, y + q, 0), u=(1, 0, 0), v=(0, 0, 1), b=0); P.rail((x0, y + q, .1), (x1, y + q, h), step=1.3, r=.024)
    [P.box((x0 + d * (i + .5) / n, y, h * (i + 1) / n - .03), (abs(d) / n * 1.05, .7, .04), "steel", b=0) for i in range(n)]; P.box(((x1 + top) / 2, y, h), (abs(top - x1), .84, .08), "steel", b=.01); P.rail((x1, y + s * .4, h), (top, y + s * .4, h), step=1.0, r=.024); P.rail((top, y - .4, h), (top, y + .4, h), step=.9, r=.024); [P.box((top - g * .1, y + q, h / 2), (.09, .09, h), "frame", b=0) for q in (-.34, .34)]; P.box(((x1 + top) / 2, y - s * .42, h + 1.05), (.85, .08, 2.0), "rust", b=.02); P.box(((x1 + top) / 2, y - s * .50, h + 2.25), (.42, .2, .1), "lamp", b=0)


def shell_(P, w, d, h, sp, rnd, mat="conc"):
    """內芯 + 四面牆；+Y 側讓出 0.95 m 給外梯。回傳牆體的 (寬, 深, y 中心)"""
    W0, D0 = w - .56, d - .56 - .85; P.push(at(0, -.42, 0)); P.block((0, 0, h / 2 - .75), (W0 - .1, D0 - .1, h + 1.4), mat, b=.02); [facade(P, k, (D0 if k % 2 == 0 else W0) / 2, W0 if k % 2 == 0 else D0, h, s, rnd) for k, s in enumerate(sp)]; P.pop(); return W0, D0


def house():
    begin(); rnd = random.Random(5); out = []
    # a 9×7×6 鋸齒廠房
    P = W("ha"); a, b = shell_(P, 9, 7, 5.9, ("DWWD", "VCV", "CWWC", "LVB"), rnd); P.push(at(0, -.42, 0)); saw(P, a, b, 5.9, 1.55, 3); P.pop(); stair(P, 3.02, 3.4, -.4, 3.4); P.duct([(-3.6, 2.65, 1.0), (-3.6, 2.65, 6.6), (-3.6, 1.2, 7.4)], .30); P.box((-2.2, 3.0, .8), (1.3, .7, 1.7), "skin", b=.04); P.box((-2.2, 3.36, 1.1), (.8, .03, .4), "cool", b=0); out.append(P)
    # b 10×7×7 高窗泵房：山形屋頂 + 天窗樓 + 大煙道
    P = W("hb"); a, b = shell_(P, 10, 7, 6.6, ("BWDWB", "VBV", "BWWWB", "VBV"), rnd, "brick"); P.push(at(0, -.42, 0)); P.prism([(-b / 2 - .15, 6.55), (b / 2 + .15, 6.55), (b / 2 + .15, 6.75), (1.2, 7.9), (-1.2, 7.9), (-b / 2 - .15, 6.75)], -a / 2 - .15, a / 2 + .15, "clad"); P.block((0, 0, 8.2), (a - 1.6, 2.1, .9), "frame", b=.02); [P.box((0, s * 1.07, 8.25), (a - 2.0, .05, .62), "win", b=0) for s in (-1, 1)]; [P.box((-a / 2 + 1.2 + i * (a - 2.4) / 6, s * 1.10, 8.25), (.08, .08, .8), "frame", b=0) for i in range(7) for s in (-1, 1)]; P.box((0, 0, 8.72), (a - 1.2, 2.6, .14), "clad", b=.02)
    [P.box((-a / 2 + .5 + i * .8, s * 2.05, 7.36), (.06, 2.25, .07), "clad", b=0, rot=(-s * .47, 0, 0)) for i in range(int(a / .8)) for s in (-1, 1)]; P.pop(); stair(P, 3.02, -4.2, .0, 3.9); P.duct([(4.0, 2.75, .4), (4.0, 2.75, 7.8), (4.0, .6, 9.2), (4.0, .6, 11.4)], .42); P.lathe([(0, 11.7), (.7, 11.55), (.72, 11.5), (0, 11.5)], "rust", at(4.0, .6, 0), 14); [P.bar((4 + q, .6, 11.3), (4 + q, .6, 11.6), .03, "rust", 4) for q in (-.4, .4)]; P.box((-3.4, 3.0, .9), (1.0, .7, 1.8), "skin", b=.04); out.append(P)
    # c 8×8×6 集塵站：鋼架上的箱體與雙旋風筒
    P = W("hc"); P.block((0, 0, 1.0), (7.0, 7.0, 4.4), "conc", b=.05); [P.block((sx * 3.6, sy * 3.6, .1), (.8, .8, 1.6), "conc2", b=.05) for sx in (-1, 1) for sy in (-1, 1)]
    for k in range(4):
        P.push(rz(k * PI / 2)); [P.ib((x, -3.62, .6), (x, -3.62, 7.2), .26, .3) for x in (-3.6, 0)]; P.bar((-3.5, -3.62, 1.0), (-.1, -3.62, 3.2), .06, "frame"); P.bar((.1, -3.62, 3.2), (3.5, -3.62, 1.0), .06, "frame"); P.block((0, -3.4, 5.25), (6.9, .3, 3.7), "skin", b=.03); [P.box((-3.0 + i * .75, -3.6, 5.25), (.10, .16, 3.6), "skin", b=0) for i in range(9)]; [P.box((0, -3.62, z), (7.3, .22, .22), "frame", b=.01) for z in (3.35, 5.2, 7.1)]; P.pop()
    P.box((0, 0, 7.15), (7.5, 7.5, .2), "steel", b=.03); [P.rail((-3.7 * c - 3.7 * s_, -3.7 * s_ + 3.7 * c, 7.2), (3.7 * c - 3.7 * s_, 3.7 * s_ + 3.7 * c, 7.2), step=1.85) for c, s_ in ((1, 0), (0, 1), (-1, 0), (0, -1))]
    for x in (-1.7, 1.7): P.lathe([(0, 7.2), (.55, 7.2), (1.35, 9.0), (1.35, 11.0), (1.2, 11.35), (.55, 11.5), (.55, 12.2), (.62, 12.2), (.62, 12.35), (0, 12.35)], "clad", at(x, .8, 0), 20); [P.lathe([(1.33, z), (1.45, z), (1.45, z + .12), (1.33, z + .12)], "rust", at(x, .8, 0), 20) for z in (9.0, 10.8)]; [P.bar((x + p * .95, .8 + q * .95, 7.2), (x + p * .95, .8 + q * .95, 9.2), .06, "frame") for p in (-1, 1) for q in (-1, 1)]
    P.duct([(-1.7, -.5, 10.2), (-1.7, -2.4, 10.2), (1.7, -2.4, 10.2), (1.7, -.5, 10.2)], .38); P.box((-1.7, -3.72, 1.5), (1.5, .14, 2.8), "rust", b=.02); P.box((-1.7, -3.78, 3.05), (.7, .18, .12), "lamp", b=0); P.box((1.9, -3.75, 1.3), (1.6, .3, 1.7), "skin", b=.04); P.ladder(2.6, 3.86, 0, 8.2, n=(0, 1)); P.lathe([(0, 0), (.2, 0), (.2, .2), (0, .26)], "heat", at(3.5, 3.5, 7.4), 8); out.append(P)
    # d 12×7×5 長型變電廠房
    P = W("hd"); a, b = shell_(P, 12, 7, 4.9, ("LWDWWL", "LBV", "CWWWWC", "VDB"), rnd); P.push(at(0, -.42, 0)); saw(P, a, b, 4.9, 1.4, 4); P.pop(); stair(P, 3.02, -1.2, 2.2, 2.9)
    for i in range(3): x = -5.0 + i * 1.35; P.box((x, 3.0, 1.0), (1.05, .75, 1.9), "skin", b=.05); [P.box((x - .4 + j * .2, 3.40, 1.0), (.05, .06, 1.5), "frame", b=0) for j in range(5)]; [P.lathe([(.05, 0), (.13, .05), (.05, .12), (.13, .18), (.05, .25), (.13, .31), (.04, .4)], "conc2", at(x + q, 3.0, 1.95), 8) for q in (-.3, .3)]
    P.duct([(4.9, 2.8, .3), (4.9, 2.8, 5.4), (4.9, 1.6, 6.4)], .28); out.append(P)
    # e 8×6×5 壓縮機房：平頂、女兒牆、兩具大風扇
    P = W("he"); a, b = shell_(P, 8, 6, 4.9, ("WDLW", "BV", "CLLC", "VB"), rnd, "brick"); P.push(at(0, -.42, 0)); P.box((0, 0, 4.95), (a + .3, b + .3, .22), "conc2", b=.04); [P.box((0, s * (b / 2 + .02), 5.3), (a + .3, .2, .7), "conc", b=.03) for s in (-1, 1)]; [P.box((s * (a / 2 + .02), 0, 5.3), (.2, b + .1, .7), "conc", b=.03) for s in (-1, 1)]; fan(P, -1.9, 0, 5.05, 1.35); fan(P, 1.4, 0, 5.05, 1.35); P.box((3.1, .9, 5.6), (.9, 1.6, 1.1), "skin", b=.05); P.pop(); stair(P, 2.52, 3.0, .4, 2.7); P.duct([(-3.2, 2.35, .3), (-3.2, 2.35, 5.6), (-3.2, 1.2, 6.3)], .26); out.append(P)
    emit("wk_house", out)


# ---------- 煙囪 ----------
def stack():
    begin(); out = []
    for h in (24, 17, 20):
        P = W(f"st{h}"); r = lambda z: 2.15 - .75 * z / h; zs = [1.0 + (h - 2.0) * i / 14 for i in range(15)]
        P.lathe([(2.6, -2), (2.6, .5), (2.5, .7), (2.35, .7), (2.3, .5), (0, .5)], "conc", seg=28); k = 9
        P.lathe([(r(0) + .15, .4), (r(1) + .12, 1.0)] + [(r(z), z) for z in zs[1:k + 1]], "brick", seg=28); P.lathe([(r(z) + (.02 if i else -.02), z) for i, z in enumerate(zs[k:])] + [(r(h) + .22, h - .9), (r(h) + .22, h), (r(h) - .28, h), (r(h) - .30, h - 1.6)], "conc", seg=28); P.lathe([(0, h - 1.5), (r(h) - .28, h - 1.5)], "ember", seg=20)
        for z in zs[1::2]: P.lathe([(r(z) - .04, z), (r(z) + .06, z), (r(z) + .06, z + .14), (r(z) - .04, z + .14)], "rust", seg=28)
        P.lathe([(r(zs[-1]) - .02, h - 3.4), (r(zs[-1]) + .10, h - 3.4), (r(zs[-1]) + .06, h - 2.4), (r(zs[-1]) - .02, h - 2.4)], "hazard", seg=28)
        for zz in (h * .55, h - 4.6):
            q = r(zz) + .95; P.lathe([(r(zz) - .1, zz), (q, zz), (q, zz + .08), (r(zz) - .1, zz + .08)], "steel", seg=24); P.lathe([(q - .06, zz + 1.02), (q, zz + 1.02), (q, zz + 1.08), (q - .06, zz + 1.08)], "rust", seg=24); [P.bar((math.cos(i * PI / 8) * (q - .03), math.sin(i * PI / 8) * (q - .03), zz), (math.cos(i * PI / 8) * (q - .03), math.sin(i * PI / 8) * (q - .03), zz + 1.05), .026, "rust", 4) for i in range(16)]; [P.bar((math.cos(i * PI / 4) * (r(zz) - .05), math.sin(i * PI / 4) * (r(zz) - .05), zz - .9), (math.cos(i * PI / 4) * (q - .1), math.sin(i * PI / 4) * (q - .1), zz), .04, "rust", 4) for i in range(8)]
        n = int((h - 5.5) / .4); lean = lambda z: -(r(z) + .22); [P.bar((s * .24, lean(1), 1), (s * .24, lean(h - 4.6), h - 4.6), .03, "rust", 5) for s in (-1, 1)]; [P.bar((-.24, lean(1.2 + i * .4), 1.2 + i * .4), (.24, lean(1.2 + i * .4), 1.2 + i * .4), .018, "rust", 4) for i in range(n)]
        P.box((0, 2.12, 1.5), (1.5, .7, 1.8), "steel", b=.05); P.box((0, 2.45, 1.45), (.9, .08, 1.1), "rust", b=.02); P.box((0, 2.50, 1.0), (.6, .03, .10), "ember", b=0); [P.box((math.cos(a) * (r(h) + .3), math.sin(a) * (r(h) + .3), h - .4), (.2, .2, .28), "heat", b=.04) for a in (0, PI / 2, PI, 3 * PI / 2)]
        out.append(P)
    emit("wk_stack", out)


# ---------- 鐵水包與散件 ----------
def ladle(P, c, r=1.12, h=2.7, seg=22):
    P.push(at(*c)); P.lathe([(0, 0), (r * .80, 0), (r * .84, .10), (r * .97, h - .32), (r * 1.10, h - .28), (r * 1.12, h), (r * .92, h), (r * .88, h - .45)], "rust", seg=seg); P.lathe([(0, h - .30), (r * .90, h - .30)], "molten", seg=seg); [P.lathe([(q - .06, z), (q + .07, z), (q + .07, z + .20), (q - .06, z + .20)], "frame", seg=seg) for z, q in ((h * .24, r * .87), (h * .58, r * .92))]
    for s in (-1, 1): P.rod((s * r * .85, 0, h * .66), (s * (r + .28), 0, h * .66), .17, "steel", seg=12); P.box((s * (r * .95), 0, h * .66), (.16, .62, .62), "frame", b=.04)
    for i in range(16): a = i * PI / 8; P.box((math.cos(a) * r * .90, math.sin(a) * r * .90, h * .41), (.09, .09, h * .30), "frame", b=.01, rot=(0, 0, a))
    P.box((0, -r * 1.10, h - .16), (.46, .34, .26), "rust", b=.05); P.box((0, -r * 1.02, h - .02), (.13, .42, .03), "ember", b=.01); [P.box((math.cos(a) * r * 1.02, math.sin(a) * r * 1.02, h - .10 - .10 * k), (.16, .16, .30 + .22 * k), "slag", b=.05, rot=(0, 0, a)) for k, a in enumerate((.4, 2.1, 3.7))]; P.pop()


def hearth(P):
    """拆剩的高爐爐缸殼：鋼殼 + 耐火磚內襯，對應 maps.js 半徑 11、高 6 的弧牆"""
    rnd = random.Random(8); R, H, a1 = 11, 6, 2.2; n = 5
    for i in range(n):
        b0, b1 = a1 * i / n, a1 * (i + 1) / n; h = H * (.72 + .28 * math.sin((i + .5) / n * PI)); K = 6; tops = [h + rnd.uniform(-.55, .05) for _ in range(K + 1)]
        def band(ri, ro, mat, dz, lo=-1.5):
            bm = bmesh.new(); zs = 5; L = []
            for k in range(K + 1):
                a = b0 + .012 + (b1 - b0 - .024) * k / K; c = V((math.sin(a), -math.cos(a), 0)); t = tops[k] - dz + rnd.uniform(-.12, .12); L.append([[bm.verts.new(c * r + Z * (lo + (t - lo) * q / zs)) for q in range(zs + 1)] for r in (ro, ri)])
            for p, q in zip(L, L[1:]):
                for s in range(2):
                    for z in range(zs): bm.faces.new((p[s][z], q[s][z], q[s][z + 1], p[s][z + 1]))
                bm.faces.new((p[0][zs], q[0][zs], q[1][zs], p[1][zs]))
            for e in (L[0], L[-1]): [bm.faces.new((e[0][z], e[0][z + 1], e[1][z + 1], e[1][z])) for z in range(zs)]
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces); P.add(bm, mat, 25)
        band(R - .55, R + .25, "brick", .5); band(R + .27, R + .42, "rust", 0)
        for a in (b0 + .02, (b0 + b1) / 2): c = V((math.sin(a), -math.cos(a), 0)); P.push(M.Translation(c * (R + .55)) @ rz(a)); P.box((0, 0, h * .45 - .6), (.24, .30, h * .9 + 1.0), "frame", b=.02); P.pop()
        for z in (.9, h * .55): P.pipe([V((math.sin(a) * (R + .52), -math.cos(a) * (R + .52), z)) for a in (b0, (b0 + b1) / 2, b1)], .10, "frame", seg=6, sub=3)
        a = (b0 + b1) / 2 + .1; c = V((math.sin(a), -math.cos(a), 0)); P.push(M.Translation(c * (R + .38) + Z * 2.2) @ rz(a)); P.lathe([(.18, 0), (.36, 0), (.36, .24), (.18, .24)], "steel", rx(PI / 2), 14); P.lathe([(0, .02), (.2, .02)], "ember", rx(PI / 2), 12); P.pop()
        for _ in range(6): a = rnd.uniform(b0, b1); r = R + rnd.choice((-1.2, 1.1)) * rnd.uniform(.9, 1.4); P.lump((math.sin(a) * r, -math.cos(a) * r, .05), rnd.uniform(.18, .42), rnd.choice(("slag", "brick")), rnd)


def crane():
    """跨高台龍門吊：跨距 30.8 m、淨高 15 m，腳落在高台兩側邊緣的軌道上"""
    P = W("crane"); S, H = 15.4, 15.0
    for s in (-1, 1):
        for q in (-1, 1):
            y = q * 3.5; P.box((s * S, y, .62), (.62, 1.9, .60), "yellow", b=.05); [P.rod((s * S - .16, y + k * .58, .30), (s * S + .16, y + k * .58, .30), .28, "steel", seg=14) for k in (-1, 1)]; P.box((s * S, y + q * 1.05, .62), (.5, .24, .34), "hazard", b=.03); P.slab([(y - .42, .9), (y + .42, .9), (q * 1.55 + .30, H), (q * 1.55 - .30, H)], .62, "yellow", o=(s * S, 0, 0), b=.04)
        [P.box((s * S, 0, z), (.40, 2 * (3.5 - 1.95 * (z - .9) / (H - .9)), .42), "yellow", b=.03) for z in (6.2, 10.6)]; P.bar((s * S, -2.65, 6.4), (s * S, 2.1, 10.4), .09, "frame"); P.bar((s * S, 2.65, 6.4), (s * S, -2.1, 10.4), .09, "frame"); P.box((s * S, 0, H + .3), (1.1, 5.0, .8), "yellow", b=.05)
    for y in (-1.5, 1.5):
        P.block((0, y, H + 1.5), (34.4, .72, 1.75), "yellow", b=.03, step=2.4); [P.box((x, y + k * .38, H + 1.5), (.08, .05, 1.7), "yellow", b=0) for x in np.arange(-16, 16.1, 2) for k in (-1, 1)]; P.box((0, y, H + 2.44), (34, .12, .14), "steel", b=.01); o = y + math.copysign(.85, y); P.box((0, o, H + 1.9), (33.6, .9, .07), "steel", b=0); P.rail((-16.8, o + math.copysign(.42, y), H + 1.93), (16.8, o + math.copysign(.42, y), H + 1.93), step=2.4, r=.035)
        for x in (-11, -4, 4, 11): P.box((x, y, H + .52), (1.3, .46, .20), "frame", b=.02); P.box((x, y, H + .41), (1.1, .36, .05), "lamp", b=0)
    P.box((0, -1.88, H + 1.1), (9, .03, .7), "hazard", b=0); P.box((0, 1.88, H + 1.1), (9, .03, .7), "hazard", b=0); P.box((5.0, 0, H + 3.0), (3.6, 3.7, .8), "skin", b=.06); P.rod((4.0, -1.1, H + 3.9), (4.0, 1.1, H + 3.9), .55, "steel", seg=16); P.box((6.1, .4, H + 3.8), (1.1, 1.4, 1.0), "skin", b=.05); P.box((5.0, 0, H + 3.38), (3.8, 3.9, .08), "steel", b=0)
    P.box((-12.6, 0, H - 1.0), (2.0, 1.9, 2.0), "skin", b=.08); [P.box((-12.6, s * .96, H - .9), (1.6, .04, 1.0), "win", b=0) for s in (-1, 1)]; [P.box((-12.6 + s * 1.01, 0, H - .9), (.04, 1.5, 1.0), "win", b=0) for s in (-1, 1)]; [P.box((-12.6 + s * .7, 0, H + .3), (.16, 2.4, .7), "frame", b=.02) for s in (-1, 1)]
    for sx in (-1, 1):                                          # 吊索、橫擔、鐵水包（底部離台面 9.4 m）
        for sy in (-.35, .35): P.bar((5.0 + sx * .9, sy, H + 2.6), (5.0 + sx * 1.35, sy * .5, 13.1), .035, "dark", 5)
        P.slab([(-.16, 11.0), (.16, 11.0), (.22, 13.0), (-.22, 13.0)], .14, "steel", o=(5.0 + sx * 1.62, 0, 0), b=.02)
    P.box((5.0, 0, 13.05), (3.7, .5, .5), "yellow", b=.05); ladle(P, (5.0, 0, 9.4), 1.3, 2.7); [P.box((s * S, 0, H + 3.0), (.22, .22, .5), "heat", b=.04) for s in (-1, 1)]
    return P


def props():
    begin(); rnd = random.Random(11); out = []
    P = W("ladle"); [P.box((0, y, .16), (7.2, .42, .44), "frame", b=.03) for y in (-1.25, 1.25)]; [P.box((x, 0, .20), (.36, 3.3, .36), "frame", b=.03) for x in (-3.4, -1.2, 1.2, 3.4)]; P.box((0, 0, .10), (7.2, 2.3, .10), "steel", b=0); [P.box((s * 3.56, 0, .32), (.10, 3.6, .40), "hazard", b=.02) for s in (-1, 1)]
    for i in range(3): ladle(P, ((i - 1) * 2.42, rnd.uniform(-.12, .12), .55), 1.02, 2.9 if i != 1 else 2.75)
    for x in (-3.55, -1.21, 1.21, 3.55): [P.slab([(-1.3 * q, .3), (-1.05 * q, .3), (-.08 * q, 2.5), (-.34 * q, 2.6)], .16, "yellow", o=(x, 0, 0), b=.02) for q in (-1, 1)]; P.box((x, 0, 2.52), (.24, .74, .22), "yellow", b=.03)
    out.append(P); P = W("hearth"); hearth(P); out += [P, crane()]
    P = W("track"); [P.slab([(-.09, 0), (.09, 0), (.05, .05), (.05, .10), (-.05, .10), (-.05, .05)], 4.0, "steel", o=(s * .8, 0, -.02), u=(1, 0, 0), v=(0, 0, 1), b=0) for s in (-1, 1)]; [P.box((0, -2 + (i + .5) * .8, .0), (2.4, .26, .05), "rust", b=.01) for i in range(5)]; out.append(P)
    P = W("mast"); P.block((0, 0, .25), (.7, .7, .9), "conc2", b=.05); P.lathe([(.13, .6), (.07, 8.6), (0, 8.6)], "rust", seg=8); P.pipe([(0, 0, 8.3), (0, -.3, 8.9), (0, -1.0, 9.1), (0, -1.6, 9.05)], .05, "rust", seg=6, sub=4); P.box((0, -1.9, 9.02), (.42, .95, .20), "frame", b=.05); P.box((0, -1.9, 8.90), (.32, .78, .05), "lamp", b=0); P.box((0, .16, 1.7), (.3, .16, .5), "skin", b=.02); out.append(P)
    P = W("flood"); P.block((0, 0, .2), (2.6, 2.6, 1.6), "conc2", b=.08); w = lambda z: 1.05 - .55 * z / 17
    zs = [1, 4, 7, 10, 13, 16]
    for z, z1 in zip(zs, zs[1:]):
        a, b = w(z), w(z1)
        for p, q in (((1, 1), (1, -1)), ((1, -1), (-1, -1)), ((-1, -1), (-1, 1)), ((-1, 1), (1, 1))): P.bar((p[0] * a, p[1] * a, z), (p[0] * b, p[1] * b, z1), .08, "rust", 5); P.bar((p[0] * a, p[1] * a, z), (q[0] * b, q[1] * b, z1), .04, "rust", 4); P.bar((p[0] * b, p[1] * b, z1), (q[0] * b, q[1] * b, z1), .04, "rust", 4)
    P.box((0, 0, 16.05), (3.8, 1.6, .10), "steel", b=.01); P.rail((-1.9, .75, 16.1), (1.9, .75, 16.1)); P.ladder(0, .85, 1, 16, n=(0, 1))
    for x in (-1.3, 0, 1.3):
        for z in (16.75, 17.75): P.push(at(x, -.75, z) @ rx(.42)); P.box((0, 0, 0), (1.05, .30, .72), "frame", b=.05); P.box((0, -.16, 0), (.92, .03, .58), "cool", b=0); P.pop()
    P.box((0, -.55, 17.2), (3.7, .12, .14), "frame", b=.01); [P.box((x, -.55, 17.1), (.12, .12, 2.0), "frame", b=0) for x in (-1.85, -.65, .65, 1.85)]; out.append(P)
    P = W("pile"); L = 6; n = 10; bm = bmesh.new(); pts = []
    for i in range(n): x = -L / 2 + i * .6; pts += [(x, 0), (x + .16, 0), (x + .30, .34), (x + .46, .34)]
    pts.append((L / 2, 0)); rows = [[bm.verts.new((u, v, z)) for u, v in pts] for z in (-2.5, -.5, .6, 1.5, 2.3)]
    for a, b in zip(rows, rows[1:]): [bm.faces.new((a[i], a[i + 1], b[i + 1], b[i])) for i in range(len(pts) - 1)]
    P.add(bm, "rust", 20); P.box((0, .17, 2.42), (6.0, .66, .34), "conc", b=.04); P.ib((-3, -.05, 1.5), (3, -.05, 1.5), .2, .2); P.box((0, -.19, 2.42), (2.2, .03, .24), "hazard", b=0); out.append(P)
    P = W("scrap")
    for i in range(9): a = rnd.uniform(0, 6.28); c = V((rnd.uniform(-.7, .7), rnd.uniform(-.7, .7), .16 + i * .07)); d = V((math.cos(a), math.sin(a), rnd.uniform(-.12, .2))) * rnd.uniform(.8, 1.7); P.ib(c - d, c + d, .16, .2, rnd.choice(("rust", "frame", "skin")), .03) if i % 3 else P.box(c, (rnd.uniform(1, 1.8), rnd.uniform(.6, 1.1), .03), "steel", b=0, rot=(rnd.uniform(-.3, .3), rnd.uniform(-.3, .3), a))
    [P.rod((q, -.3 + q * .2, .15), (q + .5, 1.1, .3), .12, "rust", seg=8) for q in (-1.2, .8)]; out.append(P)
    P = W("beams"); [P.ib((-2.2 + rnd.uniform(-.2, .2), y, .17 + z), (2.2, y + rnd.uniform(-.12, .12), .17 + z), .22, .32, "rust") for y, z in ((-.34, 0), (0, 0), (.36, 0), (-.12, .34))]; out.append(P)
    P = W("coil"); P.lathe([(.30, -.6), (.84, -.6), (.86, -.57), (.86, .57), (.84, .6), (.30, .6), (.28, .5), (.28, -.5), (.30, -.6)], "steel", at(0, 0, .92) @ ry(PI / 2), 28); [P.lathe([(.85, z - .03), (.875, z - .03), (.875, z + .03), (.85, z + .03)], "rust", at(0, 0, .92) @ ry(PI / 2), 28) for z in (-.3, .3)]; [P.box((0, s * .5, .11), (1.5, .30, .26), "rust", b=.02, rot=(s * .35, 0, 0)) for s in (-1, 1)]; out.append(P)
    P = W("billet"); [P.box((x, 0, .1), (.2, 2.0, .2), "frame", b=.01) for x in (-1.3, 1.3)]; [P.box((rnd.uniform(-.1, .1), -.72 + i * .29 + (j % 2) * .1, .33 + j * .25), (3.6, .24, .23), "ember" if j == 2 and i in (1, 2) else "rust", b=.02, seg=1) for j in range(3) for i in range(6 - j)]; out.append(P)
    P = W("lumps"); [P.lump((rnd.gauss(0, .7), rnd.gauss(0, .7), .04), rnd.uniform(.08, .34), "slag", rnd) for _ in range(16)]; out.append(P)
    emit("wk_props", out)


# ---------- 高架管線、輸送廊（模組 12 m，底面 z=0） ----------
def net():
    begin(); out = []; P = W("bridge"); L = 6
    for y in (-.95, .95):
        for z in (.12, 1.9): P.ib((-L, y, z), (L, y, z), .18, .22)
        for i in range(6): x = -L + i * 2; P.bar((x, y, .12), (x, y, 1.9), .055, "frame"); P.bar((x, y, .12), (x + 1, y, 1.9), .045, "frame"); P.bar((x + 1, y, 1.9), (x + 2, y, .12), .045, "frame")
    for i in range(7): x = -L + i * 2; P.box((x, 0, .12), (.14, 1.9, .16), "frame", b=0); P.box((x, 0, 1.9), (.12, 1.9, .14), "frame", b=0)
    P.rod((-L, -.35, .74), (L, -.35, .74), .48, "clad", seg=18, bev=.01); [P.rod((x - .06, -.35, .74), (x + .06, -.35, .74), .54, "rust", seg=18, bev=.01) for x in (-5.8, -3, 0, 3, 5.8)]; P.rod((-L, .52, .5), (L, .52, .5), .24, "yellow", seg=12); P.rod((-L, .55, 1.0), (L, .55, 1.0), .16, "rust", seg=10); P.rod((-L, 0, 2.28), (L, 0, 2.28), .32, "rust", seg=14); [P.box((x, 0, 2.02), (.3, .8, .12), "frame", b=.01) for x in (-4, 0, 4)]; [P.box((x, -1.08, .1), (.5, .16, .16), "lamp", b=0) for x in (-3, 3)]; out.append(P)
    P = W("conv"); P.block((0, 0, 1.55), (12, 2.0, 2.1), "clad", b=.03, step=1.5); [P.sheet(rz(k * PI) @ at(0, -1.04, .55), 12, 2.0) for k in (0, 1)]; [P.box((0, s * 1.09, 1.75), (10.6, .05, .6), "win", b=0) for s in (-1, 1)]; [P.box((x, s * 1.12, 1.55), (.14, .12, 2.2), "frame", b=0) for x in np.arange(-6, 6.1, 2) for s in (-1, 1)]; P.prism([(-1.25, 2.6), (1.25, 2.6), (1.25, 2.68), (0, 3.05), (-1.25, 2.68)], -6, 6, "clad", b=.01)
    for y in (-.9, .9): P.ib((-L, y, .30), (L, y, .30), .2, .5); [P.bar((-L + i * 2, y, .08), (-L + i * 2 + 1, y, -.75), .05, "frame") or P.bar((-L + i * 2 + 1, y, -.75), (-L + i * 2 + 2, y, .08), .05, "frame") for i in range(6)]; P.ib((-L + 1, y, -.75), (L - 1, y, -.75), .14, .16)
    out.append(P); P = W("trestle")                                    # 高 10 m，遊戲端縮放 Y
    for sy in (-1, 1):
        for sx in (-1, 1): P.ib((sx * 1.0, sy * 1.3, -.5), (sx * .8, sy * .95, 10), .24, .28)
    for i in range(4):
        z, z1 = i * 2.5, (i + 1) * 2.5; a, b = 1.0 - .02 * z, 1.0 - .02 * z1; c, d = 1.3 - .035 * z, 1.3 - .035 * z1
        for s in (-1, 1): P.bar((-a, s * c, z), (b, s * d, z1), .05, "frame"); P.bar((a, s * c, z), (-b, s * d, z1), .05, "frame"); P.bar((s * a, -c, z), (s * b, d, z1), .05, "frame"); P.bar((-b, s * d, z1), (b, s * d, z1), .06, "frame"); P.bar((s * b, -d, z1), (s * b, d, z1), .06, "frame")
    P.box((0, 0, 9.95), (2.2, 2.5, .24), "frame", b=.02); out.append(P)
    P = W("column"); P.lathe([(.55, -1), (.55, 1.2), (.40, 1.3), (.36, 9.6), (.6, 9.9), (.6, 10), (0, 10)], "rust", seg=16); P.lathe([(.57, .2), (.60, .2), (.60, 1.1), (.57, 1.1)], "hazard", seg=16); P.box((0, 0, 9.9), (1.5, 2.4, .24), "frame", b=.02); out.append(P)
    P = W("rack")                                                      # 場外地面管廊，12 m
    for x in (-4, 4): [P.ib((x, y, -2), (x, y, 5.6), .24, .28) for y in (-1.6, 1.6)]; [P.box((x, 0, z), (.24, 3.8, .26), "frame", b=.01) for z in (3.2, 5.6)]; P.bar((x, -1.6, .2), (x, 1.6, 3.1), .05, "frame"); P.bar((x, 1.6, .2), (x, -1.6, 3.1), .05, "frame")
    for y, z, r, m in ((-1.0, 3.75, .42, "clad"), (-.1, 3.6, .26, "yellow"), (.55, 3.5, .18, "rust"), (1.15, 3.7, .36, "skin"), (-.9, 6.1, .36, "rust"), (.1, 6.0, .24, "clad"), (1.0, 6.25, .52, "clad")): P.rod((-L, y, z), (L, y, z), r, m, seg=14, bev=.01); [P.rod((x - .05, y, z), (x + .05, y, z), r * 1.16, "rust", seg=14, bev=.01) for x in (-5.9, -1.5, 3.0)]
    P.box((-4, -1.75, 5.2), (.3, .3, .2), "lamp", b=0); out.append(P)
    emit("wk_net", out)


# ---------- 遠景 ----------
def sky():
    begin(); rnd = random.Random(31); out = []; S = dict(seg=6, bev=.002)
    P = W("bf")                                                        # 高爐：爐體、熱風圍管、上升管、除塵器、三座熱風爐、斜橋
    P.lathe([(8.6, -3), (8.6, 5), (6.4, 5.4), (6.4, 11), (7.6, 15), (7.2, 18), (4.6, 33), (4.0, 37), (3.0, 38.5), (0, 39)], "rust", seg=28); P.lathe([(7.4, 9.6), (8.8, 9.2), (9.6, 10.0), (8.8, 10.9), (7.4, 10.5)], "clad", seg=28); [P.bar((math.cos(a) * 8.6, math.sin(a) * 8.6, 9.6), (math.cos(a) * 6.3, math.sin(a) * 6.3, 7.8), .4, "steel", 6) for a in np.arange(0, 6.28, PI / 7)]
    for z, r in ((6, 11), (13, 11), (20, 9.4), (26.5, 8), (33, 7), (38, 6)): P.lathe([(3, z), (r, z), (r, z + .3), (3, z + .3)], "steel", seg=24); P.lathe([(r - .12, z + 1.2), (r, z + 1.2), (r, z + 1.35), (r - .12, z + 1.35)], "frame", seg=24); [P.box((math.cos(a) * r * .97, math.sin(a) * r * .97, z - .3), (.4, .4, .35), "lamp" if k % 2 else "cool", b=0) for k, a in enumerate(np.arange(.3, 6.4, 1.05))]
    for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)): P.ib((sx * 8, sy * 8, -3), (sx * 6.2, sy * 6.2, 38), .7, .8, t=.16); P.duct([(sx * 2.6, sy * 2.6, 36), (sx * 3.4, sy * 3.4, 44), (0, 0, 50)], .9, "rust", 10)
    P.duct([(0, 0, 50), (-20, 0, 28)], 1.5, "rust", 14); P.lathe([(0, 3), (1.2, 6), (4.6, 12), (4.6, 24), (1.6, 28), (0, 28)], "clad", at(-20, 0, 0), 20); [P.bar((-20 + sx * 3.6, sy * 3.6, -3), (-20 + sx * 3.6, sy * 3.6, 13), .3, "frame") for sx in (-1, 1) for sy in (-1, 1)]
    for i in range(3): P.lathe([(3.7, -3), (3.7, 25), (3.0, 28), (1.4, 29.8), (0, 30.2)], "skin", at(16 + i * 9, 2, 0), 22); [P.lathe([(3.6, z), (3.95, z), (3.95, z + .4), (3.6, z + .4)], "rust", at(16 + i * 9, 2, 0), 22) for z in (6, 13, 20)]; P.box((16 + i * 9, -2.6, 1.6), (2.0, 1.6, 2.2), "ember" if i == 1 else "steel", b=.1)
    P.duct([(10, 2, 10), (36, -3.5, 10)], .9, "rust", 12); P.rod((42, 6, -3), (42, 6, 48), 2.0, "conc", r1=1.3, seg=16); [P.box((42 + math.cos(a) * 1.9, 6 + math.sin(a) * 1.9, z), (.5, .5, .6), "heat", b=0) for z in (24, 46) for a in (0, 1.57, 3.14, 4.71)]
    for y in (-1.3, 1.3):                                             # 上料斜橋
        a, b = V((0, 8 + 26, 0)), V((0, 5, 40)); d = V((y * 1.0, 0, 0)); P.ib(a + d, b + d, .5, .7, t=.12); P.ib(a + d + Z * 2.6, b + d + Z * 2.6, .4, .5, t=.12); [P.bar(a.lerp(b, i / 14) + d + Z * (2.6 * (i % 2)), a.lerp(b, (i + 1) / 14) + d + Z * (2.6 * ((i + 1) % 2)), .16, "frame", 5) for i in range(14)]
    P.block((-2, -17, 6), (26, 16, 17), "clad", b=.1, step=4); P.prism([(-25.6, 14.5), (-8.4, 14.5), (-14, 18), (-20, 18)], -15.6, 11.6, "clad", b=.05, step=5); P.box((-2, -25.1, 9.5), (22, .2, 3), "win", b=0); P.box((-2, -25.12, 3.6), (9, .2, 6.6), "furn", b=0); [P.box((-2 + q * 4.9, -25.2, 3.6), (.8, .6, 7.4), "hazard", b=.05) for q in (-1, 1)]; [P.box((-15 + i * 3.25, -25.15, 6), (.4, .4, 17), "frame", b=0) for i in range(9)]; out.append(P)
    P = W("mill"); P.block((0, 0, 6.5), (72, 24, 19), "clad", b=.1, step=6); [P.box((-36 + i * 6, s * 12.15, 6.5), (.5, .5, 19), "frame", b=0) for i in range(13) for s in (-1, 1)]; [P.box((0, s * 12.08, 11.8), (69, .12, 2.6), "win", b=0) for s in (-1, 1)]; [P.box((0, s * 12.08, 5.4), (69, .12, 1.8), "win", b=0) for s in (-1, 1)]; [P.box((s * 36.1, 0, 9), (.12, 18, 4), "win", b=0) for s in (-1, 1)]
    for i in range(9): P.slab([(0, 0), (8, 0), (8, .5), (0, 4.2)], 24, "clad", o=(-36 + i * 8, 0, 16), u=(1, 0, 0), v=(0, 0, 1), b=0); P.box((-36.08 + i * 8, 0, 18.1), (.1, 22, 3.2), "win", b=0)
    for x, h in ((-24, 44), (-14, 38), (18, 47)): P.rod((x, 17, -3), (x, 17, h), 2.1, "brick", r1=1.4, seg=16); P.rod((x, 17, h - 4), (x, 17, h - 2.2), 1.75, "hazard", seg=16); [P.box((x + math.cos(a) * 1.7, 17 + math.sin(a) * 1.7, h - 1), (.5, .5, .6), "heat", b=0) for a in (0, 1.57, 3.14, 4.71)]
    [P.box((x, -12.3, 3), (6, .3, 7), "furn" if x == 9 else "skin", b=0) for x in (-27, 9, 27)]; P.duct([(-24, 14, 19), (18, 14, 22)], 1.1, "rust", 12); out.append(P)
    P = W("coke")                                                      # 焦爐：一排爐門、熄焦塔、煤塔、輸送廊
    P.block((0, 0, 3.5), (64, 12, 13), "brick", b=.1, step=5); P.box((0, 0, 10.4), (66, 14, .9), "conc", b=.05)
    for i in range(24): x = -30 + i * 2.6; P.box((x, -6.15, 5.2), (1.5, .5, 7), "rust", b=0); P.box((x, -6.42, 5.2), (1.2, .06, 6.2), "ember" if i % 5 == 1 else "dark", b=0); P.box((x + 1.3, -6.2, 5), (.35, .8, 10), "frame", b=0); P.rod((x, 4.6, 10.8), (x, 4.6, 14), .5, "rust", seg=8, bev=.01)
    P.rod((-32, 4.6, 14.4), (32, 4.6, 14.4), 1.1, "clad", seg=12); P.box((14, -8, 13), (5, 9, 5), "yellow", b=.1); P.box((14, -12.6, 13.4), (4, .1, 2), "win", b=0); P.block((40, 0, 9), (11, 11, 24), "conc", b=.1, step=4, tx=.8, ty=.8); P.block((-42, 0, 14), (12, 12, 34), "conc2", b=.1, step=5); P.box((-42, -6.1, 24), (8, .12, 2), "win", b=0); P.rod((-52, 5, -3), (-52, 5, 58), 2.6, "conc", r1=1.6, seg=18); [P.box((-52 + math.cos(a) * 2, 5 + math.sin(a) * 2, z), (.5, .5, .7), "heat", b=0) for z in (30, 56) for a in (0, 1.57, 3.14, 4.71)]
    P.ib((-42, 0, 30), (-90, 0, 2), 2.6, 3.0, "clad", .3); [P.bar((-42 - 48 * k, s * 1.4, 30 - 28 * k), (-42 - 48 * k, s * 2.6, -3), .35, "frame") for k in (.3, .6) for s in (-1, 1)]; out.append(P)
    P = W("tanks"); [P.lathe([(r, -3), (r, h), (r * .8, h + r * .22), (0, h + r * .34)], m, at(x, y, 0), 28) for x, y, r, h, m in ((-26, 0, 11, 16, "rust"), (0, 6, 9, 21, "skin"))]; [P.lathe([(r - .1, z), (r + .3, z), (r + .3, z + .35), (r - .1, z + .35)], "frame", at(x, y, 0), 28) for x, y, r, zz in ((-26, 0, 11, (4, 10, 15.6)), (0, 6, 9, (6, 13, 20.6))) for z in zz]
    for x in (18, 33): bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=6.4); bmesh.ops.translate(bm, vec=(x, 0, 10), verts=bm.verts); P.add(bm, "conc2", 60); [P.bar((x + math.cos(a) * 6, math.sin(a) * 6, -3), (x + math.cos(a) * 6.2, math.sin(a) * 6.2, 10), .3, "frame") for a in np.arange(0, 6.28, PI / 4)]; P.lathe([(6.35, 9.9), (6.8, 9.9), (6.8, 10.1), (6.35, 10.1)], "steel", at(x, 0, 0), 24)
    P.rod((48, 0, -3), (48, 0, 52), .8, "rust", r1=.6, seg=10); P.lathe([(0, 0), (.9, .8), (1.3, 2.4), (.7, 4.6), (0, 6.4)], "furn", at(48, 0, 52), 10); [P.bar((48, 0, 38), (48 + math.cos(a) * 14, math.sin(a) * 14, -3), .07, "dark", 4) for a in (0, 2.1, 4.2)]; P.duct([(-26, -12, 5), (40, -9, 5)], 1.0, "clad", 12); [P.box((x, y, z), (.5, .5, .4), "lamp", b=0) for x, y, z in ((-26, -11.4, 16.5), (0, -3.3, 21.5), (18, -6.8, 10.6), (33, -6.8, 10.6))]; out.append(P)
    emit("wk_sky", out, 24, 14)


JOBS = dict(furnace=furnace, house=house, stack=stack, props=props, net=net, sky=sky)
if __name__ == "__main__":
    for j in sys.argv[sys.argv.index("--") + 1:]:
        try: JOBS[j](); print("EXPORT-DONE", j, flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", j, repr(e), [f.lineno for f in traceback.extract_tb(e.__traceback__)], flush=True)
