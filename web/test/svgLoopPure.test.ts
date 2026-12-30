import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSvgGeneratePrompt,
  buildSvgReviewPrompt,
  parseSvgIllustration,
  parseSvgReviewResult,
  SVG_MAX_CHARS,
} from '../src/services/chat/svgPrompt.js'
import { reviewSvgMarkup, reviewSvgSafetyMarkup, parseViewBox } from '../src/learning/services/svgReview.js'
import { decodeXmlEntities, securitySvgGuard } from '../src/learning/services/svgSanitize.js'
import { svgIllustrationContent, isSvgFilterOnly } from '../src/services/chat/svgContent.js'
import { toSessionFile } from '../src/services/chat/history/toArchive.js'
import { toLocalSession } from '../src/services/chat/history/toLocal.js'
import { readServerSentEvents } from '../src/services/api/sse.js'
import type { AssistantMessage, Session, UserMessage } from '../src/services/chat/types.js'

const GOOD_SVG =
  '<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="200" height="120" fill="#3b82f6"/><text x="20" y="60" font-size="24">教学图解</text></svg>'

// ---------- parseSvgIllustration ----------

test('parseSvgIllustration：合法闭合 SVG 原样返回', () => {
  assert.equal(parseSvgIllustration(`  ${GOOD_SVG}\n`), GOOD_SVG)
})

test('parseSvgIllustration：非字符串 / 缺前缀 / 缺后缀 / 超长一律 null', () => {
  assert.equal(parseSvgIllustration(null), null)
  assert.equal(parseSvgIllustration(undefined), null)
  assert.equal(parseSvgIllustration(123 as unknown as string), null)
  assert.equal(parseSvgIllustration('<div>x</div>'), null)
  assert.equal(parseSvgIllustration('<svg viewBox="0 0 600 400">x</div>'), null)
  const oversized = `<svg viewBox="0 0 600 400">${'a'.repeat(SVG_MAX_CHARS)}</svg>`
  assert.equal(parseSvgIllustration(oversized), null)
})

// ---------- parseSvgReviewResult ----------

test('parseSvgReviewResult：纯 JSON 与最外层围栏均能解析', () => {
  const good = { pass: true, score: 90, issues: [], fixHints: '' }
  assert.deepEqual(parseSvgReviewResult(JSON.stringify(good)), good)
  assert.deepEqual(
    parseSvgReviewResult('```json\n' + JSON.stringify(good) + '\n```'),
    good
  )
})

test('parseSvgReviewResult：坏 JSON / 非对象 / 类型不符一律 null，绝不默认 pass', () => {
  assert.equal(parseSvgReviewResult(''), null)
  assert.equal(parseSvgReviewResult('not-json'), null)
  assert.equal(parseSvgReviewResult('[1,2]'), null)
  assert.equal(parseSvgReviewResult('null'), null)
  assert.equal(parseSvgReviewResult(JSON.stringify({ pass: 'yes', score: 1, issues: [], fixHints: '' })), null)
  assert.equal(parseSvgReviewResult(JSON.stringify({ pass: true, score: NaN, issues: [], fixHints: '' })), null)
  assert.equal(parseSvgReviewResult(JSON.stringify({ pass: true, score: 9, issues: 'nope', fixHints: '' })), null)
  assert.equal(parseSvgReviewResult(JSON.stringify({ pass: true, score: 9, issues: [] })), null)
  assert.equal(parseSvgReviewResult(JSON.stringify({ pass: true, score: 9, issues: [], fixHints: 5 })), null)
  assert.equal(parseSvgReviewResult(JSON.stringify({ score: 9, issues: [], fixHints: '' })), null)
})

test('parseSvgReviewResult：fixHints 截断到 2000 字符', () => {
  const long = 'x'.repeat(3000)
  const parsed = parseSvgReviewResult(JSON.stringify({ pass: false, score: 40, issues: ['a'], fixHints: long }))
  assert.equal(parsed?.fixHints.length, 2000)
})

// ---------- reviewSvgMarkup 安全底线 ----------

