/**
 * sql.js 最小本地类型声明（包内未自带 .d.ts；ADR-004：只声明端口实际用到的 API 面）。
 * 运行时由 `sql.js/dist/sql-wasm-browser.js` 懒加载，类型仅服务于编译。
 * Node 探针（`work/apkg-probe/`）直接使用 sql.js 主入口，不走本声明、不经 tsc 检查。
 */

interface SqlJsConfig {
  locateFile?: (file: string, scriptUrl?: string) => string
}

interface SqlJsDatabase {
  exec(sql: string): { columns: string[]; values: unknown[][] }[]
  run(sql: string, params?: readonly unknown[]): void
  export(): Uint8Array
  close(): void
}

interface SqlJsModule {
  Database: new (buffer?: Uint8Array) => SqlJsDatabase
}

declare module 'sql.js/dist/sql-wasm-browser.js' {
  const initSqlJs: (config?: SqlJsConfig) => Promise<SqlJsModule>
  export default initSqlJs
}
