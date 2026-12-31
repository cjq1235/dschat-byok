/**
 * apkg 背面字段白名单转义（TD-032 / 四项治理方案 §2.4.4）。
 *
 * `card.backText` 是 Markdown 原文（`extractSnapshot` 拼接），其中可能混入裸 `<>&` 与
 * 行内 HTML。Anki 字段以 HTML 存储，`text.rs` 的剥标签正则 `(<.*?>)` 不校验标签合法性，
 * 游离 `<...>` 会被整段当标签删掉（卡片浏览器摘要吞字），无空格 `<tag>` 形态还构成注入面。
 * 本模块在 apkg 字段出口做**词法级**白名单转义：
 *
 * - 白名单排版标签（无属性集）与 `a`（仅 `href` 且限 `https?://` / `mailto:`）放行，
 *   其余属性一律剥除；`img` 仅放行 `src` 且值须匹配 `^media_\d+\.(png|jpe?g|webp|gif|svg)$`；
 * - 非白名单合法标签整段按文本转义（字面可见、不注入）；
 * - 文本节点实体感知转义：`&` 仅在不属于 `&#123;` / `&#x1F;` / `&name;` 时转 `&amp;`，
 *   `<` / `>` 转 `&lt;` / `&gt;`；`<` 后非合法标签起始（`< b`、`<3`、行尾 `<`）按文本处理；
 * - 注释 / DOCTYPE / `<?…?>` / CDATA 一律按文本转义。
 *
 * 纯 TS 无 DOM 依赖，Node `node:test` 可直接单测；只作用于 `mapCardsToApkg` 写
 * `fields[1]` 的出口，`card.backText` 存储值、TD-033 指纹、JSON/Markdown 导出不受影响。
 * `composeFieldsWithAttachments` 在映射之后追加的 `<img src="media_<n>.<ext>">` 不经本函数。
 */

/** 无属性排版白名单（打开 / 闭合均放行，全部属性剥除）。 */
const ATTRLESS_TAGS: ReadonlySet<string> = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'sub',
  'sup',
  'br',
  'p',
  'div',
  'span',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
])

/** `img` 唯一放行属性 `src` 的值白名单（与 apkgMedia.ts 媒体扩展名口径一致）。 */
const IMG_SRC_RE = /^media_\d+\.(png|jpe?g|webp|gif|svg)$/

/** `a` 唯一放行属性 `href` 的协议白名单（trim 后判定，大小写不敏感）。 */
const HREF_RE = /^(https?:\/\/|mailto:)/i

