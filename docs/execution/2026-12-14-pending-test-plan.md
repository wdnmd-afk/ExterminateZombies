# 待执行测试总清单（2026-12-14 登记）

> **建立原因**：当前本机运行自动化测试与浏览器实景较卡顿，用户要求先集中完成开发类任务，将所有待执行的工程验证、受控实景、自然链复验与真人验收统一登记于本文档，后续在空闲时段或高配环境按清单逐项勾选执行。
>
> **基线信息**：基于 GitHub `origin/main` 基线 `9356038`（全量地图重构 M1～M4 + 长计划 L1～L4 已推送）+ `2026-12-18` 长计划收官批 L5（濒死反杀 `CLUTCH!` 与跨来源战术 `COMBO!`，待推送、尚未执行命令/实景验证）。
>
> **填报铁律**（遵循 `TESTING_RULES.md`）：
> 1. 每跑完一项，勾选 `[x]` 并回填真实退出码、实测数值、时间与证据路径；
> 2. 出现失败先保留首个失败证据与日志，禁止直接重试掩盖；
> 3. 各批次的用例计数不可跨时点相加，只记当次全量实测值；
> 4. 自动化与受控结果不代替真人主观体验（V6）。

---

## A. 工程与单元测试（V1 / V2，无浏览器，优先执行）

> 适用环境：任意已安装 `node_modules` 的终端，不启动 Chrome。总预计耗时约 1–2 分钟。

### T-01 新增与优化模块定向 Vitest 快跑
- **状态**：`[ ]` 待执行
- **目的**：最快确认第二～七批全部新增与优化模块（战役进场/导航/经济/武器对比/Boss 计时、`SpatialHash` / `WeaponManager` / `EnemyNavigation`、`textSync` / `DamageNumberManager` / `CorpseLayer` / `AreaEffectFactory`、`FlameConeSystem` / `WeaponEffectManager` / `Zombie` / `EnemyAbilitySystem`、通道 `Ally` / `CorridorDirector` / `CorridorCard`、`SoundManager` / `ObjectPool` / 爆炸大字池）全部通过。
- **命令**：
  ```bash
  npx vitest run tests/campaign-spawn-director.test.ts tests/campaign-economy-rules.test.ts tests/weapon-comparison-rules.test.ts tests/combat-diagnostics.test.ts tests/spatial-hash.test.ts tests/weapon-manager.test.ts tests/enemy-navigation.test.ts tests/text-sync.test.ts tests/damage-number-and-corpse-pool.test.ts tests/flame-cone-system.test.ts tests/combat-lifecycle-polish.test.ts tests/corridor-hotpath.test.ts tests/corridor-director.test.ts tests/corridor-progression.test.ts tests/sound-listener-throttle.test.ts tests/object-pool-usage.test.ts tests/debrief-layout.test.ts tests/wave-reward-rules.test.ts tests/campaign-progression.test.ts tests/boss-hud-layout.test.ts tests/frenzy-wiring.test.ts tests/campaign.test.ts tests/campaign-elites.test.ts tests/campaign-moments.test.ts tests/canvas-battlefield-baker.test.ts tests/canvas-obstacle-baker.test.ts tests/campaign-map-diversity.test.ts tests/ambient-overlay.test.ts tests/battlefield-render-order.test.ts tests/endless-overdrive-ammo-free.test.ts tests/enhancements.test.ts tests/endless-checkpoint.test.ts tests/archetype-synergy-rules.test.ts tests/combat-highlight-rules.test.ts
  ```
- **通过判据**：全部 34 个测试文件通过，退出码 `0`。
- **预计耗时**：30–55 秒。
- **实测结果**：`待填`

### T-02 全量 Vitest 回归
- **状态**：`[ ]` 待执行
- **目的**：核验全仓规则、配置完整性（`validateGameConfig`）、UI/场景接线、地图 Canvas 烘焙、长计划 L1～L5 与对象池无任何回归（在 `2bd4c3e` 既有 75 文件 / 1352 项基础上累计新增 16 文件）。
- **命令**：
  ```bash
  npm test
  ```
- **通过判据**：全量测试通过（预计 91 文件），退出码 `0`。
- **预计耗时**：20–45 秒。
- **实测结果**：`待填`

