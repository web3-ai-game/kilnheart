"""鹽澤裂港的場景物件。小件烘獨立貼圖；大件只輸出幾何（UV 以公尺計）與頂點色 AO，遊戲端套可平鋪材質。
碰撞仍由 js/maps.js 決定，尺寸必須跟那邊一致。用法：props.py -- 名稱..."""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *


def std(paint, wear=1.0):
    reset()
    material("skin", paint, rough=.6, wear=wear, rust=.85, dust=.55, scale=1.6, bevel=.05); material("frame", paint, rough=.6, wear=wear * 1.4, rust=1.0, dust=.5, scale=1.4, bevel=.06)
    material("dark", "#1b1c1d", kind="metal", rough=.65, metal=.4, rust=.6, dust=.4); material("steel", "#77736c", kind="metal", rough=.45, metal=1, rust=.6, dust=.3)
    material("wood", "#4a3a29", kind="rubber", rough=.9, rust=.2, dust=.6); material("mark", "#c4bfae", rough=.7, wear=1.6, rust=.5, dust=.3)


def container(name, paint, code):
    """7.2 × 3.1 × 2.95 m；波浪側板是真幾何"""
    std(paint, 1.15); C = Part("c"); L, W, H = 3.6, 1.55, 2.95
    for x in (-L + .08, L - .08):
        for y in (-W + .08, W - .08): C.box((x, y, H / 2), (.16, .16, H), "frame", b=.015)
        for z in (.09, H - .06): C.box((x, 0, z), (.14, W * 2 - .2, .14), "frame", b=.012)
    for y in (-W + .07, W - .07):
        for z in (.09, H - .06): C.box((0, y, z), (L * 2 - .2, .12, .16), "frame", b=.012)
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (.09, H - .09): C.box((x * (L - .09), y * (W - .09), z), (.20, .20, .18), "steel", b=.02)
    def corr(length, n, m, ht):
        p = []; w = length / n
        for i in range(n): x = -length / 2 + i * w; p += [(x, 0), (x + w * .32, 0), (x + w * .5, .045), (x + w * .82, .045)]
        p.append((length / 2, 0)); bm = bmesh.new(); a = [bm.verts.new((q[0], q[1], 0)) for q in p]; b = [bm.verts.new((q[0], q[1], ht)) for q in p]
        for i in range(len(p) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.transform(m); C.add(bm, "skin", 20)
    for s in (1, -1): corr(L * 2 - .3, 22, M.Rotation(0 if s > 0 else PI, 4, "Z") @ M.Translation((0, W - .10, .14)), H - .26)
    corr(W * 2 - .3, 9, M.Rotation(PI / 2, 4, "Z") @ M.Translation((0, L - .10, .14)), H - .26)
    corr(L * 2 - .3, 22, M.Translation((0, -W + .12, H - .07)) @ M.Rotation(-PI / 2, 4, "X") @ M.Scale(1, 4), W * 2 - .24); C.box((0, 0, .10), (L * 2 - .2, W * 2 - .2, .06), "dark", b=0)
    for s in (-1, 1):                                         # 門：兩扇、鎖桿、鉸鏈
        C.box((L - .07, s * .70, H / 2), (.07, 1.36, H - .30), "skin", b=.012)
        for z in (.55, 1.1, 1.8, 2.4): C.box((L - .03, s * .70, z), (.035, 1.22, .10), "frame", b=.01)
        for y in (.28, 1.02): C.rod((L + .02, s * y, .12), (L + .02, s * y, H - .12), .024, "steel", seg=8); C.box((L + .035, s * y, 1.25), (.05, .10, .08), "steel", b=.008)
        C.box((L + .05, s * .42, 1.25), (.03, .34, .035), "steel", b=.006)
    C.text(code, (L - .02, .70, 2.62), .17, "mark", n=(1, 0, 0))
    for s in (1, -1): C.text(code, (-s * 2.3, s * (W - .052), 2.45), .30, "mark", n=(0, s, 0))
    o = C.finish(); unwrap([o]); bake([o], name, 1024, 20); export([o], name)


def flat(name, parts):
    """大件：立方體投影 UV（1 單位 = 1 m）＋頂點色存 AO 與垂流髒污"""
    obs = [p.finish() for p in parts]; sc = bpy.context.scene
    for o in obs:
        me = o.data; uv = me.uv_layers.new(name="UVMap")
        for f in me.polygons:
            n = f.normal; a = max(range(3), key=lambda i: abs(n[i]))
            for li in f.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (c.y, c.z) if a == 0 else (c.x, c.z) if a == 1 else (c.x, c.y)
        me.color_attributes.new("Color", "BYTE_COLOR", "CORNER"); me.color_attributes.active_color_index = 0
    sc.cycles.samples = 32; bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    w = bpy.data.worlds.new("w"); sc.world = w; w.light_settings.distance = 6; bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    export(obs, name)


def concrete_mats():
    reset()
    for n in ("conc", "conc2", "steel", "rust", "hazard", "dark", "frame", "skin", "mark", "wood"): material(n, "#888888", rust=0, dust=0)
    plain("glow", "#a8ff50", emit=3); plain("heat", "#ff5a1e", emit=3)


def grid_cut(bm, step):
    """切細，讓頂點 AO 有解析度"""
    for ax in range(3):
        lo, hi = min(v.co[ax] for v in bm.verts), max(v.co[ax] for v in bm.verts); k = math.ceil(lo / step) * step
        while k < hi:
            if k > lo + .05: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=[k if i == ax else 0 for i in range(3)], plane_no=[1 if i == ax else 0 for i in range(3)])
            k += step


