/**
 * sql.js 浏览器适配（ADR-004：副作用收口适配层；TD-018：init 失败显式上抛，不白屏）。
 *
 * - 懒加载 `sql.js/dist/sql-wasm-browser.js`（浏览器构建，不进静态首包）；
 * - `locateFile` 指向 rspack 作为 asset/resource 产出的 wasm 显式 URL，避免壳内按脚本相对路径找包；
 * - 导出 `createSqlJsPort()` 供组装层注入；`probeSqlWasm()` 做能力探测，失败回退禁用入口。
 */

import type { SqlitePort, SqliteDb } from '../ports/sqlitePort.js'

type SqlJsDatabase = {
  exec(sql: string): { columns: string[]; values: unknown[][] }[]
  run(sql: string, params?: readonly unknown[]): void
  export(): Uint8Array
  close(): void
}

type SqlJsModule = { Database: new (buffer?: Uint8Array) => SqlJsDatabase }

/** XHR 最小结构面（默认 `XMLHttpRequest`；Node 单测注入假实现）。 */
export interface WasmXhr {
  open(method: string, url: string, async: boolean): void
  responseType: string
  status: number
  response: unknown
  onload: (() => void) | null
  onerror: (() => void) | null
  send(body?: unknown): void
}

/** wasm 字节加载依赖：XHR / fetch 均可注入，保证 Node 下可单测。 */
export interface WasmLoaderDeps {
  xhrFactory?: () => WasmXhr
  fetchLike?: (url: string) => Promise<{ arrayBuffer(): Promise<ArrayBuffer> }>
}

/**
 * 读取 wasm 字节（TD-034）：华为 WebView `file:///android_asset/` 下 `fetch` 抛
 * `TypeError: Failed to fetch`，而 XHR `arraybuffer` 实测 200 且字节完整。
 * 统一先走异步 XHR（`file:` 返回 `status===0` 但 `response` 非空也视为成功），
 * 失败再回退 `fetch`（PC https 环境兼容兜底）；两者皆败才上抛。
 */
export async function loadWasmBinary(url: string, deps: WasmLoaderDeps = {}): Promise<Uint8Array> {
  const xhrBytes = await loadWasmViaXhr(url, deps.xhrFactory)
  if (xhrBytes) {
    return xhrBytes
  }
  const fetcher = deps.fetchLike ?? ((target: string) => fetch(target))
  const response = await fetcher(url)
  const buffer = await response.arrayBuffer()
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('wasm binary is empty')
  }
  return new Uint8Array(buffer)
}

function loadWasmViaXhr(url: string, factory?: () => WasmXhr): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    let xhr: WasmXhr
    try {
      xhr = (factory ?? (() => new XMLHttpRequest() as unknown as WasmXhr))()
    } catch {
      resolve(null)
      return
    }
    xhr.onload = () => {
      const status = xhr.status
      const response = xhr.response
      // `file://` 本地资源在部分 WebView 返回 status===0 且 response 非空，同样视为成功。
      const okStatus = (status >= 200 && status < 300) || status === 0
      const byteLength =
        response != null && typeof (response as ArrayBuffer).byteLength === 'number'
          ? (response as ArrayBuffer).byteLength
          : 0
      if (okStatus && byteLength > 0) {
        resolve(new Uint8Array(response as ArrayBuffer))
      } else {
        resolve(null)
      }
    }
    xhr.onerror = () => resolve(null)
    try {
      xhr.open('GET', url, true)
      xhr.responseType = 'arraybuffer'
      xhr.send()
    } catch {
      resolve(null)
    }
  })
}

/** 探测 WebAssembly 全局可用性（老 WebView 可能缺失）。 */
function webAssemblyAvailable(): boolean {
  return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function'
}

async function initEngine(): Promise<SqlJsModule> {
  if (!webAssemblyAvailable()) {
    throw new Error('WebAssembly is not available')
  }
  // 浏览器构建入口（不引用 node:crypto / node:fs）；Node 探针单独使用 sql.js 主入口。
  const { default: initSqlJs } = await import('sql.js/dist/sql-wasm-browser.js')
  // rspack asset/resource：把 wasm 解析为相对当前 chunk 的显式 URL。
  const wasmUrl = new URL('sql.js/dist/sql-wasm-browser.wasm', import.meta.url).toString()
  // wasmBinary 非空时 sql.js 完全跳过内部 fetch（其 Sa 分支只在 Ca 为空时才读网络）。
  const wasmBinary = await loadWasmBinary(wasmUrl)
  return initSqlJs({ wasmBinary, locateFile: () => wasmUrl })
}

/** 构造 SqlitePort：每次 init 打开一个空库。 */
export function createSqlJsPort(): SqlitePort {
  return {
    async init(): Promise<SqliteDb> {
      const SQL = await initEngine()
      const db = new SQL.Database()
      return {
        exec: (sql) => db.exec(sql),
        run: (sql, params) => db.run(sql, [...(params ?? [])]),
        export: () => db.export(),
        close: () => db.close(),
      }
    },
  }
}

let probeCache: boolean | null = null

/**
 * 能力探测：WebAssembly 可用且 wasm 能成功初始化才视为支持。
 * 结果缓存；init 失败不缓存失败态，允许后续重试（如资源加载恢复）。
 */
export async function probeSqlWasm(): Promise<boolean> {
  if (probeCache !== null) {
    return probeCache
  }
  if (!webAssemblyAvailable()) {
    probeCache = false
    return false
  }
  try {
    const SQL = await initEngine()
    const db = new SQL.Database()
    db.exec('CREATE TABLE probe (id integer)')
    db.close()
    probeCache = true
    return true
  } catch (error) {
    probeCache = null
    void error
    return false
  }
}
