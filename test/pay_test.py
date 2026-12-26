"""訂單端點：在備用埠起真的伺服器，驗證預設關閉、sandbox 流程、價格與白名單、Origin、大小限制、快取標頭。不碰任何真金流。"""
import http.client, json, os, pathlib, socket, subprocess, sys, time
ARENA = pathlib.Path(__file__).resolve().parent.parent


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); return s.getsockname()[1]


def start(**env):
    p, e = port(), {k: v for k, v in os.environ.items() if k not in ("ARENA_PAY", "DEEPSEEK_API_KEY", "HOST")}
    srv = subprocess.Popen([sys.executable, str(ARENA / "server.py")], env={**e, "PORT": str(p), **env}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    for _ in range(80):
        try: socket.create_connection(("127.0.0.1", p), .2).close(); return srv, p
        except OSError: time.sleep(.05)
    srv.kill(); raise SystemExit("伺服器沒起來")


def call(p, method, path, body=None, **head):
    c = http.client.HTTPConnection("127.0.0.1", p, timeout=5)
    h = {"Origin": f"http://127.0.0.1:{p}", "Content-Type": "application/json", **{k.replace("_", "-"): v for k, v in head.items()}} if method == "POST" else {}
    c.request(method, path, body if isinstance(body, (bytes, type(None))) else json.dumps(body), {k: v for k, v in h.items() if v is not None})
    r = c.getresponse(); d = r.read(); c.close()
    try: d = json.loads(d)
    except ValueError: pass
    return r.status, d, r.headers


srv, p = start()                                    # 一、預設：沒接金流
try:
    st, d, _ = call(p, "GET", "/api/shop"); assert st == 200 and d["enabled"] is False and d["mode"] == "off", d
    js = json.loads(subprocess.check_output(["node", "-e", "import('./js/shop.js').then(m=>console.log(JSON.stringify(m.SKUS.map(s=>[s.id,s.usd]))))"], cwd=ARENA))
    assert [[s["id"], s["usd"]] for s in d["skus"]] == js, "伺服器與介面的價目不一致"
    for path, b in (("/api/order", {"sku": "k80"}), ("/api/order/pay", {"id": "x" * 24})):
        st, d, _ = call(p, "POST", path, b); assert (st, d) == (503, {"error": "not_configured"}), (st, d)
    for u in ("/server.py", "/test/pay_test.py", "/tools/", "/js/../server.py", "/js/%2e%2e/server.py", "/voice/", "/api/order"): assert call(p, "GET", u)[0] == 404, u
    f = next(x for x in sorted((ARENA / "vendor").rglob("*")) if x.is_file()); u = "/" + f.relative_to(ARENA).as_posix()
    assert "immutable" in call(p, "GET", u + "?v=1")[2]["Cache-Control"] and call(p, "GET", u)[2]["Cache-Control"] == "no-cache"
    assert call(p, "GET", "/assets/none.glb?v=1")[2]["Cache-Control"] == "no-cache", "404 不能被長快取"
    assert call(p, "GET", "/js/main.js?v=1")[2]["Cache-Control"] == "no-cache"
finally: srv.kill(); srv.wait()

srv, p = start(ARENA_PAY="sandbox")                 # 二、本機 sandbox
try:
    assert call(p, "GET", "/api/shop")[1]["mode"] == "sandbox"
    st, o, _ = call(p, "POST", "/api/order", {"sku": "k980", "usd": 1, "status": "paid"}); assert st == 200 and o["usd"] == 999 and o["status"] == "pending", o
    a, b = (call(p, "POST", "/api/order/pay", {"id": o["id"]})[1] for _ in range(2)); assert a == b and a["status"] == "paid" and a["id"] == o["id"] and a["sku"] == "k980"
    assert call(p, "POST", "/api/order/pay", {"id": "nope"})[0] == 404 and call(p, "POST", "/api/order/pay", {"id": ["x"]})[0] == 404
    for bad in ({"sku": "free"}, {"sku": 5}, {"sku": ["k80"]}, {}): assert call(p, "POST", "/api/order", bad)[0] == 400, bad
    for raw in (b"[]", b"{", b"\xff\xfe", b"[" * 1000): assert call(p, "POST", "/api/order", raw)[0] == 400, raw[:4]
    assert call(p, "POST", "/api/order", b"x" * 1025)[0] == 413
    good = {"sku": "k80"}
    for h, want in (({"Origin": None}, 403), ({"Origin": "https://evil.example"}, 403), ({"Origin": "null"}, 403), ({"Origin": "http://evil.example", "Host": "evil.example"}, 403), ({"Content_Type": "text/plain"}, 415), ({"Content_Type": "application/x-www-form-urlencoded"}, 415)):
        assert call(p, "POST", "/api/order", good, **h)[0] == want, h
    ids = {call(p, "POST", "/api/order", good)[1]["id"] for _ in range(20)}; assert len(ids) == 20
finally: srv.kill(); srv.wait()

for env in ({"ARENA_PAY": "sandbox", "HOST": "0.0.0.0"}, {"ARENA_PAY": "live"}):      # 三、不安全的設定要拒絕啟動
    r = subprocess.run([sys.executable, str(ARENA / "server.py")], env={**os.environ, "PORT": str(port()), **env}, capture_output=True, timeout=8); assert r.returncode, env
print("pay 通過")
