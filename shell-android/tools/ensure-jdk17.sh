#!/usr/bin/env bash
# 项目级 JDK17 绿色目录探测 / 初始化脚本。
# 原则：只在项目指定的绿色解压目录准备 JDK17；不写系统 /usr，不永久修改全局 JAVA_HOME/PATH。
# 用法：
#   tools/ensure-jdk17.sh --print-home   # 输出可用 JAVA_HOME，供构建脚本捕获
#   tools/ensure-jdk17.sh --export       # 输出 export JAVA_HOME/PATH 片段，供 source 使用
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
JDK_ROOT="${JDK17_ROOT:-/home/user/jdk17}"
MODE="${1:---print-home}"
log() {
  printf '%s\n' "$*" >&2
}
major_version() {
  local java_bin="$1"
  "$java_bin" -version 2>&1 | sed -n 's/.*"\([0-9][0-9]*\)\..*/\1/p; t; s/.*"\([0-9][0-9]*\)".*/\1/p' | head -n1
}
valid_jdk17() {
  local candidate="$1" java_bin major
  [ -n "$candidate" ] || return 1
  java_bin="$candidate/bin/java"
  [ -x "$java_bin" ] || return 1
  major="$(major_version "$java_bin")"
  if [ "$major" = "17" ]; then
    log "JDK17 已命中：$candidate"
    return 0
  fi
  log "跳过非 JDK17：$candidate（主版本=${major:-未知}）"
  return 1
}
detect_existing() {
  local candidate dir java_bin
  for candidate in "${JAVA_HOME:-}" /usr/lib/jvm/java-17-openjdk-amd64 "$JDK_ROOT/jdk-17.0.21.1+2"; do
    if valid_jdk17 "$candidate"; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  if [ -d "$JDK_ROOT" ]; then
    for dir in "$JDK_ROOT"/*; do
      [ -d "$dir" ] || continue
      java_bin="$dir/bin/java"
      if [ -x "$java_bin" ] && [ "$(major_version "$java_bin")" = "17" ]; then
        log "JDK17 已命中：$dir"
        printf '%s\n' "$dir"
        return 0
      fi
    done
  fi
  return 1
}
download_and_extract() {
  local arch tarball extracted_dir
  case "$(uname -m)" in
    x86_64|amd64) arch=x64 ;;
    aarch64|arm64) arch=aarch64 ;;
    *) log "错误：未支持的 CPU 架构 $(uname -m)；请手工准备 JDK17。"; exit 1 ;;
  esac
  log "未找到可用 JDK17；开始下载 Adoptium Temurin 17（linux ${arch}）到绿色目录：$JDK_ROOT"
  mkdir -p "$JDK_ROOT"
  tarball="$JDK_ROOT/jdk17.tar.gz"
  if ! command -v curl >/dev/null 2>&1; then
    log "错误：缺少 curl，无法下载 JDK17；请先在系统包管理器安装 curl，或手工解压 JDK17 到 $JDK_ROOT。"
    exit 1
  fi
  curl -fL --retry 2 --connect-timeout 20 -o "$tarball" \
    "https://api.adoptium.net/v3/binary/latest/17/ga/linux/${arch}/jdk/hotspot/normal/eclipse"
  extracted_dir="$(tar -tzf "$tarball" | head -n1 | sed -n 's#/.*##p')"
  if [ -z "$extracted_dir" ]; then
    log "错误：JDK 压缩包结构无法识别：$tarball"
    exit 1
  fi
  tar -xzf "$tarball" -C "$JDK_ROOT"
  local installed="$JDK_ROOT/$extracted_dir"
  if ! valid_jdk17 "$installed"; then
    log "错误：解压产物未通过 JDK17 校验：$installed"
    exit 1
  fi
  printf '%s\n' "$installed"
}
JAVA_HOME="$(detect_existing || true)"
if [ -z "$JAVA_HOME" ]; then
  JAVA_HOME="$(download_and_extract)"
fi
case "$MODE" in
  --print-home)
    printf '%s\n' "$JAVA_HOME"
    ;;
  --export)
    printf 'export JAVA_HOME=%q\n' "$JAVA_HOME"
    printf 'export PATH=%q\n' "$JAVA_HOME/bin:$PATH"
    ;;
  *)
    log "错误：未知模式 $MODE；支持 --print-home 或 --export。"
    exit 2
    ;;
esac
