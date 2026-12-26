"""MERIDIAN PLAZA 子午廣場：未來城市中心的掩體、沿街裙樓、輕軌與天際線。
骨架與燒光流程沿用 cover.py；掩體尺寸由 js/maps.js 的 props 決定。用法：run.sh city.py cover far"""
import sys, pathlib
from math import sin, cos
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import math, cover
from cover import *

cover.NAMES2 += [n for n in "shop core win band".split() if n not in cover.NAMES2]
FL = 3.6; P0 = 5.6                                                          # 樓高、裙樓頂


def leaves(P, c, d, n, rnd, size=.17):
    """綠籬：長方體表面撒葉片，頂面與四側；外形不超出 d"""
    (cx, cy, cz), (w, l, h) = c, d; bm = bmesh.new(); A = [("t", w * l), ("x", l * h * 2), ("y", w * h * 2)]; T_ = sum(a for _, a in A)
    for _ in range(n):
        k = rnd.random() * T_; u, v, s = rnd.uniform(-.5, .5), rnd.uniform(-.5, .5), rnd.choice((-1, 1)); i = rnd.uniform(-.09, .0)
        if k < A[0][1]: p, m = V((u * w, v * l, h / 2 + i)), V((0, 0, 1))
        elif k < A[0][1] + A[1][1]: p, m = V((s * (w / 2 + i), u * l, v * h)), V((s, 0, .4))
        else: p, m = V((u * w, s * (l / 2 + i), v * h)), V((0, s, .4))
        m = (m + V((rnd.uniform(-.8, .8), rnd.uniform(-.8, .8), rnd.uniform(-.5, .8)))).normalized(); q = m.to_track_quat("Z", "Y").to_matrix() @ M.Rotation(rnd.uniform(0, 6.3), 3, "Z"); z = size * rnd.uniform(.7, 1.3)
        bm.faces.new([bm.verts.new(V((cx, cy, cz)) + p + q @ V((x * z, y * z, 0))) for x, y in ((-.9, 0), (0, -.45), (.9, 0), (0, .45))])
    P.block((cx, cy, cz), (w - .22, l - .22, h - .12), "leaf", b=.08, step=.7); P.add(bm, "leaf")


def screen(P, c, d, mat="holo"):
    """看板：UV 以看板中心為原點（公尺），圖形才會置中"""
    o = P.box(c, d, mat, b=0)
    for q in o.data.uv_layers.active.data: q.uv[0] -= c[0] if mat == "holo2" and d[0] > .5 else 0; q.uv[1] -= c[2]


def piers(P, w, d, h, pw, L="strip", T="team"):
    """四角石柱：識別色腰帶、從地到頂的角燈"""
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * (w / 2 - pw / 2), sy * (d / 2 - pw / 2); P.oct(cx, cy, pw, pw, .6, .95, "dark"); P.oct(cx, cy, pw, pw, .95, 3.2, T); P.oct(cx, cy, pw - .05, pw - .05, 3.2, 3.32, "dark"); P.oct(cx, cy, pw, pw, 3.32, P0, "stone"); P.oct(cx, cy, pw - .06, pw - .06, P0, h - .9, "frame", step=2.4); P.oct(cx, cy, pw, pw, h - .9, h - .02, "stone")
            P.corner(sx * w / 2, sy * d / 2, sx, sy, .95, h - .5, L, w=.13)


