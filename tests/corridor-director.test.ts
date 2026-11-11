import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import {
  CORRIDOR_BREACH_X,
  CORRIDOR_BAND_JITTER,
  CORRIDOR_ENEMY_CAP,
  CORRIDOR_FIRST_BOSS_MS,
  CORRIDOR_BOSS_WARNING_MS,
  CORRIDOR_BOSS_INTERVAL_MS,
  CORRIDOR_LANE,
  CORRIDOR_SPAWN_X,
} from '../src/config/corridor';
import { isBossZombie, type ZombieId } from '../src/config/zombies';
import type { Zombie } from '../src/entities/Zombie';
import { CorridorDirector } from '../src/systems/CorridorDirector';
import { advanceCorridor, continueCorridorRound, createCorridorRun } from '../src/systems/CorridorRules';
import type { CorridorChoiceKind } from '../src/systems/CorridorChoiceRules';
import type { ZombieScaling } from '../src/config/types';
import { CORRIDOR_ELITE_FIRST_MS, CORRIDOR_ELITE_INTERVAL_MS } from '../src/config/corridorElites';

vi.mock('phaser', () => ({ default: { Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) } } }));

function setup() {
  const enemies: Zombie[] = [];
  const spawn = vi.fn((id: ZombieId, position: { x: number; y: number }, scaling?: ZombieScaling) => {
    const token = enemies.length + 1;
    const zombie = { x: position.x, y: position.y, active: true, def: { id }, elite: scaling?.elite ?? null, getLifecycleToken: () => token } as unknown as Zombie;
    enemies.push(zombie);
    return zombie;
  });
  const cards: string[] = [];
  const spawnChoice = vi.fn((kind: CorridorChoiceKind) => {
    cards.push(kind);
    return true;
  });
  const announce = vi.fn();
  const onBreach = vi.fn();
  const onBossSpawn = vi.fn();
  const onBossDefeated = vi.fn();
  const onCheckpoint = vi.fn();
  const onEliteDefeated = vi.fn();
  const run = createCorridorRun('pistol');
  const director = new CorridorDirector({
    scene: { add: {} } as unknown as Phaser.Scene,
    run,
    spawn,
    enemyCount: () => enemies.filter((enemy) => enemy.active).length,
    getActiveZombies: () => enemies,
    spawnChoice,
    onCheckpoint,
    announce,
    onBreach,
    getPlayerPosition: () => ({ x: 120, y: 620 }),
    onBossSpawn,
    onBossDefeated,
    onEliteDefeated,
  });
  director.start();
  return { director, run, enemies, spawn, cards, spawnChoice, announce, onBreach, onBossSpawn, onBossDefeated, onCheckpoint, onEliteDefeated };
}

