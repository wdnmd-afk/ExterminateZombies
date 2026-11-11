import {
  CORRIDOR_ALLY,
  CORRIDOR_ASSAULT,
  CORRIDOR_SUPPORT,
  CORRIDOR_CARDS,
  CORRIDOR_LANE,
  CORRIDOR_MAX_ALLIES,
  CORRIDOR_MAX_BONUS_PROJECTILES,
  CORRIDOR_MAX_DAMAGE_STACKS,
  CORRIDOR_PHASES,
  CORRIDOR_PRESET_IDS,
  CORRIDOR_SURVIVAL_SCORE_PER_SECOND,
  type CorridorCardKind,
  type CorridorPresetId,
} from '../config/corridor';
import { GAME_HEIGHT, GAME_WIDTH } from '../constants';
import type { WeaponDef } from '../config/types';
import { CORRIDOR_AK, CORRIDOR_PROJECTILE_RANGE } from '../config/corridor';
import { CORRIDOR_ALLY_ROLE_LIMIT, CORRIDOR_BOSSES_PER_ROUND, nextCorridorAllyRole, type CorridorAllyRole, type CorridorBuildId } from '../config/corridorBuilds';
import { applyCorridorBuildWeapon } from './CorridorChoiceRules';

/**
 * 通道模式纯规则。与 `FrenzyRules` 同一纪律:不 import Phaser、不碰场景,
 * 全部状态推进可在 node 里穷举测试。
 */

export type CorridorPhase = 'running' | 'checkpoint' | 'breached' | 'dead';

export interface CorridorRun {
  presetId: CorridorPresetId;
  phase: CorridorPhase;
  elapsedMs: number;
  seed: number;
  randomState: number;
  buildId: CorridorBuildId | null;
  buildLevel: number;
  choiceSerial: number;
  activeChoiceId: number | null;
  choicesMade: Array<{ at: number; offerId: string; label: string }>;
  allyRoles: CorridorAllyRole[];
  round: number;
  checkpointPending: boolean;
  assaultUntilMs: number;
  assaultReadyAtMs: number;
  shield: number;
  shieldUntilMs: number;
  shieldAbsorbed: number;
  suppliesCollected: number;
  barragesUsed: number;
  bossesSpawned: number;
  bossesDefeated: number;
  elitesSpawned: number;
  elitesDefeated: number;
  /** 弹道增幅已叠层数(每层 +1 弹)。 */
  bonusProjectiles: number;
  /** 火力强化已叠层数(每层伤害 ×1.25)。 */
  damageStacks: number;
  alliesSummoned: number;
  cardKills: number;
  /** 击破卡片累计得分(独立于击杀分,结算页分开展示)。 */
  cardScore: number;
  recordEligible: boolean;
}

export function createCorridorRun(presetId: CorridorPresetId, seed = 1): CorridorRun {
  return {
    presetId,
    phase: 'running',
    elapsedMs: 0,
    seed: seed >>> 0,
    randomState: seed >>> 0,
    buildId: null,
    buildLevel: 0,
    choiceSerial: 0,
    activeChoiceId: null,
    choicesMade: [],
    allyRoles: [],
    round: 0,
    checkpointPending: false,
    assaultUntilMs: 0,
    assaultReadyAtMs: 0,
    shield: 0,
    shieldUntilMs: 0,
    shieldAbsorbed: 0,
    suppliesCollected: 0,
    barragesUsed: 0,
    bossesSpawned: 0,
    bossesDefeated: 0,
    elitesSpawned: 0,
    elitesDefeated: 0,
    bonusProjectiles: 0,
    damageStacks: 0,
    alliesSummoned: 0,
    cardKills: 0,
    cardScore: 0,
    recordEligible: true,
  };
}

export function isCorridorRunning(run: CorridorRun | null | undefined): boolean {
  return run?.phase === 'running';
}

export function isCorridorAssaultActive(run: CorridorRun | null | undefined): boolean {
  return Boolean(run && isCorridorRunning(run) && run.elapsedMs < (run.assaultUntilMs ?? 0));
}

