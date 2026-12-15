import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { CORRIDOR_BREACH_X, CORRIDOR_FIRST_SPAWN_MS } from '../src/config/corridor';
import type { ZombieId } from '../src/config/zombies';
import type { ZombieScaling } from '../src/config/types';
import type { Zombie } from '../src/entities/Zombie';
import { CorridorDirector } from '../src/systems/CorridorDirector';
import { advanceCorridor, createCorridorRun } from '../src/systems/CorridorRules';
import type { CorridorChoiceKind } from '../src/systems/CorridorChoiceRules';

vi.mock('phaser', () => ({
  default: {
    Math: {
      Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, vOr(value))),
    },
  },
}));

function vOr(v: number): number { return v; }

describe('CorridorDirector 240 敌热路径复用', () => {
  it('已登记普通怪多次查询 getSeekTarget 复用同一行军目标对象，未登记怪回退复用到安全夹持点', () => {
    const enemies: Zombie[] = [];
    const run = createCorridorRun('rifle');
    const director = new CorridorDirector({
      scene: {} as Phaser.Scene,
      run,
      spawn: (id: ZombieId, position: { x: number; y: number }, scaling?: ZombieScaling) => {
        const token = enemies.length + 1;
        const zombie = {
          x: position.x,
          y: position.y,
          active: true,
          def: { id },
          elite: scaling?.elite ?? null,
          getLifecycleToken: () => token,
        } as unknown as Zombie;
        enemies.push(zombie);
        return zombie;
      },
      enemyCount: () => enemies.length,
      getActiveZombies: () => enemies,
      spawnChoice: (_kind: CorridorChoiceKind) => false,
      onCheckpoint: vi.fn(),
      getPlayerPosition: () => ({ x: 160, y: 360 }),
      onBossSpawn: vi.fn(),
      onBossDefeated: vi.fn(),
      onEliteDefeated: vi.fn(),
      announce: vi.fn(),
      onBreach: vi.fn(),
    });

    director.start();
    advanceCorridor(run, CORRIDOR_FIRST_SPAWN_MS + 10);
    director.update();
    expect(enemies.length).toBeGreaterThan(0);

    const regular = enemies[0];
    const first = director.getSeekTarget(regular);
    const second = director.getSeekTarget(regular);
    expect(first).toBe(second);
    expect(first.x).toBe(CORRIDOR_BREACH_X);

    // 未登记怪回退并夹持在主通道 [270, 450] 内
    const stray = {
      x: 800,
      y: 120,
      active: true,
      def: { id: 'walker' },
      elite: null,
      getLifecycleToken: () => 999,
    } as unknown as Zombie;
    expect(director.getSeekTarget(stray)).toEqual({ x: CORRIDOR_BREACH_X, y: 270 });
  });
});
