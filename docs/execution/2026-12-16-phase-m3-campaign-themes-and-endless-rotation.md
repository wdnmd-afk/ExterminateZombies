# 2026-12-16 Phase M3：30 关主题池扩充、8 种掩体融入与无尽跨章换图执行文档

## 1. 目标

按 [`2026-12-15-canvas-map-overhaul-plan.md`](../design/2026-12-15-canvas-map-overhaul-plan.md) 落地 **Phase M3**：在 100% 保留既有 30 关掩体几何坐标与四向连通性（零破坏 56 处剧本时刻与导航回放测试）的前提下，彻底打破「30 关复用 10 套旧图 + 3 种掩体」和「无尽永远一张黑灰图」的视觉单调感：

1. **第 21–30 关全面启用 6 套全新独立 Canvas 战场主题（`canvasThemeId`）**：断桥高架高速、医院楼顶停机坪、废弃地铁换乘厅、军械防线营地、地下反应堆密室、终局母巢深渊；叠加三档章节气候（1–10 黄昏、11–20 夜战警戒、21–30 高压危机），全战役达 16 套独立视觉主题。
2. **8 种 2.5D 立体掩体按场景主题落地到 30 关**：在保持 `(x, y, width, height, rotation, breakable)` 几何坐标不变的基础上，为各主题的非可破坏掩体分配契合环境的 `sandbag`、`crate_stack`、`reactor`、`ruin_pillar`、`bio_cyst` 等新类型。
3. **无尽模式跨章动态换图**：每 10 波进入新章节时无缝切换底层烘焙战场纹理与气候氛围。

---

## 2. 范围

- 修改 `src/config/types.ts`、`src/config/campaign.ts`、`src/config/validate.ts`、`src/systems/BattlefieldRenderer.ts`、`src/scenes/GameScene.ts`。
- 新增 `src/systems/map/EndlessThemeRotation.ts`。
- 新增单元测试 `tests/campaign-map-diversity.test.ts`。
- 更新 `docs/execution/2026-12-14-pending-test-plan.md`。

---

## 3. 验证方式

- 本轮完成静态审阅、碰撞/剧本几何零漂移核对与单测编写；按用户约定不于本机跑测，新增测试并入 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
