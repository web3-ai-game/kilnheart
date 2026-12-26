#!/bin/bash
# 在 VPS（Ubuntu 22.04 以上）用 root 執行。第一次安裝與之後更新都用這支；玩家資料與 /etc/kilnheart.env 不會被覆蓋。
# 用法：sudo bash setup.sh kilnheart.tgz play.example.com
set -euo pipefail
pkg="$(readlink -f "$1")"; domain="$2"; base=/srv/kilnheart
[[ "$domain" =~ ^[a-z0-9.-]+\.[a-z]+$ ]] || { echo "網域格式不對：$domain"; exit 1; }
for c in python3 node caddy; do command -v "$c" >/dev/null || { echo "缺 $c，先安裝再重跑（步驟見 README.md）"; exit 1; }; done
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "node 要 22 以上"; exit 1; }
id kiln >/dev/null 2>&1 || useradd --system --home "$base" --shell /usr/sbin/nologin kiln
install -d -o root -g root -m 755 "$base"; install -d -o kiln -g kiln -m 700 "$base/data" "$base/backup"
new="$base/app.new"; rm -rf "$new"; mkdir "$new"; tar -xzf "$pkg" -C "$new" --no-same-owner; chmod -R a+rX "$new"
if [ ! -f /etc/kilnheart.env ]; then
  sed "s/play\.example\.com/$domain/" "$new/deploy/kilnheart.env.example" > /etc/kilnheart.env; chmod 600 /etc/kilnheart.env
fi
install -m 644 "$new"/deploy/kiln-*.service "$new"/deploy/kiln-*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl stop kiln-net kiln-web 2>/dev/null || true
rm -rf "$base/app.old"; [ -d "$base/app" ] && mv "$base/app" "$base/app.old"; mv "$new" "$base/app"
systemctl enable --now kiln-web kiln-net kiln-backup.timer
# Caddy：只寫自己的站台檔，不動別的網站
install -d /etc/caddy/sites; sed "s/play\.example\.com/$domain/" "$base/app/deploy/Caddyfile" > /etc/caddy/sites/kilnheart.caddy
grep -q 'import sites/\*' /etc/caddy/Caddyfile 2>/dev/null || printf '\nimport sites/*.caddy\n' >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile >/dev/null; systemctl reload caddy
sleep 2; bash "$base/app/deploy/check.sh" "https://$domain" "$base"
echo "要退回上一版：systemctl stop kiln-net kiln-web; mv $base/app $base/app.bad; mv $base/app.old $base/app; systemctl start kiln-web kiln-net"
