import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 依赖方向结构测试（对照 docs/reference/harness-engineering-review.md §2.1）。
 * 纯静态扫描源码 import 边，把分层约定（docs/architecture.md §2）固化成机械门禁；不引入 jsdom / 新测试框架。
 * 断言：协议层不反向依赖领域/展示层，展示层不直连协议层，指定纯函数模块不得出现
 * document / window / localStorage / sessionStorage / fetch / navigator 直连。
 * 已知边界：运行时拼接的模块名无法静态解析（TD-016）；修复按端口/适配层收口，不删有效断言。
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.join(here, '..', 'src')

interface Edge {
  from: string
  spec: string
  to: string
  /** `import type` / `export type` 纯类型边：无运行时耦合，学习规则层断言豁免（D3）。 */
  typeOnly: boolean
}

const rel = (full: string): string => path.relative(srcRoot, full).split(path.sep).join('/')

const walkFiles = (dir: string, acc: string[] = []): string[] => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, acc)
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full)
    }
  }
  return acc
}

const allFiles = walkFiles(srcRoot)

test('扫描集非空：源码目录变动后结构测试不空转绿灯', () => {
  assert.ok(allFiles.length > 0, `未扫描到任何 src 下 .ts/.tsx 文件，目录结构可能已变动，请核对扫描根 ${srcRoot}`)
})

test('import 边扫描非空：edgesOf 捕获组索引漂移自检', () => {
  // 若 importSpecRe 捕获组与 edgesOf 取值索引错位（历史事故：match[2] 取成 import 子句），
  // 全部静态边会被静默丢弃、分层门禁假绿；这里对全树边数与一条已知 type-only 边双重自证。
  const totalEdges = allFiles.reduce((sum, file) => sum + edgesOf(file).length, 0)
  assert.ok(totalEdges > 0, '全树未扫描到任何相对 import 边，edgesOf 取值索引疑似漂移，请核对 importSpecRe 捕获组')
  const policyEdges = edgesOf(path.join(srcRoot, 'learning/services/policySettings.ts'))
  assert.ok(
    policyEdges.some((edge) => edge.to === 'services/storage/ports.js' && edge.typeOnly),
    'policySettings.ts 的 KvPort type-only 边未被捕获，edgesOf typeOnly 标记疑似失效'
  )
})

const importSpecRe = /(?:import|export)\s(type\s)?([\s\S]*?)\sfrom\s['"]([^'"]+)['"]/g
const dynamicImportRe = /\b(?:import|require)\(\s*['"]([^'"]+)['"]\s*\)/g

function edgesOf(file: string): Edge[] {
  const code = fs.readFileSync(file, 'utf8')
  const edges: Edge[] = []
  const pushRelative = (spec: string, typeOnly: boolean) => {
    if (!spec.startsWith('.')) {
      return
    }
    const toFull = path.resolve(path.dirname(file), spec)
    edges.push({ from: rel(file), spec, to: rel(toFull), typeOnly })
  }
  importSpecRe.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = importSpecRe.exec(code)) !== null) {
    // 捕获组：1 = type 修饰、2 = import 子句、3 = 模块路径；索引漂移会让 edges 静默为空（假绿），
    // 下方「import 边扫描非空」断言专门防此类回归。
    pushRelative(match[3], Boolean(match[1]))
  }
  dynamicImportRe.lastIndex = 0
  while ((match = dynamicImportRe.exec(code)) !== null) {
    pushRelative(match[1], false)
  }
  return edges
}

/** 分层归属（与 docs/architecture.md §2 分层表一致）。 */
const layerOf = (relPath: string): 'api' | 'presentation' | 'adapter' | 'domain' | 'shared' => {
  if (relPath.startsWith('services/api/')) {
    return 'api'
  }
  if (relPath.startsWith('components/') || relPath.startsWith('app/')) {
    return 'presentation'
  }
  if (
    relPath.startsWith('services/adapters/') ||
    relPath.startsWith('services/storage/') ||
    relPath.startsWith('services/speech/') ||
    relPath.startsWith('learning/storage/')
  ) {
    return 'adapter'
  }
  if (relPath.startsWith('services/') || relPath.startsWith('learning/services/')) {
    return 'domain'
  }
  return 'shared'
}

