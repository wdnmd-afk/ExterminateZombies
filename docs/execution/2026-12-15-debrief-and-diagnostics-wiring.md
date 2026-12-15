# 2026-12-15 结算战报与实景汇总接入精确 Boss 计时与经济诊断执行文档

## 1. 目标

将第二批落地的精确 `BossEncounterTracker` 与 `campaignBalance` 诊断数据打通到玩家结算战报页与实景汇总产物，同时补齐结算页弹药经济明细漏掉的能量弹种：

1. **结算页 `BOSS // APEX` 卡片展示精确 Boss 战时长与各阶段耗时（`src/ui/debrief.ts`、`LevelClearScene.ts`、`GameOverScene.ts`、`GameScene.ts`）**：
   - 利用既有 82px 卡片预留的 `detail` 行（不增加新卡片、不新增页脚行，零破版风险），展示如 `33.2s · P1 12.5 / P2 11.5 / P3 9.2s`。
   - `GameScene.handleLevelClear()` 与 `handlePlayerDeath()` 使用 `this.bossEncounterTracker?.snapshot() ?? null` 传递（可选链保证 100% 兼容 `tests/campaign-progression.test.ts` 的 `sceneMethod` 测试桩）。
2. **补全结算页弹药经济中的能量弹种（`src/ui/debrief.ts`）**：`formatAmmoEconomy` 此前只展示 6 种弹药，漏掉了特斯拉枪与磁轨炮使用的 `energy` 弹种；补齐 `能 ${amounts.energy ?? 0}`。
3. **实景战役汇总自动提炼诊断字段（`scripts/cdp-scene-acceptance.mjs`）**：在 `campaign()` 写入 `summary.json`（及 `cdp-campaign-trial.mjs` 透传的 `trial-summary.json`）时附带 `bossEncounter` 与 `campaignBalance`，方便 `T-08` 复验直接对照。

---

## 2. 范围

- 修改 `src/ui/debrief.ts`、`src/scenes/LevelClearScene.ts`、`src/scenes/GameOverScene.ts`、`src/scenes/GameScene.ts`、`scripts/cdp-scene-acceptance.mjs`。
- 扩充 `tests/debrief-layout.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

---

## 3. 验证方式

- 本轮完成静态审阅、调用链与 `sceneMethod('handleLevelClear', ...)` 测试兼容检查；按用户约定不于本机跑测，新增用例并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
