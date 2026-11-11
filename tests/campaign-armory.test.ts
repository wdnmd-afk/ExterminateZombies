import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_WEAPON_UNLOCK_LEVELS, getCampaignAvailableWeapons, getCampaignSlotLimit, getCampaignWeaponRewards, normalizeCampaignLoadout } from '../src/config/campaignProgression';
import { LEVELS } from '../src/config/levels';
import { WEAPONS, type WeaponId } from '../src/config/weapons';
import { getWaveSegments } from '../src/config/waveShape';
import { createInitialState } from '../src/systems/GameState';
import { normalizeCampaignRecords, updateCampaignRecord } from '../src/systems/CampaignProgress';
import { SAVE_KEYS, SaveManager } from '../src/systems/SaveManager';
import { WaveManager } from '../src/systems/WaveManager';

vi.mock('phaser', () => ({ default: { Math: { Between: (minimum: number) => minimum } } }));
const allWeapons = Object.keys(WEAPONS) as WeaponId[];

describe('三十关军械推进', () => {
  it.each(LEVELS)('$id 即使旧存档全许可，也不能带入超出关卡进度的枪或槽位', level => {
    const equipped = normalizeCampaignLoadout(level.id, ['pistol', 'rpg', 'railgun', 'golden_m249', ...allWeapons], allWeapons);
    expect(equipped[0]).toBe('pistol');
    expect(equipped.length).toBeLessThanOrEqual(getCampaignSlotLimit(level.id));
    expect(equipped.every(id => getCampaignAvailableWeapons(level.id, allWeapons).includes(id))).toBe(true);
    expect(createInitialState('level', level.id, 'rpg', allWeapons).player.ownedWeapons.length).toBeLessThanOrEqual(getCampaignSlotLimit(level.id));
    expect(level.waves.flatMap(wave => wave.rewards ?? []).some(reward => reward.type === 'weapon')).toBe(false);
  });

  it('第一关只持手枪，第二关可换MP5；高级火器持续解锁到最终关', () => {
    expect(normalizeCampaignLoadout('level_1', allWeapons, allWeapons)).toEqual(['pistol']);
    expect(getCampaignAvailableWeapons('level_2', allWeapons)).toEqual(['pistol', 'smg']);
    expect(getCampaignWeaponRewards('level_1')).toEqual(['smg']);
    expect(CAMPAIGN_WEAPON_UNLOCK_LEVELS.rpg).toBe(24);
    expect(getCampaignWeaponRewards('level_30')).toEqual(['golden_m249']);
    expect(LEVELS.flatMap(level => getCampaignWeaponRewards(level.id)).sort()).toEqual(allWeapons.filter(id => id !== 'pistol').sort());
  });

  it('未拿到许可仍不可出战，阶段上限不能代替永久解锁', () => {
    expect(normalizeCampaignLoadout('level_30', allWeapons, ['pistol', 'smg'])).toEqual(['pistol', 'smg']);
    expect([1, 2, 6, 11, 16, 21, 30].map(level => getCampaignSlotLimit(`level_${level}`))).toEqual([1, 2, 3, 4, 5, 6, 6]);
  });

  it('逐关通关才发军械，旧版首次选枪接口不能越过许可', () => {
    SaveManager.resetAll('level_1');
    expect(SaveManager.completeInitialWeaponSelection(allWeapons.slice(0, 6))).toBe(false);
    expect(SaveManager.getUnlockedWeapons()).toEqual(['pistol']);
    expect(SaveManager.recordCampaignProgress('level_1', { cleared: true, score: 100, elapsedMs: 20000 })).toEqual(['smg']);
    expect(SaveManager.getUnlockedWeapons()).toEqual(['pistol', 'smg']);
    expect(SaveManager.recordCampaignProgress('level_1', { cleared: true })).toEqual([]);
    expect(SaveManager.load(SAVE_KEYS.unlockedLevels, [])).toEqual(['level_1', 'level_2']);
  });

  it('每关配装独立保存，前期限制不会抹掉老存档许可或后期配装', () => {
    SaveManager.resetAll('level_1');
    SaveManager.save(SAVE_KEYS.unlockedWeapons, allWeapons);
    const late = SaveManager.setCampaignLoadout('level_30', ['pistol', 'rpg', 'railgun', 'tesla']);
    SaveManager.setCampaignLoadout('level_1', allWeapons);
    expect(SaveManager.getCampaignLoadout('level_1')).toEqual(['pistol']);
    expect(SaveManager.getCampaignLoadout('level_30')).toEqual(late);
    expect(SaveManager.getUnlockedWeapons()).toHaveLength(allWeapons.length);
  });
});

