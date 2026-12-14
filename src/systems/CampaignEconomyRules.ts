import { campaignLevelNumber, getCampaignSlotLimit } from '../config/campaignProgression';
import { TESTING_FLAGS, resolveDropChance } from '../config/testing';
import type { DropDef, LevelDef, ZombieDef } from '../config/types';
import { getWaveEnemyEntries } from '../config/waveShape';
import { ZOMBIES, type BossZombieId } from '../config/zombies';
import type { GameMode } from './GameState';

export type DropSourceKind = 'regular' | 'boss';

export interface CampaignDropChanceContext {
  mode: GameMode;
  levelId: string | null;
  source: DropSourceKind;
  /** 本局战役中已通过普通/精英随机掉落发放的强化包次数（不含阶段固定奖励与 Boss 掉落）。 */
  randomEnhancementDropsGranted: number;
  /** 玩家当前生命比例（0~1），用于低血量医疗保底。 */
  playerHealthRatio: number;
  /** 玩家当前背包中的急救类药品总数（绷带 + 急救包）。 */
  emergencyMedicineCount: number;
}

export interface BossPhaseSegmentAudit {
  phase: number;
  label: string;
  startRatio: number;
  endRatio: number;
  segmentHealth: number;
}

export interface CampaignBossPacingAudit {
  bossType: BossZombieId;
  effectiveHealth: number;
  damageMultiplier: number;
  phaseSegments: BossPhaseSegmentAudit[];
  /** 参考 2026-12-03 weapon-comparison-r01 实测基准（基础 M4A1 ≈ 221.6 DPS、满三卡 ≈ 530.3 DPS）。 */
  estimatedBaseRifleSeconds: number;
  estimatedPartialBuildSeconds: number;
  estimatedFullRifleSeconds: number;
}

export interface CampaignLevelEconomyAudit {
  levelNumber: number;
  levelId: string;
  slotLimit: number;
  enhancementPoolSize: number;
  waveEnemyCount: number;
  fixedStageEnhancements: number;
  randomEnhancementCap: number | null;
  enhancementDropScale: number;
  medicineDropScale: number;
  rawExpectedRandomEnhancements: number;
  tunedExpectedRandomEnhancements: number;
  rawExpectedTotalEnhancements: number;
  tunedExpectedTotalEnhancements: number;
  rawExpectedMedicineDrops: number;
  tunedExpectedMedicineDrops: number;
  bossPacing: CampaignBossPacingAudit | null;
}

/** 低血量医疗软保底阈值：生命低于 45% 且无绷带/急救时恢复原始药品掉率。 */
export const LOW_HEALTH_MEDICINE_PITY_RATIO = 0.45;

const BASE_RIFLE_BENCHMARK_DPS = 221.6;
const PARTIAL_BUILD_BENCHMARK_DPS = 340;
const FULL_RIFLE_BENCHMARK_DPS = 530.3;

/**
 * 战役普通怪随机强化包掉落概率的关卡规模缩放。
 * 第 1–5 关（44–94 只怪）保持 1.0；后期（500–700 只怪）按怪量膨胀归一化，
 * 避免前两波即把 6 把枪全部 18 张强化卡抽空。
 */
export function getCampaignEnhancementDropScale(levelNumber: number): number {
  if (levelNumber <= 5) return 1;
  if (levelNumber <= 10) return 0.7;
  if (levelNumber <= 15) return 0.55;
  if (levelNumber <= 20) return 0.45;
  return 0.35;
}

/**
 * 战役单局普通怪随机强化包软上限（不含阶段固定 2 次与 Boss 掉落）。
 * 配合阶段奖励使中后期总强化次数落在对应槽位卡池的 50%–67%，保留构筑取舍空间。
 */
export function getCampaignRandomEnhancementCap(levelNumber: number): number | null {
  if (levelNumber <= 5) return null;
  if (levelNumber <= 10) return 4;
  if (levelNumber <= 15) return 5;
  if (levelNumber <= 20) return 6;
  return 7;
}

/**
 * 战役普通怪随机药品掉落概率的关卡规模缩放。
 * 不改动初始药品（2 绷带 / 1 急救 / 1 饮料）、阶段固定急救与 Boss 阶段补给。
 */
export function getCampaignMedicineDropScale(levelNumber: number): number {
  if (levelNumber <= 5) return 1;
  if (levelNumber <= 10) return 0.8;
  if (levelNumber <= 15) return 0.65;
  if (levelNumber <= 20) return 0.5;
  return 0.4;
}

/**
 * 战役运行时最终掉落概率解析。
 * - 非战役模式、Boss 掉落与 Boss 阶段转换补给完全透传原有 `resolveDropChance`；
 * - 启用 `TESTING_FLAGS.enhancementDropChance` 测试覆盖时不施加战役强化节流；
 * - 玩家处于低血量且无即时回血药时，医疗掉落自动回升至原始掉率作为软保底。
 */
export function resolveCampaignDropChance(
  drop: DropDef,
  context: CampaignDropChanceContext,
): number {
  const baseChance = resolveDropChance(drop);
  if (context.mode !== 'level' || context.source !== 'regular') {
    return baseChance;
  }

  const levelNumber = campaignLevelNumber(context.levelId) ?? 1;
  if (drop.type === 'enhancement_pack') {
    if (TESTING_FLAGS.enhancementDropChance !== null) return baseChance;
    const cap = getCampaignRandomEnhancementCap(levelNumber);
    if (cap !== null && context.randomEnhancementDropsGranted >= cap) return 0;
    return baseChance * getCampaignEnhancementDropScale(levelNumber);
  }

  if (drop.type === 'medicine') {
    const lowHealthPity = context.playerHealthRatio < LOW_HEALTH_MEDICINE_PITY_RATIO
      && context.emergencyMedicineCount <= 0;
    if (lowHealthPity) return baseChance;
    return baseChance * getCampaignMedicineDropScale(levelNumber);
  }

  return baseChance;
}