def podium(P, k, half, L, rnd):
    """裙樓一面：櫥窗、石材面板、入口。局部 -Y 朝外"""
    P.push(rz(k * PI / 2) @ at(0, -half, 0)); n = max(1, round(L / 3.3)); q = L / n; door = n // 2 if k % 2 == 0 else -1
    for i in range(n):
        x = -L / 2 + (i + .5) * q; w = q - .34
        if i: P.block((x - q / 2, .16, 2.75), (.42, .32, 4.3), "stone", b=.05, step=1.4); P.box((x - q / 2, .005, 3.4), (.10, .04, 1.5), "lamp", b=0)
        if i == door: P.box((x, .42, 2.55), (w, .05, 3.9), "shop", b=0); [P.box((x + s * (w / 2 - .09), .14, 2.55), (.18, .5, 3.9), "brass", b=.02) for s in (-1, 1)]; P.box((x, .36, 2.2), (.07, .1, 3.2), "frame", b=0); P.box((x, .36, 3.8), (w, .1, .09), "frame", b=0); P.box((x, .12, 4.42), (w, .46, .20), "brass", b=.02); P.box((x, .06, 4.28), (w - .4, .22, .05), "lamp", b=0)
        elif w < 1.9 or (i + k) % 4 == 3: P.block((x, .14, 2.6), (w, .16, 3.9), "stone", b=.03, step=1.2); [P.box((x, .05, z), (w - .3, .03, .04), "dark", b=0) for z in (1.6, 2.6, 3.6)]
        else: P.box((x, .30, 2.75), (w, .05, 3.7), "shop", b=0); [P.box((x + j * w / 4, .24, 2.75), (.055, .12, 3.7), "frame", b=0) for j in (-2, 0, 2)]; P.box((x, .22, 3.72), (w, .12, .07), "frame", b=0); P.block((x, .14, .75), (w, .34, .34), "stone", b=.03, step=1.4)
    P.block((0, .20, 5.08), (L, .40, .72), "stone", b=.05, step=1.5); P.box((0, .02, 4.70), (L, .10, .06), "lamp", b=0); P.box((0, .03, 5.5), (L, .12, .10), "brass", b=.02); P.pop()


def upper(P, k, half, L, h, v, rnd):
    """塔身立面，每款一種語彙"""
    P.push(rz(k * PI / 2) @ at(0, -half, 0)); a, b = P0, h - 1.0; H = b - a; nf = max(1, round(H / FL)); f = H / nf; Z = [a + f * i for i in range(nf + 1)]
    P.box((0, .34, (a + b) / 2), (L, .05, H), "glass", b=0); n = max(2, round(L / 1.35)); q = L / n
    if v in (0, 3):
        for z in Z[1:-1]: P.box((0, .28, z), (L, .16, .42), "panel", b=.02); P.box((0, .18, z + .22), (L, .10, .05), "frame", b=0)
        for i in range(1, n): P.box((-L / 2 + i * q, .16 if v == 0 else .26, (a + b) / 2), (.07, .36 if v == 0 else .14, H), "steel" if v == 0 else "frame", b=0)
    if v == 3:                                                            # 斜撐外骨
        m = max(1, round(L / 5.6)); w = L / m
        for j in range(0, nf - 1, 2):
            for i in range(m): x = -L / 2 + (i + .5) * w; [P.bar((x + s * w / 2, .12, Z[j] + .1), (x, .12, Z[min(j + 2, nf)] - .1), .13, "stone", seg=8) for s in (-1, 1)]
        [P.box((0, .10, z), (L, .16, .22), "stone", b=.03) for z in Z[::2][1:]]
    if v == 1:
        for z in Z[:-1]: P.block((0, .15, z + .55), (L, .30, 1.1), "stone", b=.05, step=1.8); P.box((0, .02, z + 1.14), (L, .10, .05), "brass", b=0); P.box((0, .14, z - .03), (L, .10, .05), "lamp", b=0)
        for i in range(1, n): P.box((-L / 2 + i * q, .27, (a + b) / 2), (.06, .12, H), "frame", b=0)
    if v == 2:
        m = max(2, round(L / 3.1)); w = L / m; [P.block((-L / 2 + i * w, .16, (a + b) / 2), (.55, .32, H), "stone", b=.04, step=1.8) for i in range(1, m)]; [P.block((0, .20, z), (L, .24, .5), "stone", b=.04, step=1.8) for z in Z[1:-1]]; [P.box((-L / 2 + (i + .5) * w, .28, (a + b) / 2), (.06, .1, H), "frame", b=0) for i in range(m)]
        if k % 2 == 0: W_ = min(L - 1.4, 9.0); P.box((0, .06, a + 5.6), (W_ + .5, .30, 8.4), "frame", b=.05); screen(P, (0, -.09, a + 5.6), (W_, .05, 7.9))
    if v == 4:
        [P.box((0, .14, a + .3 + i * .6), (L, .30, .05), "steel", b=0) for i in range(int(H / .6))]; [P.box((-L / 2 + i * L / max(1, round(L / 4)), .13, (a + b) / 2), (.16, .30, H), "frame", b=.02) for i in range(1, max(1, round(L / 4)))]
        if L > 9: P.box((L * .28, .03, (a + b) / 2), (1.9, .28, H - .8), "frame", b=.04); screen(P, (L * .28, -.10, (a + b) / 2), (1.5, .05, H - 1.2), "holo2")
    if v == 5:
        m = max(2, round(L / 2.4)); w = L / m
        for i in range(m + 1): P.oct(-L / 2 + i * w, .20, .62, .40, a, b, "stone", .14, .03, 2.0)
        for i in range(m): x = -L / 2 + (i + .5) * w; P.box((x, .30, a + H * .5), (w - .6, .12, .5), "brass", b=.02); P.box((x, .16, b - .12), (w - .7, .10, .06), "lamp", b=0)
    P.block((0, .20, h - .62), (L, .40, .76), "stone" if v != 0 else "panel", b=.05, step=1.8); P.box((0, .0, h - .86), (L, .06, .10), "strip0" if v % 2 else "strip", b=0); P.pop()


