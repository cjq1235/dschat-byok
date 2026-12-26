# DeepChat v0.2.4 正式 debug APK 核心真机回归 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不卸载、不清数据、不读取 Key、不修改固定 APK 的前提下，完成 `deliver/deepchat-debug-v0.2.4.apk` 在已连接华为手机上的核心发布回归，并留下可复核、已脱敏的真机证据。

**Architecture:** 以 ADB 真实输入为唯一真机点击路径，以独立 Node.js 辅助脚本完成 UI 坐标解析、截图和 CDP 只读取证；logcat 只转储不清洗设备日志。安装前全量备份是硬门禁，所有新数据测试结束后再导出最新全量 ZIP，并在无新写入时导入同一文件。任何需要修复的失败都结束本轮，不在设备上注入垫片或改写业务状态。

**Tech Stack:** Windows Bash、ADB、Android `uiautomator` / `input` / `logcat`、WebView CDP、Node.js 24 内置 `fetch` / `WebSocket`、PowerShell ZIP 元数据读取、Markdown 证据记录。

---

## 固定对象与执行纪律

- APK：`deliver/deepchat-debug-v0.2.4.apk`。
- 预期 SHA-256：`6179cb7bb55974493ca8862c989c1f90f357432ff3794bff83b97225cb1ba644`。
- 预期包名：`com.selfdeep.chat.debug`；versionCode `6`；versionName `0.2.4`。
- Activity：`com.selfdeep.chat.debug/com.selfdeep.chat.MainActivity`。
- 证据根目录：`work/device-validation/2026-12-25-v0.2.4/`。
- ADB：`C:/Users/cjq/AppData/Local/Temp/codepilot-shadow-claude-2cjA7J/.android-platform-tools/platform-tools/adb.exe`。
- 只执行 `adb install -r`；禁止 `adb uninstall`、`pm clear`、删除应用目录或以清数据绕过故障。
- 不读取或复制 API Key、Authorization、Cookie、额外请求头取值及完整私人对话正文。Key 只能通过重启后真实请求是否成功间接验证。
- CDP 只允许 `Runtime.evaluate` 读取非敏感状态、DOM 数量、origin 和存储键名；禁止 `.click()`、写 localStorage/IndexedDB、注入兼容垫片、修改 store 或拦截响应制造通过。
- 同一时刻只由一方操作手机。用户说话、确认 TTS 出声、输入 Key 或解锁前，自动化必须暂停并明确提示。
- 本轮不执行 OpenAI 通道、联网搜索/来源卡片、5 分钟后台或锁屏、完整主题/语言矩阵及未列入设计文档的项目。
- 固定 APK 验收期间不改产品源码、不重打 APK。需要修复时记录新改动需求，另起构建和回归轮次。
- 未经用户另行明确要求，不提交、不推送本轮证据或文档修改；`Microsoft/` 始终保持未跟踪且不暂存。
- 每次导航先截图或读取 UI；已经位于目标页面时跳过对应导航点击，不重复盲点。

### CDP 持续记录闭环

各阶段凡列出 `cdp-read.mjs record`，均按以下方式执行，不能只留事后 `snapshot`：

1. 用 Bash 工具的 `run_in_background=true` 执行该阶段给出的命令，记录返回的 task ID 和输出文件路径。
2. 用 Read 读取该输出文件；只有看到与该阶段 `record` 参数完全一致的 `CDP_RECORD_READY` 行后才进行真实点击。若目标不存在或进程退出，保留输出并标记该阶段 CDP 取证受阻，不注入代码制造目标。
3. 阶段最后一次操作完成后，用 TaskStop 停止对应 task ID，再用 Read 检查 JSONL；确认至少有 `recording-started`，并如实记录 HTTP 状态、MIME、失败/取消、pageerror 与 console 异常。
4. 后台/重启导致连接中断时保留已有 JSONL 和进程输出，不把它写成正常结束。任务失败处理前也先停止仍在运行的记录任务。

## 文件结构

执行时创建：

- `work/device-validation/adb-ui.mjs`：真实 ADB 截图、UI XML 转储、按唯一精确文本或合成标记子串计算坐标并点击、输入 ASCII 合成文本。
- `work/device-validation/cdp-read.mjs`：连接正式 debug WebView，读取目标、非敏感页面快照及 Runtime/Network/Log 事件；不提供写操作。
- `work/device-validation/fixtures/deepchat-v024-red.png`：无隐私的 1×1 PNG 附件夹具。
- `work/device-validation/fixtures/deepchat-v024-note.txt`：无隐私的文本文档夹具。
- `work/device-validation/2026-12-25-v0.2.4/env.sh`：固定路径与预期哈希，不含凭据。
- `work/device-validation/2026-12-25-v0.2.4/00-baseline/` 至 `10-report/`：按阶段保存命令输出、截图、CDP JSONL、logcat、备份哈希和结论。

执行后按真实结果修改：

- `docs/device-test-plan.md`：只回填正式 v0.2.4 debug 包实际执行项。
- `docs/progress.md`：追加本轮范围、通过/失败/受阻和证据边界。
- `docs/tech-debt.md`：仅更新有正式包证据支持的 TD-003、TD-004、TD-004a、TD-017、TD-019 等条目。
- `README.md`：仅在正式包证据扩大既有验证范围时更新；否则不改验证声明。

不修改 `web/`、`shell-android/` 或 `deliver/deepchat-debug-v0.2.4.apk`。

### Task 1: 固定环境并建立独立取证工具

**Files:**
- Create: `work/device-validation/adb-ui.mjs`
- Create: `work/device-validation/cdp-read.mjs`
- Create: `work/device-validation/2026-12-25-v0.2.4/env.sh`

- [ ] **Step 1: 创建证据目录和固定环境文件**

```bash
mkdir -p work/device-validation/fixtures work/device-validation/2026-12-25-v0.2.4/{00-baseline,01-preinstall-backup,02-install-smoke,03-chat-actions,04-attachments,05-asr,06-tts,07-persistence,08-background,09-snapshot,10-report}
```

写入 `work/device-validation/2026-12-25-v0.2.4/env.sh`：

```bash
set -euo pipefail
export ADB='C:/Users/cjq/AppData/Local/Temp/codepilot-shadow-claude-2cjA7J/.android-platform-tools/platform-tools/adb.exe'
export APK='deliver/deepchat-debug-v0.2.4.apk'
export PKG='com.selfdeep.chat.debug'
export ACTIVITY='com.selfdeep.chat.debug/com.selfdeep.chat.MainActivity'
export EXPECTED_SHA256='6179cb7bb55974493ca8862c989c1f90f357432ff3794bff83b97225cb1ba644'
export EVIDENCE='work/device-validation/2026-12-25-v0.2.4'
export UI_TOOL='work/device-validation/adb-ui.mjs'
export CDP_TOOL='work/device-validation/cdp-read.mjs'
```

预期：目录创建成功；`env.sh` 不含任何 Key、token、Cookie 或设备解锁凭据。

- [ ] **Step 2: 写入真实 ADB UI 辅助脚本**

