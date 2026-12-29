import type { KvPort } from './ports.js'
/**
 * localStorage 适配：所有 localStorage 读写收口在这里。
 * 隐私模式 / 存储被禁用时读写静默失败，只在本次内存状态生效（与基线行为一致）。
 */
const storage: Storage | undefined =
  typeof globalThis !== 'undefined' ? globalThis.localStorage : undefined

const read = (key: string): string | null => {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

const write = (key: string, value: string | null): void => {
  try {
    if (value === null) {
      storage?.removeItem(key)
    } else {
      storage?.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效（见 docs/architecture.md §2.4）
  }
}

export const localKv: KvPort = {
  getItem: read,
  setItem: (key, value) => write(key, value),
  removeItem: (key) => write(key, null),
}
