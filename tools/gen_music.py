"""配樂分軌：D 小調、100 BPM、16 小節（38.4 秒）無縫循環，戰況越急疊越多軌。
打擊樂器全部取自真實砲聲與鋼件錄音；和聲聲部是限頻加法合成（弦樂、銅管、低音），沒有方波。由 gen_sfx.py 呼叫。"""
import numpy as np, gen_sfx as G
from sfx_dsp import *
BT = .6; BAR = BT*4; N = 16; LEN = BAR*N; hz = lambda n: 440*2**((n-69)/12); R = np.random.default_rng(11)
ROOT = [38, 38, 34, 34, 31, 31, 33, 33, 38, 38, 29, 29, 34, 34, 33, 33]          # i VI iv V | i III VI V，每格一小節
CH = {38: (50, 57, 62, 65), 34: (46, 53, 58, 62), 31: (43, 50, 58, 62), 33: (45, 52, 57, 61), 29: (41, 53, 57, 60)}
def env(n, a, r, dur): t = np.arange(n)/SR; return np.clip(t/a, 0, 1)**1.5*np.clip((dur+r-t)/r, 0, 1)**1.5
def voice(m, dur, fc, a=.02, r=.1, det=(-.06, 0, .07), k=None, odd=0, vib=0):
    """一個音：多部微失諧的鋸齒泛音，經隨時間變化的低通 fc(t)；k 為撥奏衰減"""
    n = S(dur+r); t = np.arange(n)/SR; c = fc(t) if callable(fc) else np.full(n, float(fc)); y = np.zeros(n)
    for d in det:
        f = hz(m+d); ph = 2*np.pi*f*t+R.uniform(0, 6.28); ph = ph+(vib*np.sin(2*np.pi*5.1*t+R.uniform(0, 6))*np.clip(t-.4, 0, 1) if vib else 0)
        for h in range(1, int(min(40, 6500/f))+1):
            if odd and h % 2 == 0: continue
            y += np.sin(ph*h)/h/(1+(f*h/c)**4)
    y *= env(n, a, r, dur); return y*np.exp(-t/k) if k else y
def fold(L):
    """把超出循環尾端的部分折回開頭"""
    o = np.zeros(S(LEN))
    for x, g, t in L: i = (S(t)+np.arange(len(x))) % len(o); np.add.at(o, i, x*db(g))
    return o
def room(x, wet=-9, dec=.7, br=3200, seed=4): y = verb(np.concatenate([x, x]), 2.2, dec, br, wet, .02, seed)[len(x):2*len(x)]; return y
hit = lambda f, *a: norm(f(*a))
def war_drum():
    L = []; T = [hit(lambda v: under_(v, .9), v) for v in range(5)]; M_ = [norm(decay(G.met('drum', q, 1.5), .16)) for q in (1, 4, 8, 14)]
    for b in range(N):
        P = [(0, 0), (1.5, -6), (2.5, -3), (3.25, -9)] if b % 2 == 0 else [(0, -1), (.75, -8), (2, -4), (2.75, -6)]
        for q, g in P: L.append((T[(b*3+int(q*4)) % 5], g+R.uniform(-1, 1), b*BAR+q*BT))
        for i in range(8): L.append((M_[(i+b) % 4], -13+(3 if i % 4 == 2 else 0)+R.uniform(-2, 1), b*BAR+i*BT/2+R.uniform(0, .006)))
        if b % 4 == 3:
            for i in range(6): L.append((T[i % 5], -11+i*1.6, b*BAR+(2.5+i*.25)*BT))
    return room(sat(norm(fold(L)), 1.8), -12, .5)
def under_(v, p): x = mix(1.1, (decay(G.big('burst', v, 1.05), .2), 0), (decay(G.met('drum', [1, 4, 8, 14, 20][v], .95), .25), -2), (decay(G.gun('nova', v, .6), .03), -10)); return x+norm(sweep(105, 41, 1.1, .22))*.45
def war_metal():
    L = []; tk = [norm(decay(G.met('ratchet', q, 1.5), .02)) for q in range(6, 11)]; cl = [norm(decay(G.met('smith', q, .9), .22)) for q in (0, 1, 6)]; sn = [norm(decay(G.gun('ar', v, .8), .06)) for v in range(2)]
    for b in range(N):
        for i in range(16): L.append((tk[(i*3+b) % 5], -15+(5 if i % 4 == 0 else 0)+R.uniform(-3, 1), b*BAR+i*BT/4))
        for q in (1, 3): L += [(sn[b % 2], -4, b*BAR+q*BT), (cl[(b+q) % 3], -10, b*BAR+q*BT)]
        if b % 2: L.append((cl[2], -7, b*BAR+3.5*BT))
        if b % 8 == 7: L.append((norm(decay(G.met('crash', 0, .7), .6)), -4, b*BAR+3*BT))
    return room(eq(fold(L), hp=160), -11, .4, 4500)
