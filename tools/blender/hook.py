"""SKYHOOK 天鉤發射場的場景物件：火箭、勤務塔、火箭段、機棚、作業樓、泵房、燃料槽與遠景。
骨架與材質名沿用 port.py；尺寸對齊 js/maps.js 的碰撞框。用法：run.sh hook.py pad blocks field far"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from port import *


def _duct(s, pts, r, mat="alu", seg=10):
    for a, b in zip(pts, pts[1:]): s.rod(a, b, r, mat, seg=seg, bev=.01)
    for p in pts[1:-1]: s.orb(p, r * 1.15, mat, 12)


K.duct = _duct                                                  # works.py 的版本用到這裡沒有的鏽鐵材質


def ring(P, r, z, h, mat, seg=40, t=.06): P.lathe([(r, z), (r + t, z), (r + t, z + h), (r, z + h)], mat, seg=seg)


def sign(P, t, d, z, size, L, ax="x"):
    """兩側外牆的招牌：深色底板加白字，浮在牆板前面"""
    for s in (1, -1): x = ax == "x"; P.box((s * (d + .14), 0, z) if x else (0, s * (d + .14), z), (.2, L, size * 1.5) if x else (L, .2, size * 1.5), "trim", b=.04, seg=1); P.text(t, (s * (d + .27), 0, z) if x else (0, s * (d + .27), z), size, "white", n=(s, 0, 0) if x else (0, s, 0))


def rocket():
    """中央火箭：碰撞半徑 5，底座 4.4 m，芯級加四支助推器全在圓內"""
    R = K("rocket"); R.lathe([(0, -.6), (4.95, -.6), (4.95, 1.2), (4.7, 1.45), (0, 1.45)], "conc", seg=48); R.lathe([(4.9, 1.45), (4.9, 2.5), (4.6, 2.8)], "hivis", seg=48); R.lathe([(4.55, 2.6), (4.55, 4.2), (4.8, 4.5), (0, 4.5)], "trim", seg=48)
    for i in range(12): a = i * PI / 6; R.push(rz(a)); R.box((4.62, 0, 3.4), (.30, .5, 1.7), "frame", b=.03, seg=1); R.box((4.78, .9, 1.9), (.24, .7, .5), "lamp" if i % 3 == 0 else "dark", b=0); R.pop()
    R.lathe([(2.5, 4.9), (2.75, 5.4), (2.75, 6.2)], "dark", seg=40); R.lathe([(2.75, 6.2), (2.8, 6.2), (2.8, 24), (2.8, 24)], "white", seg=48); R.lathe([(2.8, 24), (2.8, 27.5)], "trim", seg=48); R.lathe([(2.8, 27.5), (2.8, 44)], "white", seg=48); R.lathe([(2.8, 44), (2.8, 46)], "trim", seg=48)
    R.lathe([(2.8, 46), (3.15, 48), (3.15, 57)], "white", seg=48); n = 14; R.lathe([(3.15 * math.cos(i / n * PI / 2) ** .72 if i < n else 0, 57 + 9 * math.sin(i / n * PI / 2)) for i in range(n + 1)], "red", seg=48)
    for z in (12, 18, 30, 36, 42, 50, 54): ring(R, 2.80 if z < 46 else 3.15, z, .16, "frame", 48)
    for z, h in ((21.5, .5), (28.4, .5), (47.9, .4)): ring(R, 2.80 if z < 46 else 3.12, z, h, "strip", 48, .04)
    for s in (1, -1): R.push(rz(PI / 2 * (1 - s) / 2 * 2)); R.pop()
    for a in (0, PI): R.push(rz(a)); [R.text(c, (2.84, 0, 41.6 - i * 2.05), 2.1, "trim", n=(1, 0, 0)) for i, c in enumerate("SKYHOOK")]; R.box((2.86, 1.15, 15), (.12, .3, 17), "frame", b=.02, seg=1); R.pop()
    for i in range(4):
        R.push(rz(PI / 4 + i * PI / 2) @ at(3.72, 0, 0)); R.lathe([(.55, 4.6), (.95, 4.9), (.75, 5.7)], "dark", seg=20); R.lathe([(1.12, 5.6), (1.18, 6.4), (1.18, 25)], "white", seg=28); R.lathe([(1.18, 25), (1.12, 26.2), (.75, 28), (.3, 29.3), (0, 29.7)], "red", seg=28)
        for z in (8, 14, 20): ring(R, 1.18, z, .7 if z == 8 else .16, "trim" if z == 8 else "frame", 28, .03)
        for z in (9, 23): R.box((-1.15, 0, z), (.5, .4, .5), "frame", b=.03, seg=1)
        R.pop()
    for i in range(4): R.push(rz(i * PI / 2)); [R.box((2.75, 0, 7.6), (.8, .2, 3.4), "trim", b=.05, seg=1)]; R.pop()
    return R


def tower():
    """勤務塔 7×7，46 m。機臂朝 +Y 伸向火箭（人在塔的 -Y 側時另轉 180°）"""
    T = K("tower"); h = 3.38; T.block((0, 0, .5), (7, 7, 2.2), "conc", b=.06, step=1.6); T.box((0, 0, 1.75), (7.04, 7.04, .5), "hivis", b=0); Z = [1.6 + i * 6.2 for i in range(8)]
    for x in (-h + .35, h - .35):
        for y in (-h + .35, h - .35): T.box((x, y, 23.5), (.7, .7, 44), "red", b=.04, seg=1)
    for k, z in enumerate(Z):
        T.box((0, 0, z), (6.8, 6.8, .22), "frame", b=.02, seg=1)
        for a in range(4):
            T.push(rz(a * PI / 2)); T.box((0, -h + .3, z + .15), (6.2, .4, .5), "red", b=.03, seg=1)
            if z < 44: T.bar((-h + .5, -h + .35, z), (h - .5, -h + .35, z + 6.2), .13, "red", 6); T.bar((h - .5, -h + .35, z), (-h + .5, -h + .35, z + 6.2), .13, "red", 6)
            T.box((0, -h + .02, z - .2), (2.2, .1, .14), "lamp", b=0) if a % 2 == 0 else None; T.pop()
    T.box((0, 0, 23), (2.7, 2.7, 43), "panel", b=.05, seg=1); T.box((0, 0, 4.2), (6.1, 6.1, 4.8), "panel", b=.05, seg=1); sides(T, lambda i: (T.fins(-2.6, 2.6, 2.4, 5.0, -3.08, 9, "alu", .08), T.cas(-2.9, 2.9, 5.2, 6.4, -3.07, "paint", 1, 1)), 4)
    for z in (20.6, 33, 45.2): T.block((0, 9.4, z + 1.1), (2.0, 13.4, 2.3), "white", b=.06, step=2); T.box((0, 9.4, z + 1.1), (2.06, 12, .7), "glass", b=0); T.box((0, 16.2 if z < 40 else 15.9, z + 1.1), (2.8, 1.4, 2.9), "trim", b=.06, seg=1); T.box((0, 16, z - .3), (2.4, 1.2, .1), "lamp", b=0)
    T.box((0, 0, 46.2), (5, 5, 2.6), "panel", b=.08, seg=1); T.rod((0, 0, 47), (0, 0, 64), .32, "alu", r1=.10, seg=10); T.box((0, 0, 54), (.6, .6, .5), "red", b=.02); truss(T, (0, -3, 48.6), (0, 14, 48.6), 1.4, 1.4, 9, "red", .10); T.box((0, 13.6, 47.2), (.9, .9, 1.2), "hivis", b=.04, seg=1); return T


def stage():
    """平放的火箭段：20×6.4，頂 7.4。兩端看得到引擎與級間環"""
    S = K("stage"); r = 2.95; c = at(0, 0, 4.35) @ ry(PI / 2)
    S.lathe([(r, -8.6), (r, 5.2)], "white", c, 44); S.lathe([(r, 5.2), (r, 8.2), (r - .1, 8.4)], "trim", c, 44); S.lathe([(r - .1, 8.4), (r - .5, 8.3), (0, 7.4)], "dark", c, 44); S.lathe([(r, -8.6), (r - .25, -8.9), (0, -8.6)], "frame", c, 44)
    for z in (-6, -2.2, 1.6): S.lathe([(r, z), (r + .05, z), (r + .05, z + .18), (r, z + .18)], "frame", c, 44)
    S.lathe([(r + .01, 3.9), (r + .05, 3.9), (r + .05, 4.7), (r + .01, 4.7)], "paint", c, 44); S.lathe([(r + .01, -7.9), (r + .04, -7.9), (r + .04, -7.6), (r + .01, -7.6)], "strip", c, 44)
    for i in range(5): a = i * 2 * PI / 5; y, z = (math.cos(a) * 1.65, math.sin(a) * 1.65) if i else (0, 0); S.lathe([(.34, 0), (.42, -.4), (.78, -1.15), (.74, -1.15), (.3, -.3)], "alu", at(-8.8, y, 4.35 + z) @ ry(PI / 2), 18)
    for s in (1, -1): S.text("SKYHOOK  S1", (-1.5, s * (r + .02), 4.5), 1.35, "trim", n=(0, s, 0)); S.box((-1, s * 2.0, 7.02), (13, .12, .12), "alu", b=0)
    for x in (-6.6, 0, 6.6): S.slab([(-3.18, 0), (3.18, 0), (3.18, 3.4), (2.75, 3.6), (1.6, 1.9), (-1.6, 1.9), (-2.75, 3.6), (-3.18, 3.4)], 1.5, "hivis" if x else "red", o=(x, 0, 0), u=(0, 1, 0), v=(0, 0, 1), b=.04, seg=1)
    for y in (-2.6, 2.6): S.box((0, y, .55), (19.6, .9, .7), "trim", b=.05, seg=1); [S.rod((x, y - .5, .5), (x, y + .5, .5), .5, "rubber", seg=16) for x in (-8.8, -7.6, -4, -2.8, 2.8, 4, 7.6, 8.8)]
    S.box((0, 0, 1.5), (18, 4, 1.4), "dark", b=.05, seg=1); return S


def tank():
    """低溫槽：半徑 3.4，頂 13"""
    A = K("tank"); A.lathe([(0, -.5), (3.4, -.5), (3.4, .9), (3.25, 1.05), (0, 1.05)], "conc", seg=40); A.lathe([(3.05, 1.05), (3.05, 11), (2.8, 12), (1.9, 12.8), (0, 13.1)], "white", seg=44)
    for z in (2.2, 5.1, 8.0, 10.8): ring(A, 3.05, z, .2, "frame", 44, .07)
    A.lathe([(3.06, 5.5), (3.12, 5.5), (3.12, 7.7), (3.06, 7.7)], "paint", seg=44); ring(A, 3.06, 1.2, .8, "hivis", 44, .05); ring(A, 3.06, 10.3, .25, "strip", 44, .05)
    for a in (0, PI): A.push(rz(a)); A.text("LOX" if a else "LH2", (3.14, 0, 6.6), 1.5, "white", n=(1, 0, 0)); [A.bar((3.3, y, 1.1), (3.3, y, 12.4), .035, "alu", 5) for y in (1.6, 2.1)]; [A.bar((3.3, 1.6, 1.4 + i * .42), (3.3, 2.1, 1.4 + i * .42), .02, "alu", 4) for i in range(26)]; A.pop()
    A.rail((-1.6, -1.6, 12.9), (1.6, -1.6, 12.9), 1, 1, .03, "hivis"); A.rail((-1.6, 1.6, 12.9), (1.6, 1.6, 12.9), 1, 1, .03, "hivis"); A.rod((0, 0, 13), (0, 0, 14.4), .22, "alu", seg=10); return A


def pad(): begin(); emit("hk_pad", [rocket(), tower(), stage(), tank()], 24, 6)


def blocks():
    begin(); O = K("ops"); building(O, 14, 10, 11, ("WGSGW", "WWW", "WGGGW", "LWL"), band=(3.6, 4.5)); hvac(O, -4, 0, 11, 3, 2); O.box((3, 0, 12), (5, 5, 2), "panel", b=.08, seg=1); O.box((3, 0, 12.2), (5.06, 5.06, .9), "glass", b=0); O.lathe([(0, 0), (1.9, .55), (2.0, .62), (0, .2)], "white", at(3, 0, 14.4) @ rx(.8), 24); O.rod((3, 0, 13), (3, 0, 14.6), .16, "frame", seg=8); [O.rod((-6 + i, 3.4, 11), (-6 + i, 3.4, 14.5 + i), .04, "alu", seg=5) for i in range(3)]
    H = K("hangar"); w, d, h = 20, 13, 12; H.block((0, 0, .3), (w, d, 1.8), "conc", b=.05, step=1.8); H.box((0, 0, 4.4), (w - .3, d - .3, 6.8), "dark", b=0); n = 12; arc = [(math.cos(PI * i / n) * d / 2, 7 + math.sin(PI * i / n) * 5) for i in range(n + 1)]
    for i in range(n):                                          # 拱頂肋板
        (a, b), (c, e) = arc[i], arc[i + 1]; L = math.hypot(c - a, e - b); H.push(at(0, (a + c) / 2, (b + e) / 2) @ rx(math.atan2(e - b, c - a) + PI)); H.box((0, 0, -.06), (w - .1, L + .05, .14), "panel" if i not in (2, 9) else "paint", b=.02, seg=1); [H.box((-w / 2 + 2 + k * 4, 0, -.18), (.3, L + .05, .22), "frame", b=.01, seg=1) for k in range(5)]; H.pop()
    for s in (1, -1): H.slab([(p[0] * .985, p[1]) for p in arc], .3, "panel", o=(s * (w / 2 - .2), 0, 0), u=(0, 1, 0), v=(0, 0, 1), b=.02, seg=1)
    sides(H, lambda i: ([H.cas(-w / 2 + .6 + k * 3.76, -w / 2 + 4.28 + k * 3.76, 1.25, 4.4, -d / 2, "panel", 2, 1) for k in range(5)], H.cas(-w / 2 + .6, w / 2 - .6, 4.5, 5.3, -d / 2 + .01, "paint", 5, 1), H.glaze(-w / 2 + .8, w / 2 - .8, 5.45, 6.8, -d / 2, 12)))
    for s in (1, -1): H.push(rz(s * PI / 2)); H.roller(-4.6, 4.6, 7.4, -w / 2, "white"); H.box((0, -w / 2 - .02, 8.3), (9.8, .12, .5), "hivis", b=.02, seg=1); H.text("HANGAR 07" if s > 0 else "ORBITAL", (0, -w / 2 - .06, 9.6), 1.15, "trim", n=(0, -1, 0)); H.pop()
    [H.post(sx * w / 2, sy * d / 2, 6.6, .55, "trim", z0=1.05, led=(1.6, .3)) for sx in (-1, 1) for sy in (-1, 1)]; [H.lathe([(0, 0), (.55, 0), (.55, .5), (.75, .6), (0, .95)], "alu", at(-6 + i * 4, 0, 11.95), 14) for i in range(4)]
    P = K("pump"); building(P, 8, 18, 11, ("LSL", "DLRLD", "LSL", "DLRLD"), band=(6.3, 7.2)); [hvac(P, 0, y, 11, 3, 2.4, 1.4) for y in (-6, 0, 6)]
    sign(P, "PROPELLANT", 4, 9.0, 1.1, 8.4); sign(O, "CONTROL", 5, 10.0, .8, 5, "y")
    [P.duct([(-2.4 + k * 1.6, -8.4, 11), (-2.4 + k * 1.6, -8.4, 12.2), (-2.4 + k * 1.6, 8.4, 12.2), (-2.4 + k * 1.6, 8.4, 11)], .28, "alu", 10) for k in (0, 3)]; emit("hk_blocks", [O, H, P], 24, 5)


def field():
    """場邊：低溫管廊、照明塔、避雷塔、補給車、標示牌"""
    begin(); A = K("pipes"); [A.box((x, 0, 1.1), (.3, 2.6, 2.4), "frame", b=.02, seg=1) for x in (-4.5, 4.5)]; [A.rod((-6, y, 2.6), (6, y, 2.6), r, m, seg=14) for y, r, m in ((-.85, .42, "white"), (.1, .30, "alu"), (.85, .36, "white"))]; [ring(A, .43, 0, .1, "frame") for _ in ()]; [A.box((x, -.85, 2.6), (.14, .98, .98), "frame", b=.05, seg=1) for x in (-6, 0, 6 - .1)]
    L = K("lps"); [L.bar((math.cos(a) * 3.2, math.sin(a) * 3.2, 0), (math.cos(a) * .5, math.sin(a) * .5, 62), .22, "red", 6) for a in (PI / 2, PI * 7 / 6, PI * 11 / 6)]
    for k in range(14):
        z0, z1 = k * 4.4, (k + 1) * 4.4; r0, r1 = 3.2 - 2.7 * z0 / 62, 3.2 - 2.7 * z1 / 62; A3 = (PI / 2, PI * 7 / 6, PI * 11 / 6)
        for i in range(3): a, b = A3[i], A3[(i + 1) % 3]; m = "white" if k % 2 else "red"; L.bar((math.cos(a) * r0, math.sin(a) * r0, z0), (math.cos(b) * r1, math.sin(b) * r1, z1), .10, m, 5); L.bar((math.cos(a) * r1, math.sin(a) * r1, z1), (math.cos(b) * r1, math.sin(b) * r1, z1), .10, m, 5)
    L.rod((0, 0, 60), (0, 0, 78), .28, "white", r1=.12, seg=8); L.box((0, 0, 62), (1, 1, .8), "red", b=.05, seg=1)
    M = K("light"); M.box((0, 0, .3), (1.6, 1.6, 1.0), "conc", b=.05, seg=1); M.rod((0, 0, .8), (0, 0, 20), .26, "alu", r1=.16, seg=10); M.box((0, 0, 20.4), (4.4, .3, 1.8), "trim", b=.04, seg=1); [M.box((-1.6 + i * 1.07, -.2, 20.4 + j * .8 - .4), (.8, .12, .6), "lamp", b=0) for i in range(4) for j in range(2)]
    C = K("truck"); C.box((0, 0, 1.0), (9, 2.6, .5), "trim", b=.05, seg=1); [C.rod((x, s * .9, .6), (x, s * 1.35, .6), .6, "rubber", seg=16) for x in (-3.4, -2, 3.2) for s in (-1, 1)]; C.rod((-4.2, 0, 2.5), (1.6, 0, 2.5), 1.25, "white", seg=24); [C.lathe([(1.26, z), (1.3, z), (1.3, z + .2), (1.26, z + .2)], "paint", at(0, 0, 2.5) @ ry(PI / 2), 24) for z in (-3.2, -.6, .9)]; C.box((3.3, 0, 2.2), (2.2, 2.5, 2.1), "paint", b=.18, seg=2); C.box((3.75, 0, 2.6), (1.4, 2.54, .8), "glass", b=.08, seg=1)
    emit("hk_field", [A, L, M, C], 16, 5)


def far():
    begin(); V = K("vab"); V.block((0, 0, 42), (74, 60, 86), "panel", b=.4, step=16); [V.box((x, -30.2, 36), (13, .6, 70), "trim", b=.1, seg=1) for x in (-18, 18)]; [V.box((x, -30.6, 2 + i * 7.6), (12, .3, 6.9), "alu", b=.05, seg=1) for x in (-18, 18) for i in range(9)]; V.box((0, -30.3, 77), (70, .6, 9), "paint", b=0); V.text("SKYHOOK", (0, -30.8, 77), 7, "white", n=(0, -1, 0)); V.block((0, 0, 87), (62, 48, 6), "trim", b=.3, step=16)
    for s in (-1, 1): V.block((s * 52, 0, 13), (32, 44, 28), "conc2", b=.2, step=12); [V.box((s * 52, 0, 5 + i * 6), (32.4, 44.4, 1.6), "glass", b=0) for i in range(4)]
    [V.box((x, -30.4, z), (.6, .3, .6), "lamp", b=0) for x in (-34, 0, 34) for z in (20, 45, 70)]
    P = K("pad2"); P.slab([(-34, 0), (34, 0), (22, 11), (-22, 11)], 40, "conc", o=(0, 0, 0), u=(1, 0, 0), v=(0, 0, 1), b=.2, seg=1); P.lathe([(3.2, 13), (3.2, 60), (2.4, 66), (0, 72)], "white", seg=24); ring(P, 3.2, 30, 3, "trim", 24); [P.lathe([(1.3, 13), (1.3, 34), (0, 39)], "red", at(s * 4.5, 0, 0), 16) for s in (-1, 1)]
    truss(P, (13, 0, 11), (13, 0, 76), 7, 7, 11, "red", .32); P.box((13, 0, 77), (7, 7, 3), "panel", b=.1, seg=1); [P.box((8, 0, z), (9, 1.6, 2), "panel", b=.05, seg=1) for z in (30, 46, 62)]
    B = K("ball"); B.orb((0, 0, 10), 8, "white", 32); [B.bar((math.cos(a) * 7.4, math.sin(a) * 7.4, 0), (math.cos(a) * 7.0, math.sin(a) * 7.0, 11), .4, "frame", 8) for a in [i * PI / 4 for i in range(8)]]; ring(B, 8.0, 9.8, .5, "frame", 32); B.box((0, 0, 18.4), (2, 2, .8), "frame", b=0)
    C = K("crawler"); [C.box((sx * 14, sy * 11, 2.2), (12, 5, 4.4), "trim", b=.8, seg=2) for sx in (-1, 1) for sy in (-1, 1)]; C.block((0, 0, 7), (38, 30, 4.4), "panel", b=.2, step=8); C.box((0, 0, 9.4), (39, 31, .5), "hivis", b=0); C.rail((-19, -15.2, 9.6), (19, -15.2, 9.6), 1.2, 4, .07, "alu"); C.box((-16, -12, 11), (4, 4, 3), "panel", b=.1, seg=1)
    emit("hk_far", [V, P, B, C], 8, 18)


if __name__ == "__main__": run(dict(pad=pad, blocks=blocks, field=field, far=far))
