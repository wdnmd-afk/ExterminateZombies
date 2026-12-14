import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../src/config/levels';
import {
  CampaignSpawnDirector,
  classifyCampaignEnemyRole,
  resolveCampaignFlankBias,
} from '../src/systems/CampaignSpawnDirector';
import { EnemyNavigation, navigationSegmentClear, type NavigationPoint } from '../src/systems/EnemyNavigation';
import { buildRotatedRectTiles, type AabbTile } from '../src/utils/geometry';
import { sceneMethod } from './helpers/scene-method';

const tilesFor = (level: number): AabbTile[] => (
  LEVELS[level - 1].obstacles!.flatMap((tile) => (
    buildRotatedRectTiles(tile.x, tile.y, tile.width, tile.height, tile.rotation)
  ))
);

function createSteppedRandom(values: readonly number[]): () => number {
  let cursor = 0;
  return () => {
    const value = values[cursor % values.length];
    cursor += 1;
    return value;
  };
}

function pursueWithBias(
  navigation: EnemyNavigation,
  from: NavigationPoint,
  target: NavigationPoint,
  radius: number,
  tiles: readonly AabbTile[],
  laneBias: number,
  steps = 1200,
): { steps: number; trajectory: NavigationPoint[] } {
  const current = { ...from };
  const trajectory: NavigationPoint[] = [{ ...current }];
  for (let step = 0; step < steps; step += 1) {
    if (Math.hypot(current.x - target.x, current.y - target.y) < radius + 18) {
      return { steps: step, trajectory };
    }
    const next = navigation.getWaypoint(current, target, radius, laneBias);
    const distance = Math.hypot(next.x - current.x, next.y - current.y);
    if (distance === 0) break;
    const fraction = Math.min(1, 3 / distance);
    const position = {
      x: current.x + (next.x - current.x) * fraction,
      y: current.y + (next.y - current.y) * fraction,
    };
    expect(navigationSegmentClear(current, position, radius, tiles)).toBe(true);
    current.x = position.x;
    current.y = position.y;
    trajectory.push({ ...current });
  }
  return { steps: Infinity, trajectory };
}

describe('战役进场角色与多侧分流', () => {
  it('按精英技能与基础能力正确归类角色', () => {
    expect(classifyCampaignEnemyRole('lurker')).toBe('ranged');
    expect(classifyCampaignEnemyRole('oddity')).toBe('ranged');
    expect(classifyCampaignEnemyRole('bloater', 'summon')).toBe('ranged');
    expect(classifyCampaignEnemyRole('stalker', 'dash')).toBe('flanker');
    expect(classifyCampaignEnemyRole('runner')).toBe('flanker');
    expect(classifyCampaignEnemyRole('tank')).toBe('heavy');
    expect(classifyCampaignEnemyRole('walker')).toBe('regular');
  });

  it('中后期同批次 3 只怪分流至不同边缘，不扎堆从同一侧进场', () => {
    const director = new CampaignSpawnDirector();
    const random = createSteppedRandom([0.1, 0.25, 0.4, 0.55, 0.7, 0.85]);
    const placements = [0, 1, 2].map((index) => director.pickSpawnPosition({
      levelNumber: 24,
      typeId: index === 0 ? 'walker' : index === 1 ? 'runner' : 'oddity',
      isElite: false,
      batch: { index, size: 3 },
      player: { x: 640, y: 360 },
      width: 1280,
      height: 720,
      margin: 24,
      random,
    }));

    expect(new Set(placements.map((item) => item.side)).size).toBe(3);
  });

  it('中后期冲锋侧翼优先从主潮垂直方向切入，远程与精英错侧且拉开玩家距离', () => {
    const director = new CampaignSpawnDirector();
    const first = director.pickSpawnPosition({
      levelNumber: 27,
      typeId: 'walker',
      isElite: false,
      batch: { index: 0, size: 3 },
      player: { x: 220, y: 360 },
      width: 1280,
      height: 720,
      margin: 24,
      random: createSteppedRandom([0.26, 0.5]), // side 1 (右边)
    });
    expect(first.side).toBe(1);

    const flanker = director.pickSpawnPosition({
      levelNumber: 27,
      typeId: 'stalker',
      isElite: true,
      eliteAbilityKind: 'dash',
      batch: { index: 1, size: 3 },
      player: { x: 220, y: 360 },
      width: 1280,
      height: 720,
      margin: 24,
      random: createSteppedRandom([0.1, 0.5, 0.2, 0.8, 0.4, 0.6]),
    });
    // 主潮在右边（1），冲锋侧翼应从垂直的上/下边（0 或 2）切入。
    expect(flanker.side % 2).not.toBe(first.side % 2);

    const artillery = director.pickSpawnPosition({
      levelNumber: 27,
      typeId: 'oddity',
      isElite: true,
      eliteAbilityKind: 'barrage',
      batch: { index: 2, size: 3 },
      player: { x: 220, y: 360 },
      width: 1280,
      height: 720,
      margin: 24,
      random: createSteppedRandom([0.05, 0.15, 0.35, 0.55, 0.75, 0.95]),
    });
    expect(artillery.side).not.toBe(first.side);
    expect(Math.hypot(artillery.x - 220, artillery.y - 360)).toBeGreaterThanOrEqual(260);
  });

  it('前五关、Boss、诱饵目标和重装前排保持零侧偏，中后期按章节展开左右翼', () => {
    expect(resolveCampaignFlankBias({
      levelNumber: 5, typeId: 'runner', isBoss: false, hasLureTarget: false, spawnSequence: 2,
    })).toBe(0);
    expect(resolveCampaignFlankBias({
      levelNumber: 25, typeId: 'hunter_boss', isBoss: true, hasLureTarget: false, spawnSequence: 2,
    })).toBe(0);
    expect(resolveCampaignFlankBias({
      levelNumber: 25, typeId: 'runner', isBoss: false, hasLureTarget: true, spawnSequence: 2,
    })).toBe(0);
    expect(resolveCampaignFlankBias({
      levelNumber: 25, typeId: 'tank', isBoss: false, hasLureTarget: false, spawnSequence: 2,
    })).toBe(0);

    const midFlankerLeft = resolveCampaignFlankBias({
      levelNumber: 12, typeId: 'runner', isBoss: false, hasLureTarget: false, spawnSequence: 1,
    });
    const lateFlankerRight = resolveCampaignFlankBias({
      levelNumber: 24, typeId: 'runner', isBoss: false, hasLureTarget: false, spawnSequence: 2,
    });
    expect(midFlankerLeft).toBe(-0.55);
    expect(lateFlankerRight).toBe(1);
    expect(Math.abs(lateFlankerRight)).toBeGreaterThan(Math.abs(midFlankerLeft));
  });
});