def rebar(P, rnd, p, d, n, L=.9, spread=.35):
    for _ in range(n):
        q = V(p) + V((rnd.uniform(-.4, .4), rnd.uniform(-.4, .4), rnd.uniform(-.1, .1))); e = V(d) + V([rnd.uniform(-spread, spread) for _ in range(3)]); l = rnd.uniform(.4, 1) * L
        P.pipe([q, q + e * l * .5, q + e * l + V((rnd.uniform(-.2, .2), rnd.uniform(-.2, .2), -rnd.uniform(0, .25)))], .028, "rust", seg=5, sub=3)


def ruinwall(name, R, H, a0, a1, seed):
    """弧形防爆牆殘段；對應 maps.js 的 shell()。每段碰撞高度 = H*(.72+.28 sin)"""
    concrete_mats(); P = Part("w"); rnd = random.Random(seed); n = max(3, math.ceil((a1 - a0) * R / 5))
    for i in range(n):
        b0, b1 = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n; h = H * (.72 + .28 * math.sin((i + .5) / n * PI)); g = .035 / R; bm = bmesh.new(); K = 8; prev = None
        tops = [h + rnd.uniform(-.75, .1) - (.8 if rnd.random() < .22 else 0) for _ in range(K + 1)]
        for k in range(K + 1):
            a = b0 + g + (b1 - b0 - 2 * g) * k / K; c = V((math.sin(a), -math.cos(a), 0)); t = tops[k]; w0, w1 = .72, .42
            r = [bm.verts.new(c * (R + e) + V((0, 0, z))) for e, z in ((-w0, -2), (w0, -2), (w0, .5), (w1, 1.0), (w1 * .9, t + rnd.uniform(-.12, .12)), (-w1 * .9, t + rnd.uniform(-.25, .05)), (-w1, 1.0), (-w0, .5))]
            if prev:
                for q in range(8): bm.faces.new((prev[q], prev[(q + 1) % 8], r[(q + 1) % 8], r[q]))
            else: bm.faces.new(r)
            prev = r
        bm.faces.new(prev); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for z in [k * 1.1 + 1.5 for k in range(int(h))]: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
        # 斷口與剝落：上緣與隨機面往內抖動
        for v in bm.verts:
            if v.co.z > min(tops) - .3: v.co += V((rnd.uniform(-.09, .09), rnd.uniform(-.09, .09), rnd.uniform(-.12, .1)))
        P.add(bm, "conc", 24); am = (b0 + b1) / 2; c = V((math.sin(am), -math.cos(am), 0)); tan = V((math.cos(am), math.sin(am), 0))
        for s in (-1, 1):                                    # 內外側扶壁
            a = am + s * (b1 - b0) * .30; c2 = V((math.sin(a), -math.cos(a), 0)); hh = h * rnd.uniform(.5, .72); P.slab([(.35, -1.5), (1.05, -1.5), (.98, .4), (.42, hh), (.30, hh)], .34, "conc2", u=c2, v=(0, 0, 1), b=.03, seg=1); P.slab([(-.35, -1.5), (-1.05, -1.5), (-.98, .4), (-.42, hh), (-.30, hh)], .34, "conc2", u=c2, v=(0, 0, 1), b=.03, seg=1)
        s0 = P.obs[-1]; m = c * (R) ;
        for o in P.obs[-2:]: pass
        for k in range(rnd.randint(2, 4)):
            a = rnd.uniform(b0 + .02, b1 - .02); kk = min(K, max(0, round((a - b0) / (b1 - b0) * K))); rebar(P, rnd, (math.sin(a) * R, -math.cos(a) * R, tops[kk] - .15), (0, 0, 1), rnd.randint(2, 4))
        a = am; zz = h * .42; e = R + .43
        if rnd.random() < .8:                                # 模板縫的鋼帶與螺栓
            for sg in (1, -1):
                q0, q1 = [V((math.sin(x) * (R + sg * .455), -math.cos(x) * (R + sg * .455), zz)) for x in (b0 + .02, b1 - .02)]; mid = V((math.sin(am) * (R + sg * .455), -math.cos(am) * (R + sg * .455), zz)); P.pipe([q0, mid, q1], .06, "rust", seg=5, sub=5)
        # 牆腳碎塊
        for _ in range(7):
            a = rnd.uniform(b0, b1); r = R + rnd.choice((-1, 1)) * rnd.uniform(.9, 1.9); s = rnd.uniform(.18, .55); P.box((math.sin(a) * r, -math.cos(a) * r, s * .22), (s, s * rnd.uniform(.6, 1.2), s * rnd.uniform(.5, .9)), rnd.choice(("conc", "conc2")), b=.04, tx=rnd.uniform(.5, .9), ty=rnd.uniform(.5, .9), rot=[rnd.uniform(-.5, .5) for _ in range(2)] + [rnd.uniform(0, 6)], seg=1)
    flat(name, [P])


