"""gen_sfx.py 用的訊號處理小工具：numpy＋ffmpeg，單聲道 44.1 kHz float。"""
import subprocess, functools, pathlib, numpy as np
SR = 44100; RAW = pathlib.Path(__file__).resolve().parent/'src'/'audio_raw'
db = lambda d: 10**(d/20); S = lambda t: int(round(t*SR))

@functools.lru_cache(None)
def load(rel):
    """多聲道只取最大聲的那一軌：不同位置的麥克風相加會互相抵消"""
    p = RAW/rel; n = int(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', str(p)], capture_output=True, text=True).stdout.strip().split('\n')[0] or 1)
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-map', '0:a:0', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(r, np.float32).astype(np.float64).reshape(-1, n); x = x[:, np.abs(x).max(0).argmax()]; return x-x.mean()

@functools.lru_cache(None)
def hi(rel):
    """以原始取樣率讀進來、當成 44.1 kHz 用；回傳 (波形, 還原倍率)。降調播放時高頻不會變悶"""
    p = RAW/rel; sr = int(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', str(p)], capture_output=True, text=True).stdout.strip())
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-map', '0:a:0', '-ac', '2', '-f', 'f32le', '-'], capture_output=True).stdout; x = np.frombuffer(r, np.float32).astype(np.float64).reshape(-1, 2); x = x[:, np.abs(x).max(0).argmax()]; return x-x.mean(), sr/SR

def eq(x, pts=None, hp=0, lp=0, o=3):
    """頻域等化：pts=[(Hz, dB)…] 對數內插；hp/lp 為 Butterworth 形狀。前後補零避免繞回"""
    n = len(x); N = 1 << int(np.ceil(np.log2(n+8192))); f = np.fft.rfftfreq(N, 1/SR); f[0] = 1; H = np.ones(len(f))
    if pts: H *= db(np.interp(np.log(f), np.log([p[0] for p in pts]), [p[1] for p in pts]))
    if hp: H /= np.sqrt(1+(hp/f)**(2*o))
    if lp: H /= np.sqrt(1+(f/lp)**(2*o))
    return np.fft.irfft(np.fft.rfft(x, N)*H, N)[:n]     # 零相位：音頭前會有極短的預振，由 trim 切掉
def rate(x, r):
    """變速變調；加速前先濾掉會折返的高頻"""
    if abs(r-1) < 1e-3: return x.copy()
    if r > 1: x = eq(x, lp=SR*.46/r, o=8)
    return np.interp(np.arange(0, len(x)-1, r), np.arange(len(x)), x)
def denoise(x, amt=.9, q=12):
    """頻譜閘：用最安靜的那幾格當噪音底，舊磁帶的嘶聲靠它壓下去"""
    n, h = 1024, 256; w = np.hanning(n+1)[:-1]; y = np.concatenate([np.zeros(n), x, np.zeros(n)]); K = (len(y)-n)//h; F = np.array([np.fft.rfft(y[i*h:i*h+n]*w) for i in range(K)]); M = np.abs(F); e = M.sum(1); ok = e > e.max()*1e-6
    nf = np.percentile(M[ok], q, axis=0)*1.6; g = np.clip((M-nf)/(M+1e-9), 1-amt, 1); g[1:] = np.maximum(g[1:], g[:-1]*.7); o = np.zeros(len(y)); W = np.zeros(len(y))
    for i in range(K): o[i*h:i*h+n] += np.fft.irfft(F[i]*g[i], n)*w; W[i*h:i*h+n] += w*w
    return (o/np.maximum(W, 1e-3))[n:n+len(x)]
def rms(x, w=.005): k = max(1, S(w)); c = np.cumsum(np.concatenate([[0], x*x])); i = np.arange(len(x)); a = np.maximum(0, i-k//2); b = np.minimum(len(x), i+k//2+1); return np.sqrt((c[b]-c[a])/(b-a))
def onsets(x, gap=.3, th=.3, rise=4):
    h = 64; n = len(x)//h; e = np.sqrt((x[:n*h].reshape(n, h)**2).mean(1)+1e-14); pk = e.max(); o = []; last = -1e9
    for i in range(2, n):
        if e[i] > th*pk and (i-last)*h/SR > gap and e[i] > rise*np.median(e[max(0, i-40):max(1, i-2)]): o.append(i*h); last = i
    return o
def align(x, pre=.0008, th=.12):
    """音頭對齊：第一個超過峰值 th 的取樣點往前留 pre 秒"""
    a = np.abs(x); i = int(np.argmax(a > th*a.max())); i = max(0, i-S(pre)); y = x[i:].copy(); k = S(pre) or 1; y[:k] *= np.linspace(0, 1, k); return y
def shots(rel, n=0, length=2.5, gap=.5, th=.3, dn=0, pre=.004):
    """把一段錄音切成單發，回傳音頭對齊、峰值歸一的陣列；下一發開始前就截斷"""
    x = load(rel); x = denoise(x, dn) if dn else x; on = onsets(x, gap, th); r = []
    for i, o in enumerate(on):
        end = min(len(x), o+S(length), (on[i+1]-S(.02)) if i+1 < len(on) else len(x)); s = x[max(0, o-S(pre)):end]
        if len(s) > S(.08): s = align(s); r.append(fade(s/np.abs(s).max(), out=min(.1, len(s)/SR/4)))
    return r[:n] if n else r
def blasts(rel, length=4., gap=.4, dn=.75, lvl=.35, keep=.5):
    """挑真正的爆點：10 ms 內陡升、且夠大聲。彈嘯、口令、餘響都不會被選到。依時間排序回傳"""
    x = load(rel); x = denoise(x, dn) if dn else x; h = 88; n = len(x)//h; e = np.sqrt((x[:n*h].reshape(n, h)**2).mean(1)+1e-12); pad_ = np.concatenate([np.full(30, np.median(e)*.5+1e-6), e, np.zeros(30)])
    up = np.array([pad_[i+30:i+36].max() for i in range(n)]); pre = np.array([np.sqrt((pad_[i+10:i+28]**2).mean()) for i in range(n)]); body = np.array([np.sqrt((pad_[i+30:i+60]**2).mean()) for i in range(n)])
    sc = np.minimum(20*np.log10(up/(pre+1e-6)), 30)*(body/body.max())**.5; sc[body < lvl*body.max()] = 0; c = []
    for i in np.argsort(-sc):
        if sc[i] < max(6, keep*sc.max()): break
        if all(abs(i-j)*h/SR > gap for j in c): c.append(i)
    c.sort(); r = []
    for k, i in enumerate(c):
        a = i*h; b = min(len(x), a+S(length), c[k+1]*h-S(.015) if k+1 < len(c) else len(x)); s = x[max(0, a-S(.004)):b]
        if len(s) > S(.2): s = align(s, .0008, .2); r.append(fade(s/np.abs(s).max(), out=min(.15, len(s)/SR/4)))
    return r
def fade(x, a=0, out=.05): y = x.copy(); n = min(S(out), len(y)); y[len(y)-n:] *= np.cos(np.linspace(0, np.pi/2, n))**2; k = S(a); y[:k] *= np.linspace(0, 1, k)[:len(y)] if k else 1; return y
def decay(x, k, hold=.01, out=.03): t = np.arange(len(x))/SR; return fade(x*np.exp(-np.maximum(0, t-hold)/k), out=min(out, len(x)/SR/3))
def cut(x, t0, t1): return x[S(t0):S(t1)].copy()
def pad(x, n): return x[:n] if len(x) >= n else np.concatenate([x, np.zeros(n-len(x))])
def norm(x, p=1): return x*(p/(np.abs(x).max()+1e-12))
def mix(length, *L):
    """L = (波形, 增益 dB, 延遲秒)"""
    n = S(length); y = np.zeros(n)
    for w, g, *d in L:
        s = S(d[0]) if d else 0
        if s < n: m = min(len(w), n-s); y[s:s+m] += w[:m]*db(g)
    return y
def sat(x, g=1): return np.tanh(x*g)/np.tanh(g)      # 軟削波：把尖峰換成響度
def limit(x, ceil=.84, rel=.05):
    """前視限制器：以 32 點為一格算增益，提前一格壓下、指數回復"""
    B = 32; n = len(x)//B+1; m = np.abs(pad(x, n*B)).reshape(n, B).max(1); m = np.maximum(m, np.maximum(np.append(m[1:], 0), np.append(m[2:], [0, 0])))
    g = np.minimum(1, ceil/(m+1e-9)); c = np.exp(-B/(rel*SR)); y = 1.; o = np.empty(n)
    for i, v in enumerate(g): y = min(v, 1-(1-y)*c); o[i] = y
    return np.clip(x*np.interp(np.arange(len(x)), np.arange(n)*B+B, o), -ceil, ceil)
KW = [(20, -14), (40, -7), (80, -2), (200, 0), (1000, 0), (2000, 2), (4000, 4), (10000, 4), (18000, 0)]
def loud(x, w=.1): """近似 K 加權的短時最大響度（dBFS）"""; return 20*np.log10(rms(eq(x, KW), w).max()+1e-9)
def level(x, target, ceil=.80, drive=True):
    """推到目標響度；超過峰值的部分用軟削波與限制器換成密度"""
    x = norm(x)
    for _ in range(4): x = limit(x*db(np.clip(target-loud(x), -30, 14)), ceil)
    return x
def band(x, a=40, b=80):
    """頻帶能量（總能量用同一尺度，可直接相除）"""
    X = np.abs(np.fft.rfft(x))**2; f = np.fft.rfftfreq(len(x), 1/SR); return X[(f >= a) & (f < b)].sum()/len(x)
def verb(x, len_=1.2, dec=.35, bright=3000, wet=-12, pre=.012, seed=1, taps=()):
    """卷積殘響（合成脈衝）；taps=(秒, dB) 為遠處牆面的明顯反射"""
    r = np.random.default_rng(seed); n = S(len_); t = np.arange(n)/SR; h = eq(r.standard_normal(n)*np.exp(-t/dec), lp=bright, hp=90, o=1); h /= np.sqrt((h**2).sum()); h = np.concatenate([np.zeros(S(pre)), h])
    for a, g in taps: h[S(a):S(a)+40] += db(g)*np.hanning(40)/6
    N = 1 << int(np.ceil(np.log2(len(x)+len(h)))); y = np.fft.irfft(np.fft.rfft(x, N)*np.fft.rfft(h, N), N)[:len(x)+len(h)]; y *= db(wet); y[:len(x)] += x; return y
def loopify(x, xf=.3):
    """等功率交叉淡接成無縫循環"""
    n = S(xf); L = len(x)-n; y = x[:L].copy(); t = np.linspace(0, np.pi/2, n); y[:n] = x[:n]*np.sin(t)+x[L:]*np.cos(t); return y
def sweep(f0, f1, length, k, sk=.03, a=.001): t = np.arange(S(length))/SR; f = f1+(f0-f1)*np.exp(-t/sk); return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t/k)*np.minimum(1, t/a)