写入 `work/device-validation/adb-ui.mjs`：

```js
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const adb = process.env.ADB
if (!adb) throw new Error('ADB environment variable is required')
const [command, ...args] = process.argv.slice(2)
const run = (params, options = {}) => execFileSync(adb, params, { stdio: 'inherit', ...options })
const decode = (value) => value
  .replaceAll('&quot;', '"')
  .replaceAll('&apos;', "'")
  .replaceAll('&lt;', '<')
  .replaceAll('&gt;', '>')
  .replaceAll('&amp;', '&')
const attribute = (tag, name) => {
  const match = tag.match(new RegExp(`${name}="([^"]*)"`))
  return match ? decode(match[1]) : ''
}
const dumpTo = (output) => {
  fs.mkdirSync(path.dirname(output), { recursive: true })
  run(['shell', 'uiautomator', 'dump', '/sdcard/deepchat-ui.xml'])
  run(['pull', '/sdcard/deepchat-ui.xml', output])
  return output
}

if (command === 'shot') {
  const [output] = args
  if (!output) throw new Error('shot requires an output path')
  fs.mkdirSync(path.dirname(output), { recursive: true })
  const png = execFileSync(adb, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 })
  if (png.length < 100 || png.subarray(1, 4).toString() !== 'PNG') throw new Error('invalid PNG response')
  fs.writeFileSync(output, png)
  console.log(`SHOT=${output} BYTES=${png.length}`)
} else if (command === 'dump') {
  const [output] = args
  if (!output) throw new Error('dump requires an output path')
  console.log(`UI_DUMP=${dumpTo(output)}`)
} else if (command === 'tap' || command === 'tap-unique') {
  const [text] = args
  if (!text) throw new Error('tap requires exact visible text or content-desc; tap-unique requires a unique substring')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'deepchat-ui-'))
  try {
    const xmlPath = dumpTo(path.join(directory, 'ui.xml'))
    const xml = fs.readFileSync(xmlPath, 'utf8')
    const nodes = (xml.match(/<node\b[^>]*>/g) ?? []).map((tag) => ({
      text: attribute(tag, 'text'),
      description: attribute(tag, 'content-desc'),
      bounds: attribute(tag, 'bounds'),
    }))
    const matches = nodes.filter((node) => command === 'tap'
      ? node.text === text || node.description === text
      : node.text.includes(text) || node.description.includes(text))
    if (matches.length !== 1) {
      console.error(JSON.stringify({ text, matchCount: matches.length, matches }, null, 2))
      throw new Error('tap requires exactly one matching node; inspect the UI and choose a unique label')
    }
    const numbers = matches[0].bounds.match(/-?\d+/g)?.map(Number)
    if (!numbers || numbers.length !== 4) throw new Error(`invalid bounds: ${matches[0].bounds}`)
    const [left, top, right, bottom] = numbers
    const x = Math.floor((left + right) / 2)
    const y = Math.floor((top + bottom) / 2)
    run(['shell', 'input', 'tap', String(x), String(y)])
    console.log(`ADB_TAP mode=${command} text=${JSON.stringify(text)} x=${x} y=${y} bounds=${matches[0].bounds}`)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
} else if (command === 'type') {
  const [text] = args
  if (!text || !/^[A-Za-z0-9_ ]+$/.test(text)) {
    throw new Error('type accepts only non-empty ASCII letters, digits, underscores and spaces')
  }
  run(['shell', 'input', 'text', text.replaceAll(' ', '%s')])
  console.log(`ADB_TYPE_LENGTH=${text.length}`)
} else {
  console.error('usage: adb-ui.mjs shot OUTPUT | dump OUTPUT | tap EXACT_TEXT | tap-unique UNIQUE_SUBSTRING | type ASCII_TEXT')
  process.exit(64)
}
```

该脚本只通过 `adb shell input tap` 和 `adb shell input text` 产生真实输入；`tap` 要求文本或 content-desc 精确匹配，`tap-unique` 只允许用本轮合成标记做唯一子串匹配。两种点击的匹配数为 0 或大于 1 时都必须停止，不允许任意选择同名控件。

- [ ] **Step 3: 写入 CDP 只读辅助脚本**

写入 `work/device-validation/cdp-read.mjs`：

```js
import fs from 'node:fs'
import path from 'node:path'

const [mode, output] = process.argv.slice(2)
if (!['targets', 'snapshot', 'record'].includes(mode)) {
  console.error('usage: cdp-read.mjs targets | snapshot | record OUTPUT.jsonl')
  process.exit(64)
}
if (mode === 'record' && !output) throw new Error('record requires an output path')
if (output) {
  fs.mkdirSync(path.dirname(output), { recursive: true })
  if (mode === 'record') fs.writeFileSync(output, '', 'utf8')
}

const safeUrl = (raw) => {
  try {
    const url = new URL(raw)
    return url.protocol === 'file:' ? `file://${url.pathname}` : `${url.origin}${url.pathname}`
  } catch {
    return ''
  }
}
const clean = (value) => String(value ?? '')
  .replace(/bearer\s+[a-z0-9._~-]+/gi, 'Bearer ***')
  .replace(/sk-[a-z0-9_-]+/gi, 'sk-***')
  .replace(/(authorization|x-api-key|api[-_]?key|cookie)\s*[:=]\s*[^\s,]+/gi, '$1=***')
  .slice(0, 2000)
const targets = await fetch('http://127.0.0.1:9222/json/list').then((response) => {
  if (!response.ok) throw new Error(`CDP targets HTTP ${response.status}`)
  return response.json()
})
if (mode === 'targets') {
  console.log(JSON.stringify(targets.map((target) => ({
    id: target.id,
    type: target.type,
    title: clean(target.title),
    url: safeUrl(target.url),
  })), null, 2))
  process.exit(0)
}
const target = targets.find((item) => item.type === 'page' && item.url.startsWith('file:///android_asset/web/'))
if (!target) throw new Error('DeepChat file WebView target not found; run targets and inspect without attaching to another page')
const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.onopen = resolve
  socket.onerror = () => reject(new Error('CDP WebSocket connection failed'))
})
let nextId = 0
const pending = new Map()
const emit = (event) => {
  const line = JSON.stringify({ at: new Date().toISOString(), ...event })
  if (mode === 'record') fs.appendFileSync(output, `${line}\n`, 'utf8')
}
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId
  pending.set(id, { resolve, reject })
  socket.send(JSON.stringify({ id, method, params }))
})
socket.onmessage = (message) => {
  const data = JSON.parse(message.data)
  if (data.id) {
    const request = pending.get(data.id)
    if (!request) return
    pending.delete(data.id)
    if (data.error) request.reject(new Error(clean(data.error.message)))
    else request.resolve(data.result)
    return
  }
  const params = data.params ?? {}
  if (data.method === 'Runtime.exceptionThrown') {
    emit({ type: 'pageerror', text: clean(params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text) })
  } else if (data.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
    emit({ type: `console-${params.type}`, text: clean((params.args ?? []).map((arg) => arg.value ?? arg.description ?? arg.type).join(' ')) })
  } else if (data.method === 'Log.entryAdded') {
    emit({ type: 'browser-log', level: params.entry?.level, url: safeUrl(params.entry?.url), text: clean(params.entry?.text) })
  } else if (data.method === 'Network.requestWillBeSent') {
    emit({ type: 'request', requestId: params.requestId, method: params.request?.method, url: safeUrl(params.request?.url) })
  } else if (data.method === 'Network.responseReceived') {
    emit({ type: 'response', requestId: params.requestId, status: params.response?.status, mimeType: params.response?.mimeType, url: safeUrl(params.response?.url) })
  } else if (data.method === 'Network.dataReceived') {
    emit({ type: 'transport-data', requestId: params.requestId, dataLength: params.dataLength, encodedDataLength: params.encodedDataLength })
  } else if (data.method === 'Network.loadingFinished') {
    emit({ type: 'request-finished', requestId: params.requestId, encodedDataLength: params.encodedDataLength })
  } else if (data.method === 'Network.loadingFailed') {
    emit({ type: 'request-failed', requestId: params.requestId, errorText: clean(params.errorText), canceled: params.canceled })
  }
}

