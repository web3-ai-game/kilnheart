"""音效驗收：量解碼後的 mp3（不是量原始波形）。python3 test/sfx_test.py [-v]
檢查：48 把都有檔、每段開頭靜音 < 8 ms、峰值 ≤ −1 dBFS、同級響度差、低頻輕→中→重遞增、變體不是同一個取樣、48 把聽感特徵可分、首場載入量、授權帳本。"""
import json, pathlib, subprocess, sys
import numpy as np
R = pathlib.Path(__file__).resolve().parents[1]; sys.path.insert(0, str(R/'tools')); from sfx_dsp import SR, S, loud, band, rms, eq
D = R/'assets'/'sfx'; M = json.loads((D/'manifest.json').read_text()); V = '-v' in sys.argv; bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m)
data = json.loads(subprocess.run(['node', '--input-type=module', '-e', f"import('{R}/js/data.js').then(d=>console.log(JSON.stringify({{w:Object.fromEntries(Object.entries(d.WEAPONS).map(([k,w])=>[k,{{s:w.size,f:w.fam,r:w.rate,c:!!w.beam||w.mode==='flame'}}])),f:d.FAMS}})))"], capture_output=True, text=True).stdout); W = data['w']
def dec(p): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout, np.float32).astype(float)
def segs(kind, pre, k):
    """跟瀏覽器同一套算法：先找同步脈衝，再用清單位移切段"""
    x = dec(D/f'{pre}{k}.mp3'); base = int(np.abs(x[:S(.1)]).argmax())-S(.002); ok(abs(base) < S(.06), f'{k} 同步脈衝找不到'); m = M[kind][k]; return x, {t: [x[base+S(a):base+S(a+b)] for a, b in L] for t, L in m.items() if isinstance(L, list)}
def lead(x): a = np.abs(x); return int(np.argmax(a > .05*a.max()))/SR*1000
def lf(x): return 10*np.log10(band(x, 40, 80)/band(x, 20, 20000)+1e-9)
def feat(x): X = [10*np.log10(band(x, a, b)/len(x)+1e-12) for a, b in ((40, 90), (90, 200), (200, 450), (450, 1000), (1000, 2200), (2200, 5000), (5000, 12000))]; e = rms(x, .02); p = e.argmax(); return np.array([*(np.array(X)-max(X)), *(10*np.log10((e[min(len(e)-1, p+S(t))]/e[p])**2+1e-6)*.5 for t in (.06, .15, .4))])
G = {}; print(f'武器 {len(W)} 把，清單 {len(M["gun"])} 把')
for k, w in W.items():
    if not (D/f'w_{k}.mp3').exists() or k not in M['gun']: ok(False, f'{k} 沒有檔'); continue
    ok(True, ''); x, s = segs('gun', 'w_', k); hot = s.get('n') or s['a']; body = (s.get('n') or s['L']); ok(np.abs(x).max() <= 10**(-1/20), f'{k} 峰值 {20*np.log10(np.abs(x).max()):.2f} dBFS'); ok(('f' in s) or ('F' in s), f'{k} 沒有遠距版')
    for i, y in enumerate(hot): ok(lead(y) < 8, f'{k} 變體{i} 開頭 {lead(y):.1f} ms')
    ok(len(hot) >= (2 if w['c'] or w['s'] == 'H' and k == 'judge' else 3), f'{k} 變體只有 {len(hot)}')
    cc = [np.abs(np.corrcoef(hot[i][:S(.12)], hot[j][:S(.12)])[0, 1]) for i in range(len(hot)) for j in range(i)]; ok(max(cc) < .97, f'{k} 變體太像 {max(cc):.3f}'); G[k] = dict(l=float(np.mean([loud(y) for y in body])), lf=float(np.mean([lf(y) for y in body])), ft=np.mean([feat(y) for y in body], 0), cc=max(cc), len=len(body[0])/SR, far=loud(eq((s.get('f') or s['F'])[0], hp=3000))-loud(eq(body[0], hp=3000)))
    ok(G[k]['far'] < -8, f'{k} 遠距版高頻只少 {G[k]["far"]:.1f} dB')
