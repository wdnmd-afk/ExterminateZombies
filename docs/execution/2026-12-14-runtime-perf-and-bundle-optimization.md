# 2026-12-14 运行时热路径性能与构建分包优化执行文档

## 1. 目标

在已完成战役多侧进场、经济节流与 Boss 精确诊断（基线 `dd7455a`）的基础上，推进下一步工程与运行时性能优化计划，降低高同屏敌数（60–240 活跃感染体）下的每帧 GC 与 CPU 热点，并拆分长期存在的 2.22 MB 单体主 JS 生产包：

1. **`SpatialHash` 零字符串键与桶数组复用**：消除每帧 2,000+ 次模板字符串与短命数组分配，提供零分配 `forEachInRadius` 供高频分离力循环使用。
2. **`WeaponManager` 有效定义缓存与每帧可用统计降耗**：消除 `GameScene.update()` 每帧重复 10 次 `EnhancementManager.resolveWeaponDef` 深克隆和 `WeaponStatus[]` 临时对象分配。
3. **`EnemyNavigation` 共享目标格缓存与砖块边界预计算**：消除 64 只绕障敌人同帧重复执行 49 次 `nearby(target)` 碰撞扫掠，以及内循环中反复计算 AABB 四边界。
4. **`vite.config.ts` 稳定分包（`manualChunks`）**：将 `phaser` 引擎、`src/config/` 配置表与业务主包分离，提升浏览器长期缓存命中率并降低业务 chunk 体积。

> **零行为改变原则**：本批属于纯工程/性能优化，不改变任何玩法数值、碰撞判定、强化解析结果、存档格式或外部公开 API；所有现有单元测试与 `sceneMethod` 孤立测试保持 100% 兼容。

---

## 2. 范围

### 2.1 纳入范围

- 修改 `src/utils/SpatialHash.ts`：整数坐标键、重建时复用桶数组、新增 `forEachInRadius(x, y, radius, visitor)`（保留 `queryRadius` 原接口）。
- 修改 `src/systems/WeaponManager.ts`：缓存 `getEffectiveWeaponDef(weaponId)`（按 `activeEnhancements` 内容签名与通道武器增益版本号自动失效，并确保不把可变内部对象暴露给调用方误改）；新增低分配 `forEachOwnedWeaponAvailability`（或直接由 `GameScene` 读取缓存后的轻量可用态）。
- 修改 `src/systems/EnemyNavigation.ts`：预计算碰撞砖 `left/right/top/bottom` 边界，为 `NavigationGrid` 增加有界（最多 8 槽）的精确 `(target.x, target.y) -> goalIndex` 目标格缓存；`getDiagnostics()` 保持原有字段不变。
- 修改 `src/scenes/GameScene.ts`：
  - `update()` 武器可用时长统计改用无状态对象分配的轻量遍历（不再每帧调用 `getWeaponStatuses()` 分配 6 个 `WeaponStatus` 和 2 个数组）；
  - `updateZombies()` 邻近分离力优先使用 `this.enemySpatialHash.forEachInRadius`（并用可选回退兼容既有 `sceneMethod('updateZombies', ...)` mock 只提供 `queryRadius` 的测试桩！）。
