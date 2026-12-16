# 2026-12-16 Phase M1：Canvas 战场离屏烘焙引擎与 12 套主题重建执行文档

## 1. 目标

按 [`2026-12-15-canvas-map-overhaul-plan.md`](../design/2026-12-15-canvas-map-overhaul-plan.md) 落地 **Phase M1**：建立模块化离屏 Canvas 2D 六层战场烘焙架构（`src/systems/map/`），彻底替代当前 32×32 单调平铺与粗糙纯色线条，让所有既有 10 套战役主题、无尽隔离区与通道模式立刻升级为高质感暗黑战术战场，并按本关静态掩体烘焙落地投影与接触 AO。

---

## 2. 范围

- 新增 `src/systems/map/MapNoise.ts`（确定性 PRNG、FBM 分形噪声缓冲与颜色混合工具）。
- 新增 `src/systems/map/MapThemes.ts`（16 套主题 + 通道模式完整色板、地表材质、局部氛围灯与 3 档章节气候配置）。
- 新增 `src/systems/map/MapSurfacePainter.ts`（L0/L1 宏观地表分区与材质肌理绘制）。
- 新增 `src/systems/map/MapLandmarkPainter.ts`（L2 全部主题建筑地标与战术路面标记绘制）。
- 新增 `src/systems/map/MapWearAndLighting.ts`（L3 叙事磨损、L4 静态掩体接地阴影/AO、L5 径向氛围灯光与暗角、立体边界护栏）。
- 新增 `src/systems/map/CanvasBattlefieldBaker.ts`（六层烘焙总入口、按 `(themeId, mood, layoutHash)` 缓存 Phaser CanvasTexture）。
- 修改 `src/systems/BattlefieldRenderer.ts`（浏览器 Canvas 环境优先走 `CanvasBattlefieldBaker`，无 Canvas 上下文时保持原有回退兼容 `battlefield-render-order.test.ts`）。
- 新增 `tests/canvas-battlefield-baker.test.ts`。

---

## 3. 性能与安全边界

- 噪声地表按 **1/4 分辨率（320×180）** 生成像素缓冲后双线性绘制到 1280×720 画布并叠加颗粒细节，避免 92 万像素逐点 JS 循环卡顿；
- 静态掩体投影仅烘焙非可破坏掩体（`!obstacle.breakable`），可破坏危墙留到 Phase M2 挂独立动态阴影；
- 地面平均明度严格受控（低饱和暗调），绝不抢夺红圈预警、子弹与感染体可读性。

---

## 4. 验证方式

- 本轮完成静态审阅、调用链与既有 `battlefield-render-order.test.ts` 兼容核对；按用户约定不于本机跑测，新增测试登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
