"""竹節機槍 → 輕型機砲：樞紐在尾端中段，砲口朝 +Y（遊戲 -Z）。槍口位置與 models.js 的 muz 對齊。"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *

reset()
material("skin", "#4b5145", rough=.55, wear=1.2, rust=.4, dust=.35); material("frame", "#2b2d30", rough=.5, wear=1.2, rust=.35, dust=.25)
material("dark", "#141516", kind="metal", rough=.55, metal=.5, rust=.25, dust=.2); material("steel", "#85827c", kind="metal", rough=.32, metal=1, rust=.2, dust=.15)
material("rubber", "#111111", kind="rubber", rough=.85, rust=0, dust=.4); material("brass", "#a07a34", kind="metal", rough=.35, metal=1, rust=.2, dust=.2); material("hazard", "#b87a14", rough=.55, wear=1.3, rust=.4, dust=.3)
plain("team", "#2f6bff", rough=.45); plain("heat", "#ff5a1e", emit=4)
G = Part("gun"); Z = .05
# 機匣：前後兩段，外掛裝甲板
G.loft([(-.62, -.22, -.12, .24, .32, .14, .22, .14), (-.50, -.28, -.18, .28, .37, .18, .27, .18), (.30, -.28, -.18, .28, .37, .18, .27, .18), (.56, -.18, -.08, .20, .27, .13, .20, .13)], "skin", b=.014, plates=dict(mat="skin", seed=3, size=.34, gap=.010, th=.014, bolt="steel", min_area=.02))
G.box((0, -.10, .385), (.20, .62, .05), "frame", b=.01); G.pipe([(0, -.32, .40), (0, -.30, .48), (0, .06, .48), (0, .08, .40)], .016, "steel")
G.mirror(lambda: (G.rod((.24, -.05, .04), (.33, -.05, .04), .12, "frame", seg=20), G.bolts((.332, -.05, .04), (1, 0, 0), .08, 6, .012, "steel"), G.slab([(-.06, -.05), (.26, -.05), (.26, .05), (-.06, .05)], .015, "dark", o=(.278, .12, .16), b=.004)))
# 彈箱與供彈鏈
G.box((0, -.06, -.50), (.36, .56, .40), "skin", b=.03, ty=.92); G.box((0, -.06, -.70), (.38, .58, .03), "frame", b=.008); G.box((0, .235, -.48), (.16, .02, .12), "hazard", b=.004)
for i in range(7):
    a = -.2 + i * .28; p = V((-.27 - .07 * math.sin(a * 1.4), .10, -.42 + i * .075)); G.rod(p - V((0, .13, 0)), p + V((0, .10, 0)), .026, "brass", r1=.018, seg=8, bev=.004); G.box(p, (.05, .06, .03), "steel", b=.004)
# 砲管：散熱套筒、氣冷環、制退器
G.rod((0, .54, Z), (0, .78, Z), .15, "frame", r1=.125, seg=24); G.rod((0, .74, Z), (0, 2.20, Z), .062, "steel", seg=20, bev=.004)
G.tube((0, .74, Z), (0, 1.66, Z), .108, .080, "dark", 20)
for i in range(4):
    y = .84 + i * .21
    for k in range(6):
        a = k * PI / 3 + (i % 2) * PI / 6; c = V((math.cos(a) * .108, y, Z + math.sin(a) * .108)); G.rod(c - V((math.cos(a), 0, math.sin(a))) * .012, c + V((math.cos(a), 0, math.sin(a))) * .003, .026, "rubber", seg=10, bev=.002)
for y in (.76, 1.64, 1.72): G.rod((0, y, Z), (0, y + .04, Z), .124 if y < 1.7 else .09, "steel", seg=24, bev=.008)
G.tube((0, 2.14, Z), (0, 2.58, Z), .098, .058, "dark", 20, depth=.3)
for i in range(3): G.mirror(lambda: G.box((.082, 2.24 + i * .09, Z), (.04, .035, .10), "rubber", b=.004))
G.rod((0, 1.95, Z), (0, 2.02, Z), .085, "team", seg=20, bev=.004)
# 瞄具、線纜、下掛減震桿
G.box((.09, .30, .43), (.10, .30, .10), "frame", b=.015); G.rod((.09, .44, .43), (.09, .47, .43), .036, "heat", seg=12, bev=.003); G.rod((0, .30, -.16), (0, 1.40, -.10), .034, "steel", seg=12); G.box((0, 1.42, -.05), (.10, .08, .20), "frame", b=.012)
G.pipe([(-.12, -.58, .1), (-.2, -.78, 0), (-.16, -.6, -.3), (-.1, -.36, -.4)], .02, "rubber")
o = G.finish(); unwrap([o]); bake([o], "gun_bamboo", 1024, 24); export([o], "gun_bamboo")