const rejectCases: Array<[string, string]> = [
  ['脚本', '<svg viewBox="0 0 600 400"><script>alert(1)</script><text x="20" y="60">x</text></svg>'],
  ['SMIL animate', '<svg viewBox="0 0 600 400"><circle cx="10" cy="10" r="5"><animate attributeName="r" to="20"/></circle></svg>'],
  ['SMIL animateMotion', '<svg viewBox="0 0 600 400"><text x="10" y="10">x<animateMotion/></text></svg>'],
  ['SMIL animateTransform', '<svg viewBox="0 0 600 400"><g><animateTransform/></g></svg>'],
  ['SMIL set', '<svg viewBox="0 0 600 400"><rect x="1" y="1" width="2" height="2"><set attributeName="opacity"/></rect></svg>'],
  ['style 标签', '<svg viewBox="0 0 600 400"><style>rect{fill:red}</style><rect x="1" y="1" width="2" height="2"/></svg>'],
  ['事件属性', '<svg viewBox="0 0 600 400"><rect onclick="alert(1)" x="1" y="1" width="2" height="2"/></svg>'],
  ['javascript 伪协议', '<svg viewBox="0 0 600 400"><a href="javascript:alert(1)"><text x="1" y="10">x</text></a></svg>'],
  ['data:image/svg+xml', '<svg viewBox="0 0 600 400"><image href="data:image/svg+xml;base64,AAAA"/></svg>'],
  ['外链图片', '<svg viewBox="0 0 600 400"><image href="https://example.com/a.png" x="1" y="1" width="10" height="10"/></svg>'],
  ['外部 url() 资源', '<svg viewBox="0 0 600 400"><rect fill="url(https://example.com/f.png)" x="1" y="1" width="2" height="2"/></svg>'],
  ['内部 url(#id) 标记引用', '<svg viewBox="0 0 600 400"><line x1="10" y1="10" x2="40" y2="40" stroke="#000" marker-end="url(#arrowRed)"/></svg>'],
  ['url ( 空格变体', '<svg viewBox="0 0 600 400"><rect fill="url (https://example.com/f.png)" x="1" y="1" width="2" height="2"/></svg>'],
]

for (const [label, svg] of rejectCases) {
  test(`reviewSvgMarkup：拦截 ${label}`, () => {
    const verdict = reviewSvgMarkup(svg)
    assert.equal(verdict.pass, false)
    assert.equal(verdict.issues.length > 0, true)
  })
}

test('reviewSvgMarkup：合法 SVG 放行（不含 url() / 渐变 / 滤镜引用）', () => {
  assert.equal(reviewSvgMarkup(GOOD_SVG).pass, true)
})

test('reviewSvgMarkup：viewBox 缺失 / 非法 / 宽高比越界拒绝', () => {
  assert.equal(reviewSvgMarkup('<svg xmlns="http://www.w3.org/2000/svg"><text x="1" y="10">x</text></svg>').pass, false)
  assert.equal(reviewSvgMarkup('<svg viewBox="0 0 abc 400"><text x="1" y="10">x</text></svg>').pass, false)
  assert.equal(reviewSvgMarkup('<svg viewBox="0 0 600 2000"><text x="1" y="10">x</text></svg>').pass, false)
  assert.equal(reviewSvgMarkup('<svg viewBox="0 0 2000 400"><text x="1" y="10">x</text></svg>').pass, false)
})

const SAFE_NO_VIEWBOX =
  '<svg xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="200" height="120" fill="#3b82f6"/><text x="20" y="60" font-size="24">教学图解</text></svg>'

test('reviewSvgSafetyMarkup：无 viewBox 但安全的 SVG 在关循环路径放行', () => {
  assert.equal(reviewSvgSafetyMarkup(SAFE_NO_VIEWBOX).pass, true)
  assert.equal(reviewSvgMarkup(SAFE_NO_VIEWBOX).pass, false)
})

test('reviewSvgSafetyMarkup：安全底线仍拦截脚本 / 外链 / 非闭合', () => {
  assert.equal(reviewSvgSafetyMarkup('<svg viewBox="0 0 600 400"><script>alert(1)</script></svg>').pass, false)
  assert.equal(reviewSvgSafetyMarkup('<svg viewBox="0 0 600 400"><image href="https://example.com/a.png"/></svg>').pass, false)
  assert.equal(reviewSvgSafetyMarkup('<div>x</div>').pass, false)
})

test('parseViewBox：四数值 / 非有限 / 非正数 / 数量不符', () => {
  assert.deepEqual(parseViewBox('0 0 600 400'), { x: 0, y: 0, w: 600, h: 400 })
  assert.equal(parseViewBox(null), null)
  assert.equal(parseViewBox('0 0 600'), null)
  assert.equal(parseViewBox('0 0 -1 400'), null)
  assert.equal(parseViewBox('0 0 NaN 400'), null)
})

// ---------- 提示词 ----------

test('buildSvgGeneratePrompt：长上下文被摘录，返回 system/user 两段', () => {
  const long = '要点'.repeat(500)
  const { system, user } = buildSvgGeneratePrompt({ question: long, answer: long, priorContext: [long] })
  assert.equal(system.includes('教学图解绘制器'), true)
  assert.equal(user.length <= 14_000, true)
  assert.equal(user.includes('teaching_svg'), true)
})

