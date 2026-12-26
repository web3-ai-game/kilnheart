"""伴機產生器：8 架，一架一個函式。機首朝 +Y，樞紐在機身中心，翼展約 2.4 m。
輸出與武器同一套命名（gun_w_<id>），遊戲端直接用武器的載入、釋放與骨架表。
用法（一律經 run.sh 排隊）：run.sh wings.py preview DIR id…
                          run.sh wings.py bake id…"""
import sys, pathlib, json
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from guns import *

AY = rx(-PI / 2)                                      # lathe 的軸轉到機首方向
P2 = lambda n: 2 * PI / n


def ringy(g, R, r, y, mat, seg=48, sq=1.0):
    """環面朝前的圓環"""
    g.lathe([(R + math.cos(a * PI / 4) * r, math.sin(a * PI / 4) * r * sq) for a in range(9)], mat, at(0, y, 0) @ AY, seg, smooth=50)


def wing(g, pts, z=0, th=.09, mat="skin", inner="trim", tilt=0, x=0, k=.62, glow=None):
    """水平翼面：底板、內嵌板、翼緣發光線。pts 是 (X, Y)"""
    g.push(at(x, 0, z) @ ry(tilt)); c = [sum(p[i] for p in pts) / len(pts) for i in (0, 1)]; sc = lambda f: [(c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f) for p in pts]
    g.slab(pts, th * .55, "frame", u=X, v=Y, b=.01); g.slab(sc(.94), th, mat, u=X, v=Y, b=.016); g.slab(sc(k), th * 1.32, inner, u=X, v=Y, b=.01)
    for p in sc(.80): g.bolt((p[0], p[1], th * .5), Z, .018, "steel")
    if glow: a, b = V((*glow[0], th * .5)), V((*glow[1], th * .5)); g.rod(a, b, .022, "glow", seg=8, bev=.003)
    g.pop()


def eye(g, z, y, r):
    """鏡頭：武器用的鏡圈會蓋住芯，這裡在外側再放一顆發光鏡片"""
    g.lens(0, z, y, r); g.lathe([(r * 1.08, 0), (r * .86, r * .16), (r * .50, r * .27), (0, r * .32)], "glow", at(0, y - r * .27, z) @ AY, 28)


def jet(g, x, y, z, r, L=.34):
    g.flue((x, y, z), (x, y - L, z), r); g.rod((x, y - L * .55, z), (x, y - L * .5, z), r * .72, "glow", seg=16, bev=.002)


