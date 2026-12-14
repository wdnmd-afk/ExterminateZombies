import type { AmmoType } from '../config/types';
import type { WeaponId } from '../config/weapons';
import type { GameMode } from './GameState';
import type { CharacterId } from '../config/characters';
import type { EndlessWaveMeta } from '../config/types';

export type PlayerDamageSource = 'melee' | 'projectile' | 'enemyBlast' | 'fire' | 'environment';

export interface PlayerDamageEvent {
  at: number;
  wave: number;
  source: PlayerDamageSource;
  incomingAmount: number;
  amount: number;
  healthBefore: number;
  healthAfter: number;
  x: number;
  y: number;
}

export interface BossPhaseTransitionMark {
  phase: number;
  label: string;
  /** 触发阶段切换时不含暂停的战斗累计毫秒数（`state.stats.elapsedMs`）。 */
  atMs: number;
}

export interface BossEncounterTimingSnapshot {
  bossType: string;
  spawnedAtMs: number;
  defeatedAtMs: number | null;
  phaseTransitions: BossPhaseTransitionMark[];
  /** 各阶段持续毫秒数（第 1 阶段 → 第 2 阶段 → ... → 击杀），用于精确评估 Boss 阶段时长。 */
  phaseDurationsMs: number[];
  totalDurationMs: number | null;
}

export interface CampaignBalanceDiagnostics {
  levelId: string | null;
  randomEnhancementDropsGranted: number;
  randomEnhancementCap: number | null;
  enhancementDropScale: number;
  medicineDropScale: number;
  medicinePityTriggers: number;
  /** 上/右/下/左四条边的战役普通/精英怪进场次数分布。 */
  spawnSideCounts: [number, number, number, number];
}

export interface CombatDiagnosticsSnapshot {
  capturedAt: number;
  mode: GameMode;
  waveNumber: number;
  gameEnded: boolean;
  pauseReason: string | null;
  player: {
    characterId: CharacterId;
    health: number;
    maxHealth: number;
    x: number;
    y: number;
    currentWeaponId: WeaponId;
    ownedWeapons: WeaponId[];
    ammoInMag: number;
    ammoReserve: Record<AmmoType, number>;
  };
  wave: {
    waveIndex: number;
    segmentIndex: number;
    segmentCount: number;
    concurrentCap: number | null;
    pendingInSegment: number;
    state: string;
    endless: EndlessWaveMeta | null;
  };
  overdrive: {
    multiplier: number;
    remaining: number;
    milestone: number;
    label: string;
  } | null;
  objects: {
    zombies: number;
    bullets: number;
    enemyProjectiles: number;
    props: number;
    damageNumbers: number;
    corpses: number;
    lingerZones: number;
    enemyBlasts: number;
  };
  activeEnemies: Record<string, number>;
  damageEvents: PlayerDamageEvent[];
  /** 最近一次 Boss 战的精确刷出、阶段切换与击杀计时（可选，兼容既有快照消费者）。 */
  bossEncounter?: BossEncounterTimingSnapshot | null;
  /** 战役模式的经济节流与多侧进场分布诊断（非战役模式为 null）。 */
  campaignBalance?: CampaignBalanceDiagnostics | null;
}

export type CombatDiagnosticsInput = Omit<CombatDiagnosticsSnapshot, 'damageEvents'>;

/** 固定容量环形记录，避免长流程诊断自身造成持续内存增长。 */
export class DamageEventBuffer {
  private readonly entries: Array<PlayerDamageEvent | undefined>;
  private nextIndex = 0;
  private size = 0;

  constructor(private readonly capacity = 64) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('DamageEventBuffer capacity must be a positive integer');
    }
    this.entries = new Array<PlayerDamageEvent | undefined>(capacity);
  }

  push(event: PlayerDamageEvent): void {
    this.entries[this.nextIndex] = { ...event };
    this.nextIndex = (this.nextIndex + 1) % this.capacity;
    this.size = Math.min(this.size + 1, this.capacity);
  }

  snapshot(): PlayerDamageEvent[] {
    const firstIndex = this.size === this.capacity ? this.nextIndex : 0;
    return Array.from({ length: this.size }, (_, offset) => {
      const event = this.entries[(firstIndex + offset) % this.capacity];
      if (!event) throw new Error('DamageEventBuffer contains an empty slot');
      return { ...event };
    });
  }

  clear(): void {
    this.entries.fill(undefined);
    this.nextIndex = 0;
    this.size = 0;
  }
}

