import test from 'node:test'
import assert from 'node:assert/strict'
import { loadWasmBinary, type WasmXhr } from '../src/learning/storage/sqlJsAdapter.js'

/** 可编程假 XHR：send() 时按预设状态触发 onload / onerror。 */
class FakeXhr implements WasmXhr {
  method = ''
  url = ''
  asyncFlag = false
  responseType = ''
  status = 0
  response: unknown = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  failOnSend = false

  open(method: string, url: string, async: boolean): void {
    this.method = method
    this.url = url
    this.asyncFlag = async
  }

  send(): void {
    if (this.failOnSend) {
      this.onerror?.()
      return
    }
    this.onload?.()
  }
}

const wasmBytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
const wasmBuffer = wasmBytes.buffer.slice(0) as ArrayBuffer
const fetchOk = async () => ({ arrayBuffer: async () => wasmBuffer.slice(0) })

test('loadWasmBinary：XHR 200 + arraybuffer 直接返回字节，不触发 fetch', async () => {
  const xhr = new FakeXhr()
  xhr.status = 200
  xhr.response = wasmBuffer.slice(0)
  let fetched = 0
  const result = await loadWasmBinary('file:///android_asset/web/sql-wasm.wasm', {
    xhrFactory: () => xhr,
    fetchLike: async () => {
      fetched += 1
      return { arrayBuffer: async () => new ArrayBuffer(0) }
    },
  })
  assert.deepEqual([...result], [...wasmBytes])
  assert.equal(fetched, 0)
  assert.equal(xhr.method, 'GET')
  assert.equal(xhr.responseType, 'arraybuffer')
  assert.equal(xhr.asyncFlag, true)
})

test('loadWasmBinary：file:// 兼容——status===0 但 response 非空也视为成功（华为 WebView 实测形态）', async () => {
  const xhr = new FakeXhr()
  xhr.status = 0
  xhr.response = wasmBuffer.slice(0)
  const result = await loadWasmBinary('file:///android_asset/web/sql-wasm.wasm', {
    xhrFactory: () => xhr,
    fetchLike: fetchOk,
  })
  assert.deepEqual([...result], [...wasmBytes])
})

test('loadWasmBinary：XHR onerror / 404 / 空响应回退 fetch', async () => {
  for (const mode of ['error', '404', 'empty'] as const) {
    const xhr = new FakeXhr()
    if (mode === 'error') {
      xhr.failOnSend = true
    } else if (mode === '404') {
      xhr.status = 404
      xhr.response = new ArrayBuffer(8)
    } else {
      xhr.status = 200
      xhr.response = new ArrayBuffer(0)
    }
    const result = await loadWasmBinary('https://example.com/x.wasm', {
      xhrFactory: () => xhr,
      fetchLike: fetchOk,
    })
    assert.deepEqual([...result], [...wasmBytes], `mode=${mode} 应回退 fetch`)
  }
})

test('loadWasmBinary：XHR 工厂抛错也回退 fetch', async () => {
  const result = await loadWasmBinary('https://example.com/x.wasm', {
    xhrFactory: () => {
      throw new Error('no xhr')
    },
    fetchLike: fetchOk,
  })
  assert.deepEqual([...result], [...wasmBytes])
})

test('loadWasmBinary：XHR 与 fetch 皆失败时上抛', async () => {
  await assert.rejects(
    loadWasmBinary('https://example.com/x.wasm', {
      xhrFactory: () => {
        const xhr = new FakeXhr()
        xhr.failOnSend = true
        return xhr
      },
      fetchLike: async () => {
        throw new TypeError('Failed to fetch')
      },
    }),
    /Failed to fetch/
  )
  // fetch 返回空 buffer 也上抛
  await assert.rejects(
    loadWasmBinary('https://example.com/x.wasm', {
      xhrFactory: () => {
        const xhr = new FakeXhr()
        xhr.failOnSend = true
        return xhr
      },
      fetchLike: async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
    }),
    /empty/
  )
})
