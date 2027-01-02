import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryCardPort } from '../src/learning/storage/memoryCards.js'
import { createMemoryKv } from '../src/services/storage/memory.js'
import { createCardService, type ChatRoundInput } from '../src/learning/services/cardService.js'

const GOOD_SVG = '<svg viewBox="0 0 10 10"><rect x="1" y="1" width="8" height="8"/></svg>'

const baseInput = (): ChatRoundInput => ({
  sessionId: 's1',
  question: { id: 'q1', role: 'user' as const, content: '什么是闭包？', blocks: [], status: 'done' as const },
  reply: {
    id: 'r1',
    role: 'assistant' as const,
    content: '闭包是函数与其词法作用域的组合。',
    blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }],
    status: 'done' as const,
    svgContent: GOOD_SVG,
  },
  priorContext: [],
  branchPath: ['q1'],
  mode: 'B' as const,
})

test('手动/AI 共用 buildCard：回复带 done SVG 时产卡 backBlocks 含 raw-svg 块', async () => {
  const port = createMemoryCardPort()
  const service = createCardService({ port, kv: createMemoryKv() })
  const outcome = await service.createManualCard(baseInput())
  assert.equal(outcome.outcome, 'created')
  const card = (await port.listCards())[0]
  const svgBlock = card.backBlocks.find((b) => b.type === 'view' && b.kind === 'raw-svg')
  assert.ok(svgBlock, '应保留 raw-svg 视图块')
  if (svgBlock?.type === 'view') {
    assert.equal(svgBlock.svg, GOOD_SVG)
  }
})

test('回复无 svgContent（非 done）时不产 raw-svg 块', async () => {
  const port = createMemoryCardPort()
  const service = createCardService({ port, kv: createMemoryKv() })
  const input: ChatRoundInput = {
    sessionId: 's1',
    question: { id: 'q1', role: 'user', content: '什么是闭包？', blocks: [], status: 'done' },
    reply: {
      id: 'r1',
      role: 'assistant',
      content: '闭包是函数与其词法作用域的组合。',
      blocks: [{ type: 'text', md: '闭包是函数与其词法作用域的组合。' }],
      status: 'done',
    },
    priorContext: [],
    branchPath: ['q1'],
    mode: 'B',
  }
  const outcome = await service.createManualCard(input)
  assert.equal(outcome.outcome, 'created')
  const card = (await port.listCards())[0]
  assert.equal(card.backBlocks.some((b) => b.type === 'view'), false)
})

test('带 raw-svg 的卡经 prepareApkg 时 SVG 作为媒体入包并写入字段', async () => {
  const { prepareApkg } = await import('../src/learning/services/apkg/apkgExport.js')
  const port = createMemoryCardPort()
  const service = createCardService({ port, kv: createMemoryKv() })
  await service.createManualCard(baseInput())
  const card = (await port.listCards())[0]
  const { input } = await prepareApkg([card])
  assert.equal(input.assets.length, 1)
  assert.ok(input.assets[0].fileName.endsWith('.svg'))
  assert.ok(input.notes[0].fields[1].includes('<img src="media_0.svg">'))
})