await send('Runtime.enable')
await send('Network.enable')
await send('Log.enable')
await send('Page.enable')
if (mode === 'snapshot') {
  const result = await send('Runtime.evaluate', {
    expression: `(async () => ({
      title: document.title,
      origin: location.origin,
      protocol: location.protocol,
      pathname: location.pathname,
      readyState: document.readyState,
      bodyTextLength: document.body?.innerText.length ?? 0,
      textareas: document.querySelectorAll('textarea').length,
      textareaTextLengths: [...document.querySelectorAll('textarea')].map((node) => node.value.length),
      waiting: document.querySelectorAll('.waiting').length,
      notices: [...document.querySelectorAll('.notice')].map((node) => node.textContent.trim()).slice(0, 3),
      assistantMessages: document.querySelectorAll('.ds-assistant-message-main-content').length,
      assistantTextLengths: [...document.querySelectorAll('.ds-assistant-message-main-content')].map((node) => node.textContent.trim().length),
      sessionRows: document.querySelectorAll('[class*="list"] [class*="item"]').length,
      sendButtons: document.querySelectorAll('[aria-label="发送"]').length,
      stopButtons: document.querySelectorAll('[aria-label="停止生成"]').length,
      localStorageKeys: Object.keys(localStorage).filter((name) => !/key|token|auth|cookie/i.test(name)).sort(),
      indexedDatabases: typeof indexedDB.databases === 'function'
        ? (await indexedDB.databases()).map((entry) => entry.name).filter(Boolean).sort()
        : []
    }))()`,
    awaitPromise: true,
    returnByValue: true,
  })
  if (result.exceptionDetails) throw new Error(clean(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text))
  console.log(JSON.stringify(result.result.value, null, 2))
  socket.close()
} else {
  emit({ type: 'recording-started', target: safeUrl(target.url) })
  console.log(`CDP_RECORD_READY=${output}`)
  process.on('SIGINT', () => {
    emit({ type: 'recording-stopped' })
    socket.close()
    process.exit(0)
  })
}
```

`transport-data` 只表示 CDP 网络数据回调，不能写成 SSE 事件帧数。脚本不读取请求头、请求体或响应正文，不提供页面点击和存储写入能力。

- [ ] **Step 4: 验证脚本语法与固定 APK 身份**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node --check "$UI_TOOL"
node --check "$CDP_TOOL"
node -e "const fs=require('fs'),crypto=require('crypto');const b=fs.readFileSync(process.env.APK);const sha=crypto.createHash('sha256').update(b).digest('hex');console.log('APK_BYTES='+b.length);console.log('APK_SHA256='+sha);if(sha!==process.env.EXPECTED_SHA256||b.length!==2187626)process.exit(1)" | tee "$EVIDENCE/00-baseline/apk-identity.txt"
```

预期：两个 `node --check` 均退出 0；输出 `APK_BYTES=2187626` 和固定 SHA-256。哈希或大小不符时立即停止，不安装其他 APK。

### Task 2: 只读设备基线与安装前全量备份

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/00-baseline/`
- Create: `work/device-validation/2026-12-25-v0.2.4/01-preinstall-backup/`

- [ ] **Step 1: 核对唯一设备并记录非敏感环境基线**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" devices -l | tee "$EVIDENCE/00-baseline/devices.txt"
{
  "$ADB" shell getprop ro.product.manufacturer
  "$ADB" shell getprop ro.product.model
  "$ADB" shell getprop ro.build.version.release
  "$ADB" shell getprop ro.build.version.sdk
  "$ADB" shell wm size
  "$ADB" shell wm density
  "$ADB" shell dumpsys webviewupdate
  "$ADB" shell date
} | tee "$EVIDENCE/00-baseline/environment.txt"
"$ADB" shell dumpsys package "$PKG" > "$EVIDENCE/00-baseline/package-before.txt"
"$ADB" shell dumpsys connectivity > "$EVIDENCE/00-baseline/connectivity.raw.txt"
node "$UI_TOOL" shot "$EVIDENCE/00-baseline/device-before.png"
```

把属性和版本输出保存到 `00-baseline/environment.txt`，设备序列号只保留在本地原始输出，公开文档只写华为 LIO-AN00m、Android/API、WebView 版本和实际网络类型（Wi-Fi 或移动数据）。`connectivity.raw.txt` 可能含网络标识，只留本地，不复制到公开文档。`devices.txt` 必须只有一台状态为 `device` 的授权设备；若为 `unauthorized`、`offline` 或多台设备，停止并让用户处理，不猜测目标。

预期：能取得 Android 10 / API 29 及实际 WebView 信息；已安装包信息如实记录，不假定它已经是 v0.2.4。

- [ ] **Step 2: 建立 CDP 只读连接并保存初始快照**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell am start -n "$ACTIVITY"
"$ADB" forward tcp:9222 localabstract:chrome_devtools_remote
node "$CDP_TOOL" targets | tee "$EVIDENCE/00-baseline/cdp-targets.json"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/00-baseline/page-before.json"
```

预期：目标 URL 为 `file:///android_asset/web/index.html`；快照记录实际 `origin`、`protocol`、`pathname`、页面状态、非敏感 localStorage 键名和 IndexedDB 名称。若正式包没有可用 WebView 目标，记录受阻，不注入调试代码。

- [ ] **Step 3: 通过真实点击打开全量导出入口**

先用 Bash `run_in_background=true` 启动本阶段 CDP 记录，Read 输出确认出现 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/01-preinstall-backup/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/01-preinstall-backup/cdp.jsonl"
```

记录就绪后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" shot "$EVIDENCE/01-preinstall-backup/sidebar.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/01-preinstall-backup/sessions-before.json"
node "$UI_TOOL" tap "设置"
node "$UI_TOOL" tap "数据管理"
node "$UI_TOOL" shot "$EVIDENCE/01-preinstall-backup/data-management.png"
```

