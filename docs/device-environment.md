# 设备与构建环境（本机实测）

> 记录本机可闭环的构建边界、JDK17 绿色目录方案与不可沙箱闭环的设备侧能力。
> 真机 WebView 运行时表现（fetch / 流 / 存储 / 录音 / 播放 / 后台冻结续流）沿用 TD-003 / TD-004 / TD-004a，待外部设备点验。

## 1. 本机工具链现状（2026-12-24 实测）

| 项 | 现状 | 备注 |
|---|---|---|
| 系统默认 Java | `/usr/bin/java` = OpenJDK 11.0.33 | 绿色版 JDK17 未替换全局 |
| JDK17 根目录 | `/home/user/jdk17/jdk-17.0.21.1+2` | Temurin 17.0.21.1+2，linux x64 |
| JDK17 可执行文件 | `/home/user/jdk17/jdk-17.0.21.1+2/bin/java` | `java -version` 主版本 17 |
| 安装包 | `/home/user/jdk17/jdk17.tar.gz`（如存在） | 确认不再重装后可删除 |
| 自动引导脚本 | `shell-android/tools/ensure-jdk17.sh` | 先探测已有 JDK17，缺失时下载解压到 `$JDK17_ROOT`（默认 `/home/user/jdk17`），校验主版本必须为 17 |
| Android SDK | `/home/user/android-sdk` | platform android-34、Build Tools 34.0.0；`local.properties` 的 `sdk.dir` 指向该路径 |
| 模拟器 / 容器 | 无 `/dev/kvm`、无 emulator、无 avdmanager、无 docker/podman | 模拟器 / 真机冒烟不可在本机闭环 |

## 2. JDK17 绿色目录原则

这是免安装解压目录：未写系统环境变量，未改动 `/usr`；只有显式指定 `JAVA_HOME=/home/user/jdk17/jdk-17.0.21.1+2`，或由 `shell-android/build-apk.sh` 探测并导出 `JAVA_HOME` 时，项目构建才使用 JDK17。

- AGP 8.5.2 强制要求 JDK17；系统自带 JDK11 会报 `Android Gradle plugin requires Java 17 to run`。其他工具若仍依赖 JDK11，不覆盖全局，采用目录隔离 + 项目级 `JAVA_HOME`。
- `ensure-jdk17.sh` 先读取 `JAVA_HOME` 环境变量，再回退系统候选路径与本机绿色版目录；候选 JDK 主版本必须是 17，JDK11 不会被采用。
- 不要把 JDK17 安装到带空格、中文或非 ASCII 特殊字符的路径；Gradle 与 Android 构建在这类路径上容易出现难定位的问题。
- `jdk17.tar.gz` 解压完成后不参与运行；删除它不影响 JDK17 使用，保留仅便于重装。绿色版卸载只需删除 `/home/user/jdk17` 目录。
- 除非所有终端都明确需要 JDK17，否则不要把 `JAVA_HOME` 和 PATH 永久写入 `~/.bashrc`；项目脚本内显式导出更稳。

## 3. 可复现命令

### 3.1 经引导脚本取得 JDK17（构建脚本已自动调用）

```bash
# 输出可用 JAVA_HOME，供构建脚本捕获
shell-android/tools/ensure-jdk17.sh --print-home

# 输出 export JAVA_HOME/PATH 片段，供当前 shell source 使用
shell-android/tools/ensure-jdk17.sh --export
```

### 3.2 手工准备绿色 JDK17（引导脚本下载兜底的等价命令）

```bash
mkdir -p /home/user/jdk17 && cd /home/user/jdk17
curl -fL -o jdk17.tar.gz \
  "https://api.adoptium.net/v3/binary/latest/17/ga/linux/x64/jdk/hotspot/normal/eclipse"
tar -xzf jdk17.tar.gz
/home/user/jdk17/jdk-17.0.21.1+2/bin/java -version
```

## 4. 出包流程

```bash
# 1. 前端构建（web 侧门禁）
cd web && pnpm install && pnpm build

# 2. 同步前端产物到壳 assets/web，并生成 sha256 清单
bash work/sync-web-to-shell.sh
node work/verify-shell-web.mjs

# 3. 出 debug APK（脚本内探测 JDK17、导出 JAVA_HOME/PATH，拒绝继承系统 Java11）
cd shell-android && bash build-apk.sh
# 产物：deliver/chat-app-debug.apk
```

签名凭据外置：release 签名只从工程外 `deploy/signing.properties` 读取（文件与 keystore 均不入库）；缺失时 release 保持未签名，壳内不写任何口令或密钥。debug 包由 AGP 自动用调试签名。

## 5. 本机可完成 / 不可完成

### 5.1 本机可完成（命令行，不依赖设备）

- Gradle 干净构建与 APK 产物元信息核对（版本号、权限清单、assets 文件哈希）。
- Java / 编译期静态检查；壳层纯逻辑可后续补单元测试。
- 依赖与清单一致性检查（文件数、版本、路径映射）。

