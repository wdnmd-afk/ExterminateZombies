import { describe, expect, it, vi } from 'vitest';
import { EnemyNavigation, navigationSegmentClear, type NavigationPoint } from '../src/systems/EnemyNavigation';
import { LEVELS } from '../src/config/levels';
import { buildRotatedRectTiles, type AabbTile } from '../src/utils/geometry';
import { sceneMethod } from './helpers/scene-method';

const tilesFor = (level: number): AabbTile[] => LEVELS[level - 1].obstacles!.flatMap(tile => buildRotatedRectTiles(tile.x, tile.y, tile.width, tile.height, tile.rotation));
function pursue(navigation: EnemyNavigation, from: NavigationPoint, target: NavigationPoint, radius: number, tiles: AabbTile[], steps = 1200): number {
  for (let step = 0; step < steps; step++) {
    if (Math.hypot(from.x - target.x, from.y - target.y) < radius + 18) return step;
    const next = navigation.getWaypoint(from, target, radius);
    const distance = Math.hypot(next.x - from.x, next.y - from.y);
    if (distance === 0) break;
    const fraction = Math.min(1, 3 / distance);
    const position = { x: from.x + (next.x - from.x) * fraction, y: from.y + (next.y - from.y) * fraction };
    expect(navigationSegmentClear(from, position, radius, tiles), 'navigation may not cross solid geometry').toBe(true);
    Object.assign(from, position);
  }
  return Infinity;
}