/**
 * 精确记录最近一次 Boss 战的刷出、阶段切换与击杀时间点（全部使用不含暂停的战斗计时）。
 * 替代外部轮询采样估算，用于客观核对各阶段存活时长。
 */
export class BossEncounterTracker {
  private bossType: string | null = null;
  private spawnedAtMs = 0;
  private defeatedAtMs: number | null = null;
  private transitions: BossPhaseTransitionMark[] = [];

  reset(): void {
    this.bossType = null;
    this.spawnedAtMs = 0;
    this.defeatedAtMs = null;
    this.transitions = [];
  }

  recordSpawn(bossType: string, elapsedMs: number): void {
    this.bossType = bossType;
    this.spawnedAtMs = Math.max(0, elapsedMs);
    this.defeatedAtMs = null;
    this.transitions = [];
  }

  recordPhaseTransition(phase: number, label: string, elapsedMs: number): void {
    if (!this.bossType) return;
    if (this.transitions.some((entry) => entry.phase === phase)) return;
    this.transitions.push({
      phase,
      label,
      atMs: Math.max(this.spawnedAtMs, elapsedMs),
    });
  }

  recordDefeat(elapsedMs: number): void {
    if (!this.bossType || this.defeatedAtMs !== null) return;
    this.defeatedAtMs = Math.max(this.spawnedAtMs, elapsedMs);
  }

  snapshot(): BossEncounterTimingSnapshot | null {
    if (!this.bossType) return null;
    const phaseDurationsMs: number[] = [];
    let cursor = this.spawnedAtMs;
    for (const mark of this.transitions) {
      phaseDurationsMs.push(Math.max(0, Math.round(mark.atMs - cursor)));
      cursor = mark.atMs;
    }
    if (this.defeatedAtMs !== null) {
      phaseDurationsMs.push(Math.max(0, Math.round(this.defeatedAtMs - cursor)));
    }
    return {
      bossType: this.bossType,
      spawnedAtMs: Math.round(this.spawnedAtMs),
      defeatedAtMs: this.defeatedAtMs === null ? null : Math.round(this.defeatedAtMs),
      phaseTransitions: this.transitions.map((mark) => ({ ...mark, atMs: Math.round(mark.atMs) })),
      phaseDurationsMs,
      totalDurationMs: this.defeatedAtMs === null
        ? null
        : Math.max(0, Math.round(this.defeatedAtMs - this.spawnedAtMs)),
    };
  }
}

/** 生成与运行时对象脱钩的诊断快照，供 CDP 安全地跨帧保存。 */
export function createCombatDiagnostics(
  buffer: DamageEventBuffer,
  input: CombatDiagnosticsInput,
): CombatDiagnosticsSnapshot {
  return cloneCombatDiagnostics({
    ...input,
    damageEvents: buffer.snapshot(),
  });
}

/** 返回深复制，避免外部探针修改场景保留的终局证据。 */
export function cloneCombatDiagnostics(snapshot: CombatDiagnosticsSnapshot): CombatDiagnosticsSnapshot {
  return {
    ...snapshot,
    player: {
      ...snapshot.player,
      ownedWeapons: [...snapshot.player.ownedWeapons],
      ammoReserve: { ...snapshot.player.ammoReserve },
    },
    wave: {
      ...snapshot.wave,
      endless: snapshot.wave.endless ? { ...snapshot.wave.endless } : null,
    },
    overdrive: snapshot.overdrive ? { ...snapshot.overdrive } : null,
    objects: { ...snapshot.objects },
    activeEnemies: { ...snapshot.activeEnemies },
    damageEvents: snapshot.damageEvents.map((event) => ({ ...event })),
    ...(snapshot.bossEncounter !== undefined
      ? {
          bossEncounter: snapshot.bossEncounter
            ? {
                ...snapshot.bossEncounter,
                phaseTransitions: snapshot.bossEncounter.phaseTransitions.map((mark) => ({ ...mark })),
                phaseDurationsMs: [...snapshot.bossEncounter.phaseDurationsMs],
              }
            : null,
        }
      : {}),
    ...(snapshot.campaignBalance !== undefined
      ? {
          campaignBalance: snapshot.campaignBalance
            ? {
                ...snapshot.campaignBalance,
                spawnSideCounts: [...snapshot.campaignBalance.spawnSideCounts] as [number, number, number, number],
              }
            : null,
        }
      : {}),
  };
}
