import { ENHANCEMENTS } from '../config/enhancements';
import type { WeaponId } from '../config/weapons';
import { EnhancementManager } from './EnhancementManager';
import { resolveDropoffMultiplier } from './WeaponCombatRules';

export type ComparisonDistanceId = 'close' | 'mid' | 'far';
export type ComparisonFormationId = 'column' | 'spread' | 'boss';

/**
 * 受控武器对比的三档交战距离（像素）：
 * - `close` (120px)：AA-12 处于满伤档（<170px，衰减倍率 1.0）；
 * - `mid` (200px)：与一期 weapon-comparison-r01 完全对齐（AA-12 落入 0.68 衰减档）；
 * - `far` (290px)：接近 AA-12 330px 射程边缘（AA-12 落入 0.34 重衰减档），用于验证独头/射程边界。
 */
export const COMPARISON_DISTANCES: Record<ComparisonDistanceId, number> = {
  close: 120,
  mid: 200,
  far: 290,
};

export interface WeaponComparisonBuildSpec {
  id: string;
  weaponId: WeaponId;
  label: string;
  enhancementIds: readonly string[];
}

export interface WeaponDistanceEvaluation {
  weaponId: WeaponId;
  buildId: string;
  distance: number;
  inRange: boolean;
  dropoffMultiplier: number;
  pelletsPerShot: number;
  burstCount: number;
  penetration: number;
  spread: number;
  magazineSize: number;
  singleShotNominalDamage: number;
  effectiveSingleShotDamage: number;
  /** 含换弹周期与弹链期望增益的理论持续单体 DPS（未计爆头与散射漏弹）。 */
  sustainedSingleTargetDps: number;
  /** 含命中标记的理论持续单体 DPS（持续命中同一高血目标）。 */
  sustainedMarkedSingleTargetDps: number;
  hasKillExplosion: boolean;
}

/**
 * 二期武器对照的合法构筑清单：
 * 补齐 AA-12 全部关键子构筑（单卡、双卡、三卡），并与 M4A1 / TESLA 的基础及满卡形成横向参照。
 */
export const PHASE2_WEAPON_BUILD_SPECS: readonly WeaponComparisonBuildSpec[] = [
  { id: 'aa12-base', weaponId: 'aa12', label: 'AA-12 基础', enhancementIds: [] },
  { id: 'aa12-drum', weaponId: 'aa12', label: 'AA-12 仅扩容弹鼓', enhancementIds: ['aa12_drum'] },
  { id: 'aa12-dragon', weaponId: 'aa12', label: 'AA-12 仅龙息弹', enhancementIds: ['aa12_dragon'] },
  { id: 'aa12-slug', weaponId: 'aa12', label: 'AA-12 仅独头弹链', enhancementIds: ['aa12_slug'] },
  { id: 'aa12-drum-dragon', weaponId: 'aa12', label: 'AA-12 弹鼓+龙息', enhancementIds: ['aa12_drum', 'aa12_dragon'] },
  { id: 'aa12-drum-slug', weaponId: 'aa12', label: 'AA-12 弹鼓+独头', enhancementIds: ['aa12_drum', 'aa12_slug'] },
  { id: 'aa12-all', weaponId: 'aa12', label: 'AA-12 全三强化', enhancementIds: ['aa12_drum', 'aa12_slug', 'aa12_dragon'] },
  { id: 'rifle-base', weaponId: 'rifle', label: 'M4A1 基础', enhancementIds: [] },
  { id: 'rifle-all', weaponId: 'rifle', label: 'M4A1 全三强化', enhancementIds: ['rifle_less_spread', 'rifle_heavy_barrel', 'rifle_tactical_reload'] },
  { id: 'tesla-base', weaponId: 'tesla', label: 'TESLA 基础', enhancementIds: [] },
  { id: 'tesla-all', weaponId: 'tesla', label: 'TESLA 全三强化', enhancementIds: ['tesla_overcharge', 'tesla_arc_split', 'tesla_conductive'] },
];

/** 校验一组强化 ID 是否全部存在且归属指定武器，避免对比脚本误配非法跨武器组合。 */
export function validateWeaponBuildSpec(spec: WeaponComparisonBuildSpec): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const id of spec.enhancementIds) {
    if (seen.has(id)) {
      errors.push(`构筑 ${spec.id} 包含重复强化 ${id}`);
      continue;
    }
    seen.add(id);
    const card = ENHANCEMENTS[id];
    if (!card) {
      errors.push(`构筑 ${spec.id} 引用了不存在的强化 ${id}`);
      continue;
    }
    if (card.weaponId !== spec.weaponId) {
      errors.push(`构筑 ${spec.id} 的强化 ${id} 属于 ${card.weaponId}，不能装在 ${spec.weaponId}`);
    }
  }
  return errors;
}

/**
 * 计算指定合法构筑在特定交战距离下的理论纸面性能。
 * 直接复用 `EnhancementManager.resolveWeaponDef` 与 `resolveDropoffMultiplier`，
 * 确保离线分析与运行时战斗共用同一套解析口径。
 */
export function evaluateWeaponBuildAtDistance(
  weaponId: WeaponId,
  enhancementIds: readonly string[],
  distance: number,
  buildId = `${weaponId}-${enhancementIds.length ? enhancementIds.join('+') : 'base'}`,
): WeaponDistanceEvaluation {
  const def = EnhancementManager.resolveWeaponDef(weaponId, new Set(enhancementIds));
  const inRange = distance <= def.range;
  const dropoffMultiplier = inRange ? resolveDropoffMultiplier(def.damageDropoff, distance) : 0;
  const burstCount = def.burstCount ?? 1;
  const singleShotNominalDamage = def.damage * def.pellets * burstCount;
  const effectiveSingleShotDamage = singleShotNominalDamage * dropoffMultiplier;

  // 弹链期望增益：每 interval 发追加 bonusBurstCount 组（倍率 damageFactor）齐射。
  const ammoChainBonus = def.ammoChain && def.ammoChain.interval > 0
    ? (def.ammoChain.bonusBurstCount * def.ammoChain.damageFactor) / def.ammoChain.interval
    : 0;
  const expectedDamagePerTrigger = effectiveSingleShotDamage * (1 + ammoChainBonus);

  const ammoPerShot = def.ammoPerShot ?? 1;
  const shotsPerMagazine = Math.max(1, Math.floor(def.magazineSize / ammoPerShot));
  const magazineCycleSec = ((shotsPerMagazine * def.fireRate) + def.reloadTime) / 1000;
  const sustainedSingleTargetDps = magazineCycleSec > 0
    ? (expectedDamagePerTrigger * shotsPerMagazine) / magazineCycleSec
    : 0;
  const markFactor = def.markOnHit?.damageFactor ?? 1;

  return {
    weaponId,
    buildId,
    distance,
    inRange,
    dropoffMultiplier: Number(dropoffMultiplier.toFixed(4)),
    pelletsPerShot: def.pellets,
    burstCount,
    penetration: def.penetration,
    spread: Number(def.spread.toFixed(2)),
    magazineSize: def.magazineSize,
    singleShotNominalDamage: Number(singleShotNominalDamage.toFixed(2)),
    effectiveSingleShotDamage: Number(effectiveSingleShotDamage.toFixed(2)),
    sustainedSingleTargetDps: Number(sustainedSingleTargetDps.toFixed(2)),
    sustainedMarkedSingleTargetDps: Number((sustainedSingleTargetDps * markFactor).toFixed(2)),
    hasKillExplosion: Boolean(def.killExplosion),
  };
}
