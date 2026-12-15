# 2026-12-15 通道模式（240 敌上限）热路径优化执行文档

## 1. 目标

针对通道模式（lane-v5，同屏上限 240 只感染体）的最高密度战斗场景，消除每帧高频扫描、短命对象分配与卡片受击冗余重绘，不改变任何通道数值、队友索敌优先级或卡片结算规则：

1. **`Ally` / `AllySquad` 索敌节流与回调复用（`src/entities/Ally.ts`）**：
   - 缓存当前锁定目标及 `lifecycleToken`，在 75ms 节流窗口内若目标存活且在射程内直接复用（目标阵亡/回池/出射程时当帧立即重选），将 4 名队友 × 240 敌的每帧扫描量降低约 75%；
   - 通过 `change` 事件缓存 `prefers-reduced-motion`，消除每帧读取 `matchMedia.matches`；
   - `AllySquad` 复用绑定好的 `fireBullet` 回调，消除每帧闭包分配。
2. **`CorridorDirector` 行军目标对象复用与零分配精英计数（`src/systems/CorridorDirector.ts`）**：
   - 在 `marchingLanes` 中直接复用 `{ x: CORRIDOR_BREACH_X, y }` 目标对象，并为未登记回退使用复用对象，消除 240 敌 × 60 FPS 下每秒 ~14,400 次 `{ x, y }` 短命对象分配；
   - `updateElites()` 用计数循环替代 `.filter(...).length` 数组分配。
3. **`CorridorCard` 血量文本脏检查（`src/entities/CorridorCard.ts`）**：
   - 缓存上次绘制的血量文案与填充色，高射速武器命中时仅在向上取整的 HP 文案或强调色变化时更新 `hpText` / `hpFill`。

---

## 2. 范围

- 修改 `src/entities/Ally.ts`、`src/systems/CorridorDirector.ts`、`src/entities/CorridorCard.ts`。
- 新增单元测试 `tests/corridor-hotpath.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

---

## 3. 操作步骤与风险控制

1. `Ally` 新增 `cachedTarget` / `cachedTargetToken` / `nextRetargetAtMs`（75ms 间隔），并在 `spawn()` 重置；当缓存目标 `!isCombatActive()`、`getLifecycleToken() !== cachedTargetToken` 或超出 `CORRIDOR_ALLY.range` 时立即失效重扫；`destroy()` 摘除 `matchMedia` 监听。
2. `CorridorDirector.marchingLanes` 存储 `{ token, target: { x, y } }`，`getSeekTarget` 返回 `lane.target`（调用方 `GameScene.updateZombies` 只读取 `destination.x / destination.y`，绝不原地修改）。
3. `CorridorCard` 在 `paintHp()` 中做 `lastHpText` 与 `lastHpColor` 脏检查，并在 `spawn` / `despawn` 重置。
4. 编写回归测试覆盖队友目标缓存命中与死亡即刻切换、通道行军目标复用一致性、卡片同值血量零重复重绘。

---

## 4. 验证方式

- 本轮完成静态审阅、调用链与测试兼容核对；按用户约定不于本机运行命令验证，新增单测统一并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
