# P3 独立复核报告（P2 遗留返工 + 依赖方向结构测试加固）

- 复核对象根：`/home/user/Doubao/chats/729305557991426/chat-app/`
- 复核角色：独立审核 agent，只审不改；未修改 `web/` 产品源码、壳工程源码与方案文档结论；反证实验的临时样例验完已删除还原。
- 复核日期：2026-12-24
- 复核方式：门禁在沙箱独立重跑（type/lint/build/test）、复跑真实模型探针、`work/verify-shell-web.mjs` 哈希核验、APK 解包泄漏扫描、源码依赖方向与纯函数清单静态核对；对结构测试做了"植入越层/副作用样例 → 验证测试能失败 → 还原"的反证实验。
- 对照前序：`docs/review/p0-review.md`、`p1-review.md`、`p1-final-review.md`、`p2-review.md`；本轮进度见 `docs/progress.md`（2026-12-24 段）。

---

## 1. 总体结论

**APPROVE（可进入 P3 四层验收）。**

一句话理由：新增 3 条依赖方向结构测试经反证实验证实真实可拦截（协议层反向依赖、纯函数触碰副作用全局均能使测试失败，非空转绿灯）；P2 遗留返工（壳注释口径、入口文档回填、`.gitignore`）逐条核实到位；web 回归 type/lint/build/test/探针/泄漏扫描全绿，45 例单测、dist 153 文件、APK 哈希一致；技术债与 5 项待拍板登记如实、未替用户定稿。剩余为低优观察项，不阻塞进入 P3。

---

## 2. 按复核要点逐条判定

### 要点 1 — 结构测试有效性（重点，防空转绿灯）：**PASS**

**测试真实执行（全量 `pnpm test`，node:test + tsx）**

- 全量跑 `pnpm test`：`# tests 45 / # pass 45 / # fail 0`，退出码 0。
- 结构用例在全量序列中编号 39 / 40 / 41，三条断言均真实执行、非被跳过：
  - `ok 39 - 协议层 services/api/** 不反向依赖领域层 / 展示层 / 入口`
  - `ok 40 - 展示层 components/** app/** 不直连协议层 services/api/**`
  - `ok 41 - 纯函数模块不直连 DOM / 网络 / 存储 / 导航副作用全局`
- 测试文件：`web/test/structure.test.ts`；未引入 jsdom / 新测试框架，沿用 node:test + tsx。

**反证实验（植入样例 → 验证能失败 → 验完还原）**

- **反证 A（协议层反向依赖，对应测试 39）**：临时在 `web/src/services/api/_probe-violation.ts` 写入 `import { getReplyText } from '../chat/reply.js'`，全量 `pnpm test` 后测试 39 转为 `not ok 39`，违规边被明确报出：
  - `services/api/_probe-violation.ts -> ../chat/reply.js（services/chat/reply.js）：协议层不得反向依赖领域/展示/入口`
  - 测试 40 / 41 仍 `ok`，互不串扰。证明该断言扫描的是真实 import 边、非空转。
- **反证 B（纯函数副作用全局，对应测试 41）**：临时在清单内纯函数 `src/utils/id.ts` 末尾注入一行 `const _probe = navigator`，全量跑后测试 41 转为 `not ok 41`：
  - `utils/id.ts：出现禁用副作用全局 navigator；纯函数模块不得直连…`
  - 证明副作用全局断言真实匹配清单内文件。
- **还原确认**：反证临时文件 `_probe-violation.ts` 已删除；`id.ts` 已还原，`grep -c "_probe" src/utils/id.ts` 为 `0`；还原后复跑全量 `pnpm test` 回到 `45 过 / 0 失败`。临时样例未进入交付产物。

**守卫与解析逻辑静态核对（`structure.test.ts`）**

- **非空守卫**：清单（`PURE_MODULES`）中任一文件不存在，主动报"清单中的纯函数模块不存在，请核对清单是否过期"违规，不会静默通过；边扫描遍历 `src/` 下全部 `.ts/.tsx`。
- **边解析**：`edgesOf` 仅解析静态 `import/export ... from '<spec>'` 相对路径（含 TS/ESM 的 `.js` 后缀）；`layerOf` 将 `services/api/` 归 api、`components/`+`app/` 归 presentation、`services/adapters|storage|speech/` 归 adapter、其余 `services/` 归 domain、其余归 shared，与 `docs/architecture.md` §2 分层一致。
- **剥离噪声（`stripNoise`）**：依次去除单引号串、双引号串、模板串、块注释、行注释，再以 `\b` 词边界匹配禁用全局。类型字面量 `'document'` 先被单引号正则替换为空格，不会误报——实测 `services/chat/history/toLocal.ts:82` 的 `type: 'document'`（附件类型字面量）在测试 41 下不报错。
- **纯函数清单与架构一致性**：`PURE_MODULES` 22 项（reply/branches/describe/drafts/latestReminder/sessionGroups/view、history/format|paths|schema|toArchive|toLocal、api/parseEvent|errors|sse、location/locationData/uploadExts、utils/abort|format|id|url）与 `architecture.md` §2.2/2.3 对齐；副作用模块（store/backup/db/import-export archive/recorder/readAloud/localKv/indexedDbSession/adapters/clipboard/resizeUploadImage 等）按注释排除在清单外。清单内抽样 `drafts.ts`、`history/*.ts`、`api/errors.ts`、`utils/abort.ts` 原始源码均无禁用全局命中。
- **反证 A 实测**：`../chat/reply.js` 后缀路径被正确解析到 `services/chat/reply.js`，`.js` 后缀兼容有效。

