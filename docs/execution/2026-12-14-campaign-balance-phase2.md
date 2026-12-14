# 2026-12-14 战役难度与平衡计划第二批执行文档

## 1. 目标

基于 `2026-12-03-campaign-balance-review.md` 与 `2026-12-03-campaign-navigation.md` 的实测基线（Git 基线 `2bd4c3e`），按既定优先级完成第二批开发向任务，解决中后期战役的三个核心结构问题：

1. **中后期精英与远程进场组合及反单列分流**：打破当前所有普通感染体随机单边进场并沿共享距离场同一条直线排成纵队的问题，减少穿透武器（如 M4A1）一站到底一串收割的畸高收益，在中后期形成清晰的「中路承压 + 两侧包抄 + 错侧远程/精英」组合。
2. **补齐 AA-12 部分合法构筑与多交战距离的受控武器对比**：将武器对照矩阵从一期单一距离（200px）与“无强化/全三强化”二元对比，扩展至 AA-12 的独立合法子构筑（`base` / `drum` / `dragon` / `slug` / `drum+dragon` / `drum+slug` / `all`）与三档交战距离（`120px` / `200px` / `290px`），同时提供可单测的理论距离衰减与 DPS 分析规则。
3. **核对并收紧战役强化获取节奏、医疗掉落规模与 Boss 阶段时长审计**：针对后期单关 520–700 只怪导致随机强化包期望达 20+ 个（直接抽干全部 18 张卡、消除构筑取舍并使第 25/30 关 Boss 战前 100% 满配融化）和随机药品期望达 40+ 份（结算永远满药）的根因，建立战役专属的规模归一化与软保底机制，并提供只读的 30 关经济与 Boss 阶段时长审计模型。

> **克制原则**：本批不盲目统一削弱 M4A1、不修改普通受击无敌（500ms）与基础药品初始库存、不修改 Boss 血量倍率（避免与强化节奏调整耦合导致无法归因）。所有改动仅作用于可独立量测的变量组，且不改变无尽、狂潮与通道模式语义。

---

## 2. 范围

### 2.1 纳入范围

- **战役多侧进场与翼侧分流**：
  - 新增 `src/systems/CampaignSpawnDirector.ts`（纯规则：分章多侧/角色化进场选点、翼侧偏置分级）。
  - 修改 `src/systems/EnemyNavigation.ts`（`getWaypoint` 增加向后兼容的 `laneBias = 0` 可选参数，实现开阔中远距温和弧线分流与绕障近等距通道分流）。
  - 修改 `src/entities/Zombie.ts`（为实例增加只读 `spawnSequence`，用于稳定交替分配左右翼侧）。
  - 修改 `src/systems/WaveManager.ts`（`spawnZombie` 回调透传可选 `batch?: { index: number; size: number }`）。
  - 修改 `src/scenes/GameScene.ts`（战役模式接入进场编排器、导航侧偏与经济调控，保留测试桩与跨模式隔离）。
- **AA-12 部分构筑与多交战距离对比**：
  - 新增 `src/systems/WeaponComparisonRules.ts`（二期对比矩阵、构筑校验与距离衰减理论评估）。
  - 新增 `scripts/cdp-weapon-comparison-matrix.mjs`（可独立单测的实景矩阵与汇总构建模块）。
  - 修改 `scripts/cdp-weapon-comparison.mjs`（向后兼容 `baseline`，新增 `aa12-matrix` 套件与任意距离/强化卡子集支持）。
- **战役经济与 Boss 阶段时长核对**：
  - 新增 `src/systems/CampaignEconomyRules.ts`（战役普通怪强化包与药品掉落规模归一化、低血量医疗软保底、30 关经济与 Boss 阶段时长只读审计函数）。
  - 修改 `src/scenes/GameScene.ts`（`spawnDrops` 区分 `regular` 与 `boss` 来源，仅对战役普通掉落应用规模归一化，Boss 与阶段奖励及测试覆盖开关不受限）。
- **单元测试与进度同步**：
  - 新增 `tests/campaign-spawn-director.test.ts`
  - 新增 `tests/campaign-economy-rules.test.ts`
  - 新增 `tests/weapon-comparison-rules.test.ts`
  - 新增 `tests/cdp-weapon-comparison.test.mjs`
  - 更新 `main-goal.md`（同步本批进度并顺带校正 §2.1 P4 栏的旧文档漂移）。

### 2.2 不在本批范围

