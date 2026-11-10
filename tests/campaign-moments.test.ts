import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../src/config/levels';
import { getScriptedMoments, SCRIPTED_MOMENTS, type ScriptedMomentDef } from '../src/config/scriptedMoments';
import { getWaveSegments } from '../src/config/waveShape';
import { validateGameConfig } from '../src/config/validate';
import { ScriptedMomentSystem } from '../src/systems/ScriptedMomentSystem';
import { buildRotatedRectTiles } from '../src/utils/geometry';

const LEVEL_NUMBERS = Array.from({ length: 28 }, (_, index) => index + 3);

describe('3—30关独立环境时刻', () => {
  it.each(LEVEL_NUMBERS)('第%d关两处时刻指向真实段落，不新增敌人或堵住碰撞砖', levelNumber => {
    const levelId = `level_${levelNumber}`;
    const level = LEVELS.find(entry => entry.id === levelId)!;
    const moments = getScriptedMoments(levelId);
    expect(moments).toHaveLength(2);
    const tiles = level.obstacles!.flatMap(obstacle => buildRotatedRectTiles(obstacle.x, obstacle.y, obstacle.width, obstacle.height, obstacle.rotation));
    for (const moment of moments) {
      expect(moment.announce?.subtitle).toContain('近身点不投放');
      expect(moment.trigger.kind).toBe('segmentStart');
      if (moment.trigger.kind !== 'segmentStart') throw new Error('Invalid trigger');
      expect(getWaveSegments(level.waves[moment.trigger.wave])[moment.trigger.segment]).toBeDefined();
      for (const action of moment.actions!) {
        expect(action.kind).toBe('props');
        if (action.kind !== 'props') throw new Error('Unexpected enemy spawn');
        expect(action.minPlayerDistance).toBe(180);
        for (const point of action.points) {
          expect(tiles.some(tile => Math.abs(point.x - tile.x) < tile.width / 2 + 18 && Math.abs(point.y - tile.y) < tile.height / 2 + 18), `${levelId} (${point.x},${point.y})`).toBe(false);
        }
      }
    }
  });

  it.each(LEVEL_NUMBERS)('第%d关实际执行两次播报、四个道具，同局不重复且重开重置', levelNumber => {
    const spawnProp = vi.fn();
    const spawnZombieAt = vi.fn();
    const announce = vi.fn();
    const create = () => new ScriptedMomentSystem({ levelId: `level_${levelNumber}`, spawnProp, spawnZombieAt, announce, getPlayerPosition: () => ({ x: 60, y: 60 }) });
    const system = create();
    const triggers = getScriptedMoments(`level_${levelNumber}`).map(moment => moment.trigger);
    for (let iteration = 0; iteration < 3; iteration += 1) {
      for (const trigger of triggers) {
        if (trigger.kind !== 'segmentStart') throw new Error('Invalid trigger');
        system.notifySegmentStarted(trigger.wave, trigger.segment);
      }
    }
    expect(announce).toHaveBeenCalledTimes(2);
    expect(spawnProp).toHaveBeenCalledTimes(4);
    expect(spawnZombieAt).not.toHaveBeenCalled();
    const snapshot = system.getDiagnostics(); snapshot.fired.length = 0; snapshot.props[0].x = -1;
    expect(system.getDiagnostics().fired).toHaveLength(2);
    expect(system.getDiagnostics().props[0].x).toBeGreaterThan(0);
    const first = triggers[0];
    if (first.kind !== 'segmentStart') throw new Error('Invalid trigger');
    create().notifySegmentStarted(first.wave, first.segment);
    expect(spawnProp).toHaveBeenCalledTimes(6);
  });

  it.each(LEVEL_NUMBERS.slice(5))('第%d关新时刻不重叠场景物、不封广播入口，且具有独立安排', levelNumber => {
    const level = LEVELS.find(entry => entry.id === `level_${levelNumber}`)!;
    const moments = getScriptedMoments(level.id);
    expect(new Set(moments.map(moment => JSON.stringify(moment.trigger))).size).toBe(2);
    const points = moments.flatMap(moment => moment.actions!.flatMap(action => action.kind === 'props' ? action.points : []));
    const occupied = level.props.map(prop => ({ x: prop.x, y: prop.y }));
    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(40);
      expect(point.x).toBeLessThanOrEqual(1240);
      expect(point.y).toBeGreaterThanOrEqual(40);
      expect(point.y).toBeLessThanOrEqual(680);
      for (const existing of occupied) expect(Math.hypot(point.x - existing.x, point.y - existing.y), `${level.id} overlaps prop`).toBeGreaterThanOrEqual(40);
      for (const lure of level.lures ?? []) expect(Math.hypot(point.x - lure.x, point.y - lure.y), `${level.id} blocks lure`).toBeGreaterThanOrEqual(55);
      occupied.push(point);
    }
    expect(moments.flatMap(moment => moment.actions!.map(action => action.kind === 'props' ? action.itemId : '')).sort()).toEqual(['barrel_flour', 'barrel_oil']);
  });

  it.each(LEVEL_NUMBERS.slice(5))('第%d关所有新道具在场时仍保留四向退路', levelNumber => {
    const level = LEVELS.find(entry => entry.id === `level_${levelNumber}`)!;
    const tiles = level.obstacles!.flatMap(obstacle => buildRotatedRectTiles(obstacle.x, obstacle.y, obstacle.width, obstacle.height, obstacle.rotation));
    const props = [...level.props, ...getScriptedMoments(level.id).flatMap(moment => moment.actions!.flatMap(action => action.kind === 'props' ? action.points : []))];
    const blocked = (position: { x: number; y: number }) => tiles.some(tile => Math.abs(position.x - tile.x) < tile.width / 2 + 20 && Math.abs(position.y - tile.y) < tile.height / 2 + 20)
      || props.some(prop => Math.hypot(position.x - prop.x, position.y - prop.y) < 38);
    const queue = [{ x: 640, y: 360 }];
    const visited = new Set(['640,360']);
    expect(blocked(queue[0])).toBe(false);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const position = queue[cursor];
      for (const offset of [{ x: 20, y: 0 }, { x: -20, y: 0 }, { x: 0, y: 20 }, { x: 0, y: -20 }]) {
        const next = { x: position.x + offset.x, y: position.y + offset.y };
        const key = `${next.x},${next.y}`;
        if (next.x < 40 || next.x > 1240 || next.y < 40 || next.y > 680 || visited.has(key) || blocked(next)) continue;
        visited.add(key);
        queue.push(next);
      }
    }
    for (const exit of ['40,360', '1240,360', '640,40', '640,680']) expect(visited.has(exit), `${level.id} ${exit}`).toBe(true);
  });

  it('后续关卡的播报与时刻标识唯一，不把同一对场景物复制到所有关卡', () => {
    const groups = LEVEL_NUMBERS.slice(5).map(level => getScriptedMoments(`level_${level}`));
    const moments = groups.flat();
    expect(moments).toHaveLength(46);
    expect(new Set(moments.map(moment => moment.id)).size).toBe(46);
    expect(new Set(moments.map(moment => moment.announce!.title)).size).toBe(46);
    expect(new Set(groups.map(group => JSON.stringify(group.map(moment => [moment.trigger, moment.actions])))).size).toBe(23);
  });

  it('玩家脚下的油桶跳过，另一侧仍生成，跳过项可复核', () => {
    const spawnProp = vi.fn();
    const system = new ScriptedMomentSystem({ levelId: 'level_3', spawnProp, spawnZombieAt: vi.fn(), announce: vi.fn(), getPlayerPosition: () => ({ x: 290, y: 300 }) });
    system.notifySegmentStarted(1, 0);
    expect(spawnProp).toHaveBeenCalledExactlyOnceWith('barrel_oil', 990, 300);
    expect(system.getDiagnostics().props.map(entry => entry.skippedNearPlayer)).toEqual([true, false]);
  });

  it.each([NaN, Infinity, -1, 2000])('无效避让距离%s不能通过配置校验', minPlayerDistance => {
    const moments = SCRIPTED_MOMENTS as ScriptedMomentDef[];
    const entry = structuredClone(getScriptedMoments('level_3')[0]);
    entry.id = 'invalid-safety-distance';
    if (entry.actions![0].kind !== 'props') throw new Error('Invalid fixture');
    entry.actions![0].minPlayerDistance = minPlayerDistance;
    moments.push(entry);
    try { expect(validateGameConfig().some(message => message.includes('避让距离'))).toBe(true); }
    finally { moments.pop(); }
  });
});