def tower():
    """冷卻塔：半徑 11.5、高 30；底部斜柱、殘破塔口、外掛爬梯"""
    concrete_mats(); P = Part("t"); rnd = random.Random(4); prof = [(10.6, 4.4), (10.1, 7), (9.3, 11), (8.6, 15), (8.15, 19), (8.0, 22), (8.15, 25), (8.5, 28), (8.7, 29.4)]; S = 72; bm = bmesh.new(); rings = []
    tear = [max(0, 3.2 * math.exp(-((i / S * 2 * PI - 2.2) / .32) ** 2) + 5.5 * math.exp(-((i / S * 2 * PI - 4.4) / .22) ** 2)) + rnd.uniform(0, .5) for i in range(S)]
    for q, (off) in enumerate((0, -.45)):
        for r, z in (prof if q == 0 else prof[::-1]):
            rings.append([bm.verts.new((math.cos(i / S * 2 * PI) * (r + off), math.sin(i / S * 2 * PI) * (r + off), min(z, 29.4 - tear[i]) if z > 20 else z)) for i in range(S)])
    for a, b in zip(rings, rings[1:] + rings[:1]):
        for i in range(S):
            vs = (a[i], a[(i + 1) % S], b[(i + 1) % S], b[i])
            if len({tuple(round(x, 4) for x in v.co) for v in vs}) > 2: bm.faces.new(vs)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.001); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); P.add(bm, "conc", 40)
    P.lathe([(11.4, -2), (11.4, .5), (11.1, .7), (10.5, .7), (10.3, .5), (10.3, -2)], "conc2", seg=48); P.lathe([(10.75, 4.0), (10.95, 4.1), (10.95, 4.7), (10.7, 4.8), (10.15, 4.8), (10.15, 4.0)], "conc2", seg=48); P.lathe([(9.6, -.5), (9.6, 4.6)], "dark", seg=36)
    for i in range(22):
        a, b = i / 22 * 2 * PI, (i + .5) / 22 * 2 * PI
        for u, v in ((a, b), (b, a + 2 * PI / 22)): P.rod((math.cos(u) * 10.85, math.sin(u) * 10.85, .5), (math.cos(v) * 10.55, math.sin(v) * 10.55, 4.2), .24, "conc2", seg=8, bev=.01)
    for z, r in ((12.2, 9.10), (20.5, 8.12)): P.lathe([(r, z), (r + .55, z), (r + .55, z + .12), (r, z + .12)], "rust", seg=48); P.lathe([(r + .52, z + .95), (r + .56, z + .95), (r + .56, z + 1.0), (r + .52, z + 1.0)], "rust", seg=48); [P.rod((math.cos(i / 32 * 2 * PI) * (r + .54), math.sin(i / 32 * 2 * PI) * (r + .54), z), (math.cos(i / 32 * 2 * PI) * (r + .54), math.sin(i / 32 * 2 * PI) * (r + .54), z + 1.0), .025, "rust", seg=4, bev=0.001) for i in range(32)]
    for s in (-.25, .25): P.pipe([(s, -(r + .28), z) for r, z in prof], .035, "rust", seg=5, sub=3)
    for i in range(50):
        z = 4.6 + i * .5; r = float(np.interp(z, [p[1] for p in prof], [p[0] for p in prof])); P.rod((-.25, -(r + .28), z), (.25, -(r + .28), z), .02, "rust", seg=4, bev=.001)
    P.lathe([(10.60, 4.95), (10.62, 4.95), (10.42, 5.9), (10.40, 5.9)], "hazard", seg=48); P.lathe([(0, 17), (7.6, 17)], "glow", seg=32)
    for i in range(26): a = rnd.uniform(0, 6.28); s = rnd.uniform(.4, 1.3); P.box((math.cos(a) * rnd.uniform(9.8, 12.6), math.sin(a) * rnd.uniform(9.8, 12.6), s * .25), (s, s * .8, s * .6), "conc", b=.06, tx=.7, ty=.8, rot=(rnd.uniform(-.5, .5), rnd.uniform(-.5, .5), a), seg=1)
    flat("tower", [P])


