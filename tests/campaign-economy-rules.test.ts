import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/config/levels';
import { TESTING_FLAGS } from '../src/config/testing';
import {
  LOW_HEALTH_MEDICINE_PITY_RATIO,
  auditCampaignEconomyAndBossPacing,
  getCampaignEnhancementDropScale,
  getCampaignMedicineDropScale,
  getCampaignRandomEnhancementCap,
  resolveCampaignDropChance,
} from '../src/systems/CampaignEconomyRules';

describe('战役经济调控规则（强化节奏与医疗补给）', () => {
  it('第 1–5 关保持 1.0 原掉率与无软上限，中后期逐章收敛', () => {
    for (let level = 1; level <= 5; level += 1) {
      expect(getCampaignEnhancementDropScale(level)).toBe(1);
      expect(getCampaignRandomEnhancementCap(level)).toBeNull();
      expect(getCampaignMedicineDropScale(level)).toBe(1);
    }

    expect(getCampaignEnhancementDropScale(10)).toBeLessThan(1);
    expect(getCampaignEnhancementDropScale(25)).toBeLessThan(getCampaignEnhancementDropScale(15));
    expect(getCampaignMedicineDropScale(25)).toBeLessThan(getCampaignMedicineDropScale(15));
    expect(getCampaignRandomEnhancementCap(10)).toBe(4);
    expect(getCampaignRandomEnhancementCap(25)).toBe(7);
  });

  it('强化包达到软上限后停止随机掉落，但不影响 Boss 掉落与其他模式', () => {
    const packDrop = { type: 'enhancement_pack' as const, chance: 0.04 };

    expect(resolveCampaignDropChance(packDrop, {
      mode: 'level',
      levelId: 'level_25',
      source: 'regular',
      randomEnhancementDropsGranted: 3,
      playerHealthRatio: 1,
      emergencyMedicineCount: 2,
    })).toBeCloseTo(0.04 * 0.35, 6);

    // 达到软上限（7）后归零
    expect(resolveCampaignDropChance(packDrop, {
      mode: 'level',
      levelId: 'level_25',
      source: 'regular',
      randomEnhancementDropsGranted: 7,
      playerHealthRatio: 1,
      emergencyMedicineCount: 2,
    })).toBe(0);

    // Boss 掉落与无尽模式完全豁免
    expect(resolveCampaignDropChance({ type: 'enhancement_pack', chance: 1 }, {
      mode: 'level',
      levelId: 'level_25',
      source: 'boss',
      randomEnhancementDropsGranted: 99,
      playerHealthRatio: 1,
      emergencyMedicineCount: 2,
    })).toBe(1);

    expect(resolveCampaignDropChance(packDrop, {
      mode: 'endless',
      levelId: null,
      source: 'regular',
      randomEnhancementDropsGranted: 99,
      playerHealthRatio: 1,
      emergencyMedicineCount: 2,
    })).toBe(TESTING_FLAGS.enhancementDropChance ?? 0.04);
  });

  it('玩家低血量且无绷带/急救时触发医疗软保底，恢复原始药品掉率', () => {
    const bandageDrop = { type: 'medicine' as const, medicineId: 'bandage' as const, chance: 0.06, amount: 1 };

    // 常规状态：第 30 关按 0.4 归一化
    expect(resolveCampaignDropChance(bandageDrop, {
      mode: 'level',
      levelId: 'level_30',
      source: 'regular',
      randomEnhancementDropsGranted: 0,
      playerHealthRatio: 0.8,
      emergencyMedicineCount: 2,
    })).toBeCloseTo(0.06 * 0.4, 6);

    // 低血量且急救/绷带耗尽：恢复原始 0.06
    expect(resolveCampaignDropChance(bandageDrop, {
      mode: 'level',
      levelId: 'level_30',
      source: 'regular',
      randomEnhancementDropsGranted: 0,
      playerHealthRatio: LOW_HEALTH_MEDICINE_PITY_RATIO - 0.1,
      emergencyMedicineCount: 0,
    })).toBe(0.06);

    // Boss 阶段转换掉落完全豁免
    expect(resolveCampaignDropChance(bandageDrop, {
      mode: 'level',
      levelId: 'level_30',
      source: 'boss',
      randomEnhancementDropsGranted: 0,
      playerHealthRatio: 1,
      emergencyMedicineCount: 4,
    })).toBe(0.06);
  });
});

describe('30 关战役经济与 Boss 阶段时长审计', () => {
  it('后期关卡强化获取收敛至卡池半数左右，且 8 个 Boss 关三阶段血段完整', () => {
    const audits = auditCampaignEconomyAndBossPacing(LEVELS);
    expect(audits).toHaveLength(30);

    // 校验第 25、30 关：调控前随机强化期望明显超过 18 卡池，调控后收敛为 9 次（含 2 固定）
    const level25 = audits[24];
    const level30 = audits[29];
    expect(level25.rawExpectedRandomEnhancements).toBeGreaterThan(15);
    expect(level25.tunedExpectedTotalEnhancements).toBeLessThanOrEqual(9);
    expect(level30.rawExpectedRandomEnhancements).toBeGreaterThan(18);
    expect(level30.tunedExpectedTotalEnhancements).toBeLessThanOrEqual(9);
    expect(level30.tunedExpectedMedicineDrops).toBeLessThan(level30.rawExpectedMedicineDrops * 0.45);

    const bossAudits = audits.filter((item) => item.bossPacing !== null);
    expect(bossAudits).toHaveLength(8);
    for (const item of bossAudits) {
      const boss = item.bossPacing!;
      expect(boss.phaseSegments).toHaveLength(3);
      const sumHealth = boss.phaseSegments.reduce((sum, seg) => sum + seg.segmentHealth, 0);
      expect(Math.abs(sumHealth - boss.effectiveHealth)).toBeLessThanOrEqual(2);
      expect(boss.estimatedBaseRifleSeconds).toBeGreaterThan(boss.estimatedPartialBuildSeconds);
      expect(boss.estimatedPartialBuildSeconds).toBeGreaterThan(boss.estimatedFullRifleSeconds);
    }
  });
});
