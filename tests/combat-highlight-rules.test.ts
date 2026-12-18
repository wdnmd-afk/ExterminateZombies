import { describe, expect, it } from 'vitest';
import {
  CLUTCH_COOLDOWN_MS,
  CombatHighlightTracker,
  TACTICAL_COMBO_COOLDOWN_MS,
} from '../src/systems/CombatHighlightRules';

describe('长计划 L5：濒死反杀（CLUTCH!）与跨来源战术连携（COMBO!）', () => {
  it('血量 <= 20% 连续反杀 5 只触发 CLUTCH! +200 分，回血后清零计数且遵守 8s 冷却', () => {
    const tracker = new CombatHighlightTracker();
    for (let i = 0; i < 4; i += 1) {
      expect(tracker.recordKill(1000 + i * 200, 'direct', 0.15)).toEqual([]);
    }
    const triggered = tracker.recordKill(1800, 'direct', 0.15);
    expect(triggered).toEqual([
      { kind: 'clutch', label: 'CLUTCH! 绝境反杀 +200', bonusScore: 200, color: 0xff5b45 },
    ]);

    // 冷却期内再杀 5 只不刷屏
    for (let i = 0; i < 5; i += 1) {
      expect(tracker.recordKill(3000 + i * 100, 'direct', 0.1)).toEqual([]);
    }

    // 血量恢复到安全线以上重置计数
    expect(tracker.recordKill(12000, 'direct', 0.6)).toEqual([]);
    expect(tracker.recordKill(12200, 'direct', 0.15)).toEqual([]);

    // 过冷却后再满 5 杀可再次触发
    const t = 1800 + CLUTCH_COOLDOWN_MS + 3000;
    for (let i = 0; i < 4; i += 1) {
      tracker.recordKill(t + i * 100, 'direct', 0.15);
    }
    expect(tracker.recordKill(t + 500, 'direct', 0.15)[0]?.kind).toBe('clutch');
  });

  it('4 秒窗口内凑齐 3 种不同战术击杀来源触发 TACTICAL COMBO! +150 分，冷却期不重复触发', () => {
    const tracker = new CombatHighlightTracker();
    expect(tracker.recordKill(1000, 'headshot', 0.9)).toEqual([]);
    expect(tracker.recordKill(1600, 'pierce', 0.9)).toEqual([]);
    // 相同来源重复击杀不凑数
    expect(tracker.recordKill(2000, 'pierce', 0.9)).toEqual([]);
    const combo = tracker.recordKill(2400, 'explosion', 0.9);
    expect(combo).toEqual([
      { kind: 'tactical_combo', label: 'TACTICAL COMBO! +150', bonusScore: 150, color: 0xffd964 },
    ]);

    // 冷却期内再次凑齐三种来源不刷屏
    tracker.recordKill(3000, 'headshot', 0.9);
    tracker.recordKill(3200, 'execute', 0.9);
    expect(tracker.recordKill(3400, 'explosion', 0.9)).toEqual([]);

    // 平移暂停 5 秒后越过冷却即可再触发
    tracker.shiftTimers(5000);
    const next = 2400 + 5000 + TACTICAL_COMBO_COOLDOWN_MS + 100;
    tracker.recordKill(next, 'headshot', 0.9);
    tracker.recordKill(next + 500, 'execute', 0.9);
    expect(tracker.recordKill(next + 900, 'pierce', 0.9)[0]?.kind).toBe('tactical_combo');
  });
});