test('buildSvgGeneratePrompt：打回时附被否草稿与 issues / fixHints', () => {
  const { user } = buildSvgGeneratePrompt(
    { question: 'q', answer: 'a', priorContext: [] },
    GOOD_SVG,
    { issues: ['箭头方向反了'], fixHints: '调整箭头' }
  )
  assert.equal(user.includes('rejectedDraft'), true)
  assert.equal(user.includes('箭头方向反了'), true)
})

test('buildSvgReviewPrompt：独立审查者 system，上下文与 SVG 进 user', () => {
  const { system, user } = buildSvgReviewPrompt('冷暖锋', GOOD_SVG, ['旧意见'])
  assert.equal(system.includes('独立的 SVG 教学图解审查者'), true)
  assert.equal(user.includes('冷暖锋'), true)
  assert.equal(user.includes('旧意见'), true)
})

// ---------- done-only 透传 ----------

test('svgIllustrationContent：仅 done 透传 svg，其余状态/缺字段返回 undefined', () => {
  assert.equal(svgIllustrationContent({ status: 'done', svg: '<svg/>', generatedAt: 1 }), '<svg/>')
  assert.equal(svgIllustrationContent({ status: 'generating', generatedAt: 1 }), undefined)
  assert.equal(svgIllustrationContent({ status: 'failed', generatedAt: 1 }), undefined)
  assert.equal(svgIllustrationContent({ status: 'done', generatedAt: 1 }), undefined)
  assert.equal(svgIllustrationContent(undefined), undefined)
})

test('isSvgFilterOnly：无内存 job 时以持久化 attempts=0 判安全过滤；在途 job 快照覆盖', () => {
  const done0 = { status: 'done' as const, svg: '<svg/>', generatedAt: 1, reviewMeta: { attempts: 0 } }
  const done1 = { status: 'done' as const, svg: '<svg/>', generatedAt: 1, reviewMeta: { attempts: 1 } }
  // 无 job：持久化记录为准。
  assert.equal(isSvgFilterOnly(done0, undefined), true)
  assert.equal(isSvgFilterOnly(done1, undefined), false)
  // 在途 job 快照覆盖持久化值。
  assert.equal(isSvgFilterOnly(done0, { reviewMeta: { attempts: 2 } }), false)
  assert.equal(isSvgFilterOnly(done1, { reviewMeta: { attempts: 0 } }), true)
  // 非 done / 缺记录按常规过审，不显示过滤徽标。
  assert.equal(isSvgFilterOnly({ status: 'failed', generatedAt: 1 }, undefined), false)
  assert.equal(isSvgFilterOnly({ status: 'done', generatedAt: 1 }, undefined), false)
})

// ---------- 归档 v5 往返 ----------

const makeSession = (svgIllustration: AssistantMessage['svgIllustration']): Session => {
  const user: UserMessage = { id: 'u1', role: 'user', content: '问题', files: [], createdAt: 1 }
  const reply: AssistantMessage = {
    id: 'a1',
    role: 'assistant',
    parentId: 'u1',
    createdAt: 2,
    model: null,
    prefix: false,
    status: 'done',
    blocks: [],
    ...(svgIllustration ? { svgIllustration } : {}),
  }
  return { id: 's1', title: 't', createdAt: 1, updatedAt: 2, messages: [user, reply], rootMessageId: 'u1' }
}

test('归档 v5：带 reviewMeta 的 done SVG 往返保留', () => {
  const illustration = {
    status: 'done' as const,
    svg: GOOD_SVG,
    generatedAt: 1700000000000,
    reviewMeta: { attempts: 2, score: 88 },
  }
  const file = toSessionFile(makeSession(illustration), () => null)
  const back = toLocalSession(file)
  const reply = back.session.messages.find((m) => m.role === 'assistant') as AssistantMessage
  assert.equal(reply.svgIllustration?.status, 'done')
  assert.equal(reply.svgIllustration?.svg, GOOD_SVG)
  assert.deepEqual(reply.svgIllustration?.reviewMeta, { attempts: 2, score: 88 })
})

test('归档 v5：无 reviewMeta 的 done SVG 往返；缺字段容错', () => {
  const file = toSessionFile(makeSession({ status: 'done', svg: GOOD_SVG, generatedAt: 1700000000000 }), () => null)
  const back = toLocalSession(file)
  const reply = back.session.messages.find((m) => m.role === 'assistant') as AssistantMessage
  assert.equal(reply.svgIllustration?.status, 'done')
  assert.equal(reply.svgIllustration?.svg, GOOD_SVG)
  assert.equal(reply.svgIllustration?.reviewMeta, undefined)
})