describe('战役敌人绕障', () => {
  it.each([
    [22, { x: 621.1429286499258, y: 609 }, { x: 632.4188204073299, y: 348.3152788052078 }, 14],
    [22, { x: 584.1687640704076, y: 609 }, { x: 632.4188204073299, y: 348.3152788052078 }, 14],
    [27, { x: 950.9082115679057, y: 584.5599643069173 }, { x: 776.5255061675385, y: 363.6873410052559 }, 10],
    [27, { x: 1052.8232458831835, y: 396.21344041843014 }, { x: 776.5255061675385, y: 363.6873410052559 }, 14],
  ] as const)('第%d关原停滞位置可经实际碰撞砖绕到玩家附近', (level, from, target, radius) => {
    const tiles = tilesFor(level), navigation = new EnemyNavigation();
    navigation.setObstacles(tiles);
    expect(pursue(navigation, { ...from }, target, radius, tiles)).toBeLessThan(600);
  });

  it('开放视线保持原目标且不构建寻路网格', () => {
    const navigation = new EnemyNavigation(); navigation.setObstacles([{ x: 300, y: 100, width: 60, height: 40 }]);
    const target = { x: 900, y: 400 };
    expect(navigation.getWaypoint({ x: 100, y: 400 }, target, 14)).toBe(target);
    expect(navigation.getDiagnostics().grids).toBe(0);
  });

  it('窄缝允许小体型通过，不能把大体型送进不可通行空间', () => {
    const tiles = [{ x: 200, y: 85, width: 20, height: 170 }, { x: 200, y: 315, width: 20, height: 170 }];
    const navigation = new EnemyNavigation(400, 400); navigation.setObstacles(tiles);
    const target = { x: 350, y: 200 };
    expect(pursue(navigation, { x: 50, y: 150 }, target, 14, tiles)).toBeLessThan(200);
    expect(pursue(navigation, { x: 50, y: 150 }, target, 34, tiles)).toBe(Infinity);
  });

  it('贴近砖角时按圆形实体净空判断，不以扩大矩形封死退路', () => {
    const tile = { x: 100, y: 100, width: 40, height: 40 };
    expect(navigationSegmentClear({ x: 70, y: 70 }, { x: 60, y: 70 }, 14, [tile])).toBe(true);
    expect(navigationSegmentClear({ x: 60, y: 70 }, { x: 100, y: 100 }, 14, [tile])).toBe(false);
    expect(navigationSegmentClear({ x: 0, y: 100 }, { x: 200, y: 100 }, 0, [tile])).toBe(false);
  });

  it('危墙坍塌后立即释放旧图，转为直接追击', () => {
    const navigation = new EnemyNavigation();
    navigation.setObstacles([{ x: 640, y: 360, width: 60, height: 200 }]);
    const from = { x: 500, y: 360 }, target = { x: 800, y: 360 };
    expect(navigation.getWaypoint(from, target, 14)).not.toBe(target);
    navigation.setObstacles([]);
    expect(navigation.getWaypoint(from, target, 14)).toBe(target);
    expect(navigation.getDiagnostics()).toEqual({ grids: 0, fields: 0, fieldBuilds: 0, detours: 0 });
  });

  it('相同目标共享搜索，缓存有界，诱饵改向不复用过期终点', () => {
    const navigation = new EnemyNavigation(); const tiles = [{ x: 640, y: 360, width: 60, height: 300 }]; navigation.setObstacles(tiles);
    const from = { x: 500, y: 360 }, target = { x: 800, y: 360 };
    for (let count = 0; count < 100; count++) navigation.getWaypoint(from, target, 14);
    expect(navigation.getDiagnostics().fieldBuilds).toBe(1);
    for (let y = 200; y < 500; y += 24) navigation.getWaypoint(from, { x: 800, y }, 14);
    expect(navigation.getDiagnostics().fields).toBeLessThanOrEqual(4);
    const lure = { x: 400, y: 500 };
    expect(navigation.getWaypoint(from, lure, 14)).toBe(lure);
    navigation.clear(); expect(navigation.getDiagnostics().grids).toBe(0);
  });

  it('屏幕外出生点仍能绕过入口障碍而不被网格边界钳死', () => {
    const tiles = [{ x: 100, y: 360, width: 80, height: 160 }]; const navigation = new EnemyNavigation(); navigation.setObstacles(tiles);
    expect(pursue(navigation, { x: -24, y: 360 }, { x: 600, y: 360 }, 14, tiles)).toBeLessThan(400);
  });

  it('不可达目标和无效的障碍内目标不会生成穿墙捷径', () => {
    const tiles = [{ x: 640, y: 360, width: 40, height: 720 }]; const navigation = new EnemyNavigation(); navigation.setObstacles(tiles);
    const from = { x: 400, y: 360 };
    expect(navigation.getWaypoint(from, { x: 900, y: 360 }, 14)).toBe(from);
    expect(navigation.getWaypoint(from, { x: 640, y: 360 }, 14)).toBe(from);
  });
  it.each([
    [{ x: 358.45510038302905, y: 581.9127857431926 }, { x: 622.3294731452745, y: 287.14749698457285 }, 10],
    [{ x: 262.1767541168162, y: 346.0972642863521 }, { x: 629.001208817858, y: 216.32625278315012 }, 11],
  ])('已嵌入斜墙／卡车的刚体先退出重叠，再恢复正常追击', (start, target, radius) => {
    const tiles = tilesFor(27), navigation = new EnemyNavigation(); navigation.setObstacles(tiles);
    const from = { ...start };
    expect(navigationSegmentClear(from, from, radius, tiles)).toBe(false);
    let escaped = false;
    for (let step = 0; step < 30; step++) {
      if (navigationSegmentClear(from, from, radius, tiles)) { escaped = true; break; }
      const next = navigation.getWaypoint(from, target, radius);
      const distance = Math.hypot(next.x - from.x, next.y - from.y);
      if (distance === 0) break;
      const fraction = Math.min(1, 2 / distance);
      from.x += (next.x - from.x) * fraction; from.y += (next.y - from.y) * fraction;
    }
    expect(escaped).toBe(true);
    expect(pursue(navigation, from, target, radius, tiles)).toBeLessThan(600);
  });
});

