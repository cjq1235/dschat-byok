/**
 * apkg 组装层（spec §3.1 / 执行计划 §6 #4、§12.1）。
 *
 * 接收注入的 `SqlitePort`（不 import sql.js 包）：建 `collection.anki2` → 写 col 行
 * （`tags='{}'`、Basic + 官方标准 Cloze 模型、`curModel` 指向存在的模型、默认牌组）→
 * 参数化插入 notes / cards → 导出字节 → 自写 `zipWriter` 打包 `collection.anki2` + `media={}`。
 *
 * R3 只写 new 态：`type=0, queue=0, ivl=0, factor=2500, reps=0, lapses=0`，
 * `due`=笔记创建时序位（1..N）。调度分形、revlog、media 通道留 R5。
 */

import type { SqlitePort } from '../../ports/sqlitePort.js'
import { writeArchive } from '../../../services/chat/history/zipWriter.js'
import { csumOf, guidOf } from './apkgHash.js'
import type { ApkgNoteInput } from './apkgMapping.js'

/** 默认牌组 id（与 col.decks / dconf 一致）。 */
export const DECK_ID = 1
/** 固定模型 id（单包内唯一；写进 col.models，curModel 指向其一）。 */
export const BASIC_MODEL_ID = 1634423632009
export const CLOZE_MODEL_ID = 1634423632010

const LATEX_PRE =
  '\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n'
const LATEX_POST = '\\end{document}'
const CARD_CSS =
  '.card {\n  font-family: arial;\n  font-size: 20px;\n  text-align: center;\n  color: black;\n  background-color: white;\n}\n'

/** legacy1 `collection.anki2` DDL；已剔除 sqlite_stat1/stat4 内部统计表（spec §3.1）。 */
const DDL = `
CREATE TABLE col (
  id integer PRIMARY KEY,
  crt integer NOT NULL,
  mod integer NOT NULL,
  scm integer NOT NULL,
  ver integer NOT NULL,
  dty integer NOT NULL,
  usn integer NOT NULL,
  ls integer NOT NULL,
  conf text NOT NULL,
  models text NOT NULL,
  decks text NOT NULL,
  dconf text NOT NULL,
  tags text NOT NULL
);
CREATE TABLE notes (
  id integer PRIMARY KEY,
  guid text NOT NULL,
  mid integer NOT NULL,
  mod integer NOT NULL,
  usn integer NOT NULL,
  tags text NOT NULL,
  flds text NOT NULL,
  sfld integer NOT NULL,
  csum integer NOT NULL,
  flags integer NOT NULL,
  data text NOT NULL
);
CREATE TABLE cards (
  id integer PRIMARY KEY,
  nid integer NOT NULL,
  did integer NOT NULL,
  ord integer NOT NULL,
  mod integer NOT NULL,
  usn integer NOT NULL,
  type integer NOT NULL,
  queue integer NOT NULL,
  due integer NOT NULL,
  ivl integer NOT NULL,
  factor integer NOT NULL,
  reps integer NOT NULL,
  lapses integer NOT NULL,
  left integer NOT NULL,
  odue integer NOT NULL,
  odid integer NOT NULL,
  flags integer NOT NULL,
  data text NOT NULL
);
CREATE TABLE revlog (
  id integer PRIMARY KEY,
  cid integer NOT NULL,
  usn integer NOT NULL,
  ease integer NOT NULL,
  ivl integer NOT NULL,
  lastIvl integer NOT NULL,
  factor integer NOT NULL,
  time integer NOT NULL,
  type integer NOT NULL
);
CREATE TABLE graves (
  usn integer NOT NULL,
  oid integer NOT NULL,
  type integer NOT NULL
);
CREATE INDEX ix_notes_usn ON notes (usn);
CREATE INDEX ix_cards_usn ON cards (usn);
CREATE INDEX ix_revlog_usn ON revlog (usn);
CREATE INDEX ix_cards_nid ON cards (nid);
CREATE INDEX ix_cards_sched ON cards (did, queue, due);
CREATE INDEX ix_revlog_cid ON revlog (cid);
CREATE INDEX ix_notes_csum ON notes (csum);
`

function basicModel(): Record<string, unknown> {
  return {
    id: BASIC_MODEL_ID,
    name: 'Basic',
    type: 0,
    mod: 0,
    usn: 0,
    sortf: 0,
    did: DECK_ID,
    tmpls: [
      {
        name: 'Card 1',
        ord: 0,
        qfmt: '{{Front}}',
        afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}',
        bqfmt: '',
        bafmt: '',
        did: null,
        bfont: '',
        bsize: 0,
      },
    ],
    flds: [
      { name: 'Front', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20 },
      { name: 'Back', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20 },
    ],
    css: CARD_CSS,
    latexPre: LATEX_PRE,
    latexPost: LATEX_POST,
    latexsvg: false,
    req: [[0, 'any', [0]]],
  }
}

function clozeModel(): Record<string, unknown> {
  return {
    id: CLOZE_MODEL_ID,
    name: 'Cloze',
    type: 1,
    mod: 0,
    usn: 0,
    sortf: 0,
    did: DECK_ID,
    tmpls: [
      {
        name: 'Cloze',
        ord: 0,
        qfmt: '{{cloze:Text}}',
        afmt: '{{cloze:Text}}<br>\n{{Back Extra}}',
        bqfmt: '',
        bafmt: '',
        did: null,
        bfont: '',
        bsize: 0,
      },
    ],
    flds: [
      { name: 'Text', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20 },
      { name: 'Back Extra', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20 },
    ],
    css: CARD_CSS,
    latexPre: LATEX_PRE,
    latexPost: LATEX_POST,
    latexsvg: false,
    req: [[0, 'none', []]],
  }
}

