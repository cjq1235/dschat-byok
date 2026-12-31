# 本地调研报告：TD-030（candidate 混入组判定）与 TD-031（新卡 easy 零间隔）

> 只读代码调研，仓库 `d:\deepchat`（HEAD `b7f8744`）。所有行号以当前工作区文件为准，路径为仓库相对路径。
> 官方 SM-2 结论直接引用 `work/research/official-sm2-facts.md`（核自 ankitects/anki `fd8bcb46`），本次未再查外部源码。
> 本报告不修改任何产品代码；修复建议均为「待方案审核」口径。

---

## 0. 结论速览

- **TD-030 实锤**：`web/src/learning/services/groupMachine.ts:29-38` 的 `activeCards` 过滤条件只有「在组内 + 未软删 + 非孤儿 + 非 suspended」，**没有排除 `status === 'candidate'`**。半自动候选在成卡时就已挂组并写进 `group.cardIds`（`cardService.ts:409-451`），而 UI 评分只给到期队列里的卡打分（`CardsPanel.tsx:300`），候选永远缺评分 → `evaluateRound` 按「未答」计入 `failedIds` → 整组 `failed`。
- **TD-031 实锤**：`web/src/learning/services/srs.ts:262-267` 的 EASY 分支，新卡（`reps<=1`）且 `gInterval` 为空时走 `Math.round(c.interval * c.ease * 1.3)`，新卡 `interval` 初始为 0（`cardService.ts:426`、`srs.ts:245`），结果 `round(0 × 2.5 × 1.3) = 0`，`due = now + 0`，卡片立即再次到期且状态被置为 `review`。
- **hard 无零间隔问题但有状态残留问题**：HARD 分支有 `Math.max(DAY, …)` 下限（`srs.ts:259`），新卡评 hard 得 1 天间隔，**但 `status` 不变**（新卡仍是 `new`），见 §1.5。
- 推荐修复（唯一口径，详见 §1.6 / §2.4）：
  - TD-031：新卡 easy 无组间隔时**固定回退 4 天**（对齐官方 `graduating_interval_easy=4`），不引入 `gEasyInterval` 可配置项；
  - TD-030：`activeCards` 增加一条 `c.status !== 'candidate'`，其余调用点全部自动收敛，无需散弹式修改。

---

## 1. TD-031：`srs.ts` 调度规则全文核对

### 1.1 按钮枚举与中文映射

评级类型（`web/src/learning/ports/cardPort.ts:30`）：

```30:30:web/src/learning/ports/cardPort.ts
export type Rating = 'again' | 'hard' | 'good' | 'easy'
```

规则层枚举（`web/src/learning/services/srs.ts:9-14`）：

```9:14:web/src/learning/services/srs.ts
export const RATINGS: Record<'AGAIN' | 'HARD' | 'GOOD' | 'EASY', Rating> = {
  AGAIN: 'again',
  HARD: 'hard',
  GOOD: 'good',
  EASY: 'easy',
}
```

UI 按钮顺序与文案键（`web/src/components/learning/CardsPanel.tsx:47-52`）：

```47:52:web/src/components/learning/CardsPanel.tsx
const RATINGS: { value: Rating; label: TranslationKey }[] = [
  { value: 'again', label: 'cardsRatingAgain' },
  { value: 'hard', label: 'cardsRatingHard' },
  { value: 'good', label: 'cardsRatingGood' },
  { value: 'easy', label: 'cardsRatingEasy' },
]
```

中文文案（`web/src/i18n/zh.ts:197-200`）：

```197:200:web/src/i18n/zh.ts
  cardsRatingAgain: '忘记',
  cardsRatingHard: '困难',
  cardsRatingGood: '认识',
  cardsRatingEasy: '轻松',
```

即：**again=忘记、hard=困难、good=认识、easy=轻松**。真机已验的「认识→1d」「忘记→learning 10m、ease 2.5→2.3」与代码一致（见 §1.4）。

### 1.2 入参 / 返回结构

`web/src/learning/services/srs.ts:45-66`：

```45:66:web/src/learning/services/srs.ts
export interface SrsCardInput {
  interval?: number
  ease?: number
  due?: number
  reps?: number
  lapses?: number
  status?: CardStatus
  history?: { at: number; rating: Rating; interval: number; due: number }[]
}

export interface SrsCardResult {
  interval: number
  ease: number
  due: number
  reps: number
  lapses: number
  status: CardStatus
  lastRating: Rating
  history: { at: number; rating: Rating; interval: number; due: number }[]
  updatedAt: number
  [key: string]: unknown
}
```

注意：`SrsCardInput` **没有 `candidate` 相关的判定字段**，`schedule` 本身不区分候选态；候选防护必须由上层（`activeCards` / `reviewCandidates`）完成。

### 1.3 `schedule` 主体与常量

常量（`srs.ts:23-33`）：`DAY = 86_400_000`（毫秒）、`WINDOW_MS = 96h`、`ALPHA = 0.5`（组同步收敛系数）、`SYNC_TOL = 0.15`、`DEFAULT_EASE = 2.5`、`MIN_EASE = 1.3`、`MAX_NEW_PER_DAY = 20`。

入口与归一化（`web/src/learning/services/srs.ts:236-250`）：

