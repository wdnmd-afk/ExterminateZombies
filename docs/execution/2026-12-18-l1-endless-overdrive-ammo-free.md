# 2026-12-18 长计划 Batch L1：无尽火力过载 II/III 临时弹匣免消耗执行文档

## 1. 目标

按 [`2026-09-30-fun-first-game-roadmap.md`](../design/2026-09-30-fun-first-game-roadmap.md) §4.4 落地无尽模式连杀爆发的「临时弹匣免消耗」体验包，让高连杀爆发不仅停留在伤害数字提升，更在操作层面形成短时倾泻火力的爽感窗口：

1. 过载 I（10 连杀，1.25× / 6s）：保持原轻量奖励，`ammoFree: false`；
2. 过载 II（20 连杀，1.5× / 8s）与过载 III（35 连杀，1.8× / 10s）：开启 `ammoFree: true`；
3. 触发免耗弹档位时，仅补满当前手持有限弹药武器的弹匣（不增加备用弹、不给无限弹手枪额外奖励），且若正在换弹则自动 `interruptReload()` 取消原换弹回调；
4. 持续期间有限武器开火不扣弹匣，仍遵守射速、蓄力、散射与冷却约束；切枪不补满新武器、不重置时长；
5. 同档位不重复刷新，高档覆盖低档不叠乘，暂停平移、死亡/退出/切模式清理，固定关卡严格隔离。

---

## 2. 范围

- 修改 `src/systems/EndlessModePolicy.ts`（`EndlessOverdriveSpec` 增加 `ammoFree: boolean` 与纯函数 `isEndlessOverdriveAmmoFree`）。
- 修改 `src/systems/GameState.ts`（`endlessOverdrive` 增加可选 `ammoFree?: boolean`，向后兼容既有测试夹具）。
- 修改 `src/systems/WeaponManager.ts`（`tryFire` 接入 `isEndlessOverdriveAmmoFree`，仅 `mode === 'endless'` 且有限武器生效）。
- 修改 `src/scenes/GameScene.ts`（`activateEndlessOverdrive` 触发免耗弹时对当前有限武器调用 `refillCurrentMagazine()`；禁止同档位未过期时重复刷新；`getEndlessOverdriveStatus` 透出 `ammoFree`）。
- 修改 `src/scenes/HUDScene.ts`（过载标签显示 `免耗弹` 并接入 `syncText` 避免每帧无变化重绘）。
- 新增单元测试 `tests/endless-overdrive-ammo-free.test.ts`。

---

## 3. 验证方式

- 本轮完成静态审阅、边界核对（弹药不为负、无残留换弹回调、切枪不重复补满、固定关卡严格隔离）与单测编写；按约定不于本机跑测，登记至 [`2026-12-14-pending-test-plan.md`](2026-12-14-pending-test-plan.md)。
