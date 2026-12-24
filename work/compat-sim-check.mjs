// 兼容垫片模拟实跑（TD-018 验收）。
//
// 在页面脚本执行前用 addInitScript 删除 Object.hasOwn / Array.prototype.at / Object.fromEntries，
// 再加载真实 web/dist 应用；main.tsx 启动即 installCompatPolyfills()，随后断言：
//   - 三个方法在垫片安装后均存在且行为正确（不抛 TypeError）；
//   - 欢迎页无未捕获错误。
//
// 边界：这只覆盖应用源码用到的运行时方法垫片；node_modules vendor chunk 的现代语法仍属 TD-020，
// 本脚本不模拟旧内核语法解析，也不替代真机 WebView 结论。
import { startStaticServer, launchBrowser, DEFAULT_DIST } from './_lib.mjs'

async function main() {
  const { server, port } = await startStaticServer(DEFAULT_DIST)
  const { browser, page, pageErrors } = await launchBrowser({})

  await page.addInitScript(() => {
    // 模拟老内核缺失这些运行时方法；垫片由应用启动代码补齐。
    delete Object.hasOwn
    delete Array.prototype.at
    delete Object.fromEntries
  })

  const failures = []
  const check = (cond, label) => {
    console.log(`${cond ? 'PASS' : 'FAIL'} | ${label}`)
    if (!cond) failures.push(label)
  }

  try {
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' })
    await page.waitForSelector('textarea', { timeout: 10000 })

    const probe = await page.evaluate(() => ({
      methodsPresent:
        typeof Object.hasOwn === 'function' &&
        typeof Array.prototype.at === 'function' &&
        typeof Object.fromEntries === 'function',
      hasOwn: Object.hasOwn({ x: 1 }, 'x'),
      at: [1, 2].at(-1),
      fromEntries: Object.fromEntries([['a', 1], ['b', 2]]),
    }))

    check(probe.methodsPresent, '垫片安装后三个方法均存在')
    check(probe.hasOwn === true, 'Object.hasOwn 垫片行为正确')
    check(probe.at === 2, 'Array.prototype.at 垫片行为正确')
    check(probe.fromEntries.a === 1 && probe.fromEntries.b === 2, 'Object.fromEntries 垫片行为正确')
    check(pageErrors.length === 0, `欢迎页无未捕获错误（pageerror=${pageErrors.length}）`)
  } catch (error) {
    failures.push(String(error))
  } finally {
    await browser.close()
    server.close()
  }

  console.log(failures.length ? `COMPAT_SIM: FAIL (${failures.length})` : 'COMPAT_SIM: PASS')
  if (failures.length) {
    for (const f of failures) console.error(' -', f)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