```236:250:web/src/learning/services/srs.ts
export function schedule(
  card: SrsCardInput,
  rating: Rating,
  now: number | undefined,
  gInterval: number | null | undefined
): SrsCardResult {
  const time = Number(now) || Date.now()
  const c = Object.assign({}, card, { history: arr(card.history).slice() }) as SrsCardResult
  c.ease = Number(c.ease) || DEFAULT_EASE
  c.interval = Number(c.interval) || 0
  c.reps = Number(c.reps) || 0
  c.lapses = Number(c.lapses) || 0
  c.reps += 1
  c.lastRating = rating
```

关键点：
- **时间单位全部为毫秒**（与官方 Anki 的「天/秒」不同，本项目 `interval` 直接是毫秒时长）。
- **「新卡」的判定是 `c.reps <= 1`（即评分前 reps=0），不看 `status`**。`learning` 态卡若 reps 已 ≥1，good/easy 走复习公式。
- **没有学习步长数组**（官方 `learn_steps=[1,10]` 分钟）；本项目 learning 只有一个固定 10 分钟档（AGAIN 分支），不存在步长索引，因此不存在官方式「步长索引越界」问题。
- **除 HARD 外没有任何最小间隔 clamp**：GOOD（reps>1）、EASY 都直接 `Math.round(乘积)`，0 输入产出 0。

### 1.4 四分支精确公式（`srs.ts:252-291`）

```252:267:web/src/learning/services/srs.ts
  switch (rating) {
    case RATINGS.AGAIN:
      c.interval = 10 * 60 * 1000
      c.ease = Math.max(MIN_EASE, c.ease - 0.2)
      c.lapses += 1
      c.status = STATUSES.LEARNING
      break
    case RATINGS.HARD:
      c.interval = Math.max(DAY, Math.round(c.interval * 1.2))
      c.ease = Math.max(MIN_EASE, c.ease - 0.15)
      break
    case RATINGS.EASY:
      c.interval =
        c.reps <= 1 && gInterval ? Math.round(gInterval * 0.5) : Math.round(c.interval * c.ease * 1.3)
      c.ease = c.ease + 0.15
      c.status = STATUSES.REVIEW
      break
```

```268:291:web/src/learning/services/srs.ts
    case RATINGS.GOOD:
    default:
      if (c.reps <= 1) {
        // 新卡起步：组内已有稳定卡时取组主间隔一半，否则 1 天。
        c.interval = gInterval ? clamp(Math.round(gInterval * 0.5), DAY, gInterval) : DAY
      } else {
        c.interval = Math.round(c.interval * c.ease)
      }
      c.status = STATUSES.REVIEW
      break
  }

  // 组同步：仅 review 稳定卡，向组主间隔渐进靠拢。
  if (c.status === STATUSES.REVIEW && gInterval) {
    const dev = Math.abs(c.interval - gInterval) / gInterval
    if (dev > SYNC_TOL) {c.interval = Math.round(c.interval + (gInterval - c.interval) * ALPHA)}
  }

  c.due = time + c.interval
  c.history.push({ at: time, rating, interval: c.interval, due: c.due })
  c.updatedAt = time
  return c
}
```

汇总（毫秒口径，`D = DAY`）：

| 分支 | 条件 | interval | ease | status | lapses |
|---|---|---|---|---|---|
| again | 任意 | 固定 `600_000`（10m） | `max(1.3, ease−0.2)` | `learning` | +1 |
| hard | 任意 | `max(D, round(interval×1.2))` | `max(1.3, ease−0.15)` | **不变** | 不变 |
| easy | reps≤1 且 gInterval 真值 | `round(gInterval×0.5)`（无 DAY 下限） | `ease+0.15`（无上限） | `review` | 不变 |
| easy | 其余（含新卡 gInterval=null/0） | `round(interval×ease×1.3)` | `ease+0.15` | `review` | 不变 |
| good | reps≤1 | `gInterval ? clamp(round(gInterval×0.5), D, gInterval) : D` | 不变 | `review` | 不变 |
| good | reps>1 | `round(interval×ease)`（无下限） | 不变 | `review` | 不变 |
| 组同步 | status=review 且 gInterval 真值且偏差>15% | `round(interval + (gInterval−interval)×0.5)` | — | — | — |

与官方口径的差异（引用 `official-sm2-facts.md` §1–§3）：
- 官方新卡 Easy 固定 4 天、ease 保持 2.5；本项目 easy 一律 `ease+0.15` 且新卡无组时乘 0 —— **TD-031 主缺陷**。
- 官方 Good 毕业 1 天：本项目 `gInterval=null` 时一致（`D`）。
- 官方复习 Hard `×1.2`、Good `×ease`、Easy `×ease×1.3`：本项目乘数一致，但**没有官方的 hard+1 / good+1 天下限**，也没有 `current = max(interval, 1天)` 兜底。
- 官方 Again 复习卡 lapse 默认 1 天 + 重学 10m；本项目统一 10m learning，且**新卡 again 也 lapses+1、ease−0.2**（官方学习阶段不扣 ease）——这是本项目已接受的简化（真机已按此验收），不在本次修复范围。
- 官方 ease 下限 1.3：一致（again/hard 有 `Math.max`；easy 上浮无上限，官方也无上限）。

### 1.5 TD-031 的 `0` 成因链 + hard 检查

**成因链（每一环都有代码证据）**：

1. 成卡时 `interval: 0`（`web/src/learning/services/cardService.ts:425-429`）：