def wren(g):        # 維修：橢圓艙身、兩側涵道風扇、一對焊臂
    g.lathe([(0, -.82), (.26, -.80), (.42, -.62), (.53, -.20), (.53, .18), (.44, .50), (.34, .64), (0, .64)], "frame", AY, 32, smooth=40)
    for i in range(8):                                # 分片外殼
        g.push(ry(i * PI / 4 + PI / 8)); g.slab([(-.66, .43), (-.20, .55), (.20, .55), (.52, .45), (.52, .40), (-.66, .37)], .36, "skin" if i not in (0, 7) else "trim", b=.02); g.bolt((.12, .0, .555), Z, .018, "steel"); g.bolt((-.12, .0, .555), Z, .018, "steel"); g.pop()
    ringy(g, .565, .035, -.36, "acc"); eye(g, .02, .86, .25); g.box((0, -.05, .60), (.20, .74, .12), "acc", b=.03); [g.box((0, -.05, .665), d, "mark", b=.004) for d in ((.05, .24, .02), (.14, .08, .02))]
    def side():
        g.rod((.48, -.02, .10), (.86, -.02, .14), .085, "gun", seg=16); g.box((.66, -.02, .13), (.24, .22, .16), "trim", b=.03); g.push(at(1.24, -.02, .14))
        g.lathe([(.40, -.17), (.47, -.19), (.53, -.10), (.53, .08), (.47, .16), (.40, .14), (.40, -.17)], "skin", seg=40, smooth=35); g.lathe([(.535, -.05), (.56, -.04), (.56, .02), (.535, .03)], "acc", seg=40); g.lathe([(.385, -.02), (.405, -.02), (.405, .03), (.385, .03), (.385, -.02)], "glow", seg=40)
        g.lathe([(0, -.13), (.09, -.12), (.11, -.02), (.09, .10), (0, .15)], "steel", seg=20); [(g.push(rz(i * P2(7))), g.slab([(.08, -.045), (.40, -.075), (.40, .035), (.08, .05)], .018, "gun", o=(0, 0, .0), u=X, v=(0, .85, .5), b=.004), g.pop()) for i in range(7)]; [(g.push(rz(i * PI / 2 + .4)), g.box((.25, 0, -.12), (.32, .035, .05), "frame", b=.01), g.pop()) for i in range(4)]; g.pop()
        g.ram((.26, .10, -.46), (.44, .62, -.60), .055); g.drum(.36, .52, .62, -.60, .085); g.rod((.44, .62, -.60), (.30, 1.10, -.46), .045, "steel", r1=.032, seg=14); g.rod((.33, 1.00, -.49), (.29, 1.12, -.455), .055, "copper", seg=14); g.rod((.29, 1.12, -.455), (.275, 1.18, -.44), .022, "glow", seg=10); g.hose((.24, .0, -.48), (.42, .30, -.72), (.42, .60, -.70), (.33, .96, -.50), r=.018)
        g.tank((.30, -.62, .36), (.30, -.05, .50), .10, "acc")
    g.mirror(side); jet(g, 0, -.74, -.04, .19); g.box((0, -.10, -.56), (.34, .60, .12), "trim", b=.03); g.fins((0, -.42, -.50), (.30, .30, .12), 5); g.muz.append((0, 1.18, -.44))


def tern(g):        # 點射：雙管機砲、後掠翼、V 尾
    g.recv(-.78, .62, .30, -.24, .27, nose=.24, fr=.72); eye(g, .04, .88, .13); g.box((0, .02, .33), (.24, .84, .12), "acc", b=.035); g.box((0, .30, .40), (.10, .34, .05), "glow", b=.01)
    def side():
        wing(g, [(.22, .34), (.98, -.18), (1.46, -.80), (1.40, -.98), (.92, -.66), (.22, -.52)], .04, .09, "skin", "trim", -.14, glow=((.42, .16), (1.30, -.66)))
        g.rod((1.42, -1.08, .24), (1.42, -.42, .24), .06, "trim", r1=.03, seg=14); g.rod((1.42, -.42, .24), (1.42, -.22, .24), .012, "steel", seg=8)
        g.push(at(.24, -.62, .24) @ ry(.52)); g.slab([(-.22, 0), (.16, 0), (-.18, .56), (-.36, .60)], .05, "acc", b=.014); g.slab([(-.14, .06), (.06, .06), (-.18, .42), (-.26, .44)], .066, "trim", b=.008); g.pop()
        g.bore(.17, -.38, -.05, 1.36, .058); g.box((.17, -.22, -.38), (.22, .52, .22), "frame", b=.03); g.box((.17, -.20, -.51), (.16, .34, .06), "brass", b=.01); g.belt([(.29, -.40, -.36), (.42, -.36, -.20), (.38, -.32, .0)], 7, .028, .22)
        jet(g, .16, -.74, .02, .12)
    g.mirror(side); g.stripes(.335, -.30, .05, .30, .10, 4)