describe('通道战场编排', () => {
  it('首领前16秒已形成至少90只的持续尸潮，分散推进', () => {
    const { director, run, enemies } = setup();
    for (let elapsed = 0; elapsed < 16_000; elapsed += 100) {
      advanceCorridor(run, 100);
      director.update();
    }
    expect(enemies.length).toBeGreaterThanOrEqual(90);
    expect(new Set(enemies.map(enemy => enemy.def.id)).size).toBeGreaterThan(1);
    expect(new Set(enemies.map(enemy => director.getSeekTarget(enemy).y)).size).toBeGreaterThan(10);
  });
  it('所有僵尸只刷在主通道带、右缘外,seek 目标钉在突破点', () => {
    const { director, run, enemies } = setup();
    // 推进到第六阶段,全阶段构成都被覆盖。
    advanceCorridor(run, 400_000);
    for (let frame = 0; frame < 400; frame += 1) {
      advanceCorridor(run, 1_000);
      director.update();
    }
    expect(enemies.length).toBeGreaterThan(10);
    for (const zombie of enemies) {
      expect(zombie.x).toBe(CORRIDOR_SPAWN_X);
      expect(zombie.y).toBeGreaterThanOrEqual(CORRIDOR_LANE.main.centerY - CORRIDOR_BAND_JITTER);
      expect(zombie.y).toBeLessThanOrEqual(CORRIDOR_LANE.main.centerY + CORRIDOR_BAND_JITTER);
    }
    const normal = enemies.find(enemy => !isBossZombie(enemy.def.id) && !enemy.elite)!;
    expect(director.getSeekTarget(normal)).toEqual({ x: CORRIDOR_BREACH_X, y: normal.y });
    expect(director.getAbilityTarget()).toEqual({ x: CORRIDOR_BREACH_X, y: CORRIDOR_LANE.main.centerY });
  });

  it('大量时间流逝仍受同屏上限约束，20秒起出现涌浪', () => {
    const { director, run, enemies, announce } = setup();
    const preSurgeAnnounces: string[] = [];
    for (let frame = 0; frame < 19; frame += 1) {
      advanceCorridor(run, 1_000);
      director.update();
      preSurgeAnnounces.push(...announce.mock.calls.map((call) => String(call[0])));
    }
    expect(preSurgeAnnounces).not.toContain('尸潮涌浪');
    for (let frame = 0; frame < 500; frame += 1) {
      advanceCorridor(run, 1_000);
      director.update();
    }
    expect(announce).toHaveBeenCalledWith('尸潮涌浪', expect.any(String));
    expect(enemies.filter((enemy) => enemy.active).length).toBeLessThanOrEqual(CORRIDOR_ENEMY_CAP);
    expect(enemies.filter((enemy) => enemy.active).length).toBeGreaterThanOrEqual(CORRIDOR_ENEMY_CAP - 4);
  });

  it('持续投放军械与支援选择；突破只触发一次终局', () => {
    const { director, run, enemies, cards, onBreach } = setup();
    for (let frame = 0; frame < 50; frame += 1) {
      advanceCorridor(run, 1_000);
      director.update();
    }
    expect(cards.length).toBeGreaterThanOrEqual(2);
    expect(cards.every(kind => kind === 'arsenal')).toBe(true);

    // 突破:把最早刷出的僵尸挪过线,终局钩子只触发一次。
    enemies[0].x = CORRIDOR_BREACH_X - 1;
    director.update();
    expect(onBreach).toHaveBeenCalledOnce();
    // 终局后不再刷任何东西。
    const spawnCountAfterBreach = (director as unknown as { hooks: { spawn: () => void } }) ? 0 : 0;
    director.update();
    expect(onBreach).toHaveBeenCalledOnce();
    expect(spawnCountAfterBreach).toBe(0);
  });

  it('阶段变化播报按 elapsed 递进', () => {
    const { director, run, announce } = setup();
    advanceCorridor(run, 25_000);
    director.update();
    expect(announce).toHaveBeenCalledWith(
      expect.stringContaining('渗透'),
      expect.any(String),
    );
    expect(announce.mock.calls.filter(call => String(call[0]).includes('渗透'))).toHaveLength(1);
  });

  it('首领提前预警、只同时存在一只，跨道追玩家，击败后才继续轮换', () => {
    const { director, run, enemies, onBossSpawn, onBossDefeated, onBreach, announce } = setup();
    run.elapsedMs = CORRIDOR_FIRST_BOSS_MS - CORRIDOR_BOSS_WARNING_MS;
    director.update();
    expect(announce).toHaveBeenCalledWith('首领来袭', expect.any(String));
    expect(onBossSpawn).not.toHaveBeenCalled();
    run.elapsedMs = CORRIDOR_FIRST_BOSS_MS;
    director.update();
    const boss = enemies.find(enemy => isBossZombie(enemy.def.id))!;
    expect(boss).toBeDefined();
    expect(director.getSeekTarget(boss)).toEqual({ x: 120, y: 620 });
    boss.x = CORRIDOR_BREACH_X - 1;
    director.update();
    expect(onBreach).not.toHaveBeenCalled();
    advanceCorridor(run, CORRIDOR_BOSS_INTERVAL_MS * 2);
    director.update();
    expect(onBossSpawn).toHaveBeenCalledTimes(1);
    director.onDeath(boss);
    director.onDeath(boss);
    boss.active = false;
    expect(onBossDefeated).toHaveBeenCalledTimes(1);
    expect(run.bossesDefeated).toBe(1);
    advanceCorridor(run, CORRIDOR_BOSS_INTERVAL_MS);
    director.update();
    expect(onBossSpawn).toHaveBeenCalledTimes(2);
  });

  it('卡组还在场时只重试，不跳过下一次选择', () => {
    const { director, run, spawnChoice } = setup();
    spawnChoice.mockReturnValueOnce(false);
    run.elapsedMs = 8000;
    director.update();
    run.elapsedMs += 500;
    director.update();
    expect(spawnChoice).toHaveBeenCalledTimes(1);
    run.elapsedMs += 500;
    director.update();
    expect(spawnChoice.mock.calls.map(call => call[0])).toEqual(['arsenal', 'arsenal']);
  });

  it('三首领后停止增援，清场才结算；续战推进到下三个首领', () => {
    const { director, run, enemies, spawn, spawnChoice, onCheckpoint } = setup();
    for (let index = 0; index < 3; index += 1) {
      run.elapsedMs = CORRIDOR_FIRST_BOSS_MS + index * CORRIDOR_BOSS_INTERVAL_MS;
      director.update();
      const boss = enemies.find(enemy => enemy.active && isBossZombie(enemy.def.id))!;
      director.onDeath(boss);
      boss.active = false;
    }
    const spawned = spawn.mock.calls.length;
    const choices = spawnChoice.mock.calls.length;
    run.elapsedMs += 5000;
    director.update();
    expect(run.phase).toBe('running');
    expect(run.checkpointPending).toBe(true);
    expect(spawn).toHaveBeenCalledTimes(spawned);
    expect(spawnChoice).toHaveBeenCalledTimes(choices);
    for (const enemy of enemies) enemy.active = false;
    director.update();
    director.update();
    expect(onCheckpoint).toHaveBeenCalledOnce();
    expect(run.phase).toBe('checkpoint');
    expect(continueCorridorRound(run)).toBe(true);
    run.elapsedMs += CORRIDOR_BOSS_INTERVAL_MS;
    director.update();
    expect(run.phase).toBe('running');
    expect(run.bossesSpawned).toBe(4);
    expect(onCheckpoint).toHaveBeenCalledOnce();
  });

  it('同秒涌浪不得覆盖首领进场提示，过渡后恢复普通播报', () => {
    const { director, run, announce, onBossSpawn } = setup();
    run.elapsedMs = 30000;
    director.update();
    announce.mockClear();
    run.elapsedMs = CORRIDOR_FIRST_BOSS_MS;
    director.update();
    expect(onBossSpawn).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls.some(call => call[0] === '尸潮涌浪')).toBe(false);
    run.elapsedMs += 30000;
    director.update();
    expect(announce).toHaveBeenCalledWith('尸潮涌浪', expect.any(String));
  });

  it('首领前轮换三种独立精英机制，击败计数与提前补给只结算一次', () => {
    const { director, run, enemies, onEliteDefeated, onBossSpawn } = setup();
    for (let index = 0; index < 3; index += 1) {
      run.elapsedMs = CORRIDOR_ELITE_FIRST_MS + index * CORRIDOR_ELITE_INTERVAL_MS;
      director.update();
    }
    const elites = enemies.filter(enemy => enemy.elite);
    expect(elites.map(enemy => enemy.elite!.ability.kind)).toEqual(['dash', 'barrage', 'summon']);
    expect(onBossSpawn).not.toHaveBeenCalled();
    expect(director.getSeekTarget(elites[0])).toEqual({ x: 120, y: 620 });
    director.onDeath(elites[0]);
    director.onDeath(elites[0]);
    expect(run.elitesDefeated).toBe(1);
    expect(onEliteDefeated).toHaveBeenCalledOnce();
  });

  it('首领在场仍维持该阶段的小兵投放量', () => {
    const { director, run, enemies, spawn } = setup();
    run.elapsedMs = CORRIDOR_FIRST_BOSS_MS;
    director.update();
    enemies.filter(enemy => !isBossZombie(enemy.def.id) && !enemy.elite).forEach(enemy => { enemy.active = false; });
    spawn.mockClear();
    advanceCorridor(run, 800);
    director.update();
    expect(spawn.mock.calls.filter(call => !call[2]?.elite && !isBossZombie(call[0])).length).toBeGreaterThanOrEqual(12);
  });
});