def city_block(p):
    P = C(p["key"]); w, d, h, v = p["w"], p["d"], p["h"], p.get("v", 0); rnd = random.Random(p["key"]); pw = 1.0
    P.block((0, 0, -1.5), (w, d, 4.2), "conc", b=.06, step=1.5); P.box((0, 0, (h + .4) / 2), (w - .96, d - .96, h - 1.2), "dark", b=0); piers(P, w, d, h, pw)
    for k in range(4): F, H = (w, d) if k % 2 == 0 else (d, w); podium(P, k, H / 2 - .02, F - pw * 2, rnd); upper(P, k, H / 2 - .02, F - pw * 2, h, v, rnd)
    P.box((0, 0, h - .55), (w - .6, d - .6, .1), "conc2", b=0); P.box((0, 0, h - .30), (w * .42, d * .42, .56), "panel", b=.05); P.rod((w * .18, d * .1, h - .4), (w * .18, d * .1, h + 4), .06, "steel", r1=.03, seg=6); P.box((w * .18, d * .1, h + 4.05), (.16, .16, .22), "heat", b=.02)
    return P


def media(p):
    """高牆：一面是全息看板、一面是石材格柵與垂直綠牆"""
    P = C(p["key"]); w, d, h = p["w"], p["d"], p["h"]; X, D = w / 2, d / 2; pw = .95; iw = w - pw * 2; rnd = random.Random(5)
    P.block((0, 0, -1.4), (w, d, 4.2), "conc", b=.06, step=1.2); P.block((0, 0, (h + .2) / 2), (iw + .1, d - .62, h - 1.0), "dark", b=.01, step=1.6)
    for sx in (-1, 1): P.edgepost(sx, X, D, .55, h, "city", w=pw, code="M%d" % round(w)); P.box((sx * (X + .06), 0, 6.9), (.06, D * 1.16, 6.2), "frame", b=.02); screen(P, (sx * (X + .10), 0, 6.9), (.04, D * .96, 5.9), "holo2")
    P.block((0, 0, h - .32), (iw + .06, d - .06, .64), "stone", b=.05, step=1.4); [P.box((0, s * (D - .06), h - .70), (iw - .1, .08, .07), "lamp", b=0) for s in (-1, 1)]
    P.block((0, D - .20, 6.55), (iw - .1, .34, 6.7), "frame", b=.05, step=1.6); screen(P, (0, D - .015, 6.55), (iw - .55, .04, 6.25)); P.text("MERIDIAN", (iw / 2 - 2.35, D + .02, 4.0), .62, "strip0", n=(0, 1, 0))
    n = 5; q = iw / n
    for i in range(n): x = -iw / 2 + (i + .5) * q; P.block((x, D - .20, 1.85), (q - .14, .30, 2.4), "stone", b=.04, step=1.0); P.box((x, D - .04, 1.0), (q - .6, .05, .08), "lamp", b=0); [P.box((x, D - .045, z), (q - .5, .03, .035), "dark", b=0) for z in (1.6, 2.2)]
    g = iw * .42
    for s in (-1, 1):
        L = (iw - g) / 2; cx = s * (g / 2 + L / 2); m = 4
        for i in range(m): x = cx - L / 2 + (i + .5) * L / m; P.block((x, -D + .18, (h + .0) / 2), (L / m - .16, .32, h - 1.5), "stone", b=.04, step=1.3); P.box((x + L / m / 2, -D + .30, (h) / 2), (.05, .05, h - 2.2), "lamp" if i % 2 == 0 else "dark", b=0)
        P.box((s * (g / 2), -D + .14, h / 2), (.12, .30, h - 1.4), "brass", b=.02)
    P.block((0, -D + .22, 1.0), (g - .2, .40, .9), "stone", b=.04, step=1.0); leaves(P, (0, -D + .24, 5.75), (g - .25, .46, 8.4), 2600, rnd, .19); return P