test('协议层 services/api/** 不反向依赖领域层 / 展示层 / 入口', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    if (layerOf(rel(file)) !== 'api') {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (/^(services\/chat\/|components\/|app\/)/.test(edge.to)) {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：协议层不得反向依赖领域/展示/入口；出站请求只能经领域编排调用协议层`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('展示层 components/** app/** 不直连协议层 services/api/**', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    if (!/^(components\/|app\/)/.test(rel(file))) {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (/^services\/api\//.test(edge.to)) {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：展示层不得直连协议层；请经领域编排 / 适配层（如 speech/asr、speech/tts、settings/apiKey、attachments）`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('Provider 域层不反向依赖展示层 / 入口，纯协议编排收口在 providers', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    if (!rel(file).startsWith('services/providers/')) {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (/^(components\/|app\/)/.test(edge.to)) {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：Provider 域层不得依赖展示层/入口`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('学习域规则层不反向依赖展示层 / 协议层 / 存储适配', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    if (!rel(file).startsWith('learning/services/')) {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (edge.typeOnly) {
        continue
      }
      if (
        /^(components\/|app\/|services\/api\/|services\/providers\/|services\/settings[./]|services\/storage\/|learning\/storage\/)/.test(
          edge.to
        )
      ) {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：学习规则层不得依赖展示/协议/Provider/设置/存储适配`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('学习域不反向依赖聊天域 services/chat/**', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    if (!rel(file).startsWith('learning/')) {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (/^services\/chat\//.test(edge.to)) {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：学习域不得反向依赖聊天域；共享设施请下沉 utils/ 或 services/storage/，方向仅允许 chat → learning`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('展示层不直连学习存储适配层（组合根 serviceRoot 除外）', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    const relPath = rel(file)
    if (!/^(components\/|app\/)/.test(relPath)) {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (/^learning\/storage\//.test(edge.to) && edge.to !== 'learning/storage/serviceRoot.js') {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：展示层不得直连学习存储适配；请经组合根 serviceRoot.js 或状态仓库`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('学习域端口 / 协议类型层不依赖规则实现、存储适配与展示层', () => {
  const violations: string[] = []
  for (const file of allFiles) {
    const relPath = rel(file)
    if (!relPath.startsWith('learning/ports/') && !relPath.startsWith('learning/protocol/')) {
      continue
    }
    for (const edge of edgesOf(file)) {
      if (/^(learning\/services\/|learning\/storage\/|components\/|app\/)/.test(edge.to)) {
        violations.push(
          `${edge.from} -> ${edge.spec}（${edge.to}）：端口/协议层不得依赖实现`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})

/**
 * 副作用模块（store、backup、db、import/export archive、recorder、readAloud、localKv、
 * indexedDbSession、adapters、clipboard、resizeUploadImage 等）不在此清单内。
 */
const PURE_MODULES = [
  'services/chat/reply.ts',
  'services/chat/branches.ts',
  'services/chat/describe.ts',
  'services/chat/drafts.ts',
  'services/chat/latestReminder.ts',
  'services/chat/sessionGroups.ts',
  'learning/services/svgPrompt.ts',
  'services/chat/view.ts',
  'services/chat/history/format.ts',
  'services/chat/history/paths.ts',
  'services/chat/history/schema.ts',
  'services/chat/history/toArchive.ts',
  'services/chat/history/toLocal.ts',
  'services/api/parseEvent.ts',
  'services/api/errors.ts',
  'services/api/sse.ts',
  'services/providers/config.ts',
  'services/providers/openaiCodec.ts',
  'services/location.ts',
  'services/locationData.ts',
  'services/uploadExts.ts',
  'utils/abort.ts',
  'utils/format.ts',
  'utils/id.ts',
  'utils/url.ts',
  'utils/zipReader.ts',
  'utils/zipWriter.ts',
  'utils/blobPredicate.ts',
  'components/learning/imageEntries.ts',
  // 学习域规则层（纯函数，不碰 DOM / 网络 / 存储）；learning/storage 为适配层，不在此清单。
  'learning/services/srs.ts',
  'learning/services/blocks.ts',
  'learning/services/visualRegistry.ts',
  'learning/services/cardPolicy.ts',
  'learning/services/cardEligibility.ts',
  'learning/services/cardRound.ts',
  'learning/services/cardIdempotency.ts',
  'learning/services/backgroundFill.ts',
  'learning/services/groupMachine.ts',
  'learning/services/exportCards.ts',
  'learning/services/archiveMapping.ts',
  'learning/services/svgSanitize.ts',
  'learning/services/apkg/apkgBackSanitize.ts',
  'learning/services/sessionCardingTranscript.ts',
  'learning/services/sessionCardingRecall.ts',
  'learning/services/sessionCardingParse.ts',
  'learning/services/sessionCardingOps.ts',
  'learning/services/sessionCardingTypes.ts',
  'learning/services/sessionCardingCandidates.ts',
  'learning/services/sessionCardingRevision.ts',
  'learning/services/sessionCardingPrompt.ts',
  'learning/services/sessionCardingConfirm.ts',
  'learning/services/workspaceQa.ts',
  'learning/ports/cardPort.ts',
  'learning/protocol/diagramBlock.ts',
]

const FORBIDDEN_GLOBALS = ['document', 'window', 'localStorage', 'sessionStorage', 'fetch', 'navigator'] as const

/** 去掉字符串字面量与注释后再判定，避免把类型字面量 'document'、注释里的 window.open 误判为副作用。 */
function stripNoise(code: string): string {
  return code
    .replace(/'[^'\n]*'/g, ' ')
    .replace(/"[^"\n]*"/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
}

test('纯函数模块不直连 DOM / 网络 / 存储 / 导航副作用全局', () => {
  const violations: string[] = []
  for (const relPath of PURE_MODULES) {
    const full = path.join(srcRoot, relPath)
    if (!fs.existsSync(full)) {
      violations.push(`${relPath}：清单中的纯函数模块不存在，请核对清单是否过期`)
      continue
    }
    const code = stripNoise(fs.readFileSync(full, 'utf8'))
    for (const name of FORBIDDEN_GLOBALS) {
      const identifier = new RegExp(`\\b${name}\\b`)
      if (identifier.test(code)) {
        violations.push(
          `${relPath}：出现禁用副作用全局 \`${name}\`；纯函数模块不得直连，如需副作用请移到适配层或展示层`
        )
      }
    }
  }
  assert.deepEqual(violations, [])
})
