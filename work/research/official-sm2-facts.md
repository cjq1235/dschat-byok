# 官方 SM-2 调度源码核查（ankitects/anki fd8bcb46）

> 由子代理 a9f1befc 产出，2026-12-31 恢复落盘。

以下结论均核自提交 `fd8bcb46cefe2f8178b28b181c06e73e36d994ec` 的源码（注：本地工作区子目录尚未检出到磁盘，以下通过只读 `git show`/`git grep` 读取该提交对象，行号与提交内文件一致）。现代 Anki 的 SM-2 走 Rust 侧 `states/` 状态机（`fsrs_next_states` 为 `None` 的分支），`easy_interval` 在代码中名为 `graduating_interval_easy`。

## 1. 默认参数
`rslib/src/deckconfig/mod.rs:44-55, 95-97`：
- `learn_steps` = `[1.0, 10.0]`（分钟，第 40 行注释说明常量 `DEFAULT_DECK_CONFIG_INNER` 不设默认步长，由 `Default` 在 96 行填入）；`relearn_steps` = `[10.0]` 分钟。
- 毕业间隔（Good）：`graduating_interval_good = 1` 天（54 行）。
- 新卡 Easy 间隔：`graduating_interval_easy = 4` 天（55 行）。
- `initial_ease = 2.5`（47 行）、`easy_multiplier = 1.3`（48 行，仅作用于复习卡 Easy 公式）、`hard_multiplier = 1.2`（49 行）、`interval_multiplier = 1.0`（51 行）、`maximum_review_interval = 36_500`（52 行，即 36500 天）。

## 2. 新卡 / 学习卡按键逻辑
新卡先按“失败学习卡”构造 `LearnState` 再复用学习卡分支：`rslib/src/scheduler/states/normal.rs:42-55`（`remaining_steps` 置为全部步数）。

**Easy**（`rslib/src/scheduler/states/learning.rs:180-195`）：SM-2 分支直接取 `graduating_interval_easy`（4 天），**不乘 ease（2.5）也不乘 `easy_multiplier`（1.3）**，随后做 review fuzz 并 clamp，初始 ease 仍为 `initial_ease_factor`（2.5）。注意 4 ≥ 2.5 会触发 fuzz，最小下限此处传的是 1（`good + 1` 下限只在 FSRS 分支 184 行设置）：
```rust
} else { ctx.graduating_interval_easy };
ReviewState { scheduled_days: ctx.with_review_fuzz(interval as f32, minimum, maximum),
    ease_factor: ctx.initial_ease_factor, ..Default::default() }
```

**Good**（`learning.rs:133-178`、`rslib/src/scheduler/states/steps.rs:68-71, 78-81`）：`good_delay_secs` 取 `idx + 1` 处步长（分钟×60 转秒，`steps.rs:12-14`）。以 `[1,10]` 分钟为例：首步点 Good 进入下一步 10 分钟（600 秒）；最后一步点 Good 无下一步，毕业为 `ReviewState`，间隔 `graduating_interval_good`（1 天），ease = 初始 2.5。

**Again**（`learning.rs:39-48`、`steps.rs:34-36, 83-85`）：`remaining_steps` 重置为 `steps.len()`，回到第 0 步（60 秒）。若步长为空则回退到 1 天毕业间隔（`learning.rs:49-82`）。学习阶段 Again **不扣减 ease**，毕业/复习状态初始 ease 均取 `initial_ease_factor`。

## 3. 复习卡（非提前复习）公式
常量在 `rslib/src/scheduler/states/review.rs:16-20`：初始 2.5、最低 1.3、Again `-0.2`、Hard `-0.15`、Easy `+0.15`（Good 不变）。

