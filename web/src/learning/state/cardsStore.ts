/**
 * 卡片 / 学习工作区 UI 状态仓库。动作经 CardService + CardPort；本模块只做状态聚合与刷新，
 * 不写门槛 / 调度 / 组状态机规则（均在 services 规则层）。
 */

import { create } from 'zustand'
import type { FlashCard, CardGroup, GroupMode, LearningQa, Rating, Strategy } from '../ports/cardPort.js'
import type { GlobalPolicy } from '../services/cardPolicy.js'
import { askWorkspaceQuestion, getCardService, getPolicyKv, listWorkspaceQas } from '../storage/serviceRoot.js'
import { getCardPort } from '../storage/root.js'
import {
  readGlobalPolicy,
  writeGlobalPolicy,
  readOverride,
  writeOverride,
  readGroupMode,
  writeGroupMode,
} from '../services/policySettings.js'
import { resolvePolicy } from '../services/cardPolicy.js'
import { exportCards, type ExportFormat } from '../services/exportCards.js'
import { reviewCandidates, type CandidateEditInput } from '../services/cardService.js'
import { prepareApkg } from '../services/apkg/apkgExport.js'
import { buildApkg, type ApkgBuildSummary } from '../services/apkg/apkgAssembler.js'
import { startOfLocalDay } from '../services/apkg/apkgSchedule.js'
import { createSqlJsPort, probeSqlWasm } from '../storage/sqlJsAdapter.js'
import { indexedDbSessionPort } from '../../services/storage/indexedDbSession.js'

/** v1 学习工作区单工作区默认标识；学习域自持，与聊天会话无关。 */
export const DEFAULT_WORKSPACE_ID = 'default-workspace'

/** 策略设置持久化 KV：经组合根取 localKv 单例（policySettings 已去默认参数）。 */
const policyKv = getPolicyKv()

export type CardsTab = 'review' | 'candidates' | 'manage' | 'workspace'

interface CardsState {
  open: boolean
  tab: CardsTab
  busy: boolean
  cards: FlashCard[]
  groups: CardGroup[]
  candidates: FlashCard[]
  policy: ReturnType<typeof readGlobalPolicy>
  currentSessionId: string | null
  /** 未删除、非候选、可复习卡 */
  dueCards: FlashCard[]
  qas: LearningQa[]
  workspaceBusy: boolean
  workspaceError: string
  openPanel: (tab?: CardsTab, sessionId?: string | null) => void
  closePanel: () => void
  setTab: (tab: CardsTab) => void
  setCurrentSession: (sessionId: string | null) => void
  load: () => Promise<void>
  refresh: () => Promise<void>
  confirmCandidate: (id: string, edits?: CandidateEditInput) => Promise<FlashCard | undefined>
  discardCandidate: (id: string) => Promise<void>
  gradeSingle: (id: string, rating: Rating) => Promise<void>
  gradeGroup: (groupId: string, ratings: Record<string, Rating>) => Promise<void>
  restoreCard: (id: string) => Promise<void>
  archiveCard: (id: string) => Promise<void>
  /** 仅编辑 front/backText/tags，不动 SRS 调度与来源。 */
  updateCard: (
    id: string,
    patch: Partial<Pick<FlashCard, 'front' | 'backText' | 'tags'>>
  ) => Promise<void>
  /** 仅按当前时间重算 dueCards，用于面板停留期间的到期卡自动浮现。 */
  refreshDue: () => void
  saveGlobalPolicy: (policy: GlobalPolicy) => void
  setSessionOverride: (sessionId: string, strategy: Strategy) => void
  setSessionGroupMode: (sessionId: string, mode: GroupMode) => void
  sessionGroupMode: (sessionId: string) => GroupMode
  loadWorkspaceQas: () => Promise<void>
  askWorkspace: (question: string) => Promise<LearningQa | undefined>
  exportText: (format: ExportFormat) => Promise<string>
  /** WASM/sql.js 能力探测结果：null=未探测，true=支持，false=不可用。 */
  apkgSupported: boolean | null
  apkgBusy: boolean
  apkgSummary: ApkgBuildSummary | null
  apkgError: string
  probeApkgSupport: () => Promise<void>
  /** 组装 .apkg 并返回 Blob；失败返回 null 并把错误记入 apkgError。 */
  exportApkg: () => Promise<Blob | null>
}

const resolveDue = (cards: FlashCard[], now: number): FlashCard[] =>
  reviewCandidates(cards)
    .filter((card) => card.due <= now)
    .sort((a, b) => a.due - b.due)

