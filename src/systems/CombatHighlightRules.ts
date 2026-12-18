import type { KillSource } from './KillStreakRules';

export interface CombatHighlightEvent {
  kind: 'clutch' | 'tactical_combo';
  label: string;
  bonusScore: number;
  color: number;
}

/** 濒死反杀门槛：血量 <= 20% 期间累计反杀 5 只感染体。 */
export const CLUTCH_HEALTH_RATIO = 0.2;
export const CLUTCH_KILL_THRESHOLD = 5;
export const CLUTCH_COOLDOWN_MS = 8000;

/** 跨来源战术连携：4 秒窗口内凑齐至少 3 种不同战术击杀来源（爆头/穿透/爆炸/处决）。 */
export const TACTICAL_COMBO_WINDOW_MS = 4000;
export const TACTICAL_COMBO_DISTINCT_SOURCES = 3;
export const TACTICAL_COMBO_COOLDOWN_MS = 6000;

const TACTICAL_SOURCES = new Set<KillSource>(['headshot', 'pierce', 'explosion', 'execute']);

/**
 * 战斗高光追踪器（纯逻辑，零 Phaser 依赖）：
 * 1. `CLUTCH!`：血量 <= 20% 连续反杀 5 只，奖励高风险拉扯；
 * 2. `TACTICAL COMBO!`：4 秒内通过 3 种不同战术来源完成击杀，奖励切枪与环境利用。
 */
export class CombatHighlightTracker {
  private clutchKills = 0;
  private lastClutchAt = -Infinity;
  private comboWindowStartedAt = -Infinity;
  private readonly comboSources = new Set<KillSource>();
  private lastComboAt = -Infinity;

  reset(): void {
    this.clutchKills = 0;
    this.lastClutchAt = -Infinity;
    this.comboWindowStartedAt = -Infinity;
    this.comboSources.clear();
    this.lastComboAt = -Infinity;
  }

  shiftTimers(offset: number): void {
    this.lastClutchAt += offset;
    this.comboWindowStartedAt += offset;
    this.lastComboAt += offset;
  }

  recordKill(now: number, source: KillSource, healthRatio: number): CombatHighlightEvent[] {
    const events: CombatHighlightEvent[] = [];

    // 1. 濒死反杀追踪
    if (healthRatio > 0 && healthRatio <= CLUTCH_HEALTH_RATIO) {
      this.clutchKills += 1;
      if (this.clutchKills >= CLUTCH_KILL_THRESHOLD && now - this.lastClutchAt >= CLUTCH_COOLDOWN_MS) {
        this.clutchKills = 0;
        this.lastClutchAt = now;
        events.push({
          kind: 'clutch',
          label: 'CLUTCH! 绝境反杀 +200',
          bonusScore: 200,
          color: 0xff5b45,
        });
      }
    } else {
      this.clutchKills = 0;
    }

    // 2. 跨来源战术连携追踪
    if (TACTICAL_SOURCES.has(source)) {
      if (now - this.comboWindowStartedAt > TACTICAL_COMBO_WINDOW_MS) {
        this.comboWindowStartedAt = now;
        this.comboSources.clear();
      }
      this.comboSources.add(source);
      if (
        this.comboSources.size >= TACTICAL_COMBO_DISTINCT_SOURCES
        && now - this.lastComboAt >= TACTICAL_COMBO_COOLDOWN_MS
      ) {
        this.comboSources.clear();
        this.comboWindowStartedAt = -Infinity;
        this.lastComboAt = now;
        events.push({
          kind: 'tactical_combo',
          label: 'TACTICAL COMBO! +150',
          bonusScore: 150,
          color: 0xffd964,
        });
      }
    }

    return events;
  }
}
