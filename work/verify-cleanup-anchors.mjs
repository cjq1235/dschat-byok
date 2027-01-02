/**
 * K2 Step 0 锚点自检脚本（cleanup 批次）。
 *
 * 用法：
 *   node work/verify-cleanup-anchors.mjs --phase=pre   # 持久 pre + pre-only
 *   node work/verify-cleanup-anchors.mjs --phase=post   # 持久 pre + post（跳过 pre-only）
 *   node work/verify-cleanup-anchors.mjs --phase=post --root <cleanupRoot>
 *
 * 零外部依赖（仅 node:fs / node:path / node:url），Node 22 直跑。
 *
 * 路径解析（resolveTarget，唯一规则）：
 *   - cleanupRoot 默认 process.cwd()，可用 --root 覆盖；workspaceRoot = 父目录。
 *   - 以 `chat-app/` 开头的相对路径解析到 workspaceRoot/chat-app/...（主 checkout docs 分支台账）。
 *   - 其余相对路径解析到 cleanupRoot/...。
 *
 * 阶段类别：
 *   persistentPre：基线已存在，pre / post 两阶段都复核；
 *   preOnly：基线已存在，但本轮 cleanup 会被新实现替换，仅 pre 阶段复核；
 *   post：本轮新增 / 变更符号 / 文案 / 规则，仅 post 阶段复核。
 *
 * 匹配方式：literal 走 content.includes(str)（不过正则）；regex 走 new RegExp(pattern, 'm')（必带 m 标志）。
 *
 * 范围豁免说明（TD-030 / TD-031）：
 *   附 A 中 learningGroupMachine.test.ts 的 candidate 排除用例、learningSrs.test.ts 的 easy 最小间隔
 *   用例属于旧债拍板后才做的 post 项，本轮禁区未授权，故不进入本轮 post 必检锚点；此处仅登记说明，
 *   不造对应 post 断言。同理附 A post 栏为「—」的行不造多余 post 断言。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function resolveTarget(relPath, cleanupRoot) {
  const workspaceRoot = path.dirname(path.resolve(cleanupRoot))
  if (relPath.startsWith('chat-app/')) {
    return path.join(workspaceRoot, relPath)
  }
  return path.join(cleanupRoot, relPath)
}

/** @type {Array<{file:string, kind:'persistentPre'|'preOnly'|'post', anchors:Array<{name:string,type:'literal'|'regex',value:string}>}>} */
const ANCHORS = [
  // ── MessageList ──────────────────────────────────────────────────────
  {
    file: 'web/src/components/messages/MessageList.tsx',
    kind: 'persistentPre',
    anchors: [
      { name: 'busy={streaming} 透传', type: 'literal', value: 'busy={streaming}' },
      { name: 'streaming={streaming && index === lastIndex} 透传', type: 'literal', value: 'streaming={streaming && index === lastIndex}' },
    ],
  },
  // ── AssistantMessage ─────────────────────────────────────────────────
  {
    file: 'web/src/components/messages/AssistantMessage.tsx',
    kind: 'persistentPre',
    anchors: [
      { name: 'onGenerateSvg', type: 'literal', value: 'onGenerateSvg' },
      { name: 'svgJobs.start', type: 'literal', value: 'svgJobs.start' },
      { name: 'SvgIllustrationEntryButton', type: 'literal', value: 'SvgIllustrationEntryButton' },
      { name: 'responseText', type: 'literal', value: 'responseText' },
      { name: 'busy prop 解构保留', type: 'regex', value: '^  busy,' },
    ],
  },
  {
    file: 'web/src/components/messages/AssistantMessage.tsx',
    kind: 'preOnly',
    anchors: [
      { name: '入口按钮旧 disabled={busy}', type: 'regex', value: '^\\s*<SvgIllustrationEntryButton disabled=\\{busy\\}' },
      { name: 'SvgIllustrationCard 旧 disabled={busy} 传参块', type: 'regex', value: '<SvgIllustrationCard[\\s\\S]{0,200}?disabled=\\{busy\\}' },
    ],
  },
  {
    file: 'web/src/components/messages/AssistantMessage.tsx',
    kind: 'post',
    anchors: [
      { name: 'useSvgJob 新调用点', type: 'literal', value: 'useSvgJob' },
      { name: 'canStartSvgJob 调用', type: 'literal', value: 'canStartSvgJob' },
      { name: 'svgEntryRule import', type: 'literal', value: 'svgEntryRule' },
    ],
  },
  // ── SvgIllustrationCard ───────────────────────────────────────────────
  {
    file: 'web/src/components/learning/SvgIllustrationCard.tsx',
    kind: 'persistentPre',
    anchors: [
      { name: 'resolveStatus', type: 'literal', value: 'resolveStatus' },
      { name: 'useSvgJob', type: 'literal', value: 'useSvgJob' },
      { name: 'startFresh', type: 'literal', value: 'startFresh' },
      { name: 'svgJobs.abort', type: 'literal', value: 'svgJobs.abort' },
    ],
  },
  {
    file: 'web/src/components/learning/SvgIllustrationCard.tsx',
    kind: 'post',
    anchors: [
      { name: 'canStartSvgJob 同源判定结果传入重生成/删除/重试按钮', type: 'literal', value: 'canStartSvgJob' },
    ],
  },
  // ── svgEntryRule（post 新增文件）─────────────────────────────────────
  {
    file: 'web/src/services/chat/svgEntryRule.ts',
    kind: 'post',
    anchors: [
      { name: '文件存在', type: 'literal', value: 'SvgJobStatus' },
      { name: '导出 inFlightSvgJob', type: 'literal', value: 'inFlightSvgJob' },
      { name: '导出 hasUsableSvgReply', type: 'literal', value: 'hasUsableSvgReply' },
      { name: '导出 canStartSvgJob', type: 'literal', value: 'canStartSvgJob' },
    ],
  },
  // ── svgJobStore / types ──────────────────────────────────────────────
  {
    file: 'web/src/services/chat/svgJobStore.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'const start', type: 'literal', value: 'const start' },
      { name: 'useSvgJob', type: 'literal', value: 'useSvgJob' },
      { name: 'jobs.delete', type: 'literal', value: 'jobs.delete' },
    ],
  },
  {
    file: 'web/src/services/chat/svgJobTypes.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'SvgJobStatus', type: 'literal', value: 'SvgJobStatus' },
      { name: 'SvgFailReason', type: 'literal', value: 'SvgFailReason' },
      { name: 'provider_error', type: 'literal', value: 'provider_error' },
    ],
  },
  {
    file: 'web/src/services/chat/types.ts',
    kind: 'persistentPre',
    anchors: [{ name: 'ReplyStatus', type: 'literal', value: 'ReplyStatus' }],
  },
  {
    file: 'web/src/services/chat/store.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'createReply', type: 'literal', value: 'createReply' },
      { name: 'continueReply', type: 'literal', value: 'continueReply' },
      { name: 'retryUpload', type: 'literal', value: 'retryUpload' },
      { name: 'settleInterrupted', type: 'literal', value: 'settleInterrupted' },
      { name: 'digestSettledReply', type: 'literal', value: 'digestSettledReply' },
    ],
  },
  {
    file: 'web/src/services/chat/reply.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'applyEvent', type: 'literal', value: 'applyEvent' },
      { name: 'settleReply', type: 'literal', value: 'settleReply' },
      { name: 'getReplyText', type: 'literal', value: 'getReplyText' },
      { name: 'isUsableReply', type: 'literal', value: 'isUsableReply' },
    ],
  },
  // ── 学习域服务（持久 pre）─────────────────────────────────────────────
  {
    file: 'web/src/learning/services/cardEligibility.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'eligibleForCard', type: 'literal', value: 'eligibleForCard' },
      { name: 'EligibilityInput', type: 'literal', value: 'EligibilityInput' },
    ],
  },
  {
    file: 'web/src/components/learning/CardsPanel.tsx',
    kind: 'persistentPre',
    anchors: [
      { name: 'useCardImages', type: 'literal', value: 'useCardImages' },
      { name: 'CardFace', type: 'literal', value: 'CardFace' },
      { name: 'cardImagePlaceholder', type: 'literal', value: 'cardImagePlaceholder' },
      { name: 'loadStoredFile', type: 'literal', value: 'loadStoredFile' },
    ],
  },
  {
    file: 'web/src/learning/storage/serviceRoot.ts',
    kind: 'persistentPre',
    anchors: [{ name: 'loadImageRef', type: 'literal', value: 'loadImageRef' }],
  },
  {
    file: 'web/src/components/learning/imageEntries.ts',
    kind: 'post',
    anchors: [
      { name: 'C4 生命周期协调器导出', type: 'literal', value: 'createImageEntryCycle' },
      { name: '协调器 active 防晚回写', type: 'literal', value: 'active' },
    ],
  },
  {
    file: 'web/src/learning/services/apkg/apkgMapping.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'mapCardsToApkg', type: 'literal', value: 'mapCardsToApkg' },
      { name: 'buildClozeText', type: 'literal', value: 'buildClozeText' },
      { name: 'stripHtml', type: 'literal', value: 'stripHtml' },
    ],
  },
  {
    file: 'web/src/learning/services/apkg/apkgMapping.ts',
    kind: 'post',
    anchors: [
      { name: 'escapeAnkiField 导出', type: 'literal', value: 'escapeAnkiField' },
      { name: 'front 转义落点', type: 'literal', value: 'escapeAnkiField' },
    ],
  },
  {
    file: 'web/src/learning/services/apkg/apkgSchedule.ts',
    kind: 'persistentPre',
    anchors: [{ name: 'mapCardScheduling', type: 'literal', value: 'mapCardScheduling' }],
  },
  {
    file: 'web/src/learning/services/groupMachine.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'activeCards', type: 'literal', value: 'activeCards' },
      { name: 'missingCardIds', type: 'literal', value: 'missingCardIds' },
      { name: 'evaluateRound', type: 'literal', value: 'evaluateRound' },
      { name: 'applyRoundResult', type: 'literal', value: 'applyRoundResult' },
    ],
  },
  {
    file: 'web/src/learning/services/srs.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'DAY', type: 'literal', value: 'DAY' },
      { name: 'WINDOW_MS', type: 'literal', value: 'WINDOW_MS' },
      { name: 'export function schedule', type: 'literal', value: 'export function schedule' },
    ],
  },
  {
    file: 'web/src/learning/services/cardService.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'hashContent', type: 'literal', value: 'hashContent' },
      { name: 'evaluateRound 调用', type: 'literal', value: 'evaluateRound' },
      { name: 'activeCards 调用', type: 'literal', value: 'activeCards' },
    ],
  },
  {
    file: 'web/src/learning/services/cardIdempotency.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'fnv1a32', type: 'literal', value: 'fnv1a32' },
      { name: 'normalizeFingerprintText', type: 'literal', value: 'normalizeFingerprintText' },
      { name: 'hashContent', type: 'literal', value: 'hashContent' },
    ],
  },
  {
    file: 'web/src/learning/ports/cardPort.ts',
    kind: 'persistentPre',
    anchors: [
      { name: 'CardStatus', type: 'literal', value: 'CardStatus' },
      { name: 'candidate', type: 'literal', value: 'candidate' },
    ],
  },
  {
    file: 'web/src/learning/services/svgPrompt.ts',
    kind: 'persistentPre',
    anchors: [{ name: 'buildSvgGeneratePrompt', type: 'literal', value: 'buildSvgGeneratePrompt' }],
  },
  {
    file: 'web/src/learning/services/cardPolicy.ts',
    kind: 'persistentPre',
    anchors: [{ name: 'candidate 策略位', type: 'literal', value: 'candidate' }],
  },
  // ── i18n 文件存在性 ───────────────────────────────────────────────────
  {
    file: 'web/src/i18n/zh.ts',
    kind: 'persistentPre',
    anchors: [{ name: '文件存在', type: 'literal', value: 'export const zh' }],
  },
  {
    file: 'web/src/i18n/en.ts',
    kind: 'persistentPre',
    anchors: [{ name: '文件存在', type: 'literal', value: 'export const en' }],
  },
  // ── .gitignore ────────────────────────────────────────────────────────
  {
    file: '.gitignore',
    kind: 'persistentPre',
    anchors: [{ name: '*.log 规则', type: 'regex', value: '^\\*\\.log$' }],
  },
  {
    file: '.gitignore',
    kind: 'preOnly',
    anchors: [{ name: '旧正向规则 work/apkg-probe/*.apkg', type: 'regex', value: '^work/apkg-probe/\\*\\.apkg$' }],
  },
  {
    file: '.gitignore',
    kind: 'post',
    anchors: [
      { name: '泛化 *.apkg', type: 'literal', value: '*.apkg' },
      { name: '泛化 *.apk', type: 'literal', value: '*.apk' },
      { name: '泛化 *.zip', type: 'literal', value: '*.zip' },
      { name: '否定行 !work/apkg-probe/*.apkg（位于泛化规则之后）', type: 'regex', value: '^!work/apkg-probe/\\*\\.apkg$' },
    ],
  },
  // ── 台账 / 文档（cleanupRoot 相对）─────────────────────────────────────
  {
    file: 'docs/handoff.md',
    kind: 'persistentPre',
    anchors: [{ name: 'R5 净重建包 sha256（R5 副本）', type: 'literal', value: '77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be' }],
  },
  {
    file: 'docs/review/r5-implementation-notes.md',
    kind: 'persistentPre',
    anchors: [{ name: '2,637,708', type: 'literal', value: '2,637,708' }],
  },
  {
    file: 'docs/tech-debt.md',
    kind: 'persistentPre',
    anchors: [
      { name: 'TD-030', type: 'literal', value: 'TD-030' },
      { name: 'TD-031', type: 'literal', value: 'TD-031' },
    ],
  },
  {
    file: 'docs/tech-debt.md',
    kind: 'post',
    anchors: [
      { name: 'backText 转义边界条目（随 C5）', type: 'literal', value: 'backText' },
      { name: 'front 指纹重复边界条目（随 D1）', type: 'literal', value: '指纹' },
    ],
  },
  {
    file: 'docs/2026-12-29-cards-export-svg-spec.md',
    kind: 'persistentPre',
    anchors: [
      { name: 'Spec 标题', type: 'literal', value: '# 学习域成卡与导出增强 Spec（2026-12-29）' },
      { name: '3.4 F4 小节', type: 'literal', value: '### 3.4 F4 SVG 生成与成卡' },
    ],
  },
  {
    file: 'docs/2026-12-29-cards-export-svg-spec.md',
    kind: 'post',
    anchors: [{ name: 'provider_error 表外码口径条目', type: 'literal', value: 'provider_error' }],
  },
  // ── 主 checkout 台账（chat-app/ 前缀）─────────────────────────────────
  {
    file: 'chat-app/docs/handoff.md',
    kind: 'persistentPre',
    anchors: [{ name: 'Android 静态 / assemble / lint 现有表行', type: 'literal', value: 'Android 静态 / assemble / lint' }],
  },
  {
    file: 'chat-app/docs/handoff.md',
    kind: 'post',
    anchors: [
      { name: 'R5 净重建包 size/sha256 补登', type: 'literal', value: '77c66d531aa851bacd7d62e45dcea2156782804560c19263d3b3993d606789be' },
      { name: 'provider_error 口径条目', type: 'literal', value: 'provider_error' },
    ],
  },
  // ── r4-real-model.mjs ─────────────────────────────────────────────────
  {
    file: 'work/r4-real-model.mjs',
    kind: 'preOnly',
    anchors: [{ name: '单文件 summary.json 写目标', type: 'literal', value: 'summary.json' }],
  },
  {
    file: 'work/r4-real-model.mjs',
    kind: 'post',
    anchors: [{ name: 'summary-round{n}.json 按轮落盘', type: 'literal', value: 'summary-round' }],
  },
  // ── K2 脚本自身 ───────────────────────────────────────────────────────
  {
    file: 'work/verify-cleanup-anchors.mjs',
    kind: 'post',
    anchors: [
      { name: '文件存在', type: 'literal', value: 'verify-cleanup-anchors' },
      { name: '--phase=pre CLI', type: 'literal', value: '--phase=pre' },
      { name: '--phase=post CLI', type: 'literal', value: '--phase=post' },
    ],
  },
  // ── AGENTS.md ────────────────────────────────────────────────────────
  {
    file: 'AGENTS.md',
    kind: 'preOnly',
    anchors: [{ name: '旧句「Web 单测当前 260 项」', type: 'literal', value: 'Web 单测当前 260 项' }],
  },
  {
    file: 'AGENTS.md',
    kind: 'post',
    anchors: [{ name: '新句「Web 单测数量以当次」', type: 'literal', value: 'Web 单测数量以当次' }],
  },
  // ── 既有测试文件存在性（持久 pre）──────────────────────────────────────
  {
    file: 'web/test/learningCardImages.test.ts',
    kind: 'persistentPre',
    anchors: [{ name: '文件存在', type: 'literal', value: "import test from 'node:test'" }],
  },
  {
    file: 'web/test/learningApkgMapping.test.ts',
    kind: 'persistentPre',
    anchors: [{ name: '文件存在', type: 'literal', value: "import test from 'node:test'" }],
  },
  {
    file: 'web/test/learningGroupMachine.test.ts',
    kind: 'persistentPre',
    anchors: [{ name: '文件存在（TD-030 post 用例本轮豁免）', type: 'literal', value: "import test from 'node:test'" }],
  },
  {
    file: 'web/test/learningSrs.test.ts',
    kind: 'persistentPre',
    anchors: [{ name: '文件存在（TD-031 post 用例本轮豁免）', type: 'literal', value: "import test from 'node:test'" }],
  },
  {
    file: 'web/test/svgEntryRule.test.ts',
    kind: 'post',
    anchors: [{ name: '文件存在；C1.7 矩阵全用例', type: 'literal', value: "import test from 'node:test'" }],
  },
]