### T-03 全量独立 Node 测试（含二期武器矩阵与证据治理脚本测试）
- **状态**：`[ ]` 待执行
- **目的**：验证新增 `tests/cdp-weapon-comparison.test.mjs`、`tests/audit-evidence-storage.test.mjs` 及全部既有 `tests/*.test.mjs`（驱动策略、菜单导航、事件记录、资源清单、图片代理、本地候选预检等）。
- **命令（Bash）**：
  ```bash
  node --test tests/*.test.mjs
  ```
- **命令（PowerShell）**：
  ```powershell
  $nodeTests = Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Select-Object -ExpandProperty FullName
  node --test @nodeTests
  ```
- **通过判据**：全部独立 Node 用例通过（在既有 89 项基础上新增 5 项），退出码 `0`。
- **预计耗时**：10–20 秒。
- **实测结果**：`待填`

### T-04 TypeScript 类型检查与生产分包构建
- **状态**：`[ ]` 待执行
- **目的**：核验全部新增/改动 TypeScript 文件零类型错误，且 Vite 生产打包正常生成 `dist/` 并正确拆出 `vendor-phaser`、`game-config` 与精简业务主 chunk（无 Rollup 循环 chunk 警告）。
- **命令**：
  ```bash
  npm run typecheck
  npm run build
  ```
- **通过判据**：`typecheck` 退出码 `0`；`build` 退出码 `0`；业务主 JS chunk 体积显著低于原 2.22 MB 单体包，且 `vendor-phaser` / `game-config` 独立输出。
- **预计耗时**：15–30 秒。
- **实测结果**：`待填`

---

## B. 受控实景专项对比（V4，需本机 Chrome + 空闲 CDP 端口）

> 前置条件：A 类 T-01～T-04 全部通过；空闲机器（确认浏览器帧率可稳定 ≥45 FPS）；确认目标 CDP 端口（如 `9723`）未被占用。

### T-05 二期武器对比矩阵（AA-12 部分构筑 × 三档交战距离 + M4A1/TESLA 参照）
- **状态**：`[ ]` 待执行
- **目的**：实测 AA-12 七种合法构筑（`base` / `drum` / `dragon` / `slug` / `drum-dragon` / `drum-slug` / `all`）在 `120px`（无衰减）/ `200px`（0.68 衰减）/ `290px`（0.34 衰减）下的单体 Boss 与近/中距清群实绩，并与 M4A1 / TESLA 同距离横向对照，作为后续是否微调武器数值的客观依据。
- **命令**：
  ```bash
  node scripts/cdp-weapon-comparison.mjs weapon-comparison-phase2-r01 9723 aa12-matrix
  ```
- **通过判据**：
  - 零浏览器 console error / pageerror / 失败请求；
  - 正常输出 `comparison.json` 与 `summary.json`；
  - 所有超时用例原样保留不重跑掩盖，人工核对前后截图与残血/耗时分布。
- **建议证据目录**：`docs/execution/evidence/2026-12-14-campaign-balance-phase2/weapon-comparison-phase2-r01/`
- **预计耗时**：10–18 分钟（共 61 组受控用例）。
- **实测结果**：`待填`

### T-06 导航与翼侧分流专项复验
- **状态**：`[ ]` 待执行
- **目的**：验证 `EnemyNavigation.getWaypoint` 增加 `laneBias` 后，仍保持 360 案地图几何零穿墙、原第 22/27 关绕障现场通过、斜墙/斜卡车嵌墙恢复正常、危墙坍塌清缓存与 64 敌共享单张距离场。
- **命令**：
  ```bash
  node scripts/cdp-enemy-navigation.mjs navigation-phase2-r01 9721
  ```
- **通过判据**：所有导航几何、碰撞、暂停冻结与嵌墙恢复断言通过，零异常、测试浏览器与服务正常关闭。
- **建议证据目录**：`docs/execution/evidence/2026-12-14-campaign-balance-phase2/navigation-phase2-r01/`
- **预计耗时**：2–4 分钟。
- **实测结果**：`待填`

---

## C. 战役哨兵、自然链与本地候选包（V5，较耗时，建议空闲高配环境）

> 前置条件：B 类通过；记录并核对最终产物与源码指纹；完成后记得按 `scripts/cleanup-debug.ps1` 清理临时 `.debug-*` profile（保留自然链主存档）。

