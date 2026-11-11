import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../src/config/levels';
import { getWaveEnemyEntries, getWaveSegments } from '../src/config/waveShape';
import { validateGameConfig } from '../src/config/validate';
import { WaveManager } from '../src/systems/WaveManager';
import { ZOMBIES } from '../src/config/zombies';

vi.mock('phaser', () => ({ default: { Math: { Between: (minimum: number) => minimum } } }));

describe('战役机制精英', () => {
  it('教学无精英，逐步开放机制且精英血量不吞掉普通清群预算', () => {
    const kinds = new Set<string>();
    for (const [index, level] of LEVELS.entries()) {
      const entries = level.waves.flatMap(getWaveEnemyEntries);
      const elites = entries.filter(entry => entry.scaling?.elite);
      if (index < 2) expect(elites).toHaveLength(0);
      else expect(elites.length).toBeGreaterThan(0);
      if (index < 5) expect(elites.every(entry => entry.scaling?.elite?.ability.kind === 'dash')).toBe(true);
      const regularHealth = entries.filter(entry => !entry.scaling).reduce((sum, entry) => sum + ZOMBIES[entry.type].health * entry.count, 0);
      const eliteHealth = elites.reduce((sum, entry) => sum + ZOMBIES[entry.type].health * entry.scaling!.healthMultiplier * entry.count, 0);
      expect(eliteHealth, level.id).toBeLessThan(regularHealth * 0.3);
      for (const wave of level.waves) {
        for (const segment of getWaveSegments(wave)) {
          const segmentElites = segment.enemies.filter(entry => entry.scaling?.elite);
          expect(segmentElites.reduce((sum, entry) => sum + entry.count, 0)).toBeLessThanOrEqual(1);
          for (const entry of segmentElites) {
            const ability = entry.scaling!.elite!.ability;
            kinds.add(ability.kind);
            expect(ability.windup).toBeGreaterThanOrEqual(750);
            expect(ability.recovery).toBeGreaterThanOrEqual(1000);
            expect(ability.recoveryDamageMultiplier).toBeGreaterThan(1);
          }
        }
      }
    }
    expect([...kinds].sort()).toEqual(['barrage', 'dash', 'summon']);
  });

  it.each([3, 8, 15, 30])('第%d关真实排程保留实例技能和倍率，普通怪不被升级', number => {
    const level = LEVELS[number - 1];
    const spawned: unknown[] = [];
    const complete = vi.fn();
    const manager = new WaveManager({
      scene: { time: { now: 0 } } as Phaser.Scene, mode: 'level', levelId: level.id,
      spawnZombie: (type, scaling) => spawned.push({ type, scaling }),
      getActiveEnemyCount: () => 0, hasAliveEnemies: () => false,
      onWaveStarted: vi.fn(), onWaveCleared: () => false, onComplete: complete,
    });
    manager.start(0);
    for (let now = 0; now < 600_000 && !complete.mock.calls.length; now += 100) manager.update(now);
    expect(complete).toHaveBeenCalledOnce();
    const expected = level.waves.flatMap(getWaveEnemyEntries).flatMap(entry => Array.from({ length: entry.count }, () => ({ type: entry.type, scaling: entry.scaling })));
    if (level.boss) expected.push({ type: level.boss.type, scaling: undefined });
    const ordered = (entries: unknown[]) => entries.map(entry => JSON.stringify(entry)).sort();
    expect(ordered(spawned)).toEqual(ordered(expected));
  });

  it('错误实例倍率和不具备预警的精英会被启动校验拒绝', () => {
    const entry = LEVELS[29].waves.flatMap(getWaveEnemyEntries).find(entry => entry.scaling?.elite)!;
    const original = entry.scaling;
    try {
      entry.scaling = structuredClone(original!);
      entry.scaling.healthMultiplier = NaN;
      entry.scaling.elite!.ability.windup = 0;
      expect(validateGameConfig()).toContain('level_30 的实例倍率必须是有限正数');
      expect(validateGameConfig()).toContain('level_30 的精英技能必须有前摇、恢复和反打窗口');
    } finally { entry.scaling = original; }
    expect(validateGameConfig()).toEqual([]);
  });
});