def halcyon(g):     # 補彈：兩側大彈鼓、中央給彈臂、機背起重爪
    g.recv(-.72, .56, .32, -.30, .30); eye(g, .10, .80, .15); g.box((0, .02, .37), (.30, .80, .12), "trim", b=.03)
    def side():
        g.magdrum((.80, -.08, .02), .46, .54, "y", "skin"); g.rod((.30, -.08, .02), (.52, -.08, .02), .13, "gun", seg=20); g.rod((.80, .20, .02), (.80, .30, .02), .20, "brass", seg=24); g.rod((.80, .30, .02), (.80, .33, .02), .11, "glow", seg=20)
        for i in range(6): a = i * PI / 3; g.rod((.80 + math.cos(a) * .30, .16, .02 + math.sin(a) * .30), (.80 + math.cos(a) * .30, .30, .02 + math.sin(a) * .30), .062, "brass", seg=12); g.lathe([(.062, 0), (.05, .05), (.02, .10), (0, .11)], "acc", at(.80 + math.cos(a) * .30, .30, .02 + math.sin(a) * .30) @ AY, 12)
        g.belt([(.62, .10, -.40), (.48, .20, -.50), (.32, .34, -.48), (.20, .50, -.40)], 9, .032, .30); g.slab([(-.36, .40), (.20, .40), (.02, .74), (-.30, .70)], .07, "acc", o=(.80, 0, .06), b=.02); g.ram((.24, -.30, .40), (.46, .16, .66), .05); g.rod((.46, .16, .66), (.24, .52, .60), .04, "steel", seg=12); g.box((.22, .56, .57), (.08, .16, .14), "gun", b=.02); jet(g, .18, -.68, .0, .13)
    g.mirror(side); g.box((0, .46, -.40), (.44, .34, .22), "frame", b=.03); g.tube((0, .60, -.40), (0, .84, -.40), .13, .10, "gun", 20); g.stripes(.35, -.10, -.16, .36, .10, 4)


def argus(g):       # 標記：大眼、萬向環、側掛陣列天線
    g.ball((0, .08, 0), .46, "dark", 32); g.recv(-.86, -.18, .30, -.27, .27); g.tube((0, .10, 0), (0, .70, 0), .40, .33, "skin", 36, depth=.30); g.tube((0, .52, 0), (0, .76, 0), .44, .35, "acc", 36, depth=.12); g.lathe([(.33, 0), (.24, .10), (.12, .15), (0, .17)], "glow", at(0, .642, 0) @ AY, 32); g.lathe([(.115, .0), (.125, .02), (.07, .05), (0, .06)], "dark", at(0, .787, 0) @ AY, 24); g.bolts((0, .76, 0), Y, .395, 12, .022, "steel")
    ringy(g, .84, .055, .05, "frame", 56); [(g.push(ry(i * PI / 2 + PI / 4)), g.box((0, .05, .64), (.09, .12, .40), "gun", b=.02), g.pop()) for i in range(4)]
    s = g.sub("spin", (0, .05, 0)); s.lathe([(.90, -.07), (.99, -.09), (1.02, 0), (.99, .09), (.90, .07), (.90, -.07)], "skin", AY, 56, smooth=30); s.lathe([(.885, -.02), (.905, -.02), (.905, .02), (.885, .02), (.885, -.02)], "glow", AY, 56)
    for i in range(3): s.push(ry(i * P2(3))); s.box((0, 0, 1.03), (.30, .22, .16), "acc", b=.03); s.tube((0, .06, 1.03), (0, .20, 1.03), .055, .04, "dark", 14); s.rod((0, .10, 1.03), (0, .12, 1.03), .038, "glow", seg=12); s.pop()
    def side():
        g.rod((.26, -.55, .0), (1.16, -.60, .0), .05, "gun", seg=14); g.push(at(1.22, -.56, 0) @ rz(-.30)); g.box((0, 0, 0), (.42, .10, .74), "skin", b=.03); g.box((0, .055, 0), (.36, .03, .66), "dark", b=.008); [g.box((-.12 + i * .12, .075, -.24 + j * .12), (.085, .02, .085), "copper", b=.004) for i in range(3) for j in range(5)]; g.box((0, .02, .40), (.30, .12, .06), "acc", b=.015); g.pop(); jet(g, .16, -.80, -.02, .12)
    g.mirror(side); g.rod((0, -.55, .26), (0, -.70, .92), .022, "steel", r1=.008, seg=10); g.rod((0, -.70, .92), (0, -.71, .96), .024, "glow", seg=10); g.box((0, -.52, .33), (.16, .40, .12), "acc", b=.03)
    g.box((.0, .02, -.58), (.18, .56, .16), "trim", b=.03); g.bore(0, -.58, .20, .86, .040, "plain")


