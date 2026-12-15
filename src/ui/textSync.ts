import { fitTextWidth } from './layout';

export interface SyncableText {
  text: string;
  width: number;
  scaleX: number;
  setText(value: string): unknown;
  setColor(color: string): unknown;
  setScale(x: number, y?: number): unknown;
}

interface TextSyncState {
  color?: string;
  fittedText?: string;
  fittedMaxWidth?: number;
}

const textSyncCache = new WeakMap<SyncableText, TextSyncState>();

function getState(target: SyncableText): TextSyncState {
  let state = textSyncCache.get(target);
  if (!state) {
    state = {};
    textSyncCache.set(target, state);
  }
  return state;
}

/**
 * 脏检查同步 Phaser Text 颜色。
 *
 * Phaser 3 的 `Text.setColor()` 会无条件触发 `updateText()`（2D Canvas 重绘与 WebGL 纹理上传），
 * 即便颜色完全未变；在 60 FPS 的 HUD `update()` 中每帧重复调用会产生每秒上千次无效 GPU 上传。
 */
export function syncTextColor(target: Pick<SyncableText, 'setColor'>, color: string): boolean {
  const key = target as SyncableText;
  const state = getState(key);
  if (state.color === color) return false;
  state.color = color;
  target.setColor(color);
  return true;
}

/**
 * 脏检查同步文本内容与可选颜色；返回文本内容是否发生变化。
 * 当文本与颜色同时变化时，先写文本再改色，避免外部调用方出现冗余双次重绘。
 */
export function syncText(
  target: Pick<SyncableText, 'text' | 'setText' | 'setColor'>,
  value: string,
  color?: string,
): boolean {
  const textChanged = target.text !== value;
  if (textChanged) {
    target.setText(value);
  }
  if (color !== undefined) {
    syncTextColor(target, color);
  }
  return textChanged;
}

/**
 * 脏检查同步文本、可选颜色与宽度自适应缩放。
 * 仅在文本内容或允许最大宽度实际变化时才调用 `fitTextWidth`，避免每帧反复重置 scale 与读取布局。
 */
export function syncFittedText(
  target: SyncableText,
  value: string,
  maxWidth: number,
  color?: string,
): boolean {
  const textChanged = syncText(target, value, color);
  const state = getState(target);
  if (textChanged || state.fittedText !== value || state.fittedMaxWidth !== maxWidth) {
    fitTextWidth(target, maxWidth);
    state.fittedText = value;
    state.fittedMaxWidth = maxWidth;
    return true;
  }
  return false;
}
