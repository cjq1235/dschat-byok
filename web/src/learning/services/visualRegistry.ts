/**
 * 可视化注册表：kind → normalize / validate。平移自 vibe-learning `core/visual.js`。
 * 纯数据规整与校验，不碰 DOM；非法契约降级到 generic，不抛崩溃。
 * 各数组截断上限、actor 引用校验、数值校验逐类平移；rel 白名单补校验（接收侧增强项）。
 */

export const REL_WHITELIST = [
  'contains', 'partOf', 'isa', 'kind', 'needs', 'usedBy', 'causes', 'because', 'contrast', 'extends', 'example',
]

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim()
const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : NaN
}

export interface VisualDef {
  normalize?: (raw: Record<string, unknown>) => Record<string, unknown>
  validate?: (data: Record<string, unknown>) => string[]
}

const REG = new Map<string, VisualDef>()

export function register(kind: string, def: VisualDef): void {
  REG.set(kind, def)
}

export function get(kind: string): VisualDef | undefined {
  return REG.get(kind)
}

export function listKinds(): string[] {
  return [...REG.keys()]
}

export function normalize(kind: string, raw: Record<string, unknown> | undefined): Record<string, unknown> {
  const def = REG.get(kind)
  if (!def) {return raw || {}}
  return def.normalize ? def.normalize(raw || {}) : { ...(raw || {}) }
}

export interface ValidateResult {
  ok: boolean
  issues: string[]
  data: Record<string, unknown>
}

export function validate(kind: string, raw: Record<string, unknown> | undefined): ValidateResult {
  const def = REG.get(kind)
  if (!def) {return { ok: false, issues: ['unknown_kind'], data: raw || {} }}
  const data = normalize(kind, raw)
  const issues = def.validate ? def.validate(data) : []
  return { ok: issues.length === 0, issues, data }
}

const textFields = (r: Record<string, unknown>) => ({
  title: str(r.title), alt: str(r.alt), src: str(r.src), svg: str(r.svg),
})

register('draw', {
  normalize: (r) => ({ ...textFields(r) }),
  validate: (d) => (typeof d.svg === 'string' && /^\s*<svg/i.test(d.svg) ? [] : ['missing_svg']),
})

register('steps', {
  normalize: (r) => ({
    ...textFields(r),
    steps: arr(r.steps).slice(0, 16).map((s) => {
      const step = (s || {}) as Record<string, unknown>
      return { say: str(step.say || step.md), svg: str(step.svg) }
    }),
  }),
  validate: (d) => ((d.steps as unknown[]).length >= 2 || d.svg ? [] : ['missing_steps']),
})

function normNode(n: unknown): { name: string; children: ReturnType<typeof normNode>[] } {
  const node = (n || {}) as Record<string, unknown>
  return {
    name: str(node.name || node.label || ''),
    children: arr(node.children).slice(0, 10).map(normNode),
  }
}

register('tree', {
  normalize: (r) => ({ ...textFields(r), root: normNode(r.root) }),
  validate: (d) => ((d.root as { name?: string })?.name ? [] : ['missing_root_name']),
})

register('web', {
  normalize: (r) => ({
    ...textFields(r),
    center: { name: str((r.center as Record<string, unknown> | null)?.name ?? (r.center as Record<string, unknown> | null)?.label) },
    links: arr(r.links).slice(0, 10).map((l) => {
      const link = (l || {}) as Record<string, unknown>
      return { rel: str(link.rel || 'rel'), node: str(link.node || link.name || '') }
    }),
  }),
  validate: (d) => {
    const issues: string[] = []
    if (!(d.center as { name?: string })?.name) {issues.push('missing_center')}
    if (!(d.links as unknown[]).length) {issues.push('missing_links')}
    return issues
  },
})

register('flow', {
  normalize: (r) => ({
    ...textFields(r),
    actors: arr(r.actors).slice(0, 10).map((a) => {
      const actor = (a || {}) as Record<string, unknown>
      return { id: str(actor.id), name: str(actor.name || actor.id) }
    }),
    steps: arr(r.steps).slice(0, 12).map((s) => {
      const step = (s || {}) as Record<string, unknown>
      return { title: str(step.title), from: str(step.from), to: str(step.to), at: str(step.at) }
    }),
  }),
  validate: (d) => {
    const issues: string[] = []
    const steps = d.steps as { from?: string; to?: string; at?: string }[]
    if (!steps.length) {issues.push('missing_steps')}
    const ids = new Set((d.actors as { id?: string }[]).map((a) => a.id))
    for (const s of steps) {
      for (const k of ['from', 'to', 'at'] as const) {
        if (s[k] && !ids.has(s[k])) {issues.push(`unknown_actor:${k}=${s[k]}`)}
      }
    }
    return issues
  },
})