def eider(g):       # 護罩：四片六角發射板、中央核心
    g.recv(-.80, .20, .30, -.28, .28); eye(g, 0, .72, .22); g.lathe([(.30, 0), (.42, .02), (.46, .12), (.42, .28), (.30, .30)], "trim", at(0, .22, 0) @ AY, 8, smooth=15)
    for i in range(4):
        g.push(ry(i * PI / 2 + PI / 4) @ at(0, .30, .40) @ rx(-.20)); hx = lambda k, c=.50: [(x * k, c + (z - c) * k) for x, z in ((-.20, .02), (.20, .02), (.46, .44), (.36, .90), (-.36, .90), (-.46, .44))]
        g.slab(hx(1), .06, "frame", u=X, v=Z, b=.012); g.slab(hx(.93), .11, "skin", o=(0, .01, 0), u=X, v=Z, b=.02); g.slab(hx(.66), .05, "glow", o=(0, .055, 0), u=X, v=Z, b=.008); g.slab(hx(.56), .06, "trim", o=(0, .065, 0), u=X, v=Z, b=.012); g.slab(hx(.24), .07, "acc", o=(0, .075, 0), u=X, v=Z, b=.012)
        for p in hx(.82): g.bolt((p[0], .068, p[1]), Y, .022, "steel")
        for q in (-.18, .18): g.box((q, -.05, .44), (.05, .06, .62), "copper", b=.01)
        g.pop(); g.push(ry(i * PI / 2 + PI / 4)); g.ram((0, -.34, .28), (0, .20, .66), .055); g.hose((.08, -.4, .26), (.12, -.10, .62), (.08, .20, .80), r=.022); g.pop()
    s = g.sub("spin", (0, .12, 0)); ringy(s, .52, .035, 0, "copper", 44); [(s.push(ry(i * PI / 3)), s.box((0, 0, .53), (.16, .14, .10), "gun", b=.02), s.box((0, .075, .53), (.08, .02, .05), "glow", b=.004), s.pop()) for i in range(6)]
    g.mirror(lambda: jet(g, .16, -.74, 0, .13)); g.box((0, -.30, .34), (.22, .66, .12), "acc", b=.03); g.box((0, -.30, -.34), (.26, .60, .12), "trim", b=.03)


def shrike(g):      # 飛彈：兩側四聯裝箱、鉤嘴機首、V 尾
    g.recv(-.90, .58, .28, -.24, .28, nose=.30, fr=.55); g.slab([(.50, .24), (.98, .02), (1.02, -.16), (.88, -.10), (.50, -.12)], .20, "acc", b=.03); g.mirror(lambda: (g.box((.115, .72, .06), (.03, .16, .05), "glow", b=.006), g.box((.20, .38, .20), (.12, .40, .10), "trim", b=.02)))
    def side():
        g.rod((.24, -.08, .02), (.52, -.08, .02), .12, "gun", seg=18); g.push(at(.84, 0, .02)); g.box((0, -.10, 0), (.62, .96, .62), "frame", b=.03)
        for q in (-1, 1): g.box((q * .325, -.10, 0), (.05, .88, .50), "skin", b=.018); g.box((0, -.10, q * .325), (.50, .88, .05), "skin", b=.018); g.box((0, -.02, q * .355), (.30, .40, .03), "trim", b=.01)
        for x in (-.145, .145):
            for z in (-.145, .145): g.cell(x, .43, z, .125, .34, "gun", "acc"); g.tube((x, -.55, z), (x, -.68, z), .11, .085, "dark", 16)
        g.box((0, .40, 0), (.66, .06, .05), "acc", b=.01); g.box((0, .40, 0), (.05, .06, .66), "acc", b=.01); g.pop()
        wing(g, [(1.14, .16), (1.62, -.34), (1.62, -.56), (1.14, -.44)], .02, .07, "acc", "trim")
        g.push(at(.18, -.74, .24) @ ry(.45)); g.slab([(-.26, 0), (.16, 0), (-.20, .62), (-.40, .66)], .055, "skin", b=.014); g.slab([(-.16, .08), (.04, .08), (-.21, .46), (-.29, .48)], .07, "acc", b=.008); g.pop(); jet(g, .15, -.84, .0, .13)
    g.mirror(side); g.box((0, -.10, .34), (.20, .74, .12), "acc", b=.03)
    g.muz[:] = [(q * .84 + x, .5, z) for q in (-1, 1) for x in (-.145, .145) for z in (-.125, .165)][:8]


