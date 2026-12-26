#!/usr/bin/env python3
"""KILNHEART 駕駛員肖像生成。已存在的圖會跳過，帳本在 tools/ledger.json。

金鑰只讀 KILN_XAI_KEY。
"""
import json, os, pathlib, sys, urllib.request

HERE = pathlib.Path(__file__).parent
IMG = HERE / "src/pilots"
LEDGER = HERE / "ledger_art.json"      # 配音同時在寫 ledger.json，分開記帳；合計由下面的 OTHER 一起算
OTHER = HERE / "ledger.json"
BUDGET_USD = 2.80           # 硬上限，低於使用者給的 3 美金
WORST_CASE = 0.08           # 單張最貴價，送出前先用它預扣

STYLE = (" Bust portrait of a fictional adult mech pilot, three quarter view, looking near camera, photorealistic cinematic, gritty "
         "heavy-industry post-war science fiction, dark mech hangar background out of focus, warm tungsten key light, cold rim light, "
         "film grain, detailed skin and fabric. No text, no letters, no logo, no watermark.")

JOBS = [
    ("rook", "3:4", "young rookie soldier, early twenties, short messy sandy hair, freckles, nervous determined look, oversized worn olive flight jacket."),
    ("dara", "3:4", "woman in her thirties, mechanic and welder, dark hair tied back, welding goggles pushed up on forehead, soot on cheek, heavy leather apron over coverall."),
    ("piet", "3:4", "stocky bearded quartermaster in his forties, knitted cap, warm shrewd eyes, canvas vest with many pouches."),
    ("sable", "3:4", "female sniper, late twenties, black bob haircut, calm cold gaze, one mechanical optic monocle over right eye, high collar dark coat."),
    ("oxley", "3:4", "grizzled demolition man in his fifties, burn scars on jaw, grey crew cut, broad grin, orange blast vest."),
    ("ines", "3:4", "female electromagnetic engineer, thirties, brown skin, curly hair, headset with copper coils, small arc light reflecting on face, teal jumpsuit."),
    ("grom", "3:4", "huge bald breacher, forties, broken nose, thick neck, steel shoulder armour, stoic."),
    ("vesna", "3:4", "ace scout woman, late twenties, platinum braided hair, sharp grin, flight helmet under arm, red striped racing pilot suit."),
    ("tan", "3:4", "Japanese artillery chief in his sixties, silver hair and moustache, round spectacles, old naval officer coat."),
    ("mirek", "3:4", "lean dismantler man in his thirties, shaved sides, prosthetic metal forearm raised, half gas mask hanging at neck."),
    ("null0", "3:4", "androgynous experimental test pilot, adult in their twenties, white short hair, pale grey eyes, neural interface ports along the temple, minimalist white pressure suit marked with barcode."),
    ("hale", "3:4", "veteran colonel in his fifties, black skin, grey beard, eye patch, decorated battered battle coat, commanding presence."),
]


def load():
    return json.loads(LEDGER.read_text()) if LEDGER.exists() else []


def main():
    keys = [os.environ[k] for k in ("KILN_XAI_KEY",) if os.environ.get(k)]
    if not keys:
        sys.exit("缺 KILN_XAI_KEY")
    IMG.mkdir(parents=True, exist_ok=True)
    for name, ratio, prompt in JOBS:
        out = IMG / f"{name}.jpg"
        if out.exists():
            print("skip", name); continue
        ledger = load()
        spent = sum(r["usd"] for r in ledger + json.loads(OTHER.read_text()))
        if spent + WORST_CASE > BUDGET_USD:
            sys.exit(f"預算停止：已花 ${spent:.3f}")
        body = json.dumps({"model": "grok-imagine-image-2.0", "prompt": prompt + STYLE, "n": 1,
                           "aspect_ratio": ratio, "resolution": "1k", "quality": "medium",
                           "response_format": "url"}).encode()
        for key in keys:
            req = urllib.request.Request("https://api.x.ai/v1/images/generations", body, {
                "Authorization": f"Bearer {key}", "Content-Type": "application/json",
                "User-Agent": "curl/8.7.1"})
            try:
                with urllib.request.urlopen(req, timeout=300) as r:
                    d = json.load(r)
                break
            except urllib.error.HTTPError as e:
                print("ERR", name, e.code, e.read()[:300].decode("utf8", "replace")); d = None
        if not d:
            sys.exit(1)
        ticks = d.get("usage", {}).get("cost_in_usd_ticks")
        usd = ticks / 1e10 if ticks else WORST_CASE
        ledger.append({"name": name, "usd": usd, "reported": bool(ticks)})
        LEDGER.write_text(json.dumps(ledger, indent=1))
        req = urllib.request.Request(d["data"][0]["url"], headers={"User-Agent": "curl/8.7.1"})
        with urllib.request.urlopen(req, timeout=300) as r:
            out.write_bytes(r.read())
        print("OK", name, f"${usd:.3f}", out.stat().st_size // 1024, "KB", flush=True)
    print(f"total ${sum(r['usd'] for r in load()):.3f}")


if __name__ == "__main__":
    main()