公式见 `review.rs:220-254`（`current = max(scheduled_days, 1)`，`late = max(days_late(), 0)`）：
- **Hard**：`current * hard_factor(1.2)`；下限 `hard_minimum = scheduled_days + 1`（若 `hard_factor <= 1` 则为 0，226-230 行）。
- **Good**：`(current + late/2) * ease_factor`；下限 `good_minimum = hard_interval + 1`（`hard_factor <= 1` 时为 `scheduled_days + 1`，234-238 行）。
- **Easy**：`(current + late) * ease_factor * easy_multiplier(1.3)`；下限 `good_interval + 1`（246-251 行）。

三者统一经 `constrain_passing_interval`（`review.rs:309-321`）：先乘 `interval_multiplier`（1.0），再 `with_review_fuzz`，最后夹在 `[min(minimum, max_ivl), max_ivl]` 内，其中 `minimum` 至少为 1 天，`max_ivl = maximum_review_interval.max(1)`（`rslib/src/scheduler/states/mod.rs:121-124`）。

**Again**（`review.rs:85-127`）：间隔 = `max(scheduled_days,1) * lapse_multiplier`（`lapse_multiplier` 默认 `0.0`，`minimum_lapse_interval` 默认 `1` 天，故默认 lapse 间隔为 1 天并做 fuzz）；`lapses + 1`，ease `max(ease - 0.2, 1.3)`。若默认 `relearn_steps = [10]` 非空则进入重学首步 10 分钟（117-126 行）。

**Fuzz**（`rslib/src/scheduler/states/fuzz.rs:16-32, 65-77, 103-139`）：
- 分段比例：`[2.5,7)` 为 0.15，`[7,20)` 为 0.1，`[20,∞)` 为 0.05；`fuzz_delta` 基准 1.0 天累加各段重叠量，`interval < 2.5` 时 delta 为 0（132-139 行）。
- 上下界：`(interval ± delta).round()` 后 clamp 到 `[minimum, maximum]`；取值 `floor(lower + fuzz_factor * (1 + upper - lower))`。
- 开关与种子：正常运行默认开启，种子为 `card.id + card.reps` 经 `StdRng` 生成 `0.0..1.0` 浮点；仅在单测环境（`cfg!(test)` / Python 单测）为 `None` 关闭（`rslib/src/scheduler/answering/mod.rs:684-697`）。启用负载均衡（load balancer）时会优先由其选间隔（`fuzz.rs:36-42`）。

## 4. ease 在数据库中的缩放
存于 `cards.factor` 整型列，**缩放 1000**：`2500 = 2.5`（不是 250 = 0.25）。
- 读卡：`rslib/src/card/mod.rs:226-229` `ease_factor() = self.ease_factor as f32 / 1000.0`。
- 写卡：`rslib/src/scheduler/answering/review.rs:21` `self.card.ease_factor = (next.ease_factor * 1000.0).round() as u16`。
- 列映射：`rslib/src/storage/card/mod.rs:86, 152` 将 SQL `factor` 列读写至 `card.ease_factor`。

## 5. 新卡上限与 due 单位（附带）
- 默认每日上限：`new_per_day = 20`，`reviews_per_day = 200`（`rslib/src/deckconfig/mod.rs:44-45`）。
- `due` 单位：新卡（`CardQueue::New`）存队列位置序号；当日学习卡（`CardQueue::Learn`）存 Unix 秒时间戳（当前秒数 + 学习秒数，另加最多 `min(25%*secs, 300s)` 的学习 fuzz，`rslib/src/scheduler/answering/learning.rs:56-59, 78-90`）；跨日学习卡（`CardQueue::DayLearn`）和复习卡（`CardQueue::Review`）存相对收藏创建日的天数偏移（`days_elapsed + days`，`answering/learning.rs:62`、`answering/review.rs:20`）。若秒级学习间隔超过距下次日切（rollover）的秒数，会转为按天学习卡（`rslib/src/scheduler/states/interval_kind.rs:11-23`）。revlog 的 `ivl` 字段正数表天数、负数表 `-秒数`（`interval_kind.rs:32-37`）。
