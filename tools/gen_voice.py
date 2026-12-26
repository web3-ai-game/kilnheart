#!/usr/bin/env python3
"""KILNHEART 全量配音：xAI TTS → ffmpeg 無線電處理 → voice/<角色>/<key>_<n>.mp3 + voice/manifest.json。

用法：gen_voice.py            只補缺的（原始音存 tools/src/voice_raw，重跑後製不花錢）
      gen_voice.py --lang en  英文配音（ja 日文），台詞取自 js/dict.js，輸出到 voice/en，各有自己的 manifest
      gen_voice.py --post     全部重做後製（可搭 --lang）
      gen_voice.py --only ops/start mech/finch   只做指定的幾句，不寫 manifest，用來試聲
      gen_voice.py --check    用 xAI STT 回轉文字，列出跟台詞差太多的（後面可接 角色/key）
金鑰只讀 KILN_XAI_KEY。
"""
import concurrent.futures as cf, difflib, fcntl, hashlib, json, os, pathlib, re, subprocess, sys, threading, urllib.error, urllib.request, uuid

def after(flag):   # 旗標後面、下一個旗標之前的參數
    a = sys.argv[sys.argv.index(flag) + 1:] if flag in sys.argv else []; return a[:next((i for i, x in enumerate(a) if x.startswith("--")), len(a))]
LANG = (after("--lang") or ["zh"])[0]; assert LANG in ("zh", "en", "ja"), LANG
SUB = "" if LANG == "zh" else LANG
HERE = pathlib.Path(__file__).parent; OUT = HERE.parent / "voice" / SUB; RAW = HERE / "src/voice_raw" / SUB; LEDGER = HERE / "ledger.json"
BUDGET, VOICE_BUDGET, TTS_USD, STT_USD = 2.50, .37, 15 / 1e6, .20 / 3600   # STT 單價抓高估，每秒
UA = "asset-fetch/1.0"; LOCK = threading.Lock()

# 角色 → (聲音, 語速, 後製)
CAST = dict(ops=("helios", 1.05, "ops"), bay=("celeste", 1.05, "bay"), mech=("altair", 1.0, "mech"), rook=("helix", 1.12, "radio"), dara=("luna", 1.05, "radio"), piet=("sal", 1.12, "radio"), sable=("liora", .98, "radio"), oxley=("rex", 1.08, "radio"),
            ines=("carina", 1.10, "radio"), grom=("zenith", .98, "deep"), vesna=("ursa", 1.15, "radio"), tan=("castor", 1.0, "radio"), mirek=("kepler", 1.05, "radio"), null0=("iris", .95, "synth"), hale=("orion", 1.0, "radio"))