预期：看到「导出所有历史对话」「下载」及「导入历史对话」。若控件文本未暴露给 uiautomator 或匹配不唯一，保存一次 UI XML 和截图并暂停定位；不得用 JavaScript `.click()` 替代，也不得任意点击同名控件。

- [ ] **Step 4: 导出安装前全量 ZIP，失败则禁止安装**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
DEVICE_BEFORE=$("$ADB" shell date +%s | tr -d '\r')
printf '%s\n' "$DEVICE_BEFORE" > "$EVIDENCE/01-preinstall-backup/device-export-start.txt"
node "$UI_TOOL" tap "下载"
```

等待导出完成，再执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell ls -l /sdcard/Download/deepseek_data-*.zip
LATEST=$("$ADB" shell ls -t /sdcard/Download/deepseek_data-*.zip | tr -d '\r' | { IFS= read -r line; printf '%s' "$line"; })
DEVICE_BEFORE=$(<"$EVIDENCE/01-preinstall-backup/device-export-start.txt")
DEVICE_MTIME=$("$ADB" shell stat -c %Y "$LATEST" | tr -d '\r')
printf 'LATEST=%s\nDEVICE_BEFORE=%s\nDEVICE_MTIME=%s\n' "$LATEST" "$DEVICE_BEFORE" "$DEVICE_MTIME"
if [ "$DEVICE_MTIME" -lt "$DEVICE_BEFORE" ]; then printf 'ERROR=only an older backup was found\n'; exit 1; fi
printf '%s\n' "$LATEST" > "$EVIDENCE/01-preinstall-backup/device-zip-path.txt"
```