/**
 * 只读审计 30 关战役的强化获取节奏、医疗掉落规模与 Boss 阶段时长窗口。
 * 供单元测试与平衡复核使用，不触发任何运行时副作用。
 */
export function auditCampaignEconomyAndBossPacing(
  levels: readonly LevelDef[],
): CampaignLevelEconomyAudit[] {
  return levels.map((level, index) => {
    const levelNumber = campaignLevelNumber(level.id) ?? (index + 1);
    const slotLimit = getCampaignSlotLimit(level.id);
    const enhancementPoolSize = slotLimit * 3;
    const entries = level.waves.flatMap(getWaveEnemyEntries);
    const waveEnemyCount = entries.reduce((sum, entry) => sum + entry.count, 0);
    const fixedStageEnhancements = level.waves
      .flatMap((wave) => wave.rewards ?? [])
      .filter((reward) => reward.type === 'enhancement').length;

    let rawExpectedRandomEnhancements = 0;
    let rawExpectedMedicineDrops = 0;
    for (const entry of entries) {
      // 显式按 ZombieDef / DropDef[] 读取，避免 satisfies 联合字面量数组导致窄化报错。
      const def: ZombieDef = ZOMBIES[entry.type];
      for (const drop of def.drops as readonly DropDef[]) {
        if (drop.type === 'enhancement_pack' && level.id !== 'level_2') {
          rawExpectedRandomEnhancements += entry.count * drop.chance;
        }
        if (drop.type === 'medicine') {
          rawExpectedMedicineDrops += entry.count * drop.chance * drop.amount;
        }
      }
    }

    const enhancementDropScale = getCampaignEnhancementDropScale(levelNumber);
    const randomEnhancementCap = getCampaignRandomEnhancementCap(levelNumber);
    const scaledRandomEnhancements = rawExpectedRandomEnhancements * enhancementDropScale;
    const tunedExpectedRandomEnhancements = randomEnhancementCap === null
      ? scaledRandomEnhancements
      : Math.min(randomEnhancementCap, scaledRandomEnhancements);

    const medicineDropScale = getCampaignMedicineDropScale(levelNumber);
    const tunedExpectedMedicineDrops = rawExpectedMedicineDrops * medicineDropScale;

    let bossPacing: CampaignBossPacingAudit | null = null;
    if (level.boss) {
      const bossType = level.boss.type as BossZombieId;
      const bossDef: ZombieDef = ZOMBIES[bossType];
      const healthMultiplier = level.boss.scaling?.healthMultiplier ?? 1;
      const damageMultiplier = level.boss.scaling?.damageMultiplier ?? 1;
      const effectiveHealth = Math.round(bossDef.health * healthMultiplier);
      const phases = bossDef.bossPhases ?? [];
      const phaseSegments: BossPhaseSegmentAudit[] = [];
      let prevRatio = 1;
      phaseSegments.push({
        phase: 1,
        label: bossDef.bossPhaseLabel ?? '基础阶段',
        startRatio: 1,
        endRatio: phases[0]?.healthRatio ?? 0,
        segmentHealth: Math.round(effectiveHealth * (1 - (phases[0]?.healthRatio ?? 0))),
      });
      prevRatio = phases[0]?.healthRatio ?? 0;
      for (let phaseIndex = 0; phaseIndex < phases.length; phaseIndex += 1) {
        const nextRatio = phases[phaseIndex + 1]?.healthRatio ?? 0;
        phaseSegments.push({
          phase: phaseIndex + 2,
          label: phases[phaseIndex].label,
          startRatio: prevRatio,
          endRatio: nextRatio,
          segmentHealth: Math.round(effectiveHealth * (prevRatio - nextRatio)),
        });
        prevRatio = nextRatio;
      }

      bossPacing = {
        bossType,
        effectiveHealth,
        damageMultiplier,
        phaseSegments,
        estimatedBaseRifleSeconds: Number((effectiveHealth / BASE_RIFLE_BENCHMARK_DPS).toFixed(2)),
        estimatedPartialBuildSeconds: Number((effectiveHealth / PARTIAL_BUILD_BENCHMARK_DPS).toFixed(2)),
        estimatedFullRifleSeconds: Number((effectiveHealth / FULL_RIFLE_BENCHMARK_DPS).toFixed(2)),
      };
    }

    return {
      levelNumber,
      levelId: level.id,
      slotLimit,
      enhancementPoolSize,
      waveEnemyCount,
      fixedStageEnhancements,
      randomEnhancementCap,
      enhancementDropScale,
      medicineDropScale,
      rawExpectedRandomEnhancements: Number(rawExpectedRandomEnhancements.toFixed(2)),
      tunedExpectedRandomEnhancements: Number(tunedExpectedRandomEnhancements.toFixed(2)),
      rawExpectedTotalEnhancements: Number(Math.min(enhancementPoolSize, rawExpectedRandomEnhancements + fixedStageEnhancements).toFixed(2)),
      tunedExpectedTotalEnhancements: Number(Math.min(enhancementPoolSize, tunedExpectedRandomEnhancements + fixedStageEnhancements).toFixed(2)),
      rawExpectedMedicineDrops: Number(rawExpectedMedicineDrops.toFixed(2)),
      tunedExpectedMedicineDrops: Number(tunedExpectedMedicineDrops.toFixed(2)),
      bossPacing,
    };
  });
}