for c in 'LMH':
    for cont in (0, 1):
        L = [G[k]['l'] for k in G if W[k]['s'] == c and W[k]['c'] == bool(cont)]; sp = max(L)-min(L); print(f'{c}{" 持續" if cont else " 單發"} 響度 {min(L):.1f}…{max(L):.1f}（差 {sp:.1f} dB）低頻中位 {np.median([G[k]["lf"] for k in G if W[k]["s"] == c and W[k]["c"] == bool(cont)]):.1f} dB'); ok(sp <= 3, f'{c} 級響度差 {sp:.1f} dB')
for name, (_, *ids) in data['f'].items():
    L = [G[i]['lf'] for i in ids if i]; ok(all(b > a+1 for a, b in zip(L, L[1:])), f'{name} 系列低頻沒有遞增 {[round(v, 1) for v in L]}')
K = list(G); Fm = np.array([G[k]['ft'] for k in K]); dm = np.sqrt(((Fm[:, None]-Fm[None])**2).mean(-1)); np.fill_diagonal(dm, 99); a, b = np.unravel_index(dm.argmin(), dm.shape); print(f'最像的一對：{K[a]}／{K[b]} 特徵距離 {dm.min():.2f} dB'); ok(dm.min() > 1, f'{K[a]}／{K[b]} 分不出來')
if V:
    for k in K: print(f'{k:9}{W[k]["s"]} 響{G[k]["l"]:6.1f} 低頻{G[k]["lf"]:6.1f} 長{G[k]["len"]:.2f} 相關{G[k]["cc"]:.2f} 遠{G[k]["far"]:6.1f} 近似 {K[dm[K.index(k)].argmin()]} {dm[K.index(k)].min():.1f}', [round(v) for v in G[k]['ft']])
for kind, pre in (('sfx', 's_'), ('loop', 'l_'), ('music', 'm_')):
    for k in M.get(kind, {}):
        x, s = segs(kind, pre, k); ok(np.abs(x).max() <= 10**(-1/20), f'{k} 峰值 {20*np.log10(np.abs(x).max()):.2f}')
        if kind == 'sfx' and k not in ('siren', 'servo', 'charge', 'crateIn', 'lift', 'weld', 'spray', 'jet', 'cast', 'rewind', 'well', 'blink', 'shieldUp', 'gate'):
            for i, y in enumerate(s['n']): ok(lead(y) < 8, f'{k} 變體{i} 開頭 {lead(y):.1f} ms')
        for y in s.get('L', []): j = np.abs(y[0]-y[-1]); ok(j < .15, f'{k} 循環接縫跳 {j:.2f}')
core = json.loads((D/'manifest.json').read_text()); g = sorted((m['b'] for m in core['gun'].values()), reverse=True); need = ['boom_L', 'boom_M', 'boom_H', 'step_L', 'step_M', 'step_H', 'hitme', 'ding', 'crit', 'death', 'part', 'reload', 'land', 'cast', 'servo']+[k for k in core['sfx'] if k.startswith(('hit_', 'st_'))]
worst = sum(g[:24])+sum(core['sfx'][k]['b'] for k in need if k in core['sfx'])+sum(m['b'] for k, m in core.get('music', {}).items() if k.startswith('war'))+max(m['b'] for m in core['loop'].values()); print(f'首場載入（最大的 24 把＋核心音效＋戰鬥配樂＋環境）{worst/1e6:.2f} MB'); ok(worst < 6e6, '首場超過 6 MB')
led = json.loads((R/'tools'/'ledger_audio.json').read_text()); ok(all(('CC0' in s['license'] or 'Public Domain' in s['license']) and s['url'] and s['author'] for s in led['sources'].values()), '帳本有缺授權'); ok(all(f'w_{k}' in led['uses'] and led['uses'][f'w_{k}'] for k in W), '有武器沒登記素材')
print(f'{n} 項，失敗 {len(bad)}'); print('\n'.join('  ✗ '+b for b in bad)); sys.exit(bool(bad))