```425:429:web/src/learning/services/cardService.ts
        status: targetStatus,
        interval: 0,
        ease: DEFAULT_EASE,
        due: now,
        reps: 0,
```

2. 模式 B 独立卡 `groupId=null`，单卡评分**恒传 `gInterval=null`**（`cardService.ts:716-724`，第 721 行）：

```716:724:web/src/learning/services/cardService.ts
    async gradeSingle(cardId, rating) {
      const current = await port.getCard(cardId)
      if (!current) {
        return undefined
      }
      const scheduled = scheduleSingle(current, rating, Date.now(), null)
      await port.saveCard(scheduled)
      return scheduled
    },
```

3. `schedule` 里 `c.interval = Number(0) || 0 = 0`、`c.reps = 0+1 = 1`（`srs.ts:245-248`），EASY 条件 `c.reps <= 1 && gInterval` 中 `gInterval=null` 为假 → 落到 `Math.round(0 × 2.5 × 1.3) = 0`（`srs.ts:263-264`）。
4. 组同步不触发（`gInterval` 假值，`srs.ts:281`），`c.due = time + 0 = time`（`srs.ts:286`）→ 卡片状态 `review`、间隔 0、立刻再次进入到期队列（`cardsStore.ts:83-86` 的 `resolveDue` 只按 `due <= now` 过滤）。

**hard 检查结果**：
- **无零间隔**：`Math.max(DAY, Math.round(0 × 1.2)) = DAY`（`srs.ts:259`），新卡评 hard 得 1 天，数值上安全。
- **无步长索引问题**：本项目没有步长数组（§1.3）。
- **但有状态残留异常**：HARD 分支不改 `status`。新卡（`new`）评 hard 后仍是 `new`、间隔 1d、ease 2.35；`learning` 卡评 hard 后仍是 `learning` 但间隔变成 ≥1d——与「learning=10 分钟短间隔」的语义冲突，且该卡永远不会经由 hard 毕业。官方口径 Hard 在学习步长间取均值/首步均值并最终毕业，本项目应让新卡 hard 以 1 天毕业进 `review`（见 §1.6）。
- **附带发现（同类零间隔风险）**：reps>1 的 good/easy 也无下限。例如 learning 卡（again 后 interval=600000、reps=1）评 good → reps=2 → `round(600000×2.5)=1_500_000`（25 分钟）就进 `review`；若 interval 异常为 0 的复习卡评 good/easy 则再次得 0。官方复习分支有 `current=max(interval,1天)` 与 hard+1/good+1 下限，本项目完全没有。

### 1.6 唯一推荐修复规则（TD-031，贴合本项目 good=1d / again=10m 口径）

**推荐采用「固定回退 4 天」，不引入 `gEasyInterval` 可配置项。** 理由：官方 `graduating_interval_easy=4` 是常量默认值（`official-sm2-facts.md` §1/§2）；本项目无 deck config 体系，加配置项会扩方案面；4 天与现有 good=1d 形成「easy > good」的正确单调关系。具体规则（全部落在 `srs.ts` 纯函数内，可 Node 单测闭环）：

1. **新增常量** `export const EASY_GRADUATE_INTERVAL = 4 * DAY`（命名可在方案审核时定，值唯一推荐 **4 天**）。
2. **EASY 分支改为**：
   - `reps<=1 && gInterval` → 维持现状 `round(gInterval×0.5)`（组内行为不动，避免影响模式 A 已验收路径）；
   - `reps<=1 && !gInterval` → `EASY_GRADUATE_INTERVAL`（4d）；
   - `reps>1` → `Math.max(DAY, Math.round(interval×ease×1.3))`（补最小 1 天 clamp）。
   - ease 处理**维持本项目现状 `+0.15`**（新卡 easy 后 2.65）。与官方「保持 2.5」的差异登记为既有简化口径，不在本次改（改它会牵动真机已验的 ease 语义与现有测试 `learningSrs.test.ts`「easy 新卡难度上浮」）。
3. **GOOD 分支 reps>1 补 clamp**：`Math.max(DAY, Math.round(interval×ease))`——同时解决 learning→review 毕业仅 25 分钟的问题（对齐官方 Good 毕业最少 1 天）与 0 间隔回归。
4. **HARD 分支补状态迁移**：`reps<=1` 时 `c.status = STATUSES.REVIEW`（新卡 hard 以 1d 毕业）；reps>1 维持现状（间隔已有 DAY 下限，status 原本就是 review/learning，learning 卡路径由 good clamp 兜底）。ease −0.15 维持现状。
5. **AGAIN 分支不动**（10m / ease−0.2 / lapses+1 为真机已验口径）。
6. 不引入官方的 hard+1/good+1 天下限与 fuzz：本项目组同步（ALPHA/SYNC_TOL）承担了类似的间隔收敛职责，叠加官方下限会改变模式 A 已验收行为，超出 TD-031 最小修复边界。

修复后关键期望值（供单测，见 §3.3）：新卡 easy 无组 → **4d**；新卡 easy 组间隔 20d → 10d 经组同步（偏差 50%>15%）→ **15d**；新卡 hard 无组 → **1d + review**；复习 good 10d×2.5 → **25d**。

### 1.7 `gInterval` 含义 / 默认值 / 全部来源（Grep 全 `web/src`）

含义：**组主间隔** = 组内 `status==='review'` 稳定卡 `interval` 的中位数，不足 2 张返回 null（`web/src/learning/services/srs.ts:86-92`）：

