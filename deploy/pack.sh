#!/bin/bash
# 在自己電腦執行：把要上線的檔案打成一包。不含測試、Blender 原始檔、玩家資料與任何金鑰。
# 用法：deploy/pack.sh [輸出檔]
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-kilnheart.tgz}"
case "$out" in /*) ;; *) out="$PWD/$out" ;; esac
stage="$(mktemp -d)"; trap 'rm -rf "$stage"' EXIT
python3 deploy/slim.py "$stage"          # 瘦身後的靜態檔與預先壓好的 .gz，原始 assets/ 不動
COPYFILE_DISABLE=1 tar -cf - --exclude='net/data' --exclude='__pycache__' --exclude='.DS_Store' --exclude='.env*' server.py net deploy | tar -xf - -C "$stage"
COPYFILE_DISABLE=1 tar -czf "$out" -C "$stage" --exclude='net/data' --exclude='__pycache__' --exclude='.DS_Store' --exclude='.env*' .
if tar -tzf "$out" | grep -E '(^|/)(net/data|\.env)'; then echo "包裡有不該出現的檔案，已刪除"; rm -f "$out"; exit 1; fi
ls -lh "$out"