def gantry():
    """管廊：兩根 9 m 立柱、雙管、斷口"""
    concrete_mats(); P = Part("g"); rnd = random.Random(9)
    for x in (-6, 6):
        P.box((x, 0, -.6), (2.0, 2.0, 2.2), "conc2", b=.08)
        for sx in (-.55, .55):
            for sy in (-.55, .55): P.rod((x + sx, sy, .4), (x + sx * .7, sy * .7, 8.9), .11, "rust", seg=8)
        for k in range(5):
            z = .9 + k * 1.7
            for a, b in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))): P.rod((x + a[0] * .52, a[1] * .52, z), (x + b[0] * .46, b[1] * .46, z + 1.6), .05, "rust", seg=5); P.rod((x + a[0] * .5, a[1] * .5, z), (x + b[0] * .5, b[1] * .5, z), .06, "rust", seg=5)
        P.box((x, 0, 9.0), (1.4, 2.6, .28), "rust", b=.02)
    for y in (-.5, .5): P.box((0, y * 1.7, 8.75), (13.4, .16, .34), "rust", b=.02)
    for i in range(14): P.box((-6.3 + i * .97, 0, 8.93), (.10, 1.9, .06), "steel", b=.005)
    for y, r, x0, x1 in ((-.62, .52, -9.5, 7.2), (.52, .36, -7.4, 9.2)):
        P.tube((0, y, 9.2 + r), (x1, y, 9.2 + r), r, r * .9, "skin", 24, depth=2.5); P.tube((0, y, 9.2 + r), (x0, y, 9.2 + r), r, r * .9, "skin", 24, depth=2.5)
        for x in (x0 + 1, -4.5, -1.5, 1.8, 4.6, x1 - 1): P.rod((x - .06, y, 9.2 + r), (x + .06, y, 9.2 + r), r * 1.22, "rust", seg=24, bev=.01); P.bolts((x + .06, y, 9.2 + r), (1, 0, 0), r * 1.1, 12, .03, "steel")
    P.pipe([(-6.6, 0, 8.7), (-7.2, .2, 6.0), (-6.9, .5, 3.2), (-7.6, .8, .1)], .05, "dark", sub=8); P.pipe([(6.3, -.6, 8.6), (3, -.9, 7.4), (0, -.9, 7.1), (-3, -.9, 7.5), (-6.1, -.6, 8.6)], .045, "dark", sub=8); P.box((6, -.95, 9.35), (.18, .18, .26), "heat", b=.03)
    flat("gantry", [P])