```86:92:web/src/learning/services/srs.ts
export function groupInterval(cards: GroupIntervalCard[]): number | null {
  const stable = cards.filter(
    (c): c is GroupIntervalCard => !!c && c.status === STATUSES.REVIEW
  )
  if (stable.length < 2) {return null}
  return median(stable.map((c) => c.interval))
}
```

`gInterval` 在 `web/src` 的全部出现点（Grep 核对）：

| 位置 | 角色 | 取值 |
|---|---|---|
| `srs.ts:240` | `schedule` 形参 | 调用方传入 |
| `srs.ts:264/272/281-283` | easy 新卡组分支 / good 新卡组分支 / 组同步 | 同上 |
| `groupMachine.ts:145` | `applyRoundResult` 形参默认值 | **`groupInterval(cards)`**（cards 为 `cardsByGroup` 原始结果） |
| `groupMachine.ts:152/158` | passed 整组按 good、failed 按 again/hard 调度时透传 | 同上 |
| `groupMachine.ts:197/199` | `scheduleSingle` 形参透传 | 调用方传入 |
| `cardService.ts:721` | `gradeSingle` 调 `scheduleSingle` | **恒 `null`**（TD-031 触发面） |

`gradeGroup`（`cardService.ts:726-741`）调 `applyRoundResult` 时不传第 6 参，走默认 `groupInterval(cards)`。

**附带缺陷（与 TD-030 同域，建议随修复一并处理）**：`groupInterval` 只按 `status==='review'` 过滤，**不看 `deletedAt` / `orphan`**；而 `cardsByGroup` 返回含软删卡（§2.2）。因此 `applyRoundResult` 的默认组主间隔会把**软删的 review 卡**计入中位数，拉偏整组调度。candidate 因 status 不是 review 天然不进中位数，不受此影响。最小修复：`applyRoundResult` 内改为用 active 卡计算默认 `gInterval`（把默认参改为函数体内 `gInterval ?? groupInterval(active)`），不改 `groupInterval` 的对外签名。

---

## 2. TD-030：candidate 混入组评分判定

### 2.1 卡的状态字段全集（以真实代码为准）

`web/src/learning/ports/cardPort.ts:15`：

```15:15:web/src/learning/ports/cardPort.ts
export type CardStatus = 'new' | 'learning' | 'review' | 'suspended' | 'candidate'
```

生命周期相关字段（`cardPort.ts:119-136`）：

```119:136:web/src/learning/ports/cardPort.ts
  // —— 调度（candidate 状态不下发调度值）——
  status: CardStatus
  interval: number
  ease: number
  due: number
  reps: number
  lapses: number
  lastRating: Rating | null
  history: { at: number; rating: Rating; interval: number; due: number }[]

  // —— 幂等 / 生命周期 ——
  idempotencyKey: string
  createdAt: number
  updatedAt: number
  /** 软删标记；null 表示未删除。 */
  deletedAt: number | null
  /** 来源失效标记（来源会话 / 记录不存在或版本路径已切换）。 */
  orphan: boolean
```

要点：
- **没有独立的 `archived` 卡状态**——「归档」在 UI 层就是软删（`cardsStore.ts:166-169` `archiveCard` 调 `port.deleteCard`）；`archived` 只存在于**组**状态 `GroupState`（`cardPort.ts:18-24`）。
- `suspended` 是卡状态；`candidate` 是半自动待确认候选，注释明确「不进复习队列」「candidate 状态不下发调度值」。
- 组实体相关字段：`cardIds: string[]`（156 行）、`state: GroupState`、`sealed`、`failedRounds`（162 行）。

### 2.2 candidate 如何进入组：成卡即挂组

半自动 digest 直接以 `targetStatus='candidate'` 建卡（`cardService.ts:488-492`）：

```488:492:web/src/learning/services/cardService.ts
      if (capability.candidate) {
        const extracted = extractSnapshot(input.reply.blocks, input.reply.svgContent)
        const gate = eligibility(input, extracted, 'qa', 'semi-auto')
        if (gate.eligible) {
          return buildCard(input, 'candidate', now, false, 'ai')
```

`buildCard` 内模式 A 挂组**不区分候选态**（`cardService.ts:409-411` 与 `445-451`）：

```409:411:web/src/learning/services/cardService.ts
      const groupId = input.mode === 'B' ? null : await resolveChatGroup(port, input, now)
      const group = groupId ? (await port.listGroups()).find((g) => g.id === groupId) : undefined
      const seq = group ? group.cardIds.length + 1 : 1
```

```445:451:web/src/learning/services/cardService.ts
      if (group) {
        const nextGroup: CardGroup = {
          ...group,
          cardIds: [...group.cardIds, card.id],
          updatedAt: now,
        }
        await port.saveGroup(nextGroup)
```

即：**候选卡的 id 已写进 `group.cardIds`，且 `card.groupId` 指向该组**。

组取卡接口不过滤任何状态（两个实现一致）：

```78:80:web/src/learning/storage/memoryCards.ts
    async cardsByGroup(groupId) {
      return [...cards.values()].filter((c) => c.groupId === groupId)
    },
```

```100:102:web/src/learning/storage/indexedDbCards.ts
    async cardsByGroup(groupId) {
      return (await indexGetAll('cards', 'groupId', groupId)) as FlashCard[]
    },
```

