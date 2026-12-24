import test from 'node:test'
import assert from 'node:assert/strict'
import type { AssistantMessage, Message, Session, UserMessage } from '../src/services/chat/types.js'
import {
  appendBranch,
  buildMessageVersions,
  getVisibleMessages,
  normalizeSession,
  selectVersion,
} from '../src/services/chat/branches.js'

const user = (id: string, parentId: string | null = null, selectedChildId?: string): UserMessage => ({
  id,
  role: 'user',
  content: `q-${id}`,
  files: [],
  createdAt: Number(id.replace(/\D/g, '')) || 1,
  parentId,
  selectedChildId,
})

const assistant = (
  id: string,
  parentId: string | null = null,
  selectedChildId?: string
): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: Number(id.replace(/\D/g, '')) || 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [],
  parentId,
  selectedChildId,
})

const session = (messages: Message[], rootMessageId?: string | null): Session => ({
  id: 's1',
  title: '会话',
  createdAt: 1,
  updatedAt: 2,
  messages,
  rootMessageId,
})

test('normalizeSession 为线性消息补齐父子与选中子节点', () => {
  const normalized = normalizeSession(session([user('u1'), assistant('a1')]))
  assert.equal(normalized.rootMessageId, 'u1')
  assert.equal(normalized.messages[0].parentId, null)
  assert.equal(normalized.messages[0].selectedChildId, 'a1')
  assert.equal(normalized.messages[1].parentId, 'u1')
})

test('getVisibleMessages 沿 selectedChildId 取当前分支', () => {
  const current = session([user('u1', null, 'a1'), assistant('a1', 'u1'), assistant('a2', 'u1')], 'u1')
  const visible = getVisibleMessages(current)
  assert.deepEqual(visible.map((m) => m.id), ['u1', 'a1'])
})

test('appendBranch 把新消息挂到父节点下并切到新分支', () => {
  const base = session([user('u1', null, 'a1'), assistant('a1', 'u1')], 'u1')
  const next = appendBranch(base, 'u1', [assistant('a2', 'u1')])
  const root = next.messages.find((m) => m.id === 'u1')
  assert.equal(root?.selectedChildId, 'a2')
  const a2 = next.messages.find((m) => m.id === 'a2')
  assert.equal(a2?.parentId, 'u1')
  // 旧版本保留在消息树中
  assert.ok(next.messages.some((m) => m.id === 'a1'))
})

test('selectVersion 切到兄弟版本并恢复选中分支', () => {
  const base = session([user('u1', null, 'a1'), assistant('a1', 'u1'), assistant('a2', 'u1')], 'u1')
  const next = selectVersion(base, 'a2')
  const root = next.messages.find((m) => m.id === 'u1')
  assert.equal(root?.selectedChildId, 'a2')
})

test('buildMessageVersions 按父节点分组，重复调用复用稳定引用', () => {
  const base = session([user('u1', null, 'a1'), assistant('a1', 'u1'), assistant('a2', 'u1')], 'u1')
  const first = buildMessageVersions(base, new Map())
  const a1Version = first.get('a1')
  assert.ok(a1Version)
  assert.equal(a1Version.ids.length, 2)
  assert.equal(a1Version.index, 0)
  const second = buildMessageVersions(base, first)
  // 结构未变化时复用旧 Map 与版本对象
  assert.equal(second, first)
  assert.equal(second.get('a1'), first.get('a1'))
})
