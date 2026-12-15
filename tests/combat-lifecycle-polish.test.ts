import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { WeaponEffectManager } from '../src/systems/WeaponEffectManager';
import { EnemyAbilitySystem } from '../src/systems/EnemyAbilitySystem';
import type { EffectSpritePool } from '../src/systems/EffectSpritePool';
import type { ObjectPool } from '../src/utils/ObjectPool';
import type { EnemyProjectile } from '../src/entities/EnemyProjectile';
import type { AreaEffectFactory } from '../src/systems/AreaEffectFactory';
import type { Zombie } from '../src/entities/Zombie';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1, NORMAL: 0 },
    Math: {
      Angle: { Between: (x1: number, y1: number, x2: number, y2: number) => Math.atan2(y2 - y1, x2 - x1) },
      Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)),
      FloatBetween: (min: number) => min,
      DegToRad: (deg: number) => (deg * Math.PI) / 180,
    },
  },
}));

vi.mock('../src/systems/SoundManager', () => ({
  SoundManager: {
    playAt: vi.fn(),
  },
}));

vi.mock('../src/systems/SaveManager', () => ({
  SAVE_KEYS: { accessibilitySettings: 'accessibilitySettings' },
  DEFAULT_ACCESSIBILITY_SETTINGS: { flash: 'full' },
  SaveManager: {
    load: () => ({ flash: 'full' }),
  },
}));

describe('WeaponEffectManager 火舌池生命周期', () => {
  it('停火与销毁均通过 EffectSpritePool.release 归还火舌，不直接 destroy 池化精灵', () => {
    const flameSprite = {
      frame: { width: 64 },
      setVisible: vi.fn(),
      setActive: vi.fn(),
      setPosition: vi.fn(),
      setRotation: vi.fn(),
      setScale: vi.fn(),
      destroy: vi.fn(),
    };
    const sprites = {
      has: vi.fn(() => true),
      spawn: vi.fn(() => flameSprite),
      release: vi.fn(),
    } as unknown as EffectSpritePool;

    const scene = {
      time: { now: 1000 },
      add: {
        group: () => ({ add: vi.fn(), destroy: vi.fn() }),
        rectangle: () => ({ setActive: vi.fn(), setVisible: vi.fn(), destroy: vi.fn() }),
        circle: () => ({ setBlendMode: vi.fn(), setDepth: vi.fn(), setFillStyle: vi.fn(), setPosition: vi.fn(), setScale: vi.fn(), setVisible: vi.fn(), destroy: vi.fn() }),
      },
      tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    } as unknown as Phaser.Scene;

    const manager = new WeaponEffectManager(scene, sprites);
    manager.playFire({ x: 10, y: 10, angle: 0, color: 0xff642e, pellets: 1, burstCount: 1, ammoChainTriggered: false, coneAttack: true }, 'flamethrower', 0.5);
    manager.update(1010, 'flamethrower', { x: 10, y: 10, angle: 0 }, 0.5);
    expect(sprites.spawn).toHaveBeenCalledTimes(1);

    // 切枪或销毁时通过池归还，绝不直接调用 flameSprite.destroy()
    manager.destroy();
    expect(sprites.release).toHaveBeenCalledWith(flameSprite);
    expect(flameSprite.destroy).not.toHaveBeenCalled();
  });
});

describe('EnemyAbilitySystem 前摇中断清理', () => {
  it('来源精英在前摇中途死亡时，立即停止 Tween 并幂等销毁冲锋预警图元', () => {
    const destroyed: string[] = [];
    const tweenStops = vi.fn();
    let capturedOnUpdate: ((tween: { stop: () => void }) => void) | undefined;
    let capturedOnComplete: (() => void) | undefined;

    const makeShape = (name: string) => {
      const obj = {
        setOrigin: vi.fn(() => obj),
        setRotation: vi.fn(() => obj),
        setDepth: vi.fn(() => obj),
        setStrokeStyle: vi.fn(() => obj),
        destroy: vi.fn(() => { destroyed.push(name); }),
      };
      return obj;
    };

    const scene = {
      events: { emit: vi.fn() },
      add: {
        rectangle: vi.fn(() => makeShape('lane')),
        circle: vi.fn(() => makeShape('endpoint')),
      },
      tweens: {
        add: vi.fn((cfg: { onUpdate?: (t: { stop: () => void }) => void; onComplete?: () => void }) => {
          capturedOnUpdate = cfg.onUpdate;
          capturedOnComplete = cfg.onComplete;
          return { stop: tweenStops };
        }),
      },
    } as unknown as Phaser.Scene;

    const system = new EnemyAbilitySystem({
      scene,
      projectilePool: {} as ObjectPool<EnemyProjectile>,
      areaEffects: { scheduleEnemyBlast: vi.fn() } as unknown as AreaEffectFactory,
      fireCountershot: vi.fn(),
    });

    let alive = true;
    const zombie = {
      def: { id: 'stalker', name: '精英 · 破阵猎手', radius: 13 },
      elite: { id: 'campaign-charger' },
      isCombatActive: () => alive,
      getLifecycleToken: () => 7,
      playAbilityWindup: vi.fn(),
    } as unknown as Zombie;

    system.handle(zombie, {
      phase: 'windup',
      ability: {
        kind: 'dash',
        cooldown: 4400,
        windup: 850,
        recovery: 1400,
        minRange: 100,
        maxRange: 650,
        dashSpeed: 350,
        dashDuration: 750,
        recoveryDamageMultiplier: 1.65,
      },
      sourceX: 100,
      sourceY: 100,
      targetX: 300,
      targetY: 100,
    });

    // 来源存活期间不提前清理
    capturedOnUpdate?.({ stop: tweenStops });
    expect(destroyed).toEqual([]);

    // 来源阵亡后立刻停止 Tween 并清理，后续即使 onComplete 再触发也不重复销毁
    alive = false;
    capturedOnUpdate?.({ stop: tweenStops });
    capturedOnComplete?.();
    expect(tweenStops).toHaveBeenCalledTimes(1);
    expect(destroyed).toEqual(['lane', 'endpoint']);
  });
});
