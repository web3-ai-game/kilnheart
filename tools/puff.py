#!/usr/bin/env python3
"""特效圖集 assets/fx_atlas.webp：4×4 格，每格 256px，全部程序生成。
0-2 煙團 3 絲狀煙 4-5 火舌 6 正面槍焰 7 側面槍焰 8 震波環 9 電弧 10 碎塊 11 鐵片 12 焦痕 13 彈坑 14 護盾六角波紋 15 能量束
煙：R 密度、G/B 法線 XY（.5 為零）。碎塊：R 遮罩、G 明暗。其他：R 強度、G 第二層（核心或裂紋）。"""
import pathlib
import numpy as np
from PIL import Image

S, rg = 256, np.random.default_rng(11)
y, x = np.mgrid[0:S, 0:S] / (S - 1) * 2 - 1
y = -y                                                    # 影像上緣是 +Y
r, th = np.hypot(x, y), np.arctan2(y, x)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def spec(shape, beta, lo=1.5, seed=None):
    """頻譜雜訊，可平鋪；標準化到約 ±1"""
    g = np.random.default_rng(seed) if seed is not None else rg
    k = np.sqrt(sum(f ** 2 for f in np.meshgrid(*[np.fft.fftfreq(n) * n * (max(shape) / n) for n in shape], indexing="ij")))
    a = np.where(k < lo, 0, 1 / np.maximum(k, 1) ** (beta / 2)); f = np.fft.ifftn(np.fft.fftn(g.standard_normal(shape)) * a).real
    return f / f.std()


def warp2(n, wx, wy):
    i = np.arange(S); X, Y = np.meshgrid(i, i); return n[(Y + wy).astype(int) % S, (X + wx).astype(int) % S]


def blob(seed, wisp=False):
    """對雜訊位移過的球體做光線步進，得到有體積的煙團"""
    D = 72; zz = np.linspace(-1, 1, D)[:, None, None]; sh = (D, S, S)
    big, mid, fin = spec(sh, 5.2, 1.2, seed), spec(sh, 4.4, 4, seed + 1), spec(sh, 3.6, 12, seed + 2)
    R = np.sqrt(x[None] ** 2 + y[None] ** 2 + (zz * 1.0) ** 2)
    if wisp:
        f = np.clip(1.05 - R * 1.25, 0, 1) * np.clip(.35 + .55 * big - .30 * np.abs(mid) + .035 * fin, 0, 1) * .16
    else:      # 1-|n| 的稜線反過來就是花椰菜狀的凸起
        d = .64 + .10 * big - .135 * np.abs(mid) - .016 * np.abs(fin) + .05
        f = ss(0, .20, d - R) * .30 + np.clip(d + .14 - R, 0, .14) * .22
    T = np.cumprod(1 - np.clip(f, 0, .95), 0); a = 1 - T[-1]
    w = np.concatenate([np.ones((1, S, S)), T[:-1]]) * np.clip(f, 0, .95); depth = (w * zz).sum(0) / np.maximum(a, 1e-3); h = -depth * a
    from numpy.fft import fft2, ifft2, fftfreq
    k2 = fftfreq(S)[:, None] ** 2 + fftfreq(S)[None] ** 2; h = ifft2(fft2(h) * np.exp(-k2 * 420)).real
    gy, gx = np.gradient(h * S * .85); n = 1 / np.sqrt(1 + gx ** 2 + gy ** 2)
    a *= ss(.99, .84, r); return np.stack([a, -gx * n * .5 + .5, gy * n * .5 + .5], -1)


