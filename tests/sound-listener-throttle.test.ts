import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { SoundManager } from '../src/systems/SoundManager';

vi.mock('phaser', () => ({
  default: {
    Sound: {
      Events: { UNLOCKED: 'unlocked' },
    },
  },
}));

vi.mock('../src/systems/SaveManager', () => ({
  SAVE_KEYS: { audioSettings: 'audioSettings' },
  DEFAULT_AUDIO_SETTINGS: { enabled: true, musicVolume: 0.4, effectsVolume: 0.8 },
  SaveManager: {
    load: () => ({ enabled: true, musicVolume: 0.4, effectsVolume: 0.8 }),
    save: vi.fn(),
  },
}));

describe('SoundManager 监听坐标静止短路', () => {
  it('玩家未移动（位移 < 1px）时不重复写入 Web Audio 监听坐标，移动或强制刷新时立即更新', () => {
    const setListenerPosition = vi.fn();
    const manager = {
      locked: false,
      pauseOnBlur: false,
      on: vi.fn(),
      off: vi.fn(),
      setListenerPosition,
      game: { cache: { audio: { exists: () => false } } },
    } as unknown as Phaser.Sound.BaseSoundManager;

    SoundManager.initialize(manager);
    setListenerPosition.mockClear();

    SoundManager.setListenerPosition(300, 200);
    SoundManager.setListenerPosition(300.4, 200.3);
    expect(setListenerPosition).toHaveBeenCalledTimes(1);

    SoundManager.setListenerPosition(305, 200);
    expect(setListenerPosition).toHaveBeenCalledTimes(2);

    SoundManager.setListenerPosition(305, 200, true);
    expect(setListenerPosition).toHaveBeenCalledTimes(3);
  });
});
