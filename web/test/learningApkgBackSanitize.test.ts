import test from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeAnkiBackField } from '../src/learning/services/apkg/apkgBackSanitize.js'
import { mapCardsToApkg } from '../src/learning/services/apkg/apkgMapping.js'
import { composeFieldsWithAttachments } from '../src/learning/services/apkg/apkgMedia.js'
import { makeCard } from './learningFixtures.js'

/**
 * TD-032 backText 字段级白名单转义（方案 §2.4.5 用例清单）。
 * 覆盖：T1 游离符三形态、非白名单标签注入面、`a`/`img` 属性白名单、
 * 实体感知、非法 `<` 起始、cloze Back Extra 同规则、映射后追加 `<img>` 不二次处理。
 */

test('TD-032：游离 < > & 三形态按文本转义（T1：带空格样本不再被剥标签吞字）', () => {
  assert.equal(sanitizeAnkiBackField('a < b & c > d'), 'a &lt; b &amp; c &gt; d')
  assert.equal(sanitizeAnkiBackField('1 < 2 且 3 > 2'), '1 &lt; 2 且 3 &gt; 2')
  // 单独出现的 `>` 同样转义。
  assert.equal(sanitizeAnkiBackField('a > b'), 'a &gt; b')
})

test('TD-032：非白名单标签整段按文本转义（script / 事件属性 / 危险协议链接）', () => {
  assert.equal(
    sanitizeAnkiBackField('<script>alert(1)</script>'),
    '&lt;script&gt;alert(1)&lt;/script&gt;'
  )
  assert.equal(
    sanitizeAnkiBackField('<img src="x.png" onerror="alert(1)">'),
    '&lt;img src="x.png" onerror="alert(1)"&gt;'
  )
  assert.equal(
    sanitizeAnkiBackField('<a href="javascript:alert(1)">x</a>'),
    '&lt;a href="javascript:alert(1)"&gt;x</a>'
  )
  assert.equal(
    sanitizeAnkiBackField('<a href="data:text/html,x">x</a>'),
    '&lt;a href="data:text/html,x"&gt;x</a>'
  )
  // 白名单外的自定义 / 结构标签同样转义。
  assert.equal(
    sanitizeAnkiBackField('<section class="x">y</section>'),
    '&lt;section class="x"&gt;y&lt;/section&gt;'
  )
  // `<img>` src 不匹配 media_N 白名单 → 整段转义。
  assert.equal(
    sanitizeAnkiBackField('<img src="https://evil/x.png">'),
    '&lt;img src="https://evil/x.png"&gt;'
  )
  assert.equal(sanitizeAnkiBackField('<img src="media_a.png">'), '&lt;img src="media_a.png"&gt;')
  assert.equal(sanitizeAnkiBackField('<img src="media_0.exe">'), '&lt;img src="media_0.exe"&gt;')
  assert.equal(sanitizeAnkiBackField('<img src="media_0.PNG">'), '&lt;img src="media_0.PNG"&gt;')
})

test('TD-032：img 白名单放行且剥除其余属性', () => {
  assert.equal(sanitizeAnkiBackField('<img src="media_0.png">'), '<img src="media_0.png">')
  assert.equal(sanitizeAnkiBackField('<img src="media_12.svg">'), '<img src="media_12.svg">')
  assert.equal(sanitizeAnkiBackField('<img src="media_3.jpeg">'), '<img src="media_3.jpeg">')
  assert.equal(sanitizeAnkiBackField('<img src="media_4.webp">'), '<img src="media_4.webp">')
  assert.equal(sanitizeAnkiBackField('<img src="media_5.gif">'), '<img src="media_5.gif">')
  // 其余属性一律剥除。
  assert.equal(
    sanitizeAnkiBackField('<img src="media_0.png" onerror="alert(1)" width="10">'),
    '<img src="media_0.png">'
  )
  // 标签名 / 属性名大小写不敏感。
  assert.equal(sanitizeAnkiBackField('<IMG SRC="media_0.png">'), '<img src="media_0.png">')
})

test('TD-032：a 仅放行 href 且限 https?:// / mailto:，多余属性剥除', () => {
  assert.equal(
    sanitizeAnkiBackField('<a href="https://example.com">链接</a>'),
    '<a href="https://example.com">链接</a>'
  )
  assert.equal(
    sanitizeAnkiBackField('<a href="http://example.com/path?q=1&r=2">x</a>'),
    '<a href="http://example.com/path?q=1&amp;r=2">x</a>'
  )
  assert.equal(
    sanitizeAnkiBackField('<a href="mailto:a@b.com">mail</a>'),
    '<a href="mailto:a@b.com">mail</a>'
  )
  // trim 后判定；协议大小写不敏感。
  assert.equal(
    sanitizeAnkiBackField('<a href="  HTTPS://EXAMPLE.COM  ">x</a>'),
    '<a href="HTTPS://EXAMPLE.COM">x</a>'
  )
  // 多余属性剥除；href 值中的引号 / & 做属性级转义。
  assert.equal(
    sanitizeAnkiBackField('<a href="https://e.com/?a=1&b=2" target="_blank" onclick="x()">y</a>'),
    '<a href="https://e.com/?a=1&amp;b=2">y</a>'
  )
  // href 缺失或不匹配 → 整段按文本转义（含闭合标签）。
  assert.equal(sanitizeAnkiBackField('<a name="x">y</a>'), '&lt;a name="x"&gt;y</a>')
  assert.equal(sanitizeAnkiBackField('<a href="">y</a>'), '&lt;a href=""&gt;y</a>')
  assert.equal(sanitizeAnkiBackField('<a href="ftp://x">y</a>'), '&lt;a href="ftp://x"&gt;y</a>')
  assert.equal(
    sanitizeAnkiBackField('<a href="//example.com">y</a>'),
    '&lt;a href="//example.com"&gt;y</a>'
  )
})

