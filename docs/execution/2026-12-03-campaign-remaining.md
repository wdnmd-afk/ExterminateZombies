# 2026-12-03 剩余战役关卡接续测试

**结论：剩余第 21—30 关全部自然通关，同一新存档的第 1—30 关成长链客观通过。** 最终刷新后保留 30 关成绩及全部 17 把武器许可；第 30 关 445.336 秒、701 杀、102 HP，腐化母体已击败。真人手感、平衡与目标设备验收仍开放。

汇总证据：[完整链核验](evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r03/campaign-chain-audit.json)、[最终存档与刷新](evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r03/campaign-progress.json)、[最终结算截图](evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r03/level-30-attempt-1-result.png)。

## 本轮十关结果

下表使用不含暂停的战斗计时；墙钟时长见逐关 JSON。每批每关一次尝试，第 22 和 27 关的首轮驾驶器停滞另行保留，不能把整批写成首次全过。

| 关卡 | 战斗秒数 | 击杀 | 结算 HP | 成功批次 |
| --- | ---: | ---: | ---: | --- |
| 21 · 外缘反攻 | 299.563 | 594 | 105 | r01 |
| 22 · 广播争夺 | 310.595 | 570 | 83 | r02 |
| 23 · 坍塌走廊 | 329.894 | 727 | 105 | r02 |
| 24 · 深渠突围 | 291.080 | 588 | 105 | r02 |
| 25 · 猎杀封锁 | 314.095 | 593 | 95 | r02 |
| 26 · 重装集散 | 365.275 | 560 | 97 | r02 |
| 27 · 破碎阵地 | 362.342 | 628 | 105 | r03 |
| 28 · 核心实验室 | 355.293 | 616 | 105 | r03 |
| 29 · 最后焚化 | 353.276 | 671 | 89 | r03 |
| 30 · 感染源核心 | 445.336 | 701 | 102 | r03 |

本轮三个证据目录均位于 `docs/execution/evidence/2026-11-11-campaign-progress/`：

- [r01](evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r01/)：第 21 关通过，第 22 关驾驶器停滞后主动终止。
- [r02](evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r02/)：第 22—26 关通过，第 27 关达到墙钟上限。
- [r03](evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r03/)：第 27—30 关通过，完成全链核验与最终刷新检查。

第 25 关猎杀者与第 30 关腐化母体均正常击败。最终关采样覆盖母体 1／2／3 阶段，事件记录有远程、轰炸及召唤预警；这次自然通关不代替逐技能专门验收。最终结算显示“战役已全部完成”、新军械 GOLDEN M249 和唯一的返回主菜单按钮。

## 范围、环境与自然链来源

用户要求继续剩余关卡测试，随后在中断会话后再次要求继续。12-02 初始批次 `progress-20261202-campaign-start-r01` 从仅手枪的新存档自然通过第 1—2 关；`progress-20261202-campaign-chain-r01` 有第 3—20 关完整通关证据，第 21 关只有过程采样、没有终局或会话关闭记录，原样保留为中断。本轮从第 21 关接续，合计五批构成完整自然链。

- 隔离存档：`.debug-scene-progress-20261202-campaign-start-r01`，页面 origin `http://127.0.0.1:10680`，CDP 9680。
- 本机已有 Node v22.16.0、Chrome 158.0.8127.38、Vite；auto 渲染器实际为 AMD Radeon RX 6600 / Direct3D11 WebGL。未安装依赖。
- V4/V5 真实菜单、武器库、整备与键鼠战斗；没有注入解锁、生命、弹药、敌人或时间加速。
- 会话实际确认 `unlockAllWeapons=false`、`enhancementDropChance=null`、`monsterArtReviewWave=false`、`developerCheat=false`。
- 每批每关一次尝试、单关墙钟上限 1200 秒；每次复验均先保存失败、复现问题、验证修正并登记有限计划。

本轮命令（共同设置 `EZ_EVIDENCE_ROOT=docs/execution/evidence/2026-11-11-campaign-progress`、`EZ_ACCEPTANCE_TACTICAL=1`、`EZ_CHROME_RENDERER=auto`）：

