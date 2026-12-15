# 2026-12-15 渲染层与效果层热路径优化执行文档

## 1. 目标

承接第三批计算与构建分包优化（`5555e53`），继续消除游戏运行期最高频的 **2D Canvas 文字重绘 / WebGL 纹理上传风暴** 与 **区域效果高频遍历 / 对象池边界隐患**，进一步提升中低配设备及高密度尸潮下的帧率稳定性：

1. **消除 `HUDScene.update()` 每帧 ~25 次无意义 `Text.setColor` 纹理上传**：在 Phaser 3 中，即使文本内容不变，每帧调用 `setColor()` 仍会无条件触发 `updateText()`（2D Canvas 重绘 + WebGL `texImage2D` 上传）。引入脏检查文本同步工具 `src/ui/textSync.ts`，仅在文本、颜色或最大宽度实际变化时才更新 Text 与重新计算 `fitTextWidth`。
2. **消除 `DamageNumberManager` 单次弹字 4 次连续 Canvas 重绘并加固对象池幂等**：将 `setText` / `setColor` / `setStroke` / `setFontSize` 合并为按 `kind` 缓存的最小重绘路径（同 `kind` 复用对象仅触发 1 次 `setText`，砍掉约 75% 重绘）；同时为 `release()` 增加幂等守卫，防止重复入池。
3. **优化 `AreaEffectFactory` 阻挡检测、半径查询与敌方爆发清理**：
   - 维护独立阻挡区子集，场上无粉尘阻挡区时 `isEnemyBlocked()` 直接 O(1) 返回 `false`（消除每帧 64–240 只怪对所有火焰区的闭包遍历）；
   - 为 `explode`、`playerPulse`、`applyFireTick`、`applySlowTick` 接入可选的 `queryZombiesInRadius` 零分配空间哈希查询（由 `GameScene` 传入 `SpatialHash.forEachInRadius`），将高密度尸潮下的范围扫描从 O(N) 降至局部格子；
   - 在 `updateEnemyBlasts` / `clearTransientEffects` 销毁 `blast.ring` 前先 `killTweensOf(blast.ring)`，消除对已销毁对象的残留 Tween 风险。
4. **优化 `CorpseLayer` 颜色计算并加固对象池幂等**：按 `tint` 缓存压暗后的颜色值，避免每只怪死亡重复构造 `Phaser.Display.Color`；为 `release()` 增加幂等守卫防止重复入池。

> **零玩法改变原则**：本批不改动任何战斗数值、视觉配色、布局位置或既有公开 API，仅消除冗余重绘、冗余全量遍历与潜在对象池/Tween 隐患。

---

## 2. 范围

### 2.1 纳入范围

- 新增 `src/ui/textSync.ts`（纯工具函数：`syncText`、`syncTextColor`、`syncFittedText`，零 Phaser 运行时强耦合，可单测）。
- 修改 `src/scenes/HUDScene.ts`：在每帧刷新的 `refreshFrenzyPresentation`、`refreshCorridorPresentation`、`refreshSkillPresentation`、`refreshMedicinePresentation`、`refreshAmmoPresentation`、`refreshArsenal` 与 `refreshBossStatus`（`refreshBossStatus` 不引入新自由变量以保持 `tests/boss-hud-layout.test.ts` 的 `sceneMethod` 兼容）接入脏检查，避免同值每帧重绘。
- 修改 `src/systems/DamageNumberManager.ts`：按池化 `Text` 实例缓存上次样式 `kind`，合并样式更新；`release()` 增加 `if (index < 0) return` 幂等守卫。
- 修改 `src/systems/CorpseLayer.ts`：按 `tint` 缓存压暗颜色；`release()` 增加 `if (index < 0) return` 幂等守卫。
- 修改 `src/systems/AreaEffectFactory.ts` 与 `src/scenes/GameScene.ts`：维护 `blockingZones` 快速路径、支持可选 `forEachZombieInRadius` 空间哈希加速、清理敌方爆发前 `killTweensOf(blast.ring)`。
- 新增/扩充测试：
  - 新增 `tests/text-sync.test.ts`（验证 `syncText` / `syncTextColor` / `syncFittedText` 同值零重绘、变化即更新）。
  - 新增 `tests/damage-number-and-corpse-pool.test.ts`（验证 `DamageNumberManager` 样式缓存减少重绘与重复 `release` 幂等、`CorpseLayer` 颜色缓存与重复 `release` 幂等）。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

### 2.2 不在本批范围

- 不改变 HUD 任何排版坐标、配色、文案格式或字号。
- 不在本机运行测试、类型检查、构建或浏览器实景（全部待测项追加至 `2026-12-14-pending-test-plan.md`）。

---

## 3. 操作步骤

1. **步骤一：实现 `src/ui/textSync.ts` 并接入 `src/scenes/HUDScene.ts`**
   - `syncText(target, text, color?)`：使用 `WeakMap` 记录每个 Text 实例上次写入的 `color`（不依赖非标准内部字段，且兼容任意测试桩）；仅在 `target.text !== text` 时调 `setText`，仅在颜色变化时调 `setColor`；返回 `boolean` 表示文本是否发生变化，供调用方决定是否需要重算 `fitTextWidth`。
   - `syncFittedText(target, text, maxWidth, color?)`：仅在文本内容或 `maxWidth` 变化时调用 `fitTextWidth(target, maxWidth)`。
   - 接入 `HUDScene.ts` 的六个每帧刷新路径；`refreshBossStatus` 仅使用内置 `target.text !== next` 守卫以 100% 兼容 `tests/boss-hud-layout.test.ts` 的 `sceneMethod` 绑定。