test('TD-032：无属性排版白名单放行、剥全部属性、闭合标签原样', () => {
  assert.equal(sanitizeAnkiBackField('<b class="x" onclick="y">粗</b>'), '<b>粗</b>')
  assert.equal(
    sanitizeAnkiBackField('<strong><em>强调</em></strong>'),
    '<strong><em>强调</em></strong>'
  )
  assert.equal(sanitizeAnkiBackField('<code>let x = 1</code>'), '<code>let x = 1</code>')
  assert.equal(
    sanitizeAnkiBackField('<blockquote cite="u">引</blockquote>'),
    '<blockquote>引</blockquote>'
  )
  // 自闭合形态保留。
  assert.equal(sanitizeAnkiBackField('a<br/>b<br>c'), 'a<br/>b<br>c')
  // 闭合标签名大小写归一；div 在排版白名单内故 `</div>` 放行。
  assert.equal(sanitizeAnkiBackField('</B>x</div>'), '</b>x</div>')
  // 白名单外闭合标签按文本转义。
  assert.equal(sanitizeAnkiBackField('x</section>'), 'x&lt;/section&gt;')
  // 非白名单开闭合配对整体按文本。
  assert.equal(sanitizeAnkiBackField('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;')
})

test('TD-032：文本节点实体感知——已存在实体不二次编码，游离 & 转义', () => {
  assert.equal(sanitizeAnkiBackField('&amp;'), '&amp;')
  assert.equal(sanitizeAnkiBackField('&lt;tag&gt;'), '&lt;tag&gt;')
  assert.equal(sanitizeAnkiBackField('&#39; &#x27; &nbsp;'), '&#39; &#x27; &nbsp;')
  assert.equal(sanitizeAnkiBackField('Tom & Jerry'), 'Tom &amp; Jerry')
  // `&` 后非合法实体（缺分号 / 单字符名）仍转义。
  assert.equal(sanitizeAnkiBackField('A & B'), 'A &amp; B')
  assert.equal(sanitizeAnkiBackField('&fake'), '&amp;fake')
  // 幂等：输出再过一遍不变。
  const once = sanitizeAnkiBackField('a < b & c > d &amp; <b>x</b>')
  assert.equal(sanitizeAnkiBackField(once), once)
})

test('TD-032：非法 < 起始按文本处理（< b、<3、行尾 <、未闭合标签、跨行标签）', () => {
  assert.equal(sanitizeAnkiBackField('a < b'), 'a &lt; b')
  assert.equal(sanitizeAnkiBackField('i <3 u'), 'i &lt;3 u')
  assert.equal(sanitizeAnkiBackField('结尾<'), '结尾&lt;')
  assert.equal(sanitizeAnkiBackField('<b 未闭合'), '&lt;b 未闭合')
  // 标签跨行 → 词法判非法，整段按文本。
  assert.equal(sanitizeAnkiBackField('<b\nclass="x">y'), '&lt;b\nclass="x"&gt;y')
  // `<3` 后的合法标签仍正常解析。
  assert.equal(sanitizeAnkiBackField('<3 <b>x</b>'), '&lt;3 <b>x</b>')
})

test('TD-032：注释 / DOCTYPE / 处理指令整段按文本转义', () => {
  assert.equal(
    sanitizeAnkiBackField('<!-- <b>注释</b> -->ok'),
    '&lt;!-- &lt;b&gt;注释&lt;/b&gt; --&gt;ok'
  )
  assert.equal(sanitizeAnkiBackField('<!DOCTYPE html>x'), '&lt;!DOCTYPE html&gt;x')
  assert.equal(sanitizeAnkiBackField('<?php echo 1 ?>x'), '&lt;?php echo 1 ?&gt;x')
  assert.equal(sanitizeAnkiBackField('<![CDATA[x]]>y'), '&lt;![CDATA[x]]&gt;y')
  // 未闭合注释退化：首个 `<` 按文本，后续内容正常扫描。
  assert.equal(sanitizeAnkiBackField('<!-- 未闭合 <b>x</b>'), '&lt;!-- 未闭合 <b>x</b>')
})

test('TD-032：映射层——qa / cloze Back Extra 同规则；card.backText 存储值不受影响', () => {
  const qa = makeCard({ backText: 'a < b & c > d' })
  const [qaNote] = mapCardsToApkg([qa]).notes
  assert.equal(qaNote.fields[1], 'a &lt; b &amp; c &gt; d')
  // 存储侧 card.backText 原值不变（sanitize 只在导出出口）。
  assert.equal(qa.backText, 'a < b & c > d')

  const cloze = makeCard({
    kind: 'cloze',
    front: '题面 ==答案==',
    backText: '补充 <i>说明</i> & 原文',
    cloze: { slots: [{ key: 's0', answer: '答案', hint: '' }] },
  })
  const [clozeNote] = mapCardsToApkg([cloze]).notes
  assert.equal(clozeNote.modelKind, 'cloze')
  assert.equal(clozeNote.fields[1], '补充 <i>说明</i> &amp; 原文')
})

test('TD-032：composeFieldsWithAttachments 追加的 <img> 在映射之后，不经 sanitize 不被二次处理', () => {
  const card = makeCard({ backText: 'a < b & c > d' })
  const [note] = mapCardsToApkg([card]).notes
  const { fields } = composeFieldsWithAttachments(note.fields, [
    { fileName: 'media_0.png', degraded: false, kind: 'image' },
  ])
  assert.equal(fields[1], 'a &lt; b &amp; c &gt; d\n<img src="media_0.png">')
})