register('compare', {
  normalize: (r) => ({
    ...textFields(r),
    bottom: str(r.bottom),
    items: arr(r.items).slice(0, 4).map((i) => ({ name: str((i as Record<string, unknown>)?.name) })),
    rows: arr(r.rows).slice(0, 8).map((row) => {
      const rw = (row || {}) as Record<string, unknown>
      return { aspect: str(rw.aspect), values: arr(rw.values).slice(0, 4).map(String) }
    }),
  }),
  validate: (d) => {
    const issues: string[] = []
    const items = d.items as { name?: string }[]
    if (items.length < 2) {issues.push('items_lt_2')
    ;}(d.rows as { values: unknown[] }[]).forEach((row, i) => {
      if (row.values.length !== items.length) {issues.push(`row_${i}_values_mismatch`)}
    })
    return issues
  },
})

register('cause', {
  normalize: (r) => ({ ...textFields(r), chain: arr(r.chain).slice(0, 12).map(str).filter(Boolean) }),
  validate: (d) => ((d.chain as string[]).length >= 2 ? [] : ['chain_lt_2']),
})

register('analogy', {
  normalize: (r) => ({
    ...textFields(r),
    breaks: str(r.breaks),
    pairs: arr(r.pairs).slice(0, 6).map((p) => {
      const pair = (p || {}) as Record<string, unknown>
      return { concept: str(pair.concept), analogy: str(pair.analogy) }
    }),
  }),
  validate: (d) => {
    const issues: string[] = []
    if (!(d.pairs as unknown[]).length) {issues.push('missing_pairs')}
    if (!d.breaks) {issues.push('missing_breaks')}
    return issues
  },
})

register('layers', {
  normalize: (r) => ({
    ...textFields(r),
    layers: arr(r.layers).slice(0, 8).map((l) => {
      const layer = (l || {}) as Record<string, unknown>
      return { name: str(layer.name), note: str(layer.note) }
    }),
  }),
  validate: (d) => ((d.layers as unknown[]).length >= 2 ? [] : ['layers_lt_2']),
})

register('instance', {
  normalize: (r) => ({
    ...textFields(r),
    code: str(r.code), lang: str(r.lang),
    marks: arr(r.marks).slice(0, 10).map((m) => {
      const mark = (m || {}) as Record<string, unknown>
      return { line: num(mark.line), note: str(mark.note) }
    }),
    rows: arr(r.rows).slice(0, 10).map((row) => {
      const rw = (row || {}) as Record<string, unknown>
      return { label: str(rw.label), value: str(rw.value) }
    }),
  }),
  validate: (d) => ((d.code || (d.rows as unknown[]).length) ? [] : ['missing_code_or_rows']),
})

register('timeline', {
  normalize: (r) => ({
    ...textFields(r),
    events: arr(r.events).slice(0, 12).map((e) => {
      const ev = (e || {}) as Record<string, unknown>
      return { at: str(ev.at), label: str(ev.label || ev.text) }
    }),
  }),
  validate: (d) => ((d.events as unknown[]).length ? [] : ['missing_events']),
})

register('scale', {
  normalize: (r) => ({
    ...textFields(r),
    unit: str(r.unit),
    items: arr(r.items).slice(0, 8).map((i) => {
      const item = (i || {}) as Record<string, unknown>
      return { name: str(item.name), value: num(item.value) }
    }),
  }),
  validate: (d) => {
    const issues: string[] = []
    const items = d.items as { value: number }[]
    if (!items.length) {issues.push('missing_items')}
    if (items.some((i) => Number.isNaN(i.value))) {issues.push('value_not_number')}
    return issues
  },
})

register('formula', {
  normalize: (r) => ({
    ...textFields(r),
    tex: str(r.tex), tag: str(r.tag), read: str(r.read),
    parts: arr(r.parts).slice(0, 6).map((p) => {
      const part = (p || {}) as Record<string, unknown>
      return { sym: str(part.sym), means: str(part.means) }
    }),
  }),
  validate: (d) => (d.tex ? [] : ['missing_tex']),
})