def planter(p):
    """半牆：石材花台、頂緣橫燈、修剪過的綠籬"""
    P = C(p["key"]); w, d, h = p["w"], p["d"], p["h"]; X = w / 2; T, L = ("team0", "strip0") if p["mid"] else ("team", "strip"); e = .72; iw = w - e * 2; n = max(2, round(iw / 2.4)); q = iw / n; z1 = 2.75
    for i in range(n):
        x = -iw / 2 + (i + .5) * q; P.block((x, 0, -.35), (q - .03, d, 6.2), "stone", b=.05, step=1.0)
        for s in (-1, 1): [P.box((x, s * d / 2, z), (q - .3, .03, .04), "dark", b=0) for z in (.9, 1.6)]; P.box((x, s * (d / 2 - .01), .35), (q - .7, .05, .07), "lamp", b=0)
    P.box((0, 0, z1 + .02), (iw, d + .10, .14), "brass", b=.03); [P.box((0, s * (d / 2 - .0), z1 - .13), (iw, .08, .11), L, b=0) for s in (-1, 1)]; leaves(P, (0, 0, (z1 + h) / 2 + .02), (iw - .06, d - .16, h - z1), int(iw * 200), random.Random(int(w)))
    for sx in (-1, 1):
        cx = sx * (X - e / 2); P.oct(cx, 0, e, d, -3.4, .6, "conc2"); P.oct(cx, 0, e, d - .04, .6, h - .5, T); P.oct(cx, 0, e - .04, d - .1, h - .5, h - .42, "dark"); P.oct(cx, 0, e, d - .04, h - .42, h, "stone"); [P.corner(sx * X, s * (d / 2 - .02), sx, s, .75, h - .6, L) for s in (-1, 1)]; P.box((sx * X, 0, 1.9), (.05, .8, 1.5), "stone", b=.015); P.box((sx * (X + .02), 0, 1.9), (.04, .5, .10), L, b=0)
    return P


def beacon(p):
    """光柱：石座、識別色腰帶、直鰭之間透出光"""
    P = C(p["key"]); r, h = p["r"], p["h"]; T, L = ("team0", "strip0") if p["mid"] else ("team", "strip"); S = 40
    P.lathe([(r, -3.6), (r, .7), (r - .1, .85), (r - .2, .85)], "stone", seg=S); P.lathe([(r - .10, .85), (r - .04, .95), (r - .04, 3.0), (r - .10, 3.1)], T, seg=S); P.lathe([(r - .42, 3.1), (r - .42, h - 1.5)], "panel", seg=S); P.lathe([(r - .4, h - 1.6), (r - .02, h - 1.5), (r - .02, h - .12), (r - .12, h), (0, h)], "stone", seg=S)
    for z in (3.2, h - 1.66): P.lathe([(r - .5, z - .10), (r, z - .10), (r, z + .10), (r - .5, z + .10)], "brass", seg=S)
    for z in (3.42, 8.3, h - 1.9): P.lathe([(r - .5, z - .07), (r - .08, z - .07), (r - .08, z + .07), (r - .5, z + .07)], L, seg=S)
    for i in range(20): a = 2 * PI * i / 20; P.push(rz(a) @ at(r - .22, 0, 0)); P.box((0, 0, (h + 1.5) / 2), (.42, .10, h - 5.0), "stone" if i % 5 else "brass", b=.02); P.pop(); a += PI / 20; P.push(rz(a) @ at(r - .40, 0, 0)); P.box((0, 0, (h + 1.5) / 2), (.04, .12, h - 6), "cool", b=0) if i % 2 == 0 else None; P.pop()
    return P