def petrel(g):      # 電弧：旋轉線圈環、三爪放電極、長掠翼
    g.recv(-.88, .02, .28, -.25, .27); g.coil((0, .0, 0), (0, .56, 0), .24, 6); g.rod((0, .54, 0), (0, .74, 0), .10, "copper", r1=.05, seg=18); g.ball((0, .88, 0), .15, "glow", 24)
    for i in range(3): g.push(ry(i * P2(3))); g.slab([(-.30, .26), (.10, .50), (.62, .54), (1.10, .28), (1.24, .10), (1.02, .20), (.58, .38), (.12, .34), (-.24, .16)], .11, "skin", b=.022); g.slab([(.62, .46), (1.00, .27), (1.20, .11), (.98, .16), (.60, .36)], .15, "copper", b=.012); g.rod((0, .20, .56), (0, .20, .66), .06, "acc", seg=14); g.rod((0, .20, .66), (0, .20, .69), .035, "glow", seg=12); g.pop()
    s = g.sub("spin", (0, .16, 0)); ringy(s, .74, .04, 0, "steel", 52)
    for i in range(6): s.push(ry(i * PI / 3) @ at(0, 0, .74) @ rz(PI / 2)); s.coil((0, -.17, 0), (0, .17, 0), .095, 4); s.pop(); s.push(ry(i * PI / 3 + PI / 6)); s.box((0, 0, .75), (.14, .13, .14), "acc", b=.02); s.box((0, .07, .75), (.06, .02, .06), "glow", b=.004); s.pop()
    def side():
        wing(g, [(.20, -.16), (.86, -.10), (1.52, -.58), (1.80, -1.16), (1.44, -.88), (.84, -.60), (.20, -.70)], .10, .08, "skin", "trim", -.22, glow=((.40, -.26), (1.40, -.70)))
        for i in range(3): wing(g, [(1.00 + i * .22, -.62 - i * .16), (1.12 + i * .22, -.64 - i * .17), (1.12 + i * .22, -1.02 - i * .15), (1.04 + i * .22, -.98 - i * .15)], .10, .05, "acc", "trim", -.22)
        jet(g, .15, -.82, .0, .12)
    g.mirror(side); g.slab([(-.80, .24), (-.30, .26), (-.62, .74), (-.88, .78)], .07, "acc", b=.018); g.hose((.1, -.5, .28), (.12, -.2, .44), (.04, .06, .30), r=.022); g.hose((-.1, -.5, .28), (-.12, -.2, .44), (-.04, .06, .30), r=.022); g.muz.append((0, 1.10, 0))