```text
node scripts/cdp-scene-acceptance.mjs campaign progress-20261203-campaign-remaining-r01 9680 30 21 progress-20261202-campaign-start-r01
node scripts/cdp-scene-acceptance.mjs campaign progress-20261203-campaign-remaining-r02 9680 30 22 progress-20261202-campaign-start-r01
node scripts/cdp-scene-acceptance.mjs campaign progress-20261203-campaign-remaining-r03 9680 30 27 progress-20261202-campaign-start-r01
```

## 保留的失败与驾驶器修正

1. **第 22 关首轮停滞**：第 3 波剩余 4 只掩体后行走者，玩家 89 HP、步枪弹匣 7 发／备弹 36 发；驾驶器在相邻敌人之间切换时反复清空绕障路线。只读现场及截图见 r01/level-22-stall-observation.json/png。诊断后发送正常 Escape 暂停输入结束，原结果 `unexpected-menu-pause`，414.905 秒、317 杀；`external-stop.json` 与 `inputs.jsonl` 记录该动作。不能判通关或产品难度失败。
2. **第 27 关首轮超时**：第 2 波剩余两个不同掩体后的敌人，玩家 75 HP，245 杀；墙钟 1200.665 秒、战斗计时 1179.636 秒。前次修正只覆盖相邻目标，这次两个较远目标仍交替抢占导航。原 `wall-timeout`、采样和截图全部保留，摘要见 r03/prior-timeout-diagnosis.json。
3. **修正与有限复验**：只修改 `scripts/cdp-combat-policy.mjs`，策略 v7→v8→v9。相邻目标可复用射击区域路线；较远目标交替时，只要原目标仍存活且未远移、没有可见威胁，就完成当前绕障。障碍、敌人、红圈、弹道安全检查继续逐步执行；目标消失、远移或出现可见威胁时放弃原路线。产品源码、关卡、掉率、武器与敌人参数均未改。

新增 6 项回归，包括第 22／27 关真实地图及敌人坐标回放、相邻目标、远移、目标消失与可见威胁。两个现场回归均在对应旧逻辑下失败、修正后通过；失败输出 `navigation-regression-before.txt`（r01）和 `navigation-level27-before.txt`（r02）保留。复验计划见 r01/retry-plan.json 与 r02/retry-plan-level27.json。既有独立第 30 关阵亡和前日第 21 关中断也保留。

## 最终验证与证据边界

- **完整链核验通过**：首关仅手枪起点、第 1—30 关结果、每关只解锁下一关、许可与槽位、出战装备、击杀账本、自然存档衔接均符合判据；本轮三个会话的 43 份关键产品源码哈希与原自然存档批次一致。
- **本轮十关**：3249 个战斗采样、169 次强化选择冻结检查、20 处配置战术事件触发，逐项核对通过。结算中“所有有限武器同时不可用”计时均为 0；该读数不等于逐帧无空匣或平衡认证。
- **存档与清理**：本轮三批均通过刷新一致性检查；最终 30 关全部有通关成绩、17 武器许可齐全。三批均零浏览器异常／失败请求，浏览器与服务正常关闭；末次独立检查确认 CDP 9680、页面 10680 无监听，相关测试进程不存在。原自然 profile 和正式证据保留。
- **画面**：十张成功结算截图逐张检查，结果、解锁提示、面板和按钮符合对应阶段；另检查入场、第 27 关后续波次和最终母体第 3 阶段。各批 `visual-review.jsonl` 保存检查记录和 SHA-256，完整链核验对十张结算图再次校验指纹。
- **驱动回归**：`node --test tests/cdp-combat-policy.test.mjs tests/cdp-menu-navigation.test.mjs tests/cdp-event-recording.test.mjs` 共 **49 项通过**，记录见 r02/navigation-level27-after.txt 与 r03/driver-validation.json。此前 44／46 项是修正中间版本的相关子集，不相加；本轮未重跑与驱动无关的全量 Vitest、类型检查或生产构建。

复核入口：在项目根目录运行 `node docs/execution/evidence/2026-11-11-campaign-progress/progress-20261203-campaign-remaining-r03/audit-campaign.mjs --check-only`。脚本按证据实际值只读校验，不覆盖已有报告。中间 `progress-audit-through*.json` 只代表相应时点，最终以 `campaign-chain-audit.json` 为准。

结论为“客观通过，主观待验”。真人复玩、难度舒适度、音频、目标设备性能及发布条件维持原验收边界；本轮未提交、推送或发布。
