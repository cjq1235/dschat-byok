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
  return initSqlJs({ locateFile: () => wasmUrl })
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