CUES = "deploy deploy kill kill low low part ready cast lock fire emp root reload cap eject".split()
PILOT = dict(
    rook="魯克出擊，跟上了！|新兵報到，請指示！|我打中了？我打中了！|擊毀一台！教官你看到沒？|裝甲快沒了，誰來幫我！|警報全亮，我撐不久！|我的武器被打掉了！|技能好了，隨時能用！|就是現在！|鎖定目標！|有人在打我！|儀表全黑了！|腿被卡住，動不了！|換彈，掩護我！|據點拿下了！|彈射！彈射！",
    dara="達拉上線，焊縫檢查過了。|出門幹活。|拆掉一台。|這台連修都不用修了。|裝甲見底，我得退。|再挨兩發就散架了。|武器掉了，等我接回去。|系統就緒。|開工。|看到你了。|正面火力很重！|線路燒了，在重啟。|關節卡死，給我幾秒。|裝填中。|據點是我們的。|這台沒救了，彈射！",
    piet="皮特出發，補給帶夠了！|貨到了，請簽收。|目標報銷！|這單結清了。|快撐不住了！|裝甲剩一點點，快來人！|少一把武器，成本上漲！|技能可以用了。|加送一份！|瞄到他了。|他們盯上我了！|電力沒了，等我一下！|走不動，被釘住了！|換彈匣，別催。|據點簽收完畢。|棄機！這台算我賠！",
    sable="莎珀就位。|給我一條射線就好。|命中。|少一個。|我暴露了，要換位置。|裝甲過低。|武器離線。|準備完成。|別眨眼。|十字線壓上了。|有人找到我了。|瞄具沒訊號。|被釘住了，掩護我。|裝填。|據點安全。|彈射，座標回傳。",
    oxley="奧克斯利到場，誰要先炸？|帶夠炸藥了，走！|炸得漂亮！|聽到沒？那是他的彈藥庫！|我快被拆了！|火燒到座艙了！|他們炸掉我的砲！|大的準備好了！|全部趴下！|你跑不掉！|火力太猛了！|電路炸了，不是我炸的！|腿卡住了，那就站著打！|塞砲彈，等一下！|這塊地我炸下來的！|彈射！記得幫我報仇！",
    ines="伊內絲連線，電容滿載。|電磁環境正常，出發。|目標斷電。|他的反應爐停了。|護甲剩不到三成！|我需要掩護，馬上！|武器迴路斷了。|電容充飽了。|放電！|訊號鎖定。|偵測到大量來襲火力！|反被壓制了，重啟中。|驅動器鎖死！|裝填中，三秒。|據點上線。|主機離線，彈射！",
    grom="格羅姆，上前線。|門在哪？我來開。|碎了。|下一個。|裝甲裂了，我還站著。|還沒倒，繼續。|斷一臂，沒差。|好了，讓開。|撞過去！|就是你。|打得不痛。|系統斷了，等我。|腳動不了，他們會過來。|裝彈。|這裡是我的。|機體毀了，我出去。",
    vesna="薇絲娜出擊，別跟丟了。|三十二次，開始。|太慢了。|他連我在哪都不知道。|擦到了，傷得不輕。|速度掉了，要脫離！|武器被打掉，換打法。|隨時可以加速。|跟得上就來！|咬住他了。|被瞄準了，正在甩開！|系統被壓制！|腿被纏住，該死！|裝填，繞後面。|據點到手，下一個。|彈射！機號別寫進戰報！",
    tan="賢治就位，砲術組待命。|風向確認，出擊。|彈著良好。|一發，足矣。|裝甲告急，請求支援。|老骨頭快撐不住了。|砲管斷了，可惜。|技能準備完成。|全砲門，放！|目標進入射界。|敵方火力集中在我這裡。|射控失靈，改用目視。|機體無法移動。|裝填，計數三。|陣地確保。|棄機。諸君，拜託了。",
    mirek="米瑞克上工，專拆機甲。|工具帶齊了，走吧。|拆解完成。|零件歸我。|換我快被拆了！|外殼穿了，看得到骨架。|他們拆了我的武器！|扳手準備好了。|鬆開吧！|找到弱點了。|別碰我的機體！|斷電，誰剪了線？|關節被鎖死了。|上彈，馬上好。|據點歸我們。|這台當廢鐵吧，彈射！",
    null0="零號，啟動。|同步率正常，出擊。|目標消失。|威脅排除。|損傷超過臨界值。|機體即將停止。|武器連結中斷。|能力可用。|執行。|鎖定完成。|承受攻擊中。|訊號中斷。|無法移動。|裝填。|據點取得。|放棄機體。",
    hale="海爾上校，親自帶隊。|戰團，跟我前進。|敵機擊毀，保持陣型。|幹得好，繼續推進。|裝甲告急，陣線不能退。|我還能指揮，別管我。|主武器被擊毀。|準備總攻。|全員，進攻！|集火這個目標。|我吸引火力，你們包抄！|指揮系統被壓制。|機體受困，守住兩側。|裝填，保持射擊。|據點拿下，立刻布防。|我要彈射了，指揮權移交！")