test('归档 v5：在途 / 失败草稿不写 svg 持久化字段，往返状态保留', () => {
  const file = toSessionFile(makeSession({ status: 'failed', generatedAt: 1700000000000 }), () => null)
  const back = toLocalSession(file)
  const reply = back.session.messages.find((m) => m.role === 'assistant') as AssistantMessage
  assert.equal(reply.svgIllustration?.status, 'failed')
  assert.equal(reply.svgIllustration?.svg, undefined)
})

// ---------- SSE onActivity 可选兼容 ----------

const sseStream = (chunks: string[]): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk))
      }
      controller.close()
    },
  })

test('readServerSentEvents：不传 onActivity 仍正常解析（向后兼容）', async () => {
  const events = []
  for await (const event of readServerSentEvents(sseStream(['data: hello\n\n']))) {
    events.push(event)
  }
  assert.equal(events.length, 1)
  assert.equal(events[0].data, 'hello')
})

test('readServerSentEvents：每个非 done chunk 触发 onActivity', async () => {
  let activity = 0
  for await (const event of readServerSentEvents(sseStream(['data: a\n', 'data: b\n\n']), undefined, () => {
    activity += 1
  })) {
    void event
  }
  assert.equal(activity, 2)
})

// ---------- 安全底线回归（评审接管修复） ----------

test('decodeXmlEntities：越界码点原样保留不抛 RangeError，合法实体照常解码', () => {
  assert.equal(decodeXmlEntities('&#x110000;'), '&#x110000;')
  assert.equal(decodeXmlEntities('&#99999999;'), '&#99999999;')
  assert.equal(decodeXmlEntities('&#xFFFFFFFFFFFFFFFF;'), '&#xFFFFFFFFFFFFFFFF;')
  assert.equal(decodeXmlEntities('&#65;&#x42;&lt;&amp;'), 'AB<&')
})

test('securitySvgGuard：越界实体不抛出且仍可判定安全底线', () => {
  const badEntity = '<svg viewBox="0 0 600 400">&#x110000;</svg>'
  assert.doesNotThrow(() => securitySvgGuard(badEntity))
  assert.doesNotThrow(() => reviewSvgSafetyMarkup(badEntity))
})

const extraRejectSvgs: Array<[string, string]> = [
  ['根标签无引号 onload', '<svg viewBox="0 0 600 400" onload=alert(1)><rect width="20" height="20"/><text x="10" y="40">hi</text></svg>'],
  ['无引号 img onerror', '<svg viewBox="0 0 600 400"><rect width="20" height="20"/><img src=x onerror=alert(2)></svg>'],
  ['无引号单字母 onload 紧贴闭合尖括号', '<svg viewBox="0 0 600 400" onload=alert(1)><text x="10" y="40">x</text></svg>'],
  ['onmouseover 等号两侧空格', '<svg viewBox="0 0 600 400"><rect onmouseover = alert(1) width="20" height="20"/></svg>'],
  ['实体编码事件名 o', '<svg viewBox="0 0 600 400" &#111;nload=alert(1)><rect width="20" height="20"/></svg>'],
  ['外部 a 链接 https', '<svg viewBox="0 0 600 400"><a href="https://evil.example.com/phish"><rect width="20" height="20"/></a></svg>'],
  ['外部 a 链接无引号', '<svg viewBox="0 0 600 400"><a href=//evil.example.com><text x="5" y="10">x</text></a></svg>'],
  ['协议相对 image href', '<svg viewBox="0 0 600 400"><image href="//evil.example.com/x.png" width="10" height="10"/><rect width="5" height="5"/></svg>'],
  ['前导空格 http image href', '<svg viewBox="0 0 600 400"><image href=" https://evil.example.com/x.png" width="10" height="10"/></svg>'],
  ['无引号协议相对 image href', '<svg viewBox="0 0 600 400"><image href=//evil.example.com/x.png width="10" height="10"/></svg>'],
  ['外部 use href', '<svg viewBox="0 0 600 400"><use href="https://evil.example.com/a.svg#x"/><rect width="5" height="5"/></svg>'],
]

for (const [label, svg] of extraRejectSvgs) {
  test(`安全底线回归：拦截 ${label}（守卫 + 开/关审查路径一致）`, () => {
    assert.equal(securitySvgGuard(svg).ok, false)
    assert.equal(reviewSvgMarkup(svg).pass, false)
    assert.equal(reviewSvgSafetyMarkup(svg).pass, false)
  })
}

test('securitySvgGuard：内部 use href="#id" 与 xlink:href="#id" 仍放行', () => {
  const useSvg =
    '<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><defs><g id="box"><rect width="20" height="20"/></g></defs><use href="#box" x="10" y="10"/><use xlink:href="#box" x="50" y="10"/><text x="10" y="80">ok</text></svg>'
  assert.deepEqual(securitySvgGuard(useSvg), { ok: true })
  assert.equal(reviewSvgMarkup(useSvg).pass, true)
})
