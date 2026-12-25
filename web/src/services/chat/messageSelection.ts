import { create } from 'zustand'

/**
 * 消息区多选状态（聊天侧展示状态）。
 * 仅记录被勾选的回复消息 ID；成卡编排由 MessageList 调用 learningHook 批量完成，
 * 本模块不写门槛 / 幂等 / 组归组规则。
 */
interface MessageSelectionState {
  selecting: boolean
  ids: string[]
  enter: () => void
  exit: () => void
  toggle: (id: string) => void
  clear: () => void
}

export const useMessageSelection = create<MessageSelectionState>((set) => ({
  selecting: false,
  ids: [],
  enter: () => set({ selecting: true, ids: [] }),
  exit: () => set({ selecting: false, ids: [] }),
  toggle: (id) =>
    set((state) => ({
      ids: state.ids.includes(id)
        ? state.ids.filter((x) => x !== id)
        : [...state.ids, id],
    })),
  clear: () => set({ selecting: false, ids: [] }),
}))
