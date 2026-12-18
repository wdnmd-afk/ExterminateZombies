import { describe, expect, it } from 'vitest';
import { createEndlessWave } from '../src/config/endless';
import { LEVELS } from '../src/config/levels';
import {
  canOpenPendingEndlessCheckpoint,
  shouldOfferEndlessCheckpoint,
} from '../src/systems/EndlessCheckpointRules';

describe('长计划 L3：无尽模式章节通关检查点规则', () => {
  it('仅无尽模式每 10 波章节 Boss 波触发检查点，普通波与固定关卡不触发', () => {
    const endlessWave9 = createEndlessWave(9);
    const endlessWave10 = createEndlessWave(10);
    const endlessWave20 = createEndlessWave(20);

    expect(shouldOfferEndlessCheckpoint('endless', endlessWave9)).toBe(false);
    expect(shouldOfferEndlessCheckpoint('endless', endlessWave10)).toBe(true);
    expect(shouldOfferEndlessCheckpoint('endless', endlessWave20)).toBe(true);
    expect(shouldOfferEndlessCheckpoint('level', endlessWave10)).toBe(false);
    expect(shouldOfferEndlessCheckpoint('level', LEVELS[1].waves[2])).toBe(false);
    expect(shouldOfferEndlessCheckpoint('frenzy', endlessWave10)).toBe(false);
    expect(shouldOfferEndlessCheckpoint('corridor', endlessWave10)).toBe(false);
  });

  it('必须等排队强化包清空且无其他暂停态时才允许弹出检查点，避免重复领奖或暂停冲突', () => {
    expect(canOpenPendingEndlessCheckpoint({
      mode: 'endless',
      pendingChapter: 1,
      pendingEnhancementPacks: 0,
      pauseReason: null,
      gameEnded: false,
    })).toBe(true);

    // 仍有排队强化包未选完时不能提前弹出
    expect(canOpenPendingEndlessCheckpoint({
      mode: 'endless',
      pendingChapter: 1,
      pendingEnhancementPacks: 1,
      pauseReason: null,
      gameEnded: false,
    })).toBe(false);

    // 抽卡界面仍在显示或战局已结束时不能弹出
    expect(canOpenPendingEndlessCheckpoint({
      mode: 'endless',
      pendingChapter: 1,
      pendingEnhancementPacks: 0,
      pauseReason: 'cardSelection',
      gameEnded: false,
    })).toBe(false);

    expect(canOpenPendingEndlessCheckpoint({
      mode: 'endless',
      pendingChapter: 1,
      pendingEnhancementPacks: 0,
      pauseReason: null,
      gameEnded: true,
    })).toBe(false);
  });
});
