import { ENHANCEMENTS, getEnhancementWeaponLabel } from '../config/enhancements';
import {
  ENHANCEMENT_ARCHETYPES,
  countActiveInArchetype,
  resolveCardArchetypes,
} from '../config/enhancementArchetypes';
import type {
  AmmoChainDef,
  EffectDef,
  EnhancementDef,
  ImpactFragmentsDef,
  LingerDef,
  MarkOnHitDef,
  WeaponDef,
} from '../config/types';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { shuffled } from '../utils/math';

const DRAW_COUNT = 4; // 每次抽几张卡

/** 数值对比里判定「有变化」的容差，避免浮点噪声刷出无意义的对比行。 */
const EPSILON = 1e-6;

/**
 * 一把武器上全部已激活强化累加后的净修正量。
 *
 * 先累加成净值再一次性套用，是为了让解析结果与拾取顺序无关：
 * 单遍循环时「先独头弹后双倍火力」和「先双倍火力后独头弹」会算出两把不同的枪。
 */
interface StackedModifiers {
  damageFactor: number;
  fireRateFactor: number;
  reloadTimeFactor: number;
  pelletsFactor: number;
  spreadFactor: number;
  magazineFactor: number;
  addSpread: number;
  addPenetration: number;
  addExplosionRadius: number;
  explosionDamageFactor: number;
  coneDamageFactor: number;
  coneRangeFactor: number;
  coneAngleFactor: number;
  /** 改造类效果；undefined 表示没有任何卡改造过该项。 */
  auto?: boolean;
  pellets?: number;
  penetration?: number;
  lingering?: LingerDef;
  burstCount?: number;
  ammoChain?: AmmoChainDef;
  markOnHit?: MarkOnHitDef;
  killExplosion?: EffectDef;
  impactFragments?: ImpactFragmentsDef;
  /** 扇形武器的残留地火改造。 */
  coneLinger?: LingerDef;
}

/** 「当前构筑」摘要里的一项：某把武器已叠了几层强化。 */
export interface BuildSummaryEntry {
  weaponId: string;
  /** 武器显示名，直接取自 `getEnhancementWeaponLabel`。 */
  label: string;
  count: number;
}

/** 卡面上的一条「当前值 → 强化后」对比。 */
export interface EnhancementStatDelta {
  label: string;
  before: string;
  after: string;
  trend: 'up' | 'down';
}

interface StatSpec {
  label: string;
  /** 返回 undefined 表示该武器没有这项数值，例如非爆炸武器的爆炸伤害。 */
  read: (def: WeaponDef) => number | undefined;
  format: (value: number) => string;
  higherIsBetter: boolean;
}

