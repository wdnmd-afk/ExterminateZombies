# 2026-12-15 战斗表现语义修复与实体生命周期收口执行文档

## 1. 目标

承接第四批渲染与效果层优化（`f604227`），修复四个在源码审阅中发现的真实战斗表现、对象池生命周期与高频渲染缺陷：

1. **修复冷冻喷射器扇形配色错配（`FlameConeSystem.ts`）**：原实现硬编码橙红色火焰三层配色，导致 `cryo_sprayer`（冷冻喷射器）喷出橙红火焰而非冷蓝寒雾；新增 `resolveConeVisualPalette(cone)`，当 `cone.slow !== null` 时自动切换冰蓝/冷青/霜白寒雾配色，统一冷/热视觉语义。
2. **修复 `WeaponEffectManager` 直接销毁 `EffectSpritePool` 池化火舌精灵的缺陷（`WeaponEffectManager.ts`）**：`flameJet` 从 `EffectSpritePool` 借出，但 `destroy()` 原先直接调 `this.flameJet.destroy()` 而非归还池中，存在关停期与 `EffectSpritePool.destroy()` 冲突隐患；改为走 `this.sprites.release(this.flameJet)`，且停火隐藏时同步释放回池，不长期占池名额。
3. **消除精英头顶标签受击重绘风暴与受击闪白 Timer 堆积（`Zombie.ts`）**：精英每次 `hurt()` 原先会重设位置、重调 `setColor` + `setText` + `setAlign`（单次受击 3 次 Canvas 重绘）并堆叠并发 `delayedCall(50, ...)`；改为 `spawn()` 时一次配置样式/位置，`hurt()` 仅在整数显示血量变化时调用 1 次 `setText`，并取消旧未到期闪白 Timer，关停/死亡时清理。
4. **精英/Boss 前摇中断后立即销毁残留预警图元（`EnemyAbilitySystem.ts`）**：在 `spawnWindup` 与 `spawnBossChargeWindup` 的 Tween `onUpdate` 中检查来源是否仍处于战斗存活且 `lifecycleToken` 未变，精英或 Boss 在前摇中途被击杀后立即移除地上预警圈/冲锋红道，避免「怪死了但假预警还在闪」的误导。

---

## 2. 范围

- 修改 `src/systems/FlameConeSystem.ts`：新增 `resolveConeVisualPalette`（含寒雾冷色与火焰暖色两套分层配色）。
- 修改 `src/systems/WeaponEffectManager.ts`：`hideFlameJet()` 与 `destroy()` 通过 `this.sprites.release(this.flameJet)` 归还 `EffectSpritePool`，不再直接销毁池化精灵。
- 修改 `src/entities/Zombie.ts`：拆分精英标签静态样式初始化与血量脏检查刷新；管理单个 `hurtTintTimer` 并在 `spawn` / `despawn` / `beginDeathAnimation` 清理。
- 修改 `src/systems/EnemyAbilitySystem.ts`：为 `spawnWindup` 与 `spawnBossChargeWindup` 增加来源存活中断清理。
- 扩充/新增测试：
  - 扩充 `tests/flame-cone-system.test.ts`（验证冷冻喷射器与喷火器走各自冷/暖色层与核心色）。
  - 新增 `tests/combat-lifecycle-polish.test.ts`（验证 `WeaponEffectManager` 通过 `sprites.release` 归还火舌而非 `destroy`、`EnemyAbilitySystem` 来源死亡时立即销毁预警图元）。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

---

## 3. 操作步骤

1. 在 `src/systems/FlameConeSystem.ts` 新增 `CRYO_LAYERS` 与 `resolveConeVisualPalette(cone)`，`draw()` 按 `palette.layers` 与 `palette.coreColor` 绘制。
2. 在 `src/systems/WeaponEffectManager.ts` 修改 `hideFlameJet()` 调用 `this.sprites.release(this.flameJet); this.flameJet = null;`，`destroy()` 只需调 `this.hideFlameJet()` 即可安全归还，绝不直接调用 `flameJet.destroy()`。
3. 在 `src/entities/Zombie.ts`：
   - 新增 `private lastEliteLabelHealth: number | null = null;` 与 `private hurtTintTimer: Phaser.Time.TimerEvent | null = null;`；
   - `spawn()` 中初始化 `eliteLabel` 的位置、颜色与居中对齐后调用 `refreshEliteLabel(true)`；
   - `hurt()` 中仅在整数血量变化时调 `refreshEliteLabel(false)`，并先 `this.hurtTintTimer?.remove(false)` 再排新的 50ms 复位回调（且回调执行后将 `this.hurtTintTimer = null`）；
   - `despawn()` 与 `beginDeathAnimation()` 同步清理 `hurtTintTimer` 并隐藏 `eliteLabel`。
4. 在 `src/systems/EnemyAbilitySystem.ts` 中，`spawnWindup` 与 `spawnBossChargeWindup` 接收 `zombie` 和 `sourceToken`，在 Tween `onUpdate` 检测 `!zombie.isCombatActive() || zombie.getLifecycleToken() !== sourceToken` 时立即 `tween.stop()` 并幂等销毁预警图元。
5. 编写对应单元测试，静态审阅并更新待测清单与入口文档。

---

## 4. 实施建议与风险分析

| 风险 | 影响 | 缓解措施 |
| --- | --- | --- |
| `WeaponEffectManager.hideFlameJet` 归还 `flameJet` 后，若喷火器短暂停顿又续喷是否频繁进出池 | 对象池本身是 O(1) 复用，且 `update()` 已含 `FLAME_JET_VISUAL.holdMs` 滞后窗口 | `EffectSpritePool.spawn/release` 零分配复用，且停火时归还可避免切枪后常驻占用 1/48 池名额，同时彻底杜绝关停期 `destroy` 冲突 |
| `EnemyAbilitySystem` 中 `onUpdate` 触发 `destroy()` 后 `onComplete` 再触发一次 `destroy()` | 潜在重复销毁报错 | 使用 `let cleaned = false` 幂等清理函数包装，确保每个图元最多销毁一次 |
| `Zombie.hurt()` 中 `hurtTintTimer` 在测试桩未返回 TimerEvent 时为 `undefined` | 可选链调用失败 | 使用 `this.hurtTintTimer?.remove?.(false)` 并在赋值时兼容 `?? null` |

---

## 5. 优化方案与验证方式

- 纯本地代码/视觉语义修复与池安全加固，零新依赖、零玩法数值变动。
- 本轮完成静态审阅、调用链核对与单测编写；按用户约定不于当前本机执行测试命令，全部新用例已登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