/** 文本节点实体感知转义：`&` 不属于合法实体时转 `&amp;`，`<`/`>` 转 `&lt;/&gt;`。 */
function escapeAnkiText(text: string): string {
  return text
    .replace(/&(?!(?:#\d+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** 属性值转义（`&` / `"` / `<` / `>`），仅用于白名单 `a[href]` 输出。 */
function escapeAnkiAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

interface TagToken {
  /** 原始 `<...>` 子串（含尖括号），非白名单时整段按文本转义。 */
  raw: string
  /** 归一化小写标签名。 */
  name: string
  closing: boolean
  selfClose: boolean
  /** 小写属性名 → 值（无值属性记空串；重复属性后者覆盖）。 */
  attrs: ReadonlyMap<string, string>
  /** token 结束下标（`>` 之后）。 */
  end: number
}

function isAsciiLetter(code: number): boolean {
  return (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)
}

function isDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39
}

function isTagNameChar(code: number): boolean {
  return isAsciiLetter(code) || isDigit(code)
}

function isAttrNameStart(code: number): boolean {
  return isAsciiLetter(code) || code === 0x5f || code === 0x3a // `_` / `:`
}

function isAttrNameChar(code: number): boolean {
  return isAttrNameStart(code) || isDigit(code) || code === 0x2d || code === 0x2e // `-` / `.`
}

/** 空白但不含换行；`\n`/`\r` 在词法扫描中一律判非法（行尾截断按文本处理）。 */
function isInlineSpace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v'
}

/**
 * 词法级识别 `<...>` token：`<` + 可选 `/` + ASCII 字母标签名 + 属性段
 * （`"…"` / `'…'` / 无引号值，扫描至未加引号 `>`）+ 可选 `/` + `>`。
 * 扫描到行尾 / 非法字符 / EOF 即返回 null（该 `<` 按文本处理）。
 */
function matchTagToken(text: string, start: number): TagToken | null {
  const len = text.length
  let i = start + 1
  let closing = false
  if (text[i] === '/') {
    closing = true
    i += 1
  }
  if (i >= len || !isAsciiLetter(text.charCodeAt(i))) {
    return null
  }
  const nameStart = i
  i += 1
  while (i < len && isTagNameChar(text.charCodeAt(i))) {
    i += 1
  }
  const name = text.slice(nameStart, i).toLowerCase()

  if (closing) {
    // 闭合标签不允许属性：仅空白 + 可选 `/` + `>`。
    while (i < len && isInlineSpace(text[i])) {
      i += 1
    }
    if (text[i] === '/') {
      i += 1
      while (i < len && isInlineSpace(text[i])) {
        i += 1
      }
    }
    if (text[i] !== '>') {
      return null
    }
    const end = i + 1
    return { raw: text.slice(start, end), name, closing, selfClose: false, attrs: new Map(), end }
  }

  const attrs = new Map<string, string>()
  let selfClose = false
  while (i < len) {
    const ch = text[i]
    if (ch === '\n' || ch === '\r') {
      return null
    }
    if (isInlineSpace(ch)) {
      i += 1
      continue
    }
    if (ch === '>') {
      const end = i + 1
      return {
        raw: text.slice(start, end),
        name,
        closing,
        selfClose,
        attrs,
        end,
      }
    }
    if (ch === '/') {
      i += 1
      while (i < len && isInlineSpace(text[i])) {
        i += 1
      }
      if (text[i] !== '>') {
        return null
      }
      selfClose = true
      const end = i + 1
      return {
        raw: text.slice(start, end),
        name,
        closing,
        selfClose,
        attrs,
        end,
      }
    }
    // 属性名。
    if (!isAttrNameStart(text.charCodeAt(i))) {
      return null
    }
    const attrStart = i
    i += 1
    while (i < len && isAttrNameChar(text.charCodeAt(i))) {
      i += 1
    }
    const attrName = text.slice(attrStart, i).toLowerCase()
    while (i < len && isInlineSpace(text[i])) {
      i += 1
    }
    let value = ''
    if (text[i] === '=') {
      i += 1
      while (i < len && isInlineSpace(text[i])) {
        i += 1
      }
      const quote = text[i]
      if (quote === '"' || quote === "'") {
        i += 1
        const valueStart = i
        while (i < len && text[i] !== quote) {
          const c = text[i]
          if (c === '\n' || c === '\r' || c === '<') {
            return null
          }
          i += 1
        }
        if (i >= len) {
          return null
        }
        value = text.slice(valueStart, i)
        i += 1
      } else {
        const valueStart = i
        while (i < len) {
          const c = text[i]
          if (isInlineSpace(c) || c === '>') {
            break
          }
          if (c === '\n' || c === '\r' || c === '<' || c === '"' || c === "'") {
            return null
          }
          i += 1
        }
        if (i === valueStart) {
          return null
        }
        value = text.slice(valueStart, i)
      }
    }
    attrs.set(attrName, value)
  }
  return null
}

/**
 * `<!--` 注释 / `<!…>`（DOCTYPE、CDATA）/ `<?…?>` 处理指令：整段按文本转义。
 * 返回 token 结束下标；找不到闭合边界时返回 null（退化为 `<` 按文本处理）。
 */
function matchMarkupDeclarationEnd(text: string, start: number): number | null {
  if (text.startsWith('<!--', start)) {
    const close = text.indexOf('-->', start + 4)
    return close < 0 ? null : close + 3
  }
  // `<!…>` / `<?…>`：同一行内到下一个 `>`（词法级近似，不处理引号内 `>`）。
  for (let i = start + 2; i < text.length; i += 1) {
    const c = text[i]
    if (c === '\n' || c === '\r') {
      return null
    }
    if (c === '>') {
      return i + 1
    }
  }
  return null
}

/**
 * Anki 背面字段白名单转义（TD-032 唯一规则）。
 * 输入 `card.backText`（Markdown 原文），输出可写入 apkg 字段的 HTML 安全串。
 * 单次调用幂等：输出中的 `&lt;`/`&amp;` 不再二次编码。
 */
export function sanitizeAnkiBackField(text: string): string {
  let out = ''
  let i = 0
  const len = text.length
  while (i < len) {
    const j = text.indexOf('<', i)
    if (j < 0) {
      out += escapeAnkiText(text.slice(i))
      break
    }
    out += escapeAnkiText(text.slice(i, j))

    // 注释 / DOCTYPE / CDATA / 处理指令：整段按文本转义。
    const next = text[j + 1]
    if (next === '!' || next === '?') {
      const declEnd = matchMarkupDeclarationEnd(text, j)
      if (declEnd !== null) {
        out += escapeAnkiText(text.slice(j, declEnd))
        i = declEnd
        continue
      }
      out += '&lt;'
      i = j + 1
      continue
    }

    const tok = matchTagToken(text, j)
    if (tok === null) {
      // `<` 后非合法标签起始（`< b`、`<3`、行尾 `<`、未闭合 `<tag`）：按文本处理。
      out += '&lt;'
      i = j + 1
      continue
    }

    if (tok.closing) {
      if (ATTRLESS_TAGS.has(tok.name) || tok.name === 'a') {
        out += `</${tok.name}>`
        i = tok.end
        continue
      }
    } else if (ATTRLESS_TAGS.has(tok.name)) {
      // 排版白名单：剥全部属性，保留自闭合形态。
      out += `<${tok.name}${tok.selfClose ? '/' : ''}>`
      i = tok.end
      continue
    } else if (tok.name === 'img') {
      const src = tok.attrs.get('src')
      if (src !== undefined && IMG_SRC_RE.test(src)) {
        out += `<img src="${src}">`
        i = tok.end
        continue
      }
    } else if (tok.name === 'a') {
      const href = tok.attrs.get('href')?.trim()
      if (href !== undefined && href !== '' && HREF_RE.test(href)) {
        // 仅保留 href；其余属性剥除，值做属性级转义。
        out += `<a href="${escapeAnkiAttr(href)}">`
        i = tok.end
        continue
      }
    }

    // 非白名单合法标签：整段按文本转义，保留字面可见性。
    out += escapeAnkiText(tok.raw)
    i = tok.end
  }
  return out
}
