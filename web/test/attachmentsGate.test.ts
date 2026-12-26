import test from 'node:test'
import assert from 'node:assert/strict'

// 构建期常量在 node 单测环境未注入；先给一个非空占位，避免 client.ts 模块求值即 ReferenceError。
// 单测不发起真实网络请求，占位地址不参与任何断言。
;(globalThis as Record<string, unknown>).__API_ORIGIN__ ??= 'https://api.deepseek.com'

const { useSettings, setProvider } = await import('../src/services/settings.js')
const drafts = await import('../src/services/chat/drafts.js')
const attachments = await import('../src/services/attachments.js')

const { addDraftFiles, clearAllDrafts, getDraft, retryDraftAttachment, useDrafts } = drafts
const { cancelUpload, useUploads } = attachments

/**
 * M1 能力门禁单测：OpenAI 兼容线 files=false 时，附件入口与编排必须在发起 Files 请求前短路。
 *
 * 可观察的编排接缝：uploadAttachment 是唯一向 useUploads.tasks 写入 uploading 任务记录的地方；
 * 因此任务记录为空即证明上传编排 0 次调用，未进入 enqueueUpload → uploadFile（Files 请求未触发）。
 */

const sessionId = 'gate-test-session'

function resetState() {
  clearAllDrafts()
  for (const id of Object.keys(useUploads.getState().tasks)) {
    cancelUpload(id)
  }
  useUploads.setState({ tasks: {} })
}

const makeFile = (name: string) => new File(['gate'], name, { type: 'text/plain' })

test('OpenAI 通道 files=false：addDraftFiles 拒绝并加入草稿，且不注册任何上传编排', () => {
  resetState()
  setProvider('openai')

  const error = addDraftFiles(sessionId, [makeFile('note.txt')], 'test-key')

  assert.equal(error?.key, 'attachmentsUnsupportedChannel')
  assert.deepEqual(getDraft(sessionId).attachments, [])
  // 0 个上传任务 = 0 次编排调用，未触发 Files 请求。
  assert.deepEqual(useUploads.getState().tasks, {})
})

test('OpenAI 通道 files=false：粘贴 / 拖拽入口经同一短路，不触发上传编排', () => {
  resetState()
  setProvider('openai')

  const error = addDraftFiles(sessionId, [makeFile('a.txt'), makeFile('b.txt')], 'test-key')

  assert.equal(error?.key, 'attachmentsUnsupportedChannel')
  assert.deepEqual(getDraft(sessionId).attachments, [])
  assert.deepEqual(useUploads.getState().tasks, {})
})

test('OpenAI 通道 files=false：retryDraftAttachment 补传路径短路，不触发上传编排', () => {
  resetState()
  setProvider('openai')
  // 直接挂一张草稿附件，模拟历史附件卡片上的重试入口（绕过按钮直传的路径）。
  useDrafts.setState((state) => ({
    drafts: new Map(state.drafts).set(sessionId, {
      text: '',
      attachments: [{ id: 'att-1', file: makeFile('a.txt'), isImage: false }],
    }),
  }))

  retryDraftAttachment(sessionId, 'att-1', 'test-key')

  assert.deepEqual(useUploads.getState().tasks, {})
})

test('Anthropic 通道 files=true：addDraftFiles 进入上传编排（默认线行为不回归）', () => {
  resetState()
  setProvider('anthropic')

  const error = addDraftFiles(sessionId, [makeFile('note.txt')], 'test-key')

  assert.equal(error, null)
  const tasks = useUploads.getState().tasks
  assert.equal(Object.keys(tasks).length, 1)
  const first = tasks[Object.keys(tasks)[0]]
  assert.equal(first?.status, 'uploading')
  resetState()
})

test('测试结束恢复默认 Anthropic 通道并清理状态', () => {
  resetState()
  setProvider('anthropic')
  assert.equal(useSettings.getState().provider, 'anthropic')
})