### 5.2 本机不可完成（需外部环境）

- APK 安装与启动、首次设置引导交互。
- WebView 页面渲染、返回键历史回退、生命周期暂停 / 恢复行为。
- 真机网络链路：fetch / SSE 流式回流、CORS、本地存储放行实测（TD-003）。
- 真机录音 / 音频播放硬件与 WebView 差异（TD-004）；后台冻结与 SSE 续流（TD-004a）。
- 传感器、触控、后台 / 前台切换等设备级行为。

### 5.3 设备冒烟触发条件（满足其一即可推进）

1. 接入真机并通过 ADB 连接；
2. 使用具备 KVM（`/dev/kvm`）与 CPU 虚拟化标志的主机；
3. 在外部 CI 设备农场 / 云手机上执行冒烟脚本。

## 6. 卡壳信号与检查顺序

| 现象 | 检查顺序 |
|---|---|
| `Android Gradle plugin requires Java 17 to run` | 检查 `JAVA_HOME` 与 `java -version`；确认 `build-apk.sh` 已把 JDK17 的 `bin` 放到 PATH 最前；环境变量指向 JDK11 时应被拒绝并回退到绿色版 JDK17 |
| 下载 Gradle 发行版 / 依赖失败 | 先 `unset` 代理环境变量重试；网络受限时在有代理的环境准备 Gradle 与依赖缓存后挂载到 `$GRADLE_USER_HOME` |
| 缺少 `curl` 或压缩包结构损坏 | 记录命令缺失 / 归档校验失败；不要手工改全局 Java；可由具备网络与包管理器的环境准备 JDK17 绿色目录后挂载到 `$JDK17_ROOT` |
| 新容器或重置环境后构建失败 | 先跑 `tools/ensure-jdk17.sh --print-home` 验证 JDK17，再检查 Android SDK Platform 34 与 Build Tools 34.0.0 是否完整 |

## 7. 关联索引

- `shell-android/tools/ensure-jdk17.sh`：JDK17 探测、主版本校验、缺失时绿色目录下载解压与环境片段输出。
- `shell-android/build-apk.sh`：调用 JDK17 引导脚本，完成 Android SDK 探测、项目级环境导出与 debug 出包。
- `docs/tech-debt.md`：TD-003 / TD-004 / TD-004a（真机待验）、TD-013（JDK17 隔离与出包边界）、TD-014（壳身份占位待拍板）。

## 8. Java SSL 信任库阻塞与静默修复（2026-12-29 晚已闭环）

- **症状**：`./gradlew :app:lintDebug` 拉取 `com.android.tools.lint:lint-gradle:31.5.2` 报 `PKIX path building failed: unable to find valid certification path`（`dl.google.com` 与 `maven.apache.org` 同时报错）；`assembleDebug` 走已有缓存仍可通过。
- **根因**：沙箱出站网关透明终止 TLS（链尾根证书为 `C=CN, O=volcengine, CN=alb-outbound-gateway CA`），该根证书已被系统 `/usr/local/share/ca-certificates/` 信任（故 `curl` 返回 HTTP 200），但 JDK17 自带的 `lib/security/cacerts` 不含它。不是 JDK17 版本问题（绿色 JDK17 为 `17.0.21.1+2`），也无需 `apt` 全局安装 JDK。
- **修复方式（不改全局配置）**：新建独立用户级信任库 `/home/user/.config/dschat-android/cacerts.jks`（拷贝 JDK17 默认 `cacerts` + 导入 `/usr/local/share/ca-certificates` 全部 `.crt` + 网关链尾根证书，`keytool` 导入，默认口令 `changeit`）；仅通过脚本导出 `GRADLE_OPTS="-Djavax.net.ssl.trustStore=... -Djavax.net.ssl.trustStorePassword=changeit"`，不修改 `/usr/lib/jvm` 与绿色 JDK 原目录内的 `cacerts`。
- **统一入口脚本（新增，入库）**：`work/android-build-env.sh`（自动调 `shell-android/tools/ensure-jdk17.sh`、缺信任库时静默生成、导出 `JAVA_HOME` / `ANDROID_HOME` / `GRADLE_OPTS`）。用法：
  ```bash
  source work/android-build-env.sh
  (cd shell-android && ./gradlew :app:assembleDebug :app:lintDebug --no-daemon)
  ```
- **实测结果**：在清空环境变量（`env -i`）的全新 shell、全新临时 truststore 目录下执行上述流程，`assembleDebug` + `lintDebug` 组合 **BUILD SUCCESSFUL（exit 0）**；lint 报告 **0 error、1 个既有 Warning**（`SetJavaScriptEnabled`）。APK 输出在 `shell-android/app/build/outputs/apk/debug/app-debug.apk`（约 2.22 MB，`aapt`/`apksigner` 已验证）。