### T-07 战役教学期第 1–2 关回归
- **状态**：`[ ]` 待执行
- **目的**：确认第 1–2 关教学期未受中后期多侧包抄、翼侧偏置与经济收紧影响，新存档从仅沙漠之鹰起步通关解锁 MP5、刷新存档一致。
- **命令**：
  ```bash
  EZ_EVIDENCE_ROOT=docs/execution/evidence/2026-12-14-campaign-balance-phase2 EZ_ACCEPTANCE_TACTICAL=1 EZ_CHROME_RENDERER=auto node scripts/cdp-scene-acceptance.mjs campaign phase2-first-levels-r01 9720 2 1
  ```
- **通过判据**：第 1、2 关自然通关，刷新后成绩与军械许可一致，零浏览器异常。
- **预计耗时**：3–5 分钟。
- **实测结果**：`待填`

### T-08 战役中后期哨兵复验（第 25、27–30 关，重点读取精确 Boss 时长与经济诊断）
- **状态**：`[ ]` 待执行
- **目的**：对比 `2bd4c3e` 导航基线，重点核查终局 `CombatDiagnostics` 新增字段：
  1. `campaignBalance.spawnSideCounts`：四边进场分布较均衡，不再长期单侧排队；
  2. `campaignBalance.randomEnhancementDropsGranted`：后期总强化次数收敛在约 9 次（而非 18 次全抽干）；
  3. `campaignBalance.medicinePityTriggers` 与结算 `remainingMedicines`：药品余量回归合理压力且无枯竭死局；
  4. `bossEncounter.phaseDurationsMs` / `totalDurationMs`：拿到第 25 关猩红猎杀者与第 30 关腐化母体三阶段各自精确毫秒耗时，据此决定下一批是否微调 Boss 血量倍率。
- **命令**：参考 `scripts/cdp-campaign-trial.mjs` 对第 25、27–30 关执行隔离哨兵试玩（与 12-04 导航哨兵同口径，每关单次尝试、1200 秒墙钟上限）。
- **通过判据**：目标关卡完成，零异常/失败请求，首败原样保留，生成对比报告。
- **建议证据目录**：`docs/execution/evidence/2026-12-14-campaign-balance-phase2/late-trial-r01/`
- **预计耗时**：20–30 分钟。
- **实测结果**：`待填`

### T-09 导航 + 二期完整 1–30 关同存档自然链
- **状态**：`[ ]` 待执行
- **目的**：当前完整 1–30 关自然链证据仍停留在导航前基线（`48e46dd`，2026-12-03）；需在导航与二期平衡稳定后重跑一条完整的同存档 1–30 自然链并刷新核验全部 30 关成绩与 17 武器许可。
- **命令**：使用 `scripts/cdp-scene-acceptance.mjs campaign` 分批接续同一隔离 profile（参见 `docs/execution/2026-12-03-campaign-remaining.md`）。
- **通过判据**：同存档、正式参数、逐关自然解锁通关 1–30，刷新后存档一致，零浏览器异常。
- **预计耗时**：90–150 分钟（可分批执行）。
- **实测结果**：`待填`

### T-10 生产短局基准与本地候选包重建
- **状态**：`[ ]` 待执行
- **目的**：现有 `.release-candidates/progress-20261202-r01/` 不包含 `2bd4c3e` 导航改动与 `2026-12-14` 二期改动；需基于最新构建重跑 30 秒生产短局并重建本地候选包做回环 HTTP/MIME/字节校验。
- **命令（PowerShell）**：
  ```powershell
  $env:EZ_CHROME_RENDERER = 'auto'
  node scripts/cdp-production-benchmark.mjs phase2-prod-r01 9724 30
  node scripts/prepare-local-release.mjs .release-candidates/phase2-r01 docs/execution/evidence/2026-10-08-scene-acceptance/phase2-prod-r01/build.json docs/execution/evidence/2026-12-14-campaign-balance-phase2/release-report-r01.json
  ```
- **通过判据**：30 秒生产短局零异常/零长任务、首末截图确认真实战斗；候选包全部文件回环 HTTP/MIME/字节一致（预期退出码 `2` 表示技术通过、外部发布门禁仍开放）。
- **预计耗时**：2–3 分钟。
- **实测结果**：`待填`