def energy(p):
    """子午核心：四根角柱夾著能量柱。外框就是碰撞盒，中間那面是真的視差"""
    P = C(p["key"]); w, h = p["w"], p["h"]; X = w / 2; P.block((0, 0, -1.2), (w, w, 4.0), "stone", b=.10, step=1.0); P.block((0, 0, 1.1), (w - .3, w - .3, .7), "frame", b=.06, step=1.0); P.box((0, 0, 1.5), (w - .5, w - .5, .10), "strip0", b=0)
    for k in range(4): P.push(rz(k * PI / 2)); P.box((0, -X + .55, 4.6), (w - 1.6, .04, 6.2), "core", b=0); [P.box((x, -X + .42, 4.6), (.07, .18, 6.2), "brass", b=.01) for x in (-1.1, 0, 1.1)]; [P.box((0, -X + .40, z), (w - 1.6, .16, .08), "brass", b=.01) for z in (3.0, 6.2)]; P.box((0, -X + .04, .42), (w - 1.4, .06, .08), "strip0", b=0); P.text("0°", (0, -X + .10, 8.32), .55, "mark", n=(0, -1, 0)); P.pop()
    for sx in (-1, 1):
        for sy in (-1, 1): cx, cy = sx * (X - .5), sy * (X - .5); P.oct(cx, cy, 1, 1, .7, 7.8, "stone"); P.oct(cx, cy, 1.04, 1.04, 2.4, 2.6, "brass"); P.oct(cx, cy, 1.04, 1.04, 6.7, 6.9, "brass"); P.corner(sx * X, sy * X, sx, sy, .9, 7.6, "strip0", w=.14)
    P.block((0, 0, 8.32), (w - .1, w - .1, 1.0), "panel", b=.08, step=1.0); P.box((0, 0, 7.78), (w - .3, w - .3, .10), "strip0", b=0); P.lathe([(2.2, 8.8), (2.2, 8.95), (1.6, 9.0), (1.6, 8.9)], "brass", seg=40); P.lathe([(1.55, 8.9), (0, 8.92)], "strip0", seg=40); return P


def terrace():
    P = C("wall"); P.block((0, -.42, -4.0), (3.97, .84, 7.7), "stone", b=.05, step=1.0); P.block((0, -.42, .02), (4.0, 1.0, .30), "stone", b=.05, step=1.0); P.box((0, .09, -.02), (3.96, .05, .10), "strip", b=0); P.box((0, .02, -.30), (3.96, .06, .06), "brass", b=0); [P.box((0, .01, z), (3.96, .03, .04), "dark", b=0) for z in (-1.2, -2.2, -3.2)]; P.box((0, .02, -3.62), (2.6, .05, .08), "lamp", b=0); P.box((-1.99, .02, -4), (.12, .12, 7.6), "frame", b=.02)
    Q = C("cap"); Q.oct(0, 0, 1.5, 1.5, -8, .10, "stone", .2); Q.oct(0, 0, 1.6, 1.6, .10, .20, "stone", .22, .03); Q.oct(0, 0, 1.56, 1.56, -.12, -.02, "strip", .2, 0); return [P, Q]


def cover_set():
    start(); F = dict(tall=media, mid=planter, pillar=beacon, block=city_block, core=energy); emit2("ct_cover", [F[p["k"]](p) for p in spec("city")] + terrace(), True, 24)