export function activateCorridorAssault(run: CorridorRun | null | undefined): boolean {
  if (!run || !isCorridorRunning(run) || run.elapsedMs < (run.assaultReadyAtMs ?? 0)) return false;
  run.assaultUntilMs = run.elapsedMs + CORRIDOR_ASSAULT.durationMs;
  run.assaultReadyAtMs = run.elapsedMs + CORRIDOR_ASSAULT.cooldownMs;
  return true;
}

export function getCorridorAssaultStatus(run: CorridorRun) {
  const cooldownRemaining = Math.max(0, (run.assaultReadyAtMs ?? 0) - run.elapsedMs);
  const active = isCorridorAssaultActive(run);
  return {
    name: CORRIDOR_ASSAULT.name,
    description: CORRIDOR_ASSAULT.description,
    ready: isCorridorRunning(run) && cooldownRemaining === 0,
    active,
    cooldownRemaining,
    cooldownProgress: 1 - cooldownRemaining / CORRIDOR_ASSAULT.cooldownMs,
    activeRemaining: active ? run.assaultUntilMs - run.elapsedMs : 0,
    activeDuration: CORRIDOR_ASSAULT.durationMs,
    accentColor: CORRIDOR_ASSAULT.accentColor,
  };
}

export function getCorridorFireRateFactor(run: CorridorRun | null | undefined): number {
  return isCorridorAssaultActive(run) ? CORRIDOR_ASSAULT.fireRateFactor : 1;
}

export function getCorridorCardHealth(kind: CorridorCardKind, run: CorridorRun): number {
  const elapsed = Number.isFinite(run.elapsedMs) ? Math.max(0, run.elapsedMs) : 0;
  const projectiles = Number.isFinite(run.bonusProjectiles) ? Math.max(0, Math.min(CORRIDOR_MAX_BONUS_PROJECTILES, run.bonusProjectiles)) : 0;
  const damageStacks = Number.isFinite(run.damageStacks) ? Math.max(0, Math.min(CORRIDOR_MAX_DAMAGE_STACKS, run.damageStacks)) : 0;
  const timeFactor = Math.min(1.5, 1 + elapsed / 300_000);
  return Math.ceil(CORRIDOR_CARDS[kind].hp * (1 + projectiles * 0.45) * 1.25 ** damageStacks * timeFactor);
}

export function resolveCorridorWeapon(weapon: WeaponDef, run?: CorridorRun): WeaponDef {
  return applyCorridorBuildWeapon({
    ...weapon,
    range: Math.max(weapon.range, CORRIDOR_PROJECTILE_RANGE),
    ...(weapon.id === 'ak47' ? {
      damage: weapon.damage * CORRIDOR_AK.damageFactor,
      fireRate: weapon.fireRate * CORRIDOR_AK.fireRateFactor,
      penetration: Math.min(weapon.penetration, CORRIDOR_AK.penetration),
    } : {}),
  }, run);
}

export function getCorridorBossGoal(run: CorridorRun): number {
  return (run.round + 1) * CORRIDOR_BOSSES_PER_ROUND;
}

export function completeCorridorRound(run: CorridorRun, enemiesRemaining: number): boolean {
  if (!isCorridorRunning(run) || !run.checkpointPending || run.bossesDefeated < getCorridorBossGoal(run) || enemiesRemaining > 0) return false;
  run.phase = 'checkpoint';
  run.activeChoiceId = null;
  return true;
}

export function continueCorridorRound(run: CorridorRun): boolean {
  if (run.phase !== 'checkpoint') return false;
  run.round += 1;
  run.checkpointPending = false;
  run.phase = 'running';
  return true;
}

export function resolveCorridorShotBudget(run: CorridorRun | undefined, magazine: number, baseCost: number) {
  const requested = isCorridorRunning(run) && Number.isFinite(run!.bonusProjectiles) ? Math.max(0, Math.min(CORRIDOR_MAX_BONUS_PROJECTILES, run!.bonusProjectiles)) : 0;
  const extraBursts = Math.max(0, Math.min(requested, Math.floor(magazine - baseCost)));
  return { extraBursts, ammoCost: baseCost + extraBursts };
}

