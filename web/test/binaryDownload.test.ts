import test from 'node:test'
import assert from 'node:assert/strict'
import {
  APKG_MIME,
  ZIP_MIME,
  BINARY_DOWNLOAD_MAX_BYTES,
  binaryMimeForFileName,
  bytesToBase64,
  isAllowedBinaryDownload,
  prepareBinaryDownload,
  saveBinaryOrDownload,
  type BinaryDownloadBridge,
} from '../src/services/download/binaryDownload.js'

const bytes = (...values: number[]) => new Uint8Array(values)

test('binaryMimeForFileName：.apkg / .zip 白名单配对，其余拒绝', () => {
  assert.equal(binaryMimeForFileName('a.apkg'), APKG_MIME)
  assert.equal(binaryMimeForFileName('A.APKG'), APKG_MIME)
  assert.equal(binaryMimeForFileName('deepseek_data-2026-01-01.zip'), ZIP_MIME)
  assert.equal(binaryMimeForFileName('a.png'), null)
  assert.equal(binaryMimeForFileName('a.apkg.exe'), null)
  assert.equal(binaryMimeForFileName('apkg'), null)
})

test('isAllowedBinaryDownload：文件名正则 + 扩展名↔MIME 配对', () => {
  assert.equal(isAllowedBinaryDownload('deepchat-cards-20260101.apkg', APKG_MIME), true)
  assert.equal(isAllowedBinaryDownload('deepseek_data-2026-01-01.zip', ZIP_MIME), true)
  // MIME 错配拒绝
  assert.equal(isAllowedBinaryDownload('a.apkg', ZIP_MIME), false)
  assert.equal(isAllowedBinaryDownload('a.zip', APKG_MIME), false)
  // 文件名非法拒绝
  assert.equal(isAllowedBinaryDownload('.hidden.apkg', APKG_MIME), false)
  assert.equal(isAllowedBinaryDownload('a b.apkg', APKG_MIME), false)
  assert.equal(isAllowedBinaryDownload('a/b.apkg', APKG_MIME), false)
  assert.equal(isAllowedBinaryDownload(`${'a'.repeat(129)}.apkg`, APKG_MIME), false)
})

test('bytesToBase64：分块编码与 Buffer 参考实现逐字节一致（含跨 0x8000 边界）', () => {
  const small = bytes(0, 1, 2, 250, 255)
  assert.equal(bytesToBase64(small), Buffer.from(small).toString('base64'))
  // 0x8000 边界两侧 + 尾块
  const big = new Uint8Array(0x8000 * 2 + 17)
  for (let i = 0; i < big.length; i += 1) {
    big[i] = i % 256
  }
  assert.equal(bytesToBase64(big), Buffer.from(big).toString('base64'))
})

test('prepareBinaryDownload：合法 .apkg 产出 base64 与原文字节一致', () => {
  const raw = bytes(80, 75, 3, 4, 0, 255)
  const prepared = prepareBinaryDownload('cards.apkg', APKG_MIME, raw)
  assert.equal(prepared.fileName, 'cards.apkg')
  assert.equal(prepared.mimeType, APKG_MIME)
  assert.equal(prepared.sizeBytes, raw.length)
  assert.deepEqual([...Buffer.from(prepared.base64, 'base64')], [...raw])
})

test('prepareBinaryDownload：非法文件名 / MIME 错配 / 超 50MB 均抛错不截断', () => {
  assert.throws(() => prepareBinaryDownload('a.png', APKG_MIME, bytes(1)))
  assert.throws(() => prepareBinaryDownload('a.apkg', ZIP_MIME, bytes(1)))
  assert.throws(() => prepareBinaryDownload('bad name.apkg', APKG_MIME, bytes(1)))
  const oversized = new Uint8Array(BINARY_DOWNLOAD_MAX_BYTES + 1)
  assert.throws(() => prepareBinaryDownload('big.apkg', APKG_MIME, oversized))
  // 边界：恰好 50MB 放行
  const exact = new Uint8Array(BINARY_DOWNLOAD_MAX_BYTES)
  assert.equal(prepareBinaryDownload('exact.apkg', APKG_MIME, exact).sizeBytes, BINARY_DOWNLOAD_MAX_BYTES)
})

test('saveBinaryOrDownload：桥存在走 saveBinaryFile(fileName, mimeType, base64)，不触浏览器下载', () => {
  const calls: { name: string; mime: string; base64: string }[] = []
  const bridge: BinaryDownloadBridge = {
    saveBinaryFile: (name, mime, base64) => {
      calls.push({ name, mime, base64 })
      return true
    },
  }
  let downloaded = 0
  const channel = saveBinaryOrDownload('x.apkg', APKG_MIME, bytes(1, 2, 3), {
    bridge,
    downloadBlob: () => {
      downloaded += 1
    },
  })
  assert.equal(channel, 'bridge')
  assert.equal(downloaded, 0)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'x.apkg')
  assert.equal(calls[0].mime, APKG_MIME)
  assert.deepEqual([...Buffer.from(calls[0].base64, 'base64')], [1, 2, 3])
})

test('saveBinaryOrDownload：无桥 / 桥缺 saveBinaryFile 时回退浏览器下载', () => {
  const seen: { name: string; type: string; size: number }[] = []
  const downloadBlob = (blob: Blob, fileName: string) => {
    seen.push({ name: fileName, type: blob.type, size: blob.size })
  }
  // bridge=null 显式关闭
  assert.equal(
    saveBinaryOrDownload('h.zip', ZIP_MIME, bytes(9, 9), { bridge: null, downloadBlob }),
    'browser'
  )
  // 桥对象存在但没有 saveBinaryFile（旧壳只有 saveTextFile）
  assert.equal(
    saveBinaryOrDownload('h.zip', ZIP_MIME, bytes(9, 9), { bridge: {}, downloadBlob }),
    'browser'
  )
  assert.equal(seen.length, 2)
  assert.equal(seen[0].name, 'h.zip')
  assert.equal(seen[0].type, ZIP_MIME)
  assert.equal(seen[0].size, 2)
})
