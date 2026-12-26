import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = fileURLToPath(new URL('../', import.meta.url))
const activity = readFileSync(`${root}shell-android/app/src/main/java/com/selfdeep/chat/MainActivity.java`, 'utf8')
const manifest = readFileSync(`${root}shell-android/app/src/main/AndroidManifest.xml`, 'utf8')
const gradle = readFileSync(`${root}shell-android/app/build.gradle`, 'utf8')
const cardsPanel = readFileSync(`${root}web/src/components/learning/CardsPanel.tsx`, 'utf8')

test('文件选择经系统 SAF 打开并回传单选、多选或取消结果', () => {
  assert.match(activity, /onShowFileChooser\s*\(/)
  assert.match(activity, /Intent\.ACTION_OPEN_DOCUMENT/)
  assert.match(activity, /Intent\.CATEGORY_OPENABLE/)
  assert.match(activity, /setType\("\*\/\*"\)/)
  assert.match(activity, /Intent\.EXTRA_ALLOW_MULTIPLE/)
  assert.match(activity, /startActivityForResult\s*\(/)
  assert.match(activity, /onActivityResult\s*\(/)
  assert.match(activity, /FileChooserParams\.parseResult\s*\(/)
  assert.match(activity, /onReceiveValue\s*\(null\)/)
})

test('选择器启动失败时不重复完成 WebView 回调', () => {
  const catchBlock = activity.match(
    /catch \(ActivityNotFoundException \| SecurityException error\) \{([\s\S]*?)\}/,
  )
  assert.ok(catchBlock)
  assert.doesNotMatch(catchBlock[1], /onReceiveValue/)
  assert.match(catchBlock[1], /filePathCallback\s*=\s*null/)
  assert.match(catchBlock[1], /return false/)
})

test('麦克风声明录音与音频设置权限，不引入相机或存储权限', () => {
  assert.match(manifest, /android\.permission\.RECORD_AUDIO/)
  assert.match(manifest, /android\.permission\.MODIFY_AUDIO_SETTINGS/)
  assert.doesNotMatch(manifest, /android\.permission\.CAMERA/)
  assert.doesNotMatch(manifest, /android\.permission\.READ_EXTERNAL_STORAGE/)
  assert.doesNotMatch(manifest, /android\.permission\.READ_MEDIA_AUDIO/)
})

test('Web 音频权限按需申请且只授予音频资源', () => {
  assert.match(activity, /onPermissionRequest\s*\(PermissionRequest/)
  assert.match(activity, /PermissionRequest\.RESOURCE_AUDIO_CAPTURE/)
  assert.match(activity, /checkSelfPermission\s*\(\s*Manifest\.permission\.RECORD_AUDIO\s*\)/)
  assert.match(activity, /requestPermissions\s*\(/)
  assert.match(activity, /onRequestPermissionsResult\s*\(/)
  assert.match(activity, /"file"\.equals\s*\(/)
  assert.doesNotMatch(activity, /request\.grant\s*\(\s*request\.getResources\s*\(\s*\)\s*\)/)
  assert.doesNotMatch(activity, /request\.grant\s*\(\s*resources\s*\)/)
})

test('权限拒绝、Web 取消和销毁均不会留下悬挂回调', () => {
  assert.match(activity, /onPermissionRequestCanceled\s*\(/)
  assert.match(activity, /\.deny\s*\(\s*\)/)
  assert.match(activity, /pendingPermissionRequest\s*=\s*null/)
  assert.match(activity, /filePathCallback\s*=\s*null/)
})

test('文本导出经本地下载桥写入系统下载目录，浏览器保留 Blob 回退', () => {
  assert.match(activity, /addJavascriptInterface\s*\([\s\S]*?"DeepChatDownload"\s*\)/)
  assert.match(activity, /@JavascriptInterface/)
  assert.match(activity, /file:\/\/\/android_asset\/web\//)
  assert.match(activity, /MediaStore\.Downloads/)
  assert.match(activity, /Environment\.DIRECTORY_DOWNLOADS/)
  assert.match(activity, /getExternalFilesDir\s*\(/)
  assert.match(cardsPanel, /DeepChatDownload/)
  assert.match(cardsPanel, /application\/json;charset=utf-8/)
  assert.match(cardsPanel, /text\/markdown;charset=utf-8/)
  assert.match(cardsPanel, /text\/csv;charset=utf-8/)
  assert.match(cardsPanel, /URL\.createObjectURL/)
  assert.doesNotMatch(manifest, /WRITE_EXTERNAL_STORAGE/)
})

test('诊断包与真实应用共存，补丁版本升级', () => {
  assert.match(gradle, /versionCode\s+9\b/)
  assert.match(gradle, /versionName\s+"0.2.7"/)
  assert.match(gradle, /probe\s*\{[\s\S]*?initWith\s+debug[\s\S]*?applicationIdSuffix\s+"\.probe"/)
})
