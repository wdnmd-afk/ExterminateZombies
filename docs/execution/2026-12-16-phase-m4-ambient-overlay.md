# 2026-12-16 Phase M4：轻量动态氛围层与无障碍联动执行文档

## 1. 目标

按 [`2026-12-15-canvas-map-overhaul-plan.md`](../design/2026-12-15-canvas-map-overhaul-plan.md) 落地最后一期 **Phase M4**：在静态离屏 Canvas 底图之上叠加极轻量的动态环境微粒层（细雨、余烬火星、感染孢子、废土/冷光浮尘），让 16 套主题与无尽跨章场景拥有真实呼吸感，同时严控性能预算与无障碍兼容。

---

## 2. 范围

- 新增 `src/systems/map/AmbientOverlay.ts`：
  - 纯函数 `resolveAmbientPreset(themeId, mood)` 将 18 套主题与 3 档气候映射为 `rain` / `embers` / `spores` / `dust` 四种克制微粒表现；
  - 预分配最多 24 枚微粒（零每帧数组/对象分配），单 `Phaser.GameObjects.Graphics` 绘制；
  - 严格联动 `prefers-reduced-motion` 与无障碍设置 `accessibilitySettings.flash`（`off` 时自动静默隐藏，`reduced` 时自动减半粒子数与透明度）；
  - 支持无尽模式跨章动态调用 `setTheme(themeId, mood)` 即时切换气候。
- 修改 `src/scenes/GameScene.ts`：在 `create` / `update` / 无尽跨章 / `handleShutdown` 接入与清理 `AmbientOverlay`。
- 新增 `tests/ambient-overlay.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`（追加地图视觉目视检查项 `T-14`）、`main-goal.md`、`HANDOVER.md`、`README.md`。

---

## 3. 验证方式

- 本轮完成静态审阅、调用链与无障碍开关测试编写；按用户约定不于本机跑测，新增测试与地图目视检查已并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
