// R5 门禁：Node 真 sql.js 跑组装层产出四队列 + revlog + 媒体 fixture .apkg，落官方导入期望 JSON。
// 运行：node --import <tsx-loader> work/r5-evidence/build-r5-apkg.mjs
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import initSqlJs from '../../web/node_modules/sql.js/dist/sql-wasm.js'
import { prepareApkg } from '../../web/src/learning/services/apkg/apkgExport.js'
import { buildApkg } from '../../web/src/learning/services/apkg/apkgAssembler.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = HERE
mkdirSync(OUT_DIR, { recursive: true })

// crtMs 取构建时刻（与组装层 `col.crt` 同一基准）：官方导入器按新旧 collection 的 crt 日差平移
// review due；若用固定历史基准会引入数百日偏移，导致未来卡也被判到期。future 10d / 逾期 5d 的
// 相对偏移在 0–1 天误差下仍可区分（future 为正不到期，overdue clamp 0 到期）。
const NOW = Date.now()
const DAY = 24 * 3600 * 1000

const GOOD_SVG = '<svg viewBox="0 0 10 10"><rect x="1" y="1" width="8" height="8"/></svg>'

// 1x1 透明 PNG（固定字节，供官方导入后字节比对）。
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

function makeCard(over) {
  return {
    id: 'card-secret-x',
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
    idempotencyKey: 'chat:9:q:r:abc',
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
  makeCard({ id: 'card-secret-001', front: '新卡问题', backText: '新卡答案', createdAt: NOW }),
  makeCard({
    id: 'card-secret-002',
    front: '学习卡问题',
    backText: '学习卡答案',
    status: 'learning',
    reps: 1,
    interval: 10 * 60 * 1000,
    due: NOW + 10 * 60 * 1000,
    createdAt: NOW + 1,
    history: [{ at: NOW, rating: 'good', interval: 10 * 60 * 1000, due: NOW }],
  }),
  makeCard({
    id: 'card-secret-003',
    front: '复习卡问题',
    backText: '复习卡答案',
    status: 'review',
    reps: 3,
    interval: 10 * DAY,
    due: NOW + 10 * DAY,
    createdAt: NOW + 2,
    history: [
      { at: NOW - 2 * DAY, rating: 'good', interval: DAY, due: NOW - DAY },
      { at: NOW - DAY, rating: 'good', interval: 10 * DAY, due: NOW + 10 * DAY },
    ],
  }),
  makeCard({
    id: 'card-secret-004',
    front: '逾期复习卡',
    backText: '逾期答案',
    status: 'review',
    reps: 3,
    interval: 10 * DAY,
    due: NOW - 5 * DAY,
    createdAt: NOW + 3,
  }),
  makeCard({
    id: 'card-secret-005',
    front: '挂起复习卡',
    backText: '挂起答案',
    status: 'suspended',
    reps: 2,
    interval: 4 * DAY,
    due: NOW - 3 * DAY,
    createdAt: NOW + 4,
  }),
  makeCard({
    id: 'card-secret-006',
    front: '带图与 SVG 卡',
    backText: '图解答案',
    createdAt: NOW + 5,
    images: [{ fileId: 'img-1', name: 'probe.png', mime: 'image/png' }],
    backBlocks: [{ type: 'view', kind: 'raw-svg', svg: GOOD_SVG }],
  }),
]

const { input } = await prepareApkg(cards, {
  loadImageBlob: async (fileId) => (fileId === 'img-1' ? new Blob([PNG_BYTES], { type: 'image/png' }) : undefined),
}, NOW)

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
const apkgPath = join(OUT_DIR, 'r5-fixture.apkg')
writeFileSync(apkgPath, Buffer.from(await result.blob.arrayBuffer()))

const expect = {
  notesCount: result.summary.notesCount,
  cardsCount: result.summary.cardsCount,
  mediaCount: result.summary.mediaCount,
  revlogCount: 3,
  leakTokens: ['card-secret-001', 'card-secret-002', 'card-secret-003', 'card-secret-004', 'card-secret-005', 'card-secret-006', 'session-secret-9', 'q-secret-9', 'r-secret-9', 'img-1', 'probe.png'],
  mediaFiles: { 'media_0.png': PNG_BYTES.toString('base64'), 'media_1.svg': GOOD_SVG },
  cards: [
    { fields: ['新卡问题', '新卡答案'], type: 0, queue: 0, due: 1, ivl: 0 },
    // 学习卡 / 复习卡 due 被官方导入器按其调度模型归一化，回读不保留我方写入值；
    // 我方写入值由 Node 单测在原始 sqlite 上断言，导入后仅核对 type/queue/fields 与 due≥0。
    { fields: ['学习卡问题', '学习卡答案'], type: 1, queue: 1 },
    { fields: ['复习卡问题', '复习卡答案'], type: 2, queue: 2, ivl: 10 },
    { fields: ['逾期复习卡', '逾期答案'], type: 2, queue: 2 },
    { fields: ['挂起复习卡', '挂起答案'], type: 2, queue: -1, ivl: 4 },
  ],
  dueCheck: {
    // 官方 is:due 实证：逾期 5 天卡今日到期，未来 10 天卡今日不到期（M1 相对 crt 偏移公式）。
    isDueFronts: ['逾期复习卡'],
    notDueFronts: ['复习卡问题'],
  },
}
writeFileSync(join(OUT_DIR, 'r5-fixture.expect.json'), JSON.stringify(expect, null, 2))
console.log('apkg written:', apkgPath, JSON.stringify(result.summary))
