import { describe, expect, it, vi } from 'vitest';
import {
  createDebriefLayout,
  formatAmmoEconomy,
  formatBossEncounterDetail,
} from '../src/ui/debrief';
import { createActionButton } from '../src/ui/components';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/ui/components', () => ({ createActionButton: vi.fn() }));

interface DisplayStub {
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  setOrigin: (horizontal: number, vertical?: number) => DisplayStub;
  setStrokeStyle: () => DisplayStub;
  setAlpha: () => DisplayStub;
  setRotation: () => DisplayStub;
  setScale: (scale: number) => DisplayStub;
}

function createDisplay(x: number, y: number, text = '', fontSize = '13px'): DisplayStub {
  const size = Number.parseInt(fontSize, 10);
  const display: DisplayStub = {
    x, y, text, width: text.length * size, height: size + 2,
    originX: 0, originY: 0, scaleX: 1, scaleY: 1,
    setOrigin: (horizontal, vertical = horizontal) => { display.originX = horizontal; display.originY = vertical; return display; },
    setStrokeStyle: () => display,
    setAlpha: () => display,
    setRotation: () => display,
    setScale: (scale) => { display.scaleX = scale; display.scaleY = scale; return display; },
  };
  return display;
}

function render(buttonCount: number, hint: string) {
  vi.mocked(createActionButton).mockClear();
  const texts: DisplayStub[] = [];
  const scene = {
    add: {
      text: (x: number, y: number, text: string, style: { fontSize: string }) => {
        const display = createDisplay(x, y, text, style.fontSize);
        texts.push(display);
        return display;
      },
      rectangle: (x: number, y: number) => createDisplay(x, y),
      graphics: () => ({ lineStyle: vi.fn(), lineBetween: vi.fn() }),
    },
  } as unknown as Parameters<typeof createDebriefLayout>[0];
  createDebriefLayout(scene, {
    accent: 0xfbc02d, eyebrow: 'FRENZY', title: '狂潮突破', meta: '霰弹冲阵', watermark: 'FRENZY',
    cards: [], footerRows: [], hint,
    buttons: ['同预设再来一局', '更换预设', '返回主页'].slice(0, buttonCount).map((label, index) => ({ label, primary: index === 0, onSelect: vi.fn() })),
  });
  return { hint: texts.find(display => display.text === hint)!, buttons: vi.mocked(createActionButton).mock.calls.map(call => call[1]) };
}

describe('结算页提示独立占行', () => {
  it.each([1, 2, 3])('%i个按钮时提示不压住按钮且不越出720高画布', (count) => {
    const { hint, buttons } = render(count, '更换猎杀顺序，尝试用上一枚核心的奖励攻下下一个目标。');
    const top = hint.y - hint.height * hint.scaleY * hint.originY;
    expect(top).toBeGreaterThanOrEqual(Math.max(...buttons.map(button => button.y + button.height / 2)) + 12);
    expect(top + hint.height * hint.scaleY).toBeLessThanOrEqual(720 - 24);
    expect(buttons.every(button => button.y === 616 && button.width === 300 && button.height === 56)).toBe(true);
  });

  it('超长提示沿用公共缩放，不侵入左右内容边距', () => {
    const { hint } = render(3, '三核心召唤首领，击杀立即通关；更换猎杀顺序，尝试用上一枚核心的奖励攻下下一个目标。'.repeat(4));
    const width = hint.width * hint.scaleX;
    const left = hint.x - width * hint.originX;
    expect(left).toBeGreaterThanOrEqual(64);
    expect(left + width).toBeLessThanOrEqual(1280 - 64);
  });
});

describe('结算战报 Boss 计时与能量弹种汇总', () => {
  it('formatBossEncounterDetail 准确输出总时长与三阶段耗时，未遇 Boss 时返回 undefined', () => {
    expect(formatBossEncounterDetail(null)).toBeUndefined();
    expect(formatBossEncounterDetail({
      bossType: 'matriarch_boss',
      spawnedAtMs: 100_000,
      defeatedAtMs: 133_200,
      phaseTransitions: [
        { phase: 2, label: '母巢苏醒', atMs: 112_500 },
        { phase: 3, label: '母巢产卵', atMs: 124_000 },
      ],
      phaseDurationsMs: [12_500, 11_500, 9_200],
      totalDurationMs: 33_200,
    })).toBe('33.2s · P1 12.5s / P2 11.5s / P3 9.2s');

    expect(formatBossEncounterDetail({
      bossType: 'hunter_boss',
      spawnedAtMs: 50_000,
      defeatedAtMs: null,
      phaseTransitions: [{ phase: 2, label: '猎杀狂热', atMs: 62_000 }],
      phaseDurationsMs: [12_000],
      totalDurationMs: null,
    })).toBe('已达 P1 12.0s');
  });

  it('formatAmmoEconomy 包含能量弹种并保持既有指标汇总', () => {
    const text = formatAmmoEconomy({
      ammoAmountsByType: { light: 10, heavy: 20, shell: 8, explosive: 2, belt: 60, fuel: 40, energy: 24 },
      weaponEmptyEvents: { rifle: 1, tesla: 2 },
      ammoPityTriggers: 1,
      finiteWeaponsUnavailableMs: 1500,
    });
    expect(text).toContain('能 24');
    expect(text).toContain('保底 1');
    expect(text).toContain('空弹 3');
    expect(text).toContain('全空 1.5s');
  });
});
