/**
 * PR3 Fake 集成层统一导出。仅单向依赖 PR1 contracts 与 PR2 rules；不接真实 Provider/CLI/存储/网络。
 */
export * from './clock.js'
export * from './errors.js'
export * from './types.js'
export * from './audit.js'
export * from './runtime.js'
export * from './adapter.js'
export * from './owner.js'
export * from './node.js'
export * from './backup.js'
export * from './cli.js'
