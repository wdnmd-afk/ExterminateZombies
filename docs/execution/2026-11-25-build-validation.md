# 标准测试与生产构建恢复

本轮按用户“按照这个流程完成下一步的测试和构建”推进，在 `b4b6545` 及上一轮进度文档修改上修复工程入口，并验证相关界面与生产启动。范围包含必要的依赖／锁文件调整、本地回归、类型检查、构建和浏览器检查。

## 修复

- 固定 Phaser `3.80.1`、Vite `6.4.6`、Vitest `4.1.12`。Vite 6 满足 Vitest 4 的 peer 范围，恢复标准 `npm test`，无需调用 `.ignored` 中的旧工具。
- 同步 npm／pnpm 锁文件，避免 npm 安装 Phaser 3.90 而 pnpm 安装 3.80。npm 的 `overrides.vite = "$vite"` 使传递依赖也使用同一兼容版本。
- 19 处字距改为 Phaser 正式 `Text.setLetterSpacing()` API，保留原数值／字号，并在测宽前生效；同步按钮测试替身与旧注释。
- 修复字距实景检查发现的图鉴布局：Boss 徽标避让档案标题与序号，档案介绍／处置建议利用原有空白上移，保留完整文案和字号，使末条建议停在页脚分隔线上方。
- 生产预览暴露短音频内联导致黑屏：3963 字节的 `player-hurt-03.mp3` 被转成 data URL，Phaser 3.80 的 base64 XHR 路径只提供 `responseText`，音频加载器却需要 `response` ArrayBuffer。构建配置现在将音频输出为独立文件，其他资产保留默认内联规则。
- 生产采样脚本改用当前新存档的手枪整备流程，移除旧六枪前置；启动已有异常时立即失败，不继续把空画布当战斗采样。

## 环境与证据

- Windows，本轮 Node `22.16.0`、npm `10.9.2`、pnpm `11.21.0`、Chrome `158.0.8127.38`。
- 工程命令使用项目当前 pnpm 安装树；npm 安装另在独立临时目录验证。两者 Phaser／Vite／Vitest 版本一致；TypeScript 分别为 `5.5.4`／`5.9.3`，不声称对两套安装树都重复跑了全量回归。
- 测试开关：`unlockAllWeapons=false`、`enhancementDropChance=null`、`monsterArtReviewWave=false`；开发作弊关闭。
- 浏览器使用独立 profile 与回环地址，不修改日常用户存档。生产浏览器不暴露 `window.__GAME__`。
- 本批证据根目录：[2026-11-25-build-validation](evidence/2026-11-25-build-validation/)。主页脚本沿用固定证据根，单独使用 [build1125-menu-r01](evidence/2026-11-10-main-menu-layout/build1125-menu-r01/)。

## 工程验证

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 标准 `npm test` | 最终代码 74 文件、1333 项通过 | `commands/test-verified.json`、`test-verified.txt` |
| 全部 `.test.mjs` | 9 文件、78 项通过 | `commands/node-tests.json`、`node-tests.txt` |
| `npm run typecheck` | 退出 0；最终构建前再次执行类型检查，原 19 处错误清零 | `commands/typecheck.json`、`commands/build-verified.txt` |
| `npm run build` | 最终代码完整执行 TypeScript 检查及 Vite 生产打包，退出 0 | `commands/build-verified.json`、`build-verified.txt` |
| `pnpm install --frozen-lockfile` | 通过 | `commands/pnpm-frozen.json` |
| 独立目录 `npm ci --no-audit --no-fund` | 通过，安装 47 个包 | `commands/npm-ci.json` |

同一批次的重复运行不累加用例数。最终主 JS 为 2,219.22 kB（gzip 618.63 kB），保留原有大于 500 kB 的警告，未通过提高阈值隐藏。短音效已输出独立 mp3，与原文件逐字节一致，见 `dependency-and-audio-check.json`。

## 浏览器验证

- `build1125-menu-r01`：1920×1080、1366×768、960×720，七组首页布局快照；按钮无重叠、文字在按钮内，真实点击整备／无尽／狂潮／军械库／图鉴／设置／许可入口，通道暂停返回和继续通过。零异常、零失败请求，已目视窄窗口及挂起状态。
- `text-layout-r04`：最终修复后 26 组快照通过，覆盖 1366×768／DPR 1 与 960×720／DPR 2 的主页、整备、两图鉴、Home／End、长名称、四个 Boss 和按钮按压取消。实际字距、逻辑可视区边界、徽标避让及说明到页脚间距均通过，零异常／失败请求；母体与坦克页面已目视确认。独立新存档的武器和配装仍仅手枪。
- `build1125-prod-r02`：修复音频后，生产版从新存档真实进入无尽战斗，30 秒零异常／失败请求，开始和结束截图均确认在战场。
- `build1125-prod-r03`：图鉴布局修复后的最终构建再次完成上述 30 秒生产检查；开始与结束截图已目视，`window.__GAME__` 不存在。此为启动／短局基线，不是完整通关或目标设备认证。GPU 为 AMD RX 6600，rAF 约 60 Hz 不等同于 Phaser 内部 FPS。
- 最终生产目录含 126 个文件、92,900,474 字节，指纹 `4fb854dafdbdf035b0625aa1cc9a373a69b6eab91ef56034ad67d53e0e15f65d`，见 `build1125-prod-r03/build.json`。

## 保留的失败与修复依据

- npm 10.9.2 首次更新锁文件，以及携带旧锁／无锁的两次隔离尝试，均在 Arborist `#loadPeerSet` 报 `edgesOut` 空引用。日志显示其解析了 Vite 8 的可选 devtools → Vitest 5 依赖环。加入 Vite 版本约束后，隔离生成锁文件及全新 `npm ci` 均成功；未使用 `--force` 或 `--legacy-peer-deps`。失败原始输出保留在 `commands/npm-lock*.txt`。
- `build1125-prod-r01`：构建命令成功，但生产页面因音频 `decodeAudioData` 异常黑屏；该次 60 Hz rAF 只证明空页面在刷新，不能作为游戏性能或启动成功证据。
- `text-layout-r01`：刷新后的等待误读旧主页，采样时新页面仍在 BootScene。脚本改为先确认离开旧页面，再等待真实新主页，保留原失败。
- `text-layout-r02/r03`：文字 API、边界与交互检查通过，但目视发现怪物图鉴 Boss 徽标覆盖标题、末条处置建议越过页脚分隔线；修复后 `r04` 补精确避让断言及四 Boss 复验通过，不倒改旧截图或旧结论。

## 范围边界

本轮 V0／V1／V2 工程验证通过，相关页面与生产短局客观检查通过。它们不替代新版战役 1—30 完整自然链、通道 v5 三首领自然成功、目标设备压力测试或 V6 真人体验。未提交、推送、部署或公开发布。

本轮浏览器与服务由各脚本关闭，输入已释放；证据和独立浏览器 profile 保留。自动执行策略拒绝清理本轮临时安装目录（仅返回 `blocked by policy`），因此 `.debug-build-npm-lock-r01`、`.debug-build-npm-lock-r02`、`.debug-build-npm-lock-aligned` 保留在忽略目录中，不影响项目安装树或构建产物。