export function resolveCorridorRewardKind(kind: CorridorCardKind, run: CorridorRun, weaponAvailable = true, fallback: 'barrage' | 'supply' = 'barrage'): CorridorCardKind {
  if ((kind === 'ally' && run.alliesSummoned >= CORRIDOR_MAX_ALLIES)
    || (kind === 'projectile' && run.bonusProjectiles >= CORRIDOR_MAX_BONUS_PROJECTILES)
    || (kind === 'damage' && run.damageStacks >= CORRIDOR_MAX_DAMAGE_STACKS)
    || (kind === 'weapon' && !weaponAvailable)) return fallback;
  return kind;
}

export function grantCorridorSupport(run: CorridorRun): boolean {
  if (!isCorridorRunning(run)) return false;
  run.shield = CORRIDOR_SUPPORT.shield;
  run.shieldUntilMs = run.elapsedMs + CORRIDOR_SUPPORT.durationMs;
  run.assaultReadyAtMs = Math.max(run.elapsedMs, run.assaultUntilMs, run.assaultReadyAtMs - CORRIDOR_SUPPORT.cooldownRefundMs);
  run.suppliesCollected += 1;
  return true;
}

export function getCorridorShield(run: CorridorRun | undefined): number {
  return run && isCorridorRunning(run) && run.elapsedMs < run.shieldUntilMs ? Math.max(0, run.shield) : 0;
}

export function absorbCorridorDamage(run: CorridorRun | undefined, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const absorbed = Math.min(getCorridorShield(run), amount);
  if (run && absorbed > 0) {
    run.shield -= absorbed;
    run.shieldAbsorbed += absorbed;
  }
  return amount - absorbed;
}

export function getCorridorAllyTarget(index: number, leader: { x: number; y: number }): { x: number; y: number } {
  const slot = Number.isFinite(index) ? Math.max(0, Math.min(CORRIDOR_MAX_ALLIES - 1, Math.floor(index))) : 0;
  const margin = CORRIDOR_ALLY.edgeMargin;
  const rowDirection = leader.y + CORRIDOR_ALLY.rowSpacing > GAME_HEIGHT - margin ? -1 : 1;
  return {
    x: Math.max(margin, Math.min(GAME_WIDTH - margin, leader.x + (slot % 2 === 0 ? -1 : 1) * CORRIDOR_ALLY.lateralSpacing)),
    y: Math.max(margin, Math.min(GAME_HEIGHT - margin, leader.y + Math.floor(slot / 2) * CORRIDOR_ALLY.rowSpacing * rowDirection)),
  };
}

export function advanceCorridorAlly(position: { x: number; y: number }, target: { x: number; y: number }, deltaMs: number): { x: number; y: number } {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return { ...position };
  const distance = Math.hypot(target.x - position.x, target.y - position.y);
  if (distance === 0) return { ...target };
  const ratio = Math.min(1, CORRIDOR_ALLY.followSpeed * deltaMs / 1000 / distance);
  return { x: position.x + (target.x - position.x) * ratio, y: position.y + (target.y - position.y) * ratio };
}