**观察项**

- 边扫描不覆盖动态 `import()` / `require()`；基线源码均为静态 import，当前不构成漏检。后续若引入动态加载，需在结构测试补充对应断言。
- 两个边断言在"扫描目录为空"时无文件级非空守卫；当前 `src/` 非空且反证已证明真实边可被拦截，风险低；可后续补一条"扫描到的文件数 > 0"的断言兜底。

### 要点 2 — 返工真实性：**PASS（带观察项）**

**壳注释口径回填**

- 全工程 grep `JDK 11 / JDK11 / 不可构建 / 未出包 / 出包待可用环境`：`shell-android/app/src`、`shell-android/*.gradle`、`build-apk.sh`、`tools/` 下 **0 命中**（`NO_STALE_COMMENT`），旧矛盾结论已清除。
- `MainActivity.java` 头注释口径现为：系统默认 Java 11 不继承，经 `tools/ensure-jdk17.sh` 取绿色 Temurin JDK17 隔离，本机已出 debug APK（TD-013 部分闭环）；模拟器/真机运行时表现待外部设备点验（TD-003/004/004a）。
- `shell-android/build.gradle` 头注释同口径回填；`app/build.gradle` 签名段注释保留"凭据外置、不入库"表述，无 JDK11 旧口径残留。

**入口文档回填**

- `AGENTS.md:7` 状态行：P0/P1 沙箱闭环已复核，P2 壳骨架与 debug APK 已在沙箱绿色 JDK17 出包核验；真机表现、后台冻结续流、origin/CORS 仍待真机点验，未宣称通过。`AGENTS.md:45` 出包命令注释同步回填。
- `README.md:4/:8`：状态行与目录说明均改为"壳骨架与 debug APK 已在沙箱绿色 JDK17 出包核验"，与 `progress.md`/`plan.md` 一致。

**壳工程整洁度与凭据**

- 新增 `shell-android/.gitignore`，覆盖 `app/build/`、`build/`、`.gradle/`、`local.properties`、`deploy/`、`*.keystore`、`*.jks`、`*.p12`、`deliver/`、`*.log`、`.DS_Store`。
- `shell-android/local.properties` 仅 `sdk.dir=/home/user/android-sdk`；无 password/key/secret/token/storefile/keyAlias 等凭据命中。

**观察项**

- `progress.md`「未重出 APK 的说明」表述"本轮未改动前端产品源码与壳 Java/gradle"，而返工 1 实际改动了 `MainActivity.java` 与两个 `build.gradle` 的**注释口径**（非业务逻辑/配置、不进编译产物）。字面略有出入，但注释变更不改变产物、`verify-shell-web` 哈希一致，APK 无需重出，属措辞严谨性问题，不构成 FAIL。

### 要点 3 — web 回归：**PASS**

**门禁独立重跑（`web/`）**

| 门禁 | 命令 | 实测结果 | 自述 | 判定 |
|---|---|---|---|---|
| 类型检查 | `pnpm type`（tsc） | 退出码 0，无类型报错 | type 0 | 一致 |
| 代码检查 | `pnpm lint`（oxlint） | `Found 0 warnings and 0 errors`，140 文件 | 0/0，140 文件 | 一致 |
| 生产构建 | `pnpm build`（rspack） | 退出码 0，`Rspack compiled successfully`；`dist/` **153 文件、4.6M** | 153 / 4.6M | 一致 |
| 单测 | `pnpm test` | **45 例通过 / 0 失败**（含结构 3 例） | 45 过 | 一致 |
| 产物哈希 | `node work/verify-shell-web.mjs` | `dist 153 / assets 153`，`VERIFY_OK`，缺失/多出/不一致均 0 | VERIFY_OK | 一致 |

**真实模型探针（`work/p0-real-turn.mjs`，复跑）**

- 实测：`OUTCOME=done`、状态码 `200`、`Content-Type=text/event-stream`、`PROBE_BYTES=7140`、`PROBE_EVENTS=114`、`CHARS=90`、`JS_ERRORS=[]`、notice 无。
- 自述为 94 字 / 7259 字节 / 116 帧；本轮字数/字节/帧数有自然波动，关键闭环信号（done / 200 / text-event-stream / JS_ERRORS 空）全部满足，非门禁失败。

**泄漏扫描**

