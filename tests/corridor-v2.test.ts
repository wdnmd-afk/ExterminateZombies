import { describe, expect, it } from 'vitest';
import { CORRIDOR_ALLY, CORRIDOR_ASSAULT, CORRIDOR_CARDS, CORRIDOR_COLUMN, CORRIDOR_ENEMY_CAP, CORRIDOR_MAX_ALLIES, CORRIDOR_PROJECTILE_RANGE, CORRIDOR_VERSION, type CorridorCardKind } from '../src/config/corridor';
import { activateCorridorAssault, advanceCorridor, advanceCorridorAlly, createCorridorRun, finishCorridor, getCorridorAllyTarget, getCorridorAssaultStatus, getCorridorCardHealth, getCorridorFireRateFactor, resolveCorridorVolleyBonus, updateCorridorRecord, type CorridorRecords } from '../src/systems/CorridorRules';

describe('通道v2密集火线与奖励', () => {
  it('基础子弹射程覆盖整个战场对角线，同屏上限提高但仍有限', () => {
    expect(CORRIDOR_PROJECTILE_RANGE).toBeGreaterThan(Math.hypot(1280, 720));
    expect(CORRIDOR_ENEMY_CAP).toBe(120);
  });

  it.each(Object.keys(CORRIDOR_CARDS) as CorridorCardKind[])('%s 需要持续投入，随成长与时间增加耐久', kind => {
    const run = createCorridorRun('rifle');
    const initial = getCorridorCardHealth(kind, run);
    expect(initial).toBe(CORRIDOR_CARDS[kind].hp);
    expect(initial).toBeGreaterThanOrEqual(600);
    run.bonusProjectiles = 3;
    run.damageStacks = 2;
    const enhanced = getCorridorCardHealth(kind, run);
    expect(enhanced).toBeGreaterThan(initial);
    run.elapsedMs = 300_000;
    expect(getCorridorCardHealth(kind, run)).toBeGreaterThan(enhanced);
    const capped = getCorridorCardHealth(kind, run);
    run.elapsedMs = 3_000_000;
    expect(getCorridorCardHealth(kind, run)).toBe(capped);
    activateCorridorAssault(run);
    expect(getCorridorCardHealth(kind, run)).toBe(capped);
  });

  it('坏读数不把奖励血条污染成NaN', () => {
    const run = createCorridorRun('pistol');
    run.elapsedMs = NaN;
    run.bonusProjectiles = Infinity;
    run.damageStacks = NaN;
    expect(getCorridorCardHealth('ally', run)).toBe(CORRIDOR_CARDS.ally.hp);
  });
});

describe('齐射指令', () => {
  it('按键开启火力窗口，不刷新冷却，暂停不耗时，终局不再生效', () => {
    const run = createCorridorRun('shotgun');
    expect(getCorridorAssaultStatus(run).ready).toBe(true);
    expect(activateCorridorAssault(run)).toBe(true);
    expect(activateCorridorAssault(run)).toBe(false);
    expect(getCorridorFireRateFactor(run)).toBe(CORRIDOR_ASSAULT.fireRateFactor);
    expect(resolveCorridorVolleyBonus(run).damageFactor).toBe(CORRIDOR_ASSAULT.damageMultiplier);
    const before = getCorridorAssaultStatus(run);
    advanceCorridor(run, 0);
    expect(getCorridorAssaultStatus(run)).toEqual(before);
    advanceCorridor(run, CORRIDOR_ASSAULT.durationMs);
    expect(getCorridorAssaultStatus(run).active).toBe(false);
    expect(getCorridorAssaultStatus(run).ready).toBe(false);
    expect(getCorridorFireRateFactor(run)).toBe(1);
    advanceCorridor(run, CORRIDOR_ASSAULT.cooldownMs - CORRIDOR_ASSAULT.durationMs);
    expect(activateCorridorAssault(run)).toBe(true);
    finishCorridor(run, 'breached');
    expect(activateCorridorAssault(run)).toBe(false);
    expect(getCorridorAssaultStatus(run).active).toBe(false);
    expect(getCorridorAssaultStatus(run).ready).toBe(false);
    expect(getCorridorFireRateFactor(undefined)).toBe(1);
  });
});

describe('队友左右随行编队', () => {
  const leaders = [CORRIDOR_COLUMN.minX, CORRIDOR_COLUMN.maxX].flatMap(positionX => [20, 360, 700].map(positionY => ({ x: positionX, y: positionY })));
  it.each(leaders)('玩家位于 $x/$y 时四个站位不越界、不重叠且分列左右', leader => {
    const positions = Array.from({ length: CORRIDOR_MAX_ALLIES }, (_, index) => getCorridorAllyTarget(index, leader));
    expect(positions).toHaveLength(4);
    positions.forEach((position, index) => {
      expect(index % 2 === 0 ? position.x < leader.x : position.x > leader.x).toBe(true);
      expect(position.x).toBeGreaterThanOrEqual(CORRIDOR_ALLY.edgeMargin);
      expect(position.y).toBeGreaterThanOrEqual(CORRIDOR_ALLY.edgeMargin);
      expect(position.y).toBeLessThanOrEqual(720 - CORRIDOR_ALLY.edgeMargin);
      for (const earlier of positions.slice(0, index)) expect(Math.hypot(position.x - earlier.x, position.y - earlier.y)).toBeGreaterThanOrEqual(50);
    });
  });

  it('跟随会移动、不会越过目标，零delta保持冻结', () => {
    const position = { x: 50, y: 200 };
    const target = { x: 150, y: 400 };
    expect(advanceCorridorAlly(position, target, 0)).toEqual(position);
    expect(advanceCorridorAlly(position, target, NaN)).toEqual(position);
    const moved = advanceCorridorAlly(position, target, 100);
    expect(Math.hypot(moved.x - position.x, moved.y - position.y)).toBeCloseTo(CORRIDOR_ALLY.followSpeed / 10);
    expect(advanceCorridorAlly(position, target, 5000)).toEqual(target);
  });

  it('新版纪录不会覆盖旧版成绩', () => {
    const records: CorridorRecords = { 'lane-v1': { rifle: { score: 10434, elapsedMs: 334396 } } };
    const run = createCorridorRun('rifle');
    expect(CORRIDOR_VERSION).toBe('lane-v3');
    expect(updateCorridorRecord(records, CORRIDOR_VERSION, run, 200)).toBe(true);
    expect(records['lane-v1'].rifle?.score).toBe(10434);
    expect(records['lane-v3'].rifle?.score).toBe(200);
  });
});
