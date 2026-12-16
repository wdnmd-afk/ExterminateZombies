# 2026-12-16 Phase M2：2.5D 立体掩体 Canvas 动态烘焙与 8 种掩体体系执行文档

## 1. 目标

按 [`2026-12-15-canvas-map-overhaul-plan.md`](../design/2026-12-15-canvas-map-overhaul-plan.md) 落地 **Phase M2**：彻底告别 3 张固定掩体 PNG 被强行不等比拉伸且像纸片浮空的问题，建立按真实 `width × height` 动态烘焙的 8 种 2.5D 立体掩体体系，并升级可破坏危墙的三态与坍塌废墟表现。

---

## 2. 范围

- 修改 `src/config/types.ts`：扩展 `ObstacleKind` 为 8 种（保留 `container` / `wreck` / `barricade`，新增 `sandbag` / `crate_stack` / `reactor` / `ruin_pillar` / `bio_cyst`）。
- 修改 `src/config/environmentTextures.ts`：`OBSTACLE_TEXTURE_KEYS` 补全 5 种新掩体的回退位图键，保持 `satisfies Record<ObstacleKind, string>` 零破坏。
- 新增 `src/systems/map/CanvasObstacleBaker.ts`：按实际 `(kind, width, height, variant)` 动态绘制 2.5D 顶视立体结构（顶面材质、厚度侧壁、西北受光高光边、锈蚀/弹痕/细节）并做有界缓存（最多 48 槽）。
- 修改 `src/entities/Obstacle.ts`：
  - 优先采用 `CanvasObstacleBaker` 烘焙纹理，无 Canvas 上下文时自动回退 `OBSTACLE_TEXTURE_KEYS`；
  - 为可破坏危墙增加独立 `dynamicShadow`（完整/裂损显示，坍塌即隐）并在坍塌后绘制碎混凝土块 + 扭曲钢筋 + 地面焦灰废墟残骸。
- 新增 `tests/canvas-obstacle-baker.test.ts`。
- 同步更新 `docs/execution/2026-12-14-pending-test-plan.md`。

---

## 3. 验证方式

- 本轮完成静态审阅、碰撞逻辑零变更核对与单测编写；按用户约定不于本机跑测，新增用例登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
