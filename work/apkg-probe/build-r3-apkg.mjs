// R3 门禁：Node 真 sql.js 跑组装层产出 .apkg，并落一份官方导入核验期望 JSON。
// 运行：node --import <tsx-loader> work/apkg-probe/build-r3-apkg.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from '../../web/node_modules/sql.js/dist/sql-wasm.js'
import { prepareApkg } from '../../web/src/learning/services/apkg/apkgExport.js'
import { buildApkg } from '../../web/src/learning/services/apkg/apkgAssembler.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = join(HERE, '..', 'r3-evidence')
mkdirSync(OUT_DIR, { recursive: true })

const NOW = 1_735_401_600_000 // 2026-12-29 固定基准，保证 id/due 可复现

function makeCard(over) {
  return {
    id: 'card-secret-001',
    source: {
      kind: 'chat',
      sessionId: 'session-secret-9',
      questionMessageId: 'q-secret-9',
      replyMessageId: 'r-secret-9',
      sourceHash: 'abc123',
      sourceRefs: [],
      capturedAt: NOW,
    },
    groupId: null,
    seq: 1,
    kind: 'qa',
    front: '公开问题',
    backText: '公开答案',
    backBlocks: [],
    cloze: { slots: [] },
    tags: [],
    snapshot: { front: '公开问题', backText: '公开答案' },
    status: 'new',
    interval: 0,
    ease: 2.5,
    due: NOW,
    reps: 0,
    lapses: 0,
    lastRating: null,
    history: [],
    idempotencyKey: 'chat:s1:q1:r1:abc',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    orphan: false,
    sourceKind: 'chat',
    sessionId: 'session-secret-9',
    replyMessageId: 'r-secret-9',
    ...over,
  }
}

const cards = [
  makeCard({
    id: 'card-secret-001',
    front: '什么是蒸发？',
    backText: '液态变为气态。',
    groupId: 'g:x',
    tags: ['基础'],
  }),
  makeCard({
    id: 'card-secret-002',
    kind: 'cloze',
    front: 'SM-2 中 ==again== 会 ==重置间隔== 并增加 lapses',
    backText: 'again 评分拉低难度',
    groupId: 'g2',
    cloze: {
      slots: [
        { key: 's0', answer: 'again', hint: '' },
        { key: 's1', answer: '重置间隔', hint: '' },
      ],
    },
  }),
  makeCard({
    id: 'card-secret-003',
    front: '带图卡',
    backText: '背面答案',
    images: [{ fileId: 'f-secret-1', name: 'a.png', mime: 'image/png' }],
  }),
  // 应被过滤：软删 + 候选。
  makeCard({ id: 'card-secret-004', front: '回收站问题', deletedAt: NOW }),
  makeCard({ id: 'card-secret-005', front: '候选问题', status: 'candidate' }),
]

const { input } = await prepareApkg(cards, {})

const SQL = await initSqlJs()
const db = new SQL.Database()
const port = {
  init: async () => ({
    exec: (sql) => db.exec(sql),
    run: (sql, params) => db.run(sql, [...(params ?? [])]),
    export: () => db.export(),
    close: () => db.close(),
  }),
}

const result = await buildApkg(input, { sqlite: port, nowMs: NOW })
const apkgPath = join(OUT_DIR, 'node-export.apkg')
writeFileSync(apkgPath, Buffer.from(await result.blob.arrayBuffer()))

const degradedBack = '背面答案\n[图片附件无法读取，未随包导出]'
const expect = {
  notesCount: result.summary.notesCount,
  cardsCount: result.summary.cardsCount,
  leakTokens: ['card-secret-001', 'card-secret-002', 'card-secret-003', 'session-secret-9', 'q-secret-9', 'r-secret-9', 'f-secret-1'],
  cards: [
    {
      ord: 0, type: 0, queue: 0, due: 1,
      fields: ['什么是蒸发？', '液态变为气态。'],
      tags: ['基础', 'deepchat:group:g:x'],
    },
    {
      ord: 0, type: 0, queue: 0, due: 2,
      fields: ['SM-2 中 {{c1::again}} 会 {{c2::重置间隔}} 并增加 lapses', 'again 评分拉低难度'],
      tags: ['deepchat:group:g2'],
    },
    {
      ord: 1, type: 0, queue: 0, due: 2,
      fields: ['SM-2 中 {{c1::again}} 会 {{c2::重置间隔}} 并增加 lapses', 'again 评分拉低难度'],
      tags: ['deepchat:group:g2'],
    },
    {
      ord: 0, type: 0, queue: 0, due: 3,
      fields: ['带图卡', degradedBack],
      tags: [],
    },
  ],
}
writeFileSync(join(OUT_DIR, 'node-export.expect.json'), JSON.stringify(expect, null, 2))
console.log('apkg written:', apkgPath, JSON.stringify(result.summary))