→ `cardsByGroup` 返回**含 candidate、含软删、含 suspended、含 orphan** 的全部组内卡，过滤责任完全在规则层。

### 2.3 缺陷本体：`activeCards` 与 `evaluateRound` / `applyRoundResult`

**`activeCards`（`web/src/learning/services/groupMachine.ts:28-38`）——缺 candidate 过滤**：

```28:38:web/src/learning/services/groupMachine.ts
/** 本轮参与判定的 active 卡：未软删、非孤儿、非暂停。 */
export function activeCards(group: CardGroup, cards: FlashCard[]): FlashCard[] {
  const ids = new Set(group.cardIds)
  return cards.filter(
    (c) =>
      ids.has(c.id) &&
      c.deletedAt == null &&
      !c.orphan &&
      c.status !== 'suspended'
  )
}
```

**`evaluateRound`（`groupMachine.ts:77-104` 关键段）**：

```82:104:web/src/learning/services/groupMachine.ts
  const missing = missingCardIds(group, cards)
  const active = activeCards(group, cards)
  const excluded = cards.filter((c) => !active.some((a) => a.id === c.id)).map((c) => c.id)

  const failedIds: string[] = []
  const passedIds: string[] = []
  const unanswered: string[] = []

  for (const card of active) {
    const rating = ratings[card.id]
    if (!rating) {
      unanswered.push(card.id)
      failedIds.push(card.id)
      continue
    }
    if (rating === 'again' || rating === 'hard') {
      failedIds.push(card.id)
    } else {
      passedIds.push(card.id)
    }
  }

  let outcome: RoundOutcome = failedIds.length > 0 ? 'failed' : 'passed'
```

**混入路径（TD-030 完整因果链）**：
1. 半自动 + 模式 A：候选 c2 挂组（§2.2），正式卡 c1 也在组内。
2. UI 复习队列 `dueCards` 经 `reviewCandidates` 过滤，**候选不出现**（`cardService.ts:822-826`）：

```822:826:web/src/learning/services/cardService.ts
export function reviewCandidates(cards: FlashCard[]): FlashCard[] {
  return cards.filter(
    (c) => c.deletedAt == null && c.status !== 'candidate' && c.status !== 'suspended' && !c.orphan
  )
}
```

3. 用户点评分按钮时，ratings 只覆盖 UI 可见卡（`CardsPanel.tsx:300-301`）：

```300:301:web/src/components/learning/CardsPanel.tsx
      const ratings = Object.fromEntries(groupCards.map((card) => [card.id, rating]))
      void gradeGroup(activeGroup, ratings)
```

4. 服务层 `gradeGroup` 用 `cardsByGroup` 取**全量**组卡（`cardService.ts:732-735`）：

```732:735:web/src/learning/services/cardService.ts
      const cards = await port.cardsByGroup(groupId)
      const verdict = evaluateRound(group, cards, ratings)
      const now = Date.now()
      const { group: nextGroup, updatedCards } = applyRoundResult(group, cards, verdict, ratings, now)
```

5. `activeCards` 不排除 candidate → c2 进 active → `ratings[c2]` 缺失 → 按未答计入 `failedIds`（`groupMachine.ts:92-94`）→ **整组 `failed`**，即使 c1 评了 good/easy。
6. 二次伤害：`applyRoundResult`（`groupMachine.ts:147-159`）对 active 卡逐张落调度——failed 轮里 c2 无评分按 again 处理（157 行 `ratings[card.id]==='hard' ? 'hard' : 'again'`），**候选卡被悄悄写入 reps=1、ease 2.3、lapses=1、status='learning'、interval=10m**，直接违反 `cardPort.ts:119`「candidate 状态不下发调度值」的契约；候选被「学走」后 `listCandidates`（按 `status==='candidate'` 过滤，`memoryCards.ts:98-100` / `indexedDbCards.ts:124-127`）不再返回它，**候选从待确认列表凭空消失**。若整组恰好全 good 判 passed，c2 也会被按 good 推进成 review 卡，同样丢失候选身份。

**其他状态的对照（均已正确排除，作回归基线）**：软删（`deletedAt != null`）、孤儿（`orphan=true`）、暂停（`suspended`）在 `activeCards` 34-36 行被排除；组登记但记录缺失的卡由 `missingCardIds`（41-44 行）单列并强制 failed（112-115 行）——这是防「缺卡自动通过」的既有规则，**候选不属于 missing**（记录存在），所以只能靠状态过滤解决。

### 2.4 最小修复与需要同步核对的所有位置

**最小修复（唯一改动点）**：`groupMachine.ts:31-37` 过滤条件追加一行 `c.status !== 'candidate'`，并同步更新 28 行与 21 行注释（「孤儿 / 暂停 / 软删 / 缺失」→ 加「候选」）。

**自动收敛、无需改代码的调用点**（逐一核对）：

| 位置 | 现状 | 修复后 |
|---|---|---|
| `groupMachine.ts:83` `evaluateRound` → active | 候选计未答 → failed | 候选进 `excludedIds`（84 行补集自动包含），不再影响 outcome |
| `groupMachine.ts:147-149` `applyRoundResult` → active | 候选被落调度 | `!active.some(...)` 直接 `return card`，候选原样保留 |
| `cardService.ts:829-831` `groupActiveCount` | 计入候选 | 自动排除（该函数目前**全仓库无调用方**，仅导出备用，Grep 核实只有定义处） |
| `cardService.ts:726-741` `gradeGroup` | 透传全量卡 | 不需改：过滤在规则层完成后，`saveCard` 循环写回的候选是原对象（无字段变化） |
| `cardsStore.ts:156-159` `gradeGroup` action | 纯透传 + refresh | 不需改 |
| `cardsStore.ts:83-86` `resolveDue` / `193-194` `refreshDue` | 已经由 `reviewCandidates` 排除候选 | 不需改（回归锁定即可） |

