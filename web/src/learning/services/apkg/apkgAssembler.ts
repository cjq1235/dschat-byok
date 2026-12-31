/**
 * apkg 组装层（spec §3.1 / 执行计划 §8 #1、#2、§12.1）。
 *
 * 接收注入的 `SqlitePort`（不 import sql.js 包）：建 `collection.anki2` → 写 col 行
 * （`tags='{}'`、Basic + 官方标准 Cloze 模型、`curModel` 指向存在的模型、默认牌组）→
 * 参数化插入 notes / cards / revlog → 导出字节 → 自写 `zipWriter` 打包
 * `collection.anki2` + `media` 清单 + 数字编号媒体条目。
 *
 * R5：四队列调度字段、revlog 行、真实 media 入包；媒体去重与 Blob 解析在 store 收口。
 */

import type { SqlitePort } from '../../ports/sqlitePort.js'
import { writeArchive } from '../../../services/chat/history/zipWriter.js'
import { csumOf, guidOf } from './apkgHash.js'
import { startOfLocalDay } from './apkgSchedule.js'
import type { ApkgNoteInput } from './apkgMapping.js'
import type { ApkgAsset } from './apkgMedia.js'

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
  /**
   * `col.crt` / review `due` 相对偏移共用的毫秒基准；缺省取 `startOfLocalDay(nowMs)`
   * （本地 0 点）。必须与 `mapCardsToApkg` 收到的 `crtMs` 同源（TD-034）。
   */
  crtMs?: number
}

export interface ApkgBuildSummary {
  notesCount: number
  cardsCount: number
  /** 实际入包的媒体资产数（去重后）。 */
  mediaCount: number
  /** 未能入包的媒体降级条数（坏 SVG / 失效图片）。 */
  degradedCount: number
  /** 规划出的媒体请求总条数（= 入包 + 降级）。 */
  mediaRequestsCount: number
}

export interface ApkgBuildInput {
  notes: readonly ApkgNoteInput[]
  /** 去重后实际打包的媒体资产（fileName 已规范化为 `media_<n>.<ext>`）。 */
  assets: readonly ApkgAsset[]
  degradedCount: number
  mediaRequestsCount: number
}

export interface ApkgBuildResult {
  blob: Blob
  summary: ApkgBuildSummary
}

/** 组装 .apkg（legacy1）。notes 顺序即 new 卡 due 序位；卡片数 = 各笔记槽位数之和。 */
export async function buildApkg(
  input: ApkgBuildInput,
  deps: ApkgAssembleDeps
): Promise<ApkgBuildResult> {
  const { notes, assets, degradedCount, mediaRequestsCount } = input
  const nowMs = deps.nowMs ?? Date.now()
  const nowSec = Math.floor(nowMs / 1000)
  // col.crt 对齐本地 0 点（官方 days_elapsed 按本地日期计天，0 点基准消除时刻边界误差）；
  // mod/scm/ls 仍写真实导出时刻秒。
  const crtMs = deps.crtMs ?? startOfLocalDay(nowMs)
  const crtSec = Math.floor(crtMs / 1000)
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
      localOffset: -new Date(crtMs).getTimezoneOffset(),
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
      [1, crtSec, nowSec, nowSec, 11, 0, 0, nowSec, JSON.stringify(conf), JSON.stringify(models), JSON.stringify(decks), JSON.stringify({ [DECK_ID]: DEFAULT_DCONF }), '{}']
    )

    // ID 种子：毫秒时间戳取模，保证单包内 note/card id 不冲突。
    const seed = nowMs % 1_000_000
    // revlog.id 主键 = 复习发生时刻 epoch ms（官方 RevlogEntry.id 语义）；
    // 同毫秒冲突时 +1ms 递增避让，保持同次复习顺序。
    const usedRevlogIds = new Set<number>()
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

      // 记录该笔记首卡 id（revlog cid 关联到首卡；同笔记多卡共享同一历史）。
      let firstCardId = 0
      const sched = note.scheduling
      note.clozeSlotOrds.forEach((ord, cardIndex) => {
        const cardId = seed + noteIndex * 1000 + cardIndex + 1
        if (cardIndex === 0) {
          firstCardId = cardId
        }
        cardCount += 1
        db.run(
          'INSERT INTO cards (id,nid,did,ord,mod,usn,type,queue,due,ivl,factor,reps,lapses,left,odue,odid,flags,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          [
            cardId,
            noteId,
            DECK_ID,
            ord,
            nowSec,
            0,
            sched.type,
            sched.queue,
            sched.due,
            sched.ivl,
            sched.factor,
            sched.reps,
            sched.lapses,
            sched.left,
            0,
            0,
            0,
            '',
          ]
        )
      })

      // revlog：每条 history 一行；cid 关联首卡，did=DECK_ID，usn=-1，time=0。
      note.revlog.forEach((entry, revIndex) => {
        const baseId =
          Number.isFinite(entry.at) && entry.at > 0 ? Math.round(entry.at) : nowMs + revIndex
        let revlogId = baseId
        while (usedRevlogIds.has(revlogId)) {
          revlogId += 1
        }
        usedRevlogIds.add(revlogId)
        db.run(
          'INSERT INTO revlog (id,cid,usn,ease,ivl,lastIvl,factor,time,type) VALUES (?,?,?,?,?,?,?,?,?)',
          [
            revlogId,
            firstCardId,
            -1,
            entry.ease,
            entry.ivl,
            entry.lastIvl,
            entry.factor,
            0,
            entry.type,
          ]
        )
      })
    })

    const bytes = db.export()
    const bytesBuffer = bytes.slice().buffer as ArrayBuffer
    const dbBlob = new Blob([bytesBuffer], { type: 'application/octet-stream' })

    // legacy1 media：manifest JSON 映射数字条目名 → 规范化文件名；条目本身以数字名存储。
    const manifest: Record<string, string> = {}
    const archiveEntries: { name: string; blob: Blob }[] = [
      { name: 'collection.anki2', blob: dbBlob },
    ]
    assets.forEach((asset, index) => {
      const entryName = String(index)
      manifest[entryName] = asset.fileName
      archiveEntries.push({ name: entryName, blob: asset.blob })
    })
    const mediaBlob = new Blob([JSON.stringify(manifest)], { type: 'application/json' })
    archiveEntries.push({ name: 'media', blob: mediaBlob })

    const blob = await writeArchive(archiveEntries)

    return {
      blob,
      summary: {
        notesCount: notes.length,
        cardsCount: cardCount,
        mediaCount: assets.length,
        degradedCount,
        mediaRequestsCount,
      },
    }
  } finally {
    db.close()
  }
}
