import { describe, expect, it } from 'vitest';
import {
  MULTIKILL_BURST_COOLDOWN_MS,
  MultiKillBurstTracker,
  buildMultiKillBurstEvent,
  detectUnlockedSynergyTier,
  formatBuildArchetypeDetail,
  resolveActiveArchetypeSynergies,
  resolveDominantArchetype,
} from '../src/systems/ArchetypeSynergyRules';

describe('长计划 L4：流派共鸣里程碑与结算构筑总结', () => {
  it('1 张未成形，2 张成形，3 张精通，且仅在跨门槛瞬间触发解锁提示', () => {
    const one = new Set(['pistol_magnum']);
    const two = new Set(['pistol_magnum', 'smg_hollow_point']);
    const three = new Set(['pistol_magnum', 'smg_hollow_point', 'aa12_dragon']);
    const four = new Set(['pistol_magnum', 'smg_hollow_point', 'aa12_dragon', 'tesla_overcharge']);

    expect(resolveActiveArchetypeSynergies(one)).toEqual([]);
    expect(resolveDominantArchetype(one)).toBeNull();
    expect(formatBuildArchetypeDetail(one)).toBeUndefined();

    const unlockedFormed = detectUnlockedSynergyTier(one, two);
    expect(unlockedFormed?.id).toBe('killChain');
    expect(unlockedFormed?.tier).toBe('formed');
    expect(formatBuildArchetypeDetail(two)).toBe('爆炸连锁 · 成形 (2)');

    const unlockedMastered = detectUnlockedSynergyTier(two, three);
    expect(unlockedMastered?.tier).toBe('mastered');
    expect(formatBuildArchetypeDetail(three)).toBe('爆炸连锁 · 精通 (3)');

    // 已精通后再拿第 4 张同流派不重复弹窗
    expect(detectUnlockedSynergyTier(three, four)).toBeNull();
  });

  it('350ms 瞬时多杀达到 4 杀触发清场高光，冷却期内不刷屏且支持暂停平移', () => {
    const tracker = new MultiKillBurstTracker();
    expect(buildMultiKillBurstEvent(3, 'explosion')).toBeNull();

    expect(tracker.recordKill(1000, 'direct')).toBeNull();
    expect(tracker.recordKill(1080, 'explosion')).toBeNull();
    expect(tracker.recordKill(1150, 'explosion')).toBeNull();
    const first = tracker.recordKill(1220, 'explosion');
    expect(first).toEqual({
      kills: 4,
      source: 'explosion',
      label: '爆破清场 ×4!',
      color: 0xff8a4c,
    });

    // 冷却期内再次瞬杀 4 只不刷屏
    for (let i = 0; i < 4; i += 1) {
      expect(tracker.recordKill(1600 + i * 20, 'pierce')).toBeNull();
    }

    // 暂停 5 秒后平移，再过冷却即可再次触发贯穿清场
    tracker.shiftTimers(5000);
    const t = 1220 + 5000 + MULTIKILL_BURST_COOLDOWN_MS + 10;
    tracker.recordKill(t, 'pierce');
    tracker.recordKill(t + 40, 'pierce');
    tracker.recordKill(t + 80, 'pierce');
    const second = tracker.recordKill(t + 120, 'pierce');
    expect(second?.label).toBe('贯穿清场 ×4!');
  });
});
