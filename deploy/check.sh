#!/bin/bash
# 上線後健檢。用法：check.sh https://play.example.com
set -u
url="${1:?要給網址}"; web="${WEB:-http://127.0.0.1:8090}"; net="${NET:-http://127.0.0.1:8091}"; bad=0
ok() { if [ "$2" = "$3" ]; then echo "通過  $1"; else echo "失敗  $1（得到 $2，應為 $3）"; bad=1; fi; }
code() { curl -s -m 10 -o /dev/null -w '%{http_code}' "$@"; }
ok "網頁服務" "$(code "$web/")" 200
ok "連線服務" "$(curl -s -m 10 "$net/health")" ok
ok "首頁" "$(code "$url/")" 200
ok "遊戲程式" "$(code "$url/js/main.js")" 200
ok "模型檔" "$(code "$url/assets/beacon.glb")" 200
for p in /server.py /net/server.mjs /net/data/ /deploy/setup.sh /.env /test/rules.mjs; do ok "不對外 $p" "$(code "$url$p")" 404; done
up=(-H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' --http1.1)
ok "連線升級" "$(code "${up[@]}" -m 3 -H "Origin: $url" "$url${NETPATH-/net}")" 101
ok "拒絕別的網站" "$(code "${up[@]}" -m 3 -H 'Origin: https://evil.example' "$url${NETPATH-/net}")" 403
exit $bad