- 不修改 `src/config/weapons.ts`、`src/config/enhancements.ts`、`src/config/zombies.ts` 中的武器伤害/射速/Boss 血量/基础掉落表。
- 不修改 `src/config/campaign.ts` 的 30 关血量预算、精英总数与阶段奖励结构（确保不破坏 `campaign.test.ts` 与 `campaign-elites.test.ts` 门禁）。
- 不修改无尽、狂潮、通道模式与 IndexedDB 存档结构。
- 本轮按全局开发规则默认不擅自执行 `npm test`、`typecheck`、`build` 或浏览器实景命令，待用户同意后再执行对应验证。

---

## 3. 操作步骤

1. **步骤一：战役进场编排与导航分流**
   - 编写 `src/systems/CampaignSpawnDirector.ts`：
     - `CampaignSpawnDirector` 类：维护近期进场边记录，提供 `pickSpawnPosition(input)`；第 1–2 关保持基础随机边与同批间距，第 3–10 关引入同批分边与防扎堆，第 11–30 关为远程/炮击/召唤精英优先选择错侧远端边、为冲锋精英/高速侧翼优先选择与主潮垂直的侧翼边。
     - `resolveCampaignFlankBias(input)`：第 1–5 关返回 `0`（保护教学期）；Boss/诱饵目标返回 `0`；重装前排（`tank`/`bloater`/`headless`）保持中路压迫（`0`）；第 6–15 关为常规与侧翼敌人分配 `±0.5` 级侧偏，第 16–30 关分配 `±1.0` 级侧偏。
   - 扩展 `src/systems/EnemyNavigation.ts`：
     - `getWaypoint(from, target, radius, laneBias = 0)`：`laneBias === 0` 完全沿用原路径；非零时在开阔视线且距目标 > 130px 时尝试温和弧线前瞻点（最大 20°、经 `navigationSegmentClear` 和边界校验），在绕障时对严格下降的合法邻域点施加不超过 10px（< 24px 步长）的同侧偏好，保持共享距离场与绝对不穿墙。
   - 调整 `src/entities/Zombie.ts`、`src/systems/WaveManager.ts` 与 `src/scenes/GameScene.ts` 完成接线与生命周期清理。
2. **步骤二：战役强化与医疗经济调控及 Boss 时长审计**
   - 编写 `src/systems/CampaignEconomyRules.ts`：
     - 强化包随机掉落按关卡阶梯缩放（1–5 关 `1.0`、6–10 关 `0.7`、11–15 关 `0.55`、16–20 关 `0.45`、21–30 关 `0.35`）并设定单局随机掉落软上限（6–10 关 4、11–15 关 5、16–20 关 6、21–30 关 7；叠加阶段固定 2 次，后期每关落于约 9 次选择 / 18 卡池 50%，保留构筑取舍并大幅减少高频弹窗打断）。
     - 医疗掉落按关卡阶梯缩放（1–5 关 `1.0`、6–10 关 `0.8`、11–15 关 `0.65`、16–20 关 `0.5`、21–30 关 `0.4`），且在玩家生命 `< 45%` 且绷带+急救库存均为 `0` 时自动恢复 `1.0` 软保底。
     - 编写 `auditCampaignEconomyAndBossPacing(levels)` 输出 30 关强化/医疗调控前后期望及 8 个 Boss 关三阶段血段与理论耗时区间。
   - 在 `src/scenes/GameScene.ts` 的 `spawnDrops` 中区分 `regular` / `boss` 来源，对战役普通掉落应用上述规则，显式尊重 `TESTING_FLAGS.enhancementDropChance` 测试覆盖开关，并在 `create` / `handleShutdown` 重置本局随机强化包计数。
3. **步骤三：AA-12 部分构筑与多距离受控武器对比**
   - 编写 `src/systems/WeaponComparisonRules.ts`，复用 `EnhancementManager.resolveWeaponDef` 与 `WeaponCombatRules.resolveDropoffMultiplier` 提供二期矩阵与理论评估函数。
   - 编写 `scripts/cdp-weapon-comparison-matrix.mjs` 并升级 `scripts/cdp-weapon-comparison.mjs`，支持 `baseline`（兼容一期 18 组）与 `aa12-matrix`（AA-12 六种构筑 × 三距离 + M4A1/TESLA 基准）。