def bunker():
    """10 × 6.8 × 6 m 控制掩體"""
    concrete_mats(); P = Part("b"); rnd = random.Random(2)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=M.Translation((0, 0, 2.0)) @ M.Diagonal((9.7, 6.5, 8, 1)), verts=bm.verts)
    for v in bm.verts:
        if v.co.z > 3: v.co.x *= .95; v.co.y *= .93
    P.bevel(bm, .12, 2); grid_cut(bm, 1.2); P.add(bm, "conc")
    P.box((0, 0, 6.10), (10.2, 7.0, .42), "conc2", b=.07); P.box((0, 0, 6.40), (9.4, 6.2, .22), "conc2", b=.05)
    for s in (1, -1):
        for x in (-3.2, 3.2):
            P.box((x, s * 3.22, 3.5), (2.6, .22, .95), "conc2", b=.05); P.box((x, s * 3.30, 3.5), (2.2, .12, .45), "dark", b=.01); P.box((x, s * 3.345, 3.42), (2.1, .04, .14), "glow", b=.01)
        for x in (-4.9, 0, 4.9) if s < 0 else (-4.9, 4.9): P.box((x, s * 3.25, 2.6), (.55, .5, 6.6), "conc2", b=.06, ty=.8)
        P.box((0, s * 3.36, .85), (9.0, .05, .34), "hazard", b=.01)
    P.box((0, 3.28, 1.5), (2.5, .30, 3.1), "conc2", b=.05); P.box((0, 3.38, 1.4), (2.0, .20, 2.7), "rust", b=.03)
    for z in (.6, 1.4, 2.2): P.box((0, 3.50, z), (1.9, .06, .12), "rust", b=.01)
    P.tube((3.4, -1.5, 6.4), (3.4, -1.5, 8.2), .32, .27, "rust", 18); P.tube((2.4, -1.5, 6.4), (2.4, -1.5, 7.6), .22, .18, "rust", 16); P.box((-2.8, .8, 6.95), (2.2, 1.7, .95), "skin", b=.05); P.grille((-2.8, 1.67, 6.95), 1.8, .7, 7, "steel", "skin", nrm=(0, 1, 0)); P.rod((-4, -2.2, 6.4), (-4, -2.2, 11.5), .06, "rust", r1=.03, seg=8); [P.rod((-4.7, -2.2, 9 + i * .7), (-3.3, -2.2, 9 + i * .7), .02, "rust", seg=5, bev=.002) for i in range(3)]
    for x in (-5.05,): [P.rod((x, sx, 0), (x, sx, 6.5), .035, "rust", seg=6) for sx in (-.3, .3)]; [P.rod((x, -.3, .3 + i * .4), (x, .3, .3 + i * .4), .022, "rust", seg=5, bev=.002) for i in range(15)]
    P.pipe([(5.1, 1.8, 0), (5.2, 1.8, 3.4), (5.1, 1.0, 4.1), (5.1, -1.5, 4.2), (5.2, -2.2, 3.6), (5.2, -2.2, 0)], .13, "rust", seg=10)
    flat("bunker", [P])


def wallkit():
    """平台擋土牆（4 m 模組，頂在 z=0、往下 8 m）與欄杆、電塔、遠景剪影"""
    concrete_mats(); rnd = random.Random(3); P = Part("wall"); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.transform(bm, matrix=M.Translation((0, -.45, -4.05)) @ M.Diagonal((3.96, .9, 8.0, 1)), verts=bm.verts); P.bevel(bm, .05, 2); grid_cut(bm, 1.0); P.add(bm, "conc")
    P.box((0, -.42, .02), (4.0, 1.16, .30), "conc2", b=.05); P.box((-1.98, .06, -4), (.42, .30, 8), "conc2", b=.05); P.box((0, .015, -1.1), (3.4, .05, .26), "hazard", b=.01)
    for x in (-1.0, 1.0): P.tube((x, -.05, -2.3), (x, .14, -2.34), .11, .085, "rust", 12)
    R = Part("rail")
    for x in (-1.9, 0): R.rod((x, 0, 0), (x, 0, 1.15), .04, "rust", seg=6)
    for z in (.6, 1.12): R.pipe([(-2, 0, z), (0, rnd.uniform(-.03, .03), z - .02), (2, 0, z)], .032, "rust", seg=6, sub=3)
    Y = Part("pylon"); H = 26
    w = lambda z: 1.9 * (1 - z / H) ** .8 + .32
    zs = [0, 3.4, 6.6, 9.6, 12.4, 15, 17.4, 19.6, 21.6, 23.4, 25]
    for i, z in enumerate(zs):
        a = w(z)
        if i + 1 < len(zs):
            z1, b = zs[i + 1], w(zs[i + 1])
            for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)): Y.rod((sx * a, sy * a, z - (.5 if i == 0 else 0)), (sx * b, sy * b, z1), .085, "rust", seg=4, bev=.002)
            for p, q in (((1, 1), (1, -1)), ((1, -1), (-1, -1)), ((-1, -1), (-1, 1)), ((-1, 1), (1, 1))): Y.rod((p[0] * a, p[1] * a, z), (q[0] * b, q[1] * b, z1), .04, "rust", seg=4, bev=.001); Y.rod((q[0] * a, q[1] * a, z), (p[0] * b, p[1] * b, z1), .04, "rust", seg=4, bev=.001); Y.rod((p[0] * b, p[1] * b, z1), (q[0] * b, q[1] * b, z1), .045, "rust", seg=4, bev=.001)
    for z, L in ((17.4, 5.2), (21.6, 4.2)):
        for s in (1, -1): Y.rod((s * .3, .3, z), (s * L, 0, z + .5), .06, "rust", seg=4, bev=.001); Y.rod((s * .3, -.3, z), (s * L, 0, z + .5), .06, "rust", seg=4, bev=.001); Y.rod((s * .3, 0, z + 1.6), (s * L, 0, z + .5), .05, "rust", seg=4, bev=.001); [Y.rod((s * L, 0, z + .5 - k * .16), (s * L, 0, z + .42 - k * .16), .13, "dark", seg=8, bev=.01) for k in range(6)]
    flat("wallkit", [P, R, Y])


