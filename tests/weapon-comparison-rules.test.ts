import { describe, expect, it } from 'vitest';
import {
  COMPARISON_DISTANCES,
  PHASE2_WEAPON_BUILD_SPECS,
  evaluateWeaponBuildAtDistance,
  validateWeaponBuildSpec,
} from '../src/systems/WeaponComparisonRules';

describe('二期受控武器对比规则（AA-12 部分构筑与多距离衰减）', () => {
  it('全部预设二期构筑均为合法同武器强化组合，非法组合会被校验拦截', () => {
    expect(PHASE2_WEAPON_BUILD_SPECS.length).toBeGreaterThanOrEqual(11);
    for (const spec of PHASE2_WEAPON_BUILD_SPECS) {
      expect(validateWeaponBuildSpec(spec), spec.id).toEqual([]);
    }

    expect(validateWeaponBuildSpec({
      id: 'invalid-cross',
      weaponId: 'aa12',
      label: '非法跨武器',
      enhancementIds: ['rifle_less_spread'],
    })).toHaveLength(1);

    expect(validateWeaponBuildSpec({
      id: 'invalid-dup',
      weaponId: 'aa12',
      label: '重复强化',
      enhancementIds: ['aa12_drum', 'aa12_drum'],
    })).toHaveLength(1);
  });

  it('AA-12 在 120 / 200 / 290px 命中三档距离衰减，且超出 330px 射程时伤害归零', () => {
    const close = evaluateWeaponBuildAtDistance('aa12', [], COMPARISON_DISTANCES.close);
    const mid = evaluateWeaponBuildAtDistance('aa12', [], COMPARISON_DISTANCES.mid);
    const far = evaluateWeaponBuildAtDistance('aa12', [], COMPARISON_DISTANCES.far);
    const outOfRange = evaluateWeaponBuildAtDistance('aa12', [], 360);

    expect(close.dropoffMultiplier).toBe(1);
    expect(mid.dropoffMultiplier).toBe(0.68);
    expect(far.dropoffMultiplier).toBe(0.34);
    expect(close.sustainedSingleTargetDps).toBeGreaterThan(mid.sustainedSingleTargetDps);
    expect(mid.sustainedSingleTargetDps).toBeGreaterThan(far.sustainedSingleTargetDps);
    expect(outOfRange.inRange).toBe(false);
    expect(outOfRange.dropoffMultiplier).toBe(0);
  });

  it('AA-12 部分构筑定位分化明确：弹鼓提高贴脸单体，独头换穿透与精度，龙息补清群爆炸', () => {
    const baseClose = evaluateWeaponBuildAtDistance('aa12', [], COMPARISON_DISTANCES.close);
    const drumClose = evaluateWeaponBuildAtDistance('aa12', ['aa12_drum'], COMPARISON_DISTANCES.close);
    const drumDragonClose = evaluateWeaponBuildAtDistance('aa12', ['aa12_drum', 'aa12_dragon'], COMPARISON_DISTANCES.close);
    const slugMid = evaluateWeaponBuildAtDistance('aa12', ['aa12_slug'], COMPARISON_DISTANCES.mid);
    const allMid = evaluateWeaponBuildAtDistance('aa12', ['aa12_drum', 'aa12_slug', 'aa12_dragon'], COMPARISON_DISTANCES.mid);

    // 仅扩容弹鼓保留 8 弹丸与每 6 发追加齐射，贴脸单体持续 DPS 高于基础版和独头三卡版。
    expect(drumClose.pelletsPerShot).toBe(8);
    expect(drumClose.sustainedSingleTargetDps).toBeGreaterThan(baseClose.sustainedSingleTargetDps);
    expect(drumClose.sustainedSingleTargetDps).toBeGreaterThan(allMid.sustainedSingleTargetDps);

    // 弹鼓+龙息保留 8 弹丸并获得击杀燃烧爆炸。
    expect(drumDragonClose.pelletsPerShot).toBe(8);
    expect(drumDragonClose.hasKillExplosion).toBe(true);

    // 独头弹改为单发 4 穿透且散射大幅收紧，用近距总伤换取纵列与精准价值。
    expect(slugMid.pelletsPerShot).toBe(1);
    expect(slugMid.penetration).toBe(4);
    expect(slugMid.spread).toBeLessThan(baseClose.spread * 0.4);
  });

  it('M4A1 与 TESLA 在 120–290px 内均无距离衰减，满卡后标记持续 DPS 显著高于基础版', () => {
    const rifleBase = evaluateWeaponBuildAtDistance('rifle', [], COMPARISON_DISTANCES.far);
    const rifleAll = evaluateWeaponBuildAtDistance(
      'rifle',
      ['rifle_less_spread', 'rifle_heavy_barrel', 'rifle_tactical_reload'],
      COMPARISON_DISTANCES.far,
    );
    const teslaBase = evaluateWeaponBuildAtDistance('tesla', [], COMPARISON_DISTANCES.far);
    const teslaAll = evaluateWeaponBuildAtDistance(
      'tesla',
      ['tesla_overcharge', 'tesla_arc_split', 'tesla_conductive'],
      COMPARISON_DISTANCES.far,
    );

    expect(rifleBase.dropoffMultiplier).toBe(1);
    expect(teslaBase.dropoffMultiplier).toBe(1);
    expect(rifleAll.sustainedMarkedSingleTargetDps).toBeGreaterThan(rifleBase.sustainedSingleTargetDps * 2);
    expect(teslaAll.sustainedMarkedSingleTargetDps).toBeGreaterThan(teslaBase.sustainedSingleTargetDps * 2.5);
  });
});
