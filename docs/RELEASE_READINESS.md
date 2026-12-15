# 本地候选包与发布门禁

> **2026-12-15 第二～九批开发与分包改动后**：GitHub `origin/main` 已推进至 `da19f62`（含战役进场与经济节流、热路径与渲染优化、`vite.config.ts` `vendor-phaser`/`game-config` 分包、战报诊断与证据只读治理脚本）。以上改动尚未执行构建与本地候选重建，下方 `progress-20261202-r01` 仅覆盖 12-02 导航前版本，不得作为当前代码发布包；待跑测试与重建步骤已登记在 [`2026-12-14-pending-test-plan.md`](execution/2026-12-14-pending-test-plan.md)（`T-01`～`T-04`、`T-10`）。

> **2026-12-04 导航改动后**：工作区新增战役普通敌人绕障及嵌墙恢复，类型／生产构建及本机生产短局通过；尚未重建本地候选。下方12-02候选不包含导航改动，不得当作当前工作区发布包。首两关／后四关复验和武器对照见[本批记录](execution/2026-12-03-campaign-navigation.md)，真人／目标设备／许可／发布条件不变。

> 本文件是交付步骤，不是发布批准。当前版本仍为 `0.1.0`，源码 `LICENSE` 尚未由用户确定；不自动套用 MIT、不重新授权第三方或项目生成素材、不自动上传／部署。

> **2026-12-02 本地候选复验**：当前工作区重新通过标准测试、类型检查与生产构建，并完成本机 30 秒生产短局；新候选 `.release-candidates/progress-20261202-r01/` 的技术预检及回环 HTTP/MIME/字节核验 189/189 通过。报告见 [`release-report-r01.json`](execution/evidence/2026-12-02-local-progress/release-report-r01.json)。候选仅供本地复核，`publicReleaseReady=false`；源码／生成视觉授权、真人体验、目标设备、对外发布范围与授权仍开放，未部署或公开。

> **2026-11-25 工程基线（历史）**：`b4b6545` + 工程修复包含通道 v5、战役成长／精英和 IndexedDB 迁移。标准测试、类型检查、完整构建及本机生产短局通过，见[执行记录](execution/2026-11-25-build-validation.md)。当时仅更新 `dist`，新本地候选已由上述 12-02 批次补齐；真人／目标设备／许可等条件仍开放。

## 1. 历史候选变更说明

2026-11-09 增量：第 8—30 关各两处独立环境时刻、战术播报换行与动态背景、三张重火力采用原图及来源材料。第 3—30 关共 56 个受控实景用例通过；不冒称新增内容的全链自然通关或真人验收。候选指纹和最新命令结果以本批执行文档与 `main-goal.md` 为准，下列 10-10 说明属于历史候选范围。

最近已记录预检的历史候选为 `.release-candidates/content1109-r01/`，188/188 文件 HTTP 通过，含 62 份来源／许可材料；F-08 自然成功与三张原图来源已补齐。`publicReleaseReady=false`，真人／目标设备／许可／对外授权仍开放。30 秒生产短局只作为当时本机基线，不代替指定设备压力验收。

以下列表为 10-10 候选的历史范围，存档版本和数据库说明不适用于当前代码：

- 共用完整按下／松开交互，补齐设置、整备、卡片和 Credits；整备最后一槽与确认按钮不再遮挡，主页新增“制作与许可”。
- 新增七张 UI 图标／边框；Canvas 回退与 WebGL 共用八块图片边框，并修正高清文字纹理源分辨率同步。
- 五角色／17 武器使用原完整人物与枪层的分武器待机、射击、换弹、切枪姿态；不是新手绘逐帧动画，不改变伤害、射速和弹药。
- 第 3—7 关首批十个独立战术时刻使用油桶／面粉桶，近身 180px 跳过投放；不增加敌群预算。8—30 关的全面独立制作不在本批完成范围。
- 存档保持 v7；没有数据库／服务端迁移，不改变既有三模式纪录隔离。

历史限制中的 F-08 爆破自然成功缺口已于 11-09 关闭；全部真人体验、真实目标设备和公开试玩仍待完成，主 JS 大包警告保留。最新实际验收数和候选状态以 `main-goal.md` 与对应批次证据为准。

## 2. 可复现的本地候选包

在依赖已经安装、仍有本地验证授权的项目根目录执行；禁止因此自动运行 `npm install` 或 `npm ci`。每次使用新编号，不覆盖失败或旧候选。

```powershell
npm test
$nodeTests = Get-ChildItem -LiteralPath tests -Filter '*.test.mjs' | Select-Object -ExpandProperty FullName
node --test @nodeTests
npm run typecheck
npm run build
$env:EZ_CHROME_RENDERER = 'auto'
node scripts/cdp-production-benchmark.mjs <新编号> <空闲CDP端口> 30
node scripts/prepare-local-release.mjs .release-candidates/<新候选编号> docs/execution/evidence/2026-10-08-scene-acceptance/<新编号>/build.json docs/execution/evidence/<新证据目录>/release-report.json
```

尖括号表示需替换的参数，不原样输入。短局须再目视开始／结束图确认确实处于战斗。

预检复制生产包及当前来源／许可材料，实际数量以新候选报告为准；不复制 `node_modules` 全目录、AI 原图、浏览器配置、存档、日志或历史截图。`.release-candidates/` 已被忽略，避免把重复交付包纳入 Git。

