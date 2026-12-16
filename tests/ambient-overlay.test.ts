import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { AmbientOverlay, resolveAmbientPreset } from '../src/systems/map/AmbientOverlay';

let flashSetting: 'full' | 'reduced' | 'off' = 'full';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../src/systems/SaveManager', () => ({
  SAVE_KEYS: { accessibilitySettings: 'accessibilitySettings' },
  DEFAULT_ACCESSIBILITY_SETTINGS: { flash: 'full' },
  SaveManager: {
    load: () => ({ flash: flashSetting }),
  },
}));

function createGraphicsStub() {
  const g = {
    visible: true,
    destroyed: false,
    setDepth: vi.fn(() => g),
    setVisible: vi.fn((value: boolean) => { g.visible = value; return g; }),
    clear: vi.fn(() => g),
    lineStyle: vi.fn(() => g),
    lineBetween: vi.fn(() => g),
    fillStyle: vi.fn(() => g),
    fillCircle: vi.fn(() => g),
    destroy: vi.fn(() => { g.destroyed = true; }),
  };
  return g;
}

describe('Phase M4：轻量动态氛围层与无障碍联动', () => {
  it('按主题与气候分配正确动态微粒，粒子上限严格不超过 24', () => {
    expect(resolveAmbientPreset('level_9', 'dusk').kind).toBe('embers');
    expect(resolveAmbientPreset('level_10', 'dusk').kind).toBe('spores');
    expect(resolveAmbientPreset('hive_cathedral', 'crisis').kind).toBe('spores');
    expect(resolveAmbientPreset('level_4', 'dusk').kind).toBe('rain');
    expect(resolveAmbientPreset('level_3', 'night_alert').kind).toBe('rain');
    expect(resolveAmbientPreset('level_8', 'dusk').kind).toBe('dust');

    for (const [id, mood] of [
      ['level_1', 'dusk'],
      ['level_4', 'night_alert'],
      ['level_9', 'crisis'],
      ['hive_cathedral', 'crisis'],
    ] as const) {
      expect(resolveAmbientPreset(id, mood).count).toBeLessThanOrEqual(24);
    }
  });

  it('无障碍 flash=off 时静默隐藏零绘制，切回 full 后正常推进并支持销毁', () => {
    const graphics = createGraphicsStub();
    const scene = { add: { graphics: () => graphics } } as unknown as Phaser.Scene;
    flashSetting = 'full';

    const overlay = new AmbientOverlay(scene, 'level_9', 'dusk');
    overlay.update(16, 1000);
    expect(graphics.fillCircle).toHaveBeenCalled();

    // 切到 off 并越过 400ms 缓存窗口后自动隐藏
    flashSetting = 'off';
    graphics.fillCircle.mockClear();
    overlay.update(16, 1500);
    expect(graphics.visible).toBe(false);
    expect(graphics.fillCircle).not.toHaveBeenCalled();

    // 切回 full 并切换主题为雨夜
    flashSetting = 'full';
    overlay.setTheme('level_4', 'dusk');
    overlay.update(16, 2000);
    expect(graphics.visible).toBe(true);
    expect(graphics.lineBetween).toHaveBeenCalled();

    overlay.destroy();
    expect(graphics.destroyed).toBe(true);
  });
});
