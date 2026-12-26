"""MK II / MK III 外掛強化件：把原機軀幹蓋出來當模子，用射線找得到的平坦面掛甲，再避開武器空間。
用法：mkparts.py -- bake [id…]            匯出 assets/<id>_mk2.glb、<id>_mk3.glb
      mkparts.py -- preview DIR [id…]     只出預覽（MK III 前、背；灰色方塊是武器佔用空間）"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from mechs import *
from mathutils.bvhtree import BVHTree

GUNBOX = {"L": (.52, .52, 1.9, .85), "M": (.68, .74, 2.8, 1.12), "H": (1.02, 1.08, 4.3, 1.8)}      # 半寬、半高、向前、向後（公尺，已含掛載縮放）
LIVE = ("glass", "glow", "heat", "ion", "team")                                                    # 不能蓋住的東西
# 個別調整：back 背架模式（tower 直立雙翼、flank 掛後側腰）、rz 背架高度、ry 背架深度、rx 推進器離中線、lean 翼的外張、fz 肩翼最高能裝多高
FIT = dict(heron=dict(tz=2.3), ding=dict(tz=2.5, big=1.4), hydra=dict(big=1.3), candle=dict(big=1.3), jackal=dict(big=1.3), raptor=dict(big=1.2), mirage=dict(back="flank", big=1.4, ep=1.4), kitsune=dict(back="flank", rz=.42), ouro=dict(back="flank"), manti=dict(back="flank", tz=2.0, big=1.3), kraken=dict(back="flank"), zenith=dict(back="flank", tz=2.0), pali=dict(back="flank", ep=1.35), obsid=dict(back="flank"))


KIND = {**{i: "wing" for i in ("finch", "jackal", "wraith", "wasp", "raptor", "harrier", "heron")}, **{i: "array" for i in ("spider", "aegis", "hydra", "ding")}, **{i: "neo" for i in V2}}      # 其餘是 stack：散熱塔


DBG = "dbg" in sys.argv; HV = .06; GS = {"L": .82, "M": .9, "H": .95}       # 體素邊長；掛載縮放同 mechview.js GUN_SCALE
def glb_tris(f):
    """讀武器 glb 的三角面（不經 bpy，快很多）"""
    import struct
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]; out = []
    def acc(i):
        a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; d = np.dtype("<" + {5121: "u1", 5122: "i2", 5123: "u2", 5125: "u4", 5126: "f4"}[a["componentType"]]); w = {"SCALAR": 1, "VEC3": 3}[a["type"]]; o = v.get("byteOffset", 0) + a.get("byteOffset", 0); st = v.get("byteStride") or d.itemsize * w
        return np.ndarray((a["count"], w), d, B, o, (st, d.itemsize)).astype(float)
    for nd in j["nodes"]:
        if "mesh" in nd: out += [acc(p["attributes"]["POSITION"])[acc(p["indices"]).astype(int).ravel()].reshape(-1, 3, 3) * nd.get("scale", [1, 1, 1]) + nd.get("translation", [0, 0, 0]) for p in j["meshes"][nd["mesh"]]["primitives"]]
    return np.concatenate(out)


GUNS = {}
def load_guns():
    """每把武器的實心體素（遊戲座標、原點在掛點）"""
    W = json.loads((ROOT / "tools/src/spec.json").read_text())["guns"]
    for g in (g for g in W if (ROOT / f"assets/gun_{g}.glb").exists()):
        T = glb_tris(ROOT / f"assets/gun_{g}.glb") * GS[W[g]["size"]]; e = np.linalg.norm(T - np.roll(T, 1, 1), axis=2).max(1); n = np.clip(np.ceil(e / HV / .6).astype(int), 1, 120); o = np.zeros((100, 140, 200), bool)
        for k in np.unique(n):
            q = T[n == k]; u, v = np.meshgrid(np.arange(k + 1) / k, np.arange(k + 1) / k); ok = u + v <= 1.0001; u, v = u[ok][None, :, None], v[ok][None, :, None]; I = np.floor((q[:, None, 0] * (1 - u - v) + q[:, None, 1] * u + q[:, None, 2] * v).reshape(-1, 3) / HV).astype(int) + (50, 60, 120); I = I[((I >= 0) & (I < o.shape)).all(1)]; o[tuple(I.T)] = True
        run = lambda a: np.maximum.accumulate(o, a) & np.flip(np.maximum.accumulate(np.flip(o, a), a), a); GUNS[g] = (W[g]["size"], run(0) & run(1))


def gun_space(i, sp):
    """這台每個掛點、所有合尺寸武器（各自外移後）的外形聯集，與多留一格的版本"""
    F = json.loads((ROOT / "tools/src/gunfit.json").read_text()).get(i, {}); R = []
    for j, (sz, *_) in enumerate(sp["slots"]):
        S = np.zeros((100, 140, 200), bool)
        for g, (z, o) in GUNS.items():
            if z == sz: f = F.get(str(j), {}).get(g); S |= np.roll(o, [round(q / HV) for q in f], (0, 1, 2)) if f else o
        D = S.copy()
        for a in range(3):
            for t in (1, -1): D |= np.roll(S, t, a)
        R.append((S, D))
    return R


class Site:
    """軀幹模子：射線、武器淨空"""
    def __init__(s, ob, sp):
        me = ob.data; s.sp = sp; s.me = me; s.space = gun_space(sp["id"], sp); s.hull = float(np.percentile([v.co.z for v in me.vertices], 97)); s.tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons]); s.mat = [me.materials[p.material_index].name for p in me.polygons]; s.top = max(v.co.z for v in me.vertices); s.y0 = min(v.co.y for v in me.vertices)
        s.guns = [(gx, -gz, gy, *GUNBOX[sz]) for sz, gx, gy, gz in sp["slots"]]; side = [abs(g[0]) - g[3] for g in s.guns if abs(g[0]) > 1.5]; s.xi = min(side) if side else 1.4

    def ray(s, o, d):
        p, n, i, _ = s.tree.ray_cast(V(o), V(d)); return (None, None, "") if p is None else (p, n if n.dot(V(d)) < 0 else -n, s.mat[i])

    def free(s, pts, m=.03):
        """點都不在任何一把武器的實際外形裡；m > 0 多留一格"""
        P = np.array([tuple(p) for p in pts])
        for (sz, gx, gy, gz), sv in zip(s.sp["slots"], s.space):
            I = np.floor(np.stack([P[:, 0] - gx, P[:, 2] - gy + .05, -(P[:, 1] + gz)], 1) / HV).astype(int) + (50, 60, 120); I = I[((I >= 0) & (I < (100, 140, 200))).all(1)]
            if len(I) and sv[m > 0][tuple(I.T)].any(): return False
        return True

    def flat(s, d, U, W, us, vs, a, b, far=7, want=None, tol=.22, dep=(0, .16)):
        """沿 d 方向掃 us×vs，找最平、最不擋東西的 2a×2b 位置。回傳 (中心, 法線, 上)"""
        d, U, W = V(d), V(U), V(W); best = None
        for u in us:
            for v in vs:
                P = []; bad = 0
                for i in (-1, -.5, 0, .5, 1):
                    for j in (-1, -.5, 0, .5, 1):
                        p, n, m = s.ray(U * (u + i * a) + W * (v + j * b) - d * far, d); bad += p is None or m.startswith(LIVE) * .7; P.append((p, n)) if p else None
                if len(P) < 18: continue
                n = sum((q[1] for q in P), V())
                if n.length < 4: continue
                n.normalize(); c = sum((q[0] for q in P), V()) / len(P); H = [(q[0] - c).dot(n) for q in P]; hi = sorted(H)[-3]
                if -n.dot(d) < .5 or hi > tol: continue
                c = c + n * hi; up = (W - n * W.dot(n)).normalized(); rt = up.cross(n)
                if not s.free([c + rt * a * i + up * b * j + n * k for i in (-1, -.5, 0, .5, 1) for j in (-1, -.5, 0, .5, 1) for k in dep]): continue
                sc = (max(H) - min(H)) * 1.6 + bad * .10 + (0 if want is None else abs(u - want[0]) * .5 + abs(v - want[1]) * .5)
                if best is None or sc < best[0]: best = (sc, c, n, up)
        return best and best[1:]


def frame(c, n, up):
    n, up = V(n).normalized(), V(up); up = (up - n * up.dot(n)).normalized(); m = M((up.cross(n), up, n)).transposed().to_4x4(); m.translation = V(c); return m      # X 橫、Y 上、Z 朝外


class Kit(Neo):
    finbev = False

    def tile2(s, pts, th, mat, z=0.0, c=.018): s._tile(pts, lambda a, b, h: V((a, b, h + z)), mat, th, 0, 0, c, .03)

    def standoff(s, x, y, L=.30): s.rod((x, y, -L), (x, y, .04), .035, "mkf", seg=6, bev=.004)

    def shield(s, m, a, b, mk, ion, outer=1, legs=True):
        """掛板：飾條外框、次色厚甲、階級光條（MK II 兩條、MK III 三條）"""
        s.push(m); o = outer; tr = f"mkt{mk}"; Q = lambda k: [(x * a * k * o, y * b * k) for x, y in ((-1, -.55), (-.45, -1), (.70, -1), (1, -.62), (1, .55), (.55, 1), (-.62, 1), (-1, .62))]
        [s.standoff(x * a * .6, y * b * .6) for x in (-1, 1) for y in (-1, 1) if legs]; s.tile2(Q(.92), .06, "mkf", .01, .01); s.tile2(Q(1), .09, tr, .06, .025); s.tile2(Q(.86), .09, "mkp1", .13, .03); s.tile2([(x * a * o, y * b) for x, y in ((-.62, -.40), (-.26, -.70), (.46, -.70), (.62, -.48), (.62, -.02), (-.62, -.02))], .04, "mkp2", .20, .014)
        [s.tile2([(x * a * o, y * b) for x, y in ((-.62, .10 + i * .24), (.42, .10 + i * .24), (.58, .25 + i * .24), (-.62, .25 + i * .24))], .03, ion, .20, .006) for i in range(mk)]; s.pop()

    def crown(s, m, a, b, h, mk, ion):
        """肩冠：飾條底框、斜面厚殼、頂蓋，前後外三面開光槽；MK III 多一層與雙刃"""
        tr = f"mkt{mk}"; s.push(m); s.box((0, 0, -.10), (a * 1.5, b * 1.5, .34), "mkf", b=0); s.box((0, 0, .07), (a * 2.08, b * 2.08, .10), tr, b=.02, seg=1); s.box((0, 0, .10 + h * .5), (a * 1.94, b * 1.94, h), "mkp1", b=.04, tx=.72, ty=.78, seg=1); s.box((0, 0, h + .13), (a * 1.12, b * 1.26, .09), "mkp2", b=.02, seg=1)
        for q in (-1, 1): s.box((0, q * b * .90, .10 + h * .46), (a * 1.05, .10, h * .30), ion, b=0, rot=(q * .30, 0, 0))
        s.box((a * .90, 0, .10 + h * .46), (.10, b * 1.0, h * .30), ion, b=0, rot=(0, -.30, 0))
        if mk > 2: s.box((0, 0, h + .20), (a * 1.0, b * 1.14, .07), tr, b=.015, seg=1); [s.vane((a * x, -b * .1, h * .7), (x * .9, -.42, 1), h * (3.1 - abs(x) * .8), b * .42, "mkp0", ion, .10) for x in (.30, .78)]
        s.pop()

    def gorget(s, p, k, mk, ion):
        """頭側護頸：外張的立板，前緣包飾條"""
        tr = f"mkt{mk}"; H = (.78 if mk == 2 else 1.10) * k; v = V((.34, -.12, 1)).normalized(); u = V((0, 1, .12)); u = (u - v * u.dot(v)).normalized(); w = .36 * k; Q = lambda e: [(-w - e, -.15), (w + e, -.15), (w * 1.15 + e, H * .45), (w * .50 + e, H + e), (-w * .55 - e, H * .86 + e)]
        s.slab(Q(.05), .06, tr, o=p, u=u, v=v, b=.01, seg=1); s.slab(Q(-.03), .14, "mkp1", o=p, u=u, v=v, b=.02, seg=1); s.slab([(w * .10, .10), (w * .34, .10), (w * .60, H * .48), (w * .26, H * .82), (w * .04, H * .74)], .18, ion, o=p, u=u, v=v, b=0); s.box(p, (.26 * k, w * 1.7, .24), "mkf", b=.02, seg=1)

    def tower(s, m, H, w, mk, ion, kind):
        """背塔：輪廓上的階級記號。前後都有光槽，頂端是飾條帽"""
        tr = f"mkt{mk}"; s.push(m); d = w * .80; s.box((0, 0, .02), (w * 1.7, d * 1.7, .40), "mkf", b=.03, seg=1); s.box((0, 0, .20), (w * 1.5, d * 1.5, .10), tr, b=.015, seg=1)
        if kind in ("wing", "neo"):                       # 刃形：窄身、斜切頂
            s.slab([(-d * .95, .1), (d * .95, .1), (d * 1.05, H * .50), (d * .15, H), (-d * .85, H * .82)], w * .62, "mkp0", o=(0, 0, 0), u=Y, v=Z, b=.03, seg=1); s.slab([(d * .98, H * .10), (d * 1.16, H * .10), (d * 1.24, H * .51), (d * .24, H * 1.06), (-d * .92, H * .87), (-d * .85, H * .80), (d * .12, H * .97), (d * 1.05, H * .50)], w * .74, tr, o=(0, 0, 0), u=Y, v=Z, b=0)
            [s.box((x * w * .33, d * .05, H * .44), (.05, d * .55, H * .52), ion, b=0) for x in (-1, 1)]; s.box((0, d * 1.13, H * .30), (w * .34, .06, H * .34), ion, b=0, rot=(-.05, 0, 0)); s.box((0, -d * .96, H * .45), (w * .34, .07, H * .54), ion, b=0)
        else:                                             # 散熱塔：雙側板夾發光鰭片
            s.box((0, 0, H * .5), (w * .84, d * .80, H), "mkf", b=.02, seg=1); [s.box((q * w * .52, 0, H * .5), (w * .22, d * 1.16, H * 1.0), "mkp0", b=.03, seg=1) for q in (-1, 1)]; n = 5 if mk == 2 else 6
            [s.box((0, q * d * .42, H * (.18 + .70 * i / (n - 1))), (w * .74, .06, H * .070), ion, b=0) for q in (-1, 1) for i in range(n)]; s.box((0, 0, H + .03), (w * 1.36, d * 1.30, .14), tr, b=.03, tx=.84, ty=.84, seg=1); s.box((0, 0, H + .15), (w * .80, d * .80, .12), "mkp2", b=.02, seg=1)
        s.pop()

    def rad(s, m, a, b, ion, n=5):
        """散熱模組：框、斜鰭片、底下透光"""
        s.push(m); [s.standoff(x * a * .7, y * b * .7, .34) for x in (-1, 1) for y in (-1, 1)]; s.box((0, 0, .06), (a * 2, b * 2, .12), "mkf", b=.02, seg=1); s.box((0, 0, .125), (a * 1.62, b * 1.72, .02), ion, b=0)
        for x in (-1, 1): s.box((x * a * .92, 0, .16), (a * .20, b * 2.06, .22), "mkp0", b=.025, seg=1)
        for i in range(n): s.box((0, -b * .80 + 1.60 * b * i / (n - 1), .20), (a * 1.62, .035, .20), "mks" if i % 2 else "mkf", b=0, rot=(.5, 0, 0))
        [s.box((0, q * b, .17), (a * 2.08, .09, .26), s.trim, b=.02, seg=1) for q in (-1, 1)]; s.pop()

    def vane(s, o, d, L, w, mat, ion, th=.075):
        """折角導流板：根寬梢窄，後緣一條發光"""
        d = V(d).normalized(); u = V((0, 1, .30)); u = (u - d * u.dot(d)).normalized(); s.slab([(-w, 0), (w, 0), (w * .92, L * .55), (w * .30, L), (-w * .55, L * .90)], th, mat, o=o, u=u, v=d, b=.014, seg=1); s.slab([(-w - .075, .06 * L), (-w - .02, .06 * L), (-w * .55 - .02, L * .90), (-w * .55 - .075, L * .84)], th * .5, ion, o=o, u=u, v=d, b=0)

    def noz(s, c, d, r, ion, L=None):
        c, d = V(c), V(d).normalized(); L = L or r * 1.6; s.push(M.Translation(c) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
        s.lathe([(0, -.9 * r), (r * .55, -.9 * r), (r * .92, -.4 * r), (r * .92, .1 * r), (r * .74, .3 * r), (r * 1.02, L * .75), (r * .98, L), (r * .84, L), (r * .60, L * .42), (0, L * .42)], "mkf", seg=14, smooth=40); s.lathe([(r * .66, L * .52), (r * .62, L * .60), (0, L * .72)], ion, seg=14); s.lathe([(r * .90, -.32 * r), (r * 1.10, -.28 * r), (r * 1.10, .02 * r), (r * .90, .06 * r)], getattr(s, "trim", "mkp2"), seg=14); s.pop()


def fins(P, s, sp, mk, ion, k):
    """肩部導流片：從肩甲頂往後上方掃，找得到淨空才放"""
    kind = KIND.get(sp["id"], "stack"); DIR = dict(wing=[(.2, -.95, .8), (.4, -.8, .6)], neo=[(.14, -1.0, .85), (.3, -.8, .65)]).get(kind, [(.44, -.22, .55), (.6, -.25, .5)])
    n = 1 if mk == 2 else 3; C = []; gx = max((abs(g[0]) for g in s.guns if abs(g[0]) > 1.5), default=2)
    for x in np.arange(max(.5, s.xi * .62), gx + .55, .12):
        for y in np.arange(-.75, .55, .15):
            p, nn, m = s.ray((x, y, s.top + 1), (0, 0, -1))
            if p is None or p.z < .9 or p.z > FIT.get(sp["id"], {}).get("fz", 9) or nn.z < .45 or m.startswith(LIVE): continue
            q = [p + V((dx * t, dy * t, dz * t)) * k for t in (.15, .5, 1) for dx, dy, dz in DIR]; q += [v + V((0, dy * k, 0)) for v in q for dy in (.2, -.2)]
            if not s.free(q, .06) or any(s.ray(p + V((0, 0, .1)), v - p)[0] is not None and (s.ray(p + V((0, 0, .1)), v - p)[0] - p).length < (v - p).length for v in (p + V((.10, -.38 * k, .47 * k)), p + V((.10, -.75 * k, .95 * k)))): continue
            sc = abs(x - gx * .84) + abs(y + .1) * .6 - p.z * .25
            C.append((sc, p))
    C.sort(key=lambda c: c[0]); L = []
    for _, p in C:                                           # 彼此隔開才算不同位置，最多試十四個
        if len(L) < 14 and all((p - q).length > .28 for q in L): L.append(p)
    return any(trial(P, s, lambda: fin_at(P, sp, mk, ion, k, kind, n, p)) for p in L)


def fin_at(P, sp, mk, ion, k, kind, n, p):
    kind = KIND.get(sp["id"], "stack")
    def f():
        P.box(p + V((0, -.06, .03)), (.24 * k, .62 * k, .16), "mkf", b=.02, seg=1)
        for i in range(n):
            if kind == "neo":
                q = p + V(((i - (n - 1) / 2) * .13 * k, -.10 * i * k, 0)); L = (.90 if mk == 2 else 1.10) * k * (1 - .20 * i); tip = q + V((.14 + .10 * i, -.95 * L, .80 * L)); mid = q.lerp(tip, .5) + V((0, .04 * L, .05 * L)); P.fin([q, mid, tip], [.24 * k, .21 * k, .08 * k], [.045, .04, .02], "mkp2" if i == 1 else "mkp0", (0, .8, .6), 4, ion, ew=.05, eg=.025)
            elif kind == "wing": q = p + V(((i - (n - 1) / 2) * .15 * k, -.12 * i * k, .04)); P.vane(q, (.20 + .16 * i, -.95, .80), (.80 if mk == 2 else 1.0) * k * (1 - .20 * i), .24 * k, "mkp2" if i == 1 else "mkp0", ion)
            else: q = p + V(((i - (n - 1) / 2) * .20 * k, -.05 * i * k, .04)); P.vane(q, (.62, -.30, .75), (.46 if mk == 2 else .70) * k * (1 - .12 * i), .40 * k, "mkp2" if i == 1 else "mkp0", ion, .11)
    P.mirror(f); return True


def rack(P, s, sp, ion, k, fit):
    """MK III 背架：主樑、雙推進艙、直立散熱翼、連到胸口的能量管"""
    mode = fit.get("back", "tower"); tops = [g for g in s.guns if abs(g[0]) < 1.5]; zlim = min((g[2] - g[4] for g in tops), default=9)
    if mode == "tower":
        z = fit.get("rz", min(1.55, zlim - .50 * k)); hits = [q for q in (s.ray((x, -9, z + dz), (0, 1, 0))[0] for x in (-.5, 0, .5) for dz in (-.3, 0, .3)) if q]; y = fit.get("ry", min(q.y for q in hits)) - .16; P.box((0, y - .10, z), (1.25 * k, .30, .85 * k), "mkf", b=.05, seg=1); P.box((0, y - .28, z + .05), (.62 * k, .14, .70 * k), "mkp1", b=.03, seg=1); [P.box((0, y - .36, z - .16 * k + i * .17 * k), (.40 * k, .03, .07), ion, b=0) for i in range(3)]; P.box((0, y + .15, z), (.7 * k, .5, .4 * k), "mkf", b=.02, seg=1)
        half = max((g[3] + abs(g[0]) for g in tops), default=0); back = min((g[1] - g[6] for g in tops), default=9); bx = fit.get("rx", max(1.02 * k, min(1.9, half + .34 * k + .04) if y - .3 > back - .5 else 0)); lean = fit.get("lean", max(.25, (half + .25 - bx) / 1.2) if tops and y - .35 > back - .4 else .30)
        def f():
            P.box((bx * .72, y - .12, z + .10), (bx * .7, .22, .26 * k), "mkf", b=.03, seg=1)
            H = Surf([(-.62 * k, 0, .24 * k, .24 * k, .24 * k, 3), (0, 0, .34 * k, .34 * k, .32 * k, 3.2), (.62 * k, 0, .22 * k, .24 * k, .22 * k, 3)]); P.push(at(bx, y - .30, z + .12) @ rx(PI / 2 - .22)); P.core(H, "mkf", nu=12, nv=3); [P.plate(H, q, m_, .06, 0, .03, 0, .02, flat=True) for q, m_ in (([(20, .04), (90, .04), (90, .96), (20, .96)], "mkp0"), ([(90, .04), (160, .04), (160, .96), (90, .96)], "mkp0"), ([(-15, .30), (50, .30), (50, .96), (-15, .96)], "mkp1"))]; P.box((0, .02 * k, .40 * k), (.09, .62 * k, .05), ion, b=0); P.pop()
            P.noz((bx, y - .30 - .13 * k, z + .12 - .66 * k), (.08, -.35, -1), .25 * k, ion)
            a = V((bx + .02, y - .30, z + .66 * k)); kind = KIND.get(sp["id"], "stack")
            if kind == "wing": P.vane(a, (lean + .15, -.55, 1), 1.45 * k, .32 * k, "mkp0", ion, .09); P.vane(a + V((.16, -.12, -.12)), (lean + .60, -.75, .80), 1.0 * k, .22 * k, "mkp2", ion)
            elif kind == "array":
                for (dx, dz, sa, sb, tz) in ((.22, .30, .50, .46, .25), (.42, -.62, .40, .36, -.25)): c_ = V((bx + dx * k, y - .52, z + dz * k + .25 * k)); P.shield(frame(c_, (.62, -.78, tz), Z), sa * k, sb * k, 3, ion, -1, False); P.rod(V((bx, y - .25, z + .15)), c_ - V((.62, -.78, tz)).normalized() * .16, .07, "mkf", seg=8)
                P.vane(a, (lean + .25, -.45, 1), 1.15 * k, .30 * k, "mkp0", ion, .09)
            else:                                            # stack：外張散熱塔
                P.push(at(bx + .02, y - .28, z + .60 * k) @ ry(.16 + max(0, lean - .3) * .5) @ rx(.10)); H_ = 1.40 * k; P.box((0, 0, H_ * .5), (.42 * k, .40, H_), "mkf", b=.03, seg=1); [P.box((q * .25 * k, 0, H_ * .50), (.09, .50, H_ * 1.02), "mkp0", b=.02, seg=1) for q in (-1, 1)]; P.box((0, .20, H_ * .5), (.40 * k, .07, H_ * .96), "mkp1", b=.015, seg=1); [P.box((0, -.215, H_ * (.16 + i * .145)), (.34 * k, .03, .055), ion, b=0) for i in range(5)]; P.box((0, -.02, H_ + .05), (.66 * k, .60, .16), P.trim, b=.03, tx=.8, ty=.8, seg=1); P.tube((0, -.02, H_ + .08), (0, -.06, H_ + .30), .13 * k, .09 * k, "mkf", 12); P.pop()
        P.mirror(f)
    else:
        z = fit.get("rz"); st = None                          # 背後已有大件的機體：推進艙掛在後側腰
        for zz in ([z] if z else np.arange(.25, 2.0, .15)):
            for y in np.arange(-1.65, -.35, .12):
                p, nn, m = s.ray((6, y, zz), (-1, 0, 0))
                if p is None or nn.x < .35 or p.x > s.xi + .5: continue
                c = p + V((.27 * k, -.16, 0)); q = [c + V((dx, dy, dz)) for dx in (-.25 * k, .30 * k) for dy in (.40 * k, -.9 * k) for dz in (-.3 * k, .3 * k)]
                if not s.free(q, .02): continue
                h = [s.ray(c + V((0, .45 * k, 0)), (0, -1, 0))[0], s.ray(c + V((0, -.3, 0)), (.6, -1, .7))[0]]; sc = sum(1 for v in h if v and (v - c).length < 1.8 * k) + abs(zz - 1.0) * .4 + abs(y + 1.35) * .6
                if st is None or sc < st[0]: st = (sc, p, c)
        if st is None: print("EXPORT-NOTE 沒有背架位置", sp["id"]); return
        _, p, c = st
        def f():
            P.box((p + c) / 2 + V((0, .05, 0)), ((c - p).length + .35, .42 * k, .34 * k), "mkf", b=.03, seg=1); H = Surf([(-.62 * k, 0, .20 * k, .22 * k, .20 * k, 3), (0, 0, .28 * k, .32 * k, .30 * k, 3.2), (.60 * k, 0, .14 * k, .16 * k, .14 * k, 3)]); P.push(M.Translation(c)); P.core(H, "mkf", nu=12, nv=3)
            [P.plate(H, q, m_, .055, 0, .03, 0, .02, flat=True) for q, m_ in (([(20, .06), (90, .06), (90, .95), (20, .95)], "mkp0"), ([(90, .06), (160, .06), (160, .95), (90, .95)], "mkp0"), ([(-50, .30), (16, .30), (16, .95), (-50, .95)], "mkp2"))]; P.box((.31 * k, -.05, .06 * k), (.05, .60 * k, .06), ion, b=0); P.pop(); P.noz(c + V((0, -.70 * k, -.02)), (.12, -1, -.22), .23 * k, ion)
            a = c + V((.10 * k, -.10, .24 * k)); L = 1.30 * k; P.fin([a, a + V((.10 * k, -.46 * k, .40 * L)), a + V((.46 * k, -1.15 * k, .88 * L))], [.28 * k, .25 * k, .15 * k], [.05, .045, .022], "mkp0", (0, 1, .3), 5, ion, ew=.06); a = c + V((.14 * k, -.10, -.20 * k)); P.fin([a, a + V((.10 * k, -.50 * k, -.20 * L)), a + V((.40 * k, -1.10 * k, -.40 * L))], [.20 * k, .18 * k, .10 * k], [.045, .04, .02], "mkp2", (0, 1, -.2), 4, ion, ew=.05)
        P.mirror(f)


def clear(s, pts):
    """點都在機身上方（由上往下看不被蓋住），也不在武器裡"""
    for q in pts:
        h = s.ray((q.x, q.y, s.top + 6), (0, 0, -1))[0]
        if h is not None and h.z > q.z - .01: return False
    return s.free(pts, .05)


def first(P, s, C, n, gap, make):
    """候選照分數排，彼此隔開，逐一蓋了再驗"""
    C.sort(key=lambda c: c[0]); L = []
    for c in C:
        if len(L) < n and all((c[1] - q[1]).length > gap for q in L): L.append(c)
    return any(trial(P, s, lambda: make(*c[1:])) for c in L)


def crowns(P, s, mk, ion, k):
    gx = max((abs(g[0]) for g in s.guns if abs(g[0]) > 1.5), default=2)
    for f in (1, .86, .74, .62, .52):
        a, b, h = (np.array((.50, .66, .30)) if mk == 2 else np.array((.58, .80, .38))) * k * f; C = []
        for x in np.arange(max(.55, a), gx + .7, .12):
            for y in np.arange(-.8, .75, .15):
                G = [s.ray((x + i * a * .8, y + j * b * .8, s.top + 1), (0, 0, -1)) for i in (-1, 0, 1) for j in (-1, 0, 1)]; Z_ = [q[0].z for q in G if q[0] is not None]
                if len(Z_) < 6 or G[4][0] is None or sum(q[2].startswith(LIVE) for q in G) > 1: continue
                hi = sorted(Z_)[-2]; lo = sorted(Z_)[len(Z_) // 3]
                if hi < .9 or hi - lo > .55 * k: continue
                p = V((x, y, hi + .04)); q = [p + V((i * a, j * b, z)) for i in (-1, 0, 1) for j in (-1, 0, 1) for z in (.05, h + .15)]
                if not s.free(q, .05): continue
                C.append((abs(x - gx * .86) + abs(y - .05) * .7 + (hi - lo) * .8 - hi * .15, p))
        if first(P, s, C, 10, .3, lambda p: P.mirror(lambda: P.crown(M.Translation(p) @ ry(.10), a, b, h, mk, ion))): return True
    return False


def gorgets(P, s, mk, ion, k):
    for f in (1, .85, .7, .56):
        C = []; H = (.78 if mk == 2 else 1.10) * k * f
        for x in np.arange(.35, 1.9, .10):
            for y in np.arange(-.5, 1.3, .12):
                p, nn, m = s.ray((x, y, s.top + 1), (0, 0, -1))
                if p is None or p.z < .8 or p.z > FIT.get(s.sp["id"], {}).get("tz", 9) or nn.z < .35 or m.startswith(LIVE): continue
                q = [p + V((.34 * t * H + dx, dy * k * f, t * H)) for t in (.3, .65, 1) for dy in (-.3, 0, .36) for dx in (-.06, .08)]
                if not clear(s, q): continue
                C.append((abs(x - .85 * k) * .8 + abs(y - .45) * .7 - p.z * .3, p))
        if first(P, s, C, 10, .3, lambda p: P.mirror(lambda: P.gorget(p + V((0, 0, .04)), k * f, mk, ion))): return True
    return False


def towers(P, s, mk, ion, k, kind):
    """MK II 單塔、MK III 雙塔。塔頂一定要高過機身，正面才看得到"""
    w0 = (.46 if mk == 2 else .50) * k
    for f in (1, .88, .76, .64):
        w = w0 * f; C = []
        for x in np.arange(0 if mk == 2 else .4, 2.7, .13):
            for y in np.arange(-2.2, .15, .13):
                p, nn, m = s.ray((x, y, s.top + 3), (0, 0, -1))
                if p is None or p.z < .7 or p.z > FIT.get(s.sp["id"], {}).get("tz", 9) or nn.z < .25 or m.startswith(LIVE): continue
                B_ = [s.ray((x + i * w * .6, y + j * w * .5, s.top + 3), (0, 0, -1))[0] for i in (-1, 1) for j in (-1, 1)]
                if sum(q is not None and abs(q.z - p.z) < .42 * k for q in B_) < 3: continue      # 底下要有實心的機身撐著，不能站在尖角上
                H = max((1.35 if mk == 2 else 1.75) * k * f, min(2.5 * k, s.hull + (.62 if mk == 2 else .95) * k * f - p.z)); lx = 0 if x < .1 else .13; m_ = M.Translation(p) @ ry(lx) @ rx(.12)
                q = [m_ @ V((i * w * .7, j * w * .6, H * t)) for t in (.25, .5, .75, 1.06) for i in (-1, 0, 1) for j in (-1, 1)]
                if not clear(s, q): continue
                C.append(((abs(x) * .5 if mk == 2 else abs(x - 1.05 * k)) + abs(y + .75) * .45 + H * .25, p, m_, H))
        make = lambda p, m_, H: (P.tower(m_, H, w, mk, ion, kind) if mk == 2 else P.mirror(lambda: P.tower(m_, H, w, mk, ion, kind))) and None
        if first(P, s, C, 14, .25, make): return True
    return False


def skirts(P, s, mk, ion, k):
    """斜裙甲／肩側斜面的大掛板：從外上方找面，側視與前側視都看得到"""
    gx = max((abs(g[0]) for g in s.guns if abs(g[0]) > 1.5), default=2); bpy.context.view_layer.update(); Q = skin(P.obs)
    for d in ((-.8, 0, -.6), (-1, 0, -.15)):
        d = V(d).normalized(); W = V((d.z, 0, -d.x)); v0 = W.dot(V((gx * .95, 0, 1.7)))
        for a, b in ((.74, .66), (.64, .58), (.54, .50), (.44, .42), (.34, .34))[mk == 2:]:
            a, b = a * k, b * k; c = s.flat(d, Y, W, np.arange(-1.3, 1.0, .14), np.arange(v0 - .9, v0 + .9, .12), a, b, want=(-.1, v0), tol=.26, dep=(.04, .16, .26))
            if not c or c[0].x < .9: continue
            m_ = frame(*c); T = np.array([tuple(m_ @ V((i * a, j * b, .1))) for i in (-1, -.5, 0, .5, 1) for j in (-1, -.5, 0, .5, 1)])
            if len(Q) and np.linalg.norm(T[:, None] - Q[None], axis=2).min() < .20: continue
            if trial(P, s, lambda: P.mirror(lambda: P.shield(m_, a, b, mk, ion, 1, False)) and None): return True
    return False


def epaulets(P, s, mk, ion, k):
    """肩頂被武器佔滿的機體：從肩外側伸支架，掛直立的肩甲"""
    for f in (1, .85, .7, .56):
        a, b = np.array((.40, .62) if mk == 2 else (.50, .78)) * k * f; C = []
        for y in np.arange(-1.1, .9, .12):
            for z in np.arange(.9, min(3.4, s.top), .12):
                p, nn, m = s.ray((6, y, z), (-1, 0, 0))
                if p is None or p.x < s.xi * .6 or m.startswith(LIVE): continue
                m_ = frame(p + V((.26, 0, .14 * k)), (1, .22, .22), Z); q = [m_ @ V((i * a, j * b, h)) for i in (-1, -.5, 0, .5, 1) for j in (-1, -.5, 0, .5, 1) for h in (0, .2)]
                if not s.free(q, .05): continue
                C.append((abs(y) * .5 + abs(z - s.hull * .72) * .6 - p.x * .4, p, m_))
        def make(p, m_):
            def g():
                P.rod(p - V((.12, 0, 0)), m_.translation + V((.03, 0, 0)), .11 * k, "mkf", seg=8); P.shield(m_, a, b, mk, ion, 1, False)
                P.push(m_); P.slab([(-a * .5, b * .9), (a * .5, b * .9), (a * .30, b * (1.35 if mk == 2 else 1.7)), (-a * .62, b * (1.7 if mk == 2 else 2.3))], .10, P.trim, o=(0, 0, .08), u=X, v=Y, b=.01, seg=1); P.pop()
            P.mirror(g)
        if first(P, s, C, 12, .25, make): return True
    return False


HALO = dict(kitsune=((0, -1.56, .92), rx(PI / 2), None, .45, -.38), zenith=((0, -1.25, 2.75), rx(-.86) @ rz(PI), 2.30, 1.75, .30))


def halo(P, s, mk, ion, k, dz=0, de=0):
    """背部已經是大扇面的機體（九尾、日冕）：扇面外圈的光環。MK II 單環、MK III 雙環加放射刃"""
    c, r, R0, ri, e = HALO[s.sp["id"]]; e += de; m = M.Translation(c) @ r @ M.Translation((0, 0, dz)); c = m.translation.copy(); R0 = R0 or max(math.hypot(v.co.x, v.co.z - c.z) for v in s.me.vertices if v.co.y < -1.0) + .10; dr = lambda t: (m.to_3x3() @ V((math.cos(t), math.sin(t), 0))).normalized(); nz = (m.to_3x3() @ V((0, 0, 1))).normalized()
    for j in range(mk - 1):
        R = R0 + j * .34; a0, a1 = (e, PI - e) if j == 0 else (e + .48, PI - e - .48); P.arc(R, [(0, -.07), (.15, -.07), (.15, .07), (0, .07)], P.trim, m, a0, a1, seg=44); [P.arc(R, [(.04, z), (.11, z), (.11, z + .03), (.04, z + .03)], ion, m, a0 + .05, a1 - .05, seg=44) for z in (-.10, .07)]
    n = 6 if mk == 2 else 9
    for i in range(n):
        d = dr(e + .10 + (PI - 2 * e - .20) * i / (n - 1)); P.push(frame(c + d * (R0 + .07), d, nz)); P.box((0, 0, 0), (.30, .24, .26), "mkp2" if i % 2 else "mkf", b=.03, seg=1); P.pop()
        if mk == 3 and 0 < i < n - 1: P.fin([c + d * (R0 + .40), c + d * (R0 + .75), c + d * (R0 + 1.15)], [.26, .20, .05], [.05, .04, .015], P.trim, nz, 3)
    for t in (e + .18, PI - e - .18): d = dr(t); P.rod(c + d * ri, c + d * R0, .06, "mkf", seg=8)


def skin(obs):
    """外掛件表面抽樣點"""
    Q = []
    for o in obs:
        m = o.matrix_world; o.data.calc_loop_triangles()
        for t in o.data.loop_triangles:
            a, b, c = (m @ o.data.vertices[v].co for v in t.vertices); n = min(16, max(1, math.ceil(max((a - b).length, (b - c).length, (c - a).length) / .12))); Q += [a * (u / n) + b * (v / n) + c * ((n - u - v) / n) for u in range(n + 1) for v in range(n + 1 - u)]
    return np.array([tuple(q) for q in Q])


def hits(s, obs):
    """落在武器外形裡的點數"""
    P = skin(obs); n = 0
    for (sz, gx, gy, gz), sv in zip(s.sp["slots"], s.space):
        I = np.floor(np.stack([P[:, 0] - gx, P[:, 2] - gy + .05, -(P[:, 1] + gz)], 1) / HV).astype(int) + (50, 60, 120); I = I[((I >= 0) & (I < (100, 140, 200))).all(1)]; n += int(sv[0][tuple(I.T)].sum())
    return n


def trial(P, s, f):
    """蓋了再驗：撞到武器就整件拆掉，讓呼叫的人換小一號"""
    n = len(P.obs); ok = f(); new = P.obs[n:]
    h = 99 if ok is False else hits(s, new)
    if h < 1: return True
    if DBG: print("EXPORT-DBG 撞", h)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    del P.obs[n:]; return False


def build(i, sp, s, mk):
    """回傳一個 Part；座標就是 torso 節點座標"""
    P = Kit("mk"); P.seed = sum(map(ord, i)) + mk; ion = f"ion_mk{mk}"; P.trim = f"mkt{mk}"; kind = KIND.get(i, "stack"); k = (sp["r"] / 2.6) ** .7; fit = FIT.get(i, {}); note = []
    xs = np.arange(.30, max(.75, s.xi) * .95, .10); zs = np.arange(.35, min(2.4, s.top * .8), .12)
    for a, b in ((.62, .66), (.54, .58), (.46, .52), (.38, .46), (.30, .36), (.22, .28))[mk == 2:]:         # 胸側掛甲：放不下就縮小
        c = s.flat((0, -1, 0), X, Z, xs, zs, a * k, b * k, want=(s.xi * .72, .95))
        if c and trial(P, s, lambda: P.mirror(lambda: P.shield(frame(*c), a * k, b * k, mk, ion)) and None): break
    else: note.append("胸")
    for a, b in ((.58, .56), (.48, .50), (.40, .44), (.32, .36), (.24, .28), (.18, .20))[mk == 2:]:         # 後側腰掛甲
        c = s.flat((-1, 0, 0), Y, Z, np.arange(-1.3, .9, .12), np.arange(.35, min(2.2, s.top * .75), .12), a * k, b * k, want=(-.75, .9))
        if fit.get("side") is False: break
        if c:                                                  # 掛在薄裙甲上時，支柱會從內側戳進武器空間，就不放支柱
            m_ = frame(*c); lg = s.free([m_ @ V((x * a * k * .6, y * b * k * .6, z)) for x in (-1, 1) for y in (-1, 1) for z in (-.15, -.30)]); 
            if trial(P, s, lambda: P.mirror(lambda: P.shield(m_, a * k, b * k, mk, ion, 1, lg)) and None): break
    else: note.append("側")
    for a, b in ((.40, .42), (.32, .34), (.24, .26), (.17, .20)):         # 背部散熱
        c = s.flat((0, 1, 0), X, Z, np.arange(a * k + .06, 1.5, .10), np.arange(.35, min(2.4, s.top * .85), .12), a * k, b * k, far=9, want=(.55, 1.0), tol=.3, dep=(0, .16, .32))
        if fit.get("rad") is False: break
        if c and trial(P, s, lambda: P.mirror(lambda: P.rad(frame(*c), a * k, b * k, ion)) and None): break
    else: note.append("背")
    K = k * fit.get("big", 1)
    if not crowns(P, s, mk, ion, K) and not any(fins(P, s, sp, mk, ion, k * q) for q in (1, .85, .72)) and not epaulets(P, s, mk, ion, k): note.append("肩")
    if fit.get("ep") and not epaulets(P, s, mk, ion, k * fit["ep"]): note.append("肩側")
    if not gorgets(P, s, mk, ion, K): note.append("頸")
    if i in HALO:
        if not any(trial(P, s, lambda: halo(P, s, mk, ion, k, *q)) for q in ((0, 0), (.35, 0), (.15, .2), (-.15, .2), (-.3, .1), (-.3, .35), (-.5, .4), (-.6, .6))): note.append("環")
    elif (mk == 2 or fit.get("back") == "flank") and not towers(P, s, mk, ion, K, kind): note.append("塔")
    if mk == 3: rack(P, s, sp, ion, k, fit)
    if not skirts(P, s, mk, ion, k): note.append("裙")
    bad = [v for o in P.obs for v in (o.matrix_world @ q.co for q in o.data.vertices) if not s.free([v], -.02)]
    print("EXPORT-MK", i, mk, "缺", note or "無", "進入武器空間的頂點", len(bad)); return P


def mats(i):
    c = PAINT[i]; [plain(f"mkp{j}", c[j], rough=.32, metal=.3) for j in range(3)]; plain("mkf", "#282b30", rough=.42, metal=.7); plain("mks", "#b4b6ba", rough=.2, metal=1); plain("mkt2", "#c9d3dc", rough=.18, metal=1); plain("mkt3", "#e0a63a", rough=.2, metal=1); plain("ion_mk2", "#6fd8ff", emit=2.6); plain("ion_mk3", "#b04dff", emit=2.8)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; prev = a[0] == "preview"; out = pathlib.Path(a[1]) if prev else None; ids = a[2:] if prev else a[1:]; load_guns()
    for i in ids or HULL:
        try:
            for mk in (2, 3):
                reset(); MATS.clear(); full = dict(SPEC[i], id=i); sp = authored(full); (paints2(i) if i in V2 else paints(*PAINT[i])); T = (Neo if i in V2 else Mech)("torso"); T.id = i; T.seed = sum(map(ord, i)); HULL[i](T, sp); tor = T.finish(); s = Site(tor, sp)
                if i in V2: bpy.data.materials["ion"].name = "ion_body"
                mats(i); P = build(i, sp, s, mk); o = P.finish(); K_ = full.get("k", 1); n = sum(len(p.vertices) - 2 for p in o.data.polygons); sc = bpy.context.scene
                if prev:
                    out.mkdir(parents=True, exist_ok=True); plain("ghost", "#8a8f96", rough=.8)
                    for gx, gy, gz, w, h, f, b in s.guns: G = Part("g"); G.box((gx, gy + (f - b) / 2, gz), (w * 1.3, f + b, h * 1.1), "ghost", b=.05)
                    shot(out / f"{i}{mk}_f.png", dict(sp, h=s.top, r=sp["r"] * .85, legs="biped"), (520, 420), 8); co = sc.camera; d = co.location - V((0, 0, s.top * .5)); co.location = V((-d.x, -d.y, d.z * 1.4)) + V((0, 0, s.top * .5)); co.rotation_euler = (V((0, 0, s.top * .5)) - co.location).to_track_quat("-Z", "Y").to_euler(); sc.render.filepath = str(out / f"{i}{mk}_b.png"); bpy.ops.render.render(write_still=True)
                else:
                    enlarge([o], None, K_); o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER"); o.data.color_attributes.active_color_index = 0; sc.cycles.samples = 24; w = bpy.data.worlds.new("w"); sc.world = w; w.light_settings.distance = .8
                    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type="AO", target="VERTEX_COLORS"); export([o], f"{i}_mk{mk}")
                print("EXPORT-TRI", i, mk, n, "超過 9k" if n > 9000 else "", flush=True)
        except Exception as e:
            import traceback; traceback.print_exc(); print("EXPORT-FAIL", i, repr(e), flush=True)
