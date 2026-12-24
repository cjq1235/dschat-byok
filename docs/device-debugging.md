# Android 真机调试经验

> 记录 DeepChat v0.2.2–v0.2.4 在华为 LIO-AN00m（Android 10 / API 29）上的排查方法与结论。具体测试步骤见 `docs/device-test-plan.md`；本文只把已有证据固化为可复用经验，不把单次设备结果推广为全平台保证。

## 1. 先取证，再改代码

1. 保留可复现版本、包名、versionCode/versionName、APK SHA-256 和设备/WebView 信息。
2. 通过 ADB 与 `chrome://inspect` 连接 WebView，使用 CDP 读取异常、页面状态和真实网络结果。
3. 同时检查 logcat 中的 WebView、音频与权限日志。只看界面提示容易把渲染异常、系统权限和音频设备错误混为一谈。
4. 日志、截图与诊断文本必须脱敏；不得回传 API Key、Authorization、Cookie、完整对话正文或查询串。

沙箱 Chromium 的 HTTP 200 和零 JS 异常，只能证明该环境通过，不能替代 Android WebView 结论。

## 2. 白屏：用单变量实验确认根因

### 现象

v0.2.2 能显示首页，但发送消息后整页白屏；同一前端产物在沙箱 Chromium 中可正常对话。

### 证据与结论

- CDP 捕获到 `TypeError: Object.hasOwn is not a function`。
- 异常发生时网络请求尚未发出，说明不是 DeepSeek 响应导致的白屏。
- 只注入 `Object.hasOwn` 垫片后，同一设备上的 POST 返回 200，助手消息落屏且未再出现异常，确认该缺失方法是本次故障根因。

### 固化修复

v0.2.3 启动时补齐 `Object.hasOwn`、`Array.prototype.at` 和 `Object.fromEntries`，并加入根级与单条消息级 ErrorBoundary 及默认关闭的脱敏诊断面板。兼容垫片解决已知缺失方法；ErrorBoundary 是兜底，不应被当作根因修复的替代品。

## 3. 文件选择：WebView 需要显式桥接系统能力

仅给 WebView 设置空白 `WebChromeClient`，不会自动实现网页文件选择。壳层需要重写 `onShowFileChooser`，通过 Android SAF 打开选择器，并把单选、多选或取消结果交还 WebView。

本次采用 `Intent.ACTION_OPEN_DOCUMENT`、`CATEGORY_OPENABLE` 和 `*/*`，不申请外部存储权限。旧 WebView 可能把网页提供的扩展名列表转换为无效 MIME，因此 MIME 放宽到 `*/*`，文件类型、大小与数量仍由前端白名单校验。

实现时必须覆盖：重复打开、用户取消、选择器不存在或拒绝、外部选择器返回异常、Activity 销毁。回调只能完成一次，取消时返回 `null`，避免后续点击被旧回调阻塞。

## 4. 麦克风：系统权限与 WebView 授权缺一不可

### 两层授权

1. Android 清单声明 `RECORD_AUDIO`，用户点击语音输入后再申请系统运行时权限。
2. WebView `onPermissionRequest` 只接受本地 `file:` 来源的纯音频请求，并在系统授权后仅授予 `RESOURCE_AUDIO_CAPTURE`。

其他来源、视频或混合资源请求一律拒绝；权限拒绝、Web 取消和 Activity 销毁都要清理悬挂请求。

### 华为 WebView 的额外兼容项

首次修复后，系统已显示 `RECORD_AUDIO: granted=true`，但 `getUserMedia` 仍返回 `NotReadableError: Could not start audio source`。logcat 同时出现：

```text
Requires MODIFY_AUDIO_SETTINGS and RECORD_AUDIO
Unable to select audio device!
```

只在清单中补充正常安装权限 `MODIFY_AUDIO_SETTINGS` 后，同一探针由失败变为成功，音轨进入 `live`、16 kHz、非 muted。没有修改前端录音业务代码。

因此，"系统录音权限已允许"不等于"WebView 一定能打开音频设备"。排查时应继续读取 `NotReadableError` 与底层音频日志。

## 5. 用独立诊断包保护真实数据

`probe` 构建类型使用 `com.selfdeep.chat.probe`，可与正式 debug 包 `com.selfdeep.chat.debug` 共存。探针安装、覆盖和实验不会覆盖真实应用的数据。

但探针通过不等于发布包核验完成。发布前仍需从同一份源码构建正式 debug APK，单独核对包名、版本、权限、前端资产和许可证清单。

## 6. 分层记录验证证据

- 静态 Java 回归脚本：锁定 SAF、权限来源限制和生命周期清理；不能证明真实硬件可用。
- CDP 音频探针：证明 `getUserMedia` 成功及音轨参数。
- UI 自动化：证明录音按钮开始/停止、状态恢复和资源释放。ASR 请求 mock 只用于隔离 UI 验证，不能写成真实转写通过。
- 用户真实操作：本轮另行确认识别文本正常，才可把 F10 标为已验证。
- 图片上传、真实 DeepSeek 对话也分别保留用户确认，不把其中一项成功外推成全部功能通过。

## 7. 设备协作与回归纪律

- 同一时刻只由一方操作设备；自动化启动 Activity 前先确认用户已停止手动操作。
- 覆盖安装优先，不随意卸载真实应用，避免丢失本地会话与草稿。
- 每次只改变一个变量，修复后复跑相同探针，再跑完整静态检查、前端测试与构建。
- Windows 下若默认 `pnpm test` 的 Unix tsx 加载器路径不可用，使用 `pnpm dlx tsx --test test/*.test.ts`；不要把加载器错误误判为产品测试失败。
