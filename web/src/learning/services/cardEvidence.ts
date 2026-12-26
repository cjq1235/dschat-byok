import type { CardWebSource } from '../ports/cardPort.js'
import type { RoundBlock } from './cardService.js'

type EvidenceRecord = Record<string, unknown>

const record = (value: unknown): EvidenceRecord | undefined =>
  value != null && typeof value === 'object' && !Array.isArray(value)
    ? value as EvidenceRecord
    : undefined

const text = (value: unknown): string => typeof value === 'string' ? value.trim() : ''

const safeUrl = (value: unknown): string => {
  const raw = text(value)
  if (!raw) {
    return ''
  }
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? raw : ''
  } catch {
    return ''
  }
}

export function filterSafeWebSources(sources: readonly CardWebSource[] | undefined): CardWebSource[] {
  return (sources ?? []).flatMap((source) => {
    const url = safeUrl(source.url)
    return url ? [{ ...source, url }] : []
  })
}

/** 从原始回复块提取可信来源元数据；密文、签名和工具错误载荷不进入结果。 */
export function collectWebSources(blocks: RoundBlock[]): CardWebSource[] {
  const byUrl = new Map<string, CardWebSource>()
  const add = (kind: CardWebSource['kind'], urlValue: unknown, titleValue: unknown, excerptValue?: unknown) => {
    const url = safeUrl(urlValue)
    if (!url) {
      return
    }
    const title = text(titleValue) || url
    const excerpt = text(excerptValue)
    const current = byUrl.get(url)
    if (current) {
      if ((current.title === current.url || !current.title) && title !== url) {
        current.title = title
      }
      if (!current.excerpt && excerpt) {
        current.excerpt = excerpt
      }
      return
    }
    byUrl.set(url, { kind, url, title, ...(excerpt ? { excerpt } : {}) })
  }

  for (const raw of blocks ?? []) {
    const block = record(raw)
    if (!block) {
      continue
    }
    const kind = block.type ?? block.t
    if (kind === 'text') {
      const citations = Array.isArray(block.citations) ? block.citations : []
      for (const item of citations) {
        const citation = record(item)
        if (citation) {
          add('citation', citation.url, citation.title, citation.cited_text)
        }
      }
    } else if (kind === 'web_search_tool_result') {
      const results = Array.isArray(block.content) ? block.content : []
      for (const item of results) {
        const result = record(item)
        if (result?.type === 'web_search_result') {
          add('search', result.url, result.title, result.snippet)
        }
      }
    } else if (kind === 'web_fetch_tool_result' && (block.kind === 'read_link' || block.kind == null)) {
      const result = record(block.content)
      if (result?.type !== 'web_fetch_result') {
        continue
      }
      const content = record(result.content)
      const source = record(content?.source)
      add('read_url', result.url, content?.title, source?.data)
    }
  }
  return [...byUrl.values()]
}