OPS = dict(start="戰鬥開始，搶下據點。|各機注意，自由開火。", c3="三。", c2="二。", c1="一。", lead="我方領先。|優勢在我，別鬆手。", behind="我方落後，加緊搶點。|敵方領先，馬上反攻。", minute="剩下最後一分鐘。", ten="最後十秒。", first="首殺。", double="雙殺！", triple="三連擊毀！", multi="無人能擋！", ally="我方一台被擊毀。|友機倒下。", last="你是最後一台了，撐住。", respawn="備用機準備投放。",
           win="勝利！敵軍全滅。|戰場是我們的了，勝利。", lose="任務失敗，全員撤退。|我方戰敗，回廠重整。", draw="雙方平手，停火。", contest="據點爭奪中。", all="全部據點都在我方手上！", rain="偵測到重型火砲，找掩護。", drop="空投補給接近，落點已標記。", burn="引擎即將試車，離開導焰溝。", flood="水閘開啟，離開河道。", mvp="本場最佳駕駛。", colready="巨像充能完畢，隨時可以召喚。|巨像在手，準備翻盤。", colally="我方巨像降臨，跟緊它！", colfoe="警告，敵方巨像降臨！",
           **{f"cap{c}": f"{c}點，已佔領。" for c in "ABCDE"}, **{f"lost{c}": f"{c}點，失守。" for c in "ABCDE"})
BAY = dict(welcome="歡迎回來，指揮官。機庫都準備好了。|指揮官，今天想開哪一台？", mechbuy="新機甲入庫，保養組已經接手。|這台現在是你的了，去試試火力。", gunbuy="武器到貨，正在上架。|新武器入庫，隨時可以掛載。", paintbuy="塗裝完成，漆還沒乾，小心點。", setbuy="整套配置已購入，全部裝好了。", upstart="升級開始，工程組上工。|零件到位，開始改裝。", updone="升級完成，可以領機了。|改裝完成，數據更漂亮了。", rush="加急處理，馬上就好。",
           nog="廢鋼不夠，指揮官。", nok="鈾晶不足，要去補給站看看嗎？", nop="合金零件不夠。", spec="專精路線確認。", mod="模組已安裝。", pilot="駕駛員已登機。", wing="伴機已就位。", crate1="標準補給箱，打開了。", crate2="精銳補給箱，看看裡面有什麼。", crate3="原型補給箱。大家，後退一點。", drop2="精銳品，手氣不錯。", drop3="尖端裝備，這可不常見。", drop4="原型機！全機庫都在看你。", dup="重複品，已經換成藍圖碎片。", frag="藍圖集齊了，可以開始製造。",
           tier="通行證升階，獎勵可以領了。", premium="高級通行證啟用，獎勵全部解鎖。", daily="每日補給已送達。", task="任務完成，去領獎勵吧。", tryon="試裝模式，先看看合不合手。|裝上去看看，不收錢。", tryend="試裝結束，恢復原本配置。", equip="掛載完成。", order="儲值完成，鈾晶已入帳。", go="機庫大門開啟，祝你好運。", rankup="恭喜晉階，指揮官。", rankdown="階級下降，下一場討回來。", empty="這個掛點還是空的。")
