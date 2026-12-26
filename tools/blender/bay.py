"""機庫後場：arm = 五節維修機械臂（各節原點在自己的關節上，沿 +Z 伸出、繞 X 彎）；bay = 停機架、武器架、控制台、燈架、地面燈（平鋪材質）。
用法：run.sh bay.py arm|bay ｜ run.sh bay.py preview DIR arm"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from guns import *
UP, FO = 3.0, 2.7               # 上臂、前臂長度，stage.js 的 IK 要用同一組


def frustum(g, R, mat, b):
    """一串四角截面接成錐狀箱樑"""
    bm = bmesh.new(); L = [[bm.verts.new(p) for p in r] for r in R]
    for a, c in zip(L, L[1:]):
        for k in range(4): bm.faces.new((a[k], a[(k + 1) % 4], c[(k + 1) % 4], c[k]))
    bm.faces.new(L[0]); bm.faces.new(L[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); g.bevel(bm, b); g.add(bm, mat)


def arm():
    f, t, u, o, h = Gun("foot"), Gun("turn"), Gun("upper"), Gun("fore"), Gun("head")
    f.lathe([(0, 0), (1.05, 0), (1.05, .10), (.92, .20), (.74, .24), (.70, .62), (.78, .70), (.78, .86), (0, .86)], "frame", None, 24, smooth=20)
    for i in range(8): f.push(rz(i * PI / 4)); f.slab([(.70, .22), (.98, .20), (.74, .60), (.70, .60)], .07, "trim", b=.015); f.bolts((.88, 0, .21), Z, .001, 1, .05, "bolt"); f.pop()
    for i in range(12): f.push(rz(i * PI / 6)); f.box((.79, 0, .78), (.05, .20, .10), "hazard" if i % 2 else "dark", b=.008); f.pop()
    t.lathe([(0, .86), (.70, .86), (.74, .92), (.74, 1.14), (.60, 1.24), (0, 1.24)], "skin", None, 28, smooth=20)
    for s in (-1, 1):
        t.slab([(-.48, 1.18), (.52, 1.18), (.46, 1.60), (.34, 2.06), (.10, 2.26), (-.16, 2.24), (-.38, 1.98), (-.50, 1.55)], .17, "skin", o=(s * .47, 0, 0), b=.045); t.slab([(-.28, 1.32), (.30, 1.32), (.22, 1.66), (-.26, 1.62)], .05, "trim", o=(s * .575, 0, 0), b=.015)
        t.rod((s * .54, 0, 1.92), (s * .72, 0, 1.92), .26, "steel", seg=28, bev=.03); t.rod((s * .70, 0, 1.92), (s * .76, 0, 1.92), .17, "gun", seg=20, bev=.02); t.bolts((s * .725, 0, 1.92), X, .21, 8, .024, "bolt")
    t.box((0, -.62, 1.46), (.66, .42, .50), "gun", b=.05); t.grille((0, -.84, 1.46), .48, .32, 6, "dark", "steel", nrm=(0, -1, 0)); t.box((0, -.60, 1.74), (.30, .26, .10), "acc", b=.03)
    for s in (-1, 1): t.pipe([(s * .2, -.66, 1.68), (s * .26, -.58, 2.1), (s * .24, -.20, 2.38), (s * .2, .02, 2.3)], .045, "rubber")
    # 上臂：箱型主樑、側蓋、液壓缸
    frustum(u, [[(-.24, -.30, -.10), (.24, -.30, -.10), (.24, .28, -.10), (-.24, .28, -.10)], [(-.27, -.34, .5), (.27, -.34, .5), (.27, .30, .5), (-.27, .30, .5)], [(-.20, -.22, UP - .55), (.20, -.22, UP - .55), (.20, .22, UP - .55), (-.20, .22, UP - .55)], [(-.17, -.17, UP + .02), (.17, -.17, UP + .02), (.17, .19, UP + .02), (-.17, .19, UP + .02)]], "skin", b=.04)
    for s in (-1, 1):
        u.slab([(-.22, .42), (.22, .42), (.15, UP - .72), (-.14, UP - .72)], .06, "trim", o=(s * .27, 0, 0), b=.02); [u.lathe([(0, 0), (.075, 0), (.06, .03), (0, .03)], "dark", at(s * .30, 0, .72 + i * .42) @ ry(s * PI / 2), 14) for i in range(4)]
        u.rod((s * .20, 0, UP), (s * .40, 0, UP), .22, "steel", seg=24, bev=.03); u.bolts((s * .405, 0, UP), X, .15, 6, .022, "bolt")
    u.rod((-.36, 0, 0), (.36, 0, 0), .27, "gun", seg=28, bev=.03); u.rod((0, -.42, .36), (0, -.36, 1.5), .115, "acc", seg=20); u.rod((0, -.36, 1.5), (0, -.27, 2.5), .06, "steel", seg=16); u.box((0, -.28, 2.52), (.22, .24, .2), "gun", b=.04); u.box((0, -.40, .34), (.26, .22, .24), "gun", b=.04)
    for s in (-1, 1): u.pipe([(s * .13, .30, .1), (s * .13, .40, .7), (s * .11, .33, 1.7), (s * .10, .36, 2.6), (s * .09, .26, UP + .1)], .038, "rubber"); [u.box((s * .12, .33, z), (.13, .06, .06), "steel", b=.012) for z in (.8, 1.7, 2.5)]
    u.text("KH-A4", (.303, 0, 1.92), .17, "mark", n=(1, 0, 0), up=(0, 0, 1)); u.box((0, .30, 1.2), (.26, .02, .5), "hazard", b=.004)
    # 前臂
    o.rod((-.19, 0, 0), (.19, 0, 0), .25, "gun", seg=24, bev=.03)
    frustum(o, [[(-.18, -.20, .0), (.18, -.20, .0), (.18, .20, .0), (-.18, .20, .0)], [(-.20, -.24, .42), (.20, -.24, .42), (.20, .22, .42), (-.20, .22, .42)], [(-.13, -.13, FO - .62), (.13, -.13, FO - .62), (.13, .13, FO - .62), (-.13, .13, FO - .62)]], "skin", b=.035)
    o.lathe([(0, FO - .66), (.17, FO - .66), (.19, FO - .58), (.19, FO - .30), (.15, FO - .22), (0, FO - .22)], "trim", None, 24, smooth=20); o.rod((0, 0, FO - .3), (0, 0, FO), .11, "steel", seg=20)
    o.box((0, -.30, .62), (.30, .22, .62), "acc", b=.045); [o.box((0, -.42, .44 + i * .09), (.20, .03, .045), "dark", b=.006) for i in range(5)]; o.rod((0, .26, .3), (0, .17, 1.55), .06, "steel", seg=14)
    for s in (-1, 1): o.pipe([(s * .1, -.22, .2), (s * .19, -.32, .9), (s * .15, -.2, 1.6), (s * .06, -.12, FO - .3)], .03, "rubber"); o.box((s * .205, 0, .98), (.02, .16, .62), "hazard" if s > 0 else "trim", b=.004)
    # 工具頭：腕、焊槍、三指夾具、感測燈
    h.lathe([(0, 0), (.17, 0), (.20, .05), (.20, .20), (.15, .26), (0, .26)], "gun", None, 20, smooth=20); h.box((0, 0, .34), (.40, .26, .20), "skin", b=.05); h.box((0, .145, .34), (.22, .03, .08), "team", b=.008)
    h.rod((.09, 0, .42), (.09, 0, .70), .055, "steel", seg=14); h.rod((.09, 0, .70), (.05, 0, .86), .032, "copper", r1=.016, seg=12); h.pipe([(.16, -.1, .3), (.25, -.12, .5), (.16, -.04, .66)], .024, "rubber")
    for i in range(2): h.push(at(-.10, 0, .42) @ rz(i * PI)); h.slab([(.04, 0), (.13, .02), (.17, .18), (.08, .36), (.045, .35), (.09, .18), (.04, .10)], .07, "steel", b=.012); h.pop()
    return [f, t, u, o, h]


def bay():
    concrete = __import__("props"); concrete.concrete_mats(); rnd = random.Random(4)
    for n, c, e in (("lamp", "#ffd9a0", 8), ("cool", "#bfe0ff", 8), ("screen", "#2a6cff", 3)): plain(n, c, emit=e)
    def ib(P, a, b, w=.3, h=.4, mat="frame"):
        a, b = V(a), V(b); d = b - a; P.push(M.Translation(a) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()); L = d.length; P.box((0, 0, L / 2), (.05, h, L), mat, b=0); [P.box((0, s * h / 2, L / 2), (w, .05, L), mat, b=0) for s in (-1, 1)]; P.pop()
    # 停機架：背後龍門、兩側操作梯台、直立燈管、底座
    D = Part("dock"); D.slab([(-2.9, -2.4), (2.9, -2.4), (3.3, -2.0), (3.3, 2.0), (2.9, 2.4), (-2.9, 2.4), (-3.3, 2.0), (-3.3, -2.0)], .26, "steel", o=(0, 0, .13), u=(1, 0, 0), v=(0, 1, 0), b=.04); [D.box((s * 3.05, 0, .275), (.36, 3.8, .02), "hazard", b=.002) for s in (-1, 1)]
    for s in (-1, 1):
        ib(D, (s * 3.3, 2.7, 0), (s * 3.3, 2.7, 9.4), .42, .55); ib(D, (s * 3.3, 2.7, 6.2), (s * 1.9, 2.7, 9.2), .2, .24, "rust"); D.box((s * 3.3, 2.7, .5), (.8, .9, 1.0), "conc2", b=.05); D.box((s * 3.3, 2.40, 4.6), (.16, .06, 5.6), "cool", b=.01); D.box((s * 3.3, 2.44, 4.6), (.34, .05, 5.9), "dark", b=.01)
        D.box((s * 3.55, .2, 3.3), (1.3, 4.4, .10), "steel", b=.02); D.box((s * 2.88, .2, 3.24), (.10, 4.4, .30), "hazard", b=.01); [D.rod((s * 4.1, y, 0), (s * 4.1, y, 3.3), .09, "rust", seg=8) for y in (-1.7, 2.0)]; [D.rod((s * 4.15, y, 3.3), (s * 4.15, y, 4.4), .035, "rust", seg=6) for y in (-1.9, -.5, .9, 2.3)]; [D.rod((s * 4.15, -1.9, z), (s * 4.15, 2.3, z), .03, "rust", seg=6) for z in (3.85, 4.4)]
        [D.rod((s * 3.5, -2.02, z), (s * 4.0, -2.02, z), .028, "steel", seg=6) for z in [k * .36 + .3 for k in range(9)]]; [D.rod((s * x, -2.02, 0), (s * x, -2.02, 4.3), .035, "rust", seg=6) for x in (3.5, 4.0)]
        D.box((s * 3.6, 1.4, 3.75), (.9, .7, .8), "skin", b=.05); D.box((s * 3.6, 1.04, 3.85), (.6, .03, .38), "screen", b=.004); D.pipe([(s * 3.3, 2.5, 7.6), (s * 2.6, 1.9, 6.9), (s * 2.0, 1.4, 6.0), (s * 1.5, 1.2, 5.2)], .09, "dark", sub=8); D.pipe([(s * 3.2, 2.4, 6.6), (s * 2.5, 1.8, 5.7), (s * 1.9, 1.5, 4.7)], .055, "dark", sub=8)
    ib(D, (-3.6, 2.7, 9.4), (3.6, 2.7, 9.4), .42, .7); D.box((0, 2.35, 8.86), (3.6, .1, .22), "lamp", b=.02); D.box((0, 2.45, 8.95), (4.0, .3, .3), "frame", b=.03); D.box((0, 2.35, 9.7), (2.6, .12, 1.0), "skin", b=.03); [D.box((-1.05 + i * .3, 2.28, 9.7), (.16, .02, .7), "hazard" if i % 2 else "dark", b=0) for i in range(8)]
    # 武器架：四格，上下兩層槍身剪影、鎖具、背板燈
    R = Part("rack"); R.box((0, .55, 2.0), (7.6, .16, 4.0), "frame", b=.03); R.box((0, 0, .10), (7.8, 1.3, .24), "conc2", b=.04); [R.box((x, .18, 2.05), (.18, .8, 4.1), "steel", b=.03) for x in (-3.8, -1.27, 1.27, 3.8)]; R.box((0, .0, 4.15), (7.8, 1.1, .16), "steel", b=.03); R.box((0, -.42, 4.05), (7.4, .10, .07), "cool", b=.01); R.box((0, -.50, 4.18), (7.8, .06, .34), "hazard", b=.01)
    for i, x in enumerate((-2.53, 0, 2.53)):
        for j, z in enumerate((1.05, 2.75)):
            k = (i * 2 + j) % 4; [R.box((x + q, .1, z - .42), (.14, .7, .16), "rust", b=.02) for q in (-.6, .6)]; R.box((x - .45, .05, z), (.95, .52, .54), "skin" if k % 2 else "frame", b=.06); R.box((x - .5, .05, z + .34), (.5, .3, .16), "rust", b=.03); R.box((x - .62, -.24, z), (.34, .08, .3), "steel", b=.02)
            if k == 0: [R.rod((x, .05 + math.cos(a) * .16, z + math.sin(a) * .16), (x + 1.15, .05 + math.cos(a) * .16, z + math.sin(a) * .16), .055, "steel", seg=10) for a in [q * PI / 3 for q in range(6)]]; R.rod((x + .5, .05, z), (x + .58, .05, z), .26, "frame", seg=20); R.rod((x + .95, .05, z), (x + 1.02, .05, z), .26, "frame", seg=20)
            if k == 1: R.rod((x, .05, z), (x + 1.2, .05, z), .12, "steel", seg=16); R.rod((x + .85, .05, z), (x + 1.2, .05, z), .19, "dark", seg=16)
            if k == 2: [R.rod((x - .05, .05 + a, z + b), (x + .75, .05 + a, z + b), .11, "frame", seg=14) for a in (-.14, .14) for b in (-.14, .14)]; [R.rod((x + .74, .05 + a, z + b), (x + .76, .05 + a, z + b), .09, "dark", seg=14) for a in (-.14, .14) for b in (-.14, .14)]
            if k == 3: [R.box((x + .5, .05 + a, z), (1.2, .09, .30), "steel", b=.02) for a in (-.15, .15)]; [R.box((x + .15 + q * .26, .05, z), (.1, .44, .38), "rust", b=.02) for q in range(4)]
            R.box((x + 1.0, -.32, z - .44), (.3, .04, .12), "glow" if (i + j) % 3 else "heat", b=.004)
    # 控制台：斜面桌、三聯螢幕、大型戰術幕
    C = Part("desk"); C.slab([(-.55, 0), (.55, 0), (.55, .78), (.10, 1.12), (-.35, 1.18), (-.55, .9)], 3.2, "frame", b=.05); C.slab([(.56, .80), (.12, 1.135), (.10, 1.12), (.54, .78)], 2.9, "steel", b=.004)
    for i in range(3): C.push(M.Translation(((i - 1) * 1.02, .28, 1.62)) @ rz(-(i - 1) * .22) @ rx(-.12)); C.box((0, 0, 0), (.98, .08, .62), "dark", b=.03); C.box((0, -.045, 0), (.88, .01, .52), "screen", b=.002); C.rod((0, .04, -.2), (0, .08, -.55), .04, "steel", seg=8); C.pop()
    for i in range(16): C.box((-1.2 + (i % 8) * .34, -.32 + (i // 8) * .16, .97 - (i // 8) * .12 + .02), (.10, .07, .04), "glow" if rnd.random() < .3 else "heat" if rnd.random() < .3 else "steel", b=.008, rot=(-.65, 0, 0))
    B = Part("board"); B.box((0, 0, 0), (5.4, .22, 2.6), "dark", b=.05); B.box((0, -.12, 0), (5.1, .02, 2.3), "screen", b=.002); [B.box((x, 0, 0), (.16, .34, 2.8), "steel", b=.03) for x in (-2.75, 2.75)]; [B.rod((x, .05, 1.3), (x, .05, 3.6), .05, "dark", seg=6) for x in (-1.8, 1.8)]
    # 地面燈環與導線槽
    F = Part("floor"); F.lathe([(5.62, -.13), (5.86, -.13), (5.86, -.105), (5.62, -.105)], "dark", None, 96); F.lathe([(5.70, -.108), (5.78, -.108), (5.78, -.098), (5.70, -.098)], "cool", None, 96)
    for i in range(6):
        a = i * PI / 3 + PI / 6; F.push(rz(a)); F.box((7.5, 0, -.13), (3.2, .5, .05), "steel", b=.01); F.box((7.5, .30, -.115), (3.2, .05, .03), "cool", b=0); F.box((7.5, -.30, -.115), (3.2, .05, .03), "cool", b=0); F.pop()
    for s in (-1, 1): F.pipe([(s * 6.2, 2.5, -.05), (s * 7.4, 3.4, -.04), (s * 8.0, 5.2, -.04), (s * 9.6, 6.4, -.03)], .09, "dark", sub=10); F.pipe([(s * 6.3, 2.2, -.06), (s * 7.8, 2.9, -.05), (s * 8.6, 5.0, -.05), (s * 10, 5.8, -.04)], .06, "dark", sub=10)
    # 工具車與叉車
    K = Part("cart"); K.box((0, 0, .55), (1.5, .8, .8), "skin", b=.05); [K.box((0, -.405, .30 + i * .2), (1.3, .02, .16), "frame", b=.01) for i in range(4)]; [K.box((0, -.43, .32 + i * .2), (.5, .03, .03), "steel", b=.006) for i in range(4)]; K.box((0, 0, .98), (1.6, .9, .06), "steel", b=.02); [K.rod((x, y, .10), (x, y + .08, .10), .10, "dark", seg=14) for x in (-.6, .6) for y in (-.36, .28)]
    for i in range(7): K.rod((-.6 + i * .19, -.2, 1.04), (-.6 + i * .19, .25, 1.06), .025 + .01 * (i % 3), "steel" if i % 2 else "rust", seg=8)
    K.box((.45, .2, 1.2), (.4, .3, .4), "hazard", b=.03)
    concrete.flat("bay", [D, R, C, B, F, K])


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; prev = a[0] == "preview"; out = pathlib.Path(a[1]) if prev else ROOT / "tools/src/thumb"; w = a[2] if prev else a[0]
    try:
        if w == "arm":
            reset(); MATS.clear(); paints("#a3621a", "#2c2f32", "#b4ae9e", (1, .55, .2), gloss=.45, wear=1.1, rust=.35); plain("team", "#ff9a3a", emit=1.8); ps = arm()
            obs = [p.finish() for p in ps]; print("TRI", sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons))
            if not prev: unwrap(obs); bake(obs, "arm", 1536, 20); export(obs, "arm")
            for o, z in zip(obs, (0, 0, 1.92, 1.92 + UP, 1.92 + UP + FO)): o.location.z += z
            fit(obs, (700, 1000), 24, out / "arm.png", (1, .55, .2))
        else: bay()
        print("EXPORT-DONE", w, flush=True)
    except Exception as e:
        import traceback; print("EXPORT-FAIL", w, repr(e), [f.lineno for f in traceback.extract_tb(e.__traceback__)], flush=True)
