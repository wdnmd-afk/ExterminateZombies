# 2026-12-18 长计划 Batch L4：流派共鸣里程碑、结算构筑总结与多杀清场高光执行文档

## 1. 目标

按 [`2026-09-30-fun-first-game-roadmap.md`](../design/2026-09-30-fun-first-game-roadmap.md) §3.2 / §4.5 / §5.1 及 [`FUN_FIRST_DESIGN.md`](../design/FUN_FIRST_DESIGN.md) §1 完成最后一批长计划核心爽感闭环，让玩家能清晰回答「这一枪改变了什么、这一局是什么打法」：

1. **流派共鸣里程碑（`src/systems/ArchetypeSynergyRules.ts`）**：
   - 玩家在「爆炸连锁 / 标记猎杀 / 弹链爆发」任一流派达到 **2 张（成形）** 或 **3+ 张（精通）** 时，在选卡瞬间给出清晰播报，并在结算页 `已选强化 // AUGMENTS` 卡片预留的 `detail` 行展示本局主导流派（零破版）；
   - 提供克制的流派共鸣系数（有界、不递归自触发）。
2. **瞬时多杀清场高光反馈（350ms 窗口 ≥ 4 杀 + 2500ms 冷却）**：
   - 单发穿透或连锁爆炸瞬间清掉 ≥ 4 只感染体时，触发简洁战术高光播报（`爆破清场 ×N!` / `贯穿清场 ×N!` / `瞬间清场 ×N!`）与 A 级短慢动作（受全局 5s 冷却约束，无震屏、不糊屏）。
3. **全量长计划状态与待执行测试总清单收口**。

---

## 2. 范围

- 新增 `src/systems/ArchetypeSynergyRules.ts`。
- 修改 `src/scenes/GameScene.ts`、`src/scenes/LevelClearScene.ts`、`src/scenes/GameOverScene.ts`。
- 新增 `tests/archetype-synergy-rules.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`、`README.md`。

---

## 3. 验证方式

- 本轮完成静态审阅、调用链与边界测试编写；按约定不于本机跑测，全部待测与验收项集中登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