def flame(seed):
    """往上收尖的火舌：座標隨高度被雜訊扭曲"""
    n1, n2 = spec((S, S), 4.2, 1.5, seed), spec((S, S), 3.2, 4, seed + 1); v = (y + 1) / 2; X = x + n1 * .16 * v + n2 * .05 * v
    w = .46 * np.sqrt(np.clip(v * 5, 0, 1)) * (1 - v) ** .75 + .02; e = 1 - np.abs(X) / w; f = ss(0, .8, e + n2 * .16 - np.abs(n1) * .28 * v)
    n3 = np.repeat(spec((S // 4, S), 3.4, 3, seed + 2), 4, 0); n3 = np.apply_along_axis(lambda c: np.convolve(np.r_[c[-6:], c, c[:6]], np.ones(13) / 13, 'valid'), 0, n3); holes = ss(-.5, .8, n3 + .75 - v * 1.1); f = f * (.35 + .65 * holes) * ss(0, .10, v) * ss(1, .8, v); return np.stack([f, ss(.35, 1, f * (1.25 - v)), v * 0], -1)


def star():
    """正面槍焰：不規則多瓣，外緣撕裂"""
    a = np.zeros_like(r); n, m = spec((S, S), 4.0, 2, 71), spec((S, S), 3.0, 5, 72); T = th + n * .10
    for t0, L, w in ((.4, .92, .30), (1.7, .62, .42), (2.75, .95, .26), (3.9, .55, .5), (5.2, .80, .34)): d = np.abs(np.angle(np.exp(1j * (T - t0)))); a = np.maximum(a, ss(1, 0, d / w * (.25 + r * 1.1)) * ss(L, L * .1, r + m * .05))
    c = np.exp(-(r / .26) ** 2); a = np.clip(a * (.62 + .16 * m) + c + .30 * np.exp(-(r / .48) ** 2), 0, 1) * ss(1, .8, r); return np.stack([a, c, a * 0], -1)


def side():
    """側面槍焰：左端是砲口，中段鼓起再收尖，帶激波亮斑"""
    n, m = spec((S, S), 3.6, 2.5, 81), spec((S, S), 3.0, 6, 82); u = (x + 1) / 2; w = (.10 + .42 * np.sqrt(np.clip(u * 3.2, 0, 1)) * (1 - u) ** .9) * (1 + n * .16); e = 1 - np.abs(y + n * .06 * u) / np.maximum(w, .01)
    f = ss(0, .9, e - np.abs(m) * .22 * u) * ss(1, .72, u + n * .04) * ss(0, .03, u); core = ss(.45, 1, e) * ss(.62, .0, u); dia = np.exp(-((u - .30) / .045) ** 2 - (y / .13) ** 2) * .6; return np.stack([np.clip(f * .8 + core * .5 + dia, 0, 1), np.clip(core + dia, 0, 1), u * 0], -1)


def ring():
    n, m = spec((S, S), 3.6, 3, 91), spec((S, S), 2.6, 8, 92); R = r + n * .018; f = np.exp(-((R - .84) / .045) ** 2) + ss(.35, .84, R) * ss(.90, .84, R) * (.32 + .18 * m); return np.stack([np.clip(f, 0, 1) * ss(1, .94, r), np.exp(-((R - .86) / .02) ** 2), r * 0], -1)


def arc():
    """水平電弧：中點位移折線，加分岔"""
    A = np.zeros((S, S)); C = np.zeros((S, S))
    def bolt(x0, y0, x1, y1, amp, w, k):
        p = [(x0, y0), (x1, y1)]
        for _ in range(6): q = []; [q.extend([a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + rg.normal() * amp)]) for a, b in zip(p, p[1:])]; p = q + [p[-1]]; amp *= .56
        d = np.full((S, S), 9.)
        for a, b in zip(p, p[1:]): vx, vy = b[0] - a[0], b[1] - a[1]; t = np.clip(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy + 1e-9), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - vx * t, y - a[1] - vy * t))
        np.maximum(A, k * (np.exp(-(d / w) ** 2) + .34 * np.exp(-d / (w * 4.5))), out=A); np.maximum(C, k * np.exp(-(d / (w * .6)) ** 2), out=C); return p
    m = bolt(-1, 0, 1, 0, .26, .022, 1)
    for i in (14, 25, 38, 49): a = m[i]; s = rg.choice((-1, 1)); bolt(a[0], a[1], a[0] + rg.uniform(.2, .45), a[1] + s * rg.uniform(.25, .5), .10, .013, .6)
    f = ss(1, .86, np.abs(y)); return np.stack([np.clip(A * f, 0, 1), np.clip(C * f, 0, 1), A * 0], -1)


