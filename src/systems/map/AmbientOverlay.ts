import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../../constants';
import { accessibilityFactor } from '../FeedbackRules';
import { DEFAULT_ACCESSIBILITY_SETTINGS, SAVE_KEYS, SaveManager } from '../SaveManager';
import { createDeterministicRng } from './MapNoise';
import type { ChapterMood } from './MapThemes';

export type AmbientKind = 'dust' | 'rain' | 'embers' | 'spores';

export interface AmbientPreset {
  kind: AmbientKind;
  color: number;
  count: number;
  alpha: number;
  speedX: number;
  speedY: number;
  sizeMin: number;
  sizeMax: number;
}

interface AmbientParticle {
  x: number;
  y: number;
  size: number;
  speedFactor: number;
  phase: number;
}

const MAX_AMBIENT_PARTICLES = 24;

/**
 * 按主题与章节气候解析动态氛围预设。
 * 所有粒子数严格 <= 24、透明度克制，绝不遮挡战斗目标与红圈预警。
 */
export function resolveAmbientPreset(themeId: string, mood: ChapterMood): AmbientPreset {
  if (themeId === 'level_9') {
    return { kind: 'embers', color: 0xff8c3a, count: 22, alpha: 0.42, speedX: 16, speedY: -34, sizeMin: 1.5, sizeMax: 3 };
  }
  if (themeId === 'level_10' || themeId === 'hive_cathedral') {
    return { kind: 'spores', color: 0xd966c8, count: 22, alpha: 0.36, speedX: 10, speedY: -14, sizeMin: 2, sizeMax: 3.6 };
  }
  if (themeId === 'level_4' || (mood === 'night_alert' && (themeId === 'level_3' || themeId === 'level_7' || themeId === 'highway_overpass' || themeId === 'helipad_roof'))) {
    return { kind: 'rain', color: 0x9fd8ea, count: 24, alpha: 0.24, speedX: -70, speedY: 260, sizeMin: 10, sizeMax: 18 };
  }
  if (themeId === 'level_8' || themeId === 'reactor_vault' || themeId === 'corridor') {
    return { kind: 'dust', color: 0x8fe8ff, count: 16, alpha: 0.24, speedX: 14, speedY: -8, sizeMin: 1.4, sizeMax: 2.6 };
  }
  if (mood === 'crisis') {
    return { kind: 'embers', color: 0xff9a52, count: 18, alpha: 0.32, speedX: 18, speedY: -24, sizeMin: 1.4, sizeMax: 2.6 };
  }
  return { kind: 'dust', color: 0xd8d0be, count: 16, alpha: 0.2, speedX: 12, speedY: 6, sizeMin: 1.4, sizeMax: 2.6 };
}

/**
 * 极轻量战场动态氛围层：单 Graphics + 预分配 24 枚微粒，零每帧对象分配。
 * 受无障碍 `flash` 与系统 `prefers-reduced-motion` 控制，关闭时零重绘。
 */
export class AmbientOverlay {
  private readonly scene: Phaser.Scene;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly particles: AmbientParticle[] = [];
  private readonly motionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  private reducedMotion = false;
  private readonly handleMotionChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    if (this.reducedMotion) {
      this.graphics.clear().setVisible(false);
    }
  };
  private preset: AmbientPreset;
  private flashFactor = 1;
  private flashReadAt = -Infinity;
  private destroyed = false;

  constructor(scene: Phaser.Scene, themeId: string, mood: ChapterMood) {
    this.scene = scene;
    this.reducedMotion = this.motionQuery?.matches ?? false;
    this.motionQuery?.addEventListener?.('change', this.handleMotionChange);
    this.graphics = scene.add.graphics().setDepth(DEPTH.effect + 1);
    this.preset = resolveAmbientPreset(themeId, mood);
    this.seedParticles(`${themeId}:${mood}`);
  }

  setTheme(themeId: string, mood: ChapterMood): void {
    if (this.destroyed) return;
    this.preset = resolveAmbientPreset(themeId, mood);
    this.seedParticles(`${themeId}:${mood}`);
  }

  shiftTimers(offset: number): void {
    this.flashReadAt += offset;
  }

  update(deltaMs: number, now: number): void {
    if (this.destroyed) return;
    const factor = this.resolveFlashFactor(now);
    if (this.reducedMotion || factor <= 0) {
      if (this.graphics.visible) this.graphics.clear().setVisible(false);
      return;
    }

    const dt = Math.min(0.1, Math.max(0, deltaMs / 1000));
    const activeCount = Math.min(
      this.particles.length,
      Math.max(4, Math.round(this.preset.count * factor)),
    );
    const alpha = this.preset.alpha * factor;

    this.graphics.setVisible(true);
    this.graphics.clear();

    if (this.preset.kind === 'rain') {
      this.graphics.lineStyle(1.2, this.preset.color, alpha);
      for (let i = 0; i < activeCount; i += 1) {
        const p = this.particles[i];
        p.x = wrap(p.x + this.preset.speedX * p.speedFactor * dt, GAME_WIDTH);
        p.y = wrap(p.y + this.preset.speedY * p.speedFactor * dt, GAME_HEIGHT);
        const dx = -p.size * 0.25;
        const dy = p.size;
        this.graphics.lineBetween(p.x, p.y, p.x + dx, p.y + dy);
      }
      return;
    }

    this.graphics.fillStyle(this.preset.color, alpha);
    for (let i = 0; i < activeCount; i += 1) {
      const p = this.particles[i];
      p.phase += dt * 1.8;
      const sway = Math.sin(p.phase) * 10;
      p.x = wrap(p.x + (this.preset.speedX * p.speedFactor + sway) * dt, GAME_WIDTH);
      p.y = wrap(p.y + this.preset.speedY * p.speedFactor * dt, GAME_HEIGHT);
      this.graphics.fillCircle(p.x, p.y, p.size);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.motionQuery?.removeEventListener?.('change', this.handleMotionChange);
    this.graphics.destroy();
    this.particles.length = 0;
  }

  private seedParticles(seedKey: string): void {
    const rng = createDeterministicRng(`ambient:${seedKey}`);
    this.particles.length = 0;
    const count = Math.min(MAX_AMBIENT_PARTICLES, this.preset.count);
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x: rng() * GAME_WIDTH,
        y: rng() * GAME_HEIGHT,
        size: this.preset.sizeMin + rng() * (this.preset.sizeMax - this.preset.sizeMin),
        speedFactor: 0.72 + rng() * 0.58,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  private resolveFlashFactor(now: number): number {
    if (now - this.flashReadAt < 400) return this.flashFactor;
    this.flashReadAt = now;
    const settings = SaveManager.load(SAVE_KEYS.accessibilitySettings, DEFAULT_ACCESSIBILITY_SETTINGS);
    this.flashFactor = accessibilityFactor(settings.flash);
    return this.flashFactor;
  }
}

function wrap(value: number, limit: number): number {
  if (value < 0) return value + limit;
  if (value >= limit) return value - limit;
  return value;
}
