import test from 'node:test'
import assert from 'node:assert/strict'
import type { AssistantMessage, Session, UserMessage } from '../src/services/chat/types.js'
import { createMemoryKv, createMemorySessionPort } from '../src/services/storage/memory.js'

const userMessage: UserMessage = {
  id: 'u1',
  role: 'user',
  content: '你好',
  files: [],
  createdAt: 100,
}
const assistantMessage: AssistantMessage = {
  id: 'a1',
  role: 'assistant',
  createdAt: 200,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text: '回答' }],
}
const makeSession = (id: string, title: string, updatedAt = 200): Session => ({
  id,
  title,
  createdAt: 100,
  updatedAt,
  messages: [userMessage, assistantMessage],
})

test('内存 KV 夹具读写删，缺失返回 null', () => {
  const kv = createMemoryKv()
  assert.equal(kv.getItem('missing'), null)
  kv.setItem('key', 'value')
  assert.equal(kv.getItem('key'), 'value')
  kv.removeItem('key')
  assert.equal(kv.getItem('key'), null)
})

test('会话端口保存/读取/重命名/删除会话与附件', async () => {
  const port = createMemorySessionPort()
  const blob = new Blob(['附件内容'], { type: 'text/plain' })
  await port.saveSession(makeSession('s1', '会话一'), [{ id: 'f1', blob }])

  const summaries = await port.loadSessionSummaries()
  assert.equal(summaries.length, 1)
  assert.equal(summaries[0].id, 's1')

  const loaded = await port.loadSession('s1')
  assert.equal(loaded?.messages.length, 2)

  await port.renameSession('s1', '改后的标题')
  assert.equal((await port.loadSession('s1'))?.title, '改后的标题')

  const file = await port.loadFile('f1')
  assert.equal(await file?.text(), '附件内容')

  await port.deleteSession('s1')
  assert.equal((await port.loadSessionSummaries()).length, 0)
})

test('暂存区提交后原子替换正式数据，并清空暂存', async () => {
  const port = createMemorySessionPort()
  await port.saveSession(makeSession('old', '旧会话'), [])

  await port.clearStaging()
  await port.addStagingSessions([makeSession('new', '新会话', 300)])
  await port.saveStagingFiles([{ id: 'f2', blob: new Blob(['x']) }])

  const summaries = await port.commitStaging()
  assert.equal(summaries.length, 1)
  assert.equal(summaries[0].id, 'new')
  assert.equal((await port.loadSession('old')), undefined)

  // 再次提交空暂存会清空正式数据
  await port.clearStaging()
  await port.commitStaging()
  assert.equal((await port.loadSessionSummaries()).length, 0)
})