**需要显式决策 / 附带修复的位置**：

1. **组主间隔默认值**（§1.7 附带缺陷）：`groupMachine.ts:145` `gInterval = groupInterval(cards)` 把软删 review 卡计入中位数。建议改为函数体内 `const g = gInterval ?? groupInterval(active)`（active 已排除软删/孤儿/暂停/候选）。这是与 TD-030 同一过滤语义的收口，建议同批修。
2. **UI 组计数展示**：`CardsPanel.tsx:311` 用 `groupMeta.cardIds.length` 显示「连续组 N 张」，包含候选/软删卡，与实际可复习张数不一致。属展示性偏差，**可选**改为 active 口径；若改，注意 `cardIds.length` 同时承担 30 张软上限与 seq 语义（`cardService.ts:411/623/790`），**不要动 `cardIds` 本身**。
3. **模式 A 状态机 `canTransition` / `sealGroup` / `shouldSeal` / `isOversized`**：均不读卡片状态，无需改。
4. **全候选组的边界语义**：组内只剩候选（正式卡全部软删）时，修复后 active 为空 → `failedIds` 空 → **vacuous passed**。推荐**保留并锁定该语义**（与现有「孤儿/暂停/软删全排除后 passed」一致，`learningGroupMachine.test.ts` 已有同构用例），不另加守卫；若 Owner 希望「无 active 卡不得 passed」，属于新规则需另审。

**不得误伤的 flows（修复不触碰，回归测试锁定）**：
- **候选确认**：`confirmCandidate`（`cardService.ts:664-710`）要求 `status==='candidate'` 才处理，确认后 `status:'new'`（705 行）→ 修复后自动成为 active，正确。
- **候选丢弃/恢复**：`discardCandidate` 只软删（712-714 行）；`restoreCard` 只清 `deletedAt`（`memoryCards.ts:57-60` / `indexedDbCards.ts:75-79`），**不改 status** → 恢复后仍是 candidate，仍被新过滤排除、仍回候选列表（`learningCardServiceRework.test.ts:139` 已锁定「恢复后回到候选」）。修复不影响该闭环。
- **手动成卡恢复已丢弃候选**（`learningCardService.test.ts:265`）：走 `status:'new'` 写回，同上不受影响。

---

## 3. 现有测试覆盖与新增单测清单

### 3.1 相关测试文件与覆盖点（文件 → 测试名）

**`web/test/learningSrs.test.ts`**（srs 纯函数）：
- 常量锁定（96h/α0.5/±15%/2.5/1.3/20）
- classify ×2、parseCloze ×2、median、groupInterval（不足 2 张 null / 中位数）
- schedule：again→10m+ease下降+lapses+1+learning；good 新卡有组落在 [1d,组间隔] / 无组 1d；**easy 新卡只断言 ease=2.65 与 status=review（未断言 interval！TD-031 漏网原因）**；review 卡组同步靠拢方向；ease≥1.3 下限
- shouldAppend、pickNewCards

**`web/test/learningGroupMachine.test.ts`**（组状态机纯函数）：
- 全 ≥good → passed；任一 again / 任一 hard / 未答 → failed；缺卡不得自动 passed
- 孤儿/暂停/软删排除（**无 candidate 用例——TD-030 漏网原因**）
- applyRoundResult passed/failed（failedRounds+1、回 reviewing、失败卡 10m learning）
- canTransition、shouldSeal、sealGroup、isOversized

**`web/test/learningCardService.test.ts`**（服务层，内存 port）：
- semi-auto 候选→确认→丢弃软删（113 行）；整组评分 again 失败重排（133 行，**组内无候选**）；候选确认挖空/来源（218/241 行）；手动恢复已丢弃候选（265 行）；auto/semi-auto 重放软删只复用（352 行）；A/B×策略矩阵（404 行）；AI 失败/重试/并发（478-541 行）

**`web/test/learningCardServiceRework.test.ts`**：
- 模式 A 软删/孤儿排除且 reps 不推进（71/87 行）；候选确认来源保留（101 行）；软删恢复进度保留（116 行）；组形态缺省 B（132 行）；候选丢弃→恢复回候选（139 行）

**`web/test/learningCardGroup.test.ts`**：模式 A 窗口内追加/超 96h 另起/封口不复用/超 30 另起；模式 B 不挂组；off 拒绝。

**`web/test/learningCardsStore.test.ts`**：updateCard 只动可编辑字段；refreshDue 排除 candidate/deleted/suspended/orphan（**store 层已锁候选不进队列，但组判定层未锁**）。

**`web/test/learningCardPort.test.ts`**：软删/恢复、候选列表只返回未删候选（54 行）、status/orphan/sourceKind 过滤（91 行）、幂等保留软删。

**`web/test/learningApkgMapping.test.ts`**：映射过滤软删与候选、suspended/orphan 照常导出（9 行）等。