def skyline():
    """霧裡的遠景：煙囪、塔、破樓、桁架，低面數"""
    concrete_mats(); rnd = random.Random(21); obs = []
    A = Part("sky0")                                         # 雙煙囪電廠
    for x, h in ((-9, 62), (4, 48)): A.tube((x, 0, -4), (x, 0, h), 3.6, 2.2, "conc", 16, r1=2.5); [A.rod((x, 0, h * k), (x, 0, h * k + 1.2), 3.6 - 1.1 * k + .25, "rust", seg=16) for k in (.45, .75, .93)]
    A.box((-2, 12, 9), (42, 16, 26), "conc2", b=.2); A.box((14, 12, 25), (10, 12, 12), "conc2", b=.2); [A.box((-20 + i * 5, 3.6, 10), (1.0, 1.2, 22), "conc", b=.1) for i in range(9)]
    B = Part("sky1")                                         # 斷樓群
    for i in range(6):
        x, w, h = -34 + i * 13 + rnd.uniform(-3, 3), rnd.uniform(8, 13), rnd.uniform(18, 46); y = rnd.uniform(-8, 8); fl = int(h / 3.6)
        for k in range(fl):
            s = 1 if k < fl * .7 else rnd.uniform(.35, .95); B.box((x - w * (1 - s) / 2, y, k * 3.6), (w * s, 11, .5), "conc", b=0)
            for c in range(5):
                if (c + .5) / 5 < s: B.box((x - w / 2 + (c + .5) * w / 5, y - 5, k * 3.6 + 1.8), (.7, .7, 3.4), "conc2", b=0); 
                if (c + .5) / 5 < s and rnd.random() < .55: B.box((x - w / 2 + (c + .5) * w / 5, y - 4.6, k * 3.6 + 1.6), (w / 5, .3, 3.0), "conc2", b=0)
        B.box((x - w * .2, y + 2, h * .36), (w * .5, 6, h * .72), "dark", b=0)
    C = Part("sky2")                                         # 門式起重機與儲槽
    for x in (-16, 16):
        for y in (-4, 4): C.rod((x, y, -2), (x * .92, y * .5, 34), .8, "rust", seg=6)
        for z in (8, 18, 28): C.rod((x * .97, -3.4, z), (x * .97, 3.4, z), .4, "rust", seg=5)
    C.box((3, 0, 35), (54, 3.2, 3.4), "rust", b=.1); C.box((22, 0, 31), (5, 4, 4), "rust", b=.1)
    for x, r in ((-36, 8), (38, 10)): C.lathe([(r, -2), (r, 13), (r * .7, 15.5), (0, 16.4)], "conc", M.Translation((x, 6, 0)), 24)
    for p in (A, B, C): obs.append(p)
    flat("skyline", obs)


