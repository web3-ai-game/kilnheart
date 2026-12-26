#!/usr/bin/env python3
"""KILNHEART 伺服器：靜態檔、/api/brain（DeepSeek 產生 AI 玩家人設）、/api/shop 與訂單。零依賴。

DEEPSEEK_API_KEY   沒設就回空名單，前端自動改用本地人設，遊戲照常
DEEPSEEK_MODEL     預設 deepseek-flash
HOST / PORT        預設 127.0.0.1:8090
ARENA_PAY          沒設＝未接金流，下單一律 503、不發任何東西。
                   sandbox＝本機測試用，訂單可直接標成已付；只准綁 loopback，否則拒絕啟動
"""
import http.server, ipaddress, json, os, pathlib, random, re, secrets, sys, threading, time, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
KEY = os.environ.get("DEEPSEEK_API_KEY", "")
MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-flash")
HOST, PORT = os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "8090"))
PAY = os.environ.get("ARENA_PAY", "")
PUBLIC = ("/index.html", "/privacy.html", "/style.css", "/hud.css", "/js/", "/img/", "/assets/", "/vendor/", "/voice/")     # 白名單：server.py、tools/、存檔筆記都不外送
CACHED = ("/assets/", "/vendor/", "/voice/")         # 帶 ?v= 才長快取，換版號就等於換檔
STYLES = ["rusher", "capper", "sniper", "brawler", "support", "hunter"]


def read_ids():
    """機甲與武器 id 直接從 data.js 讀，不另存一份名單，改數值表時不會兜不起來。"""
    src = (ROOT / "js/data.js").read_text(encoding="utf-8")
    mechs = re.findall(r"^  (\w+):\s*M\('", src, re.M)
    guns = {z: [i for i, s in re.findall(r"^  (\w+):\s*W\('[^']*', '[^']*', '([LMH])'", src, re.M) if s == z] for z in "LMH"}
    if len(mechs) < 3 or not all(guns.values()):
        raise SystemExit("data.js 讀不到機甲或武器 id")
    return mechs, guns


MECHS, GUNS = read_ids()
GUN_IDS = {i for g in GUNS.values() for i in g}
# 價格只認這裡（美分）。js/shop.js 的同名欄位只負責顯示，test/pay_test.py 會比對兩邊一致
SKUS = {"k80": 99, "k260": 299, "k460": 499, "k980": 999, "k2100": 1999, "k5600": 4999, "starter": 199, "card": 499}
BODY_MAX, ORDER_MAX, ORDER_TTL = 1024, 500, 3600
REFRESH, POOL_MAX = 600, 30        # 最多每十分鐘呼叫一次，跟玩家人數無關，費用有上限

PROMPT = f"""為 3v3 機甲射擊遊戲 KILNHEART 產生 10 位 AI 玩家。輸出 json，格式：
{{"players":[{{"name":"2-10字暱稱","style":"其一 {STYLES}","mechs":["三台不重複，取自 {MECHS}"],
"guns":["輕中重各一，取自 {json.dumps(GUNS)}"],
"chat":{{"start":["兩句"],"kill":["兩句"],"die":["兩句"],"cap":["兩句"],"win":["一句"],"lose":["一句"]}}}}]}}
世界觀是廢土軍工，機甲與武器用西方軍工和日系代號。佔領目標叫「信標」，編號 A 到 E。
暱稱混合英文、日文羅馬字與一般玩家網名，例如帶底線或數字，不用真人、品牌或其他遊戲的名字。
聊天以繁體中文為主，可夾少量英文，每句 12 字以內，口語，性格各異，不罵人。
配裝要符合 style：sniper 配長射程，brawler 配短射程。"""


def clean(p):
    """模型回傳的 id 不可信，只留真的存在的；前端 applyBrain 還會再驗一次。"""
    pick = lambda k, ok: [i for i in p.get(k) or [] if isinstance(i, str) and i in ok] if isinstance(p.get(k), list) else []
    return {**p, "mechs": pick("mechs", MECHS), "guns": pick("guns", GUN_IDS)}


class Orders:
    """sandbox 訂單簿。只在記憶體，重啟就清空；真金流接上前不存在其他付款路徑。"""

    def __init__(self):
        self.book, self.lock = {}, threading.Lock()

    def create(self, sku):
        now = time.time()
        with self.lock:
            self.book = {k: o for k, o in self.book.items() if now - o["at"] < ORDER_TTL}
            if len(self.book) >= ORDER_MAX:
                return None
            o = {"id": secrets.token_urlsafe(18), "sku": sku, "usd": SKUS[sku], "status": "pending", "at": now}
            self.book[o["id"]] = o
            return dict(o)

    def pay(self, oid):
        with self.lock:
            o = self.book.get(oid)
            if not o or time.time() - o["at"] >= ORDER_TTL:
                return None
            o["status"] = "paid"
            return dict(o)


def loopback(host):
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def pay_mode():
    """只有明確寫 sandbox 且綁在 loopback 才開；其他任何值都當成未接金流。"""
    return "sandbox" if PAY == "sandbox" and loopback(HOST) else "off"


ORDERS = Orders()


