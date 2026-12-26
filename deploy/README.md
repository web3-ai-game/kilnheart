# 上 VPS 的步驟

架構：Caddy 收 443（TLS 自動），網頁轉 8090、`/net` 轉 8091。兩個服務都只聽 127.0.0.1，外面只開 80 與 443。

| 檔案 | 用途 |
|---|---|
| `pack.sh` | 自己電腦上打包（約 370 MB，不含玩家資料與金鑰），會先叫 `slim.py` |
| `slim.py` | 模型捨入後預先 gzip、貼圖另存半尺寸與四分之一尺寸；只寫到暫存資料夾，原始 `assets/` 不動。自己電腦要有 Python 的 Pillow |
| `setup.sh` | VPS 上安裝與更新，玩家資料不會被覆蓋，舊版留一份可退回 |
| `check.sh` | 上線後健檢：頁面、模型、連線升級、後端檔案不外露、拒絕別的網站 |
| `kiln-web.service` `kiln-net.service` | 開機自動啟動、當掉自動重啟 |
| `kiln-backup.*` | 每天 05:10 備份帳號，留 14 天 |
| `Caddyfile` | 反向代理與憑證 |
| `kilnheart.env.example` | 環境變數範本，真的值只放 VPS 的 `/etc/kilnheart.env` |

## 需要先準備
1. Ubuntu 22.04 以上，2 核 2 GB 起；20 房 40 人約吃 35% 單核。
2. 一個網域，A 記錄指到 VPS。WebGPU 只在 https 下可用，不能只用 IP。
3. VPS 上裝好 `python3`、`node` 22 以上、`caddy`。

## 第一次上線與之後更新
```bash
deploy/pack.sh kilnheart.tgz
scp kilnheart.tgz deploy/setup.sh root@VPS:/root/
ssh root@VPS 'bash /root/setup.sh /root/kilnheart.tgz play.example.com'
```
更新時 8091 會重啟，進行中的對戰會中斷，挑沒人的時段。

## Google 登入（選填）
Google Cloud → API 和服務 → 憑證 → 建立「OAuth 用戶端 ID」，類型選網頁應用程式：
- 已授權的 JavaScript 來源：`https://網域`（結尾不加斜線）
- 已授權的重新導向 URI：`https://網域/`（結尾一定要有斜線）
- OAuth 同意畫面的範圍只要 `openid`

把 Client ID 填進 `/etc/kilnheart.env` 的 `ARENA_GOOGLE_ID=`，再 `systemctl restart kiln-net`。不需要用戶端密鑰。留空或格式不對就不顯示按鈕，帳密登入不受影響。

## 上線前還缺的決定
- 金流：真的收款商還沒接，`ARENA_PAY` 留空時商店顯示未開放。
- 本機的「資源補滿」只在 localhost 生效，正式網域不會觸發。

## 驗證狀態
已在 Ubuntu 24.04 上安裝並更新過，`check.sh` 13 項通過。剛重啟就檢查時，「連線服務」可能誤報一次失敗，重跑即可。
