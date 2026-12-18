# 2026-12-18 长计划 Batch L2：强化流派与主武器温和引导抽卡执行文档

## 1. 目标

按 [`2026-09-30-fun-first-game-roadmap.md`](../design/2026-09-30-fun-first-game-roadmap.md) §5.1 与 §5.3 改善 6 槽 18 张卡池中纯均匀随机导致「前中段流派摊平、迟迟无法成型」的体验短板，同时严格遵守 §12「不过度保底」红线：

1. `EnhancementManager.drawEnhancements(ownedWeapons, activeEnhancements, preferredWeaponId?)` 新增可选 `preferredWeaponId`；
2. 在剩余可用卡数 `> 4` 时，在 4 个槽位中最多提供 **1 个方向延续位**（其余 3 槽保持完全自由随机，且最终 4 张再次打乱卡位顺序）：
   - 优先级 1：玩家已投入的强化流派（爆炸连锁 / 标记猎杀 / 弹链爆发）中仍有未持有卡时，保留 1 张同流派延续卡（按当前已激活层数最高的流派优先）；
   - 优先级 2：尚未形成流派或同流派已无续卡时，若指定 `preferredWeaponId` 且该主武器有未持有卡，保留 1 张当前主武器强化卡；
3. `GameScene.handleEnhancementPickup()` 传入 `this.state.player.currentWeaponId`，不改变抽卡界面、不改变互斥/上限规则、完全向后兼容既有 2 参数调用方。

---

## 2. 范围

- 修改 `src/systems/EnhancementManager.ts`、`src/scenes/GameScene.ts`。
- 扩充 `tests/enhancements.test.ts`。

---

## 3. 验证方式

- 本轮完成静态审阅与边界测试编写；按约定不于本机跑测，登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
