import { describe, expect, it, vi } from 'vitest';
import { syncFittedText, syncText, syncTextColor } from '../src/ui/textSync';

function createFakeText(initial = '') {
  const target = {
    text: initial,
    width: initial.length * 12,
    scaleX: 1,
    setText: vi.fn((value: string) => {
      target.text = value;
      target.width = value.length * 12;
      return target;
    }),
    setColor: vi.fn((_color: string) => target),
    setScale: vi.fn((x: number) => {
      target.scaleX = x;
      return target;
    }),
  };
  return target;
}

describe('HUD 文本脏检查同步工具', () => {
  it('syncTextColor 仅在颜色实际变化时调用 setColor', () => {
    const target = createFakeText('30/30');
    expect(syncTextColor(target, '#f4eedd')).toBe(true);
    expect(syncTextColor(target, '#f4eedd')).toBe(false);
    expect(syncTextColor(target, '#ff7668')).toBe(true);
    expect(target.setColor).toHaveBeenCalledTimes(2);
  });

  it('syncText 相同文本与颜色下零重绘，任一变化立即同步', () => {
    const target = createFakeText('就绪');
    expect(syncText(target, '就绪', '#65c694')).toBe(false);
    expect(target.setText).not.toHaveBeenCalled();
    expect(target.setColor).toHaveBeenCalledTimes(1);

    expect(syncText(target, '就绪', '#65c694')).toBe(false);
    expect(target.setText).not.toHaveBeenCalled();
    expect(target.setColor).toHaveBeenCalledTimes(1);

    expect(syncText(target, '冷却 3.0s', '#8d9298')).toBe(true);
    expect(target.setText).toHaveBeenCalledTimes(1);
    expect(target.setColor).toHaveBeenCalledTimes(2);
  });

  it('syncFittedText 在文本与最大宽度均未变化时跳过 fitTextWidth，宽窄变化时自动重算', () => {
    const target = createFakeText('');
    expect(syncFittedText(target, 'GAU-8 GATLING', 100, '#f4eedd')).toBe(true);
    expect(target.setText).toHaveBeenCalledTimes(1);
    expect(target.setColor).toHaveBeenCalledTimes(1);
    expect(target.setScale).toHaveBeenCalledTimes(1);
    expect(target.scaleX).toBeLessThan(1);

    // 同一文案与宽度再次同步：全部短路
    expect(syncFittedText(target, 'GAU-8 GATLING', 100, '#f4eedd')).toBe(false);
    expect(target.setText).toHaveBeenCalledTimes(1);
    expect(target.setColor).toHaveBeenCalledTimes(1);
    expect(target.setScale).toHaveBeenCalledTimes(1);

    // 视口变宽后 maxWidth 改变：仅重算缩放，不重写文本和颜色
    expect(syncFittedText(target, 'GAU-8 GATLING', 300, '#f4eedd')).toBe(true);
    expect(target.setText).toHaveBeenCalledTimes(1);
    expect(target.setColor).toHaveBeenCalledTimes(1);
    expect(target.setScale).toHaveBeenCalledTimes(2);
    expect(target.scaleX).toBe(1);
  });
});
