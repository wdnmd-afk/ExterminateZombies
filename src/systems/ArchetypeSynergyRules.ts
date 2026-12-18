import {
  ENHANCEMENT_ARCHETYPES,
  countActiveInArchetype,
  getArchetypeDef,
  type EnhancementArchetypeId,
} from '../config/enhancementArchetypes';
import type { KillSource } from './KillStreakRules';

export type ArchetypeSynergyTier = 'formed' | 'mastered';

export interface ArchetypeSynergyStatus {
  id: EnhancementArchetypeId;
  label: string;
  playstyle: string;
  accent: number;
  count: number;
  tier: ArchetypeSynergyTier;
  tierLabel: '成形' | '精通';
}

export interface MultiKillBurstEvent {
  kills: number;
  source: KillSource;
  label: string;
  color: number;
}

/** 瞬时多杀窗口时长（毫秒）：350ms 内连杀 >= 4 只判定为一次空间清场爆发。 */
export const MULTIKILL_BURST_WINDOW_MS = 350;
export const MULTIKILL_BURST_THRESHOLD = 4;
/** 防止高密度爆炸/穿透连续刷屏的播报冷却（毫秒）。 */
export const MULTIKILL_BURST_COOLDOWN_MS = 2500;

/**
 * 解析玩家当前已激活强化中所有达到成形（>=2）或精通（>=3）的流派，
 * 按层数降序、同层按配置顺序稳定排列。
 */
export function resolveActiveArchetypeSynergies(
  activeEnhancements: ReadonlySet<string> | readonly string[],
): ArchetypeSynergyStatus[] {
  const set = activeEnhancements instanceof Set
    ? activeEnhancements
    : new Set(activeEnhancements);

  const list: ArchetypeSynergyStatus[] = [];
  for (const def of ENHANCEMENT_ARCHETYPES) {
    const count = countActiveInArchetype(def.id, set);
    if (count < 2) continue;
    const tier: ArchetypeSynergyTier = count >= 3 ? 'mastered' : 'formed';
    list.push({
      id: def.id,
      label: def.label,
      playstyle: def.playstyle,
      accent: def.accent,
      count,
      tier,
      tierLabel: tier === 'mastered' ? '精通' : '成形',
    });
  }

  return list.sort((a, b) => b.count - a.count);
}

/** 返回本局最突出的主导流派（无成形流派返回 null）。 */
export function resolveDominantArchetype(
  activeEnhancements: ReadonlySet<string> | readonly string[],
): ArchetypeSynergyStatus | null {
  return resolveActiveArchetypeSynergies(activeEnhancements)[0] ?? null;
}

/**
 * 检测新加入一张强化卡后是否恰好跨过某流派的成形（1→2）或精通（2→3）门槛。
 * 仅在刚跨过门槛时返回，避免重复播报。
 */
export function detectUnlockedSynergyTier(
  previousEnhancements: ReadonlySet<string>,
  nextEnhancements: ReadonlySet<string>,
): ArchetypeSynergyStatus | null {
  for (const def of ENHANCEMENT_ARCHETYPES) {
    const before = countActiveInArchetype(def.id, previousEnhancements);
    const after = countActiveInArchetype(def.id, nextEnhancements);
    if (after <= before) continue;
    if (before < 3 && after >= 3) {
      const archetype = getArchetypeDef(def.id);
      return {
        id: archetype.id,
        label: archetype.label,
        playstyle: archetype.playstyle,
        accent: archetype.accent,
        count: after,
        tier: 'mastered',
        tierLabel: '精通',
      };
    }
    if (before < 2 && after >= 2) {
      const archetype = getArchetypeDef(def.id);
      return {
        id: archetype.id,
        label: archetype.label,
        playstyle: archetype.playstyle,
        accent: archetype.accent,
        count: after,
        tier: 'formed',
        tierLabel: '成形',
      };
    }
  }
  return null;
}

/** 为结算页 `已选强化 // AUGMENTS` 卡片生成主导流派细项文案。 */
export function formatBuildArchetypeDetail(
  activeEnhancements: ReadonlySet<string> | readonly string[] | undefined,
): string | undefined {
  if (!activeEnhancements) return undefined;
  const dominant = resolveDominantArchetype(activeEnhancements);
  if (!dominant) return undefined;
  return `${dominant.label} · ${dominant.tierLabel} (${dominant.count})`;
}

/** 构造瞬时多杀清场高光播报。 */
export function buildMultiKillBurstEvent(kills: number, source: KillSource): MultiKillBurstEvent | null {
  if (kills < MULTIKILL_BURST_THRESHOLD) return null;
  if (source === 'explosion') {
    return { kills, source, label: `爆破清场 ×${kills}!`, color: 0xff8a4c };
  }
  if (source === 'pierce') {
    return { kills, source, label: `贯穿清场 ×${kills}!`, color: 0xffab3d };
  }
  if (source === 'execute') {
    return { kills, source, label: `连环处决 ×${kills}!`, color: 0xff5b45 };
  }
  return { kills, source, label: `瞬间清场 ×${kills}!`, color: 0xffd54a };
}

/**
 * 瞬时多杀爆发窗口追踪器：350ms 内连杀达到 4 只且不在冷却期时产出一次清场高光事件，
 * 严控冷却防止高密度战斗刷屏。
 */
export class MultiKillBurstTracker {
  private windowStartedAt = -Infinity;
  private count = 0;
  private dominantSource: KillSource = 'direct';
  private lastAnnouncedAt = -Infinity;

  reset(): void {
    this.windowStartedAt = -Infinity;
    this.count = 0;
    this.dominantSource = 'direct';
    this.lastAnnouncedAt = -Infinity;
  }

  shiftTimers(offset: number): void {
    this.windowStartedAt += offset;
    this.lastAnnouncedAt += offset;
  }

  recordKill(now: number, source: KillSource): MultiKillBurstEvent | null {
    if (now - this.windowStartedAt > MULTIKILL_BURST_WINDOW_MS) {
      this.windowStartedAt = now;
      this.count = 1;
      this.dominantSource = source;
      return null;
    }

    this.count += 1;
    // 爆炸/穿透/处决优先作为本次爆发的主题标签
    if (source === 'explosion' || source === 'pierce' || source === 'execute') {
      this.dominantSource = source;
    }

    if (this.count < MULTIKILL_BURST_THRESHOLD) return null;
    if (now - this.lastAnnouncedAt < MULTIKILL_BURST_COOLDOWN_MS) return null;

    this.lastAnnouncedAt = now;
    const event = buildMultiKillBurstEvent(this.count, this.dominantSource);
    this.count = 0;
    this.windowStartedAt = -Infinity;
    return event;
  }
}