def war_bass():
    L = []
    for b, r in enumerate(ROOT):
        for i in range(8):
            if i in (1, 5): continue
            L.append((voice(r, BT*.42, lambda t: 140+620*np.exp(-t/.07), .004, .06, (0, .08)), -3 if i % 4 else 0, b*BAR+i*BT/2))
        L.append((voice(r-12, BAR*.95, 130, .05, .2, (0,)), -4, b*BAR))
    return sat(norm(eq(fold(L), hp=30, lp=900)), 1.7)
def war_pad():
    L = []
    for b in range(0, N, 2):
        for j, m in enumerate(CH[ROOT[b]]): L.append((voice(m, BAR*2, lambda t: 420+500*np.sin(np.pi*np.clip(t/(BAR*2), 0, 1))**2, .9, 1.1, (-.09, -.03, .04, .1), vib=.02), -3*(j == 3), b*BAR))
    return room(fold(L), -7, 1.0, 2200)
def war_arp():      # 低弦頑固音型
    L = []; P = [0, 0, 12, 0, 7, 0, 3, 5]
    for b, r in enumerate(ROOT):
        for i in range(16): q = P[i % 8]+(4-3 if q_major(r) and P[i % 8] == 3 else 0); L.append((voice(r+12+q, BT*.2, lambda t: 500+1500*np.exp(-t/.05), .006, .05, (-.07, .06), k=.12), (0 if i % 4 == 0 else -5)+R.uniform(-1, 1), b*BAR+i*BT/4))
    return room(eq(fold(L), hp=90), -12, .5)
q_major = lambda r: r in (34, 33, 29)
def war_brass():
    L = []; T = [(0, 50, 3), (3.5, 53, .5), (4, 57, 3.6), (8, 58, 3), (11.5, 57, .5), (12, 53, 3.6), (16, 55, 3), (19.5, 58, .5), (20, 62, 3.6), (24, 61, 3.4), (28, 57, 3.6), (32, 57, 3), (35.5, 60, .5), (36, 62, 3.6), (40, 60, 3), (43.5, 57, .5), (44, 53, 3.6), (48, 58, 3), (51.5, 60, .5), (52, 62, 3.6), (56, 64, 3.4), (60, 61, 3.6)]
    for q, m, l in T:
        for o, g in ((0, 0), (-12, -2), (-7 if m not in (61, 64) else -9, -8)): L.append((voice(m+o, l*BT, lambda t: 350+1500*np.clip(t/.18, 0, 1)*np.exp(-t/2.5), .05, .22, (-.05, .05), vib=.03), g, q*BT))
    return room(sat(norm(fold(L)), 1.4), -8, .9, 2600)
def hall_pad():
    L = []
    for b in range(0, N, 2):
        for j, m in enumerate((ROOT[b],)+CH[ROOT[b]]): L.append((voice(m, BAR*2, 480 if j else 260, 1.3, 1.6, (-.07, .06), vib=.015), 2 if not j else -3, b*BAR))
    return room(fold(L), -5, 1.3, 1800)
def bell(m): t = np.arange(S(3.2))/SR; f = hz(m); return sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t/k) for r, a, k in ((1, 1, .9), (2.0, .4, .5), (2.76, .25, .25), (5.4, .1, .08)))*np.minimum(1, t/.004)
def hall_bell():
    T = [(2, 69), (5, 74), (7.5, 65), (11, 74), (14, 70), (18, 70), (21, 74), (24.5, 69), (27, 73), (34, 69), (37, 77), (41, 72), (44.5, 69), (49, 70), (53, 74), (57, 73), (61, 69)]; return room(fold([(bell(m), 0, q*BT) for q, m in T]+[(bell(m), -9, (q+.75)*BT) for q, m in T]), -4, 1.4, 3500)
def hall_pulse():
    L = []; d = norm(eq(under_(1, .8), lp=700)); k = norm(decay(G.met('jail', 1, .8), .15)); tk = norm(decay(G.met('ratchet', 8, 1.2), .02))
    for b in range(N): L += [(d, 0, b*BAR), (d, -9, b*BAR+2.5*BT), (k, -15, b*BAR+2*BT)]+[(tk, -24+(3 if i % 2 else 0), b*BAR+i*BT/2) for i in range(8)]
    return room(fold(L), -8, .9, 2000)
STEM = {'war_bass': (war_bass, -19, 40), 'war_drum': (war_drum, -16, 56), 'war_pad': (war_pad, -22, 40), 'war_metal': (war_metal, -20, 56), 'war_arp': (war_arp, -20, 48), 'war_brass': (war_brass, -19, 48), 'hall_pad': (hall_pad, -21, 48), 'hall_bell': (hall_bell, -24, 48), 'hall_pulse': (hall_pulse, -20, 56)}
def one(k): G.TOUCH.clear(); f, T, kb = STEM[k]; x = f(); m = G.pack('m_'+k, {'L': [level(x, T, .7)]}, 'm', kb); return k, m, sorted(G.TOUCH.get('x', ()))
def bake():
    with G.mp.Pool(3) as p: return list(p.imap(one, STEM))
