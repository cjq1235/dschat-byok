import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSvgGeneratePrompt,
  buildSvgReviewPrompt,
  extractSvgBlock,
  parseSvgIllustration,
  parseSvgReviewResult,
  SVG_DRAFT_MAX_CHARS,
  SVG_MAX_CHARS,
} from '../src/learning/services/svgPrompt.js'
import {
  reviewSvgMarkup,
  reviewSvgSafetyMarkup,
  parseViewBox,
  computeMobileFontSize,
  findTextsMissingFontSize,
  resolveSvgFontSize,
} from '../src/learning/services/svgReview.js'
import { buildSvgFailInfo } from '../src/services/chat/svgPipeline.js'
import { decodeXmlEntities, securitySvgGuard } from '../src/learning/services/svgSanitize.js'
import { svgIllustrationContent, isSvgFilterOnly } from '../src/services/chat/svgContent.js'
import { toSessionFile } from '../src/services/chat/history/toArchive.js'
import { toLocalSession } from '../src/services/chat/history/toLocal.js'
import { readServerSentEvents } from '../src/services/api/sse.js'
import type { AssistantMessage, Session, UserMessage } from '../src/services/chat/types.js'

const GOOD_SVG =
  '<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="200" height="120" fill="#3b82f6"/><text x="20" y="60" font-size="24">教学图解</text></svg>'

// ---------- parseSvgIllustration ----------

test('parseSvgIllustration：仅剥离最外层 ```svg / ``` 围栏，其余零修补', () => {
  assert.equal(parseSvgIllustration('```svg\n' + GOOD_SVG + '\n```'), GOOD_SVG)
  assert.equal(parseSvgIllustration('```\n' + GOOD_SVG + '\n```'), GOOD_SVG)
  assert.equal(parseSvgIllustration('```svg\n<svg viewBox="0 0 600 400"><text font-size="24">未闭合'), null)
})

// ---------- extractSvgBlock / 散文包裹提取（TD-035） ----------

test('extractSvgBlock：散文前后包裹提取首个完整块，边界防 <svgx 误匹配', () => {
  assert.equal(extractSvgBlock('以下是 SVG 图解：\n' + GOOD_SVG + '\n希望对你有帮助'), GOOD_SVG)
  assert.equal(extractSvgBlock('前缀文字' + GOOD_SVG + '尾注'), GOOD_SVG)
  assert.equal(extractSvgBlock('<svgx>不是</svgx>' + GOOD_SVG), GOOD_SVG)
  assert.equal(extractSvgBlock('<div><svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg></div>'), '<svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>')
})

test('extractSvgBlock：多块并存取第一个；无完整闭合返回 null', () => {
  const other = '<svg viewBox="0 0 100 100"><rect width="10" height="10"/></svg>'
  assert.equal(extractSvgBlock('甲' + GOOD_SVG + '乙' + other + '丙'), GOOD_SVG)
  assert.equal(extractSvgBlock('只有开标签 <svg viewBox="0 0 600 400"> 没有闭合'), null)
  assert.equal(extractSvgBlock('只有闭合 </svg> 没有开标签'), null)
  assert.equal(extractSvgBlock(''), null)
  assert.equal(extractSvgBlock('<svg'), null)
})