检查项包括 226 个运行时文件、九个 UI 的登记接线、生产包所有文件指纹、生产实景所记录的源码、许可原文存在性，以及候选包逐文件回环 HTTP／MIME／字节校验。源码只比较实景记录过的文件，不把它声称为全仓库源码与构建的形式化一致性证明。

- `0`：本工具当前不使用此退出码表示可发布。
- `1`：技术预检失败，不得交付；保留现场，修复后生成新候选。
- `2`：本地材料和技术检查通过，但外部／发布门禁仍开放。**这是预期阻断，不能在流水线中忽略后自动部署。**

`release-report.json` 始终明确 `publicReleaseReady=false`。源码 `LICENSE` 即便出现，也不自动代表权利人确认了项目生成图或发布范围。

## 3. 必须由真实条件关闭的门禁

| 门禁 | 当前缺口 | 关闭方式 |
| --- | --- | --- |
| F-08 | 自然成功已补证（2026-11-09） | 225.152 秒／24930 分／311 杀／99 HP，三核心收集、首领击杀、正式纪录与刷新保持通过；未降低难度，真人体验仍开放 |
| P2／V6 | 独立一局、同一试玩者三个记忆点、视觉／手感／实听 | 使用 [`acceptance/PLAYTEST_ACCEPTANCE.md`](acceptance/PLAYTEST_ACCEPTANCE.md) 由真实参与者回填并留证 |
| P5 | 指定设备、Chrome／Edge／Firefox 实际体验与公开试玩 | 用户明确目标机器、合格标准和试玩渠道；本机 rAF 不能代替 |
| G7-3 | 原图缺口已关闭（2026-11-09） | 三张现存 v01 候选与归档副本均逐字节复现；SOURCE／REPRODUCTION 随候选携带，许可未因此获批 |
| P6 许可 | 源码许可和项目生成视觉对外使用范围 | 权利人明确决定；第三方许可证保持独立，必要时由专业人士审阅 |
| 对外发布 | 版本号、部署主机、路径、参与者／公众范围和授权 | 用户明确后执行；本轮只构造回环可检验的本地候选 |

## 4. 三张采用原图的准确交付要求

**2026-11-09 已完成**：本机实际存在三张 v01 候选，已验证并归档至 `src/assets/generated/heavy-weapons/`；`scripts/audit-heavy-weapon-sources.py` 可从归档只读复现。以下要求保留作后续来源变更的核验规范，不再表示当前缺料。

运行时成品为 132×48，不能从它们放大还原来源。需要备份持有人提供**当时实际采用的完整原图**、真实版本号、来源／生成记录及采用时间；普通候选即使同名也不直接认定为采用稿。

| 成品 | 管线期待的候选命名 |
| --- | --- |
| `src/assets/processed/weapons/gatling.png` | `TmpGenerate/weapon-gatling-icon-<采用版本>.png` |
| `src/assets/processed/weapons/golden_m249.png` | `TmpGenerate/weapon-golden-m249-icon-<采用版本>.png` |
| `src/assets/processed/weapons/flamethrower.png` | `TmpGenerate/weapon-flamethrower-icon-<采用版本>.png` |

当前成品 SHA-256、尺寸、字节数和已知候选目录只读检查结果由 `node scripts/audit-delivery-workspace.mjs docs/execution/evidence/<新目录>/workspace.json` 输出。未找回之前，这一项继续开放；四张战术道具采用原图已归档，不重复报缺。

收到材料后先用 `inspect_weapon_side_candidates.py <id> --version <真实版本>` 只读检查，再调用现有 `process_weapon_side_assets.build_icon()` 写入新的 `.asset-candidates/` 子目录，与成品逐字节比对。不要直接运行会覆盖成品的 `process_weapon_side_assets.py all`。能复现才归档到 `generated/` 并补 SOURCE、原图／成品指纹及采用依据；不能复现时保留差异，不伪造哈希匹配。

## 5. 获准后的部署与回滚步骤（尚未执行）

1. 冻结提交／候选 fingerprint、最终版本号、签认表和阻断清单。重新生成验证候选，不发布带“尚未获准”的旧包。
2. 先在指定主机的非公开版本目录放置整个 `payload`；`vite.config.ts` 当前 `base: './'`，入口及资源相对路径必须保持一致。使用 HTTP(S)，不双击 `file://`。
3. 部署 HTML 不长期缓存；内容哈希资产可用长期不可变缓存。验证正确 MIME、字体／音频加载、所有许可材料 URL、刷新／返回菜单、自然结算，以及旧 localStorage 向 IndexedDB 迁移、写入降级和恢复补写。
4. 使用负责人批准的稳定 URL 做灰度。`localStorage` 与 IndexedDB 均按 scheme／host／port 隔离；换域名或端口不会迁移存档，不能把新 origin 空存档报成数据损坏。收集反馈须事先取得参与者知情同意。
5. 保留上一已验证版本及其完整哈希清单；出现启动、存档或稳定流程阻断时切回上一个版本目录／发布指针，再次核验入口和资源。禁止通过删玩家 localStorage 或 IndexedDB“回滚”。当前已引入 IndexedDB 迁移，发布前须验证回退版本对新旧存档的兼容性；现有本地迁移用例不能代替部署回滚验证。
6. 回填真实部署／回滚结果后才关闭对应 P6 项。本轮仅完成方案和本地包验证，不声称已验证某个公共平台的缓存、发布或回滚操作。
