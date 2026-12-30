#!/usr/bin/env bash
# 安卓构建环境准备（绿色 JDK17 + SDK34 + 项目级 Java SSL 信任库）。
# 用法：source work/android-build-env.sh
# 原则：不修改系统 /usr/lib/jvm 全局 cacerts、不写系统全局环境变量；仅当前 shell 导出 JAVA_HOME/GRADLE_OPTS。
set -euo pipefail

WORK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$WORK_DIR/.." && pwd)"
JDK17_HOME="$(bash "$REPO_ROOT/shell-android/tools/ensure-jdk17.sh" --print-home 2>/dev/null | tail -n1)"
export JAVA_HOME="$JDK17_HOME"
export ANDROID_HOME="${ANDROID_HOME:-/home/user/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$PATH"

# 本地独立信任库：JDK 默认 cacerts 副本 + 系统注入根证书（如云网关 alb-outbound-gateway CA），避免 Java PKIX 握手失败。
TRUST_DIR="${DSCHAT_TRUST_DIR:-$HOME/.config/dschat-android}"
TRUST_STORE="$TRUST_DIR/cacerts.jks"
mkdir -p "$TRUST_DIR"
if [ ! -s "$TRUST_STORE" ]; then
  cp "$JAVA_HOME/lib/security/cacerts" "$TRUST_STORE"
  chmod 600 "$TRUST_STORE"
  while IFS= read -r crt; do
    [ -f "$crt" ] || continue
    alias_name="extra-$(basename "$crt" .crt | tr -c 'A-Za-z0-9' '_')"
    "$JAVA_HOME/bin/keytool" -importcert -noprompt -storetype JKS -keystore "$TRUST_STORE" \
      -storepass changeit -alias "$alias_name" -file "$crt" >/dev/null 2>&1 || true
  done < <(find /usr/local/share/ca-certificates -name "*.crt" -type f 2>/dev/null)
  # 兜底：抓一次 dl.google.com 链尾自签名根证书导入（透明代理网关场景）
  tmp_chain="$(mktemp)"
  if openssl s_client -connect dl.google.com:443 -servername dl.google.com -showcerts </dev/null >"$tmp_chain" 2>/dev/null; then
    python3 - "$tmp_chain" "$TRUST_DIR" "$JAVA_HOME" "$TRUST_STORE" <<'PY'
import sys, re, subprocess
data = open(sys.argv[1]).read()
t_dir, java, ts = sys.argv[2], sys.argv[3], sys.argv[4]
certs = re.findall(r'-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----', data, re.S)
if certs:
    p = f"{t_dir}/gateway-root.crt"
    open(p, "w").write(certs[-1])
    subprocess.run([f"{java}/bin/keytool", "-importcert", "-noprompt", "-storetype", "JKS", "-keystore", ts,
                    "-storepass", "changeit", "-alias", "gateway-chain-root", "-file", p],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
PY
  fi
  rm -f "$tmp_chain"
fi

# 仅追加 truststore 参数，保留调用方已有的 GRADLE_OPTS
case "${GRADLE_OPTS:-}" in
  *"-Djavax.net.ssl.trustStore="*) : ;;
  *) export GRADLE_OPTS="${GRADLE_OPTS:+$GRADLE_OPTS }-Djavax.net.ssl.trustStore=$TRUST_STORE -Djavax.net.ssl.trustStorePassword=changeit" ;;
esac

echo "android env ok: JAVA_HOME=$JAVA_HOME | ANDROID_HOME=$ANDROID_HOME | trustStore=$TRUST_STORE" >&2