# ---------- 場外：沿街裙樓、輕軌、行道樹、塔樓 ----------
def street(i):
    """12 × 14 × 13 裙樓，+Y 朝廣場"""
    P = C("pod%d" % i); rnd = random.Random(i); P.push(rz(PI)); n = 3; q = 4.0; h = (13, 12, 14)[i]
    P.block((0, 7.3, h / 2 - .6), (12, 13.4, h + .8), "conc2", b=.05, step=3); P.block((0, .3, -.4), (12, .9, 2.0), "stone", b=.05, step=1.6)
    for j in range(n):
        x = -6 + (j + .5) * q; P.block((x - q / 2, .25, 5.4), (.7, .9, h - 2.6), "stone", b=.06, step=1.6); P.box((x, .55, 3.0), (3.3, .05, 4.4), "shop", b=0); [P.box((x + s * .83, .48, 3.0), (.06, .12, 4.4), "frame", b=0) for s in (-1, 0, 1)]; P.box((x, .45, 4.2), (3.3, .14, .08), "frame", b=0)
        if i == 0: P.box((x, .50, 8.3), (3.3, .05, 4.2), "glass", b=0); [P.box((x + s * .55, .36, 8.3), (.08, .4, 4.2), "brass", b=0) for s in (-2, -1, 0, 1, 2)]
        if i == 2: P.box((x, .50, 9.0), (3.3, .05, 5.4), "glass", b=0); [P.box((x, .30, 6.7 + k * .55), (3.3, .4, .06), "steel", b=0) for k in range(10)]
    if i == 1: P.box((0, .05, 8.2), (10.6, .5, 4.6), "frame", b=.06); screen(P, (0, -.22, 8.2), (10.2, .05, 4.2))
    P.block((0, -.35, 5.6), (12, 1.9, .34), "stone", b=.05, step=1.6); P.box((0, -1.22, 5.6), (12, .08, .10), "lamp", b=0); P.box((0, -.4, 5.41), (11, .5, .05), "lamp", b=0); P.block((0, .25, h - .4), (12, 1.1, .9), "stone", b=.06, step=1.6); P.box((0, -.32, h - .75), (12, .06, .10), "strip0", b=0); leaves(P, (0, 1.6, h + .45), (11.4, 1.2, .9), 500, rnd, .28); P.pop(); return P


def viaduct():
    P = C("rail"); P.block((0, 0, -.5), (12, 5.2, .9), "stone", b=.08, step=2.0); P.block((0, 0, -1.3), (12, 2.4, .8), "stone", b=.10, step=2.0); [P.block((0, s * 2.5, .35), (12, .22, .9), "stone", b=.04, step=2.0) for s in (-1, 1)]; [P.box((0, s * 2.63, .1), (12, .05, .12), "cool", b=0) for s in (-1, 1)]; P.box((0, 0, .1), (12, .9, .5), "frame", b=.04); P.oct(0, 0, 1.8, 1.8, -6, -1.6, "stone", .4, .04, 2)
    T_ = C("train")
    for j in (-1, 0, 1):
        T_.block((j * 13, 0, 2.15), (12.5, 2.9, 2.9), "shell", b=.42, step=3); T_.box((j * 13, 0, 2.5), (11.6, 2.98, 1.1), "win", b=.02); T_.box((j * 13, 0, 1.25), (12.2, 2.97, .10), "cool", b=0); T_.box((j * 13, 0, .75), (11.2, 1.6, .5), "dark", b=.05)
        if j < 1: T_.box((j * 13 + 6.5, 0, 2.1), (.7, 2.3, 2.3), "dark", b=.05)
    [T_.box((s * 19.2, 0, 2.55), (.2, 2.1, 1.0), "glass", b=.05) for s in (-1, 1)]; return [P, T_]


