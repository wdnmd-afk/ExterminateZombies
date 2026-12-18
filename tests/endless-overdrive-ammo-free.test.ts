import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { WEAPONS } from '../src/config/weapons';
import { createInitialState } from '../src/systems/GameState';
import {
  ENDLESS_OVERDRIVE_TIERS,
  isEndlessOverdriveAmmoFree,
  resolveEndlessOverdrive,
} from '../src/systems/EndlessModePolicy';
import { WeaponManager } from '../src/systems/WeaponManager';
import type { ObjectPool } from '../src/utils/ObjectPool';
import type { Bullet } from '../src/entities/Bullet';
import type { Player } from '../src/entities/Player';

vi.mock('phaser', () => ({
  default: {
    Math: {
      Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)),
    },
  },
}));

vi.mock('../src/systems/SoundManager', () => ({
  SoundManager: { play: vi.fn(), stop: vi.fn() },
}));

function createHarness(mode: 'endless' | 'level') {
  const fired: unknown[] = [];
  const bulletPool = {
    acquire: () => ({ fire: (payload: unknown) => fired.push(payload) }),
  } as unknown as ObjectPool<Bullet>;
  const removed = { count: 0 };
  const scene = {
    time: {
      now: 1000,
      delayedCall: () => ({ remove: () => { removed.count += 1; } }),
    },
    events: { emit: vi.fn() },
  } as unknown as Phaser.Scene;
  const state = createInitialState(mode, mode === 'level' ? 'level_4' : null, 'rifle', ['pistol', 'rifle', 'smg']);
  state.player.currentWeaponId = 'rifle';
  state.player.ammoInMag.rifle = 12;
  state.player.ammoReserve.heavy = 30;
  state.player.ammoInMag.smg = 5;
  state.player.ammoReserve.light = 50;
  const manager = new WeaponManager(scene, state, bulletPool);
  const player = {
    prepareForShot: vi.fn(),
    getMuzzle: () => ({ x: 100, y: 100, angle: 0 }),
    isMoving: () => false,
  } as unknown as Player;
  return { manager, state, player, fired, scene, removed };
}

describe('长计划 L1：无尽火力过载 II/III 弹匣免消耗', () => {
  it('仅过载 II/III 具备免耗弹，过载 I 保持纯伤害倍率', () => {
    expect(ENDLESS_OVERDRIVE_TIERS.map((t) => [t.streak, t.ammoFree])).toEqual([
      [10, false],
      [20, true],
      [35, true],
    ]);
    expect(isEndlessOverdriveAmmoFree({ expiresAt: 5000, ammoFree: true }, 4999)).toBe(true);
    expect(isEndlessOverdriveAmmoFree({ expiresAt: 5000, ammoFree: true }, 5000)).toBe(false);
    expect(isEndlessOverdriveAmmoFree({ expiresAt: 5000, ammoFree: false }, 1000)).toBe(false);
  });

  it('无尽模式下过载 II 期间开火不扣弹匣且不改备用弹，到期后恢复正常消耗', () => {
    const { manager, state, player } = createHarness('endless');
    const spec = resolveEndlessOverdrive(20)!;
    state.player.endlessOverdrive = {
      multiplier: spec.multiplier,
      expiresAt: 9000,
      milestone: spec.streak,
      label: spec.label,
      color: spec.color,
      ammoFree: spec.ammoFree,
    };

    // 激活时补满当前有限武器弹匣且不增加备用弹
    manager.refillCurrentMagazine();
    expect(state.player.ammoInMag.rifle).toBe(WEAPONS.rifle.magazineSize);
    expect(state.player.ammoReserve.heavy).toBe(30);

    // 窗口内连续开火不扣弹匣
    manager.update(2000, player, true, true);
    manager.update(2200, player, true, true);
    expect(state.player.ammoInMag.rifle).toBe(WEAPONS.rifle.magazineSize);

    // 切枪到 MP5：不会白送补满新武器弹匣，但窗口内开火不扣弹
    manager.switchTo('smg');
    expect(state.player.ammoInMag.smg).toBe(5);
    manager.update(2400, player, true, true);
    expect(state.player.ammoInMag.smg).toBe(5);

    // 到期后立刻恢复正常扣弹
    manager.update(9500, player, true, true);
    expect(state.player.ammoInMag.smg).toBe(4);
  });

  it('换弹期间触发补满会正确取消原换弹回调；固定关卡严格隔离不享受无尽免耗弹', () => {
    const endless = createHarness('endless');
    endless.state.player.ammoInMag.rifle = 0;
    endless.manager.reload();
    expect(endless.manager.isReloading).toBe(true);
    endless.manager.refillCurrentMagazine();
    expect(endless.manager.isReloading).toBe(false);
    expect(endless.removed.count).toBe(1);
    expect(endless.state.player.ammoInMag.rifle).toBe(WEAPONS.rifle.magazineSize);

    // 固定关卡即便被错误写入 endlessOverdrive，也不应免耗弹
    const level = createHarness('level');
    level.state.player.endlessOverdrive = {
      multiplier: 1.8,
      expiresAt: 99999,
      milestone: 35,
      label: '火力过载 III',
      color: 0xffd964,
      ammoFree: true,
    };
    level.manager.update(2000, level.player, true, true);
    expect(level.state.player.ammoInMag.rifle).toBe(11);
  });
});