def seraph(g):      # 急救：六翼、背後光環、胸口核心
    g.lathe([(0, -.96), (.10, -.90), (.24, -.50), (.36, -.05), (.38, .24), (.30, .50), (.16, .62), (0, .64)], "frame", AY, 28, smooth=40)
    for i in range(6): g.push(ry(i * PI / 3 + PI / 6)); g.slab([(-.78, .15), (-.10, .38), (.24, .42), (.46, .33), (.44, .28), (-.70, .10)], .30, "skin", b=.03); g.slab([(-.30, .335), (.10, .412), (.22, .428), (.10, .43), (-.24, .37)], .06, "brass", b=.008); g.pop()
    ringy(g, .33, .04, .44, "brass", 36); g.ball((0, .56, 0), .22, "glow", 28); [(g.push(ry(i * PI / 2 + PI / 4)), g.slab([(.40, .34), (.62, .33), (.88, .10), (.78, .10), (.58, .24), (.42, .26)], .07, "brass", b=.014), g.pop()) for i in range(4)]
    s = g.sub("spin", (0, -.42, 0)); s.lathe([(.84, -.03), (.92, -.05), (.98, 0), (.92, .05), (.84, .03), (.84, -.03)], "brass", AY, 64, smooth=30); s.lathe([(.80, -.018), (.835, -.018), (.835, .018), (.80, .018), (.80, -.018)], "glow", AY, 64)
    for i in range(12): s.push(ry(i * PI / 6)); s.slab([(-.055, .96), (.055, .96), (0, 1.26 if i % 3 == 0 else 1.10)], .05, "brass", u=X, v=Z, b=.010); s.pop()
    def side():
        for a, L, y, z in ((-.62, 1.42, -.10, .10), (-.02, 1.62, -.18, 0), (.52, 1.16, -.24, -.10)):
            wing(g, [(.22, y + .16), (L * .55, y + .22), (L, y - .16), (L * 1.04, y - .52), (L * .72, y - .34), (.22, y - .22)], z, .065, "skin", "brass", a, k=.34, glow=((.36, y + .04), (L * .88, y - .20)))
            [wing(g, [(L * (.42 + i * .16), y - .24 - i * .04), (L * (.52 + i * .16), y - .26 - i * .04), (L * (.50 + i * .17), y - .66 - i * .06), (L * (.45 + i * .17), y - .60 - i * .06)], z, .04, "skin", "brass", a, k=.4) for i in range(3)]
        g.rod((.20, -.16, 0), (.34, -.18, 0), .11, "brass", seg=18)
    g.mirror(side); jet(g, 0, -.80, 0, .13, .26); g.muz.append((0, .80, 0))


WPAINT = dict(
    wren=("#c9cdc6", "#3f4a47", "#2f8a5a"), tern=("#6e7a80", "#343c42", "#b5741f"), halcyon=("#2d6a78", "#2a3338", "#c08a2a"), argus=("#3b3f44", "#26292d", "#a5281c"),
    eider=("#dfe4e8", "#33475e", "#2f6fb0"), shrike=("#54584c", "#2f322c", "#b0401c"), petrel=("#2c2f4a", "#1f2132", "#7a6ad0"), seraph=("#efece4", "#4a4438", "#c9a24a"))


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; mode = a[0]; prev = mode == "preview"; out = pathlib.Path(a[1]) if prev else ROOT / "tools/src/thumb"; out.mkdir(parents=True, exist_ok=True)
    for i in (a[2:] if prev else a[1:]) or WPAINT:
        try:
            n = "w_" + i; reset(); MATS.clear(); sp = SPEC[n]; paints(*WPAINT[i], sp["col"], gloss=.30, wear=.45, rust=.06); g = Gun("gun"); g.k = .55; g.seed = sum(map(ord, i)); globals()[i](g); parts = [g, *g.subs]; obs = [p.finish() for p in parts]
            tri = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
            if not prev: unwrap(obs); bake(obs, "gun_" + n, 1024, 22); export(obs, "gun_" + n)
            [setattr(p.ob, "location", p.off) for p in g.subs]; g.ob.location = (0, 0, 0); bpy.context.view_layer.update(); ys = [(o.matrix_world @ v.co) for o in obs for v in o.data.vertices]; box = [max(p[k] for p in ys) - min(p[k] for p in ys) for k in range(3)]
            gm = lambda p: [round(p[0], 3), round(p[2], 3), round(-p[1], 3)]; R = dict(muz=[gm(m) for m in g.muz], len=round(max(p[1] for p in ys), 3), back=round(min(p[1] for p in ys), 3), w=round(box[0], 3), h=round(box[2], 3), tris=tri, **({"spin": gm(g.subs[0].off)} if g.subs else {}))
            if not prev: d = ROOT / "tools/src/gunrig"; d.mkdir(exist_ok=True); (d / f"{n}.json").write_text(json.dumps(R)); rig(d)
            fit(obs, (520, 400) if prev else (960, 720), 12 if prev else 48, out / (f"{i}.png" if prev else f"gun_{n}.png"), sp["col"]); print("EXPORT-DONE", i, f"L{box[1]:.2f} W{box[0]:.2f} H{box[2]:.2f} tri {tri}", flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", i, repr(e), [f.lineno for f in traceback.extract_tb(e.__traceback__)], flush=True)
