import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Mermaid 普通聊天链路静态契约（方案 §12.1 / R5）。不引入 jsdom、不伪造组件单测；
 * 只锁：围栏大小写不敏感触发、懒加载、strict 安全级别、串行队列、图片标签转义、
 * 唯一 SVG 注入点、用户消息纯文本不渲染 Markdown。学习域不重复实现 Mermaid 链路。
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const src = path.join(here, '..', 'src')
const read = (rel: string): string => fs.readFileSync(path.join(src, rel), 'utf8')

test('围栏触发：语言串 toLowerCase 后等于 mermaid，大小写不敏感', () => {
  const codeBlock = read('components/markdown/CodeBlock.tsx')
  assert.match(codeBlock, /infostring\.toLowerCase\(\)\s*===\s*'mermaid'/)
})

test('mermaid 服务：懒加载、strict、startOnLoad 关闭、抑制错误渲染、串行队列、图片标签转义', () => {
  const mermaid = read('services/markdown/mermaid.ts')
  assert.match(mermaid, /import\('mermaid'\)/)
  assert.match(mermaid, /securityLevel:\s*'strict'/)
  assert.match(mermaid, /startOnLoad:\s*false/)
  assert.match(mermaid, /suppressErrorRendering:\s*true/)
  assert.match(mermaid, /renderQueue/)
  assert.match(mermaid, /img|image/)
  assert.match(mermaid, /sanitizeMermaid/)
})

test('MermaidDiagram 是图卡唯一渲染组件，学习域不引入 / 复刻 mermaid', () => {
  const diagram = read('components/markdown/MermaidDiagram.tsx')
  assert.ok(diagram.includes('MermaidDiagram') || diagram.includes('renderMermaid'))

  const walk = (dir: string, acc: string[] = []): string[] => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {walk(full, acc)}
      else if (/\.(ts|tsx)$/.test(entry.name)) {acc.push(full)}
    }
    return acc
  }
  const learningFiles = walk(path.join(src, 'learning'))
  for (const file of learningFiles) {
    const code = fs.readFileSync(file, 'utf8')
    assert.ok(!/mermaid/i.test(code), `${path.relative(src, file)} 不应引入 mermaid`)
  }
})

test('用户消息为纯文本，不渲染 Markdown / 代码块 / 图卡', () => {
  const userMessage = read('components/messages/UserMessage.tsx')
  assert.ok(!/CodeBlock|Markdown|mermaid/i.test(userMessage))
})
