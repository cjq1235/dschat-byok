import test from 'node:test'
import assert from 'node:assert/strict'
import type { AssistantMessage, ReplyBlock } from '../src/services/chat/types.js'
import {
  buildReplyView,
  isDeepSearchKind,
  isImageSearchKind,
} from '../src/services/chat/view.js'

/** 构造一条最小的回复，blocks 按流式收到的顺序给出 */
const makeReply = (blocks: ReplyBlock[]): AssistantMessage => ({
  id: 'reply-1',
  role: 'assistant',
  createdAt: 1_000,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks,
})

const searchUse = (id: string, queries: string[]) => ({
  type: 'server_tool_use' as const,
  id,
  name: 'deepseek_web_search' as const,
  kind: 'search' as const,
  caller: { type: 'direct' as const },
  input: { action: 'search' as const, queries },
})

const result = (title: string, url: string, siteName: string, imageUrl?: string) => ({
  type: 'web_search_result' as const,
  title,
  url,
  snippet: `摘要-${title}`,
  site_icon: null,
  site_name: siteName,
  encrypted_content: 'x',
  page_age: null,
  image_url: imageUrl ?? undefined,
})

const searchResult = (toolUseId: string, content: ReturnType<typeof result>[]) => ({
  type: 'web_search_tool_result' as const,
  tool_use_id: toolUseId,
  kind: 'search' as const,
  content,
})

const textWithCitation = (text: string, url: string) => ({
  type: 'text' as const,
  text,
  citations: [
    { type: 'web_search_result_location' as const, url, title: null, cited_text: text, encrypted_index: '' },
  ],
})

test('来源按首次出现顺序编号，同一 URL 只登记一次', () => {
  const reply = makeReply([
    searchUse('tool-1', ['内存']),
    searchResult('tool-1', [
      result('A 标题', 'https://a.example.com', '站点A'),
      result('B 标题', 'https://b.example.com', '站点B'),
    ]),
    // 第二轮结果再次出现 B：不重复登记
    searchUse('tool-2', ['内存补充']),
    searchResult('tool-2', [result('B 标题', 'https://b.example.com', '站点B')]),
  ])
  const view = buildReplyView(reply, false)

  assert.equal(view.sources.length, 2)
  assert.equal(view.sources[0].index, 1)
  assert.equal(view.sources[0].url, 'https://a.example.com')
  assert.equal(view.sources[1].index, 2)
  assert.equal(view.sources[1].url, 'https://b.example.com')
  assert.equal(view.searchResults.length, 2)
})

test('正文引用角标映射到对应来源编号', () => {
  const reply = makeReply([
    searchUse('tool-1', ['内存']),
    searchResult('tool-1', [
      result('A 标题', 'https://a.example.com', '站点A'),
      result('B 标题', 'https://b.example.com', '站点B'),
    ]),
    textWithCitation('内存是临时存储。', 'https://a.example.com'),
  ])
  const view = buildReplyView(reply, false)

  assert.match(view.answer?.markdown ?? '', /内存是临时存储。\[citation:1\]/)
  assert.equal(view.sources.find((s) => s.url === 'https://a.example.com')?.index, 1)
})

test('非 http/https 链接不进入来源登记', () => {
  const reply = makeReply([
    searchUse('tool-1', ['x']),
    searchResult('tool-1', [
      result('脚本', 'javascript:alert(1)', '脚本'),
      result('文件', 'file:///etc/passwd', '本地'),
    ]),
  ])
  const view = buildReplyView(reply, false)
  assert.equal(view.sources.length, 0)
  assert.equal(view.searchResults.length, 0)
})

test('图搜召回的 image_url 透传到来源卡片数据', () => {
  const reply = makeReply([
    searchUse('tool-1', ['风景']),
    searchResult('tool-1', [
      result('山水', 'https://c.example.com', '站点C', 'https://cdn.example.com/pic.jpg'),
      result('无图', 'https://d.example.com', '站点D'),
    ]),
  ])
  const view = buildReplyView(reply, false)
  const withImage = view.searchResults.find((s) => s.url === 'https://c.example.com')
  const withoutImage = view.searchResults.find((s) => s.url === 'https://d.example.com')
  assert.equal(withImage?.imageUrl, 'https://cdn.example.com/pic.jpg')
  assert.equal(withoutImage?.imageUrl, null)
})

test('搜索种类归类：深度搜索 / 图搜判定', () => {
  assert.equal(isDeepSearchKind('search'), false)
  assert.equal(isDeepSearchKind('deep_search'), true)
  assert.equal(isDeepSearchKind('deep_image_search'), true)
  assert.equal(isImageSearchKind('image_search'), true)
  assert.equal(isImageSearchKind('deep_image_search'), true)
  assert.equal(isImageSearchKind('search'), false)
})
