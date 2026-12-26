"""補給箱三款（底座、左右殼、上蓋四件，開箱動畫各自移動）與佔領信標。
用法：run.sh crates.py preview DIR id… ｜ run.sh crates.py bake id…（id: scav strike zero beacon）"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from guns import *

W, D, H = 1.62, 1.12, 2.05      # 半寬、半深、殼高
PAL = dict(scav=("#5f4a34", "#3b3630", "#a06a24"), strike=("#414a3c", "#2b2f2c", "#b0561f"), zero=("#a9abaa", "#33363c", "#4b3f74"), beacon=("#565a52", "#34373a", "#a8752a"))
LET = dict(scav=("SC-07", "SALVAGE"), strike=("ST-12", "STRIKE"), zero=("Z-00", "VAULT"))


def crate(k):
    b, L, R, T = Gun("base"), Gun("left"), Gun("right"), Gun("lid")
    for p in (b, L, R, T): p.seed = len(k) * 7
    # 底座：滑橇、角座、發光內膽與武器托架
    b.box((0, 0, .16), (W * 2 + .16, D * 2 + .16, .22), "frame", b=.05)
    for y in (-.72, .72): b.box((0, y, .05), (W * 2 + .5, .26, .14), "gun", b=.04); [b.box((x, y, .12), (.2, .34, .26), "acc", b=.04) for x in (-W - .18, W + .18)]
    for x in (-1, 1):
        for y in (-1, 1): b.box((x * (W - .02), y * (D - .02), .30), (.34, .34, .36), "trim", b=.06); b.bolts((x * W, y * (D + .17), .32), Y, .1, 4, .022, "bolt")
    b.box((0, 0, .34), (W * 1.62, D * 1.5, .16), "dark", b=.03); b.box((0, 0, .425), (W * 1.42, D * 1.25, .03), "team", b=.006)
    for x in (-.85, 0, .85): b.box((x, 0, .52), (.13, D * 1.45, .2), "steel", b=.03); [b.box((x, y, .72), (.11, .16, .32), "gun", b=.03) for y in (-.62, .62)]
    for s, p in ((-1, L), (1, R)):
        X0 = s * W; cx = s * W / 2 + s * .012
        p.box((X0, 0, .30 + H / 2), (.16, D * 2, H), "frame", b=.04)
        for y in (-1, 1): p.box((cx, y * D, .30 + H / 2), (W - .03, .15, H), "frame", b=.04)
        # 外掛厚板：上下兩段，縫深、角大
        for y in (-1, 1):
            for z0, z1 in ((.40, 1.02), (1.10, 1.70), (1.78, 2.26)):
                a, c = s * .16, s * (W - .10); e = .16 if z0 != 1.10 else .05
                p.slab([(a, z0), (c - s * e, z0), (c, z0 + e), (c, z1 - e), (c - s * e, z1), (a, z1)], .11, "skin" if z0 != 1.10 else "trim", o=(0, y * (D + .10), 0), u=X, v=Z, b=.022)
            p.box((s * .075, y * (D + .13), 1.33), (.10, .12, 1.9), "gun", b=.02); p.box((s * .012, y * (D + .115), 1.33), (.018, .05, 1.84), "team", b=.002)
            for z in (.62, 1.40, 2.02): p.box((s * .17, y * (D + .20), z), (.24, .13, .20), "acc", b=.03); p.rod((s * .17, y * (D + .26), z), (s * .17, y * (D + .30), z), .055, "steel", seg=12)
            p.bolts((s * W * .62, y * (D + .165), .71), Y, .17, 6, .020, "bolt"); p.bolts((s * W * .62, y * (D + .165), 2.02), Y, .15, 6, .020, "bolt")
            for i in range(4): p.box((s * (.62 + i * .2), y * (D + .165), 1.40), (.10, .05, .40), "dark", b=.012)
            for i in range(5): p.slab([(0, 0), (.13, 0), (.25, .13), (.12, .13)], .012, "hazard", o=(s * .34 + (i * .22 if s > 0 else -i * .22 - .25), y * (D + .162), 1.115), u=X, v=Z, b=.002)
        for y0, y1 in ((-D + .06, -.06), (.06, D - .06)):
            for z0, z1 in ((.40, 1.25), (1.33, 2.24)): p.slab([(y0 + .12, z0), (y1 - .12, z0), (y1, z0 + .12), (y1, z1 - .12), (y1 - .12, z1), (y0 + .12, z1), (y0, z1 - .12), (y0, z0 + .12)], .11, "skin", o=(X0 + s * .115, 0, 0), u=Y, v=Z, b=.022)
        p.pipe([(X0 + s * .17, -.42, 1.0), (X0 + s * .36, -.36, 1.0), (X0 + s * .36, .36, 1.0), (X0 + s * .17, .42, 1.0)], .042, "steel", seg=10)
        p.pipe([(X0 + s * .2, -.86, .5), (X0 + s * .27, -.88, 1.1), (X0 + s * .22, -.86, 1.9), (X0 + s * .14, -.8, 2.2)], .035, "rubber"); p.box((X0 + s * .19, .60, 1.80), (.06, .42, .24), "dark", b=.02); p.box((X0 + s * .225, .60, 1.80), (.01, .32, .035), "team", b=.001)
        p.text(LET[k][0], (s * W * .60, -(D + .162), 2.02), .19, "mark", n=(0, -1, 0)); p.text(LET[k][1], (s * W * .60, -(D + .162), .60), .13, "mark", n=(0, -1, 0)); p.text(LET[k][0], (X0 + s * .175, -.52, 1.80), .24, "mark", n=(s, 0, 0))
    # 上蓋：折角厚蓋、吊環、散熱、中央燈
    z = .30 + H; T.box((0, 0, z + .09), (W * 2 + .20, D * 2 + .20, .16), "frame", b=.05)
    for x in (-1, 1):
        T.slab([(x * .12, -D - .02), (x * (W - .14), -D - .02), (x * (W + .06), -D + .18), (x * (W + .06), D - .18), (x * (W - .14), D + .02), (x * .12, D + .02)], .16, "skin", o=(0, 0, z + .24), u=X, v=Y, b=.035)
        T.box((x * W * .58, 0, z + .35), (W * .52, D * 1.1, .08), "trim", b=.025); [T.box((x * W * .58 + i * .12, 0, z + .40), (.06, D * .9, .06), "dark", b=.012) for i in range(-2, 3)]
        for y in (-1, 1): T.pipe([(x * 1.30, y * .86 - .1, z + .30), (x * 1.30, y * .86 - .1, z + .50), (x * 1.30, y * .86 + .1, z + .50), (x * 1.30, y * .86 + .1, z + .30)], .035, "steel", seg=10); T.box((x * W * .5, y * (D + .13), z + .10), (.46, .12, .20), "acc", b=.03)
    T.box((0, 0, z + .26), (.22, D * 1.9, .12), "gun", b=.03); T.box((0, 0, z + .325), (.06, D * 1.7, .02), "team", b=.003); T.lathe([(0, .30), (.30, .30), (.34, .34), (.34, .44), (.28, .50), (0, .50)], "acc", at(0, 0, z), 12, smooth=15); T.rod((0, 0, z + .48), (0, 0, z + .53), .20, "team", seg=24, bev=.01)
    if k == "zero":      # 原型保管庫：加陶瓷肋條與外露線圈
        for s, p in ((-1, L), (1, R)):
            for y in (-1, 1): p.slab([(s * 1.46, .36), (s * 1.80, .30), (s * 1.92, .46), (s * 1.92, 2.16), (s * 1.74, 2.40), (s * 1.46, 2.34)], .20, "acc", o=(0, y * (D + .02), 0), u=X, v=Z, b=.04)
            for z2 in (1.16, 1.29, 1.42, 1.55): p.lathe([(.21, 0), (.27, .02), (.27, .07), (.21, .09)], "copper", at(X_(s), 0, z2), 20)
            p.rod((X_(s), 0, 1.06), (X_(s), 0, 1.74), .19, "team", seg=20)
    if k == "scav":      # 拾荒箱：綁帶、補板、鏽
        for s, p in ((-1, L), (1, R)):
            for x in (.52, 1.18): [p.box((s * x, y * (D + .175), 1.33), (.10, .03, 1.94), "rubber", b=.008) for y in (-1, 1)]
            p.slab([(-.5, .52), (.1, .46), (.16, 1.06), (-.46, 1.12)], .05, "steel", o=(s * (W + .195), 0, 0), u=Y, v=Z, b=.01); p.bolts((s * (W + .23), -.17, .79), X, .24, 6, .02, "bolt")
    return [b, L, R, T]


X_ = lambda s: s * (W + .30)


def beacon(_):
    g = Gun("beacon"); g.seed = 5
    g.lathe([(0, 0), (2.75, 0), (2.75, .10), (2.45, .34), (1.5, .40), (0, .40)], "frame", None, 8, PI / 8, PI / 8 + 2 * PI, smooth=10)
    for i in range(8):
        a = i * PI / 4; g.push(rz(a)); g.slab([(1.45, .42), (2.36, .36), (2.62, .16), (2.70, .22), (2.44, .50), (1.45, .56)], 1.62 if i % 2 == 0 else 1.5, "skin" if i % 2 == 0 else "trim", b=.03); g.box((2.12, 0, .52), (.34, .8, .05), "hazard" if i % 2 else "dark", b=.01); g.bolts((1.72, 0, .575), Z, .16, 6, .024, "bolt"); g.box((2.60, 0, .30), (.05, .9, .04), "team", b=.004, rot=(0, .9, 0)); g.pop()
    g.lathe([(0, .4), (1.30, .4), (1.30, .74), (1.02, .98), (.72, 1.02), (0, 1.02)], "trim", None, 12, smooth=15)
    for i in range(4):
        g.push(rz(i * PI / 2 + PI / 4)); g.slab([(1.36, .55), (1.62, .62), (1.40, 1.5), (.98, 2.9), (.86, 4.1), (.62, 4.2), (.60, 3.0), (.78, 1.6), (.92, .9)], .30, "skin", b=.045); g.slab([(1.44, .80), (1.30, 1.46), (.90, 2.86), (.80, 3.8), (.72, 3.8), (.76, 2.8), (1.1, 1.4), (1.2, .8)], .44, "gun", b=.03); g.ram((1.60, 0, .66), (1.02, 0, 2.0), .085) if hasattr(g, "ram") else g.rod((1.60, 0, .66), (1.02, 0, 2.0), .08, "steel")
        g.pipe([(.9, .24, .9), (1.0, .28, 1.6), (.72, .24, 2.6), (.55, .2, 3.6)], .05, "rubber"); g.box((1.48, 0, 1.02), (.10, .34, .34), "acc", b=.03); g.pop()
    g.rod((0, 0, 1.0), (0, 0, 4.0), .40, "dark", seg=24)
    for z in (1.35, 1.85, 2.35, 2.85, 3.35): g.rod((0, 0, z), (0, 0, z + .26), .47, "team", seg=32, bev=.02); g.lathe([(.44, 0), (.56, .02), (.56, .09), (.44, .11)], "steel", at(0, 0, z + .31), 24)
    g.lathe([(0, 4.0), (.72, 4.0), (.86, 4.14), (.86, 4.34), (.60, 4.52), (0, 4.52)], "acc", None, 12, smooth=15); g.lathe([(.55, 4.52), (.62, 4.54), (.62, 4.84), (.55, 4.86), (0, 4.86)], "team", None, 24); g.lathe([(0, 4.86), (.70, 4.86), (.60, 5.02), (0, 5.02)], "frame", None, 12, smooth=15)
    for i in range(3): g.push(rz(i * 2 * PI / 3)); g.rod((.36, 0, 5.0), (.40, 0, 6.3 - i * .35), .032, "steel", r1=.014, seg=8); g.slab([(.42, 5.05), (.80, 5.25), (.80, 5.7), (.42, 5.6)], .05, "trim", b=.01); g.pop()
    g.text("KH-CTRL", (0, -2.2, .53), .2, "mark", n=(0, -.25, 1), up=(0, 1, .25))
    return [g]


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; prev = a[0] == "preview"; out = pathlib.Path(a[1]) if prev else ROOT / "tools/src/thumb"; out.mkdir(parents=True, exist_ok=True)
    for i in a[2:] if prev else a[1:]:
        try:
            reset(); MATS.clear(); col = dict(scav=(1, .55, .2), strike=(.25, .6, 1), zero=(.68, .4, 1), beacon=(.5, .7, 1))[i]; paints(*PAL[i], col, gloss=.42, wear=1.2 if i == "scav" else .8, rust=.9 if i == "scav" else .3); plain("team", "#%02x%02x%02x" % tuple(int(255 * c) for c in col), emit=1.8)
            parts = beacon(i) if i == "beacon" else crate(i); obs = [p.finish() for p in parts]; n = i if i == "beacon" else "crate_" + i; tri = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
            if not prev: unwrap(obs); bake(obs, n, 1536, 20); export(obs, n)
            fit(obs, (520, 420) if prev else (900, 720), 12 if prev else 48, out / f"{n}.png", col); print("EXPORT-DONE", n, tri, flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", i, repr(e), [f.lineno for f in traceback.extract_tb(e.__traceback__)], flush=True)
