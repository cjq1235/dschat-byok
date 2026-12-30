import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import {
  buildApkg,
  BASIC_MODEL_ID,
  CLOZE_MODEL_ID,
  DECK_ID,
} from '../src/learning/services/apkg/apkgAssembler.js'
import type { ApkgNoteInput } from '../src/learning/services/apkg/apkgMapping.js'
import type { SqliteDb, SqlitePort } from '../src/learning/ports/sqlitePort.js'

interface RecordedCall {
  sql: string
  params: readonly unknown[]
}

function fakePort() {
  const calls: RecordedCall[] = []
  const db: SqliteDb = {
    exec(sql) {
      calls.push({ sql, params: [] })
      return []
    },
    run(sql, params) {
      calls.push({ sql, params: params ?? [] })
    },
    export() {
      return new Uint8Array([1, 2, 3, 4])
    },
    close() {},
  }
  const port: SqlitePort = { init: async () => db }
  return { calls, port }
}

const NEW_SCHEDULING = {
  type: 0,
  queue: 0,
  due: 1,
  ivl: 0,
  factor: 2500,
  reps: 0,
  lapses: 0,
  left: 0,
}

function qaNote(over: Partial<ApkgNoteInput> = {}): ApkgNoteInput {
  return {
    modelKind: 'qa',
    fields: ['正面问题', '背面答案'],
    sfld: '正面问题',
    tags: ['deepchat:group:g1'],
    clozeSlotOrds: [0],
    scheduling: { ...NEW_SCHEDULING },
    revlog: [],
    media: [],
    ...over,
  }
}

function clozeNote(over: Partial<ApkgNoteInput> = {}): ApkgNoteInput {
  return {
    modelKind: 'cloze',
    fields: ['{{c1::甲}} 与 {{c2::乙}}', '补充说明'],
    sfld: '甲 与 乙',
    tags: [],
    clozeSlotOrds: [0, 1],
    scheduling: { ...NEW_SCHEDULING, due: 2 },
    revlog: [],
    media: [],
    ...over,
  }
}

test('组装：DDL 不含 sqlite_stat 内部统计表', async () => {
  const { calls, port } = fakePort()
  await buildApkg({ notes: [qaNote()], assets: [], degradedCount: 0, mediaRequestsCount: 0 }, { sqlite: port, nowMs: 1_700_000_000_000 })
  const ddl = calls.find((c) => c.sql.includes('CREATE TABLE col'))
  assert.ok(ddl, '应执行建表 DDL')
  assert.ok(!ddl.sql.includes('sqlite_stat'))
})

test('组装：col 行 tags 为 {}，models/decks/conf 可解析且 curModel 指向存在的模型', async () => {
  const { calls, port } = fakePort()
  await buildApkg(
    { notes: [qaNote(), clozeNote()], assets: [], degradedCount: 0, mediaRequestsCount: 0 },
    { sqlite: port, nowMs: 1_700_000_000_000 }
  )
  const colCall = calls.find((c) => c.sql.includes('INSERT INTO col'))
  assert.ok(colCall)
  const params = colCall.params
  assert.equal(params[12], '{}', 'col.tags 必须为 JSON {}')
  const conf = JSON.parse(String(params[8])) as { curModel: number }
  const models = JSON.parse(String(params[9])) as Record<string, { name: string; type: number; flds: { name: string }[]; tmpls: { qfmt: string; afmt: string }[] }>
  const decks = JSON.parse(String(params[10])) as Record<string, { id: number }>
  assert.ok(models[String(conf.curModel)], 'curModel 必须存在于 models')
  assert.ok(models[String(BASIC_MODEL_ID)])
  assert.ok(models[String(CLOZE_MODEL_ID)])
  assert.equal(decks[String(DECK_ID)].id, DECK_ID)

  const basic = models[String(BASIC_MODEL_ID)]
  assert.equal(basic.type, 0)
  assert.deepEqual(basic.flds.map((f) => f.name), ['Front', 'Back'])

  const cloze = models[String(CLOZE_MODEL_ID)]
  assert.equal(cloze.type, 1)
  assert.deepEqual(cloze.flds.map((f) => f.name), ['Text', 'Back Extra'])
  assert.equal(cloze.tmpls.length, 1, 'Cloze 仅一个模板')
  assert.equal(cloze.tmpls[0].qfmt, '{{cloze:Text}}')
  assert.ok(cloze.tmpls[0].afmt.includes('{{Back Extra}}'))
})

test('组装：notes 先于 cards 写入；new 态调度字段正确，due 按序位', async () => {
  const { calls, port } = fakePort()
  await buildApkg(
    { notes: [qaNote(), clozeNote()], assets: [], degradedCount: 0, mediaRequestsCount: 0 },
    { sqlite: port, nowMs: 1_700_000_000_000 }
  )
  const firstNote = calls.findIndex((c) => c.sql.includes('INSERT INTO notes'))
  const firstCard = calls.findIndex((c) => c.sql.includes('INSERT INTO cards'))
  assert.ok(firstNote >= 0)
  assert.ok(firstCard > firstNote, 'notes 必须先于 cards')

  const cardCalls = calls.filter((c) => c.sql.includes('INSERT INTO cards'))
  assert.equal(cardCalls.length, 3, 'qa 1 张 + cloze 2 槽 = 3 张卡')
  for (const call of cardCalls) {
    const p = call.params
    assert.equal(p[6], 0, 'type=0 new')
    assert.equal(p[7], 0, 'queue=0 new')
    assert.equal(p[9], 0, 'ivl=0')
    assert.equal(p[10], 2500, 'factor=2500')
    assert.equal(p[11], 0, 'reps=0')
    assert.equal(p[12], 0, 'lapses=0')
  }
  // due：第 1 条笔记（qa）=1，第 2 条笔记（cloze）两张卡 =2。
  assert.equal(cardCalls[0].params[8], 1)
  assert.equal(cardCalls[1].params[8], 2)
  assert.equal(cardCalls[2].params[8], 2)
})

test('组装：摘要计数准确，zip 含 collection.anki2 与 media 清单', async () => {
  const { port } = fakePort()
  const result = await buildApkg(
    { notes: [qaNote(), clozeNote()], assets: [], degradedCount: 0, mediaRequestsCount: 0 },
    { sqlite: port, nowMs: 1_700_000_000_000 }
  )
  assert.equal(result.summary.notesCount, 2)
  assert.equal(result.summary.cardsCount, 3)
  assert.equal(result.summary.mediaCount, 0)

  const buf = new Uint8Array(await result.blob.arrayBuffer())
  const zip = unzipSync(buf)
  assert.ok(zip['collection.anki2'])
  assert.ok(zip['media'])
  assert.equal(Buffer.from(zip['media']).toString('utf8'), '{}')
})
