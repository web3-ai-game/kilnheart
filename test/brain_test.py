"""用本機假上游驗證 /api/brain：欄位過濾、上游故障不拖垮遊戲、key 不外洩、呼叫有節流。不打真實 DeepSeek。"""
import io, json, pathlib, subprocess, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import server
calls = []
def ok(req, timeout=0):
    calls.append(json.loads(req.data)); good = {"name": "測試員", "style": "sniper", "mechs": ["heron", "gundam"], "guns": ["rail", 7, "x"]}
    return io.BytesIO(json.dumps({"choices": [{"message": {"content": json.dumps({"players": [good, {"style": "hack"}, "x"]})}}]}).encode())
def bad(req, timeout=0): raise TimeoutError
server.KEY = "test-only"
server.urllib.request.urlopen = ok; p = server.Pool(); got = p.get(); p.get(); p.get()
assert len(got) == 1 and got[0]["name"] == "測試員", got
assert got[0]["mechs"] == ["heron"] and got[0]["guns"] == ["rail"], "不存在的 id 要濾掉"
assert len(calls) == 1, "十分鐘內只能呼叫一次"
assert calls[0]["model"] == server.MODEL and "test-only" not in json.dumps(calls[0])
server.urllib.request.urlopen = bad; assert server.Pool().get() == []
JS = "import('./js/data.js').then(d => { const g = {}; for (const [k, w] of Object.entries(d.WEAPONS)) (g[w.s || w.size || w.w] ||= []).push(k); console.log(JSON.stringify([Object.keys(d.MECHS), Object.values(g)])); })"
M, G = json.loads(subprocess.run(["node", "-e", JS], cwd=pathlib.Path(__file__).resolve().parent.parent, capture_output=True, text=True, check=True).stdout)
assert sorted(server.MECHS) == sorted(M) and sorted(map(sorted, server.GUNS.values())) == sorted(map(sorted, G)), "id 要和 data.js 對得上"
assert all(i in calls[0]["messages"][0]["content"] for i in ["monolith", "sunlance"]) and not any(w in server.PROMPT for w in "窯瓷陶")
print("brain 通過")
