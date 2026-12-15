# 2026-12-15 音频监听、对象池与爆炸文字热路径优化执行文档

## 1. 目标

完成第七批开发优化，消除音频空间更新、对象池高频借出以及连环爆炸文字创建造成的隐藏性能与内存抖动：

1. **`SoundManager.setListenerPosition` 静止短路（`src/systems/SoundManager.ts`）**：玩家静止或位移不足 1px 时跳过每帧 60 次的 Web Audio 监听坐标写入与全部活跃循环声像重算；`applyVolumes()` 传 `force = true` 保证音量设置变更立即刷新。
2. **`ObjectPool.tryAcquire` 零数组分配峰值统计（`src/utils/ObjectPool.ts`）**：原实现每次借出子弹/粒子/特效/敌人都会调用 `group.getMatching('active', true)` 分配临时数组并 `includes` 扫描；改为直接遍历 `children.entries` 单遍零分配统计，保留完全相同的峰值口径。
3. **`AreaEffectFactory` 爆炸文字（`BOOM!` / `KRAK!`）轻量对象池（`src/systems/AreaEffectFactory.ts`）**：连环油桶与高爆武器不再反复 `scene.add.text` / `destroy()`，复用最多 8 个带容量上限的 Text 对象，并在 `clearTransientEffects()` / `destroy()` 安全清理。

---

## 2. 范围

- 修改 `src/systems/SoundManager.ts`、`src/utils/ObjectPool.ts`、`src/systems/AreaEffectFactory.ts`。
- 扩充 `tests/audio-priority.test.ts`、`tests/object-pool-usage.test.ts`、`tests/damage-number-and-corpse-pool.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

---

## 3. 操作步骤与风险控制

1. `SoundManager`：新增 `hasListenerPosition` 标记（首次设置必刷新），之后 `!force && Math.abs(x - this.listenerX) < 1 && Math.abs(y - this.listenerY) < 1` 直接短路；`applyVolumes()` 传 `force = true`。
2. `ObjectPool`：`tryAcquire()` 直接遍历 `this.group.children.entries` 计算 `activeCount` 与 `alreadyCounted`（若测试桩未提供 `entries` 则安全回退 `getActive()`，确保 100% 兼容既有单测桩！）。
3. `AreaEffectFactory`：引入 `blastTextPool`（idle）与 `activeBlastTexts`（上限 8，超限跳过防糊屏），`clearTransientEffects()` 取消全部活跃爆炸文字 Tween 并归还池中，`destroy()` 彻底销毁全部池与活跃文字对象。

---

## 4. 验证方式

- 本轮完成静态审阅、调用链与测试桩兼容核对；按用户约定不于本机运行命令验证，新增单测并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