4. **步骤四：补充单元测试与文档同步**
   - 编写 3 个 Vitest 规则/接线测试文件与 1 个独立 Node 测试文件。
   - 静态审阅全部调用链、类型定义与已有 `sceneMethod` 测试兼容性。
   - 更新 `main-goal.md` 状态与待验证清单。

---

## 4. 实施建议

- **保持现有单测零破坏**：`tests/enemy-navigation.test.ts` 与 `tests/frenzy-wiring.test.ts` 通过 `sceneMethod('updateZombies', ...)` 孤立测试 `GameScene.updateZombies`，且严格校验 `navigation.getWaypoint` 为 3 参数调用；因此 `GameScene.updateZombies` 中必须通过 `this.resolveCampaignFlankBias?.(zombie, seekTarget) ?? 0` 读取偏置，且仅当 `laneBias !== 0` 时传第 4 参数。
- **不污染共享对象**：进场选点、导航分流与经济调控全部作为纯函数/独立类实现，在 `GameScene.create()` 初始化并在 `handleShutdown()` 清理，避免 `sleep/wake` 复用场景实例时跨局串状态。
- **遵循“单批可归因”**：暂不叠加 Boss 血量倍率调整，先通过强化获取节奏收敛与反单列分流拿到真实对照读数，再决定后续是否微调第 25/30 关 Boss 血量。

---

## 5. 潜在风险分析

| 风险 | 影响 | 缓解措施 |
| --- | --- | --- |
| 导航弧线侧偏导致敌人在玩家附近绕圈不接触，或贴墙时撞卡 | 战斗节奏拖长或重新出现卡墙停滞 | 距目标 `<= 130px` 自动归零直线贴身；弧线前瞻点必须通过 `navigationSegmentClear` 与战场边界检查，失败立即回退直线目标；绕障侧偏权重严格 `< 10px`（小于 `24px` 步长）且仅允许 `remaining` 严格下降 |
| 中后期多侧进场把远程怪刷在玩家脸前 | 制造不公平的瞬时伤害尖峰 | 远程与炮击/召唤精英选点强制与玩家距离 `>= 260px`（若所有候选不足则选最远点），并且第 1–2 关关闭强制多侧包抄 |
| 战役强化/医疗节流误伤无尽、狂潮、通道或测试开关 | 影响其它模式平衡或导致自动化测试无法触发强化 | 仅在 `mode === 'level'` 且来源为 `regular` 时生效；`TESTING_FLAGS.enhancementDropChance !== null` 时直接豁免强化节流；阶段奖励与 Boss 掉落完全豁免 |
| 升级 `cdp-weapon-comparison.mjs` 破坏既有命令调用 | 历史复现命令失效 | 缺省第 3 参数仍为 `baseline`（原 18 组），仅显式传入 `aa12-matrix` 时启用二期矩阵 |

---

## 6. 优化方案

- **零额外寻路内存开销**：翼侧分流直接复用现有按半径缓存的共享 BFS 距离场（仍保持每半径最多 4 个目标场），不为每只敌人单独建图。
- **高内聚纯规则层**：进场编排、经济调控、武器距离评估均脱离 Phaser 场景独立成纯 TypeScript 模块，既方便 Vitest 毫秒级覆盖边界条件，也便于后续接入只读审计脚本。

---

## 7. 验证方式

### 7.1 本轮静态与代码级验证（默认执行）

- 逐文件审阅类型定义、边界条件与调用链（`WaveManager` → `GameScene` → `CampaignSpawnDirector` / `EnemyNavigation` / `CampaignEconomyRules`）。
- 核对所有通过 `sceneMethod` 提取 `GameScene` 方法的现有测试（`enemy-navigation.test.ts`、`frenzy-wiring.test.ts`、`campaign.test.ts`、`campaign-elites.test.ts`、`wave-reward-rules.test.ts`），确认无未绑定自由变量与签名冲突。
- 核对 `validateGameConfig()` 与配置完整性规则不受破坏。

### 7.2 建议用户确认后执行的命令与实景验证（本轮未自动运行）

因用户本机运行测试较卡顿，本批及历史未闭环的全部待测项（`T-01`～`T-13`，涵盖定向/全量 Vitest、独立 Node、类型/构建、二期 AA-12 多距离武器矩阵、导航复验、战役第 1–2 / 25 / 27–30 哨兵、导航+二期完整 1–30 自然链、生产短局与候选包重建、真人 V6 与目标设备/发布门禁）已统一登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)，后续按清单逐项勾选并回填证据。