def hangar():
    """維修庫。鏡頭在 -Y 側往 +Y 看；大門在正中央，兩側留給停機架（bay.py），外面是鹽澤的天光"""
    concrete_mats(); plain("lamp", "#ffd9a0", emit=8); rnd = random.Random(12); P = Part("hall"); X, Y0, Y1, H = 16, -26, 22, 13
    for i in range(8):
        for j in range(12): P.box((-X + 2 + i * 4 + .0, Y0 + 2 + j * 4.1, -.35), (3.97, 4.07, .4), "conc" if (i + j) % 3 else "conc2", b=.02, seg=1)
    P.lathe([(0, -.10), (4.9, -.10), (5.0, -.06), (5.0, -.02), (4.55, 0), (0, 0)], "steel", seg=64); P.lathe([(4.62, .002), (4.88, -.012), (4.88, -.004), (4.62, .008)], "hazard", seg=64); P.lathe([(5.05, -.16), (5.45, -.16), (5.45, -.08), (5.05, -.08)], "frame", seg=64)
    for i in range(24): a = i / 24 * 2 * PI; P.box((math.cos(a) * 2.9, math.sin(a) * 2.9, .006), (3.2, .035, .012), "dark", b=0, rot=(0, 0, a))
    def ibeam(a, b, w, h, mat="rust"):
        a, b = V(a), V(b); d = b - a; q = d.to_track_quat("Z", "Y").to_matrix().to_4x4(); P.push(M.Translation(a) @ q); L = d.length
        P.box((0, 0, L / 2), (.05, h, L), mat, b=0); [P.box((0, s * h / 2, L / 2), (w, .05, L), mat, b=0) for s in (-1, 1)]; P.pop()
    for y in (-20, -13, -6, 1, 8, 15, 21.6):
        for s in (-1, 1):
            ibeam((s * (X - .35), y, -.2), (s * (X - .35), y, H), .45, .75, "frame"); P.box((s * (X - .35), y, .1), (.9, 1.0, .5), "conc2", b=.04); P.box((s * (X - .35), y, 1.1), (.50, .82, 1.4), "hazard", b=.01); ibeam((s * (X - .4), y, H - 3), (s * (X - 4), y, H), .2, .3, "frame")
        for z in (H, H + 1.9): ibeam((-X, y, z), (X, y, z), .32, .32, "frame")
        for k in range(16): x = -X + k * 2; P.rod((x, y, H), (x + 1, y, H + 1.9), .06, "frame", seg=5, bev=.002); P.rod((x + 1, y, H + 1.9), (x + 2, y, H), .06, "frame", seg=5, bev=.002)
    def sheet(m, w, h, mat="skin", n=None):
        n = n or int(w / .32); p = []; q = w / n
        for i in range(n): x = -w / 2 + i * q; p += [(x, 0), (x + q * .3, 0), (x + q * .5, .07), (x + q * .8, .07)]
        p.append((w / 2, 0)); bm = bmesh.new(); st = max(1, int(h / 1.6)); rows = [[bm.verts.new((u, v, h * k / st)) for u, v in p] for k in range(st + 1)]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(p) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.transform(m); P.add(bm, mat, 20)
    for s in (-1, 1):
        for y0, y1 in ((-26, -20), (-20, -13), (-13, -6), (-6, 1), (1, 8), (8, 15), (15, 22)):
            c = (y0 + y1) / 2; w = y1 - y0; P.box((s * (X + .05), c, 1.4), (.5, w, 3.4), "conc", b=.03); sheet(M.Translation((s * (X - .05), c, 3.1)) @ M.Rotation(PI / 2 * s, 4, "Z"), w, H - 3.1 + 1.9)
    for y0, y1 in ((-26, -20), (-20, -13), (-13, -6), (-6, 1), (1, 8), (8, 15), (15, 22)):   # 屋頂留兩條天窗
        for x, w in ((-11.5, 9), (0, 9), (11.5, 9)): sheet(M.Translation((x, y0 + .2, H + 2.1)) @ M.Rotation(-PI / 2, 4, "X"), w, y1 - y0 - .4)
    sheet(M.Translation((0, Y1, 10.2)), X * 2, H + 2 - 10.2); ibeam((-X, Y1 - .3, 10.3), (X, Y1 - .3, 10.3), .4, .6, "frame"); P.box((0, Y1 - .7, 10.05), (24, .3, .35), "hazard", b=.01)
    for s in (-1, 1):                                            # 左右牆、滑開的門扇、門框燈
        sheet(M.Translation((s * 11.0, Y1, 0)), 10.0, 10.2); x, w = s * 8.4, 4.6; sheet(M.Translation((x, Y1 - .8, .1)), w, 9.7, "frame"); [P.box((x, Y1 - .95, z), (w, .16, .3), "rust", b=.01) for z in (.3, 3.4, 6.6, 9.6)]; [P.box((x + q * w / 2, Y1 - .95, 4.9), (.28, .2, 9.6), "hazard" if q == -s else "rust", b=.01) for q in (-1, 1)]
        P.rod((x - w / 2 + .2, Y1 - .95, .4), (x + w / 2 - .2, Y1 - .95, 6.5), .07, "rust", seg=6); P.rod((x + w / 2 - .2, Y1 - .95, 3.5), (x - w / 2 + .2, Y1 - .95, 9.5), .07, "rust", seg=6); P.box((s * 5.9, Y1 - 1.3, 5), (.5, .5, 10), "conc2", b=.05); P.box((s * 5.9, Y1 - 1.58, 1.5), (.52, .06, 2.4), "hazard", b=.01); P.box((s * 5.62, Y1 - 1.3, 6), (.05, .16, 6), "lamp", b=.004)
        for q in range(3): P.box((s * (13.4 + .1 * q), Y1 - 1.4 - q * 1.9, 1.5), (1.4, 1.5, 3.3), "skin", b=.05)
    # 橋式起重機與吊鉤、管線、燈
    for x in (-13.8, 13.8): ibeam((x, Y0, 11.2), (x, Y1, 11.2), .4, .6)
    for y in (5.6, 7.0): P.box((0, y, 11.8), (27.6, .3, .9), "hazard" if y < 6 else "rust", b=.02)
    P.box((5.2, 6.3, 12.0), (1.8, 2.0, .9), "frame", b=.05); [P.rod((5.2 + dx, 6.3, 11.6), (5.2 + dx, 6.3, 8.2), .022, "steel", seg=5) for dx in (-.15, .15)]; P.box((5.2, 6.3, 8.0), (.5, .3, .55), "hazard", b=.05); P.pipe([(5.2, 6.3, 7.7), (5.2, 6.3, 7.45), (5.42, 6.3, 7.2), (5.2, 6.3, 6.95), (4.98, 6.3, 7.1)], .06, "steel")
    for k, (x, z, r) in enumerate(((15.2, 5.2, .22), (15.2, 5.8, .14), (15.2, 6.2, .14), (-15.2, 8.6, .26))): P.rod((x, Y0, z), (x, Y1, z), r, "rust", seg=12); [P.rod((x, y, z), (x, y + .14, z), r * 1.3, "rust", seg=12, bev=.01) for y in range(-22, 14, 5)]
    for x in (-7.5, 7.5):
        for y in (-12, -3, 6, 14): P.box((x, y, 11.3), (.5, 2.4, .16), "frame", b=.02); P.box((x, y, 11.2), (.34, 2.2, .05), "lamp", b=.005); [P.rod((x, y + d, 11.35), (x, y + d, 13), .015, "dark", seg=4, bev=.001) for d in (-1, 1)]
    for a, b in (((-9, 6, 13), (3, 6.6, 12.6)), ((9, -2, 13), (14, 3, 11.6)), ((-14, 0, 12), (-6, 8, 12.9)), ((6, 6.3, 12.3), (13, 9, 12.8))): m = (V(a) + V(b)) / 2 - V((0, 0, 1.6)); P.pipe([a, m, b], .04, "dark", sub=8)
    # 右側：工具牆、管線盤、充電櫃
    for i in range(3): P.box((15.0, -8 + i * 1.7, 1.5), (1.0, 1.5, 3.3), "skin", b=.04); P.grille((14.49, -8 + i * 1.7, 2.3), 1.0, .8, 7, "steel", "frame", nrm=(-1, 0, 0)); P.box((14.48, -8.3 + i * 1.7, 1.4), (.03, .3, .12), "glow" if i != 1 else "heat", b=.004)
    flat("hangar", [P])


JOBS = dict(hangar=hangar, container_a=lambda: container("container_a", "#7d3524", "KH 4471"), container_b=lambda: container("container_b", "#2e5054", "KH 0826"), container_c=lambda: container("container_c", "#94793a", "TX 3190"),
            wall0=lambda: ruinwall("wall0", 17, 11, 2.3, 4.0, 1), wall1=lambda: ruinwall("wall1", 11, 8, 0, 3.2, 2), wall2=lambda: ruinwall("wall2", 8, 7, 0, 2.4, 3), tower=tower, gantry=gantry, bunker=bunker, wallkit=wallkit, skyline=skyline)
if __name__ == "__main__":
    for j in sys.argv[sys.argv.index("--") + 1:]: JOBS[j]()