class Pool:
    def __init__(self):
        self.players, self.next, self.lock = [], 0.0, threading.Lock()

    def get(self):
        with self.lock:
            due = KEY and time.time() >= self.next
            if due:
                self.next = time.time() + REFRESH
        if due:
            if self.players:
                threading.Thread(target=self.fill, daemon=True).start()
            else:
                self.fill()
        with self.lock:
            return random.sample(self.players, min(5, len(self.players)))

    def fill(self):
        body = json.dumps({"model": MODEL, "response_format": {"type": "json_object"}, "thinking": {"type": "disabled"},
                           "temperature": 1.3, "max_tokens": 4000, "messages": [{"role": "user", "content": PROMPT}]}).encode()
        req = urllib.request.Request("https://api.deepseek.com/chat/completions", body,
                                     {"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=22) as r:
                got = json.loads(json.load(r)["choices"][0]["message"]["content"])["players"]
            got = [clean(p) for p in got if isinstance(p, dict) and p.get("style") in STYLES]
            with self.lock:
                self.players = (got + self.players)[:POOL_MAX]
        except Exception as e:                      # 只記類型，避免把 header 或 key 寫進 log
            print("deepseek 失敗：", type(e).__name__, getattr(e, "code", ""), flush=True)


POOL = Pool()


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".glb": "model/gltf-binary", ".webp": "image/webp", ".hdr": "application/octet-stream", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}
    timeout = 20              # 慢速連線不能一直佔著執行緒
    gz = False

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def do_GET(self):
        path = self.path.split("?")[0].split("#")[0]
        if path == "/api/brain":
            self.reply(200, {"players": POOL.get()})
            return
        if path == "/api/shop":
            mode = pay_mode()
            self.reply(200, {"enabled": mode != "off", "mode": mode, "currency": "USD", "skus": [{"id": k, "usd": v} for k, v in SKUS.items()]})
            return
        if path != "/" and (".." in path or "%" in path or path.endswith("/") or not path.startswith(PUBLIC)):
            self.send_error(404)
            return
        self.gz = "gzip" in self.headers.get("Accept-Encoding", "") and os.path.isfile(super().translate_path(path) + ".gz")    # .gz 由 deploy/slim.py 事先壓好
        super().do_GET()

    def translate_path(self, path):
        return super().translate_path(path) + (".gz" if self.gz else "")

    def guess_type(self, path):
        return super().guess_type(str(path)[:-3] if self.gz else path)

    def do_HEAD(self):
        self.send_error(405)

    def reply(self, code, obj):
        out = json.dumps(obj, ensure_ascii=False).encode()
        self.gz = False
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def same_origin(self):
        """瀏覽器跨站送來的 POST 一定帶別人的 Origin；沒有 Origin 的也不收。"""
        host, origin = self.headers.get("Host", ""), self.headers.get("Origin", "")
        u = urllib.parse.urlsplit(origin)
        if u.scheme not in ("http", "https") or not host or u.netloc != host:
            return False
        # sandbox 只認 loopback 主機名，擋掉把網域指到 127.0.0.1 的手法
        return pay_mode() != "sandbox" or loopback(urllib.parse.urlsplit("//" + host).hostname or "")

    def do_POST(self):
        path = self.path.split("?")[0]
        if path not in ("/api/order", "/api/order/pay"):
            self.reply(404, {"error": "not_found"})
            return
        if not self.same_origin():
            self.reply(403, {"error": "bad_origin"})
            return
        if self.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            self.reply(415, {"error": "json_only"})
            return
        size = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,9}", size) or self.headers.get("Transfer-Encoding"):
            self.reply(411, {"error": "length_required"})
            return
        if int(size) > BODY_MAX:
            self.reply(413, {"error": "too_large"})
            return
        try:
            body = json.loads(self.rfile.read(int(size)))
        except (ValueError, RecursionError):
            body = None
        if not isinstance(body, dict):
            self.reply(400, {"error": "bad_json"})
            return
        if pay_mode() != "sandbox":
            self.reply(503, {"error": "not_configured"})
            return
        if path == "/api/order":
            sku = body.get("sku")
            if not isinstance(sku, str) or sku not in SKUS:
                self.reply(400, {"error": "bad_sku"})
                return
            o = ORDERS.create(sku)
            self.reply(200 if o else 429, self.view(o) if o else {"error": "too_many"})
            return
        oid = body.get("id")
        o = ORDERS.pay(oid) if isinstance(oid, str) else None
        self.reply(200 if o else 404, self.view(o) if o else {"error": "no_order"})

    @staticmethod
    def view(o):
        return {**{k: o[k] for k in ("id", "sku", "usd", "status")}, "sandbox": True}

    def send_response(self, code, message=None):
        self.code = code
        super().send_response(code, message)

    def end_headers(self):
        path, _, q = getattr(self, "path", "").partition("?")
        keep = getattr(self, "code", 0) in (200, 304) and path.startswith(CACHED) and re.search(r"(?:^|&)v=[\w.-]+", q)
        self.send_header("Cache-Control", "public, max-age=31536000, immutable" if keep else "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.gz and getattr(self, "code", 0) in (200, 304):
            self.send_header("Vary", "Accept-Encoding")
            if self.code == 200:
                self.send_header("Content-Encoding", "gzip")
        super().end_headers()

    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[1])[:1] == "5" and "/api/brain" not in str(args[0]):
            super().log_message(fmt, *args)


if __name__ == "__main__":
    if PAY and PAY != "sandbox":
        sys.exit("ARENA_PAY 只接受 sandbox")
    if PAY == "sandbox" and not loopback(HOST):
        sys.exit("ARENA_PAY=sandbox 只能綁在 127.0.0.1，拒絕啟動")
    print(f"http://{HOST}:{PORT}  DeepSeek：{'已接' if KEY else '未設 key，用本地 AI'}  金流：{pay_mode()}", flush=True)
    http.server.ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