def chunk(seed, thin=False):
    """多邊形碎塊：半平面交集，每個切面一個亮度"""
    g = np.random.default_rng(seed); n = 7; H = np.full((S, S), 9.); sh = np.zeros((S, S))
    for i in range(n): t = i * 2 * np.pi / n + g.uniform(-.35, .35); d = g.uniform(.5, .82) * ((.35 + .65 * abs(np.cos(t))) if thin else 1); h = (d - (x * np.cos(t) + y * np.sin(t))) * g.uniform(.6, 1.5); sh = np.where(h < H, .32 + .5 * (np.sin(t) * .5 + .5) + g.uniform(-.1, .1), sh); H = np.minimum(H, h)
    top = H > .34; sh = np.where(top, .72, sh) * (1 + .10 * spec((S, S), 2.4, 4, seed)); return np.stack([ss(0, .03, H), np.clip(sh, 0, 1), H * 0], -1)


def scorch():
    n, m = spec((S, S), 3.8, 2, 101), spec((S, S), 2.6, 7, 102); rays = np.interp(th, np.linspace(-np.pi, np.pi, 90), np.r_[(q := rg.uniform(.55, .98, 89)), q[0]]); f = ss(rays, rays * .25, r + n * .05) * (.72 + .28 * ss(-1, .6, m)) + .5 * np.exp(-(r / .28) ** 2); return np.stack([np.clip(f, 0, 1) * ss(1, .9, r), np.exp(-(r / .3) ** 2) * ss(-.3, .8, m), r * 0], -1)


def hole():
    """彈坑：中心黑洞、亮緣、放射裂紋"""
    n = spec((S, S), 3.4, 3, 111); R = r + n * .035; f = ss(.34, .24, R); lip = np.exp(-((R - .38) / .07) ** 2); cr = np.zeros_like(r)
    for i in range(9): t = rg.uniform(-np.pi, np.pi); L = rg.uniform(.55, .95); d = np.abs(np.sin(th - t + n * .10)) * r; cr = np.maximum(cr, np.where(np.cos(th - t) > 0, ss(.022, .004, d) * ss(L, .3, r), 0))
    f = np.clip(f + cr * .75 + .30 * ss(.75, .3, R), 0, 1); return np.stack([f * ss(1, .9, r), lip, r * 0], -1)


def hexa():
    s = 5.2; X, Y = x * s, y * s; q = np.stack([X * 2 / np.sqrt(3), Y - X / np.sqrt(3) * -1 * -1], 0); a = np.stack([X, Y]); best, sec = np.full((S, S), 9.), np.full((S, S), 9.)
    for i in range(-8, 9):
        for j in range(-8, 9): d = np.hypot(X - i * .866 * 1.0, Y - (j + .5 * (i % 2))); sec = np.where(d < best, best, np.minimum(sec, d)); best = np.minimum(best, d)
    e = ss(.13, .02, sec - best); cell = spec((S, S), 1.5, 2, 121); f = (e * .9 + .10 + .10 * cell) * ss(1, .55, r); return np.stack([np.clip(f, 0, 1), e * ss(1, .55, r), r * 0], -1)


def strip():
    """能量束橫截面：亮芯加順流的絲"""
    n = spec((S, S), 3.0, 2, 131); n = np.stack([np.roll(n[i], 0) for i in range(S)]); sm = np.apply_along_axis(lambda v: np.convolve(np.r_[v[-20:], v, v[:20]], np.ones(41) / 41, "valid"), 1, n); sm /= sm.std()
    core = np.exp(-(y / .10) ** 2); hal = np.exp(-(np.abs(y) / .30) ** 1.4); f = core + hal * (.28 + .16 * sm); return np.stack([np.clip(f, 0, 1) * ss(1, .75, np.abs(y)), core, y * 0], -1)


cells = [blob(21), blob(31), blob(41), blob(51, True), flame(61), flame(65), star(), side(), ring(), arc(), chunk(3), chunk(9, True), scorch(), hole(), hexa(), strip()]
A = np.zeros((S * 4, S * 4, 3))
for i, c in enumerate(cells): A[i // 4 * S:(i // 4 + 1) * S, i % 4 * S:(i % 4 + 1) * S] = np.clip(np.nan_to_num(c), 0, 1)
f = pathlib.Path(__file__).resolve().parents[1] / "assets/fx_atlas.webp"
Image.fromarray((A * 255 + .5).astype(np.uint8)).save(f, quality=93, method=6); print(f.name, f.stat().st_size // 1024, "KB")