function parseArgs(argv) {
  const opts = { phase: null, root: null }
  for (const arg of argv) {
    if (arg.startsWith('--phase=')) opts.phase = arg.slice('--phase='.length)
    else if (arg.startsWith('--root=')) opts.root = arg.slice('--root='.length)
    else if (arg === '--phase') opts.phase = 'pre'
  }
  return opts
}

function matchAnchor(anchor, content) {
  if (anchor.type === 'regex') {
    return new RegExp(anchor.value, 'm').test(content)
  }
  return content.includes(anchor.value)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.phase !== 'pre' && opts.phase !== 'post') {
    console.error('用法: node work/verify-cleanup-anchors.mjs --phase=pre|post [--root <dir>]')
    process.exit(2)
  }
  const cleanupRoot = path.resolve(opts.root ?? process.cwd())

  const activeKinds = opts.phase === 'pre' ? ['persistentPre', 'preOnly'] : ['persistentPre', 'post']
  const failures = []
  const counts = { persistentPre: 0, preOnly: 0, post: 0 }
  const total = { checked: 0, hit: 0 }

  for (const entry of ANCHORS) {
    if (!activeKinds.includes(entry.kind)) continue
    const target = resolveTarget(entry.file, cleanupRoot)
    let content = ''
    if (!fs.existsSync(target)) {
      failures.push({ file: entry.file, target, anchor: '<文件不存在>', reason: '文件不存在' })
      for (const anchor of entry.anchors) failures.push({ file: entry.file, target, anchor: anchor.name, reason: '文件不存在' })
      continue
    }
    content = fs.readFileSync(target, 'utf8')
    for (const anchor of entry.anchors) {
      total.checked += 1
      counts[entry.kind] += 1
      if (matchAnchor(anchor, content)) {
        total.hit += 1
      } else {
        failures.push({ file: entry.file, target, anchor: anchor.name, reason: anchor.type === 'regex' ? `regex 未命中: ${anchor.value}` : `literal 未命中: ${anchor.value}` })
      }
    }
  }

  if (failures.length > 0) {
    console.error(`[verify-cleanup-anchors] phase=${opts.phase} 未通过，缺失 ${failures.length} 条：`)
    for (const f of failures) {
      console.error(`  - ${f.file} :: ${f.anchor} (${f.target}) :: ${f.reason}`)
    }
    process.exit(1)
  }

  console.log(`[verify-cleanup-anchors] phase=${opts.phase} OK`)
  console.log(`  persistentPre 命中 ${counts.persistentPre}；preOnly 命中 ${counts.preOnly}；post 命中 ${counts.post}`)
  console.log(`  总锚点 ${total.checked}，命中 ${total.hit}`)
  process.exit(0)
}

main()
