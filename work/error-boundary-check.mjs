// ErrorBoundary 真实 Chromium 压测（TD-018/TD-019 验收）。
//
// 流程：
//   1. 用 rspack 把 work/harness-src/entry.tsx 编译到 work/.tmp/eb-harness/（不进正式 dist）；
//   2. 静态托管该夹具目录，Playwright 起真实 Chromium：
//      - 根边界抛错 → 兜底「应用出现错误」，root 非空；
//      - 消息边界抛错 → 兜底「消息渲染出错」，兄弟内容仍在；
//      - 复制诊断后断言含 react-boundary / 方法名，且不含预埋假 Key、Authorization、Cookie、正文、查询串；
//   3. 结束清理临时产物。
//
// 不使用 jsdom；不向正式产品注入测试后门。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { startStaticServer, launchBrowser, repoRoot } from './_lib.mjs'

const here = path.join(repoRoot, 'work')
const tmpDir = path.join(here, '.tmp', 'eb-harness')
const webNodeModules = path.join(repoRoot, 'web', 'node_modules')
const require = createRequire(path.join(webNodeModules, 'package.json'))
const { rspack, HtmlRspackPlugin } = require('@rspack/core')

const targets = ['chrome >= 80']

async function compileHarness() {
  fs.rmSync(tmpDir, { recursive: true, force: true })
  const cssLoader = { loader: 'builtin:lightningcss-loader', options: { targets } }
  const compiler = rspack({
    mode: 'development',
    entry: path.join(here, 'harness-src', 'entry.tsx'),
    output: { path: tmpDir, filename: 'static/js/[name].js', publicPath: 'auto', clean: true },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      extensionAlias: { '.js': ['.ts', '.tsx', '.js'] },
      modules: ['node_modules', webNodeModules],
    },
    module: {
      parser: { 'css/module': { namedExports: false } },
      rules: [
        { test: /\.module\.css$/, type: 'css/module', use: [cssLoader] },
        { test: /\.css$/, exclude: /\.module\.css$/, type: 'css', use: [cssLoader] },
        {
          test: /\.(j|t)sx?$/,
          exclude: /[\\/]node_modules[\\/]/,
          loader: 'builtin:swc-loader',
          options: {
            jsc: {
              parser: { syntax: 'typescript', tsx: true },
              transform: { react: { runtime: 'automatic', development: true } },
            },
            env: { targets },
          },
          type: 'javascript/auto',
        },
      ],
    },
    plugins: [new HtmlRspackPlugin({ template: path.join(here, 'harness-src', 'index.html') })],
    performance: { hints: false },
  })

  const stats = await new Promise((resolve, reject) =>
    compiler.run((err, s) => (err ? reject(err) : resolve(s)))
  )
  if (stats.hasErrors()) {
    console.error(stats.toString({ colors: false }))
    process.exit(1)
  }
}

const FAKE = {
  apiKey: 'sk-test-fake-1234567890',
  token: 'gho_fake1234567890abcdef',
  body: 'secret-body-9f2',
}

async function main() {
  await compileHarness()
  const { server, port } = await startStaticServer(tmpDir)
  const { browser, context, page } = await launchBrowser({})
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])

  const failures = []
  const check = (cond, label) => {
    console.log(`${cond ? 'PASS' : 'FAIL'} | ${label}`)
    if (!cond) failures.push(label)
  }

  try {
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' })
    await page.waitForSelector('[data-testid="root-section"] [role="alert"]', { timeout: 10000 })
    await page.waitForSelector('[data-testid="message-section"] [role="alert"]', { timeout: 5000 })

    // 根边界：兜底文案 + root 非空
    const rootText = await page.locator('[data-testid="root-section"]').innerText()
    check(rootText.includes('应用出现错误'), '根边界兜底显示「应用出现错误」')
    const rootHtml = await page.locator('[data-testid="root-section"]').innerHTML()
    check(rootHtml.length > 0, '根边界兜底区域非空（未整树卸载成纯白）')

    // 消息边界：兜底文案 + 兄弟内容仍在
    const msgText = await page.locator('[data-testid="message-section"]').innerText()
    check(msgText.includes('消息渲染出错'), '消息边界兜底显示「消息渲染出错」')
    const sibling = await page.locator('[data-testid="sibling"]').innerText()
    check(sibling.includes('兄弟内容仍在'), '消息边界抛错后兄弟内容仍在')

    // 诊断文本：含边界类型与方法名，不含预埋假凭据/正文/查询串
    const diagnostics = await page.evaluate(() => window.__getDiagnostics())
    check(diagnostics.includes('react-boundary'), '诊断含 react-boundary 边界类型')
    check(diagnostics.includes('RootBoomMethod'), '诊断含根边界错误方法名')
    check(diagnostics.includes('MsgBoomMethod'), '诊断含消息边界错误方法名')
    for (const banned of [FAKE.apiKey, FAKE.token, FAKE.body, 'api_key=', 'Authorization', 'Cookie']) {
      check(!diagnostics.includes(banned), `诊断不含 ${banned}`)
    }

    // 真实点击消息边界的「复制诊断信息」，读剪贴板复核
    await page
      .locator('[data-testid="message-section"] [role="alert"] button', { hasText: '复制诊断信息' })
      .click()
    await page.waitForTimeout(200)
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())
    check(clipboard.includes('react-boundary'), '剪贴板诊断含 react-boundary')
    check(!clipboard.includes(FAKE.apiKey), '剪贴板不含假 Key')
  } catch (error) {
    failures.push(String(error))
  } finally {
    await browser.close()
    server.close()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }

  console.log(failures.length ? `EB_CHECK: FAIL (${failures.length})` : 'EB_CHECK: PASS')
  if (failures.length) {
    for (const f of failures) console.error(' -', f)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
