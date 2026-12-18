import type { WaveDef } from '../config/types';
import type { GameMode } from './GameState';

export interface EndlessCheckpointStatus {
  chapter: number;
  waveNumber: number;
  score: number;
  kills: number;
  enhancements: number;
}

/**
 * 仅在无尽模式完成章节 Boss 波（每 10 波收束）时触发章间检查点。
 * 固定关卡、狂潮与通道模式严格隔离，不触发此逻辑。
 */
export function shouldOfferEndlessCheckpoint(mode: GameMode, wave: WaveDef): boolean {
  return mode === 'endless' && wave.endless?.kind === 'boss';
}

/**
 * 判断是否可以弹出挂起的章间检查点：
 * 必须等当前抽卡与全部排队强化包都已处理完、战局未结束且未处于其它暂停态，
 * 避免在领奖中途弹出造成重复领奖或暂停链死锁。
 */
export function canOpenPendingEndlessCheckpoint(input: {
  mode: GameMode;
  pendingChapter: number | null;
  pendingEnhancementPacks: number;
  pauseReason: string | null;
  gameEnded: boolean;
}): boolean {
  return input.mode === 'endless'
    && input.pendingChapter !== null
    && input.pendingEnhancementPacks <= 0
    && input.pauseReason === null
    && !input.gameEnded;
}
