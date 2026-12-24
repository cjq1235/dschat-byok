// LICENSE 归集（TD-009）：把运行时直接依赖及其可解析到的传递依赖的许可证原文，
// 复制到 web/dist/licenses/，并生成 NOTICE 汇总。构建后 / 同步壳资源前执行，
// 保证 APK assets/web/licenses/ 一并带上。凭据纪律：本脚本不触碰任何 API Key。
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(here, '..')
const webDir = path.join(repoRoot, 'web')
const nodeModules = path.join(webDir, 'node_modules')
const distLicenses = path.join(webDir, 'dist', 'licenses')

const pkg = JSON.parse(fs.readFileSync(path.join(webDir, 'package.json'), 'utf8'))

// 仅运行时依赖；@types 等类型包与 devDependencies 不进产物许可证清单。
const directDeps = Object.keys(pkg.dependencies ?? {}).filter(
  (name) => !name.startsWith('@types/')
)

const LICENSE_FILES = [
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
  'LICENSE-MIT',
  'LICENSE.APACHE',
  'LICENSE.APACHE-2.0',
  'COPYING',
  'COPYING.md',
  'NOTICE',
  'LICENCE',
  'license',
]

const slugify = (name) => name.replace(/^@/, '').replace(/\//g, '__')

/** 在 pnpm/npm 布局下解析包目录：优先顶层 hoisted，其次 .pnpm 目录。 */
function resolvePackageDir(name) {
  const top = path.join(nodeModules, name)
  if (fs.existsSync(path.join(top, 'package.json'))) {
    return fs.realpathSync(top)
  }
  const pnpmDir = path.join(nodeModules, '.pnpm')
  if (fs.existsSync(pnpmDir)) {
    const prefix = `${name}@`
    for (const entry of fs.readdirSync(pnpmDir)) {
      if (entry.startsWith(prefix)) {
        const candidate = path.join(pnpmDir, entry, 'node_modules', name)
        if (fs.existsSync(path.join(candidate, 'package.json'))) {
          return fs.realpathSync(candidate)
        }
      }
    }
  }
  return null
}

function readLicenseId(pkgJson) {
  const license = pkgJson.license
  if (!license) return 'UNKNOWN'
  if (typeof license === 'string') return license
  if (typeof license === 'object') return license.type ?? license.name ?? 'UNKNOWN'
  return 'UNKNOWN'
}

function findLicenseFile(dir) {
  for (const file of LICENSE_FILES) {
    const candidate = path.join(dir, file)
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

const collected = new Map() // name -> { version, licenseId, file }
const visited = new Set()

function collect(name, depth) {
  if (visited.has(name) || depth > 6) return
  if (name.startsWith('@types/')) return
  visited.add(name)
  const dir = resolvePackageDir(name)
  if (!dir) return
  let pkgJson
  try {
    pkgJson = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  } catch {
    return
  }
  const licenseId = readLicenseId(pkgJson)
  const licenseFile = findLicenseFile(dir)
  collected.set(name, { version: pkgJson.version ?? 'unknown', licenseId, licenseFile, dir })

  for (const dep of Object.keys(pkgJson.dependencies ?? {})) {
    collect(dep, depth + 1)
  }
}

for (const name of directDeps) {
  collect(name, 0)
}

fs.rmSync(distLicenses, { recursive: true, force: true })
fs.mkdirSync(distLicenses, { recursive: true })

const rows = []
let missingLicenseFile = []

for (const [name, info] of [...collected.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const slug = slugify(name)
  const outDir = path.join(distLicenses, slug)
  fs.mkdirSync(outDir, { recursive: true })
  if (info.licenseFile) {
    const base = path.basename(info.licenseFile)
    fs.copyFileSync(info.licenseFile, path.join(outDir, base))
    rows.push({ name, version: info.version, license: info.licenseId, file: base })
  } else {
    // 无独立许可证文件时，落一份记录 SPDX 标识的占位说明，避免静默缺许可证。
    const note = [
      `Package: ${name}`,
      `Version: ${info.version}`,
      `License: ${info.licenseId}`,
      `（该包未在仓库内附带独立 LICENSE 文件，许可证标识取自 package.json。）`,
      '',
    ].join('\n')
    fs.writeFileSync(path.join(outDir, 'LICENSE'), note, 'utf8')
    rows.push({ name, version: info.version, license: info.licenseId, file: 'LICENSE（占位）' })
    missingLicenseFile.push(name)
  }
}

const noticeLines = [
  '# Third-Party Licenses',
  '',
  '本应用打包了以下第三方开源依赖，许可证原文（或 SPDX 标识说明）复制于对应子目录。',
  '本项目自身代码不附带第三方许可证；凭据不随产物分发。',
  '',
  '| Package | Version | License | 许可证文件 |',
  '| --- | --- | --- | --- |',
  ...rows.map((r) => `| ${r.name} | ${r.version} | ${r.license} | ${r.file} |`),
  '',
]
fs.writeFileSync(path.join(distLicenses, 'NOTICE.md'), noticeLines.join('\n'), 'utf8')
fs.writeFileSync(
  path.join(distLicenses, 'licenses.json'),
  JSON.stringify({ generatedBy: 'work/collect-licenses.mjs', packages: rows }, null, 2),
  'utf8'
)

console.log(`LICENSE 归集完成：${rows.length} 个包 -> ${path.relative(repoRoot, distLicenses)}`)
if (missingLicenseFile.length) {
  console.log('提示：以下包未附带独立 LICENSE 文件（已落 SPDX 占位说明）：', missingLicenseFile.join(', '))
}
// 直接依赖必须都有许可证记录；缺失则退出非零，便于门禁拦截。
const missingDirect = directDeps.filter((name) => !collected.has(name))
if (missingDirect.length) {
  console.error('error：以下直接依赖未能解析许可证：', missingDirect.join(', '))
  process.exit(1)
}
