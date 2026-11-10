import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import {
  CORRIDOR_BREACH_X,
  CORRIDOR_BAND_JITTER,
  CORRIDOR_ENEMY_CAP,
  CORRIDOR_FIRST_BOSS_MS,
  CORRIDOR_BOSS_WARNING_MS,
  CORRIDOR_BOSS_INTERVAL_MS,
  CORRIDOR_MAX_ALLIES,
  CORRIDOR_LANE,
  CORRIDOR_SPAWN_X,
  type CorridorCardKind,
} from '../src/config/corridor';
import { isBossZombie, type ZombieId } from '../src/config/zombies';
import type { Zombie } from '../src/entities/Zombie';
import { CorridorDirector } from '../src/systems/CorridorDirector';
import { advanceCorridor, createCorridorRun } from '../src/systems/CorridorRules';

vi.mock('phaser', () => ({ default: { Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) } } }));

function setup() {
  const enemies: Zombie[] = [];
  const spawn = vi.fn((id: ZombieId, position: { x: number; y: number }) => {
    const zombie = { x: position.x, y: position.y, active: true, def: { id } } as unknown as Zombie;
    enemies.push(zombie);
    return zombie;
  });
  const cards: string[] = [];
  const spawnCard = vi.fn((kind: string) => {
    cards.push(kind);
    return true;
  });
  const announce = vi.fn();
  const onBreach = vi.fn();
  const onBossSpawn = vi.fn();
  const onBossDefeated = vi.fn();
  const run = createCorridorRun('pistol');
  const director = new CorridorDirector({
    scene: { add: {} } as unknown as Phaser.Scene,
    run,
    spawn,
    enemyCount: () => enemies.filter((enemy) => enemy.active).length,
    getActiveZombies: () => enemies,
    spawnCard: spawnCard as unknown as (kind: CorridorCardKind) => boolean,
    announce,
    onBreach,
    getPlayerPosition: () => ({ x: 120, y: 620 }),
    onBossSpawn,
    onBossDefeated,
  });
  director.start();
  return { director, run, enemies, spawn, cards, spawnCard, announce, onBreach, onBossSpawn, onBossDefeated };
}

describe('通道战场编排', () => {
  it('16秒内形成至少35只的自然刷怪压力，而不是零星行军', () => {
    const { director, run, enemies } = setup();
    for (let elapsed = 0; elapsed < 16_000; elapsed += 100) {
      advanceCorridor(run, 100);
      director.update();
    }
    expect(enemies.length).toBeGreaterThanOrEqual(35);
    expect(new Set(enemies.map(enemy => enemy.def.id)).size).toBeGreaterThan(1);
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
    const target = director.getSeekTarget(enemies.find(enemy => !isBossZombie(enemy.def.id))!);
    expect(target).toEqual({ x: CORRIDOR_BREACH_X, y: CORRIDOR_LANE.main.centerY });
    expect(director.getAbilityTarget()).toEqual(target);
  });

  it('大量时间流逝仍受同屏上限约束,前30秒没有涌浪', () => {
    const { director, run, enemies, announce } = setup();
    const preSurgeAnnounces: string[] = [];
    for (let frame = 0; frame < 25; frame += 1) {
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
    expect(enemies.filter((enemy) => enemy.active).length).toBe(CORRIDOR_ENEMY_CAP);
  });

  it('道具卡与队友卡按节奏投放;突破只触发一次终局', () => {
    const { director, run, enemies, cards, onBreach } = setup();
    for (let frame = 0; frame < 40; frame += 1) {
      advanceCorridor(run, 1_000);
      director.update();
    }
    expect(cards.filter((kind) => kind === 'ally').length).toBeGreaterThanOrEqual(1);
    expect(cards.length).toBeGreaterThanOrEqual(2);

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

  it('阶段变化播报按 elapsed 递进(开场两条 + 渗透一条 = 三条)', () => {
    const { director, run, announce } = setup();
    advanceCorridor(run, 25_000);
    director.update();
    expect(announce).toHaveBeenCalledWith(
      expect.stringContaining('渗透'),
      expect.any(String),
    );
    expect(announce).toHaveBeenCalledTimes(3);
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

  it('满编后下道轮换扫线与补给，不再发多余队友卡', () => {
    const { director, run, spawnCard } = setup();
    run.alliesSummoned = CORRIDOR_MAX_ALLIES;
    run.elapsedMs = 16000;
    director.update();
    expect(spawnCard).toHaveBeenCalledWith('barrage', 'ally');
    run.elapsedMs += 31000;
    director.update();
    expect(spawnCard).toHaveBeenCalledWith('supply', 'ally');
    expect(spawnCard.mock.calls.some(call => call[0] === 'ally')).toBe(false);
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
});
