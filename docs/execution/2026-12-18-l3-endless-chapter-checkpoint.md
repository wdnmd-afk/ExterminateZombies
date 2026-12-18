# 2026-12-18 长计划 Batch L3：无尽模式章节通关主动结算与继续挑战执行文档

## 1. 目标

按 [`2026-09-30-fun-first-game-roadmap.md`](../design/2026-09-30-fun-first-game-roadmap.md) §7.2 落地「无尽模式章节结算与继续挑战」机制，让玩家打完每 10 波章节 Boss 并领取完毕所有奖励后，可以带着阶段成就主动结算，而不是只能打到疲劳或阵亡才结束：

1. 每完成一章（第 10 / 20 / 30… 波 Boss 清场）且本波全部奖励及抽卡队列结算完毕后，弹出战术检查点（`pauseReason = 'endlessCheckpoint'`）；
2. **继续下一章（Enter / 1）**：保留当前全部武器、强化、弹药、药品与血量，放行下一波并触发 Phase M3 的跨章换图；
3. **见好就收 · 结算本局（2）**：正常写入 `endlessBestWave` 与真实分数，以胜利撤离战报（`CHAPTER EXTRACTED`）进入结算页，**不解锁固定关卡、不改战役许可、不新增永久数值或重复领奖**；
4. `handleWaveRewards` 函数体完全保持原状，确保 `tests/wave-reward-rules.test.ts` 的 AST 断言零变动通过。

---

## 2. 范围

- 新增 `src/systems/EndlessCheckpointRules.ts`。
- 修改 `src/scenes/GameScene.ts`（扩展 `PauseReason`、新增 `handleWaveCleared` / `openEndlessCheckpoint` / `continueEndlessAfterCheckpoint` / `finishEndlessAtCheckpoint` / `getEndlessCheckpointStatus`）。
- 修改 `src/scenes/HUDScene.ts`（新增 `endlessCheckpointOverlay` 与 `Enter` / `1` / `2` 交互）。
- 修改 `src/scenes/GameOverScene.ts`（支持 `endlessExtracted` 胜利撤离态战报）。
- 新增 `tests/endless-checkpoint.test.ts`。

---

## 3. 验证方式

- 本轮完成静态审阅、AST 兼容性核对与单测编写；按约定不于本机跑测，登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