test('parseSvgIllustration：散文 / 围栏包裹经提取放行，提取后仍过原大小与安全检查', () => {
  // 散文包裹与「散文+围栏」两种形态都能提取。
  assert.equal(parseSvgIllustration('以下是根据讲解要点生成的教学 SVG 图解：\n' + GOOD_SVG + '\n图解完毕。'), GOOD_SVG)
  assert.equal(parseSvgIllustration('这是图解：\n```svg\n' + GOOD_SVG + '\n```'), GOOD_SVG)
  // 多 svg 取第一个。
  const other = '<svg viewBox="0 0 100 100"><rect width="10" height="10"/></svg>'
  assert.equal(parseSvgIllustration('甲' + GOOD_SVG + '乙' + other), GOOD_SVG)
  // 提取结果仍受 256KB 上限约束。
  const oversizedBlock = `<svg viewBox="0 0 600 400">${'a'.repeat(SVG_MAX_CHARS)}</svg>`
  assert.equal(parseSvgIllustration('说明' + oversizedBlock + '说明'), null)
  // 提取出的含脚本块仍会被机器审查拦截（防线不变）。
  const evil = '说明文字<svg viewBox="0 0 600 400"><script>alert(1)</script></svg>尾注'
  const extracted = parseSvgIllustration(evil)
  assert.equal(extracted, '<svg viewBox="0 0 600 400"><script>alert(1)</script></svg>')
  assert.equal(extracted !== null && reviewSvgMarkup(extracted).pass, false)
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
  assert.equal(user.length <= 26_000, true)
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

test('生成与审查共用同一结构化摘录：1500 字 answer 两侧逐字节相等且为 1000 字', () => {
  const answer = '甲'.repeat(1500)
  const question = '冷锋与暖锋区别？'
  const input = { question, answer, priorContext: ['前文摘录'] }
  const genUser = JSON.parse(buildSvgGeneratePrompt(input).user) as { answer: string; question: string }
  const revUser = JSON.parse(buildSvgReviewPrompt(input, GOOD_SVG).user) as {
    context: { answer: string; question: string }
  }
  assert.equal(genUser.answer.length, 1000)
  assert.equal(revUser.context.answer.length, 1000)
  assert.equal(genUser.answer, revUser.context.answer)
  assert.equal(genUser.question, revUser.context.question)
})

test('buildSvgGeneratePrompt 修订顺序与预算：20k 草稿 + 2k fixHints 不挤掉意见与修订指令', () => {
  const draftPrefix = '<svg viewBox="0 0 720 480">'
  const draftSuffix = '</svg>'
  const priorDraft =
    draftPrefix +
    'x'.repeat(SVG_DRAFT_MAX_CHARS - draftPrefix.length - draftSuffix.length) +
    draftSuffix
  assert.equal(priorDraft.length, SVG_DRAFT_MAX_CHARS)
  const fixHints = '修'.repeat(2_000)
  const { user } = buildSvgGeneratePrompt(
    { question: '问'.repeat(1_000), answer: '答'.repeat(1_000), priorContext: [] },
    priorDraft,
    { issues: Array.from({ length: 8 }, (_, i) => `问题${i}：` + 'x'.repeat(290)), fixHints }
  )
  assert.equal(user.length <= 26_000, true)
  assert.equal(user.includes(fixHints), true)
  assert.equal(user.includes('上一版草稿存在上述问题，请保留正确部分、按意见修正后重新输出完整 SVG。'), true)
  const contextIdx = user.indexOf('"task":"teaching_svg"')
  const issuesIdx = user.indexOf('"issues"')
  const instructionIdx = user.indexOf('上一版草稿存在上述问题')
  const draftIdx = user.indexOf('rejectedDraft')
  assert.equal(contextIdx >= 0 && contextIdx < issuesIdx && issuesIdx < instructionIdx && instructionIdx < draftIdx, true)
  assert.equal(user.endsWith('}'), false)
})

test('buildSvgReviewPrompt：独立审查者 system，上下文与 SVG 进 user', () => {
  const { system, user } = buildSvgReviewPrompt({ question: '冷暖锋', answer: '要点', priorContext: [] }, GOOD_SVG, ['旧意见'])
  assert.equal(system.includes('独立的 SVG 教学图解审查者'), true)
  assert.equal(user.includes('冷暖锋'), true)
  assert.equal(user.includes('旧意见'), true)
})

// ---------- 机器审查 20k / font-size 与字号纯函数 ----------

const svgOfExactLength = (target: number, textTag: string): string => {
  const prefix = '<svg viewBox="0 0 720 480" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="200" height="100"/>'
  const suffix = '</svg>'
  const fillLen = target - prefix.length - textTag.length - suffix.length
  assert.equal(fillLen >= 7, true)
  const comment = '<!--' + 'a'.repeat(fillLen - 7) + '-->'
  return prefix + textTag + comment + suffix
}

test('reviewSvgMarkup：20000 字放行边界与 20001 字打回（issue 明确含 20000）', () => {
  const textTag = '<text x="20" y="40" font-size="24">字号合规</text>'
  const exact = svgOfExactLength(20_000, textTag)
  assert.equal(exact.length, 20_000)
  assert.equal(reviewSvgMarkup(exact).pass, true)

  const over = exact.replace('</svg>', 'x</svg>')
  assert.equal(over.length, 20_001)
  const verdict = reviewSvgMarkup(over)
  assert.equal(verdict.pass, false)
  assert.equal(verdict.issues.some((issue) => issue.includes('20000')), true)
  // 关循环路径只做安全底线，不受 20k 审美上限影响（保持 A-04b 口径）。
  assert.equal(reviewSvgSafetyMarkup(over).pass, true)
})

test('reviewSvgMarkup：缺 font-size 的 <text> 打回并列出文本摘要；findTextsMissingFontSize 准确', () => {
  const svg =
    '<svg viewBox="0 0 720 480"><rect x="10" y="10" width="100" height="50"/>' +
    '<text x="20" y="40">未标字号节点甲</text>' +
    '<text x="20" y="80" font-size="24">已标字号</text></svg>'
  assert.deepEqual(findTextsMissingFontSize(svg), ['未标字号节点甲'])
  const verdict = reviewSvgMarkup(svg)
  assert.equal(verdict.pass, false)
  assert.equal(verdict.issues.some((issue) => issue.includes('未标字号节点甲') && issue.includes('font-size')), true)
  assert.equal(reviewSvgSafetyMarkup(svg).pass, true)
})

test('手机等效字号纯函数：缺 attr 按 16 计；760 宽 + 24px 过、22px 不过', () => {
  assert.equal(resolveSvgFontSize(null), 16)
  assert.equal(resolveSvgFontSize('abc'), 16)
  assert.equal(resolveSvgFontSize('24px'), 24)
  const fallback = computeMobileFontSize([null], 720)
  assert.equal(fallback.minFont, 16)
  assert.equal(fallback.pass, false)

  const ok = computeMobileFontSize(['24'], 760)
  assert.equal(Number(ok.mobileFont.toFixed(1)), 10.4)
  assert.equal(ok.pass, true)

  const tooSmall = computeMobileFontSize(['22'], 760)
  assert.equal(Number(tooSmall.mobileFont.toFixed(1)), 9.6)
  assert.equal(tooSmall.pass, false)
})

test('buildSvgFailInfo：条数/字数上限与超 4KB 先丢 fixHints 再截短 issues，且不含草稿', () => {
  const job = { genAttempt: 4, reviewPoolLeft: 2, machinePoolLeft: 0, reviewMeta: { attempts: 2, score: 35 } }
  const capped = buildSvgFailInfo({
    reason: 'machine_rejected_exhausted',
    stage: 'probe',
    job,
    issues: ['长问题：' + 'x'.repeat(400), ...Array.from({ length: 9 }, (_, i) => `问题${i}：` + 'y'.repeat(110))],
    fixHints: '修'.repeat(2_500),
    at: 1_700_000_000_000,
  })
  assert.equal(capped.issues.length, 8)
  assert.equal(capped.issues[0].length, 300)
  assert.equal(capped.issues.every((issue) => issue.length <= 300), true)
  assert.equal(capped.fixHints.length, 2_000)
  assert.equal(JSON.stringify(capped).length <= 4_096, true)
  assert.equal('svg' in capped, false)

  const droppedHints = buildSvgFailInfo({
    reason: 'review_rejected_exhausted',
    stage: 'ai',
    job,
    issues: Array.from({ length: 8 }, (_, i) => `第${i}条` + 'y'.repeat(297)),
    fixHints: '修'.repeat(2_000),
    at: 1_700_000_000_000,
  })
  assert.equal(droppedHints.fixHints, '')
  assert.equal(droppedHints.issues.length, 8)
  assert.equal(droppedHints.issues[0].length, 300)
  assert.equal(JSON.stringify(droppedHints).length <= 4_096, true)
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
    '<svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg"><defs><g id="box"><rect width="20" height="20"/></g></defs><use href="#box" x="10" y="10"/><use xlink:href="#box" x="50" y="10"/><text x="10" y="80" font-size="24">ok</text></svg>'
  assert.deepEqual(securitySvgGuard(useSvg), { ok: true })
  assert.equal(reviewSvgMarkup(useSvg).pass, true)
})
