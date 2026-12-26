#!/usr/bin/env bash
# 把 web/dist 清旧后同步到 shell-android/app/src/main/assets/web，
# 并生成 sha256 清单到 work/shell-web-manifest.txt，供 verify-shell-web.mjs 核验。
set -euo pipefail
cd "$(dirname "$0")"
REPO_ROOT="$(cd .. && pwd)"
WEB_DIST="$REPO_ROOT/web/dist"
ASSETS="$REPO_ROOT/shell-android/app/src/main/assets/web"
MANIFEST="$REPO_ROOT/work/shell-web-manifest.txt"

[ -f "$WEB_DIST/index.html" ] || {
  echo "error: $WEB_DIST 缺少 index.html；请先在 web/ 执行 pnpm build" >&2
  exit 1
}

rm -rf "$ASSETS"
mkdir -p "$ASSETS"
cp -R "$WEB_DIST/." "$ASSETS/"

# 相对路径 + sha256，按文件名排序，便于逐文件核验一致性。
( cd "$ASSETS" && find . -type f | sed 's|^\./||' | LC_ALL=C sort | while read -r f; do
  sha256sum "$f"
done ) > "$MANIFEST"

echo "已同步：$ASSETS"
echo "清单：$MANIFEST（$(wc -l < "$MANIFEST") 个文件）"