**`web/test/learningInteractiveCard.test.ts`**：mode A 共享一组 seq/cardIds 递增（357 行）、软删恢复（394/409 行）等。

**`web/test/learningInteractiveCandidateOps.test.ts`**：候选合并/拆分/换题型/挖空预览/多轮追问（纯草稿操作，不涉及调度）。

（`web/test/scheduler.test.ts` 是聊天帧调度器，与 SRS 无关，勿混淆。）

### 3.2 未覆盖场景

1. `activeCards` / `evaluateRound` / `applyRoundResult` 对 **candidate** 的行为（TD-030 本体）。
2. 服务层 `gradeGroup` 在**半自动候选 + 正式卡混组**下的端到端行为（候选是否被推进、是否仍可确认）。
3. 新卡 easy **无组间隔**的 interval 断言（现有测试刻意只测 ease/status）；新卡 easy **有组间隔**的最终 interval（含组同步）也没断言。
4. 新卡 / learning 卡 **hard** 的 interval 与 status。
5. 复习卡 good/easy/hard 的**精确数值**（现有只测 again 精确值与 good 的区间/方向）。
6. **最小间隔 clamp**（0 间隔复习卡、learning 25 分钟毕业）——当前无 clamp 也无测试。
7. `applyRoundResult` 默认 `gInterval` 是否把**软删 review 卡**计入中位数。
8. 全候选组（active 为空）的 outcome 语义。

### 3.3 新增纯函数单测清单（输入 → 期望输出）

约定：`D = 86_400_000`；`NOW = 1_700_000_000_000`（`learningFixtures.ts`）；卡片用 `makeCard`，组用 `makeGroup`；期望值均为**修复后**口径（TD-031 按 §1.6 推荐规则；标注「现状锁定」的除外）。

**TD-030（建议放 `learningGroupMachine.test.ts` + `learningCardServiceRework.test.ts`）**

| # | 用例 | 输入 | 期望输出 |
|---|---|---|---|
| T1 | activeCards 排除候选 | group.cardIds=[c1,c2]；c1 status review、c2 status candidate（均未删非孤儿） | `activeCards` 返回 [c1] |
| T2 | 候选缺评分不再拖垮整组 | 同 T1，ratings={c1:'good'} | `evaluateRound` → outcome 'passed'，failedIds []，passedIds ['c1']，excludedIds 含 'c2'，missingIds [] |
| T3 | 候选即使被误传评分也排除 | 同 T1，ratings={c1:'good', c2:'again'} | outcome 'passed'；c2 不在 failedIds/passedIds，在 excludedIds |
| T4 | failed 轮候选零写入 | c1 review interval D、c2 candidate（interval 0, reps 0, ease 2.5, lapses 0, history []）；ratings={c1:'again'}；applyRoundResult | c2 与输入**逐字段相等**（status candidate、reps 0、ease 2.5、lapses 0、deletedAt null、history []）；c1 interval 600000 / learning；group.failedRounds=1、state 'reviewing' |
| T5 | passed 轮候选零写入 | 同 T4 但 ratings={c1:'good'} | c2 逐字段不变；group.state 'passed'；c1 status review |
| T6 | 全候选组 vacuous passed（现状语义锁定） | cardIds=[c2]，c2 candidate；ratings={} | outcome 'passed'，passedIds []，excludedIds ['c2'] |
| T7 | 软删候选 / 恢复候选 / 确认候选三态 | c2 candidate+deletedAt=NOW → 排除；c3 candidate+deletedAt=null → 排除；c4 status new（确认后的同卡）→ **包含** | activeCards 只含 c1、c4；c4 缺评分时按未答 failed（确认即入判定） |
| T8 | 软删/孤儿/暂停回归（已有用例保持通过） | 现有 `learningGroupMachine.test.ts` 孤儿/暂停/软删用例 | 不变 |
| T9 | 默认组主间隔排除软删 review 卡（附带修复） | c1 review interval 10D（active）、c2 review interval 100D 且 deletedAt=NOW；ratings={c1:'good'}；applyRoundResult 不传 gInterval | 修复后 stable 仅 1 张 → gInterval=null → c1 interval **25D**（修复前中位数 55D → 靠拢后 ≈40D，可作反例断言） |
| T10 | 服务层集成：半自动混组 | semi-auto + mode A：digest 两轮（r1 确认后 new，r2 保持 candidate）；`gradeGroup(gid, {c1:'good'})` | group.state 'passed'；c2 status 仍 candidate、reps 0；`port.listCandidates()` 仍含 c2；随后 `confirmCandidate(c2)` 成功 → status 'new' |
| T11 | 服务层集成：候选丢弃→恢复不受伤 | T10 后 discard c2 → restoreCard(c2) | listCandidates 重新含 c2；c2 调度字段仍初始值 |

**TD-031（建议放 `learningSrs.test.ts`）**