describe('导航翼侧分流与单列拆散', () => {
  it('开阔场地同起点正负偏置走出左右分叉弧线，且 130px 内平滑归零直指玩家', () => {
    const navigation = new EnemyNavigation();
    const from = { x: 200, y: 360 };
    const target = { x: 800, y: 360 };
    const leftWaypoint = navigation.getWaypoint(from, target, 14, -1);
    const rightWaypoint = navigation.getWaypoint(from, target, 14, 1);
    expect(leftWaypoint.y).toBeLessThan(360);
    expect(rightWaypoint.y).toBeGreaterThan(360);
    expect(Math.abs(rightWaypoint.y - leftWaypoint.y)).toBeGreaterThan(20);

    // 贴近玩家 130px 内直接贴身，不绕圈。
    const closeTarget = { x: 300, y: 360 };
    expect(navigation.getWaypoint(from, closeTarget, 14, 1)).toBe(closeTarget);
  });

  it('带翼侧偏置在真实复杂障碍地图（第 22、27 关）全程不穿墙且共享同一距离场', () => {
    for (const [level, from, target, radius] of [
      [22, { x: 621, y: 609 }, { x: 632, y: 348 }, 14],
      [27, { x: 1052, y: 396 }, { x: 776, y: 363 }, 14],
    ] as const) {
      const tiles = tilesFor(level);
      const navigation = new EnemyNavigation();
      navigation.setObstacles(tiles);
      const left = pursueWithBias(navigation, from, target, radius, tiles, -1);
      const right = pursueWithBias(navigation, from, target, radius, tiles, 1);
      expect(left.steps).toBeLessThan(700);
      expect(right.steps).toBeLessThan(700);
      expect(navigation.getDiagnostics().fieldBuilds).toBe(1);
    }
  });

  it('GameScene.updateZombies 仅在偏置非零时传递第四参数，零偏置保持原 3 参数调用', () => {
    const update = sceneMethod('updateZombies', {
      isBossZombie: (id: string) => id.endsWith('_boss'),
      LURE_SETTINGS: { arrivalRadius: 40 },
    });
    const zombie = {
      x: 100, y: 100,
      body: { center: { x: 100, y: 100 } },
      def: { id: 'runner', radius: 11 },
      updateAbility: vi.fn(),
      seek: vi.fn(),
    };
    const navigation = { getWaypoint: vi.fn(() => ({ x: 200, y: 180 })) };
    update.call({
      mode: 'level',
      player: { x: 600, y: 360 },
      time: { now: 1000 },
      getActiveZombies: () => [zombie],
      enemyNavigation: navigation,
      enemySpatialHash: { rebuild: vi.fn(), queryRadius: () => [] },
      areaEffects: { isEnemyBlocked: () => false },
      enemyAbilitySystem: { handle: vi.fn() },
      lureSystem: { getTarget: () => null },
      resolveCampaignNavigationBias: () => 0.8,
    }, 16);
    expect(navigation.getWaypoint).toHaveBeenCalledWith({ x: 100, y: 100 }, { x: 600, y: 360 }, 11, 0.8);
  });
});
