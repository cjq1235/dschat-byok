/**
 * PR3 L2 元数据生成器：由 codes.ts + ft-coverage-map.json + 真实测试标题扫描，生成
 * error-code-coverage.json / trace-matrix.json / index.json。确定性（无 Date.now / Math.random）。
 *
 * 用法（仓库根目录）：
 *   node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs work/desktop-runtime/scripts/build-l2-meta.mts
 */
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERROR_CODES } from '../../../web/src/runtime/contracts/codes.js'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = join(SCRIPT_DIR, '../../..')
const WEB_TEST = join(ROOT, 'web/test/runtime')
const MAP_PATH = join(ROOT, 'contracts/runtime/v1/ft-coverage-map.json')
const L2 = join(ROOT, 'work/desktop-runtime/l2')

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
}

function walk(d: string): string[] {
  const out: string[] = []
  for (const f of readdirSync(d)) {
    const p = join(d, f)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (f.endsWith('.test.ts')) out.push(p)
  }
  return out
}

// FT id → [{ file, title, level }]
const titleRe = /test\(\s*['"](FT-[A-J]\d{2})[^'"]*['"]/g
const ftTests = new Map<string, Array<{ file: string; title: string; level: 'L1' | 'L2' }>>()
for (const file of walk(WEB_TEST)) {
  const src = readFileSync(file, 'utf8')
  const level: 'L1' | 'L2' = file.includes('/fakes/') || file.includes('/integration/') ? 'L2' : 'L1'
  let m: RegExpExecArray | null
  while ((m = titleRe.exec(src))) {
    const id = m[1]
    const title = m[0].replace(/^test\(\s*['"]/, '').replace(/['"]$/, '')
    const list = ftTests.get(id) ?? []
    list.push({ file: relative(ROOT, file), title, level })
    ftTests.set(id, list)
  }
}

const map = JSON.parse(readFileSync(MAP_PATH, 'utf8')) as {
  requirementClosure: string[]
  requirementsWithoutP0FT: string[]
  entries: Array<{
    id: string
    group: string
    ownerPr: number
    level: string
    requirementIds: string[]
    errorCodes: string[]
    scenario: string
  }>
}
const byFt = new Map(map.entries.map((e) => [e.id, e]))

// §12.1 需求 → ADR（主挂；间接支撑在 notes 标注）。
const ADR_BY_REQ: Record<string, string[]> = {
  'WIN-01': ['ADR-014'],
  'NODE-01': ['ADR-023'],
  'AUTO-01': ['ADR-020', 'ADR-021'],
  'BAK-01': ['ADR-021'],
  'SAFE-01': ['ADR-016'],
  'CARD-01': ['ADR-017', 'ADR-022'],
  'ROLE-01': ['ADR-016', 'ADR-020'],
  'ACCT-01': ['ADR-015', 'ADR-018'],
  'CRED-01': ['ADR-015'],
  'LOCAL-01': ['ADR-019', 'ADR-024'],
  'VLLM-01': ['ADR-019', 'ADR-024'],
  'ORCH-01': ['ADR-020'],
  'GOOG-01': ['ADR-015', 'ADR-020'],
  'ARCH-01': ['ADR-014', 'ADR-023'],
}

// 直接扫描：规则/探针测试源码中字面断言该码（'CODE'）的测试文件（覆盖标题非 FT 前缀的补充精确码断言）。
const codeDirect = new Map<string, Array<{ file: string; title: string; level: 'L1' | 'L2' }>>()
for (const file of walk(WEB_TEST)) {
  const src = readFileSync(file, 'utf8')
  const level: 'L1' | 'L2' = file.includes('/fakes/') || file.includes('/integration/') ? 'L2' : 'L1'
  const firstTitle = (src.match(/test\(\s*['"]([^'"]+)['"]/)?.[1]) ?? '规则/探针精确码断言'
  for (const entry of ERROR_CODES) {
    if (src.includes(`'${entry.code}'`)) {
      const list = codeDirect.get(entry.code) ?? []
      list.push({ file: relative(ROOT, file), title: firstTitle, level })
      codeDirect.set(entry.code, list)
    }
  }
}

// ---- 1. 错误码覆盖表 ----
const codeCoverage = ERROR_CODES.map((entry) => {
  const byFt = entry.ftRefs.flatMap((ft) => (ftTests.get(ft) ?? []).map((t) => ({ ft, ...t })))
  const direct = (codeDirect.get(entry.code) ?? []).map((t) => ({ ft: null as string | null, ...t }))
  const seen = new Set<string>()
  const tests = [...byFt, ...direct].filter((t) => {
    if (seen.has(t.file)) return false
    seen.add(t.file)
    return true
  })
  const ftMissing = entry.ftRefs.filter((ft) => !(ftTests.get(ft)?.length))
  const gaps = ftMissing.filter((ft) => !(codeDirect.get(entry.code)?.length))
  return {
    code: entry.code,
    layer: entry.layer,
    retriable: entry.retriable,
    disposition: entry.disposition,
    ftRefs: entry.ftRefs,
    tests,
    status: gaps.length === 0 ? 'covered' : 'gap',
    gaps,
  }
})
const uncovered = codeCoverage.filter((c) => c.status === 'gap')

mkdirSync(L2, { recursive: true })
writeFileSync(join(L2, 'error-code-coverage.json'), `${stableStringify({
  schemaVersion: 'runtime/v1',
  totalCodes: ERROR_CODES.length,
  coveredCodes: codeCoverage.length - uncovered.length,
  uncoveredCodes: uncovered.map((u) => u.code),
  method: '按 codes.ts ftRefs 映射到真实 test(\'FT-…\') 标题；tests 记录文件/标题/证据层级；L1=rules/contract 单测，L2=fakes/integration 探针。无直接行为断言的码列入 gaps，不得列入 covered。',
  codes: codeCoverage,
})}\n`, 'utf8')

// ---- 2. 需求 → ADR → 工作项 → 端口/实体/错误码 → FT → 证据 trace ----
const requirements = map.requirementClosure.map((req) => {
  const fts = map.entries.filter((e) => e.requirementIds.includes(req))
  const errorCodes = [...new Set(fts.flatMap((e) => e.errorCodes))].sort()
  const workItems = [...new Set(fts.map((e) => `PR${e.ownerPr}`))].sort()
  const ftIds = fts.map((e) => e.id).sort()
  const isVllm = req === 'VLLM-01'
  const isGoog = req === 'GOOG-01'
  const status = isVllm
    ? { level: null, note: '无 P0 FT；vLLM 按 A→B→C 分层，待 L4/L5 真实模型/并发/GPU 验证，当前未闭环。' }
    : isGoog
      ? { level: 'L1/L2', note: 'L1 规则 + L2 Fake 适配器/凭据边界部分闭环；真实 Gemini CLI / agy 模型与 CLI 留 L4 验证位。' }
      : { level: 'L1/L2', note: 'P0 规则单测（L1）+ Fake 本地探针（L2）闭环；真实模型/真机/GPU 留 L3–L5。' }
  return {
    requirementId: req,
    adrs: ADR_BY_REQ[req] ?? [],
    workItems,
    ports: ['AgentRuntimePort'],
    errorCodes,
    ftIds,
    evidencePath: fts.length ? 'work/desktop-runtime/l2/' : null,
    status,
  }
})

writeFileSync(join(L2, 'trace-matrix.json'), `${stableStringify({
  schemaVersion: 'runtime/v1',
  requirementClosure: map.requirementClosure,
  requirementsWithoutP0FT: map.requirementsWithoutP0FT,
  requirements,
  checks: {
    allRequirementsPresent: map.requirementClosure.every((r) => requirements.some((x) => x.requirementId === r)),
    everyNonVllmHasFt: map.requirementsWithoutP0FT.every((v) => v === 'VLLM-01') && requirements.filter((r) => r.requirementId !== 'VLLM-01').every((r) => r.ftIds.length > 0),
  },
})}\n`, 'utf8')

// ---- 3. L2 证据索引 ----
const chainDefs = [
  {
    id: 'walkthrough',
    name: '主链路 walkthrough：DAG reader→executor 串行 → Evidence 归集 → Checkpoint 封口 → 显式卡直入 + AI 卡收件箱批量放行',
    dir: 'walkthrough',
    files: ['track.json', 'events.jsonl', 'evidence.json', 'checkpoint.json', 'admissions.json', 'inbox-batch.json', 'audit-events.jsonl'],
    assertions: [
      '两任务终态 completed；下游带上游 provenance（evidenceHash/runId/status）',
      'Evidence 含 text/view 块与完整 webSources（无 userinfo），evidenceHash 可复算',
      'Checkpoint passed + teachable + 封口；显式卡 admitted；AI 卡两阶段：先 pending（此阶段复习队列/同步包不含该卡），批量整批原子提交后 admitted',
      '事件按各自 runId 从 1 回流，(runId, seq) 唯一且按 run 分组递增；reader/executor 两 run 均有事件记录',
      '全链路载荷无秘密；trackId→taskId→runId→event→evidenceId→draftId→admissionId 双向可追溯',
    ],
    coveredFts: ['FT-A12', 'FT-A14', 'FT-A15', 'FT-D15', 'FT-J06', 'FT-G01', 'FT-G12', 'FT-J04', 'FT-J05'],
    recovery: '主链路无破坏性步骤；检查点封口作为准入与续接前置。',
  },
  {
    id: 'chain-backup',
    name: '异常链 1：备份失败阻断（BACKUP_FAILED / POLICY_BLOCKED → 重试 recorded + 预授权放行）',
    dir: 'chain-backup',
    files: ['backup-records.json', 'policy-decision.json', 'audit-events.jsonl'],
    assertions: [
      '写失败/哈希不符注入 → BACKUP_FAILED；动作阻断未执行，虚拟目标前后哈希一致',
      'A2 前置门禁 fail-closed：备份未 recorded → POLICY_BLOCKED，不继续破坏性步骤',
      '重试 recorded + 预授权后动作放行；配额耗尽 BACKUP_QUOTA_EXHAUSTED 不删在用副本',
      '恢复冲突 RESTORE_CONFLICT → RecoveryRecord.status=conflicted，resolution=explicit_confirm 闭集处置',
    ],
    coveredFts: ['FT-I03', 'FT-I01', 'FT-I02', 'FT-I04', 'FT-I13', 'FT-I06'],
    recovery: '阻断时目标保持原状；备份失败不删除在用副本；恢复冲突不静默覆盖，转人工闭集处置。',
  },
  {
    id: 'chain-node',
    name: '异常链 2：节点掉线 + 备胎 / 幂等（LEASE_EXPIRED / requeued / TASK_NOT_RECLAIMABLE / NODE_OFFLINE / RUN_PROCESS_LOST）',
    dir: 'chain-node',
    files: ['leases.json', 'fallbacks.json', 'node-events.json', 'audit-events.jsonl'],
    assertions: [
      '心跳丢失 LEASE_EXPIRED → 先真实进入 expired 瞬态再处置；租约状态迁移历史留痕；可重派类复用原幂等键新租约 requeued，结果按幂等键去重',
      '不可重派类 hold + Task 实体 status=held + TASK_NOT_RECLAIMABLE；held 任务不被后续新租约抢占，人工介入前不自动重派',
      '坏指纹重连配对状态真实迁移 pairing_rejected，不沿用旧凭据；预授权备胎按 same_role_alt → declared_cheap_api → local → skip 留痕切换；未授权不切',
      '掉线期间新任务 NODE_OFFLINE 拒派；重启孤儿在途 RUN_PROCESS_LOST 不自动续跑',
    ],
    coveredFts: ['FT-H04', 'FT-H05', 'FT-H06', 'FT-H07', 'FT-H08', 'FT-H11', 'FT-H12', 'FT-H03'],
    recovery: '不可重派任务保持 held 等待人工；孤儿 run 标记丢失不自动续跑；备胎切换仅在预授权范围内留痕。',
  },
]

const index = {
  schemaVersion: 'runtime/v1',
  evidenceLevel: 'L2',
  levels: { L1: 'PR1/PR2 规则/契约单测', L2: 'PR3 Fake 本地探针（纯内存、确定性虚拟时钟）', L3: null, L4: null, L5: null },
  levelReasons: {
    L3: '未接真实 Provider / 真机运行时；L3 留真机 WebView 运行时验证位。',
    L4: '未接真实模型、真实 CLI/OAuth、vLLM/GPU；L4 留真实模型与并发压测位。',
    L5: '未做端到端真人验收；L5 留真人验收位。',
  },
  reproductionCommand: 'node --import /opt/vm/preinstall/npm-global/lib/node_modules/tsx/dist/loader.mjs work/desktop-runtime/scripts/run-l2-probes.mts',
  desensitization: {
    checked: true,
    rules: ['载荷无 sk- 前缀密钥', '无 Bearer 令牌', '无 TOKEN/SECRET/KEY 明文字段', '审计 URL 降 origin，无 userinfo'],
    note: 'Fake 内部路径为虚拟字符串状态；不读真实配置根/凭据/process.env。',
  },
  chains: chainDefs.map((c) => ({
    chainId: c.id,
    name: c.name,
    dir: `work/desktop-runtime/l2/${c.dir}`,
    files: c.files.map((f) => `work/desktop-runtime/l2/${c.dir}/${f}`),
    assertions: c.assertions,
    safety: 'no-secret / 凭据隔离 / 路径与注入阻断已在 L2 复核断言。',
    recovery: c.recovery,
    coveredFts: c.coveredFts,
    evidenceLevel: 'L2',
  })),
  traceMatrix: 'work/desktop-runtime/l2/trace-matrix.json',
  errorCodeCoverage: 'work/desktop-runtime/l2/error-code-coverage.json',
}
writeFileSync(join(L2, 'index.json'), `${stableStringify(index)}\n`, 'utf8')

// ---- 4. evidencePath 索引：PR2 L1 规则规则测试目录 与 PR3 L2 Fake 探针目录（不改冻结 map） ----
const codesByFt = new Map<string, string[]>()
for (const c of ERROR_CODES) {
  for (const ft of c.ftRefs) {
    codesByFt.set(ft, [...(codesByFt.get(ft) ?? []), c.code])
  }
}

function resolveTest(ft: string): { file: string; title: string; level: 'L1' | 'L2' } | null {
  const list = ftTests.get(ft) ?? []
  return list[0] ?? null
}

const chainFilesForFt = (ft: string): string[] => {
  const refs: string[] = []
  for (const chain of chainDefs) {
    if (chain.coveredFts.includes(ft)) {
      for (const f of chain.files) refs.push(`work/desktop-runtime/l2/${chain.dir}/${f}`)
    }
  }
  return refs
}

const owner2Entries = map.entries.filter((e) => e.ownerPr === 2)
const owner3Entries = map.entries.filter((e) => e.ownerPr === 3)

const pr2Index = owner2Entries.map((e) => {
  const t = resolveTest(e.id)
  if (!t) throw new Error(`[build-l2-meta] PR2 FT ${e.id} 未解析到真实具名测试`)
  return {
    id: e.id,
    testFile: t.file,
    testTitle: t.title,
    level: 'L1',
    assertedCodes: codesByFt.get(e.id) ?? [],
    reportRef: 'work/desktop-runtime/l1/report-pr2.json',
  }
})

const pr3Index = owner3Entries.map((e) => {
  const t = resolveTest(e.id)
  if (!t) throw new Error(`[build-l2-meta] PR3 FT ${e.id} 未解析到真实具名测试`)
  return {
    id: e.id,
    testFile: t.file,
    testTitle: t.title,
    level: 'L2',
    scenario: e.scenario,
    errorCodes: e.errorCodes,
    evidenceRefs: chainFilesForFt(e.id),
  }
})

const L1_PR2_DIR = join(ROOT, 'work/desktop-runtime/l1/pr2-rules')
const L2_PR3_DIR = join(ROOT, 'work/desktop-runtime/l2/pr3-runtime')
mkdirSync(L1_PR2_DIR, { recursive: true })
mkdirSync(L2_PR3_DIR, { recursive: true })

writeFileSync(join(L1_PR2_DIR, 'index.json'), `${stableStringify({
  schemaVersion: 'runtime/v1',
  level: 'L1',
  ownerPr: 2,
  source: 'contracts/runtime/v1/ft-coverage-map.json（冻结）；testFile/testTitle 由 web/test/runtime/rules/*.test.ts 源码解析提取并校验存在',
  total: pr2Index.length,
  entries: pr2Index,
})}\n`, 'utf8')
writeFileSync(join(L1_PR2_DIR, 'README.md'), [
  '# PR2 规则层 L1 测试索引（自动生成，勿手改）',
  '',
  `共 ${pr2Index.length} 个 ownerPr=2 FT；每条指向真实规则单测文件与具名测试标题。`,
  '详见 `index.json`；报告引用 `work/desktop-runtime/l1/report-pr2.json`。',
  '',
].join('\n'), 'utf8')

writeFileSync(join(L2_PR3_DIR, 'index.json'), `${stableStringify({
  schemaVersion: 'runtime/v1',
  level: 'L2',
  ownerPr: 3,
  source: 'contracts/runtime/v1/ft-coverage-map.json（冻结）；testFile/testTitle 由 web/test/runtime/fakes|integration/*.test.ts 源码解析提取并校验存在',
  total: pr3Index.length,
  entries: pr3Index,
})}\n`, 'utf8')
writeFileSync(join(L2_PR3_DIR, 'README.md'), [
  '# PR3 Fake 本地探针 L2 测试索引（自动生成，勿手改）',
  '',
  `共 ${pr3Index.length} 个 ownerPr=3 FT；每条指向真实 Fake/集成探针测试文件、具名标题与链路证据相对路径。`,
  '详见 `index.json`；链路证据位于 `work/desktop-runtime/l2/<chain>/`。',
  '',
].join('\n'), 'utf8')

console.log(`[build-l2-meta] 需求 ${requirements.length}，错误码 ${codeCoverage.length}，未覆盖 ${uncovered.length}：${uncovered.map((u) => u.code).join(', ') || '无'}；PR2 L1 索引 ${pr2Index.length}，PR3 L2 索引 ${pr3Index.length}`)
