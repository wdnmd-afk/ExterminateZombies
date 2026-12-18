# 2026-12-18 长计划收官批 L5：濒死反杀（CLUTCH!）与跨来源战术连携（COMBO!）执行文档

## 1. 目标

补齐 [`FUN_FIRST_DESIGN.md`](../design/FUN_FIRST_DESIGN.md) §6.3 与 §10.2 最后两项未落地的爽感长计划高光机制，实现全仓库所有可执行长计划开发项 100% 清零：

1. **濒死反杀成就（`CLUTCH!`）**：玩家血量处于危急线（`<= 20%`，或 1 血濒死）期间连续击杀 5 只感染体，触发 `CLUTCH! 绝境反杀` 高光播报与 +200 分战术加分（带 8 秒冷却防刷屏）；若通关时血量 `<= 5`，在结算页 `角色` / `时间` 之外通过既有 `metaSub` 附加 `死里逃生` 勋章标识。
2. **跨来源战术连携（`COMBO!`）**：在 4 秒窗口内使用「爆头 / 穿透 / 爆炸 / 处决」中至少 **3 种不同战术来源**完成击杀，触发 `TACTICAL COMBO!` 高光播报与 +150 分奖励（带 6 秒冷却防刷屏），奖励玩家主动切枪与利用环境，而非站桩单枪平 A。

---

## 2. 范围

- 新增 `src/systems/CombatHighlightRules.ts`（纯规则状态机 `CombatHighlightTracker`，支持 `shiftTimers` 与 `reset`）。
- 修改 `src/scenes/GameScene.ts`（在 `registerKill` / `shiftBattleTimers` / `create` / `handleShutdown` 接线，兼容 `sceneMethod` 孤立测试）。
- 新增单元测试 `tests/combat-highlight-rules.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

---

## 3. 验证方式

- 本轮完成静态审阅、调用链核对与单测编写；未运行命令验证，新增单测并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
