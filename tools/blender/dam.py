"""CASCADE 洪瀑水壩的場景物件：壩體、溢洪道、渦輪廠房、引水管、水閥塔、岩柱、叢林植被。
骨架與材質名沿用 port.py，另加 rock / leaf / bark。用法：run.sh dam.py cover blocks wall jungle"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from port import *
from hook import ring, sign
NAMES.extend(["rock", "leaf", "bark"]); rnd = random.Random(21)


def boulder(name, w, d, h, seed, cols=56, rows=34, lean=0.0):
    """方盒內的岩柱：橫剖面切出稜面，層狀風化，頂面略小。外形不超出碰撞盒"""
    P = K(name); q = random.Random(seed); bm = bmesh.new(); R = []; ph = [q.uniform(0, 6.28) for _ in range(6)]
    for j in range(rows + 1):
        t = j / rows; z = -1.2 + (h + 1.2) * t; lay = .055 * math.sin(t * 19 + ph[0]) + .05 * math.sin(t * 41 + ph[1]); k = (1 - .30 * t ** 2.2) * (1 - max(0, t - .9) * 3.2) + lay; o = []
        for i in range(cols):
            a = i / cols * 2 * PI; f = 1 / max(abs(math.cos(a)), abs(math.sin(a))) ** .62; g = 1 + .07 * math.sin(a * 3 + ph[2] + t * 2) + .06 * math.sin(a * 7 + ph[3] - t * 3) + .035 * math.sin(a * 13 + ph[4] + t * 9); s = min(1.0, .80 * f * k * g * (1 + q.uniform(-.012, .012) + .05 * math.sin(a * 9 + t * 23 + ph[1]) * math.sin(t * 17 + a * 4)) - .10 * max(0, math.sin(a * 5 + ph[5] + math.sin(t * 6))) ** 6)
            o.append(bm.verts.new((math.cos(a) * w / 2 * s, math.sin(a) * d / 2 * s, z)))
        R.append(o)
    for a, b in zip(R, R[1:]):
        for i in range(cols): bm.faces.new((a[i], a[(i + 1) % cols], b[(i + 1) % cols], b[i]))
    top = bm.verts.new((0, 0, h - .1)); [bm.faces.new((R[-1][i], R[-1][(i + 1) % cols], top)) for i in range(cols)]; P.add(bm, "rock", 62); return P


def cover():
    begin(); A = K("pipe"); r = 2.55; c = at(0, 0, 3.75) @ ry(PI / 2); A.lathe([(r, -9), (r, 9)], "paint", c, 40); A.lathe([(r - .12, -9), (r - .12, 9)], "dark", c, 32)      # 引水管：18×5.6，頂 6.6
    for z in (-8.95, -4.6, -.15, 4.3, 8.6): A.lathe([(r, z), (r + .22, z), (r + .22, z + .35), (r, z + .35)], "frame", c, 40)
    for s in (1, -1): A.lathe([(r + .02, s * 6.9 - .3), (r + .06, s * 6.9 - .3), (r + .06, s * 6.9 + .3), (r + .02, s * 6.9 + .3)], "strip", c, 40); A.lathe([(0, 0), (r + .1, 0), (r + .1, .22), (0, .5)], "panel", at(s * 8.75, 0, 3.75) @ ry(s * PI / 2), 40); A.text("PENSTOCK 3" if s > 0 else "CASCADE", (0, s * (r + .02), 3.95), 1.2, "white", n=(0, s, 0)); [A.bolt((s * 9.0, math.cos(a) * 2.2, 3.75 + math.sin(a) * 2.2), (s, 0, 0), .13, "alu") for a in [i * PI / 6 for i in range(12)]]
    for x in (-6, 0, 6): A.slab([(-2.78, -.6), (2.78, -.6), (2.78, 1.6), (2.4, 2.6), (1.5, 1.7), (-1.5, 1.7), (-2.4, 2.6), (-2.78, 1.6)], 1.3, "conc", o=(x, 0, 0), u=(0, 1, 0), v=(0, 0, 1), b=.05, seg=1)
    A.box((0, 0, 6.35), (17, .9, .08), "frame", b=0); [A.bar((-8 + i * 2, y, 6.3), (-8 + i * 2, y, 6.95), .03, "hivis", 4) for i in range(9) for y in (-.45, .45)]; [A.bar((-8, y, 6.95), (8, y, 6.95), .03, "hivis", 4) for y in (-.45, .45)]; A.box((0, 0, .8), (17.4, 3.4, 1.6), "dark", b=0)
    V = K("valve"); V.lathe([(0, -3.2), (4, -3.2), (4, 1.4), (3.7, 1.8), (0, 1.8)], "conc", seg=40); V.lathe([(3.55, 1.8), (3.55, 9.6), (3.9, 10.4), (3.9, 11.2), (0, 11.2)], "panel", seg=40); V.lathe([(3.4, 11.2), (3.4, 13.8)], "glass", seg=32); V.lathe([(3.95, 13.8), (3.95, 14.5), (3.0, 15.4), (0, 16)], "trim", seg=40)      # 水閥塔 r 4，頂 16
    ring(V, 3.56, 1.9, 1.0, "hivis", 40, .05); ring(V, 3.56, 6.6, 1.0, "paint", 40, .06); ring(V, 3.56, 8.9, .3, "strip", 40, .06); ring(V, 3.96, 14.0, .22, "strip", 40, .05); V.rod((0, 0, 15.8), (0, 0, 22), .18, "alu", r1=.08, seg=8); V.box((0, 0, 22), (.5, .5, .5), "red", b=.03)
    for i in range(8): V.push(rz(i * PI / 4)); V.box((3.55, 0, 5.6), (.3, .4, 7.4), "frame", b=.03, seg=1); V.box((3.42, 0, 12.5), (.16, .2, 2.6), "frame", b=0); V.pop()
    for a in (.4, .4 + PI): V.push(rz(a)); V.rod((3.3, 0, 4.4), (3.95, 0, 4.4), 1.0, "red", seg=24); [V.rod((3.95, math.cos(b) * 0, 4.4), (3.98, math.cos(b) * .9, 4.4 + math.sin(b) * .9), .06, "alu", seg=6) for b in [i * PI / 3 for i in range(6)]]; V.pop()
    emit("dm_cover", [A, V, boulder("rock0", 7, 5.95, 11, 3), boulder("rock1", 7, 5.95, 11, 11), boulder("rock2", 7, 5.95, 11, 27)], 24, 5)


def blocks():
    begin(); T = K("turbine"); building(T, 16, 12, 12, ("GDDG", "WLW", "GDDG", "WLW"), band=(6.3, 7.2)); [T.lathe([(0, 0), (1.9, 0), (1.9, .9), (1.6, 1.4), (0, 1.6)], "paint", at(x, 0, 12), 28) for x in (-4.6, 0, 4.6)]; [ring(T, 1.9, 12.3, .2, "strip", 28, .04) or None for _ in (0,)]; [T.duct([(x, 4.6, 12), (x, 4.6, 13), (x + 2, 4.6, 13), (x + 2, 4.6, 12)], .3, "alu", 10) for x in (-5, 1)]
    sign(T, "TURBINE HALL", 6, 10.4, 1.1, 9.6, "y")
    S = K("switch"); building(S, 14, 10, 11, ("LWSWL", "RWR", "LWWWL", "RWR"), band=(3.6, 4.5)); hvac(S, 3.6, 0, 11, 3, 2.2)
    for x in (-4.6, -2.6, -.6): [S.lathe([(.12, z), (.30, z + .08), (.12, z + .16)], "red", at(x, 0, 11), 12) for z in (.3, .55, .8, 1.05, 1.3, 1.55)]; S.rod((x, 0, 11), (x, 0, 13.1), .1, "alu", seg=6)
    S.bar((-4.6, 0, 13.1), (-.6, 0, 13.1), .06, "alu", 6)
    P = K("intake"); building(P, 8, 18, 11, ("CSC", "GLDLG", "CSC", "GLDLG"), band=(6.3, 7.2)); [P.lathe([(0, 0), (1.3, 0), (1.3, 1.6), (0, 1.9)], "alu", at(0, y, 11), 22) for y in (-6, -2, 2, 6)]; P.box((0, 0, 11.4), (6.4, 16.4, .12), "frame", b=0)
    sign(P, "INTAKE", 4, 9.0, 1.2, 6); sign(S, "SWITCHYARD", 5, 9.9, .85, 6.6, "y")
    emit("dm_blocks", [T, S, P], 24, 5)


def wall():
    """壩體：每節 26 m 寬、70 m 高，面朝 -Y（遊戲裡朝場內）。bay 是牆面，gate 是溢洪道"""
    begin(); H = 70; prof = [(-24, -4), (-22, 0), (-3.2, 52), (-1.0, 58), (-1.0, H), (9, H), (9, -4)]
    def body(P, w, x=0): P.prism([(y, z) for y, z in prof], x - w / 2, x + w / 2, "conc", b=.15, step=13)
    B = K("bay"); body(B, 26)
    for x in (-13, 0): B.slab([(-28.5, -4), (-26.5, 0), (-6.5, 54), (-4.0, 60), (-1, 60), (-1, -4)], 2.6, "conc2", o=(x, 0, 0), u=(0, 1, 0), v=(0, 0, 1), b=.12, seg=1)
    [B.box((x, -.9, 65.4), (4.2, .5, 2.2), "glass", b=0) for x in (-8, -2.6, 2.6, 8)]; B.box((0, 3.5, H + .3), (26, 13.5, .9), "conc2", b=.08, seg=1); B.rail((-13, -3, H + .7), (13, -3, H + .7), 1.3, 3.2, .07, "alu"); [B.rod((x, -2.4, H + .7), (x, -2.4, H + 8), .13, "alu", seg=6) for x in (-6.5, 6.5)]; [B.box((x, -3.4, H + 7.9), (.7, 2.2, .22), "lamp", b=0) for x in (-6.5, 6.5)]
    [B.box((0, -20.5 + k * 6.4, 5 + k * 17.6 - 1.2), (26, .5, .35), "trim", b=0) for k in range(3)]
    G = K("gate"); G.prism([(-26, -4), (-24, 0), (-6, 44), (-2.5, 50), (0, 52), (9, 52), (9, -4)], -13, 13, "conc", b=.15, step=13)
    for x in (-13, 0, 13): G.slab([(-30, -4), (-28, 2), (-9, 52), (-6, H), (9, H), (9, -4)], 2.8, "conc2", o=(x, 0, 0), u=(0, 1, 0), v=(0, 0, 1), b=.12, seg=1)
    for x in (-6.5, 6.5): G.push(at(x, -2.4, 0)); G.cas(-5, 5, 53.6, 63.5, -.6, "red", 2, 3, .12, .3); [G.box((0, .2, z), (10.2, .8, .6), "frame", b=.05, seg=1) for z in (53.4, 57, 60.4, 63.8)]; G.pop(); G.box((x, 1, 67.4), (8, 5, 3), "panel", b=.1, seg=1); [G.bar((x + q, -2.4, 64), (x + q, -1, 69), .1, "rope", 5) for q in (-3.6, 3.6)]
    G.box((0, 3.5, H + .3), (26, 13.5, .9), "conc2", b=.08, seg=1); G.rail((-13, -3, H + .7), (13, -3, H + .7), 1.3, 3.2, .07, "alu"); [G.box((x, 1, H + 3), (3.4, 6, 5), "panel", b=.15, seg=1) for x in (-13, 0, 13)]; [G.box((x, -2.05, H + 3), (2.4, .12, .8), "lamp", b=0) for x in (-13, 0, 13)]
    T = K("dtower"); T.block((0, 0, 44), (15, 15, 92), "conc", b=.3, step=12); T.box((0, 0, 80), (17, 17, 8), "panel", b=.3, seg=1); T.box((0, 0, 80), (17.2, 17.2, 3.4), "glass", b=0); T.box((0, 0, 85), (18.4, 18.4, 1.4), "trim", b=.2, seg=1); T.box((0, 0, 75.4), (17.3, 17.3, .5), "strip", b=0); T.rod((0, 0, 90), (0, 0, 110), .5, "alu", r1=.2, seg=8); T.box((0, 0, 110), (1, 1, 1), "red", b=.05)
    [T.box((s * 7.55, 0, 20 + i * 11), (.2, 3, 6), "glass", b=0) for s in (-1, 1) for i in range(5)]; [T.box((0, s * 7.55, 20 + i * 11), (3, .2, 6), "glass", b=0) for s in (-1, 1) for i in range(5)]
    Y = K("pylon"); [Y.bar((sx * 5, sy * 5, 0), (sx * .9, sy * .9, 40), .3, "alu", 5) for sx in (-1, 1) for sy in (-1, 1)]
    for k in range(7):
        a, b = 5 - 4.1 * k / 7, 5 - 4.1 * (k + 1) / 7; z0, z1 = k * 40 / 7, (k + 1) * 40 / 7
        for i in range(4): Y.push(rz(i * PI / 2)); Y.bar((-a, -a, z0), (b, -b, z1), .13, "alu", 4); Y.bar((a, -a, z0), (-b, -b, z1), .13, "alu", 4); Y.pop()
    for z, w in ((30, 9), (36, 7), (42, 5)): truss(Y, (-w, 0, z), (w, 0, z), .9, .9, 8, "alu", .1); [Y.lathe([(0, 0), (.22, -.2), (.22, -1.8), (0, -2)], "red", at(s * (w - .4), 0, z), 8) for s in (-1, 1)]
    emit("dm_wall", [B, G, T, Y], 12, 16)


def leafcard(P, m, L, w, droop, n=5, mat="leaf"):
    """一片下垂的大葉：中脈凹、兩側抬起，沿 +X 長出去"""
    bm = bmesh.new(); R = []
    for i in range(n + 1): t = i / n; x = L * t; z = L * (.30 * t - droop * t * t); k = w * math.sin(PI * min(1, .08 + t * .92)) ** .8; R.append([bm.verts.new((x, s * k, z + abs(s) * k * .38)) for s in (-1, 0, 1)])
    for a, b in zip(R, R[1:]): bm.faces.new((a[0], a[1], b[1], b[0])); bm.faces.new((a[1], a[2], b[2], b[1]))
    P.push(m); P.add(bm, mat, 60); P.pop()


def jungle():
    begin(); out = []
    for k, (h, r, nb) in enumerate(((17, 5.6, 7), (22, 6.6, 8), (13, 4.8, 6))):                      # 闊葉大樹：主幹、分枝、團狀樹冠
        T = K(f"tree{k}"); q = random.Random(40 + k); bend = q.uniform(-1.4, 1.4); T.rod((0, 0, -1), (bend * .4, 0, h * .45), .62, "bark", r1=.42, seg=10); T.rod((bend * .4, 0, h * .45), (bend, .4, h * .78), .42, "bark", r1=.22, seg=8); [T.slab([(0, 0), (1.9, -.8), (0, 3)], .22, "bark", u=(math.cos(a), math.sin(a), 0), v=(0, 0, 1), b=.03, seg=1) for a in (.3, 2.3, 4.4)]
        for i in range(nb):
            a = i / nb * 6.283 + q.uniform(-.3, .3); d = r * q.uniform(.30, .74); z = h * q.uniform(.52, .95); c = V((bend + math.cos(a) * d, math.sin(a) * d, z)); T.bar((bend * .5, 0, h * .52), c, .13, "bark", 5); s = r * q.uniform(.48, .68)
            bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
            for v in bm.verts: n = 1 + .22 * math.sin(v.co.x * 5 + i) * math.sin(v.co.y * 6 + k) + q.uniform(-.13, .13); v.co = V((v.co.x * s * n, v.co.y * s * n, v.co.z * s * .78 * n)) + c
            T.add(bm, "leaf", 20)
            for j in range(9): b = q.uniform(0, 6.283); e = q.uniform(-.2, .7); p = c + V((math.cos(b) * s * .8, math.sin(b) * s * .8, s * .35 * e)); leafcard(T, at(*p) @ rz(b) @ ry(-e * .6), s * .62, s * .17, .75, 3)
        out.append(T)
    G = K("clump"); q = random.Random(77)                      # 遠坡用的樹冠團：便宜，鋪滿山坡
    for i in range(7):
        a = i * .9; d = 0 if i == 0 else 4.6; s = q.uniform(3.2, 4.8); c = V((math.cos(a) * d, math.sin(a) * d, q.uniform(3.5, 7.5))); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
        for v in bm.verts: n = 1 + q.uniform(-.17, .17); v.co = V((v.co.x * s * n, v.co.y * s * n, v.co.z * s * .95 * n)) + c
        G.add(bm, "leaf", 25)
    out.append(G); P = K("palm"); pts = [(0, 0, -1), (.5, 0, 4), (1.5, 0, 8.5), (2.0, 0, 12.5)]; [P.rod(a, b, .34 - i * .05, "bark", r1=.30 - i * .05, seg=9) for i, (a, b) in enumerate(zip(pts, pts[1:]))]; [leafcard(P, at(2, 0, 12.4) @ rz(i * 6.283 / 13) @ ry(-.25 + (i % 3) * .28), 5.4 - (i % 2) * .8, .62, .62, 6) for i in range(13)]; out.append(P)
    F = K("fern"); [leafcard(F, rz(i * 6.283 / 9 + .1) @ ry(-.55 + (i % 3) * .2), 1.7 + (i % 2) * .5, .26, .75, 4) for i in range(9)]; out.append(F)
    U = K("bush"); q = random.Random(9); [leafcard(U, at(q.uniform(-.8, .8), q.uniform(-.8, .8), 0) @ rz(q.uniform(0, 6.28)) @ ry(-q.uniform(.5, 1.2)), q.uniform(1.2, 2.2), .42, .6, 4) for i in range(16)]; out.append(U)
    R = K("reed"); q = random.Random(4); [R.slab([(-.05, 0), (.05, 0), (.03, 1.3), (0, 1.9)], .012, "leaf", o=(q.uniform(-.6, .6), q.uniform(-.6, .6), -.1), u=(math.cos(a), math.sin(a), 0), v=V((q.uniform(-.25, .25), q.uniform(-.25, .25), 1)).normalized(), b=0) for a in [q.uniform(0, 3.1) for _ in range(16)]]; out.append(R)
    out += [boulder("crag0", 16, 12, 13, 5, 44, 22), boulder("crag1", 22, 15, 20, 8, 48, 26), boulder("peb", 1.6, 1.2, .8, 2, 9, 4)]; emit("dm_jungle", out, 12, 8)


if __name__ == "__main__": run(dict(cover=cover, blocks=blocks, wall=wall, jungle=jungle))