# 機甲：id → (顯示, 唸法)。日文名用片假名餵給模型，念起來才是日文
MECH = dict(finch=("先到的人，先開火。KESTREL。",), spider=("TSUCHIGUMO。從你頭上來。", "ツチグモ。從你頭上來。"), jackal=("JACKAL。獵物已經落單。",), wraith=("KAGEROU。看得見，打不著。", "カゲロウ。看得見，打不著。"), wasp=("VESPA。掩體擋不住天上的。",), lion=("WARDEN。盾牌在前，火力在後。",), drum=("SLEDGE。靠近一點，再近一點。",), heron=("LONGBOW。一公里外，也算近。",), harrier=("HAYATE。十二枚，一次打完。", "ハヤテ。十二枚，一次打完。"), forge=("爐門開啟，準備升溫。KAGUTSUCHI。", "爐門開啟，準備升溫。カグツチ。"),
            volt=("RAIDEN。準備斷電。", "ライデン。準備斷電。"), aegis=("穹頂之下，沒有傷亡。CUPOLA。",), raptor=("RAPTOR。你的裝甲，歸我了。",), candle=("SMELTER。過載，沒有上限。",), turtle=("GENBU。站在這裡，就不走了。", "ゲンブ。站在這裡，就不走了。"), bison=("MINOTAUR。前面有牆，那就沒有牆。",), hydra=("OROCHI。三門重砲，待命。", "オロチ。三門重砲，待命。"), ding=("YATAGARASU。留在我身邊，就能活。", "ヤタガラス。留在我身邊，就能活。"), reaver=("ASURA。流血，才有力氣。", "アシュラ。流血，才有力氣。"), monolith=("MONOLITH。這不是機甲，這是陣地。",),
            daidara=("DAIDARA。大地，讓路。", "ダイダラ。大地，讓路。"), tiamat=("TIAMAT。連灰燼都不會留下。",), hyperion=("HYPERION。太陽，為你落下。",))

JOBS = []   # (角色, key, 序號, 顯示, 唸法)
for who, t in (("ops", OPS), ("bay", BAY)): JOBS += [(who, k, i, s, s) for k, v in t.items() for i, s in enumerate(v.split("|"), 1)]
JOBS += [("mech", k, 1, v[0], v[-1]) for k, v in MECH.items()]
for who, v in PILOT.items():
    n = {}; L = v.split("|"); assert len(L) == len(CUES), (who, len(L))
    for k, s in zip(CUES, L): n[k] = n.get(k, 0) + 1; JOBS.append((who, k, n[k], s, s))


# 英日台詞直接取字典，字幕與配音是同一句。機甲名全大寫會被逐字母念，改餵唸得出來的寫法
NAME = dict(KESTREL="ケストレル", TSUCHIGUMO="ツチグモ", JACKAL="ジャッカル", KAGEROU="カゲロウ", VESPA="ヴェスパ", WARDEN="ウォーデン", SLEDGE="スレッジ", LONGBOW="ロングボウ", HAYATE="ハヤテ", KAGUTSUCHI="カグツチ",
            RAIDEN="ライデン", CUPOLA="キューポラ", RAPTOR="ラプター", SMELTER="スメルター", GENBU="ゲンブ", MINOTAUR="ミノタウロス", OROCHI="オロチ", YATAGARASU="ヤタガラス", ASURA="アシュラ", MONOLITH="モノリス", DAIDARA="ダイダラ", TIAMAT="ティアマト", HYPERION="ヒュペリオン")
if SUB:
    JS = f"import {{ D }} from {json.dumps((HERE.parent / 'js/dict.js').resolve().as_uri())}; console.log(JSON.stringify(D))"
    D = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], capture_output=True, text=True, check=True).stdout); COL = ("en", "ja").index(LANG)
    say = lambda t: re.sub("|".join(NAME), lambda m: NAME[m[0]] if LANG == "ja" else m[0].capitalize(), t); JOBS = [(w, k, i, D[t][COL], say(D[t][COL])) for w, k, i, t, _ in JOBS]


def spent():   # 總額含生圖那本帳；第二個數字只算配音
    with LOCK: L = json.loads(LEDGER.read_text())
    return sum(r["usd"] for r in L + json.loads((HERE / "ledger_art.json").read_text())), sum(r["usd"] for r in L if r["name"].startswith("voice"))
def book(name, usd, **k):
    with LOCK, open(LEDGER.with_suffix(".lock"), "w") as K:
        fcntl.flock(K, fcntl.LOCK_EX); L = json.loads(LEDGER.read_text()); L.append({"name": name, "usd": round(usd, 7), "reported": False, **k}); t = LEDGER.with_suffix(".tmp"); t.write_text(json.dumps(L, indent=1, ensure_ascii=False)); t.replace(LEDGER)
