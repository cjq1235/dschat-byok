#!/usr/bin/env bash
# 安卓 debug 出包脚本（壳骨架）。
# 边界：AGP 8.5.2 强制 JDK17；系统默认 Java 11 不继承，项目级经 tools/ensure-jdk17.sh
# 隔离绿色 JDK17 目录，不写系统 /usr、不改全局 JAVA_HOME。
# 真机安装 / WebView 运行时表现待外部设备点验（TD-003 / TD-004 / TD-004a）。
set -euo pipefail
cd "$(dirname "$0")"

# --- JDK17 绿色目录（项目级显式导出）---
JAVA_HOME="$(tools/ensure-jdk17.sh --print-home)"
export JAVA_HOME
export PATH="$JAVA_HOME/bin:$PATH"

# 拒绝继承系统 Java11：构建前再次校验主版本必须为 17。
JAVA_MAJOR="$("$JAVA_HOME/bin/java" -version 2>&1 | sed -n 's/.*"\([0-9][0-9]*\)\..*/\1/p' | head -n1)"
if [ "$JAVA_MAJOR" != "17" ]; then
  echo "error: JAVA_HOME 指向非 JDK17（主版本=${JAVA_MAJOR:-未知}），拒绝出包" >&2
  exit 1
fi

# --- Android SDK ---
ANDROID_HOME="${ANDROID_HOME:-/home/user/android-sdk}"
export ANDROID_HOME ANDROID_SDK_ROOT="$ANDROID_HOME"
[ -d "$ANDROID_HOME/platforms" ] || { echo "error: 未找到 Android SDK：$ANDROID_HOME" >&2; exit 1; }

echo "JAVA_HOME=$JAVA_HOME"
"$JAVA_HOME/bin/java" -version
echo "ANDROID_HOME=$ANDROID_HOME"

# 前端产物应由 work/sync-web-to-shell.sh 同步到 assets/web。
if [ ! -f app/src/main/assets/web/index.html ]; then
  echo "error: 前端产物缺失；请先在 web/ 执行 pnpm build，再跑 work/sync-web-to-shell.sh" >&2
  exit 1
fi

mkdir -p ../deliver
./gradlew :app:assembleDebug --no-daemon
cp app/build/outputs/apk/debug/app-debug.apk ../deliver/chat-app-debug.apk
echo "debug APK 已产出：deliver/chat-app-debug.apk"