export const useCardsStore = create<CardsState>((set, get) => ({
  open: false,
  tab: 'review',
  busy: false,
  cards: [],
  groups: [],
  candidates: [],
  policy: readGlobalPolicy(policyKv),
  currentSessionId: null,
  dueCards: [],
  qas: [],
  workspaceBusy: false,
  workspaceError: '',
  apkgSupported: null,
  apkgBusy: false,
  apkgSummary: null,
  apkgError: '',

  openPanel: (tab = 'review', sessionId = null) =>
    set({ open: true, tab, currentSessionId: sessionId ?? get().currentSessionId }),
  closePanel: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
  setCurrentSession: (sessionId) => set({ currentSessionId: sessionId }),

  load: async () => {
    await get().refresh()
  },

  refresh: async () => {
    set({ busy: true })
    try {
      const port = getCardPort()
      const [cards, groups, candidates, qas] = await Promise.all([
        port.listCards(),
        port.listGroups(),
        port.listCandidates(),
        listWorkspaceQas(port, DEFAULT_WORKSPACE_ID),
      ])
      const policy = readGlobalPolicy(policyKv)
      set({
        cards,
        groups,
        candidates,
        qas,
        policy,
        dueCards: resolveDue(cards, Date.now()),
      })
    } finally {
      set({ busy: false })
    }
  },

  confirmCandidate: async (id, edits) => {
    const next = await getCardService().confirmCandidate(id, edits)
    await get().refresh()
    return next
  },

  discardCandidate: async (id) => {
    await getCardService().discardCandidate(id)
    await get().refresh()
  },

  gradeSingle: async (id, rating) => {
    await getCardService().gradeSingle(id, rating)
    await get().refresh()
  },

  gradeGroup: async (groupId, ratings) => {
    await getCardService().gradeGroup(groupId, ratings)
    await get().refresh()
  },

  restoreCard: async (id) => {
    await getCardPort().restoreCard(id)
    await get().refresh()
  },

  archiveCard: async (id) => {
    await getCardPort().deleteCard(id)
    await get().refresh()
  },

  updateCard: async (id, patch) => {
    const port = getCardPort()
    const existing = await port.getCard(id)
    if (!existing) {
      return
    }
    const contentChanged =
      (patch.front !== undefined && patch.front !== existing.front) ||
      (patch.backText !== undefined && patch.backText !== existing.backText) ||
      (patch.tags !== undefined && JSON.stringify(patch.tags) !== JSON.stringify(existing.tags))
    const next: FlashCard = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
      // 会话成卡保护判定：front/backText/tags 实际变化时标记手动编辑时间。
      ...(contentChanged ? { manualEditedAt: Date.now() } : {}),
    }
    await port.saveCard(next)
    set((state) => {
      const cards = state.cards.map((c) => (c.id === id ? next : c))
      return {
        cards,
        candidates: state.candidates.map((c) => (c.id === id ? next : c)),
        dueCards: resolveDue(cards, Date.now()),
      }
    })
  },

  refreshDue: () => {
    set((state) => ({ dueCards: resolveDue(state.cards, Date.now()) }))
  },

  saveGlobalPolicy: (policy) => {
    writeGlobalPolicy(policy, policyKv)
    set({ policy })
  },

  setSessionOverride: (sessionId, strategy) => {
    writeOverride('chat', sessionId, strategy, policyKv)
  },

  setSessionGroupMode: (sessionId, mode) => {
    writeGroupMode(sessionId, mode, policyKv)
  },

  sessionGroupMode: (sessionId) => readGroupMode(sessionId, policyKv),

  loadWorkspaceQas: async () => {
    const qas = await listWorkspaceQas(getCardPort(), DEFAULT_WORKSPACE_ID)
    set({ qas })
  },

  askWorkspace: async (question) => {
    const trimmed = question.trim()
    if (!trimmed || get().workspaceBusy) {
      return undefined
    }
    set({ workspaceBusy: true, workspaceError: '' })
    const port = getCardPort()
    // v1 单工作区：缺省工作区记录不存在时补建，避免 QA 游离于工作区之外。
    const workspaces = await port.listWorkspaces()
    if (!workspaces.some((w) => w.id === DEFAULT_WORKSPACE_ID)) {
      const now = Date.now()
      await port.saveWorkspace({
        id: DEFAULT_WORKSPACE_ID,
        title: '学习工作区',
        scope: 'general',
        brief: '',
        sources: [],
        starters: [],
        route: [],
        preparing: false,
        createdAt: now,
        updatedAt: now,
        archived: false,
        deletedAt: null,
      })
    }
    try {
      const qa = await askWorkspaceQuestion(port, DEFAULT_WORKSPACE_ID, trimmed)
      await get().loadWorkspaceQas()
      return qa
    } catch (error) {
      set({ workspaceError: error instanceof Error ? error.message : String(error) })
      await get().loadWorkspaceQas()
      return undefined
    } finally {
      set({ workspaceBusy: false })
    }
  },

  exportText: async (format) => {
    const port = getCardPort()
    const cards = await port.listCards()
    return exportCards(cards, format)
  },

  probeApkgSupport: async () => {
    const supported = await probeSqlWasm()
    set({ apkgSupported: supported })
  },

  exportApkg: async () => {
    set({ apkgBusy: true, apkgError: '', apkgSummary: null })
    try {
      const port = getCardPort()
      const cards = await port.listCards()
      const nowMs = Date.now()
      // crt 基准统一为本地 0 点：mapCardsToApkg 的 review due 与 buildApkg 的 col.crt 同源（TD-034）。
      const crtMs = startOfLocalDay(nowMs)
      const { input } = await prepareApkg(cards, { loadImageBlob: indexedDbSessionPort.loadFile }, crtMs)
      const { blob, summary } = await buildApkg(input, {
        sqlite: createSqlJsPort(),
        nowMs,
        crtMs,
      })
      set({ apkgSummary: summary })
      return blob
    } catch (error) {
      set({ apkgError: error instanceof Error ? error.message : String(error), apkgSummary: null })
      return null
    } finally {
      set({ apkgBusy: false })
    }
  },
}))

/** 当前会话能力（供消息操作入口 / 会话策略菜单渲染）。 */
export const useSessionCapability = (sessionId: string) => {
  const policy = useCardsStore((state) => state.policy)
  const override = readOverride('chat', sessionId, policyKv)
  return resolvePolicy(policy, override)
}