describe('真实场景导航接线', () => {
  const update = sceneMethod('updateZombies', { isBossZombie: (id: string) => id.endsWith('_boss'), LURE_SETTINGS: { arrivalRadius: 40 } });
  it.each(['level', 'endless', 'frenzy', 'corridor'])('%s 保留目标语义与技能朝向', mode => {
    const player = { x: 600, y: 360 }, lure = { x: 300, y: 300 }, waypoint = { x: 200, y: 200 };
    const zombie = { x: 100, y: 100, body: { center: { x: 100, y: 100 } }, def: { id: 'walker', radius: 14 }, updateAbility: vi.fn(), seek: vi.fn() };
    const navigation = { getWaypoint: vi.fn(() => waypoint) };
    const scene = { mode, player, time: { now: 1000 }, getActiveZombies: () => [zombie], enemyNavigation: navigation,
      enemySpatialHash: { rebuild: vi.fn(), queryRadius: () => [] }, areaEffects: { isEnemyBlocked: () => false },
      enemyAbilitySystem: { handle: vi.fn() }, lureSystem: { getTarget: () => lure } };
    update.call(scene, 16);
    expect(zombie.updateAbility).toHaveBeenCalledWith(1000, 600, 360);
    expect(navigation.getWaypoint).toHaveBeenCalledTimes(mode === 'level' ? 1 : 0);
    expect(zombie.seek).toHaveBeenCalledWith(1000, mode === 'level' ? 200 : 300, mode === 'level' ? 200 : 300, 0, 0, mode === 'level' ? 0 : 54);
  });
  it('Boss 保留原移动／技能机制', () => {
    const zombie = { x: 100, y: 100, body: { center: { x: 100, y: 100 } }, def: { id: 'tank_boss', radius: 30 }, updateAbility: vi.fn(), seek: vi.fn() };
    const navigation = { getWaypoint: vi.fn() };
    update.call({ mode: 'level', player: { x: 600, y: 360 }, time: { now: 1000 }, getActiveZombies: () => [zombie], enemyNavigation: navigation,
      enemySpatialHash: { rebuild: vi.fn(), queryRadius: () => [] }, areaEffects: { isEnemyBlocked: () => false }, lureSystem: { getTarget: () => null } }, 16);
    expect(navigation.getWaypoint).not.toHaveBeenCalled();
    expect(zombie.seek).toHaveBeenCalledWith(1000, 600, 360, 0, 0, 0);
  });
  it('带碰撞中心偏移的精灵按刚体寻路，再还原为精灵行军坐标', () => {
    const zombie = { x: 100, y: 100, body: { center: { x: 100, y: 108 } }, def: { id: 'walker', radius: 14 }, updateAbility: vi.fn(), seek: vi.fn() };
    const navigation = { getWaypoint: vi.fn(() => ({ x: 200, y: 208 })) };
    update.call({ mode: 'level', player: { x: 600, y: 360 }, time: { now: 1000 }, getActiveZombies: () => [zombie], enemyNavigation: navigation,
      enemySpatialHash: { rebuild: vi.fn(), queryRadius: () => [] }, areaEffects: { isEnemyBlocked: () => false }, lureSystem: { getTarget: () => null } }, 16);
    expect(navigation.getWaypoint).toHaveBeenCalledWith({ x: 100, y: 108 }, { x: 600, y: 368 }, 14);
    expect(zombie.seek).toHaveBeenCalledWith(1000, 200, 200, 0, 0, 0);
  });
  it('同目标多次绕障命中共享终点格缓存，且障碍变化后缓存同步失效', () => {
    const navigation = new EnemyNavigation();
    navigation.setObstacles([{ x: 640, y: 360, width: 60, height: 240 }]);
    const from = { x: 480, y: 360 }, target = { x: 800, y: 360 };
    const first = navigation.getWaypoint(from, target, 14);
    const second = navigation.getWaypoint(from, target, 14);
    expect(first).toEqual(second);
    expect(navigation.getDiagnostics().fieldBuilds).toBe(1);

    navigation.setObstacles([]);
    expect(navigation.getWaypoint(from, target, 14)).toBe(target);
    expect(navigation.getDiagnostics().grids).toBe(0);
  });
});
