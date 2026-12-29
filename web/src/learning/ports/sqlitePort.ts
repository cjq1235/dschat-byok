/**
 * SQLite 端口（ADR-004 端口注入）：apkg 组装层只面向此接口，不直接 import sql.js 包。
 * 浏览器适配实现见 `learning/storage/sqlJsAdapter.ts`；Node 单测注入假实现记录语句序列。
 *
 * 最小接口面：执行 DDL / 参数化写入 / 导出 SQLite 字节 / 释放 wasm 内存。
 */

/** 单条 `exec` 查询结果（sql.js 风格：列名 + 行列值）。 */
export interface SqliteExecResult {
  columns: string[]
  values: unknown[][]
}

/** 已打开的 SQLite 数据库句柄。 */
export interface SqliteDb {
  /** 执行多条/无结果集 SQL（DDL、清理语句）。 */
  exec(sql: string): SqliteExecResult[]
  /** 参数化写入：防 SQL 注入，参数占位按 `?` 顺序绑定；无参数语句可省略。 */
  run(sql: string, params?: readonly unknown[]): void
  /** 导出当前数据库为 SQLite 文件字节（legacy1 `collection.anki2`）。 */
  export(): Uint8Array
  /** 释放数据库句柄与 wasm 内存；调用后不可再用。 */
  close(): void
}

/** SQLite 引擎端口：懒加载引擎并打开一个空库。 */
export interface SqlitePort {
  init(): Promise<SqliteDb>
}
