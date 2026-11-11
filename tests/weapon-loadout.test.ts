import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TESTING_FLAGS, TESTING_WEAPON_ORDER } from '../src/config/testing';
import { WEAPON_LIBRARY, getWeaponRewardSources } from '../src/config/weaponLibrary';
import { MAX_WEAPON_LOADOUT_SIZE, getRequiredLoadoutSize, isLoadoutComplete } from '../src/config/loadout';
import { WEAPONS } from '../src/config/weapons';
import type { WeaponId } from '../src/config/weapons';
import { ZOMBIES, isBossZombie } from '../src/config/zombies';
import { createInitialState } from '../src/systems/GameState';
import { ProjectileImpact } from '../src/systems/ProjectileImpact';

describe('正式武器经济', () => {
  it('十一张透明武器运行时 PNG 已生成', () => {
    for (const weaponId of TESTING_WEAPON_ORDER) {
      const assetUrl = new URL(`../src/assets/processed/weapons/${weaponId}.png`, import.meta.url);
      const assetPath = fileURLToPath(assetUrl);
      expect(existsSync(assetPath)).toBe(true);
      expect(readFileSync(assetPath).subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
    }
  });

  it('出击完成条件跟随已解锁武器数，新存档只需手枪即可出击', () => {
    // 回归防线：武器改为关卡奖励后，把完成条件写成 length === 6
    // 会让只解锁手枪的新玩家在整备界面按确认毫无反应，永远进不了第一关。
    expect(getRequiredLoadoutSize(['pistol'])).toBe(1);
    expect(isLoadoutComplete(['pistol'], ['pistol'])).toBe(true);
    expect(isLoadoutComplete([], ['pistol'])).toBe(false);

    const threeUnlocked: WeaponId[] = ['pistol', 'shotgun', 'rifle'];
    expect(getRequiredLoadoutSize(threeUnlocked)).toBe(3);
    expect(isLoadoutComplete(['pistol', 'shotgun'], threeUnlocked)).toBe(false);
    expect(isLoadoutComplete(threeUnlocked, threeUnlocked)).toBe(true);
  });

  it('解锁数超过槽位上限时出击条件封顶在 MAX_WEAPON_LOADOUT_SIZE', () => {
    const allWeaponIds = Object.keys(WEAPONS) as WeaponId[];
    expect(allWeaponIds.length).toBeGreaterThan(MAX_WEAPON_LOADOUT_SIZE);
    expect(getRequiredLoadoutSize(allWeaponIds)).toBe(MAX_WEAPON_LOADOUT_SIZE);
    expect(isLoadoutComplete(allWeaponIds.slice(0, MAX_WEAPON_LOADOUT_SIZE), allWeaponIds)).toBe(true);
  });

  it('默认新局只配发满弹匣的无限弹手枪', () => {
    const state = createInitialState('level', 'level_1');
    expect(TESTING_FLAGS.unlockAllWeapons).toBe(false);
    expect(state.player.ownedWeapons).toEqual(['pistol']);
    expect(state.player.currentWeaponId).toBe('pistol');
    expect(state.player.ammoInMag).toEqual({ pistol: WEAPONS.pistol.magazineSize });
    expect(state.player.ammoReserve).toEqual({
      light: 0, heavy: 0, shell: 0, explosive: 0, belt: 0, fuel: 0, energy: 0,
    });
  });

  it('第二章携带已选编队，并给偏好主武器一个备用弹匣', () => {
    const state = createInitialState('level', 'level_6', 'shotgun', ['pistol', 'shotgun', 'rifle']);
    expect(state.player.ownedWeapons).toEqual(['pistol', 'shotgun', 'rifle']);
    expect(state.player.currentWeaponId).toBe('shotgun');
    expect(state.player.ammoInMag).toEqual({
      pistol: WEAPONS.pistol.magazineSize,
      shotgun: WEAPONS.shotgun.magazineSize,
      rifle: WEAPONS.rifle.magazineSize,
    });
    expect(state.player.ammoReserve.shell).toBe(WEAPONS.shotgun.magazineSize);
  });

  it('第一关只有手枪，不能通过请求的旧编队带入高级武器', () => {
    const state = createInitialState('level', 'level_1', 'rpg', ['pistol', 'rpg', 'smg']);
    expect(state.player.ownedWeapons).toEqual(['pistol']);
    expect(state.player.currentWeaponId).toBe('pistol');
  });

  it('全部战场武器都有关卡奖励交付节点，且消费端真实可达', () => {
    for (const entry of WEAPON_LIBRARY) {
      if (entry.availability.kind !== 'levelReward') continue;
      const weaponId = entry.availability.weaponId;
      const sources = getWeaponRewardSources(weaponId);
      expect(sources.length, `${weaponId} 没有关卡奖励交付节点`).toBeGreaterThan(0);
      // 只断言「配置里存在条目」挡不住真实的不可达：GameScene.handleWaveRewards 会先用
      // `reward.weaponId in WEAPONS` 过滤，id 拼错或武器被删时会静默 continue，没有任何报错。
      // 因此这里连消费端的准入条件一起断言。
      expect(weaponId in WEAPONS, `${weaponId} 不在 WEAPONS 中，奖励会被静默丢弃`).toBe(true);
      for (const source of sources) {
        expect(source.ammo, `${weaponId} 在 ${source.levelId} 的交付备弹必须为正`).toBeGreaterThan(0);
      }
    }
  });

  it('普通感染体与 Boss 都提供自适应弹药机会，且每类最多一条', () => {
    const adaptiveSources = Object.values(ZOMBIES).filter((zombie) => zombie.drops.some(
      (drop) => drop.type === 'ammo' && drop.ammoMode === 'adaptive',
    ));
    expect(adaptiveSources.some((zombie) => !isBossZombie(zombie.id))).toBe(true);
    expect(adaptiveSources.some((zombie) => isBossZombie(zombie.id))).toBe(true);
    for (const zombie of Object.values(ZOMBIES)) {
      expect(zombie.drops.filter(
        (drop) => drop.type === 'ammo' && drop.ammoMode === 'adaptive',
      ).length).toBeLessThanOrEqual(1);
    }
  });

  it('命中爆炸效果只能消费一次', () => {
    const impact = new ProjectileImpact();
    const effect = { kind: 'explosion' as const, damage: 120, radius: 90 };
    impact.reset(effect);
    expect(impact.getDamage()).toBe(120);
    expect(impact.getDamage()).toBe(120);
    expect(impact.consume()).toEqual(effect);
    expect(impact.getDamage()).toBe(0);
    expect(impact.consume()).toBeNull();
  });
});