- `web/dist`：无 `/home/user`、`.claude`、`settings.json`、长 `sk-` 密钥串命中；`sk-` 原始命中 5 项均为 CSS 类名/哈希片段（`sk-ac14ac`、`sk-checkbox`、`sk-line`、`sk-list`、`sk-type`），非 API Key。
- 现有 APK 解包复核：`assets/web` 153 文件；`sk-` 长串、`/home/user`、`.claude`、`settings.json`、令牌取值 **0 命中**。
- 凭据纪律：未读取/打印/复述任何 Key 取值；探针 Key 仍按名从环境读取、不落盘。

### 要点 4 — 债登记与待拍板：**PASS**

**技术债核对（`docs/tech-debt.md`）**

- **TD-015**（探针响应片段留存，待办）已补登，描述与现状一致。
- **TD-001** 用例计数已更新为 **45 例**（纯函数 + 结构方向 node:test 用例；组件层无 jsdom 不做组件单测，部分闭环）。
- **TD-009**（第三方 LICENSE 聚合）、**TD-010**（模型/提示词/审核等级硬编码，待评估）、**TD-011**（rAF 调度端口未抽，待评估）均在册；TD-002/003/004/004a/012/013/014 状态如实。
- 证据分层：TD-003/004/004a/013 仍标"待验证 / 部分闭环"，未把模拟器/真机运行时标为已通过；本机无 `/dev/kvm`、无 emulator/docker 的边界已在 TD-013 与 `device-environment.md` 记载。

**待拍板事项核对（`docs/decisions.md` §待拍板汇总，80–84 行）**

- 5 项均未被擅自定稿：路线 A/B、目标平台、产品名/包名、协议通道（Anthropic 兼容线 / OpenAI 兼容线）、语音/附件/历史 ZIP 取舍；对应勾选框（`:28/:29`）仍为 `[ ]`，状态行明确"仍未决，勾选框不替用户定稿"。

**功能接线抽查**

- 联网搜索（`web_search`）、读链接（`web_fetch`/`read_link`）、来源引用（`citations_delta`）、附件（Files/`attachments.ts`）、ASR/TTS（recorder/asr/readAloud/tts）、历史 ZIP（`history/zipReader|zipWriter` 链路）在对应 services/components 均有接线；`services/api/` 下无对 `../chat`、`../components`、`../app` 的反向 import 命中。

---

## 3. 返工 / 缺口清单

**无 FAIL 级返工项，无 INCOMPLETE 缺口。**

按严重度排序的低优跟踪项（不阻塞进入 P3）：

| # | 严重度 | 问题 | 位置 | 依据 | 建议动作 |
|---|---|---|---|---|---|
| O-1 | 低 | 边扫描不覆盖动态 `import()` / `require()`，当前基线均为静态 import | `web/test/structure.test.ts` `edgesOf` | 正则仅匹配 `import/export ... from` | 后续引入动态加载时补充动态 import 边断言 |
| O-2 | 低 | 边断言无"扫描文件数 > 0"的非空兜底 | `web/test/structure.test.ts` 两条边用例 | 目录为空时循环不产生违规即通过 | 补一条扫描文件数断言，防目录结构变动后空转 |
| O-3 | 低 | `progress.md`「未重出 APK 说明」称未改动壳 Java/gradle，与注释口径回填字面略有出入 | `docs/progress.md` 末段 | 返工 1 改了 MainActivity/gradle 注释 | 措辞改为"未改动壳业务逻辑与构建配置，仅注释口径回填" |

---

## 4. 待拍板项核对表

| # | 待拍板事项 | 当前状态 | 复核结论 |
|---|---|---|---|
| 1 | 技术路线：A 复用 chat-demo / B 原生重写（推荐 A） | 未决 | `decisions.md:28` 勾选框未勾，未替用户定稿 ✅ |
| 2 | 目标平台：仅 Android APK / 同时 Web / 桌面 | 未决 | `decisions.md:81`，未决 ✅ |
| 3 | 产品名与安卓包名（当前占位 `com.self.chatapp.placeholder` / "ChatApp（占位）"） | 未决 | `decisions.md:82`、TD-014，占位未视为定稿 ✅ |
| 4 | 协议通道：仅 Anthropic 兼容线 / 另加 OpenAI 兼容线 | 未决 | `decisions.md:83`，未决 ✅ |
| 5 | 功能取舍：语音 ASR/TTS、附件上传、历史 ZIP 导入导出（默认保留） | 未决 | `decisions.md:84`，未决 ✅ |

---

## 5. 观察项

- 探针字数/字节/帧数随模型当次响应自然波动；复核以闭环信号（done / 200 / text-event-stream / JS_ERRORS 空）为准，不把数值波动记为失败。
- 结构测试为静态门禁，不进运行时产物；本轮未改动前端产品源码与壳业务逻辑，现有 `deliver/chat-app-debug.apk` 解包哈希仍与当前 `web/dist` 一致，未重出包合理。
- 本地无 jsdom、无 KVM/模拟器，按既有 rubric 不计 FAIL；组件层单测、真机 WebView 差异、后台冻结续流仍随 TD-001/003/004/004a 待外部环境闭环。