describe('战役进度记录', () => {
  it('记录尝试、阶段和通关，重玩失败或更低分不覆盖最好成绩', () => {
    let records = updateCampaignRecord({}, 'level_1', { attempt: true, wave: 1 }, 100);
    records = updateCampaignRecord(records, 'level_1', { cleared: true, score: 900, elapsedMs: 45000, wave: 3 }, 200);
    records = updateCampaignRecord(records, 'level_1', { attempt: true, score: 100, elapsedMs: 10000 }, 300);
    expect(records.level_1).toMatchObject({ attempts: 2, clears: 1, bestScore: 900, bestTimeMs: 45000, furthestWave: 3 });
    records = updateCampaignRecord(records, 'level_1', { cleared: true, score: 800, elapsedMs: 40000 }, 400);
    expect(records.level_1).toMatchObject({ clears: 2, bestScore: 900, bestTimeMs: 40000 });
  });

  it('过滤损坏和越界记录，重置进度同时清理记录与每关配装', () => {
    expect(normalizeCampaignRecords({ level_1: { bestScore: NaN, clears: -1 }, level_31: { clears: 5 } })).toEqual({ level_1: { attempts: 0, clears: 0, bestScore: 0, bestTimeMs: 0, furthestWave: 0, lastPlayedAt: 0 } });
    SaveManager.recordCampaignProgress('level_2', { cleared: true });
    SaveManager.resetProgress('level_1');
    expect(SaveManager.load(SAVE_KEYS.campaignRecords, {})).toEqual({});
    expect(SaveManager.load(SAVE_KEYS.campaignLoadouts, {})).toEqual({});
    expect(SaveManager.load(SAVE_KEYS.lastCampaignLevel, '')).toBe('level_1');
  });
});

describe('成组进场仍遵守并发边界', () => {
  it('章节后段提高批量和并发，普通怪不依赖额外血量倍率', () => {
    expect(Math.max(...LEVELS[0].waves.flatMap(getWaveSegments).map(segment => segment.batchSize!))).toBe(2);
    expect(Math.max(...LEVELS[29].waves.flatMap(getWaveSegments).map(segment => segment.batchSize!))).toBe(3);
    expect(Math.max(...LEVELS[29].waves.flatMap(getWaveSegments).map(segment => segment.concurrentCap!))).toBe(64);
  });

  it('只剩一个空位时不越界，也不丢弃本批剩下的敌人', () => {
    const previous = LEVELS[0].waves;
    try {
      LEVELS[0].waves = [{ startDelay: 1, segments: [{ enemies: [{ type: 'walker', count: 4 }], spawnInterval: 10, leadIn: 0, concurrentCap: 3, batchSize: 3 }] }];
      let alive = 2;
      const spawn = vi.fn(() => { alive += 1; expect(alive).toBeLessThanOrEqual(3); });
      const complete = vi.fn();
      const manager = new WaveManager({ scene: { time: { now: 0 } } as Phaser.Scene, mode: 'level', levelId: 'level_1', spawnZombie: spawn, getActiveEnemyCount: () => alive, hasAliveEnemies: () => alive > 0, onWaveStarted: vi.fn(), onWaveCleared: () => false, onComplete: complete });
      manager.start(0);
      manager.update(1);
      manager.update(2);
      expect(spawn).toHaveBeenCalledTimes(1);
      alive = 0;
      manager.update(20);
      expect(spawn).toHaveBeenCalledTimes(4);
      alive = 0;
      manager.update(21);
      expect(complete).toHaveBeenCalledOnce();
    } finally { LEVELS[0].waves = previous; }
  });
});