2. **步骤二：优化 `src/systems/DamageNumberManager.ts` 与 `src/systems/CorpseLayer.ts`**
   - `DamageNumberManager`：新增 `private readonly styleKinds = new WeakMap<Phaser.GameObjects.Text, DamageNumberKind>()`；当池化 `Text` 复用且 `kind` 未变时跳过 `setStyle`，仅调用 1 次 `setText`；`kind` 变化时一次性 `setStyle({ color, stroke, strokeThickness: 5, fontSize })` 再 `setText`；`release()` 发现 `index < 0` 立即返回。
   - `CorpseLayer`：新增 `private readonly darkenedTintCache = new Map<number, number>()` 缓存压暗色；`release()` 发现 `index < 0` 立即返回。
3. **步骤三：优化 `src/systems/AreaEffectFactory.ts` 并接线 `src/scenes/GameScene.ts`**
   - `AreaEffectFactory` 维护 `blockingZones: LingerZone[]`（同步增删与清空），`isEnemyBlocked` 在 `blockingZones.length === 0` 时直接返回 `false`。
   - `AreaEffectFactoryOptions` 新增可选 `forEachZombieInRadius?: (x: number, y: number, radius: number, visitor: (zombie: Zombie) => void) => void`，并在 `explode`、`playerPulse`、`applyFireTick`、`applySlowTick` 优先使用空间哈希局部扫描（查询半径附带 `MAX_ZOMBIE_RADIUS_PAD = 48` 避免大体型边缘漏判；未传回调时自动回退 `this.getZombies()`）。
   - 注意：`explode` / `playerPulse` / `applyFireTick` 回调内部会触发 `damageZombie` → 可能触发僵尸死亡回池并改变僵尸数组或连锁引爆；因此范围遍历前先把命中候选写入复用的局部数组再逐一结算伤害，彻底避免遍历期间修改容器或漏判！
   - `GameScene.create()` 构造 `AreaEffectFactory` 时传入 `forEachZombieInRadius` 委托给 `this.enemySpatialHash.forEachInRadius`（仅在 `enemySpatialHash` 已于本帧/近期同步时有效——等等！注意 `AreaEffectFactory.update()` 与 `updateZombies()` 的执行顺序！必须先核对 `GameScene.update()` 中两者的调用顺序，若 `areaEffects.update` 在 `enemySpatialHash.rebuild` 之前，则必须先确保空间哈希最新，否则可能查到上一帧旧位置或刚刷出的新怪！）。
4. **步骤四：补充单元测试与文档同步**。

---

## 4. 实施建议与关键核对

- **核对 `GameScene.update()` 中 `areaEffects.update` 与 `enemySpatialHash.rebuild` 顺序**：在编写 `AreaEffectFactory` 空间哈希接入前，先读 `GameScene.ts` 的 `update()` 下半段确认执行顺序，避免引入「新刷出的僵尸在同一帧首跳火焰未进空间哈希」的微妙边界 bug。
- **爆炸/火焰伤害遍历安全**：范围命中收集与伤害结算分两步（复用对象内暂存数组，结算后清零 `length = 0`），既零分配又防止 `damageZombie` 连锁引爆重入导致同一数组冲突（重入场景如连锁油桶嵌套 `explode` 时用独立局部数组，确保嵌套安全！）。

---

## 5. 潜在风险分析

| 风险 | 影响 | 缓解措施 |
| --- | --- | --- |
| `AreaEffectFactory` 查 `enemySpatialHash` 时机早于 `rebuild` | 刚生成的僵尸或大幅位移的僵尸在爆炸/火焰 tick 中漏判 | 先核对 `GameScene.update()` 执行顺序；仅在确认空间哈希与活跃僵尸同步，或于 `explode`/`update` 前保证一致时启用；否则保留轻量全量循环并专注于 `blockingZones` O(1) 优化 |
| `HUDScene` 中 `syncFittedText` 遗漏视口宽窄切换时的 `maxWidth` 变化 | 切换窗口宽度后文字未重新缩放到新宽度 | `WeakMap` 同时缓存上次的 `maxWidth`，任一变化立即重算 `fitTextWidth` |
| `DamageNumberManager.setStyle` 在自定义测试 stub 上与旧 `setColor`/`setStroke`/`setFontSize` 差异 | 若外部单测 mock 了旧方法可能报错 | 核对 `tests/` 下是否有针对 `DamageNumberManager` 的 mock；若用 `setStyle` 则与 Phaser 3 标准 API 一致，且只在 `kind` 变化时调用一次 |

---

## 6. 优化方案

- 通过 `WeakMap` 为每个 Phaser `Text` 实例绑定轻量状态缓存，对象销毁时自动随 GC 回收，零内存泄漏风险。
- `blockingZones` 独立子表与 `AreaEffectFactory` 爆炸/残留区解耦，无额外依赖。

---

## 7. 验证方式

- **本轮静态验证**：核对 `GameScene.update()` 调用序、核对 `HUDScene.ts` 全部 `sceneMethod` 绑定、核对 `DamageNumberManager` / `CorpseLayer` / `AreaEffectFactory` 类型与重入安全性。
- **延后命令与实景验证**：追加登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
