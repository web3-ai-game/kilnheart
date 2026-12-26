"""硬表面建模與烘焙工具箱。Blender 座標：X 右、+Y 前、Z 上（匯出後對應遊戲的 -Z 前、Y 上）。
每個零件是一個 Part：先往裡面丟幾何，最後合併成單一物件；材質以名字區分，烘焙成一組貼圖。"""
import bpy, bmesh, math, random, pathlib, numpy as np
from mathutils import Vector as V, Matrix as M

PI = math.pi
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "assets"
BAKE = ROOT / "tools" / "src" / "bake"


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "METAL"
    p.get_devices()
    for d in p.devices:
        d.use = d.type == "METAL"
    sc.cycles.device = "GPU"
    return sc


# ---------- 材質：遮罩全部程序化，之後烘成貼圖 ----------
class Tree:
    def __init__(s, mat):
        mat.use_nodes = True
        s.t = mat.node_tree
        s.t.nodes.clear()

    def n(s, kind, **k):
        o = s.t.nodes.new("ShaderNode" + kind)
        for a, b in k.items():
            setattr(o, a, b)
        return o

    def link(s, v, sock):
        if isinstance(v, bpy.types.NodeSocket):
            s.t.links.new(v, sock)
        else:
            if sock.type == "RGBA" and not hasattr(v, "__len__"): v = (v, v, v, 1)
            elif sock.type == "VECTOR": v = tuple(v)[:3]
            sock.default_value = v

    def math(s, op, a, b=0.0, c=0.0, clamp=False):
        o = s.n("Math", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            s.link(v, o.inputs[i])
        return o.outputs[0]

    def ramp(s, v, lo, hi):   # smoothstep
        o = s.n("MapRange", interpolation_type="SMOOTHSTEP")
        s.link(v, o.inputs["Value"])
        o.inputs["From Min"].default_value, o.inputs["From Max"].default_value = lo, hi
        return o.outputs[0]

    def noise(s, vec, scale, detail=6, rough=.6):
        o = s.n("TexNoise")
        s.t.links.new(vec, o.inputs["Vector"])
        o.inputs["Scale"].default_value, o.inputs["Detail"].default_value, o.inputs["Roughness"].default_value = scale, detail, rough
        return o.outputs[0]

    def mix(s, f, a, b):
        o = s.n("Mix", data_type="RGBA")
        s.link(f, o.inputs[0]); s.link(a, o.inputs[6]); s.link(b, o.inputs[7])
        return o.outputs[2]

    def mul(s, col, f):
        o = s.n("VectorMath", operation="SCALE")
        s.link(col, o.inputs[0]); s.link(f, o.inputs["Scale"])
        return o.outputs[0]


def rgb(h):
    """#rrggbb → 線性 RGBA"""
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return (*[f(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)], 1)


MATS = {}


def material(name, col, kind="paint", rough=.55, metal=0.0, wear=1.0, rust=.5, dust=.35, scale=1.0, bevel=.05, col2=None, floor=None):
    """kind: paint 有掉漆露鋼；metal 裸金屬；rubber/concrete 只有髒污。channels 供 bake() 取用。"""
    mat = bpy.data.materials.new(name)
    t = Tree(mat)
    tc = t.n("TexCoord").outputs["Object"]
    oi = t.n("ObjectInfo").outputs["Random"]
    geo = t.n("NewGeometry")
    bv = t.n("Bevel", samples=8)
    bv.inputs["Radius"].default_value = bevel
    dt = t.n("VectorMath", operation="DOT_PRODUCT")
    t.t.links.new(bv.outputs[0], dt.inputs[0]); t.t.links.new(geo.outputs["Normal"], dt.inputs[1])
    edge = t.math("SUBTRACT", 1.0, dt.outputs["Value"])
    ao = t.n("AmbientOcclusion", samples=8)
    ao.inputs["Distance"].default_value = .45 * scale
    occ = ao.outputs["AO"]
    n1, n2, n3 = t.noise(tc, 1.3 / scale, 5), t.noise(tc, 9 / scale, 8, .7), t.noise(tc, 45 / scale, 4, .7)
    mp = t.n("Mapping"); t.t.links.new(tc, mp.inputs[0]); mp.inputs["Scale"].default_value = (7 / scale, 7 / scale, .55 / scale)
    streak = t.noise(mp.outputs[0], 1.0, 4, .55)
    sep = t.n("SeparateXYZ"); t.t.links.new(geo.outputs["Normal"], sep.inputs[0])
    up = t.ramp(sep.outputs["Z"], .35, .95)
    cav = t.math("SUBTRACT", 1.0, t.ramp(occ, .35, .9))

    c = tuple(col) if not isinstance(col, str) else rgb(col)
    base = c
    if col2:                                   # 雙色塗裝：大塊硬邊分界
        c2 = rgb(col2) if isinstance(col2, str) else col2
        base = t.mix(t.ramp(t.noise(tc, .55 / scale, 2, .4), .50, .515), c, c2)
    var = t.math("ADD", .62, t.math("MULTIPLY", t.math("ADD", n1, t.math("MULTIPLY", n3, .35)), .56))
    base = t.mul(base, var)
    ro = t.math("ADD", rough - .12, t.math("MULTIPLY", n2, .26))
    me = metal

    if kind == "paint":
        # 掉漆集中在稜線，雜訊打碎邊界；外圈留一道淺底漆
        w = t.math("ADD", t.math("MULTIPLY", t.ramp(edge, .006, .085), .46 * wear), t.math("MULTIPLY", n2, .55))
        w = t.math("ADD", w, t.math("MULTIPLY", t.math("SUBTRACT", n3, .5), .28))
        chip, prim = t.ramp(w, .565, .595), t.ramp(w, .50, .53)
        big = t.ramp(t.math("ADD", t.math("MULTIPLY", n1, .6), t.math("MULTIPLY", n2, .45)), .585, .605)
        chip = t.math("MAXIMUM", chip, t.math("MULTIPLY", big, min(1, wear)))
        base = t.mix(prim, base, t.mul(base, 1.55))
        steel = t.mix(n2, (.12, .115, .11, 1), (.25, .24, .225, 1))
        base = t.mix(chip, base, steel)
        ro = t.mix(chip, ro, .42); me = t.math("MULTIPLY", chip, .92)
        ro = t.math("MULTIPLY", ro, 1.0)
    # 鏽：縫隙與垂流
    if rust > 0:
        r = t.math("ADD", t.math("MULTIPLY", cav, .42), t.math("MULTIPLY", t.ramp(streak, .50, .66), .60))
        r = t.math("MULTIPLY", t.ramp(t.math("ADD", r, t.math("MULTIPLY", n2, .5)), .44, .80), rust * 1.5, clamp=True)
        base = t.mix(r, base, t.mix(n3, (.055, .020, .010, 1), (.21, .075, .022, 1)))
        ro = t.mix(r, ro, .92); me = t.math("MULTIPLY", me, t.math("SUBTRACT", 1.0, r))
    # 油污壓在凹處，塵土落在朝上的面
    base = t.mix(t.math("MULTIPLY", cav, .72), base, t.mul(base, .22))
    du = t.math("MULTIPLY", t.math("ADD", t.math("MULTIPLY", up, .8), .18), t.ramp(t.math("ADD", n1, t.math("MULTIPLY", n2, .4)), .48, .85))
    if floor is not None:                      # 靠近地面的泥塵（零件座標的高度）
        ps = t.n("SeparateXYZ"); t.t.links.new(tc, ps.inputs[0])
        du = t.math("MAXIMUM", du, t.math("MULTIPLY", t.math("SUBTRACT", 1.0, t.ramp(ps.outputs["Z"], floor[0], floor[1])), t.ramp(n2, .25, .6)))
    du = t.math("MULTIPLY", du, dust, clamp=True)
    base = t.mix(du, base, (.30, .225, .150, 1)); ro = t.mix(du, ro, .95); me = t.math("MULTIPLY", me, t.math("SUBTRACT", 1.0, du))

    bump = t.n("Bump"); bump.inputs["Strength"].default_value = .35; bump.inputs["Distance"].default_value = .012 * scale
    hgt = t.math("ADD", t.math("MULTIPLY", n3, .35), t.math("MULTIPLY", n2, .4))
    if kind == "paint":
        hgt = t.math("SUBTRACT", hgt, t.math("MULTIPLY", chip, .8))
    t.link(hgt, bump.inputs["Height"]); t.t.links.new(bv.outputs[0], bump.inputs["Normal"])

    # 物理材質供預覽與法線烘焙；emission 供烘色
    cov = t.math("SUBTRACT", 1.0, du)                    # 還看得到漆的比例，換塗裝用
    if rust > 0: cov = t.math("MULTIPLY", cov, t.math("SUBTRACT", 1.0, r))
    if kind == "paint": cov = t.math("MULTIPLY", cov, t.math("SUBTRACT", 1.0, chip))
    p = t.n("BsdfPrincipled"); out = t.n("OutputMaterial"); em = t.n("Emission")
    t.link(base, p.inputs["Base Color"]); t.link(ro, p.inputs["Roughness"]); t.link(me, p.inputs["Metallic"]); t.t.links.new(bump.outputs[0], p.inputs["Normal"])
    t.t.links.new(p.outputs[0], out.inputs[0])
    mat["_"] = 1
    MATS[name] = dict(mat=mat, t=t, p=p, em=em, out=out, base=base, ro=ro, me=me, ao=occ, cov=cov)
    return mat


def plain(name, col, emit=0.0, rough=.3, metal=0.0):
    """不進貼圖的材質：陣營色、發光件、玻璃。遊戲端依名字接手。"""
    mat = bpy.data.materials.new(name)
    t = Tree(mat); p = t.n("BsdfPrincipled"); out = t.n("OutputMaterial")
    c = rgb(col)
    p.inputs["Base Color"].default_value = c; p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    p.inputs["Emission Color"].default_value = c; p.inputs["Emission Strength"].default_value = emit
    t.t.links.new(p.outputs[0], out.inputs[0])
    return mat


# ---------- 幾何 ----------
class Part:
    def __init__(s, name):
        s.name, s.obs, s.stack = name, [], [M.Identity(4)]

    def push(s, m): s.stack.append(s.stack[-1] @ m)
    def pop(s): s.stack.pop()

    def add(s, bm, mat, smooth=35):
        me = bpy.data.meshes.new(s.name)
        bm.transform(s.stack[-1])
        if s.stack[-1].determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
        bm.to_mesh(me); bm.free()
        me.materials.append(bpy.data.materials[mat])
        for f in me.polygons:
            f.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(smooth))
        o = bpy.data.objects.new(s.name, me)
        bpy.context.collection.objects.link(o)
        s.obs.append(o)
        return o

    def bevel(s, bm, b, seg=2, ang=28):
        if b > 0:
            es = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(ang)]
            bmesh.ops.bevel(bm, geom=es, offset=b, segments=seg, profile=.65, affect="EDGES", clamp_overlap=True)

    def box(s, c, d, mat, b=.02, tx=1, ty=1, sy=0, rot=(0, 0, 0), seg=2):
        """tx/ty 頂面縮放、sy 頂面前移"""
        bm = bmesh.new()
        x, y, z = (v / 2 for v in d)
        lo = [bm.verts.new((i * x, j * y, -z)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        hi = [bm.verts.new((i * x * tx, j * y * ty + sy, z)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        bm.faces.new(lo[::-1]); bm.faces.new(hi)
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
        s.bevel(bm, min(b, *(v * .8 for v in (x, y, z))), seg)
        bm.transform(M.Translation(c) @ M.Rotation(rot[2], 4, "Z") @ M.Rotation(rot[1], 4, "Y") @ M.Rotation(rot[0], 4, "X"))
        return s.add(bm, mat)

    def slab(s, pts, thick, mat, o=(0, 0, 0), u=(0, 1, 0), v=(0, 0, 1), b=.018, holes=(), seg=2):
        """二維多邊形擠出成板。u/v 是平面軸，厚度往 u×v 兩側平分"""
        bm = bmesh.new(); o, u, v = V(o), V(u).normalized(), V(v).normalized(); n = u.cross(v).normalized()
        a = [bm.verts.new(o + u * p[0] + v * p[1] - n * thick / 2) for p in pts]
        f = bm.faces.new(a)
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, verts=[g for g in ex["geom"] if isinstance(g, bmesh.types.BMVert)], vec=n * thick)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s.bevel(bm, min(b, thick * .42), seg)
        return s.add(bm, mat)

    def lathe(s, prof, mat, m=None, seg=24, a0=0, a1=2 * PI, smooth=35):
        """prof=[(r,z)...] 繞 Z；全圈會自動縫合"""
        bm = bmesh.new(); full = abs(a1 - a0 - 2 * PI) < 1e-4; k = seg if full else seg + 1
        ring = []
        for r, z in prof:
            if r < 1e-5:
                vv = bm.verts.new((0, 0, z)); ring.append([vv] * k)
            else:
                ring.append([bm.verts.new((math.cos(a0 + (a1 - a0) * i / seg) * r, math.sin(a0 + (a1 - a0) * i / seg) * r, z)) for i in range(k)])
        for a, b in zip(ring, ring[1:]):
            for i in range(seg):
                j = (i + 1) % k
                q = []
                for vv in (a[i], a[j], b[j], b[i]):
                    if vv not in q: q.append(vv)
                if len(q) > 2: bm.faces.new(q)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if m: bm.transform(m)
        return s.add(bm, mat, smooth)

    def rod(s, a, b, r, mat, r1=None, seg=16, bev=.015, cap=True):
        """a→b 的圓桿，帶倒角"""
        a, b = V(a), V(b); d = b - a; L = d.length; r1 = r if r1 is None else r1; bev = min(bev, r * .4, r1 * .4, L * .3)
        m = M.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        return s.lathe([(0, 0), (r - bev, 0), (r, bev), (r1, L - bev), (r1 - bev, L), (0, L)], mat, m, seg)

    def tube(s, a, b, r, ri, mat, seg=16, depth=None, r1=None):
        """末端中空的管（砲口、排氣）"""
        a, b = V(a), V(b); d = b - a; L = d.length; dp = depth or min(L * .8, ri * 4); r1 = r1 or r; c = min(.012, (r1 - ri) * .4)
        m = M.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        return s.lathe([(0, 0), (r, 0), (r1, L - c), (r1 - c, L), (ri + c, L), (ri, L - c), (ri * .96, L - dp), (0, L - dp)], mat, m, seg)

    def pipe(s, pts, r, mat, seg=8, sub=6):
        """穿過各點的軟管（Catmull-Rom）"""
        P = [V(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; path = []
        for i in range(1, len(P) - 2):
            for k in range(sub):
                t = k / sub; a, b, c, d = P[i - 1:i + 3]
                path.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        path.append(P[-2]); bm = bmesh.new(); rings = []; ref = V((.3, .2, .93))
        for i, p in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); x = d.cross(ref).normalized(); y = d.cross(x)
            rings.append([bm.verts.new(p + (x * math.cos(2 * PI * k / seg) + y * math.sin(2 * PI * k / seg)) * r) for k in range(seg)])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        bm.faces.new(rings[0]); bm.faces.new(rings[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return s.add(bm, mat, 60)

    def bolt(s, p, n, r, mat, seg=6):
        mat = "bolt"                                 # 螺栓數量上千，不佔貼圖空間
        if mat not in bpy.data.materials: plain("bolt", "#6f6a62", rough=.42, metal=1)
        p, n = V(p), V(n).normalized(); m = M.Translation(p) @ n.to_track_quat("Z", "Y").to_matrix().to_4x4()
        return s.lathe([(r, 0), (r, r * .55), (r * .72, r * .75), (0, r * .75)], mat, m, seg, smooth=30)

    def bolts(s, c, axis, R, n, r, mat, off=0.0):
        """圓周螺栓"""
        c, q = V(c), V(axis).normalized().to_track_quat("Z", "Y")
        for i in range(n):
            a = off + 2 * PI * i / n
            s.bolt(c + q @ V((math.cos(a) * R, math.sin(a) * R, 0)), axis, r, mat)

    def loft(s, secs, mat, b=.02, plates=None):
        """secs=[(y, zb, zl, zh, zt, wb, wm, wt)...] 由後往前的八角截面；plates 會在每面貼分割裝甲"""
        bm = bmesh.new(); R = []
        for y, zb, zl, zh, zt, wb, wm, wt in secs:
            R.append([bm.verts.new(p) for p in ((wb, y, zb), (wm, y, zl), (wm, y, zh), (wt, y, zt), (-wt, y, zt), (-wm, y, zh), (-wm, y, zl), (-wb, y, zb))])
        for a, c in zip(R, R[1:]):
            for k in range(8):
                bm.faces.new((a[k], a[(k + 1) % 8], c[(k + 1) % 8], c[k]))
        bm.faces.new(R[0]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        quads = [([v.co.copy() for v in f.verts], f.normal.copy()) for f in bm.faces if len(f.verts) == 4]
        s.bevel(bm, b); ob = s.add(bm, mat)
        if plates:
            s.plates(quads, **plates)
        return ob

    def plates(s, quads, mat, seed=1, size=.55, gap=.016, th=.022, skip=0.0, bolt=None, min_area=.06):
        """把大面隨機切成裝甲板，板縫就是分割線"""
        rnd = random.Random(seed)
        for q, n in quads:
            a = ((q[1] - q[0]).cross(q[2] - q[0]).length + (q[2] - q[0]).cross(q[3] - q[0]).length) / 2
            if a < min_area: continue
            P = lambda u, v: q[0].lerp(q[1], u).lerp(q[3].lerp(q[2], u), v); cells = [(0, 0, 1, 1)]; done = []
            LU, LV = (q[1] - q[0]).length, (q[3] - q[0]).length
            while cells:
                u0, v0, u1, v1 = cells.pop(); lu, lv = (u1 - u0) * LU, (v1 - v0) * LV
                if max(lu, lv) > size * rnd.uniform(.9, 1.7):
                    c = rnd.uniform(.35, .65)
                    if lu > lv: m = u0 + (u1 - u0) * c; cells += [(u0, v0, m, v1), (m, v0, u1, v1)]
                    else: m = v0 + (v1 - v0) * c; cells += [(u0, v0, u1, m), (u0, m, u1, v1)]
                else: done.append((u0, v0, u1, v1))
            for u0, v0, u1, v1 in done:
                if rnd.random() < skip: continue
                gu, gv = gap / LU, gap / LV
                if u1 - u0 < gu * 4 or v1 - v0 < gv * 4: continue
                h = th * rnd.choice((.7, 1, 1, 1.5)); c = min(h * .7, .014); cu, cv = c / LU, c / LV; bm = bmesh.new(); r = []
                for e, (du, dv) in ((-.004, (gu, gv)), (h - c, (gu, gv)), (h, (gu + cu, gv + cv))):
                    r.append([bm.verts.new(P(u, v) + n * e) for u, v in ((u0 + du, v0 + dv), (u1 - du, v0 + dv), (u1 - du, v1 - dv), (u0 + du, v1 - dv))])
                for a_, b_ in zip(r, r[1:]):
                    for k in range(4): bm.faces.new((a_[k], a_[(k + 1) % 4], b_[(k + 1) % 4], b_[k]))
                top = bm.faces.new(r[2]); bm.normal_update()
                if top.normal.dot(n) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
                s.add(bm, mat, 25)
                if bolt and (u1 - u0) * LU > .22 and (v1 - v0) * LV > .22 and rnd.random() < .75:
                    iu, iv = .05 / LU, .05 / LV
                    for u, v in ((u0 + iu, v0 + iv), (u1 - iu, v0 + iv), (u1 - iu, v1 - iv), (u0 + iu, v1 - iv)):
                        s.bolt(P(u, v) + n * h, n, .014, bolt)

    def grille(s, c, w, h, n, mat, frame, nrm=(0, -1, 0), up=(0, 0, 1), depth=.05):
        """百葉散熱口"""
        nrm, up = V(nrm).normalized(), V(up).normalized(); x = up.cross(nrm).normalized(); up = nrm.cross(x)
        m = M((x, up, nrm)).transposed().to_4x4(); m.translation = V(c); s.push(m)
        s.box((0, 0, -depth * .45), (w, h, depth * .1), "dark", b=0)
        t = .035
        for q in ((0, h / 2, w + t * 2, t), (0, -h / 2, w + t * 2, t), (w / 2, 0, t, h), (-w / 2, 0, t, h)):
            s.box((q[0], q[1], 0), (q[2], q[3], depth), frame, b=.008)
        for i in range(n):
            s.box((0, -h / 2 + h * (i + .5) / n, 0), (w, h / n * .75, .010), mat, b=.003, rot=(.75, 0, 0), seg=1)
        s.pop()

    def text(s, body, c, size, mat, n=(1, 0, 0), up=(0, 0, 1), th=.0015):
        cu = bpy.data.curves.new("t", "FONT"); cu.body = body; cu.size = size; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.resolution_u = 2; cu.extrude = 0
        o = bpy.data.objects.new("t", cu); bpy.context.collection.objects.link(o)
        dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new(); me = o.evaluated_get(dg).to_mesh(); bm.from_mesh(me); bpy.data.objects.remove(o)
        n, up = V(n).normalized(), V(up).normalized(); x = up.cross(n).normalized(); m = M((x, n.cross(x), n)).transposed().to_4x4(); m.translation = V(c) + n * th; bm.transform(m)
        return s.add(bm, mat)

    def mirror(s, fn):
        fn()
        s.push(M.Scale(-1, 4, (1, 0, 0))); fn(); s.pop()

    def finish(s):
        bpy.ops.object.select_all(action="DESELECT")
        for o in s.obs: o.select_set(True)
        bpy.context.view_layer.objects.active = s.obs[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.name = o.data.name = s.name
        md = o.modifiers.new("w", "WEIGHTED_NORMAL"); md.keep_sharp = True; md.weight = 60
        bpy.ops.object.modifier_apply(modifier="w")
        s.ob = o
        return o


# ---------- UV、烘焙、匯出 ----------
def unwrap(obs, margin=.0016, angle=60):
    """只展開有貼圖的面；plain 材質的面收成一點，不佔空間也不會被烘到"""
    for o in obs:
        if not o.data.uv_layers: o.data.uv_layers.new(name="UVMap")
        ok = [m.name in MATS for m in o.data.materials]
        for f in o.data.polygons: f.select = ok[f.material_index]
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0, area_weight=0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, margin_method="FRACTION", rotate=True, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in obs:
        uv = o.data.uv_layers.active.data; ok = [m.name in MATS for m in o.data.materials]
        for f in o.data.polygons:
            if not ok[f.material_index]:
                for li in f.loop_indices: uv[li].uv = (0, 0)
    a = sum(abs(sum((uv[f.loop_indices[i]].uv.x * uv[f.loop_indices[(i + 1) % f.loop_total]].uv.y - uv[f.loop_indices[(i + 1) % f.loop_total]].uv.x * uv[f.loop_indices[i]].uv.y) for i in range(f.loop_total))) / 2 for o in obs for uv in [o.data.uv_layers.active.data] for f in o.data.polygons)
    print(f"EXPORT-UV 使用率 {a:.0%}")


def bake(obs, name, res=2048, samples=24, mask=None):
    """烘出 {name}_c 基色、{name}_m (R=AO G=粗糙 B=金屬)、{name}_n 法線，存 npy"""
    sc = bpy.context.scene; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    sc.render.bake.margin = max(4, res // 256); sc.render.bake.use_clear = True
    for i, o in enumerate(obs): o.location = (i * 40, 0, 0)     # 拉開，AO 不互相遮
    img = bpy.data.images.new(name, res, res, float_buffer=True); img.colorspace_settings.name = "Non-Color"
    used = {m.name for o in obs for m in o.data.materials}
    for n in used:
        t = bpy.data.materials[n].node_tree; nd = t.nodes.new("ShaderNodeTexImage"); nd.image = img; t.nodes.active = nd
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]

    def run(kind, ch=None):
        for n in used & set(MATS):
            k = MATS[n]; t = k["t"].t
            if ch:
                v = k[ch]
                for l in list(k["em"].inputs[0].links): t.links.remove(l)
                if isinstance(v, bpy.types.NodeSocket): t.links.new(v, k["em"].inputs[0])
                else: k["em"].inputs[0].default_value = tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)
                t.links.new(k["em"].outputs[0], k["out"].inputs[0])
            else: t.links.new(k["p"].outputs[0], k["out"].inputs[0])
        bpy.ops.object.bake(type=kind, normal_space="TANGENT") if kind == "NORMAL" else bpy.ops.object.bake(type=kind)
        a = np.empty(res * res * 4, np.float32); img.pixels.foreach_get(a)
        return a.reshape(res, res, 4)[::-1, :, :3].copy()

    col = np.clip(run("EMIT", "base"), 0, 1)
    ro, me, ao = (run("EMIT", c)[..., 0] for c in ("ro", "me", "ao"))
    nor = run("NORMAL")
    srgb = np.where(col <= .0031308, col * 12.92, 1.055 * np.power(np.maximum(col, 1e-6), 1 / 2.4) - .055)
    raw = {"c": srgb, "m": np.stack([np.clip(ao, 0, 1), np.clip(ro, .05, 1), np.clip(me, 0, 1)], -1), "n": nor}
    if mask:                                             # {材質名: 0|1|2}，主色／副色／點綴三通道
        for n in used & set(MATS): MATS[n]["id"] = MATS[n]["t"].mul(tuple(float(i == mask[n]) for i in range(3)) + (1,), MATS[n]["cov"]) if n in mask else (0, 0, 0, 1)
        raw["p"] = run("EMIT", "id")
        for n in used & set(MATS): MATS[n]["t"].t.links.new(MATS[n]["p"].outputs[0], MATS[n]["out"].inputs[0])      # 接回物理材質，後面還要拍縮圖
    BAKE.mkdir(parents=True, exist_ok=True)              # Blender 內建 Python 沒有 PIL，交給 tools/pack.py 壓成 webp
    for k, a in raw.items():
        np.save(BAKE / f"{name}_{k}.npy", (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    for o in obs: o.location = (0, 0, 0)


def export(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    OUT.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{name}.glb"), use_selection=True, export_format="GLB", export_yup=True, export_apply=True,
                              export_materials="VIEWPORT", export_animations=False, export_tangents=False)
    n = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
    print(f"EXPORT {name} 三角面 {n} 檔 {(OUT / f'{name}.glb').stat().st_size // 1024} KB")


def preview(path, eye, at, fov=40, res=(1400, 1000), hdr=None, samples=48, strength=1.0):
    sc = bpy.context.scene
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    if hdr:
        e = w.node_tree.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(str(hdr)); bg = w.node_tree.nodes["Background"]
        w.node_tree.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = strength
    s = bpy.data.lights.new("s", "SUN"); s.energy = 3.2; s.angle = .02; s.color = (1, .86, .68); so = bpy.data.objects.new("s", s); so.rotation_euler = (.95, .1, .75); sc.collection.objects.link(so)
    c = bpy.data.cameras.new("c"); c.angle = math.radians(fov); co = bpy.data.objects.new("c", c); co.location = eye
    co.rotation_euler = (V(at) - V(eye)).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(co); sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.filepath = str(path); bpy.ops.render.render(write_still=True)


# ================= V2：平滑曲面裝甲（只新增，上面的舊工具不動） =================
def coat(name, col, rough=.30, metal=.30, wear=.22, grime=.5, tone=.10, bevel=.018, scale=1.0, dust=0.0, floor=None, sheen=0.0):
    """陶瓷複合裝甲：每片板子深淺略有差異，只有稜線磨亮一條細邊，縫隙有積碳，不生鏽不掉漆"""
    mat = bpy.data.materials.new(name); t = Tree(mat); tc = t.n("TexCoord").outputs["Object"]; geo = t.n("NewGeometry")
    bv = t.n("Bevel", samples=8); bv.inputs["Radius"].default_value = bevel; dt = t.n("VectorMath", operation="DOT_PRODUCT"); t.t.links.new(bv.outputs[0], dt.inputs[0]); t.t.links.new(geo.outputs["Normal"], dt.inputs[1]); edge = t.math("SUBTRACT", 1.0, dt.outputs["Value"])
    ao = t.n("AmbientOcclusion", samples=8); ao.inputs["Distance"].default_value = .40 * scale; occ = ao.outputs["AO"]; cav = t.math("SUBTRACT", 1.0, t.ramp(occ, .30, .85)); isl = geo.outputs["Random Per Island"]
    n1, n2, n3 = t.noise(tc, .9 / scale, 4), t.noise(tc, 7 / scale, 6, .65), t.noise(tc, 60 / scale, 3, .7); mp = t.n("Mapping"); t.t.links.new(tc, mp.inputs[0]); mp.inputs["Scale"].default_value = (9 / scale, 9 / scale, .5 / scale); streak = t.noise(mp.outputs[0], 1.0, 4, .55)
    c = rgb(col) if isinstance(col, str) else tuple(col); k = t.math("ADD", 1 - tone, t.math("MULTIPLY", isl, tone * 2)); k = t.math("MULTIPLY", k, t.math("ADD", .84, t.math("MULTIPLY", n1, .32))); base = t.mul(c, k)
    if sheen: base = t.mix(t.math("MULTIPLY", t.ramp(n1, .35, .7), sheen), base, t.mul((c[2], c[0], c[1], 1), 1.1))
    w = t.ramp(t.math("ADD", t.math("MULTIPLY", t.ramp(edge, .01, .12), .5 + wear * .5), t.math("MULTIPLY", n2, .38)), .62, .70); w = t.math("MULTIPLY", w, min(1, wear * 3)); base = t.mix(w, base, (.42, .42, .43, 1))
    g = t.math("MULTIPLY", t.math("ADD", t.math("MULTIPLY", cav, .8), t.math("MULTIPLY", t.ramp(streak, .56, .74), .22)), grime, clamp=True); base = t.mix(g, base, t.mul(base, .28))
    ro = t.math("ADD", rough - .07, t.math("ADD", t.math("MULTIPLY", n2, .10), t.math("MULTIPLY", t.ramp(streak, .5, .75), .09))); ro = t.mix(g, ro, min(.8, rough + .3)); me = t.mix(w, metal, .95); du = 0.0
    if floor is not None:
        ps = t.n("SeparateXYZ"); t.t.links.new(tc, ps.inputs[0]); du = t.math("MULTIPLY", t.math("MULTIPLY", t.math("SUBTRACT", 1.0, t.ramp(ps.outputs["Z"], floor[0], floor[1])), t.ramp(n2, .3, .65)), dust, clamp=True); base = t.mix(du, base, (.20, .165, .125, 1)); ro = t.mix(du, ro, .85); me = t.math("MULTIPLY", me, t.math("SUBTRACT", 1.0, du))
    bump = t.n("Bump"); bump.inputs["Strength"].default_value = .12; bump.inputs["Distance"].default_value = .006 * scale; t.link(t.math("ADD", t.math("MULTIPLY", n3, .3), t.math("MULTIPLY", n2, .25)), bump.inputs["Height"]); t.t.links.new(bv.outputs[0], bump.inputs["Normal"])
    cov = t.math("MULTIPLY", t.math("SUBTRACT", 1.0, w), t.math("SUBTRACT", 1.0, du)); p = t.n("BsdfPrincipled"); out = t.n("OutputMaterial"); em = t.n("Emission")
    t.link(base, p.inputs["Base Color"]); t.link(ro, p.inputs["Roughness"]); t.link(me, p.inputs["Metallic"]); t.t.links.new(bump.outputs[0], p.inputs["Normal"]); t.t.links.new(p.outputs[0], out.inputs[0]); mat["_"] = 1
    MATS[name] = dict(mat=mat, t=t, p=p, em=em, out=out, base=base, ro=ro, me=me, ao=occ, cov=cov); return mat


def _pchip(x, y):
    """單調三次插值的斜率：曲面不會在截面之間鼓出去"""
    h = np.diff(x); d = np.diff(y, axis=0) / h[:, None]; m = np.zeros_like(y); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        a, b = d[i - 1], d[i]; w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; ok = a * b > 0; m[i][ok] = (w1 + w2) / (w1 / a[ok] + w2 / b[ok])
    return m


class Surf:
    """超橢圓截面沿 Y 放樣。secs=[(y, 中心z, 半寬, 上高, 下高, 方度)…]；u 是角度（0 右、90 上、270 下），v 是 0~1 的長度"""
    def __init__(s, secs, xc=None):
        a = np.array([tuple(q) + (2.4,) * (6 - len(q)) for q in secs], float); a[:, 2:5] = np.maximum(a[:, 2:5], .004); a = np.column_stack([a, xc if xc is not None else np.zeros(len(a))]); d = [0.0]
        for p, q in zip(a, a[1:]): d.append(d[-1] + math.sqrt((q[0] - p[0]) ** 2 + ((q[2] - p[2]) ** 2 + (q[3] - p[3]) ** 2) * .5 + 1e-6))
        s.t = np.array(d) / d[-1]; s.a = a; s.m = _pchip(s.t, a); s.memo = {}

    def sec(s, v):
        v = min(1.0, max(0.0, v)); k = round(v, 5)
        if k in s.memo: return s.memo[k]
        i = min(len(s.t) - 2, max(0, int(np.searchsorted(s.t, v, side="right")) - 1)); h = s.t[i + 1] - s.t[i]; q = (v - s.t[i]) / h; q2, q3 = q * q, q * q * q
        r = s.memo[k] = tuple((2 * q3 - 3 * q2 + 1) * s.a[i] + (q3 - 2 * q2 + q) * h * s.m[i] + (3 * q2 - 2 * q3) * s.a[i + 1] + (q3 - q2) * h * s.m[i + 1]); return r

    def p(s, u, v):
        y, zc, w, up, dn, e, xc = s.sec(v); c, n = math.cos(math.radians(u)), math.sin(math.radians(u)); r = (abs(c) ** e + abs(n) ** e) ** (-1 / e); return V((xc + w * r * c, y, zc + (up if n > 0 else dn) * r * n))

    def n(s, u, v):
        v = min(.996, max(.004, v)); return (s.p(u, v + .003) - s.p(u, v - .003)).cross(s.p(u + .8, v) - s.p(u - .8, v)).normalized()

    def vy(s, y):
        """某個 y 對應的 v"""
        lo, hi = 0.0, 1.0; up = s.a[-1][0] > s.a[0][0]
        for _ in range(24): m = (lo + hi) / 2; lo, hi = (m, hi) if (s.sec(m)[0] < y) == up else (lo, m)
        return (lo + hi) / 2


def _shrink(P, d):
    """二維多邊形向內縮 d（逆時針）"""
    out = []; k = len(P)
    for i in range(k):
        a, b, c = P[i - 1], P[i], P[(i + 1) % k]; e, f = (b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1]); le, lf = math.hypot(*e) or 1e-9, math.hypot(*f) or 1e-9; n1, n2 = (-e[1] / le, e[0] / le), (-f[1] / lf, f[0] / lf)
        k_ = max(.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); out.append((b[0] + (n1[0] + n2[0]) / k_ * d, b[1] + (n1[1] + n2[1]) / k_ * d))
    return out


def _round(P, r, seg=3):
    if r <= 0: return P
    out = []; k = len(P)
    for i in range(k):
        a, b, c = P[i - 1], P[i], P[(i + 1) % k]; la, lc = math.dist(a, b), math.dist(b, c); q = min(r, la * .42, lc * .42); s, e = tuple(b[j] + (a[j] - b[j]) / la * q for j in (0, 1)), tuple(b[j] + (c[j] - b[j]) / lc * q for j in (0, 1))
        for j in range(seg + 1): t = j / seg; out.append(tuple((1 - t) ** 2 * s[m] + 2 * t * (1 - t) * b[m] + t * t * e[m] for m in (0, 1)))
    return out


def _area(P): return sum(P[i - 1][0] * P[i][1] - P[i][0] * P[i - 1][1] for i in range(len(P))) / 2


class Sleek:
    """V2 零件的幾何工具，混進 Part 使用"""
    def _tile(s, P, fn, mat, th, gap, r, c, deep, cu=(), cv=(), flip=False):
        """二維輪廓 → 帶雙段倒角的厚板；cu/cv 是細分線，fn 把 (a, b, 高度) 對到空間"""
        if _area(P) < 0: P = P[::-1]
        P = _shrink(P, gap / 2)
        if _area(P) < .0006: return
        P = _round(P, r); c = min(c, th * .8); rings = [(P, -deep), (P, th - c), (_shrink(P, c * .3), th - c * .3), (_shrink(P, c), th)]
        if _area(rings[-1][0]) < _area(P) * .15: rings = [(P, -deep), (P, th)]
        bm = bmesh.new(); R = [[bm.verts.new((*q, z)) for q in L] for L, z in rings]; k = len(P)
        for a, b in zip(R, R[1:]):
            for i in range(k): bm.faces.new((a[i], a[(i + 1) % k], b[(i + 1) % k], b[i]))
        bm.faces.new(R[-1])
        for ax, L in ((0, cu), (1, cv)):
            for x in L: n = V((1, 0, 0)) if ax == 0 else V((0, 1, 0)); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * x, plane_no=n, dist=1e-5)
        for v in bm.verts: v.co = fn(*v.co)
        if flip: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        s.add(bm, mat, 50)

    def plate(s, S, uv, mat, th=.07, lift=0.0, gap=.024, r=.05, c=.022, deep=.03, flat=False):
        """貼著曲面 S 的裝甲片，輪廓用 (u, v) 多邊形"""
        uc, vc = sum(p[0] for p in uv) / len(uv), sum(p[1] for p in uv) / len(uv); vc = min(.985, max(.015, vc)); su, sv = max(1e-4, (S.p(uc + 2, vc) - S.p(uc - 2, vc)).length / 4), max(1e-3, (S.p(uc, vc + .01) - S.p(uc, vc - .01)).length / .02)
        P = [((u - uc) * su, (v - vc) * sv) for u, v in uv]; u0, u1, v0, v1 = min(p[0] for p in uv), max(p[0] for p in uv), min(p[1] for p in uv), max(p[1] for p in uv)
        def turn(L): return sum(math.degrees(a.angle(b, 0)) for a, b in zip(L, L[1:]))
        nu = 1 if flat else min(14, max(1, round(turn([S.n(u0 + (u1 - u0) * i / 8, vc) for i in range(9)]) / 11))); nv = 1 if flat else min(12, max(1, round(turn([S.n(uc, v0 + (v1 - v0) * i / 8) for i in range(9)]) / 9)))
        s._tile(P, lambda a, b, z: S.p(uc + a / su, vc + b / sv) + S.n(uc + a / su, vc + b / sv) * (z + lift), mat, th, gap, r, c, deep, [((u0 + (u1 - u0) * i / nu) - uc) * su for i in range(1, nu)], [((v0 + (v1 - v0) * i / nv) - vc) * sv for i in range(1, nv)], True)

    def clad(s, S, rows, mats="skin", chev=0.0, th=.07, lift=0.0, gap=.024, r=.05, c=.022, skip=(), flat=False, both=True, detail=.75):
        """整圈分件。rows=[(v0, v1, 右半邊的角度切點)…]，左右對稱；第一或最後一個切點不在 ±90 時中線自動併成一片。
        chev 讓橫縫往兩側後掠。mats 可以是函式 (列, 欄, 'r'|'t'|'b') → 材質或 None"""
        f = lambda u: chev * (abs((u - 90 + 180) % 360 - 180) / 180 - .25); cl = lambda v: min(1.0, max(0.0, v)); m_ = mats if callable(mats) else (lambda i, j, k: mats)
        for i, (v0, v1, cut) in enumerate(rows):
            Q = [(a, b, j, "r") for j, (a, b) in enumerate(zip(cut, cut[1:]))]
            if cut[-1] < 89: Q.append((cut[-1], 180 - cut[-1], len(cut) - 1, "t"))
            if cut[0] > -89: Q.append((180 - cut[0], 360 + cut[0], 0, "b"))
            for a, b, j, k in Q:
                mt = m_(i, j, k)
                if mt is None or (i, j, k) in skip: continue
                pts = [(a, cl(v0 + f(a))), (b, cl(v0 + f(b))), (b, cl(v1 + f(b))), (a, cl(v1 + f(a)))]
                if k != "r": e = (a + b) / 2; pts = [pts[0], (e, cl(v0 + f(e))), pts[1], pts[2], (e, cl(v1 + f(e))), pts[3]] if chev else pts
                s.plate(S, pts, mt, th, lift, gap, r, c, flat=flat); kind = s.rnd().random() if s.rnd().random() < detail and not flat and mt != "glass" else 1
                if kind < 1: s.trimming(S, pts, mt, th + lift, kind, k)
                if k == "r" and both:
                    m2 = [(180 - u, v) for u, v in pts]; s.plate(S, m2[::-1], mt, th, lift, gap, r, c, flat=flat)
                    if kind < 1: s.trimming(S, m2, mt, th + lift, kind, k)

    def rnd(s):
        if not hasattr(s, "_rnd"): s._rnd = random.Random(getattr(s, "seed", 1))
        return s._rnd

    def trimming(s, S, pts, mat, h, kind, k):
        """板面次級細節：疊層小甲、百葉槽、嵌入螺絲、檢修蓋、識別條"""
        if len(pts) == 6: pts = [pts[0], pts[2], pts[3], pts[5]]
        Q = lambda a, b: tuple((pts[0][i] * (1 - a) + pts[1][i] * a) * (1 - b) + (pts[3][i] * (1 - a) + pts[2][i] * a) * b for i in (0, 1)); C = Q(.5, .5); p = lambda a, b: S.p(*Q(a, b)); w, l = (p(1, .5) - p(0, .5)).length, (p(.5, 1) - p(.5, 0)).length
        if min(w, l) < .15: return
        rect = lambda a0, b0, a1, b1: [Q(a0, b0), Q(a1, b0), Q(a1, b1), Q(a0, b1)]; t = min(.02, .06 * min(w, l)); mx, my = .055 / w, .055 / l
        if kind < .42 and min(w, l) > .22:                       # 疊層甲：四周留一圈台階，切掉一角
            a, b = mx * 1.3, my * 1.3; q = [Q(a, b), Q(1 - a, b), Q(1 - a, 1 - b * 3.2), Q(1 - a * 3.2, 1 - b), Q(a, 1 - b)]; s.plate(S, q, mat, t, h, .0, .02, .008, .01); s.fast(S, [Q(a * 1.9, b * 1.9), Q(1 - a * 1.9, b * 1.9), Q(a * 1.9, 1 - b * 1.9)], h + t)
        elif kind < .62:                                         # 百葉槽
            n = 4; a0, a1 = (.30, .70) if w < l else (.18, .46); [s.plate(S, rect(a0, .22 + i * .075, a1, .22 + i * .075 + .042), "dark", .006, h, 0, .008, .002, .004) for i in range(n)]; s.fast(S, [Q(mx, 1 - my), Q(1 - mx, 1 - my)], h)
        elif kind < .82:                                         # 檢修蓋 + 識別條
            s.plate(S, rect(.56, .54, 1 - mx * 1.6, 1 - my * 1.6), "trim" if mat != "trim" else "frame", .014, h, 0, .02, .006, .006); s.plate(S, rect(mx * 1.6, .12, mx * 1.6 + .05 / w, .12 + .16 / l), "mark", .004, h, 0, 0, .001, .003); s.plate(S, rect(mx * 1.6 + .075 / w, .12, mx * 1.6 + .095 / w, .12 + .16 / l), "mark", .004, h, 0, 0, .001, .003); s.fast(S, [Q(mx, my), Q(1 - mx, my), Q(mx, 1 - my)], h)
        else: s.fast(S, [Q(a, b) for a in (mx, 1 - mx) for b in (my, 1 - my)], h)

    def fast(s, S, L, h, r=.016):
        for u, v in L: s.bolt(S.p(u, v) + S.n(u, v) * (h - .004), S.n(u, v), r, "steel")

    def louver(s, S, u, v, w, h, n=5, lift=.03, mir=True):
        """嵌在曲面上的散熱口"""
        for q in (u, 180 - u) if mir else (u,):
            nn = S.n(q, v); d = (S.p(q, min(1, v + .01)) - S.p(q, max(0, v - .01))).normalized(); s.grille(S.p(q, v) + nn * lift, w, h, n, "steel", "frame", nrm=nn, up=d)

    def core(s, S, mat="frame", off=-.02, nu=36, nv=20, v0=0.0, v1=1.0):
        bm = bmesh.new(); R = []
        for j in range(nv + 1):
            v = v0 + (v1 - v0) * j / nv; R.append([bm.verts.new(S.p(360 * i / nu, v) + S.n(360 * i / nu, v) * off) for i in range(nu)])
        for a, b in zip(R, R[1:]):
            for i in range(nu): bm.faces.new((a[i], b[i], b[(i + 1) % nu], a[(i + 1) % nu]))
        bm.faces.new(R[0]); bm.faces.new(R[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s.add(bm, mat, 40)

    def pod(s, secs, rows, mats="skin", chev=0.0, xc=None, core="frame", th=.07, nu=36, nv=20, **k):
        S = Surf(secs, xc); s.core(S, core, nu=nu, nv=nv) if core else None; s.clad(S, rows, mats, chev, th, **k); return S

    def line(s, S, uv, w=.03, mat="ion", h=.02, lift=0.0, sub=6, mir=False):
        """沿曲面走的發光槽；uv 是折線"""
        P = [(a[0] + (b[0] - a[0]) * k / sub, a[1] + (b[1] - a[1]) * k / sub) for a, b in zip(uv, uv[1:]) for k in range(sub)] + [uv[-1]]
        for F in ((lambda u: u), (lambda u: 180 - u)) if mir else ((lambda u: u),):
            pts = [S.p(F(u), v) for u, v in P]; ns = [S.n(F(u), v) for u, v in P]; s.strip([p + n * lift for p, n in zip(pts, ns)], ns, w, h, mat)

    def strip(s, pts, ns, w, h, mat, taper=True):
        bm = bmesh.new(); R = []; k = len(pts)
        for i, (p, n) in enumerate(zip(pts, ns)):
            t = (pts[min(i + 1, k - 1)] - pts[max(i - 1, 0)]).normalized(); x = n.cross(t).normalized(); q = w * (.45 if taper and i in (0, k - 1) else 1) / 2; R.append([bm.verts.new(p + x * a * q + n * b) for a, b in ((-1, -.03), (-1, h * .5), (-.6, h), (.6, h), (1, h * .5), (1, -.03))])
        for a, b in zip(R, R[1:]):
            for i in range(6): bm.faces.new((a[i], a[(i + 1) % 6], b[(i + 1) % 6], b[i]))
        bm.faces.new(R[0]); bm.faces.new(R[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s.add(bm, mat, 40)

    def path(s, pts, n):
        P = [V(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; m = len(P) - 3; out = []
        for i in range(n + 1): x = min(m - 1e-6, m * i / n); j = int(x); t = x - j; a, b, c, d = P[j:j + 4]; out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        return out

    def fin(s, pts, chord, th, mat, cd=(0, 1, 0), seg=10, edge=None, ew=.05, eg=.03, side=-1, t0=0.0, t1=1.0, sharp=(.0, .0)):
        """刀翼：沿 pts 的脊線，chord 半弦長、th 半厚（各控制點一個值），cd 弦向。edge 給材質就在後緣外掛一條發光刃"""
        n = len(pts) - 1; val = lambda L, t: L if not hasattr(L, "__len__") else float(np.interp(t * (len(L) - 1), range(len(L)), L)); C = s.path(pts, 60); cd = V(cd).normalized()
        T = [t0 + (t1 - t0) * i / seg for i in range(seg + 1)]
        def sweep(off, wid, thk, m):
            bm = bmesh.new(); R = []
            for t in T:
                p = C[min(60, round(t * 60))]; d = (C[min(60, round(t * 60) + 1)] - C[max(0, round(t * 60) - 1)]).normalized(); e = (cd - d * cd.dot(d)).normalized(); z = d.cross(e); w, h = wid(t), thk(t); o = p + e * off(t)
                R.append([bm.verts.new(o + e * a * w + z * b * h) for a, b in ((-1, -.12), (-1, .12), (-.55, .8), (.1, 1), (.72, .62), (1, .1), (1, -.1), (.72, -.62), (.1, -1), (-.55, -.8))])
            for a, b in zip(R, R[1:]):
                for i in range(10): bm.faces.new((a[i], a[(i + 1) % 10], b[(i + 1) % 10], b[i]))
            bm.faces.new(R[0]); bm.faces.new(R[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s.bevel(bm, .008 if getattr(s, "finbev", True) else 0, 1, 50); s.add(bm, m, 32)
        sweep(lambda t: 0, lambda t: max(.008, val(chord, t)), lambda t: max(.006, val(th, t)), mat)
        if edge: sweep(lambda t: side * (val(chord, t) + eg + ew / 2), lambda t: ew / 2 * min(1, .3 + val(chord, t) * 6), lambda t: max(.005, val(th, t) * .45), edge)

    def face(s, pts, mat, th=.06, lift=0.0, gap=.03, r=.0, c=.02, n=None, deep=.03):
        """平面多邊形裝甲片"""
        P = [V(p) for p in pts]; o = sum(P, V()) / len(P); nn = V()
        for a, b in zip(P, P[1:] + P[:1]): nn += (a - o).cross(b - o)
        nn.normalize(); nn = -nn if n is not None and nn.dot(V(n)) < 0 else nn; u = (P[1] - P[0]).normalized(); u = (u - nn * u.dot(nn)).normalized(); v = nn.cross(u); s._tile([((p - o).dot(u), (p - o).dot(v)) for p in P], lambda a, b, z: o + u * a + v * b + nn * (z + lift), mat, th, gap, r, c, deep)

    def crystal(s, pts, mat="skin", th=.05, gap=.03, core="frame", c=.018, flat=2.0, mats=None):
        """凸包切面體：每個切面一片鏡甲，縫裡看得到芯"""
        bm = bmesh.new(); [bm.verts.new(p) for p in pts]; r = bmesh.ops.convex_hull(bm, input=bm.verts[:]); bmesh.ops.delete(bm, geom=[g for g in r["geom_interior"] if isinstance(g, bmesh.types.BMVert)], context="VERTS"); bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(flat), verts=bm.verts[:], edges=bm.edges[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
        F = [([v.co.copy() for v in f.verts], f.normal.copy()) for f in bm.faces]; s.add(bm, core, 20)
        for i, (q, n) in enumerate(F): s.face(q, mats(i, n) if mats else mat, th, 0, gap, 0, c, n)
        return F

    def jet(s, c, d, r, L=None, mat="frame", ion="ion"):
        """推進器：分瓣噴口、內圈發光"""
        c, d = V(c), V(d).normalized(); L = L or r * 1.5; m = M.Translation(c) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4(); s.push(m)
        s.lathe([(0, -.1 * r), (r * .72, -.1 * r), (r * .95, r * .12), (r * 1.02, L * .45), (r * .90, L), (r * .82, L), (r * .80, L * .5), (r * .62, L * .30), (0, L * .30)], mat, seg=28, smooth=40); s.lathe([(r * .60, L * .32), (r * .60, L * .36), (0, L * .42)], ion, seg=24); s.lathe([(r * 1.0, L * .16), (r * 1.10, L * .20), (r * 1.10, L * .40), (r * 1.0, L * .44)], "steel", seg=28)
        for i in range(8): s.push(M.Rotation(i * PI / 4, 4, "Z")); s.box((r * .99, 0, L * .74), (r * .10, r * .52, L * .46), "trim", b=.008, rot=(0, -.12, 0), seg=1); s.pop()
        s.pop()

    def arc(s, R, prof, mat, m=None, a0=0.0, a1=2 * PI, seg=48, smooth=40):
        """弧形實體：prof 是 (半徑偏移, 高) 的封閉截面，兩端封口"""
        bm = bmesh.new(); L = []; k = len(prof)
        for i in range(seg + 1): a = a0 + (a1 - a0) * i / seg; L.append([bm.verts.new(((R + p) * math.cos(a), (R + p) * math.sin(a), z)) for p, z in prof])
        for a, b in zip(L, L[1:]):
            for i in range(k): bm.faces.new((a[i], a[(i + 1) % k], b[(i + 1) % k], b[i]))
        bm.faces.new(L[0]); bm.faces.new(L[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if m: bm.transform(m)
        s.add(bm, mat, smooth)

    def orb(s, c, r, mat="ion", seg=24): n = seg // 2; s.lathe([(max(0, r * math.sin(PI * i / n)), -r * math.cos(PI * i / n)) for i in range(n + 1)], mat, M.Translation(c), seg, smooth=60)

    def lens(s, c, d, r, ion="ion"):
        """感測鏡頭：外框、深色玻璃、內圈發光"""
        s.push(M.Translation(c) @ V(d).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()); s.lathe([(0, -r), (r * 1.15, -r), (r * 1.25, -r * .2), (r * 1.25, r * .18), (r * 1.08, r * .30), (r * .96, r * .16), (r * .96, -r * .1), (0, -r * .1)], "frame", seg=24); s.lathe([(r * .94, -r * .08), (r * .94, r * .06), (r * .70, r * .10), (r * .70, -r * .08)], ion, seg=24); s.lathe([(r * .68, -r * .08), (r * .50, r * .06), (0, r * .14)], "glass", seg=20); s.pop()

    def vein(s, pts, r=.03, mat="ion", clip=None, sheath=True):
        """能量導管：發光芯 + 間隔的金屬卡箍"""
        s.pipe(pts, r, mat, 8, 5); C = s.path(pts, 40); L = sum((b - a).length for a, b in zip(C, C[1:])); n = clip or max(2, round(L / .28))
        for i in range(n):
            j = min(39, max(1, round((i + .5) / n * 40))); d = (C[j + 1] - C[j - 1]).normalized(); s.rod(C[j] - d * r * 1.6, C[j] + d * r * 1.6, r * 1.7, "frame", seg=10, bev=.006)

    def segs(s, pts, r, n, mat="skin", core="frame", ion=None, flat=1.0, fill=.72):
        """節肢：沿曲線串起來的錐形裝甲環，露出中間的芯"""
        C = s.path(pts, n * 4); val = lambda t: float(np.interp(t * (len(r) - 1), range(len(r)), r)); s.pipe([C[i] for i in range(0, len(C), 2)], val(.5) * .5, core, 10, 2)
        for i in range(n):
            a, b = C[i * 4], C[i * 4 + 4]; d = (b - a).normalized(); L = (b - a).length; q0, q1 = val(i / n), val((i + 1) / n); m = M.Translation(a) @ d.to_track_quat("Z", "X").to_matrix().to_4x4() @ M.Diagonal((1, flat, 1, 1)); k = fill
            s.lathe([(q0 * .55, 0), (q0 * .92, 0), (q0 * 1.02, L * .10), (q0 * 1.0, L * .35), (q1 * .90, L * k), (q1 * .55, L * k)], mat, m, 16, smooth=40)
            if ion and i % 2 == 0: s.lathe([(q1 * .62, L * (k + .02)), (q1 * .74, L * (k + .05)), (q1 * .74, L * (k + .13)), (q1 * .62, L * (k + .16))], ion, m, 16)


for _k, _f in list(vars(Sleek).items()):
    if not _k.startswith("__"): setattr(Part, _k, _f)