| # | 用例 | 输入（schedule(card, rating, NOW, gInterval)） | 期望输出 |
|---|---|---|---|
| S1 | 新卡 easy 无组（TD-031 主回归） | {status:'new', reps:0, interval:0, ease:2.5}, easy, null | interval **4D**、due NOW+4D、status review、ease 2.65、reps 1（修复前 interval 0） |
| S2 | 新卡 easy 有组（含组同步） | 同上但 gInterval=20D | 先 10D，偏差 0.5>0.15 → 同步后 interval **15D**、ease 2.65、review |
| S3 | 新卡 good 无组（现状锁定） | {status:'new', reps:0}, good, null | interval D、review、ease 2.5 |
| S4 | 新卡 again 无组（现状锁定，真机口径） | {status:'new', reps:0, ease:2.5}, again, null | interval 600000、learning、ease 2.3、lapses 1 |
| S5 | 新卡 hard 无组（伴随修复） | {status:'new', reps:0, interval:0, ease:2.5}, hard, null | interval **D**、status **review**、ease 2.35、lapses 0（修复前 status 停留 'new'） |
| S6 | 复习 good 精确值 | {status:'review', interval:10D, ease:2.5, reps:3}, good, null | interval **25D**、ease 2.5、review、due NOW+25D |
| S7 | 复习 easy 精确值 | 同 S6, easy, null | interval **round(10D×2.5×1.3)=32.5D**（2_808_000_000ms）、ease 2.65 |
| S8 | 复习 hard 精确值 | 同 S6, hard, null | interval **12D**、ease 2.35、status 仍 review |
| S9 | 复习 again（现状锁定） | 同 S6, again, null | interval 600000、learning、ease 2.3、lapses+1 |
| S10 | 0 间隔复习卡 good clamp | {status:'review', interval:0, ease:2.5, reps:2}, good, null | 修复后 interval **D**（修复前 0） |
| S11 | 0 间隔复习卡 easy clamp | 同 S10, easy, null | 修复后 interval **D**（修复前 0） |
| S12 | learning 卡 good 毕业下限 | {status:'learning', interval:600000, ease:2.5, reps:1}, good, null | reps=2 → 修复后 interval **D**（修复前 1_500_000=25m） |
| S13 | ease 下限回归（已有） | ease 1.35 连续 again×5 | ease ≥1.3（现状锁定） |
| S14 | ease 上浮无上限（现状锁定） | {reps:3, interval:10D, ease:3.0}, easy, null | ease 3.15（无上限，登记口径） |
| S15 | groupInterval 过滤回归（已有） | 0/负 interval、<2 张 review | median 只统计正值；不足 2 张 null |

组件层无 jsdom（TD-001），`CardsPanel.tsx:311` 计数展示不做组件单测，如改动走真机/无头验收。

---

## 4. 给方案汇总的要点（≤10 条）

1. **TD-030 根因单点**：`groupMachine.ts:29-38` `activeCards` 缺 `c.status !== 'candidate'`；候选成卡即挂组（`cardService.ts:409-451`），UI 评分不覆盖候选（`CardsPanel.tsx:300`）→ 候选按未答计 failed → 整组 failed。
2. **TD-030 二次伤害**：failed/passed 轮都会把候选按 again/good 落调度（`groupMachine.ts:147-159`），候选被改成 learning/review 后从 `listCandidates` 消失，违反 `cardPort.ts:119`「candidate 不下发调度值」契约。
3. **TD-030 最小修复**：`activeCards` 加一行候选过滤 + 两处注释；`evaluateRound`/`applyRoundResult`/`groupActiveCount`/store 全部自动收敛，确认（→new）与丢弃恢复（只动 deletedAt）流程天然不受影响，需 T4/T7/T10/T11 回归锁定。
4. **附带缺陷建议同批修**：`applyRoundResult` 默认 `gInterval=groupInterval(cards)`（`groupMachine.ts:145`）把软删 review 卡计入组中位数；改为对 active 卡计算即可，不动 `groupInterval` 签名。
5. **边界语义锁定**：全候选组 active 为空 → vacuous passed，与现有软删/孤儿排除语义一致，建议按现状锁定（T6），不新增守卫。
6. **TD-031 根因**：新卡 `interval=0`（`cardService.ts:426`）+ `gradeSingle` 恒传 `gInterval=null`（`cardService.ts:721`）+ EASY 分支 `round(0×ease×1.3)=0`（`srs.ts:263-264`）→ 0 间隔 review 卡立即复到期。
7. **TD-031 唯一推荐规则**：新卡 easy 无组时**固定回退 4 天**（新常量 `4*DAY`，对齐官方 `graduating_interval_easy=4`），**不引入 `gEasyInterval` 配置**；有组分支维持 `round(gInterval×0.5)`+组同步；ease+0.15 维持本项目现状并登记与官方差异。
8. **hard 无零间隔但有状态残留**：`Math.max(DAY,…)` 已兜底数值；新卡 hard 后 status 停留 'new' 永不毕业，推荐 reps≤1 时置 review（1d 毕业）；同时给 reps>1 的 good/easy 补 `max(DAY,…)` clamp（顺带修 learning 25 分钟毕业与 0 间隔回归）。again 分支不动（真机已验口径）。
9. **测试缺口**：现有 easy 测试只断言 ease/status 不查 interval、组状态机测试无 candidate 用例——两处各补 §3.3 清单（TD-030 共 11 例、TD-031 共 15 例，全部纯函数/内存 port 可 Node 闭环）；`learningSrs.test.ts` 与 `learningGroupMachine.test.ts` 为主要落点。
10. **不要动的东西**：`group.cardIds`（承担 seq 与 30 张软上限语义）、`canTransition`/封口逻辑、`restoreCard`/`confirmCandidate` 流程、again=10m/ease 扣减口径；UI 组计数（`CardsPanel.tsx:311`）含候选属展示偏差，可选修，组件层无单测环境（TD-001）。