KEYS = [os.environ[k] for k in ("KILN_XAI_KEY",) if os.environ.get(k)]


def call(url, body, ctype):
    for key in list(KEYS):
        for a in range(3):
            try: return urllib.request.urlopen(urllib.request.Request("https://api.x.ai" + url, body, {"Authorization": "Bearer " + key, "Content-Type": ctype, "User-Agent": UA}), timeout=120).read()
            except urllib.error.HTTPError as e:
                if e.code in (401, 402, 403):
                    with LOCK: key in KEYS and KEYS.remove(key)
                    break
                if e.code not in (429, 500, 502, 503): raise SystemExit(f"HTTP {e.code} {e.read()[:200]}")
                threading.Event().wait(2 + a * 4)
    raise SystemExit("沒有可用的金鑰")


def raw(j):
    who, k, i, _, say = j; v, sp, _ = CAST[who]; return RAW / f"{who}_{k}_{i}_{hashlib.md5(f'{v}{sp}{say}'.encode()).hexdigest()[:6]}.wav"


def tts(j):
    f = raw(j)
    if f.exists(): return 0
    a, b = spent(); usd = len(j[4]) * TTS_USD
    if a + usd > BUDGET or b + usd > VOICE_BUDGET: raise SystemExit(f"預算停止 ${a:.3f}")
    v, sp, _ = CAST[j[0]]; d = call("/v1/tts", json.dumps({"text": j[4], "voice_id": v, "language": LANG, "speed": sp, "output_format": {"codec": "wav", "sample_rate": 24000}}).encode(), "application/json")
    book(f"voice/{SUB + '/' if SUB else ''}{j[0]}/{j[1]}_{j[2]}", usd, chars=len(j[4])); f.write_bytes(d); return usd


TRIM = "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.05,areverse"
# 角色感靠輕度頻寬與壓縮，不靠破音：高頻留到 8–11 kHz 才聽得清字；殘響由 js/voice.js 的 send 統一加，這裡只有合成人與機甲留一點金屬感
FX = dict(radio="highpass=f=150,lowpass=f=9000,acompressor=threshold=-22dB:ratio=3:attack=8:release=140,equalizer=f=2800:t=q:w=1:g=3",
          deep="asetrate=24000*0.95,aresample=24000,atempo=1.0526,highpass=f=85,lowpass=f=8500,acompressor=threshold=-22dB:ratio=3:attack=8:release=140,equalizer=f=2600:t=q:w=1:g=2.5",
          synth="highpass=f=140,lowpass=f=9500,acompressor=threshold=-22dB:ratio=3:attack=8:release=140,aecho=0.9:0.6:9:0.16",
          ops="highpass=f=90,lowpass=f=10500,acompressor=threshold=-22dB:ratio=3:attack=8:release=140,equalizer=f=3200:t=q:w=1:g=2",
          bay="highpass=f=90,lowpass=f=11000,acompressor=threshold=-22dB:ratio=2.5:attack=10:release=160,equalizer=f=3200:t=q:w=1:g=1.5",
          mech="asetrate=24000*0.92,aresample=24000,atempo=1.087,highpass=f=70,lowpass=f=8500,acompressor=threshold=-22dB:ratio=3:attack=8:release=140,aecho=0.9:0.65:12:0.14,bass=g=2:f=130")
LUFS = -16   # 每句都對到同一響度


def ff(*a): return subprocess.run(["ffmpeg", "-v", "info", "-nostdin", "-y", *a], capture_output=True, text=True)
def loud(f):
    s = ff("-i", str(f), "-af", "apad=pad_dur=0.5,ebur128=peak=true", "-f", "null", "-").stderr; return float(re.findall(r"I:\s+(-?[\d.]+|-inf) LUFS", s)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+|-inf) dBFS", s)[-1])
def dur(f): return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout)