只有设备文件修改时间不早于导出前时间，才把它视为本次新备份；不得仅凭旧文件列表推断成功。然后：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
LATEST=$(<"$EVIDENCE/01-preinstall-backup/device-zip-path.txt")
"$ADB" pull "$LATEST" "$EVIDENCE/01-preinstall-backup/deepseek_data-preinstall.zip"
node -e "const fs=require('fs'),c=require('crypto');const p=process.env.EVIDENCE+'/01-preinstall-backup/deepseek_data-preinstall.zip';const b=fs.readFileSync(p);console.log('PREINSTALL_ZIP_BYTES='+b.length);console.log('PREINSTALL_ZIP_SHA256='+c.createHash('sha256').update(b).digest('hex'));if(b.length<100)process.exit(1)" | tee "$EVIDENCE/01-preinstall-backup/zip-hash.txt"
ZIP_PATH="$EVIDENCE/01-preinstall-backup/deepseek_data-preinstall.zip" powershell.exe -NoProfile -NonInteractive -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; `$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path `$env:ZIP_PATH).Path); try { `$manifest=`$zip.GetEntry('manifest.json'); `$index=`$zip.GetEntry('chat_session_index.json'); if (`$null -eq `$manifest -or `$null -eq `$index) { throw 'missing manifest or index' }; `$reader=New-Object IO.StreamReader(`$manifest.Open()); `$format=(`$reader.ReadToEnd() | ConvertFrom-Json).export_format_version; `$reader.Dispose(); `$reader=New-Object IO.StreamReader(`$index.Open()); `$count=@(`$reader.ReadToEnd() | ConvertFrom-Json).Count; `$reader.Dispose(); Write-Output ('FORMAT_VERSION='+`$format); Write-Output ('PREINSTALL_SESSION_COUNT='+`$count); Write-Output ('ZIP_ENTRIES='+`$zip.Entries.Count) } finally { `$zip.Dispose() }" | tee "$EVIDENCE/01-preinstall-backup/zip-metadata.txt"
```

预期：得到新产生的非空 ZIP、`FORMAT_VERSION=3`、可解析的会话数和 SHA-256。`PREINSTALL_SESSION_COUNT` 以 `chat_session_index.json` 数组长度为准；`sessions-before.json` 的通用 DOM 计数只作界面线索，不当作精确总数。随后用 TaskStop 停止本阶段 CDP task，Read 检查 `01-preinstall-backup/cdp.jsonl`。若导出入口不可用、没有新 ZIP、ZIP 无法解析或计数异常，先停止 CDP 记录再终止后续安装；不得卸载、清数据、用旧备份冒充或通过 CDP 导出数据。

### Task 3: 覆盖安装、冷启动与默认通道冒烟门禁

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/02-install-smoke/`

- [ ] **Step 1: 覆盖安装并核对身份和权限**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" install -r "$APK" | tee "$EVIDENCE/02-install-smoke/install.txt"
"$ADB" shell dumpsys package "$PKG" > "$EVIDENCE/02-install-smoke/package.txt"
"$ADB" shell pm path "$PKG"
```

从 `package.txt` 核对 `versionCode=6`、`versionName=0.2.4`，并确认权限只含 `INTERNET`、`ACCESS_NETWORK_STATE`、`RECORD_AUDIO`、`MODIFY_AUDIO_SETTINGS` 及系统正常派生项，不含相机或外部存储读取权限。

预期：`install.txt` 为 `Success`，包身份准确。安装失败或身份不符属于阻塞，停止后续步骤并保留输出。

- [ ] **Step 2: 冷启动、前后台切换和异常采集**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell am force-stop "$PKG"
"$ADB" shell am start -n "$ACTIVITY"
"$ADB" forward tcp:9222 localabstract:chrome_devtools_remote
```

随后用 Bash `run_in_background=true` 启动记录，并 Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/02-install-smoke/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/02-install-smoke/cdp.jsonl"
```

记录就绪后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/02-install-smoke/cold-start.json"
node "$UI_TOOL" shot "$EVIDENCE/02-install-smoke/cold-start.png"
"$ADB" shell input keyevent KEYCODE_HOME
"$ADB" shell am start -n "$ACTIVITY"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/02-install-smoke/resume.json"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/02-install-smoke/logcat.txt"
```

预期：首屏输入框与设置入口可达，无闪退、整树白屏或未捕获异常；前后台切换后页面仍可用。发现 P0 现象时保存截图、诊断面板脱敏文本、CDP 和 logcat，停止后续测试。

- [ ] **Step 3: 确认默认通道与 Key 可用性，不读取 Key**

通过真实点击打开「设置」，核对当前为「官方 Anthropic 兼容（默认）」及已有模型/接口配置；Key 保存后只应显示掩码，不点击编辑、不读取 localStorage 中的 Key 值。执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" tap "设置"
node "$UI_TOOL" shot "$EVIDENCE/02-install-smoke/settings-masked.png"
"$ADB" shell input keyevent KEYCODE_BACK
```

立即查看截图，确认 Key 只有掩码且无额外请求头取值；若出现明文，停止引用该截图并按凭据泄露流程隔离。返回对话页后发送一条合成问题。

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Reply with three short sentences explaining computer memory"
node "$UI_TOOL" tap "发送"
```

如应用提示需要 Key，暂停并明确请用户只在手机设置页手动输入；不得从本机 settings、localStorage、日志或 CDP 读取后注入。用户保存后由用户明确示意，再执行上述真实发送。

首轮回复完成、等待态消失后保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/02-install-smoke/first-turn.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/02-install-smoke/first-turn.json"
```

预期：出现实质正文，回流过程可见，CDP 记录目标 API 请求为 HTTP 200、`text/event-stream`，无 CORS/origin 错误和 pageerror。若无法发起对话或整树白屏，按 P0 停止。

- [ ] **Step 4: 同会话多轮追问并保存冒烟证据**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "How is it different from a hard disk"
node "$UI_TOOL" tap "发送"
```

等待该追问回复完成、等待态消失，在另一专用会话执行上下文检查：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Remember the codeword PINEAPPLE7 and repeat it once"
node "$UI_TOOL" tap "发送"
```

等待回复完成，再发送：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "What codeword did I ask you to remember"
node "$UI_TOOL" tap "发送"
```

等待上下文追问完成、等待态消失后保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/02-install-smoke/multiturn.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/02-install-smoke/multiturn.json"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/02-install-smoke/logcat-after-chat.txt"
```

预期：后续回复正确提及 `PINEAPPLE7`，消息顺序正确，无重复或错乱；截图只包含合成测试内容。随后用 TaskStop 停止 `02-install-smoke` 的 CDP task，Read 检查完整 `cdp.jsonl`，分别登记单轮、同会话追问和专用会话两轮共四次请求的 HTTP 状态、MIME、完成/失败事件及 JS 异常。只有冷启动和真实对话门禁均通过，才进入 Task 4。

### Task 4: 停止、重新生成与分支真实点击

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/03-chat-actions/`

- [ ] **Step 1: 流式中真实点击停止**

先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/03-chat-actions/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/03-chat-actions/cdp.jsonl"
```

在专用会话输入并发送：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Explain computer memory in ten detailed numbered paragraphs"
node "$UI_TOOL" tap "发送"
```

确认正文已开始回流后，立即执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "停止生成"
node "$UI_TOOL" shot "$EVIDENCE/03-chat-actions/stopped.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/03-chat-actions/stopped.json"
```

预期：已收正文保留，出现「已停止」或发送按钮恢复，等待态消失；CDP 请求若显示取消只作为网络证据，不把它当成唯一通过条件。

- [ ] **Step 2: 重新生成并切换分支**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "重新生成"
```

等待新回复完成，再执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/03-chat-actions/regenerated.png"
node "$UI_TOOL" tap "上一个版本"
node "$UI_TOOL" shot "$EVIDENCE/03-chat-actions/previous-version.png"
node "$UI_TOOL" tap "下一个版本"
node "$UI_TOOL" shot "$EVIDENCE/03-chat-actions/next-version.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/03-chat-actions/final.json"
```

预期：重新生成产生新回复；「消息版本」出现，前后切换均能显示已有内容且不丢用户消息，无永久等待或 JS 异常。任一标签匹配不唯一时先保存 UI XML 并定位，不重复盲点。最后用 TaskStop 停止 `03-chat-actions` 的 CDP task，Read 检查 `cdp.jsonl` 中原请求是否结束/取消、重新生成请求是否完成及是否存在 pageerror。

### Task 5: SAF 图片与文档上传

**Files:**
- Create: `work/device-validation/fixtures/deepchat-v024-red.png`
- Create: `work/device-validation/fixtures/deepchat-v024-note.txt`
- Create: `work/device-validation/2026-12-25-v0.2.4/04-attachments/`

- [ ] **Step 1: 创建并推送无隐私附件夹具**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node -e "const fs=require('fs');fs.writeFileSync('work/device-validation/fixtures/deepchat-v024-red.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZrKcAAAAASUVORK5CYII=','base64'));fs.writeFileSync('work/device-validation/fixtures/deepchat-v024-note.txt','DEEPCHAT V024 SAF DOCUMENT FIXTURE\nNo private data\n','utf8')"
"$ADB" shell ls /sdcard/Documents
"$ADB" shell mkdir -p /sdcard/Documents/DeepChat-v024
"$ADB" push work/device-validation/fixtures/deepchat-v024-red.png /sdcard/Documents/DeepChat-v024/deepchat-v024-red.png
"$ADB" push work/device-validation/fixtures/deepchat-v024-note.txt /sdcard/Documents/DeepChat-v024/deepchat-v024-note.txt
"$ADB" shell ls -l /sdcard/Documents/DeepChat-v024
```

预期：两个文件存在且名称准确；夹具不含任何个人数据、Key 或真实对话。

- [ ] **Step 2: 真实点击打开系统 SAF 并选择图片**

先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/04-attachments/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/04-attachments/cdp.jsonl"
```

记录就绪后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "上传文件"
node "$UI_TOOL" shot "$EVIDENCE/04-attachments/saf-open-image.png"
```

预期：系统文件选择器真实打开。在选择器中通过真实 ADB 点击进入 `Documents/DeepChat-v024`，文件可见后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "deepchat-v024-red.png"
```

选择后保存预览与上传状态：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/04-attachments/image-preview.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/04-attachments/image-preview.json"
```

预期：回到 DeepChat，图片预览/卡片和上传状态正确，无「上传失败」「解析失败」或 pageerror。随后通过真实输入发送问题：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Describe the attached test image briefly"
node "$UI_TOOL" tap "发送"
```

等待回复完成、等待态消失，再保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/04-attachments/image-sent.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/04-attachments/image-sent.json"
```

- [ ] **Step 3: 选择文档并验证取消恢复**

开启另一专用会话，重复真实点击「上传文件」，在 SAF 中选择实际显示的 `deepchat-v024-note.txt`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "上传文件"
node "$UI_TOOL" tap "deepchat-v024-note.txt"
node "$UI_TOOL" shot "$EVIDENCE/04-attachments/document-preview.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/04-attachments/document-preview.json"
```

预期：文档预览和上传状态正确。通过真实输入发送问题：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Summarize the attached test document briefly"
node "$UI_TOOL" tap "发送"
```

等待回复完成、等待态消失，再保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/04-attachments/document-sent.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/04-attachments/document-sent.json"
```

随后再次打开「上传文件」，用系统返回键取消：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "上传文件"
"$ADB" shell input keyevent KEYCODE_BACK
node "$UI_TOOL" tap "上传文件"
node "$UI_TOOL" shot "$EVIDENCE/04-attachments/cancel-and-reopen.png"
```

预期：取消后不会卡死旧回调，能够再次打开 SAF。最后按系统返回键退出选择器，不额外选择私人文件：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell input keyevent KEYCODE_BACK
"$ADB" logcat -d -v threadtime > "$EVIDENCE/04-attachments/logcat.txt"
```

随后用 TaskStop 停止 `04-attachments` 的 CDP task，Read 检查 `cdp.jsonl`，分别记录图片/文档上传与两轮对话的 HTTP 状态、MIME 和异常。图片或文档失败记为 P1，保留证据并仅在确认不影响数据安全和其他独立项目时继续。

### Task 6: 真实 ASR 与真实 TTS 人工配合

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/05-asr/`
- Create: `work/device-validation/2026-12-25-v0.2.4/06-tts/`

- [ ] **Step 1: 真实录音权限、说话与转写**

先向用户明确提示：「即将开始真实录音。请暂时不要触碰手机；看到录音计时后，请说 DeepChat version zero two four microphone regression，约五秒后停止说话并告诉我。」

用户确认准备好后，先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/05-asr/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/05-asr/cdp.jsonl"
```

记录就绪后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "语音输入"
```

若出现系统授权，使用 UI dump 核对实际按钮，再真实点击「允许」或「仅在使用中允许」；若同时出现多个同名节点则停止，由用户手动授权，不盲点。授权后保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/05-asr/permission.png"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/05-asr/permission-logcat.txt"
```

确认界面出现「录音中」后暂停工具操作，等待用户说完。再执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "结束录音并转写"
```

等待真实服务返回，保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/05-asr/transcription.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/05-asr/transcription.json"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/05-asr/logcat.txt"
```

预期：系统与 WebView 两层授权成功，录音计时正常，真实转写文本回填输入框，无 `NotReadableError`、音频设备错误或 pageerror。随后用 TaskStop 停止 `05-asr` 的 CDP task，Read 检查 `cdp.jsonl` 中真实 ASR 请求与异常。用户需确认录音期间确实说话；mock 结果不得作为证据。缺用户配合则标记 `BLOCKED_USER_CONFIRMATION`，不能写通过。

- [ ] **Step 2: TTS 实际出声与停止确认**

创建只有一条合成回复的专用会话，避免多个「朗读」按钮造成歧义：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Reply with exactly DEEPCHAT_TTS_OK"
node "$UI_TOOL" tap "发送"
```

等待回复完成、等待态消失，先向用户明确提示：「即将播放合成测试回复。请只听声音、不要操作手机，并确认是否实际出声。」

用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/06-tts/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/06-tts/cdp.jsonl"
```

记录就绪后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "朗读"
node "$UI_TOOL" shot "$EVIDENCE/06-tts/playing.png"
```

观察到按钮变为「停止朗读」后，等待用户确认是否听到声音，再执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "停止朗读"
node "$UI_TOOL" shot "$EVIDENCE/06-tts/stopped.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/06-tts/stopped.json"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/06-tts/logcat.txt"
```

预期：用户明确确认实际出声，停止后按钮恢复且无 AudioContext/播放异常。随后用 TaskStop 停止 `06-tts` 的 CDP task，Read 检查 `cdp.jsonl` 中 TTS 请求与异常。按钮状态正常但没有用户听感确认时只能标记 `BLOCKED_USER_CONFIRMATION`；用户确认无声则记为失败，不写成通过。

### Task 7: 草稿、设置、历史、存储与 Key 持久化

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/07-persistence/`

- [ ] **Step 1: 写入专用草稿并记录重启前基线**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "DEEPCHAT_V024_DRAFT_ONLY"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/draft-before.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/07-persistence/storage-before.json"
```

打开「设置」并记录当前通道、模型、接口地址、主题、语言与朗读音色的可见状态，不展开或复制 Key；Key 只应保持掩码：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" tap "设置"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/settings-before.png"
"$ADB" shell input keyevent KEYCODE_BACK
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/sessions-before-restart.png"
"$ADB" shell input keyevent KEYCODE_BACK
```

查看设置截图确认无明文 Key 或额外请求头取值；此时草稿所在新对话保持为当前页。

- [ ] **Step 2: 杀进程重启并核对恢复**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell am force-stop "$PKG"
"$ADB" shell am start -n "$ACTIVITY"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/after-restart.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/07-persistence/storage-after.json"
```

通过真实点击回到草稿所在新对话，确认完整文本 `DEEPCHAT_V024_DRAFT_ONLY` 恢复；重新打开设置核对可见设置，再从历史列表打开专用 `PINEAPPLE7` 会话：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/draft-after.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/07-persistence/draft-after.json"
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" tap "设置"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/settings-after.png"
"$ADB" shell input keyevent KEYCODE_BACK
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" tap-unique "PINEAPPLE7"
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/history-after.png"
```

确认草稿文本逐字一致、可见设置与重启前一致、历史消息可读。对比前后 JSON 的非敏感 localStorage 键名、IndexedDB 名称和页面状态，不读取 Key 值或私人正文。`PINEAPPLE7` 标记匹配不为 1 时停止，不点其他会话，历史恢复项保留为受阻。

- [ ] **Step 3: 以真实请求间接验证 Key 留存**

先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/07-persistence/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/07-persistence/cdp.jsonl"
```

记录就绪后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Reply with exactly PERSISTENCE_OK"
node "$UI_TOOL" tap "发送"
```

等待完成并保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/07-persistence/key-indirect-proof.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/07-persistence/key-indirect-proof.json"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/07-persistence/logcat.txt"
```

预期：重启后无需重输 Key，请求 HTTP 200 且正文回流，即可记录 Key 间接留存。随后用 TaskStop 停止 `07-persistence` 的 CDP task，Read 检查 `cdp.jsonl` 中请求与异常。若要求重输，停止并请用户手动输入；该次持久化项不能预先判通过。存储全失或历史不可读属于 P0，保留现场并停止后续写入。

### Task 8: 流式中后台 1 分钟与锁屏 1 分钟

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/08-background/`

- [ ] **Step 1: B1 流式中切后台 1 分钟**

先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/08-background/b1-cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/08-background/b1-cdp.jsonl"
```

发送合成长回复请求：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Explain computer storage in ten detailed numbered paragraphs"
node "$UI_TOOL" tap "发送"
```

确认正文已开始回流，立即记录切出前状态：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/08-background/b1-before.json"
node "$UI_TOOL" shot "$EVIDENCE/08-background/b1-before.png"
```

记录切出前证据后执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell input keyevent KEYCODE_HOME
sleep 60
"$ADB" shell am start -n "$ACTIVITY"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/08-background/b1-after.json"
node "$UI_TOOL" shot "$EVIDENCE/08-background/b1-after.png"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/08-background/b1-logcat.txt"
```

记录切出前助手正文长度、回前台后等待按钮/notice、请求完成或失败事件和最终正文长度。随后用 TaskStop 停止 B1 的 CDP task，Read 检查 `b1-cdp.jsonl`。通过条件是回流补齐到结束，或明确停止/报错且可重发；永久等待无提示属于 P0。

- [ ] **Step 2: B3 流式中锁屏 1 分钟**

先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/08-background/b3-cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/08-background/b3-cdp.jsonl"
```

另开专用会话并发送：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "开启新对话"
node "$UI_TOOL" tap "请输入消息"
node "$UI_TOOL" type "Explain network streaming in ten detailed numbered paragraphs"
node "$UI_TOOL" tap "发送"
```

确认正文已开始回流，立即记录锁屏前状态：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/08-background/b3-before.json"
node "$UI_TOOL" shot "$EVIDENCE/08-background/b3-before.png"
```

记录锁屏前证据后：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell input keyevent KEYCODE_POWER
sleep 60
"$ADB" shell input keyevent KEYCODE_WAKEUP
"$ADB" shell input keyevent KEYCODE_MENU
```

若仍为锁屏或要求解锁凭据，立即暂停并让用户自行解锁，不读取或代输 PIN/密码。回到 DeepChat 后：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/08-background/b3-after.json"
node "$UI_TOOL" shot "$EVIDENCE/08-background/b3-after.png"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/08-background/b3-logcat.txt"
```

通过条件是回流补齐到结束，或明确停止/报错且可重发；永久等待无提示属于 P0。随后用 TaskStop 停止 B3 的 CDP task，Read 检查 `b3-cdp.jsonl`。只测 1 分钟，不把结果外推到 B2/B4 的 5 分钟场景。后台永久挂起时保存完整现场并停止全量导入，避免继续写入扩大影响。

### Task 9: 最新全量 ZIP 导出与同文件导入往返

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/09-snapshot/`

- [ ] **Step 1: 在所有新数据测试结束后冻结写入并导出最新快照**

确认 Task 3–8 不再发送消息、不再改草稿、不重新生成、不删除会话。通过真实点击打开边栏，记录专用测试会话可见性，再进入「设置 → 数据管理」。先用 Bash `run_in_background=true` 启动记录，Read 输出确认 `CDP_RECORD_READY=work/device-validation/2026-12-25-v0.2.4/09-snapshot/cdp.jsonl`：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" record "$EVIDENCE/09-snapshot/cdp.jsonl"
```

记录就绪后保存导出前状态并触发下载：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/09-snapshot/sessions-before-export.json"
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/before-export.png"
DEVICE_BEFORE=$("$ADB" shell date +%s | tr -d '\r')
printf '%s\n' "$DEVICE_BEFORE" > "$EVIDENCE/09-snapshot/device-export-start.txt"
node "$UI_TOOL" tap "下载"
```

等待导出完成，再执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" shell ls -l /sdcard/Download/deepseek_data-*.zip
LATEST=$("$ADB" shell ls -t /sdcard/Download/deepseek_data-*.zip | tr -d '\r' | { IFS= read -r line; printf '%s' "$line"; })
DEVICE_BEFORE=$(<"$EVIDENCE/09-snapshot/device-export-start.txt")
DEVICE_MTIME=$("$ADB" shell stat -c %Y "$LATEST" | tr -d '\r')
printf 'LATEST=%s\nDEVICE_BEFORE=%s\nDEVICE_MTIME=%s\n' "$LATEST" "$DEVICE_BEFORE" "$DEVICE_MTIME"
if [ "$DEVICE_MTIME" -lt "$DEVICE_BEFORE" ]; then printf 'ERROR=only an older backup was found\n'; exit 1; fi
printf '%s\n' "$LATEST" > "$EVIDENCE/09-snapshot/device-zip-path.txt"
"$ADB" pull "$LATEST" "$EVIDENCE/09-snapshot/deepseek_data-latest.zip"
node -e "const fs=require('fs'),c=require('crypto');const p=process.env.EVIDENCE+'/09-snapshot/deepseek_data-latest.zip';const b=fs.readFileSync(p);const sha=c.createHash('sha256').update(b).digest('hex');console.log('LATEST_ZIP_BYTES='+b.length);console.log('LATEST_ZIP_SHA256='+sha);fs.writeFileSync(process.env.EVIDENCE+'/09-snapshot/latest-sha256.txt',sha+'\n');if(b.length<100)process.exit(1)" | tee "$EVIDENCE/09-snapshot/latest-local-metadata.txt"
ZIP_PATH="$EVIDENCE/09-snapshot/deepseek_data-latest.zip" powershell.exe -NoProfile -NonInteractive -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; `$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path `$env:ZIP_PATH).Path); try { `$manifest=`$zip.GetEntry('manifest.json'); `$index=`$zip.GetEntry('chat_session_index.json'); if (`$null -eq `$manifest -or `$null -eq `$index) { throw 'missing manifest or index' }; `$reader=New-Object IO.StreamReader(`$manifest.Open()); `$format=(`$reader.ReadToEnd() | ConvertFrom-Json).export_format_version; `$reader.Dispose(); `$reader=New-Object IO.StreamReader(`$index.Open()); `$count=@(`$reader.ReadToEnd() | ConvertFrom-Json).Count; `$reader.Dispose(); Write-Output ('FORMAT_VERSION='+`$format); Write-Output ('LATEST_SESSION_COUNT='+`$count); Write-Output ('ZIP_ENTRIES='+`$zip.Entries.Count) } finally { `$zip.Dispose() }" | tee "$EVIDENCE/09-snapshot/zip-metadata.txt"
```

预期：`DEVICE_MTIME` 不早于本次导出开始时间，SHA 与安装前备份分别记录。把 `LATEST_SESSION_COUNT` 明确记为导入前基准总数，并与 `PREINSTALL_SESSION_COUNT` 及导出前可见的专用测试会话交叉检查；通用 DOM `sessionRows` 只作辅助，不能代替 ZIP 总数。若失败，停止导入并保留现有数据，不能用安装前旧备份覆盖核心测试新数据。

- [ ] **Step 2: 把刚验证的同一 ZIP 以唯一名称推回设备**

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
"$ADB" push "$EVIDENCE/09-snapshot/deepseek_data-latest.zip" /sdcard/Documents/DeepChat-v024/deepseek_data-v024-latest.zip
"$ADB" shell ls -l /sdcard/Documents/DeepChat-v024/deepseek_data-v024-latest.zip
EXPECTED=$(<"$EVIDENCE/09-snapshot/latest-sha256.txt")
DEVICE_SHA256=$("$ADB" shell sha256sum /sdcard/Documents/DeepChat-v024/deepseek_data-v024-latest.zip | tr -d '\r')
printf 'DEVICE_SHA256=%s\n' "$DEVICE_SHA256"
case "$DEVICE_SHA256" in "$EXPECTED"*) ;; *) printf 'ERROR=device ZIP hash differs from the latest export\n'; exit 1;; esac
```

预期：设备文件大小与刚拉取的 `deepseek_data-latest.zip` 完全一致，SHA-256 与 `latest-sha256.txt` 相同。该文件是唯一导入源；不得选择安装前 ZIP 或目录中其他备份。

- [ ] **Step 3: 在无新写入时真实选择同一 ZIP，并确认全量覆盖**

保持「数据管理」页面，不发送消息、不编辑草稿：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "上传"
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/import-saf.png"
```

在 SAF 中通过真实点击导航到 `Documents/DeepChat-v024`，选择：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "deepseek_data-v024-latest.zip"
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/import-confirm.png"
```

确认对话框必须明确显示「上传的历史对话会覆盖当前所有对话记录，是否确认导入？」；核对文件名和刚保留的最新备份存在后，执行：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" tap "确认导入"
```

等待完成并保存：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/import-result.png"
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/09-snapshot/import-result.json"
"$ADB" logcat -d -v threadtime > "$EVIDENCE/09-snapshot/logcat.txt"
```

预期：出现「已导入 N 个对话」，N 等于 `LATEST_SESSION_COUNT`；把这个 N 记为导入后总数，与导入前 ZIP 基准比较。无导入失败、进度永久挂起或 JS 异常才算往返成功。导入失败时保留两份备份和现场，不反复尝试其他 ZIP。

- [ ] **Step 4: 核对导入后的总数和专用测试会话**

关闭设置，打开边栏：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$CDP_TOOL" snapshot | tee "$EVIDENCE/09-snapshot/sessions-after-import.json"
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/sessions-after-import.png"
```

通过唯一合成标记打开 `PINEAPPLE7` 与 `PERSISTENCE_OK` 专用会话，保存不含私人内容的截图：

```bash
source work/device-validation/2026-12-25-v0.2.4/env.sh
node "$UI_TOOL" dump "$EVIDENCE/09-snapshot/sessions-after-import.xml"
node "$UI_TOOL" tap-unique "PINEAPPLE7"
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/imported-codeword-session.png"
node "$UI_TOOL" tap "打开边栏"
node "$UI_TOOL" tap-unique "PERSISTENCE_OK"
node "$UI_TOOL" shot "$EVIDENCE/09-snapshot/imported-persistence-session.png"
```

每个标记匹配数必须恰好为 1；服务端生成标题未保留标记、匹配为 0 或大于 1 时停止，不盲点其他会话，该项保留为受阻。预期导入通知总数与 `LATEST_SESSION_COUNT` 一致，两个专用测试会话可打开且消息不串会话。保留 `01-preinstall-backup/deepseek_data-preinstall.zip` 与 `09-snapshot/deepseek_data-latest.zip`，不删除、不覆盖。最后用 TaskStop 停止 `09-snapshot` 的 CDP task，Read 检查 `cdp.jsonl` 中导出、导入与历史打开的异常。

### Task 10: 脱敏证据整理、文档回填与最终判定

**Files:**
- Create: `work/device-validation/2026-12-25-v0.2.4/10-report/summary.md`
- Modify: `docs/device-test-plan.md`
- Modify: `docs/progress.md`
- Modify: `docs/tech-debt.md`
- Modify: `README.md`（仅正式包证据扩大验证范围时）

- [ ] **Step 1: 逐项形成有证据的结果表**

在 `10-report/summary.md` 为 F01、F02、F04、F05、F06、F09、F10、F11、F12、F14、4.1、4.2、B1、B3 分别记录：

```markdown
| 项目 | 结果 | 操作与预期 | 实际结果 | 截图/CDP/logcat 路径 | 用户确认 | 证据限制 |
```

结果只能使用 `PASS`、`FAIL`、`BLOCKED`、`BLOCKED_USER_CONFIRMATION`。每行必须指向实际存在的证据文件；记录 APK SHA、包名、versionCode/versionName、设备/Android/WebView、网络类型、origin、HTTP 状态、Content-Type、pageerror 和未覆盖范围。模型回复长度和 CDP transport-data 次数如实记录，不凑固定值，不把 transport-data 写成 SSE 帧数。

- [ ] **Step 2: 检查所有证据的凭据与私人内容**

使用 Grep 工具扫描 `work/device-validation/2026-12-25-v0.2.4/`，至少检查：

```text
Authorization|Proxy-Authorization|x-api-key|api[-_]?key|Cookie|Set-Cookie|Bearer\s+[A-Za-z0-9._~-]+|sk-[A-Za-z0-9_-]{8,}|ANTHROPIC_AUTH_TOKEN
```

逐张查看准备引用的截图，确认没有 Key、额外请求头、Cookie、设备解锁信息、私人会话标题或完整私人正文。原始证据只保留本地；需要写入公开文档的片段必须二次脱敏，URL 只保留 origin+pathname，查询串和请求/响应正文不公开。发现凭据时停止公开回填，先隔离对应证据，不把含密内容复制到新文件。

- [ ] **Step 3: 按真实结果更新验证文档**

- `docs/device-test-plan.md`：新增「正式 v0.2.4 debug 核心发布回归」小节，逐项引用 `10-report/summary.md` 的真实结果；F03、F07、F08、F13、B2、B4、B5 和其他未执行项继续标为待验证。
- `docs/progress.md`：追加本轮固定 APK 哈希、设备、执行范围、通过/失败/受阻、备份与导入哈希、用户确认项和证据目录。
- `docs/tech-debt.md`：只有正式包证据支持时才更新 TD-003、TD-004、TD-004a、TD-017、TD-019；失败项记录复现步骤，未测项保持原状态。
- `README.md`：仅在所有拟声明范围均有正式包证据时缩小「未重新真机回归」边界；不能把单台华为结果写成全平台保证，也不能把本轮核心回归写成完整 P0 验收。

- [ ] **Step 4: 验证文档改动和最终结论**

```bash
git diff --check
git status --short
git diff -- docs/device-test-plan.md docs/progress.md docs/tech-debt.md README.md docs/superpowers/specs/2026-12-25-debug-device-regression-design.md docs/superpowers/plans/2026-12-25-debug-device-regression.md
```

预期：`git diff --check` 退出 0；文档没有预写通过、没有敏感信息，未执行范围仍清楚保留；`Microsoft/` 不被暂存。未经用户明确要求，不执行 `git add`、`git commit` 或 `git push`。

只有范围内项目全部具有 `PASS` 证据，且 ASR 真实说话、TTS 实际出声等人工项均明确确认，才可声明「正式 v0.2.4 debug 核心发布回归通过」。任何 P0、受阻、缺少备份或缺少必要人工确认，都必须声明本轮未闭环，并列出具体未完成项。

## 失败现场统一处理

任一步骤出现闪退、整树白屏、无法对话、存储全失、后台永久挂起或其他阻塞时：

1. 不再发送消息、导入历史或更改设置。
2. 保存当前截图、CDP JSONL、`adb logcat -d -v threadtime`、`dumpsys package com.selfdeep.chat.debug` 和可访问的脱敏诊断面板文本。
3. 在对应阶段目录写入实际复现步骤、最后一次成功操作和失败现象；不复制 Key 或完整正文。
4. 停止相关后续操作，保留安装前和最新可用备份。
5. 将修复需求作为新改动处理；不得向当前 WebView 注入垫片、改业务状态、重打同名 APK 后继续冒充同一轮证据。

## 设计覆盖自查

| 设计要求 | 对应任务 |
|---|---|
| 固定 APK、哈希、设备/WebView 基线 | Task 1、Task 2 |
| 安装前全量备份，失败禁止覆盖安装 | Task 2 |
| `adb install -r`、冷启动、前后台、真实单轮/多轮 | Task 3 |
| 停止、重新生成、分支切换 | Task 4 |
| SAF 图片、文档与取消恢复 | Task 5 |
| 真实 ASR、TTS 用户确认 | Task 6 |
| 草稿、设置、历史、存储与 Key 间接持久化 | Task 7 |
| B1/B3 各 1 分钟，永久等待为 P0 | Task 8 |
| 所有新数据结束后的最新全量快照往返 | Task 9 |
| 脱敏证据、文档回填、不得外推 | Task 10 |
| 不读取 Key、CDP/logcat 只读、固定 APK 不现场修复 | 固定纪律、Task 1、失败处理 |