- 修改 `vite.config.ts`：为 `build.rollupOptions.output.manualChunks` 配置 `vendor-phaser` 与 `game-config` 独立 chunk。
- 补充测试：
  - 扩充 `tests/spatial-hash.test.ts`（负坐标、大坐标、桶复用、`forEachInRadius` 与 `queryRadius` 等价性）。
  - 扩充 `tests/enemy-navigation.test.ts`（重复同目标绕障命中缓存、障碍变更后缓存随网格清空）。
  - 扩充 `tests/weapon-manager.test.ts`（强化 Set 变更后缓存立即失效、通道模式增益变化即时反映）。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`、`main-goal.md`、`HANDOVER.md`。

### 2.2 不在本批范围

- 不改变任何武器、敌人、关卡、Boss、强化卡或掉落配置数值。
- 不在本机自动运行测试/构建/浏览器压测（全部待验证项按约定追加登记至 `2026-12-14-pending-test-plan.md`）。

---

## 3. 操作步骤

1. **优化 `src/utils/SpatialHash.ts`**：
   - 坐标键改用安全整数编码 `((cellX + 32768) * 65536) + (cellY + 32768)`（支持正负格坐标，零字符串分配）。
   - `rebuild(items)` 仅遍历已有活跃桶将 `bucket.length = 0`，复用数组与 Map 节点；仅当长期空桶超过阈值或 `clear()` 时回收，避免长局无限增长。
   - 新增 `forEachInRadius(x, y, radius, visitor)`，原 `queryRadius` 复用同一核心逻辑保持完全兼容。
2. **优化 `src/systems/WeaponManager.ts` 与 `src/scenes/GameScene.ts` 武器统计**：
   - 在 `WeaponManager` 中维护按 `weaponId` 的 `WeaponDef` 解析缓存，命中条件校验当前 `activeEnhancements` 集合快照（`size` + 成员逐一比对，零字符串拼接分配！）与通道模式武器增益（`corridor?.firepowerLevel` / `corridor?.pierceBonus` 等实际参与 `resolveCorridorWeapon` 的字段）；任一变化即重算并刷新缓存。
   - 新增 `recordWeaponAvailability(delta, weaponAvailableMs)` 或 `accumulateAvailability(delta, stats)` 方法供 `GameScene.update()` 调用，消除每帧分配 `WeaponStatus[]` 与 `filter()` 数组。
3. **优化 `src/systems/EnemyNavigation.ts`**：
   - 内部把 `tiles` 同步预存为 `PreparedTile`（含 `left/right/top/bottom`），避免每帧数万次 `tile.x ± tile.width / 2` 计算。
   - 在 `NavigationGrid` 中增加 `goalCache: Map<string, number>`（最多 8 条 FIFO 淘汰，键为量化到 0.5px 的精确坐标或 `target.x,target.y`），使同帧 64 只怪绕障追同一目标时只执行 1 次 49 格搜索，而非 64 次。
4. **优化 `src/scenes/GameScene.ts` 的 `updateZombies()`**：
   - 分离力循环兼容调用：若 `typeof this.enemySpatialHash.forEachInRadius === 'function'` 则走零分配回调，否则回退 `queryRadius`（确保现有 `tests/enemy-navigation.test.ts` 与 `tests/frenzy-wiring.test.ts` 中只 mock 了 `queryRadius` 的测试桩 100% 通过！）。
5. **配置 `vite.config.ts` 生产分包**：
   - 在 `build.rollupOptions.output.manualChunks` 中将 `node_modules/phaser/` 拆为 `vendor-phaser`，将 `/src/config/` 拆为 `game-config`，并把 `chunkSizeWarningLimit` 保持审慎（或显式注释 `vendor-phaser` 本身约 1.5 MB 为 Phaser 3.80 引擎固定体积，业务 chunk 则降至 500 kB 内）。
6. **补充单元测试并更新待测清单与进度文档**。

---

## 4. 实施建议

- **缓存失效必须绝对严密**：`WeaponManager` 中外部测试或场景可能直接操作 `state.player.activeEnhancements.add(id)` / `.delete(id)` / `.clear()` 或直接替换 `state.player.activeEnhancements = new Set(...)`，因此绝不能仅靠 `Set` 引用相等判定命中，必须同时核对集合内容完全一致；通道模式下也要核对 `resolveCorridorWeapon` 读取的全部 `corridor` 字段，绝不允许脏缓存！
- **保持所有 `sceneMethod` 孤立测试兼容**：`GameScene.updateZombies` 在两个现有测试中都只注入了 `{ rebuild: vi.fn(), queryRadius: () => [] }`，因此采用 `if (this.enemySpatialHash.forEachInRadius)` 分支回退，既在运行时 100% 走零分配路径，又不破坏任何既有测试桩。

---

## 5. 潜在风险分析

| 风险 | 影响 | 缓解措施 |
| --- | --- | --- |
| `WeaponManager` 缓存失效条件漏掉通道模式或外部修改 `activeEnhancements` | 拿强化卡或通道升级后武器属性未立即更新 | 先核对 `resolveCorridorWeapon` 全部输入字段，每次访问缓存校验 `activeEnhancements` 全部元素及通道武器相关字段，任一不等即重算 |
| `SpatialHash` 复用桶数组导致上一帧实体残留在空桶中 | 幽灵碰撞/分离力 | `rebuild` 首步将全部 `activeBuckets` 置 `length = 0` 并清空活跃列表，单元测试显式覆盖连续重建与负坐标 |
| `EnemyNavigation` 目标格缓存跨障碍变更残留 | 危墙坍塌后沿用旧目标格 | 缓存挂在 `NavigationGrid` 实例上，`setObstacles()` 与 `clear()` 直接清空 `this.grids`，天然失效 |
| `manualChunks` 导致循环依赖或加载顺序异常 | 生产包白屏或初始化报错 | 只拆分纯底层第三方库 `phaser`（无反向依赖业务）和纯数据配置 `src/config/`（先核对 `src/config/` 是否有反向 import `src/scenes/` 或 `src/systems/`！） |

---

## 6. 优化方案

- 先检查 `src/config/` 全部 import，确认其依赖图是否干净（有无反向依赖 `systems/`/`scenes/`），再决定是只拆 `vendor-phaser` 还是同时拆 `game-config`，杜绝 Rollup 循环 chunk 警告。
- 在 `WeaponManager` 缓存里存储只读快照，且 `WeaponManager` 内部任何读取方均不原地修改 `WeaponDef` 字段，确保缓存绝对安全。

---

## 7. 验证方式

- **本轮静态验证**：逐项核对 `resolveCorridorWeapon` 全部读取字段、核对 `src/config/` 导入方向、核对 `SpatialHash`/`EnemyNavigation`/`WeaponManager`/`GameScene` 的类型定义与全部 `sceneMethod` 兼容。
- **延后命令与实景验证**：按用户要求，新增测试与构建分包体积核验统一追加登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)（不于当前卡顿本机运行）。