const DEFAULT_DCONF = {
  id: DECK_ID,
  mod: 0,
  name: 'Default',
  usn: 0,
  maxTaken: 60,
  autoplay: true,
  timer: 0,
  replayq: true,
  new: { bury: false, delays: [1.0, 10.0], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 },
  rev: { bury: false, ease4: 1.3, ivlFct: 1.0, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
  lapse: { delays: [10.0], leechAction: 1, leechFails: 8, minInt: 1, mult: 0.0 },
  dyn: false,
  newMix: 0,
  newPerDayMinimum: 0,
  interdayLearningMix: 0,
  reviewOrder: 0,
}

export interface ApkgAssembleDeps {
  sqlite: SqlitePort
  /** 导出时刻（ms）；缺省取 Date.now()。 */
  nowMs?: number
}

export interface ApkgBuildSummary {
  notesCount: number
  cardsCount: number
  skippedMediaCount: number
}

export interface ApkgBuildResult {
  blob: Blob
  summary: ApkgBuildSummary
}

/** 组装 .apkg（legacy1）。notes 顺序即 due 序位；卡片数 = 各笔记槽位数之和。 */
export async function buildApkg(
  notes: readonly ApkgNoteInput[],
  skippedMediaCount: number,
  deps: ApkgAssembleDeps
): Promise<ApkgBuildResult> {
  const nowMs = deps.nowMs ?? Date.now()
  const nowSec = Math.floor(nowMs / 1000)
  const db = await deps.sqlite.init()

  let cardCount = 0
  try {
    db.exec(DDL)
    db.run('DELETE FROM notes')
    db.run('DELETE FROM cards')
    db.run('DELETE FROM revlog')
    db.run('DELETE FROM graves')

    const models = { [BASIC_MODEL_ID]: basicModel(), [CLOZE_MODEL_ID]: clozeModel() }
    const decks = {
      [DECK_ID]: {
        id: DECK_ID,
        mod: nowSec,
        name: 'DeepChat',
        usn: 0,
        lrnToday: [0, 0],
        revToday: [0, 0],
        newToday: [0, 0],
        timeToday: [0, 0],
        collapsed: false,
        browserCollapsed: false,
        desc: '',
        dyn: 0,
        conf: DECK_ID,
        extendNew: 0,
        extendRev: 0,
      },
    }
    const conf = {
      collapseTime: 1200,
      curModel: BASIC_MODEL_ID,
      schedVer: 1,
      sortType: 'noteFld',
      sortBackwards: false,
      localOffset: -480,
      addToCur: true,
      nextPos: notes.length + 1,
      curDeck: DECK_ID,
      dayLearnFirst: false,
      dueCounts: true,
      activeDecks: [DECK_ID],
      estTimes: true,
      timeLim: 0,
      newSpread: 0,
    }

    db.run(
      'INSERT INTO col (id,crt,mod,scm,ver,dty,usn,ls,conf,models,decks,dconf,tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [1, nowSec, nowSec, nowSec, 11, 0, 0, nowSec, JSON.stringify(conf), JSON.stringify(models), JSON.stringify(decks), JSON.stringify({ [DECK_ID]: DEFAULT_DCONF }), '{}']
    )

    // ID 种子：毫秒时间戳取模，保证单包内 note/card id 不冲突。
    const seed = nowMs % 1_000_000
    notes.forEach((note, noteIndex) => {
      const noteId = seed + noteIndex * 1000 + 1
      const mid = note.modelKind === 'cloze' ? CLOZE_MODEL_ID : BASIC_MODEL_ID
      const flds = note.fields.join('\x1f')
      const tags = note.tags.join(' ')
      db.run(
        'INSERT INTO notes (id,guid,mid,mod,usn,tags,flds,sfld,csum,flags,data) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [
          noteId,
          guidOf(flds, noteIndex),
          mid,
          nowSec,
          0,
          tags,
          flds,
          note.sfld,
          csumOf(note.sfld),
          0,
          '',
        ]
      )
      // R3 new 态：每个 cloze 槽位一张卡；qa/diagram 一张 ord=0。
      note.clozeSlotOrds.forEach((ord, cardIndex) => {
        const cardId = seed + noteIndex * 1000 + cardIndex + 1
        cardCount += 1
        db.run(
          'INSERT INTO cards (id,nid,did,ord,mod,usn,type,queue,due,ivl,factor,reps,lapses,left,odue,odid,flags,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          [cardId, noteId, DECK_ID, ord, nowSec, 0, 0, 0, noteIndex + 1, 0, 2500, 0, 0, 0, 0, 0, 0, '']
        )
      })
    })

    const bytes = db.export()
    const bytesBuffer = bytes.slice().buffer as ArrayBuffer
    const dbBlob = new Blob([bytesBuffer], { type: 'application/octet-stream' })
    const mediaBlob = new Blob([JSON.stringify({})], { type: 'application/json' })
    const blob = await writeArchive([
      { name: 'collection.anki2', blob: dbBlob },
      { name: 'media', blob: mediaBlob },
    ])

    return {
      blob,
      summary: { notesCount: notes.length, cardsCount: cardCount, skippedMediaCount },
    }
  } finally {
    db.close()
  }
}