function formatAmount(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** 卡面对比行的取值与格式。顺序即卡面自上而下的显示顺序。 */
const STAT_SPECS: StatSpec[] = [
  // 扇形武器（喷火器）没有单发伤害/弹丸/散射这些概念，它们的行必须整行缺席，
  // 否则卡面会出现一堆恒定不变的占位数字，真正变化的每秒伤害反而被埋进去。
  { label: '伤害', read: (def) => (def.coneAttack ? undefined : def.damage), format: formatAmount, higherIsBetter: true },
  {
    label: '每秒伤害',
    read: (def) => def.coneAttack?.damagePerSecond,
    format: formatAmount,
    higherIsBetter: true,
  },
  {
    label: '火焰射程',
    read: (def) => def.coneAttack?.range,
    format: (value) => String(Math.round(value)),
    higherIsBetter: true,
  },
  {
    label: '火焰张角',
    read: (def) => def.coneAttack?.angle,
    format: (value) => `${formatAmount(value)}°`,
    higherIsBetter: true,
  },
  {
    label: '燃料续航',    // 扇形武器的 fireRate 是燃料消耗间隔，「发/分」对玩家没有意义；
    // 一弹匣能连续喷多久才是它真正的取舍。
    read: (def) => (def.coneAttack ? (def.magazineSize * def.fireRate) / 1000 : undefined),
    format: (value) => `${value.toFixed(1)}s`,
    higherIsBetter: true,
  },
  {
    label: '射速',
    // 配置里存的是击发间隔(毫秒)。卡面换算成「发/分」，数字变大即变强，
    // 免得玩家看到 300 → 240 还得自己反过来理解。
    read: (def) => (def.coneAttack || def.fireRate <= 0 ? undefined : 60000 / def.fireRate),
    format: (value) => String(Math.round(value)),
    higherIsBetter: true,
  },
  {
    label: '总弹丸',
    read: (def) => (def.coneAttack ? undefined : def.pellets * (def.burstCount ?? 1)),
    format: formatAmount,
    higherIsBetter: true,
  },
  { label: '穿透', read: (def) => def.penetration, format: formatAmount, higherIsBetter: true },
  {
    label: '散射',
    read: (def) => (def.coneAttack ? undefined : def.spread),
    format: (value) => `${formatAmount(value)}°`,
    higherIsBetter: false,
  },
  { label: '弹匣', read: (def) => def.magazineSize, format: formatAmount, higherIsBetter: true },
  {
    label: '换弹',
    read: (def) => def.reloadTime / 1000,
    format: (value) => `${value.toFixed(2)}s`,
    higherIsBetter: false,
  },
  {
    label: '爆炸伤害',
    read: (def) => def.impactEffect?.damage,
    format: formatAmount,
    higherIsBetter: true,
  },  {
    label: '爆炸半径',
    read: (def) => def.impactEffect?.radius,
    format: (value) => String(Math.round(value)),
    higherIsBetter: true,
  },
  // 残留地火目前只有扇形武器在用；其它武器没有这两项时整行缺席，行本身不会串到别的卡上。
  {
    label: '地火时长',
    read: (def) => (def.impactLinger ? def.impactLinger.duration / 1000 : undefined),
    format: (value) => `${value.toFixed(1)}s`,
    higherIsBetter: true,
  },
  {
    label: '地火范围',
    read: (def) => def.impactLinger?.radius,
    format: (value) => String(Math.round(value)),
    higherIsBetter: true,
  },
];

/**
 * 武器增强的抽卡与结算入口。
 *
 * `drawEnhancements` 从总卡池里为玩家当前状态抽取选项；
 * `resolveWeaponDef` 把已激活增强折算成实际生效的武器定义。
 * 解析结果必须由所有读取武器数值的地方共用（开火、换弹、HUD），
 * 否则 HUD 会继续显示未强化的基础数值。
 */
export class EnhancementManager {
  /**
   * @param ownedWeapons 玩家当前拥有的武器ID列表
   * @param activeEnhancements 玩家已激活的增强ID集合
   * @param preferredWeaponId 玩家当前手持主武器ID（可选，用于温和引导流派成型）
   * @returns 最多 DRAW_COUNT 张未持有的增强选项
   *
   * 同一武器的多张卡允许同时出现：它们会叠加，不存在互斥组。
   * 当可用卡数超过 4 张时，仅保留 1 个「方向延续位」（优先延续已投入流派，其次当前主武器），
   * 其余 3 槽保持完全随机并再次洗牌打散位置，既让中段构筑稳定成型，又保留每局选择变化。
   */
  public static drawEnhancements(
    ownedWeapons: readonly WeaponId[],
    activeEnhancements: ReadonlySet<string>,
    preferredWeaponId?: WeaponId,
  ): EnhancementDef[] {
    const availablePool = Object.values(ENHANCEMENTS).filter(
      (enhancement) => ownedWeapons.includes(enhancement.weaponId as WeaponId)
        && !activeEnhancements.has(enhancement.id),
    );

    if (availablePool.length <= DRAW_COUNT) {
      return shuffled(availablePool);
    }

    const randomized = shuffled(availablePool);
    const guidedCard = pickGuidedCandidate(randomized, activeEnhancements, preferredWeaponId);
    if (!guidedCard) {
      return randomized.slice(0, DRAW_COUNT);
    }

    const rest = randomized.filter((card) => card.id !== guidedCard.id).slice(0, DRAW_COUNT - 1);
    return shuffled([guidedCard, ...rest]);
  }

  /**
   * 把已激活增强折算到武器定义上，返回可直接使用的副本。
   * 不修改 WEAPONS：`impactEffect` 在基础配置里是共享对象，必须先克隆再改，
   * 否则一次爆炸半径强化会永久污染全局配置并跨局残留。
   */
  public static resolveWeaponDef(
    weaponId: WeaponId,
    activeEnhancements: ReadonlySet<string>,
  ): WeaponDef {
    return applyModifiers(weaponId, collectModifiers(weaponId, activeEnhancements));
  }

  /** 该武器已激活的强化层数，用于卡面显示叠加进度。 */
  public static countActiveForWeapon(
    weaponId: string,
    activeEnhancements: ReadonlySet<string>,
  ): number {
    let count = 0;
    for (const id of activeEnhancements) {
      if (ENHANCEMENTS[id]?.weaponId === weaponId) count += 1;
    }
    return count;
  }

  /**
   * 按武器汇总当前构筑，供抽卡界面显示「当前构筑」摘要。
   *
   * 存在理由：卡面只能显示「这一张卡对这把枪的涨幅」，玩家看不到整局已经往哪几把枪投过资源。
   * 缺这层信息时，第 2 次以后的强化选择只能靠记忆，容易把资源摊平到多把枪上而形成不了流派
   * （`2026-09-09-combat-fun-roadmap.md` R2-3）。
   *
   * 排序：层数多的在前，层数相同按武器名字典序，保证同一构筑每次渲染顺序一致。
   * 未知强化 id 直接跳过而不抛错：抽卡界面不应因为一条脏存档数据整场打不开。
   */
  public static summarizeBuild(
    activeEnhancements: ReadonlySet<string>,
  ): BuildSummaryEntry[] {
    const counts = new Map<string, number>();
    for (const id of activeEnhancements) {
      const weaponId = ENHANCEMENTS[id]?.weaponId;
      if (!weaponId) continue;
      counts.set(weaponId, (counts.get(weaponId) ?? 0) + 1);
    }

    return [...counts.entries()]
      .map(([weaponId, count]) => ({
        weaponId,
        label: getEnhancementWeaponLabel(weaponId),
        count,
      }))
      .sort((a, b) => (b.count - a.count) || a.label.localeCompare(b.label));
  }

  /**
   * 卡面数值预览：对比「当前已强化状态」与「再拿下这张卡之后」。
   * 强化会叠加，所以基准必须是玩家现在的实际数值，而不是武器基础值——
   * 否则第二张同武器的卡会显示成和第一张一样的涨幅。
   */
  public static previewEnhancement(
    candidate: EnhancementDef,
    activeEnhancements: ReadonlySet<string>,
  ): EnhancementStatDelta[] {
    const weaponId = candidate.weaponId as WeaponId;
    if (!(weaponId in WEAPONS)) return [];

    const before = EnhancementManager.resolveWeaponDef(weaponId, activeEnhancements);
    const after = EnhancementManager.resolveWeaponDef(
      weaponId,
      new Set([...activeEnhancements, candidate.id]),
    );

    const deltas: EnhancementStatDelta[] = [];
    for (const spec of STAT_SPECS) {
      const previous = spec.read(before);
      const next = spec.read(after);
      if (previous === undefined || next === undefined) continue;
      if (Math.abs(next - previous) <= EPSILON) continue;
      deltas.push({
        label: spec.label,
        before: spec.format(previous),
        after: spec.format(next),
        trend: (next > previous) === spec.higherIsBetter ? 'up' : 'down',
      });
    }

    const beforeTotalDamage = before.damage * before.pellets * (before.burstCount ?? 1);
    const afterTotalDamage = after.damage * after.pellets * (after.burstCount ?? 1);
    const projectileShapeChanged = before.pellets !== after.pellets
      || (before.burstCount ?? 1) !== (after.burstCount ?? 1);
    if (projectileShapeChanged && Math.abs(afterTotalDamage - beforeTotalDamage) > EPSILON) {
      deltas.push({
        label: '单次总伤',
        before: formatAmount(beforeTotalDamage),
        after: formatAmount(afterTotalDamage),
        trend: afterTotalDamage > beforeTotalDamage ? 'up' : 'down',
      });
    }

    if (before.auto !== after.auto) {
      deltas.push({
        label: '射击模式',
        before: before.auto ? '全自动' : '单发',
        after: after.auto ? '全自动' : '单发',
        trend: after.auto ? 'up' : 'down',
      });
    }

    const beforeBurstCount = before.burstCount ?? 1;
    const afterBurstCount = after.burstCount ?? 1;
    if (beforeBurstCount !== afterBurstCount) {
      deltas.push({
        label: '齐射组',
        before: String(beforeBurstCount),
        after: String(afterBurstCount),
        trend: afterBurstCount > beforeBurstCount ? 'up' : 'down',
      });
    }

    // 弹链有两种变化：从无到有，以及收紧已有弹链。golden_m249 是唯一自带 ammoChain 的
    // 武器，它的弹链卡只会改间隔/增伤，落不进「从无到有」分支——只写那一支时这张卡的
    // 卡面数值区整块空白。其余行为字段（标记、击杀爆炸、子爆破）没有武器自带，仍只需从无到有。
    if (!before.ammoChain && after.ammoChain) {
      deltas.push({
        label: '弹链',
        before: '无',
        after: `每 ${after.ammoChain.interval} 发`,
        trend: 'up',
      });
    } else if (before.ammoChain && after.ammoChain) {
      // 间隔越短触发越频繁，因此变小算提升。
      if (after.ammoChain.interval !== before.ammoChain.interval) {
        deltas.push({
          label: '弹链间隔',
          before: `每 ${before.ammoChain.interval} 发`,
          after: `每 ${after.ammoChain.interval} 发`,
          trend: after.ammoChain.interval < before.ammoChain.interval ? 'up' : 'down',
        });
      }
      if (after.ammoChain.bonusBurstCount !== before.ammoChain.bonusBurstCount) {
        deltas.push({
          label: '弹链弹数',
          before: String(before.ammoChain.bonusBurstCount),
          after: String(after.ammoChain.bonusBurstCount),
          trend: after.ammoChain.bonusBurstCount > before.ammoChain.bonusBurstCount ? 'up' : 'down',
        });
      }
      if (Math.abs(after.ammoChain.damageFactor - before.ammoChain.damageFactor) > EPSILON) {
        deltas.push({
          label: '弹链增伤',
          before: `×${formatAmount(before.ammoChain.damageFactor)}`,
          after: `×${formatAmount(after.ammoChain.damageFactor)}`,
          trend: after.ammoChain.damageFactor > before.ammoChain.damageFactor ? 'up' : 'down',
        });
      }
    }

    if (!before.markOnHit && after.markOnHit) {
      deltas.push({
        label: '连锁标记',
        before: '无',
        after: `${(after.markOnHit.duration / 1000).toFixed(1)}s / ×${formatAmount(after.markOnHit.damageFactor)}`,
        trend: 'up',
      });
    }

    if (!before.killExplosion && after.killExplosion) {
      deltas.push({
        label: '击杀效果',
        before: '无',
        after: `${formatAmount(after.killExplosion.damage)} 震荡爆炸`,
        trend: 'up',
      });
    }

    if (!before.impactFragments && after.impactFragments) {
      deltas.push({
        label: '子爆破',
        before: '无',
        after: `${after.impactFragments.count} 枚`,
        trend: 'up',
      });
    }

    // 残留区只有「从无到有」一种变化，卡池里没有移除残留的卡。
    const addedLingering = after.impactEffect?.lingering;
    if (!before.impactEffect?.lingering && addedLingering) {
      deltas.push({
        label: '弹着残留',
        before: '无',
        after: addedLingering.kind === 'fire' ? '燃烧区' : '粉尘区',
        trend: 'up',
      });
    }

    // 扇形/落点残留区（`impactLinger`）走独立分支：它与上面的 `impactEffect.lingering`
    // 不是同一个字段——爆炸武器的残留挂在爆炸里，扇形武器的残留是喷出来的。
    // 只写上面那一支时，纯 `setConeLinger` 的卡（冷冻喷射器的霜结残留）卡面整块空白，
    // 因为它不改任何 STAT_SPEC 数值。阻敌与否必须单独播报：那是这类卡的全部价值。
    const beforeLinger = before.impactLinger;
    const afterLinger = after.impactLinger;
    if (!beforeLinger && afterLinger) {
      deltas.push({
        label: '喷出残留',
        before: '无',
        after: describeLinger(afterLinger),
        trend: 'up',
      });
    } else if (beforeLinger && afterLinger) {
      if (Math.abs(afterLinger.duration - beforeLinger.duration) > EPSILON) {
        deltas.push({
          label: '残留时长',
          before: `${(beforeLinger.duration / 1000).toFixed(1)}s`,
          after: `${(afterLinger.duration / 1000).toFixed(1)}s`,
          trend: afterLinger.duration > beforeLinger.duration ? 'up' : 'down',
        });
      }
      if (Math.abs(afterLinger.radius - beforeLinger.radius) > EPSILON) {
        deltas.push({
          label: '残留半径',
          before: formatAmount(beforeLinger.radius),
          after: formatAmount(afterLinger.radius),
          trend: afterLinger.radius > beforeLinger.radius ? 'up' : 'down',
        });
      }
      const beforeTick = beforeLinger.tickDamage ?? 0;
      const afterTick = afterLinger.tickDamage ?? 0;
      if (Math.abs(afterTick - beforeTick) > EPSILON) {
        deltas.push({
          label: '残留每跳',
          before: formatAmount(beforeTick),
          after: formatAmount(afterTick),
          trend: afterTick > beforeTick ? 'up' : 'down',
        });
      }
      if (Boolean(beforeLinger.blocksEnemies) !== Boolean(afterLinger.blocksEnemies)) {
        deltas.push({
          label: '残留阻敌',
          before: beforeLinger.blocksEnemies ? '是' : '否',
          after: afterLinger.blocksEnemies ? '是' : '否',
          trend: afterLinger.blocksEnemies ? 'up' : 'down',
        });
      }
    }

    return deltas;
  }
}

/** 残留区的一行摘要。阻敌是玩法上最重要的一位，放在最前面。 */
function describeLinger(linger: LingerDef): string {
  const shape = linger.blocksEnemies
    ? '阻敌区'
    : linger.kind === 'fire' ? '燃烧区' : '粉尘区';
  return `${shape} ${(linger.duration / 1000).toFixed(1)}s`;
}

/**
 * 从已洗牌的候选池中挑选 1 张温和方向引导卡：
 * 1. 已开始构建某流派时，优先按当前最高层数流派延续 1 张未持有同流派卡；
 * 2. 未形成流派或同流派无续卡时，优先保留 1 张当前主武器强化卡。
 */
function pickGuidedCandidate(
  shuffledPool: readonly EnhancementDef[],
  activeEnhancements: ReadonlySet<string>,
  preferredWeaponId?: WeaponId,
): EnhancementDef | null {
  const rankedArchetypes = ENHANCEMENT_ARCHETYPES
    .map((archetype) => ({
      id: archetype.id,
      count: countActiveInArchetype(archetype.id, activeEnhancements),
    }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  for (const entry of rankedArchetypes) {
    const match = shuffledPool.find((card) => resolveCardArchetypes(card).includes(entry.id));
    if (match) return match;
  }

  if (preferredWeaponId) {
    const weaponMatch = shuffledPool.find((card) => card.weaponId === preferredWeaponId);
    if (weaponMatch) return weaponMatch;
  }

  return null;
}

/** 累加某把武器上全部已激活强化的修正量。 */
function collectModifiers(
  weaponId: WeaponId,
  activeEnhancements: ReadonlySet<string>,
): StackedModifiers {
  const stacked: StackedModifiers = {
    damageFactor: 1,
    fireRateFactor: 1,
    reloadTimeFactor: 1,
    pelletsFactor: 1,
    spreadFactor: 1,
    magazineFactor: 1,
    addSpread: 0,
    addPenetration: 0,
    addExplosionRadius: 0,
    explosionDamageFactor: 1,
    coneDamageFactor: 1,
    coneRangeFactor: 1,
    coneAngleFactor: 1,
  };

  for (const id of activeEnhancements) {
    const enhancement = ENHANCEMENTS[id];
    if (!enhancement || enhancement.weaponId !== weaponId) continue;
    const { effects } = enhancement;

    if (effects.damageFactor) stacked.damageFactor *= effects.damageFactor;
    if (effects.fireRateFactor) stacked.fireRateFactor *= effects.fireRateFactor;
    if (effects.reloadTimeFactor) stacked.reloadTimeFactor *= effects.reloadTimeFactor;
    if (effects.pelletsFactor) stacked.pelletsFactor *= effects.pelletsFactor;
    if (effects.spreadFactor) stacked.spreadFactor *= effects.spreadFactor;
    if (effects.magazineFactor) stacked.magazineFactor *= effects.magazineFactor;

    if (effects.addSpread) stacked.addSpread += effects.addSpread;
    if (effects.addPenetration) stacked.addPenetration += effects.addPenetration;
    if (effects.addExplosionRadius) stacked.addExplosionRadius += effects.addExplosionRadius;
    if (effects.explosionDamageFactor) {
      stacked.explosionDamageFactor *= effects.explosionDamageFactor;
    }
    if (effects.coneDamageFactor) stacked.coneDamageFactor *= effects.coneDamageFactor;
    if (effects.coneRangeFactor) stacked.coneRangeFactor *= effects.coneRangeFactor;
    if (effects.coneAngleFactor) stacked.coneAngleFactor *= effects.coneAngleFactor;

    // 改造类效果取最强的一档，而不是「最后一张卡覆盖前面」：
    // 取值不能依赖 Set 的插入顺序，且强化只该越叠越强。
    if (effects.setToAuto !== undefined) {
      stacked.auto = (stacked.auto ?? false) || effects.setToAuto;
    }
    if (effects.setPellets !== undefined) {
      stacked.pellets = Math.max(stacked.pellets ?? 0, effects.setPellets);
    }
    if (effects.setPenetration !== undefined) {
      stacked.penetration = Math.max(stacked.penetration ?? 0, effects.setPenetration);
    }
    if (effects.setBurstCount !== undefined) {
      stacked.burstCount = Math.max(stacked.burstCount ?? 1, effects.setBurstCount);
    }
    if (effects.setAmmoChain) {
      const current = stacked.ammoChain;
      stacked.ammoChain = {
        interval: Math.min(current?.interval ?? Number.POSITIVE_INFINITY, effects.setAmmoChain.interval),
        bonusBurstCount: Math.max(current?.bonusBurstCount ?? 0, effects.setAmmoChain.bonusBurstCount),
        damageFactor: Math.max(current?.damageFactor ?? 1, effects.setAmmoChain.damageFactor),
      };
    }
    if (effects.setMarkOnHit) {
      const current = stacked.markOnHit;
      stacked.markOnHit = {
        duration: Math.max(current?.duration ?? 0, effects.setMarkOnHit.duration),
        damageFactor: Math.max(current?.damageFactor ?? 1, effects.setMarkOnHit.damageFactor),
      };
    }
    if (effects.setKillExplosion) {
      const current = stacked.killExplosion;
      stacked.killExplosion = {
        kind: 'explosion',
        damage: Math.max(current?.damage ?? 0, effects.setKillExplosion.damage),
        radius: Math.max(current?.radius ?? 0, effects.setKillExplosion.radius),
        lingering: effects.setKillExplosion.lingering
          ? { ...effects.setKillExplosion.lingering }
          : current?.lingering ? { ...current.lingering } : undefined,
      };
    }
    if (effects.setImpactFragments) {
      const current = stacked.impactFragments;
      stacked.impactFragments = {
        count: Math.max(current?.count ?? 0, effects.setImpactFragments.count),
        offset: Math.max(current?.offset ?? 0, effects.setImpactFragments.offset),
        damageFactor: Math.max(current?.damageFactor ?? 0, effects.setImpactFragments.damageFactor),
        radiusFactor: Math.max(current?.radiusFactor ?? 0, effects.setImpactFragments.radiusFactor),
      };
    }
    if (effects.setImpactLingering) stacked.lingering = effects.setImpactLingering;
    if (effects.setConeLinger) {
      const current = stacked.coneLinger;
      // 与其它改造类效果一致，逐项取最强：多张卡叠加时不该有任何一项被削回去。
      stacked.coneLinger = current
        ? {
            ...effects.setConeLinger,
            duration: Math.max(current.duration, effects.setConeLinger.duration),
            radius: Math.max(current.radius, effects.setConeLinger.radius),
            tickDamage: Math.max(current.tickDamage ?? 0, effects.setConeLinger.tickDamage ?? 0),
            tickRate: Math.min(
              current.tickRate ?? Number.POSITIVE_INFINITY,
              effects.setConeLinger.tickRate ?? Number.POSITIVE_INFINITY,
            ),
          }
        : effects.setConeLinger;
    }
  }

  return stacked;
}

/** 把累加后的净修正量套用到武器基础值上。 */
function applyModifiers(weaponId: WeaponId, mods: StackedModifiers): WeaponDef {
  const def: WeaponDef = { ...WEAPONS[weaponId] };
  if (def.impactEffect) def.impactEffect = { ...def.impactEffect };
  if (def.impactLinger) def.impactLinger = { ...def.impactLinger };
  if (def.spinUp) def.spinUp = { ...def.spinUp };
  if (def.ammoChain) def.ammoChain = { ...def.ammoChain };
  if (def.coneAttack) def.coneAttack = { ...def.coneAttack };
  // 目前没有强化卡改负重，但共享对象必须先克隆的规则要保持一致，避免以后加卡时踩同一个坑。
  if (def.mobility) def.mobility = { ...def.mobility };

  if (mods.auto !== undefined) def.auto = mods.auto;
  if (mods.penetration !== undefined) def.penetration = mods.penetration;
  if (mods.burstCount !== undefined) def.burstCount = mods.burstCount;
  if (mods.ammoChain) def.ammoChain = { ...mods.ammoChain };
  if (mods.markOnHit) def.markOnHit = { ...mods.markOnHit };
  if (mods.killExplosion) {
    def.killExplosion = {
      ...mods.killExplosion,
      lingering: mods.killExplosion.lingering ? { ...mods.killExplosion.lingering } : undefined,
    };
  }
  if (mods.impactFragments) def.impactFragments = { ...mods.impactFragments };

  let damageFactor = mods.damageFactor;
  if (mods.pellets === undefined) {
    def.pellets *= mods.pelletsFactor;
  } else {
    // 弹丸数被改造锁定时（独头鹿弹把霰弹枪变成单发弹头），「弹丸翻倍」
    // 已经没有可翻的弹丸了。丢弃会让这张卡变成空卡，硬乘上去又会把独头弹
    // 拆回散弹；折算成等效伤害倍率，火力照涨而弹道形态保持不变。
    def.pellets = mods.pellets;
    damageFactor *= mods.pelletsFactor;
  }

  def.damage *= damageFactor;
  def.fireRate *= mods.fireRateFactor;
  def.reloadTime *= mods.reloadTimeFactor;
  def.magazineSize *= mods.magazineFactor;
  // 倍率先乘、加法后加：同一项上两类修正共存时结果才不依赖书写顺序。
  def.spread = def.spread * mods.spreadFactor + mods.addSpread;
  def.penetration += mods.addPenetration;

  const impact = def.impactEffect;
  if (impact) {
    impact.damage *= mods.explosionDamageFactor;
    impact.radius += mods.addExplosionRadius;
    if (mods.lingering) impact.lingering = { ...mods.lingering };
  }

  const cone = def.coneAttack;
  if (cone) {    cone.damagePerSecond = Math.max(1, cone.damagePerSecond * mods.coneDamageFactor);
    cone.range = Math.max(1, cone.range * mods.coneRangeFactor);
    // 张角封在 180：再宽就把身后也烧了，朝向失去意义（同 config/validate.ts 的规则）。
    cone.angle = Math.min(180, Math.max(1, cone.angle * mods.coneAngleFactor));
    // `range` 是 UI 与判定共用的射程字段，必须跟着扇形一起走，否则卡面和实际烧到的距离会对不上。
    def.range = cone.range;
    if (mods.coneLinger) def.impactLinger = { ...mods.coneLinger };
  }

  // 弹丸数、弹匣和穿透会进入循环与计数逻辑，必须落到合法整数；
  // 射速、散射和爆炸半径夹到非负，防止叠加后出现负值。
  def.pellets = Math.max(1, Math.round(def.pellets));
  def.magazineSize = Math.max(1, Math.round(def.magazineSize));
  def.penetration = Math.max(0, Math.round(def.penetration));
  if (def.burstCount !== undefined) def.burstCount = Math.max(1, Math.round(def.burstCount));
  if (def.ammoChain) {
    def.ammoChain.interval = Math.max(1, Math.round(def.ammoChain.interval));
    def.ammoChain.bonusBurstCount = Math.max(0, Math.round(def.ammoChain.bonusBurstCount));
    def.ammoChain.damageFactor = Math.max(1, def.ammoChain.damageFactor);
  }
  if (def.markOnHit) {
    def.markOnHit.duration = Math.max(1, def.markOnHit.duration);
    def.markOnHit.damageFactor = Math.max(1, def.markOnHit.damageFactor);
  }
  if (def.killExplosion) {
    def.killExplosion.damage = Math.max(0, def.killExplosion.damage);
    def.killExplosion.radius = Math.max(1, def.killExplosion.radius);
  }
  if (def.impactFragments) {
    def.impactFragments.count = Math.max(1, Math.round(def.impactFragments.count));
    def.impactFragments.offset = Math.max(0, def.impactFragments.offset);
    def.impactFragments.damageFactor = Math.max(0, def.impactFragments.damageFactor);
    def.impactFragments.radiusFactor = Math.max(0, def.impactFragments.radiusFactor);
  }
  def.fireRate = Math.max(0, def.fireRate);
  def.spread = Math.max(0, def.spread);
  if (def.impactEffect) {
    def.impactEffect.radius = Math.max(1, def.impactEffect.radius);
  }

  return def;
}