def post(j):
    who, k, i, _, _ = j; f = OUT / who / f"{k}_{i}.mp3"; t = RAW / f"_{who}_{k}_{i}.wav"
    if f.exists() and "--post" not in sys.argv and f.stat().st_mtime > raw(j).stat().st_mtime: return
    f.parent.mkdir(parents=True, exist_ok=True); r = ff("-i", str(raw(j)), "-af", f"{TRIM},{FX[CAST[who][2]]}", "-ac", "1", "-ar", "24000", str(t))
    if r.returncode: raise SystemExit(r.stderr[-400:])
    g = LUFS - loud(t)[0]
    for _ in range(4):   # 限幅會吃掉一點響度，量完再補
        r = ff("-i", str(t), "-af", f"volume={g:.2f}dB,aresample=96000,alimiter=limit=0.8:level=0:attack=3:release=60,aresample=24000,afade=t=in:d=0.008", "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "64k", str(f))
        if r.returncode: raise SystemExit(r.stderr[-400:])
        e = LUFS - loud(f)[0]
        if abs(e) < .4: break
        g += e
    t.unlink()
    if r.returncode: raise SystemExit(r.stderr[-400:])


def stt(j):
    f = OUT / j[0] / f"{j[1]}_{j[2]}.mp3"; b = uuid.uuid4().hex; p = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in (("model", "grok-voice-transcribe-2.0"), ("language", LANG), ("format", "true")))
    body = (p + f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n').encode() + f.read_bytes() + f"\r\n--{b}--\r\n".encode(); d = json.loads(call("/v1/stt", body, "multipart/form-data; boundary=" + b)); return j, d["text"], dur(f)


if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True); print(len(JOBS), "句", sum(len(j[4]) for j in JOBS), "字")
    only = after("--check") or after("--only"); JOBS = [j for j in JOBS if not only or f"{j[0]}/{j[1]}" in only]
    if "--check" in sys.argv:
        with cf.ThreadPoolExecutor(4) as p: R = list(p.map(stt, JOBS))
        book("voice_check_stt", sum(r[2] for r in R) * STT_USD, note="單價抓高估")
        key = lambda t: re.sub(r"[^\w]", "", t).lower(); Q = sorted((round(difflib.SequenceMatcher(None, key(j[4]), key(t)).ratio(), 3), "/".join(map(str, j[:3])), j[4], t) for j, t, _ in R)
        (RAW / "stt.json").write_text(json.dumps(Q, ensure_ascii=False, indent=0)); print(f"相似度中位 {Q[len(Q) // 2][0]:.2f}，低於 0.75 的 {sum(q[0] < .75 for q in Q)}/{len(Q)} 句：")
        for q in Q:
            if q[0] < .75 or only: print(*q, sep=" | ")
        sys.exit()
    with cf.ThreadPoolExecutor(4) as p: print("本次 $%.4f" % sum(p.map(tts, JOBS)))
    with cf.ThreadPoolExecutor(5) as p: list(p.map(post, JOBS))
    M, bad = {}, []
    with cf.ThreadPoolExecutor(5) as p: info = list(p.map(lambda j: (dur(f := OUT / j[0] / f"{j[1]}_{j[2]}.mp3"), *loud(f)), JOBS))
    for j, (d, I, pk) in zip(JOBS, info):
        M.setdefault(j[0], {}).setdefault(j[1], []).append([j[3], round(d, 2)])
        if d < .25 or d > 6 or abs(I - LUFS) > 1 or pk > -.3: bad.append((*j[:3], d, I, pk))
    if not only: (OUT / "manifest.json").write_text(json.dumps(M, ensure_ascii=False, separators=(",", ":")))
    print("總長 %.0fs" % sum(i[0] for i in info), "響度 %.1f~%.1f" % (min(i[1] for i in info), max(i[1] for i in info)), "峰值", max(i[2] for i in info), "異常", bad, "累計 $%.4f 配音 $%.4f" % spent(), sum(f.stat().st_size for f in OUT.glob("*/*.mp3") if f.parent.name in CAST) // 1024, "KB")
