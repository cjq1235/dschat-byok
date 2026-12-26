// 比对 shell-android/app/src/main/assets/web 与 web/dist 文件哈希一致性；
// 输出一致 / 缺失 / 多出 / 哈希不一致，退出码 0 表示完全一致，1 表示存在不一致。
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(here, '..')
const distDir = path.join(repoRoot, 'web', 'dist')
const assetsDir = path.join(repoRoot, 'shell-android', 'app', 'src', 'main', 'assets', 'web')

const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')

const listFiles = (dir) => {
  const out = new Map()
  if (!fs.existsSync(dir)) return out
  const walk = (d, rel) => {
    for (const name of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, name.name)
      const r = rel ? `${rel}/${name.name}` : name.name
      if (name.isDirectory()) walk(p, r)
      else out.set(r, hash(p))
    }
  }
  walk(dir, '')
  return out
}

const dist = listFiles(distDir)
const assets = listFiles(assetsDir)

const missing = [...dist.keys()].filter((f) => !assets.has(f))
const extra = [...assets.keys()].filter((f) => !dist.has(f))
const mismatch = [...dist.keys()].filter((f) => assets.has(f) && assets.get(f) !== dist.get(f))

console.log(`dist 文件数: ${dist.size}`)
console.log(`assets 文件数: ${assets.size}`)
if (missing.length) console.log('缺失:', missing.join(', '))
if (extra.length) console.log('多出:', extra.join(', '))
if (mismatch.length) console.log('哈希不一致:', mismatch.join(', '))

const ok = missing.length === 0 && extra.length === 0 && mismatch.length === 0
console.log(ok ? 'VERIFY_OK: assets/web 与 web/dist 哈希一致' : 'VERIFY_FAIL: 存在不一致')

// TD-009：核验产物内带上第三方许可证（dist 与壳 assets 均需存在 NOTICE 与清单）。
const licenseFiles = ['licenses/NOTICE.md', 'licenses/licenses.json']
const licenseMissing = licenseFiles.filter(
  (f) => !dist.has(f) || !assets.has(f)
)
if (licenseMissing.length) {
  console.log('VERIFY_FAIL: 缺少许可证文件:', licenseMissing.join(', '))
  process.exit(1)
}
console.log('VERIFY_OK: 第三方许可证已随产物分发（licenses/NOTICE.md, licenses/licenses.json）')

process.exit(ok ? 0 : 1)