/** 无上限计时:通道模式是一局多长冲多高的得分制,不设时长封顶。 */
export function advanceCorridor(run: CorridorRun, deltaMs: number): void {
  if (!isCorridorRunning(run) || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
  run.elapsedMs += deltaMs;
}

/** 幂等终态推进。返回 false 表示已是终态或入参不成立。 */
export function finishCorridor(run: CorridorRun, result: 'breached' | 'dead'): boolean {
  if (!isCorridorRunning(run)) return false;
  run.phase = result;
  return true;
}

export function addCorridorBonusProjectile(run: CorridorRun): boolean {
  if (!isCorridorRunning(run) || run.bonusProjectiles >= CORRIDOR_MAX_BONUS_PROJECTILES) return false;
  run.bonusProjectiles += 1;
  return true;
}

export function addCorridorDamageStack(run: CorridorRun): boolean {
  if (!isCorridorRunning(run) || run.damageStacks >= CORRIDOR_MAX_DAMAGE_STACKS) return false;
  run.damageStacks += 1;
  return true;
}

export function addCorridorAlly(run: CorridorRun, selectedRole?: CorridorAllyRole): boolean {
  if (!isCorridorRunning(run) || run.alliesSummoned >= CORRIDOR_MAX_ALLIES) return false;
  const role = selectedRole ?? nextCorridorAllyRole(run.allyRoles);
  if (run.allyRoles.filter(existing => existing === role).length >= CORRIDOR_ALLY_ROLE_LIMIT) return false;
  run.allyRoles.push(role);
  run.alliesSummoned += 1;
  return true;
}

export function addCorridorCardScore(run: CorridorRun, kind: CorridorCardKind): boolean {
  if (!isCorridorRunning(run)) return false;
  run.cardKills += 1;
  run.cardScore += CORRIDOR_CARDS[kind].scoreBonus;
  return true;
}

/**
 * 本帧齐射加成:extraBursts 加入连发循环,damageFactor 乘进伤害倍率。
 * 关卡只剩手枪 Hide 之类边界;伤害因子用幂次叠加,浮点确定性足够。
 */
export function resolveCorridorVolleyBonus(run: CorridorRun | null | undefined): {
  extraBursts: number;
  damageFactor: number;
} {
  if (!run || !isCorridorRunning(run)) return { extraBursts: 0, damageFactor: 1 };
  return {
    extraBursts: run.bonusProjectiles,
    damageFactor: 1.25 ** run.damageStacks * (isCorridorAssaultActive(run) ? CORRIDOR_ASSAULT.damageMultiplier : 1),
  };
}

/** 结算总分加成:存活奖励 = 存活秒 ×2。与击杀分、卡片分相加为最终分。 */
export function getCorridorSurvivalBonus(run: CorridorRun): number {
  return Math.floor(Math.max(0, run.elapsedMs) / 1000) * CORRIDOR_SURVIVAL_SCORE_PER_SECOND;
}

export interface CorridorRecord { score: number; elapsedMs: number }
export type CorridorRecords = Record<string, Partial<Record<CorridorPresetId, CorridorRecord>>>;

export function normalizeCorridorRecords(value: unknown): CorridorRecords {
  const result: CorridorRecords = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [version, entries] of Object.entries(value)) {
    if (!/^lane-v\d+$/.test(version) || !entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
    const records: Partial<Record<CorridorPresetId, CorridorRecord>> = {};
    for (const preset of CORRIDOR_PRESET_IDS) {
      const entry: unknown = (entries as Record<string, unknown>)[preset];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const { score, elapsedMs } = entry as Record<string, unknown>;
      if (typeof score !== 'number' || !Number.isSafeInteger(score) || score < 0) continue;
      if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs < 0) continue;
      records[preset] = { score, elapsedMs };
    }
    result[version] = records;
  }
  return result;
}

/**
 * 通道是得分制:漏怪(突击失败)与阵亡都记成绩,好分不打折。
 * 同分取更短用时(冲分效率)。
 */
export function updateCorridorRecord(
  records: CorridorRecords,
  version: string,
  run: CorridorRun,
  totalScore: number,
): boolean {
  if (!run.recordEligible || !Number.isSafeInteger(totalScore) || totalScore < 0) return false;
  const previous = records[version]?.[run.presetId];
  if (previous && (previous.score > totalScore
    || (previous.score === totalScore && previous.elapsedMs <= run.elapsedMs))) return false;
  records[version] ??= {};
  records[version][run.presetId] = { score: totalScore, elapsedMs: run.elapsedMs };
  return true;
}

/** 结算页/HUD 可读的通道带信息(供文案与测试,in-line 几何断言不动 Phaser)。 */
export function getCorridorLaneSummary(): string {
  return `道具 ${CORRIDOR_LANE.item.centerY} / 主线 ${CORRIDOR_LANE.main.centerY} / 队友 ${CORRIDOR_LANE.ally.centerY}`;
}

/** mm:ss 显示;入参为负或非有限时返零。 */
export function formatCorridorTime(elapsedMs: number): string {
  const seconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export interface CorridorPhaseSummary {
  index: number;
  name: string;
  phase: (typeof CORRIDOR_PHASES)[number];
}

/** 按已推进时间解析当前阶段;时间早于首阶段也归到第 0 阶段。 */
export function resolveCorridorPhase(elapsedMs: number): CorridorPhaseSummary {
  let index = 0;
  for (let cursor = CORRIDOR_PHASES.length - 1; cursor >= 0; cursor -= 1) {
    if (elapsedMs >= CORRIDOR_PHASES[cursor].fromMs) {
      index = cursor;
      break;
    }
  }
  const phase = CORRIDOR_PHASES[index];
  return { index, name: phase.name, phase };
}