def tree():
    P = C("tree"); rnd = random.Random(3); P.rod((0, 0, -.2), (.1, .05, 3.0), .15, "wood", r1=.10, seg=8); P.block((0, 0, .25), (2.0, 2.0, .7), "stone", b=.06, step=1)
    for i in range(7): a = i * 2.4; r = .5 + .22 * (i % 3); P.rod((.1, .05, 2.4 + i * .12), (cos(a) * r * 1.6, sin(a) * r * 1.6, 4.0 + (i % 3) * .5), .06, "wood", r1=.02, seg=5)
    bm = bmesh.new()
    for _ in range(1900):
        a, u = rnd.uniform(0, 6.283), rnd.uniform(-1, 1); R_ = rnd.random() ** .33; c = V((cos(a) * math.sqrt(1 - u * u), sin(a) * math.sqrt(1 - u * u), u * .82)) * R_ * (1.75 + .35 * sin(a * 3 + u * 4)) + V((0, 0, 4.7)); m = (c - V((0, 0, 4.3)) + V([rnd.uniform(-1, 1) for _ in range(3)])).normalized(); q = m.to_track_quat("Z", "Y").to_matrix() @ M.Rotation(rnd.uniform(0, 6.3), 3, "Z"); z = rnd.uniform(.14, .25); bm.faces.new([bm.verts.new(c + q @ V((x * z, y * z, 0))) for x, y in ((-.9, 0), (0, -.5), (.9, 0), (0, .5))])
    P.add(bm, "leaf"); Q = C("post"); Q.oct(0, 0, .55, .55, -.2, .7, "stone", .1); Q.oct(0, 0, .26, .26, .7, 8.6, "frame", .06, .01, 3); Q.box((0, 1.0, 8.6), (.22, 2.5, .14), "frame", b=.03); Q.box((0, 1.3, 8.51), (.14, 1.6, .05), "lamp", b=0); Q.box((.14, 0, 3.6), (.03, .10, 5.0), "strip", b=0); Q.box((-.14, 0, 3.6), (.03, .10, 5.0), "strip", b=0)
    K = C("curb"); K.block((0, 0, .1), (5.9, .7, 1.5), "stone", b=.06, step=1.2); K.box((0, .36, .62), (5.6, .05, .10), "strip", b=0); K.box((0, 0, .90), (5.9, .5, .10), "brass", b=.02); return [P, Q, K]


def tower(i):
    """周邊塔樓：量體退縮、樓板線、頂冠光帶"""
    P = C("tw%d" % i); H = (74, 96, 62, 118)[i]; W_ = (24, 22, 30, 26)[i]; S_ = [[(0, .55, 1), (.55, 1, .78)], [(0, 1, 1)], [(0, .35, 1), (.35, .75, .82), (.75, 1, .6)], [(0, .7, 1), (.7, .9, .8), (.9, 1, .55)]][i]
    for a, b, k in S_:
        z0, z1, w = H * a - (4 if a == 0 else 0), H * b, W_ * k; P.box((0, 0, (z0 + z1) / 2), (w, w, z1 - z0), "glass", b=0); n = int((z1 - max(z0, 0)) / (FL * (2 if i % 2 else 1)))
        for j in range(1, n + 1): P.box((0, 0, max(z0, 0) + (z1 - max(z0, 0)) * j / n - .3), (w + .5, w + .5, .5), "stone" if i % 2 == 0 else "panel", b=0)
        m = round(w / 3.4)
        for s in (-1, 1):
            for j in range(m + 1): t = -w / 2 + j * w / m; P.box((t, s * (w / 2 + .1), (z0 + z1) / 2), (.35, .5, z1 - z0), "steel" if i % 2 else "stone", b=0); P.box((s * (w / 2 + .1), t, (z0 + z1) / 2), (.5, .35, z1 - z0), "steel" if i % 2 else "stone", b=0)
            for t in (-1, 1): P.box((s * (w / 2 + .28), t * (w / 2 + .28), (z0 + z1) / 2), (.3, .3, z1 - z0), "band", b=0)
        P.box((0, 0, z1 + .4), (w + .8, w + .8, 1.4), "panel", b=.1); P.box((0, 0, z1 - .5), (w + .9, w + .9, .35), "band", b=0)
    if i in (1, 3): P.box((0, W_ / 2 + .55, H * .62), (W_ * .5, .4, H * .3), "frame", b=.1); screen(P, (0, W_ / 2 + .8, H * .62), (W_ * .46, .1, H * .28))
    P.rod((0, 0, H), (0, 0, H + 14), .3, "steel", r1=.1, seg=6); P.box((0, 0, H + 14), (.7, .7, .7), "heat", b=0); return P


def far():
    start(); S = C("slab"); S.box((0, 0, .5), (1, 1, 1), "win", b=0); emit2("ct_far", [street(i) for i in range(3)] + viaduct() + tree() + [tower(i) for i in range(4)] + [S], True, 16)


JOBS2 = dict(cover=cover_set, far=far)
if __name__ == "__main__":
    for k in [a for a in sys.argv[sys.argv.index("--") + 1:] if a in JOBS2] if "--" in sys.argv else JOBS2: JOBS2[k](); print("EXPORT-DONE", k)