### T-14 Canvas 重构地图与 8 种 2.5D 掩体目视验收（Phase M1～M4）
- **状态**：`[ ]` 待执行（需浏览器目视）
- **目的**：在真实浏览器中核对全部 16 套战役 Canvas 主题、3 档章节气候（1–10 黄昏 / 11–20 夜战 / 21–30 危机）、8 种 2.5D 立体掩体、危墙坍塌碎砖废墟、无尽跨章换图、通道装甲走廊与动态氛围层（含无障碍 `flash=off` 关闭效果），确认暗地亮前景战术可读性（红圈预警、子弹与感染体轮廓清晰）。
- **建议抽查节点**：战役第 1、2、3（危墙坍塌）、9（焚化厂）、12（夜战）、21（高架高速）、22（停机坪）、23（地铁厅）、25（军营）、27（反应堆）、30（母巢深渊）+ 通道模式 + 无尽跨章。
- **实测结果**：`待填`

### T-15 长计划爽感玩法闭环验收（Batch L1～L4）
- **状态**：`[ ]` 待执行（需浏览器试玩）
- **目的**：实机核验 `2026-09-30-fun-first-game-roadmap.md` 四项长计划核心玩法：
  1. **L1 无尽过载 II/III 免耗弹**：20/35 连杀触发瞬间自动补满当前有限武器弹匣、取消旧换弹、期间开火不扣弹且切枪不重复白送满匣，HUD 显示 `免耗`，固定关卡严格隔离；
  2. **L2 强化流派温和引导**：6 槽 18 卡下前两次选卡能看出主武器/流派延续方向，同时保留 3 槽自由随机；
  3. **L3 无尽章间检查点**：打完第 10 波章节 Boss 并选完本章全部抽卡后弹出「第 1 章已肃清」面板，验证「继续下一章（Enter/1）」无缝保留构筑并切换第 2 章 Canvas 地图，验证「见好就收 · 结算（2）」进入 `EXTRACTED` 胜利撤离战报且不解锁固定关卡；
  4. **L4 流派共鸣与多杀高光**：同流派达 2/3 张时选卡提示「流派成形/精通」且结算 `AUGMENTS` 卡展示主导流派；350ms 瞬杀 ≥4 只触发爆破/贯穿清场高光提示且受 2.5s 冷却约束不刷屏。
- **实测结果**：`待填`

---

## D. 真人验收与外部发布门禁（V6 / P5 / P6，Agent 不可代签）

### T-11 P2 / V6 真人试玩与核心记忆点签认
- **状态**：`[ ]` 待执行（需真人）
- **入口文档**：[`docs/acceptance/PLAYTEST_ACCEPTANCE.md`](../acceptance/PLAYTEST_ACCEPTANCE.md)
- **核心覆盖**：
  - 外部试玩者独立完成一局并说出至少三个记忆点（P2 门槛）；
  - 战役前/中/后期难度、多侧夹击压力、精英识别、换枪必要性（M4A1 vs AA-12 / TESLA / 重火力）、强化构筑取舍与 Boss 阶段节奏主观评估；
  - 通道 lane-v5 选枪/强化/队友/首领压迫感主观评估；
  - 视觉、武器手感、诱饵站位图目视及耳机+扬声器混音（G3-4）签认。

### T-12 P5 目标设备与主流浏览器性能验收
- **状态**：`[ ]` 待执行（需真实目标设备）
- **入口文档**：[`docs/RELEASE_READINESS.md`](../RELEASE_READINESS.md)
- **核心覆盖**：用户指定的真实目标机器上，使用 Chrome / Edge / Firefox 实测生产包在 50/100/150 敌压力下的帧率与流畅度，以及公开试玩反馈收集。

### T-13 P6 许可、仓库减重与发布/回滚决策
- **状态**：`[ ]` 待执行（需权利人/用户决策）
- **入口文档**：[`docs/RELEASE_READINESS.md`](../RELEASE_READINESS.md)
- **核心覆盖**：
  - 确定根目录源码 `LICENSE` 与项目生成视觉素材的对外使用范围；
  - 决策仓库大体积证据 PNG 减重策略（见 `main-goal.md` §3.4）；
  - 明确目标版本、部署环境、回滚演练及对外发布授权；
  - 按需决定是否将 GitHub `origin/main` 最新改动同步回 GitLab `main`（当前 GitLab 停留在 `48e46dd`）。
