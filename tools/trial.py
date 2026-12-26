#!/usr/bin/env python3
"""產生手機試玩包：貼圖縮小、素材打成分包，輸出到 tools/src/trial_out/（不進 git）。
用法：tools/trial.py [替換用的 maps.js]
分包格式：前 4 位元組是索引長度，接著 JSON 索引 {路徑:[起點,長度]}，後面是檔案內容。js/pack.js 攔截 fetch 後從分包取檔。"""
import io, json, pathlib, re, shutil, struct, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image

R = pathlib.Path(__file__).resolve().parents[1]; O = R / "tools/src/trial_out"; A = R / "assets"

def data(f):
    f = pathlib.Path(f)
    if f.suffix == ".webp" and f.parent == A:
        im = Image.open(f); k = f.stem[-2:]; r = 512 if k in ("_m", "_p") else 1024
        if max(im.size) > r: im = im.resize((max(1, im.width*r//max(im.size)), max(1, im.height*r//max(im.size))), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, "WEBP", quality=82 if k == "_n" else 78, method=4); return b.getvalue()
    return f.read_bytes()

def main():
    src = (R / "js/data.js").read_text(); mechs = re.findall(r"^  (\w+): *M\('", src, re.M)
    G = {}
    for f in sorted(A.iterdir()):
        if f.suffix not in (".webp", ".glb", ".hdr"): continue
        n = re.sub(r"(_lo|_[cmnp])?$", "", f.stem)
        G.setdefault("m_"+n if n in mechs else n if n.startswith("gun_") else "wk" if n.startswith("wk_") else "sky" if n.startswith("sky") else "hall" if n in ("hangar", "bay", "arm") else "crates" if n.startswith("crate_") else "world", []).append(f)
    G["thumb"] = sorted((A / "thumb").glob("*.webp"))
    for d in sorted((R / "voice").iterdir()): G.setdefault("v_"+d.name if d.is_dir() else "v_man", []).extend(sorted(d.glob("*.mp3")) if d.is_dir() else [d])
    if O.exists(): shutil.rmtree(O)
    (O / "pack").mkdir(parents=True); idx = {}
    with ProcessPoolExecutor(5) as P:
        for k, L in G.items():
            blobs = list(P.map(data, map(str, L), chunksize=4)); t, off = {}, 0
            for f, b in zip(L, blobs): p = str(f.relative_to(R)); t[p] = [off, len(b)]; off += len(b); idx[p] = k
            h = json.dumps(t).encode(); (O / "pack" / f"{k}.bin").write_bytes(struct.pack("<I", len(h))+h+b"".join(blobs))
    shutil.copytree(R / "js", O / "js", ignore=shutil.ignore_patterns("sheet.js")); shutil.copytree(R / "vendor", O / "vendor"); shutil.copytree(A / "fonts", O / "assets/fonts")
    if len(sys.argv) > 1: shutil.copy(sys.argv[1], O / "js/maps.js")
    for f in ("style.css", "hud.css"): shutil.copy(R / f, O / f)
    # 貼圖已先縮好，不再於手機上二次縮小；縮圖改由分包產生的 blob 網址供應
    p = O / "js/look.js"; s = p.read_text(); assert "(half ? 1 : 0)+(small" in s; p.write_text(s.replace("(half ? 1 : 0)+(small", "0+(small"))
    for n in ("ui", "hud"): p = O / f"js/{n}.js"; p.write_text(re.sub(r"assets/thumb/((?:\$\{[^}]*\}|[\w./])*?\.webp)", r"${TH(`\1`)}", p.read_text()))
    (O / "js/pack.js").write_text("const IDX = "+json.dumps(idx)+""";
const real = self.fetch.bind(self), got = {}, open = k => got[k] ||= real('pack/'+k+'.bin').then(async r => { if (!r.ok) throw new Error('分包 '+k+' '+r.status); const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true); return { b, t: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o: 4+n }; }).catch(e => { delete got[k]; throw e; });
const live = [], MIME = { webp: 'image/webp', mp3: 'audio/mpeg', glb: 'model/gltf-binary' };
async function part(p) { const k = IDX[p], q = await open(k), [a, n] = q.t[p]; const i = live.indexOf(k); if (i >= 0) live.splice(i, 1); live.push(k); while (live.length > 14) delete got[live.shift()]; return new Blob([new Uint8Array(q.b, q.o+a, n)], { type: MIME[p.split('.').pop()] || 'application/octet-stream' }); }
self.fetch = (u, o) => { const s = typeof u === 'string' ? u : u.url || String(u), p = Object.hasOwn(IDX, s) ? s : (m => m && m[0])(s.match(/(assets|voice)\\/[^?#]*$/)); return p && Object.hasOwn(IDX, p) ? part(p).then(b => new Response(b)) : real(u, o); };
const TT = {}; self.TH = n => TT[n] || ''; export const ready = open('thumb').then(q => { for (const p in q.t) { const [a, n] = q.t[p]; TT[p.split('/').pop()] = URL.createObjectURL(new Blob([new Uint8Array(q.b, q.o+a, n)], { type: 'image/webp' })); } });
""")
    h = (R / "index.html").read_text(); h = h.replace('<script type="module" src="js/main.js"></script>', """<script type="module">const T = document.querySelector('#lt'); addEventListener('unhandledrejection', e => { if (document.body.dataset.s === 'load') T.textContent = '載入失敗：'+(e.reason?.message || e.reason); });
try { await (await import('./js/pack.js')).ready; await import('./js/main.js'); } catch (e) { T.textContent = '載入失敗：'+e.message; }</script>""")
    h = h.replace("<title>KILNHEART</title>", '<title>KILNHEART</title><meta name="claude:search" content="A playable 3v3 third-person mech shooter in the browser. Fit mechs and weapons in a hangar, upgrade them, then fight over beacons against AI pilots. Dark industrial look with orange accents. Touch and keyboard controls.">')
    (O / "index.html").write_text(h); F = [f for f in O.rglob("*") if f.is_file()]; print(len(F), "檔", sum(f.stat().st_size for f in F)//2**20, "MB")
    for k in sorted(G): print(k, (O / "pack" / f"{k}.bin").stat().st_size//1024, end=" KB; ")
if __name__ == "__main__": main()
