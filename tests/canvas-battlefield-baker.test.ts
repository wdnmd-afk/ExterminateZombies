import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../src/constants';
import {
  bakeBattlefieldToContext,
  buildBattlefieldTextureKey,
  computeStaticObstacleSignature,
  tryRenderCanvasBattlefield,
} from '../src/systems/map/CanvasBattlefieldBaker';
import { createDeterministicRng, fbm2D, relativeLuminance } from '../src/systems/map/MapNoise';
import { MAP_THEMES, resolveChapterMood } from '../src/systems/map/MapThemes';

function createMockContext2D() {
  const ops: string[] = [];
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    imageSmoothingEnabled: true,
    fillRect: vi.fn(() => { ops.push('fillRect'); }),
    strokeRect: vi.fn(() => { ops.push('strokeRect'); }),
    beginPath: vi.fn(() => { ops.push('beginPath'); }),
    closePath: vi.fn(() => { ops.push('closePath'); }),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(() => { ops.push('arc'); }),
    ellipse: vi.fn(() => { ops.push('ellipse'); }),
    rect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(() => { ops.push('fill'); }),
    stroke: vi.fn(() => { ops.push('stroke'); }),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(() => { ops.push('translate'); }),
    rotate: vi.fn(),
    setLineDash: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    createRadialGradient: vi.fn(() => gradient),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}

describe('Canvas 战场离屏烘焙引擎（Phase M1）', () => {
  it('确定性噪声与 PRNG 在同一种子下完全一致', () => {
    const a = createDeterministicRng('level_2:dusk');
    const b = createDeterministicRng('level_2:dusk');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(fbm2D(1.5, 2.25, 42)).toBe(fbm2D(1.5, 2.25, 42));
  });

  it('全部 18 套主题主底色严格满足暗调战术可读性红线（相对明度 <= 0.25）', () => {
    const themes = Object.values(MAP_THEMES);
    expect(themes.length).toBeGreaterThanOrEqual(18);
    for (const theme of themes) {
      expect(relativeLuminance(theme.baseColor), `${theme.id} baseColor 过亮`).toBeLessThanOrEqual(0.25);
      expect(relativeLuminance(theme.midColor), `${theme.id} midColor 过亮`).toBeLessThanOrEqual(0.32);
      expect(theme.vignetteAlpha).toBeGreaterThan(0.2);
      expect(theme.vignetteAlpha).toBeLessThanOrEqual(0.55);
    }
  });

  it('章节气候按 1–10 黄昏、11–20 夜战、21–30 危机正确推导', () => {
    expect(resolveChapterMood(1)).toBe('dusk');
    expect(resolveChapterMood(10)).toBe('dusk');
    expect(resolveChapterMood(11)).toBe('night_alert');
    expect(resolveChapterMood(20)).toBe('night_alert');
    expect(resolveChapterMood(21)).toBe('crisis');
    expect(resolveChapterMood(30)).toBe('crisis');
  });

  it('全部 18 套主题均可在标准 Canvas2D 上下文完成六层烘焙无异常', () => {
    for (const themeId of Object.keys(MAP_THEMES)) {
      const { ctx, ops } = createMockContext2D();
      bakeBattlefieldToContext(ctx, {
        themeId,
        mood: 'dusk',
        seedKey: `test:${themeId}`,
        obstacles: [
          { kind: 'container', x: 320, y: 260, width: 150, height: 60, rotation: 10 },
          {
            kind: 'barricade',
            x: 900,
            y: 300,
            width: 120,
            height: 40,
            breakable: {
              id: 'wall-1',
              health: 260,
              crackedHealthRatio: 0.55,
              collapseDamage: 220,
              collapseRadius: 120,
              bossDamageFactor: 0.25,
            },
          },
        ],
      });
      expect(ops.length, `${themeId} 应执行多层绘制`).toBeGreaterThan(20);
      // 静态阴影只画非可破坏掩体（每个静态掩体 2 次 translate：长投影 + 接触 AO）
      expect(ops.filter((op) => op === 'translate').length).toBe(2);
    }
  });

  it('静态掩体指纹忽略可破坏危墙，Phaser CanvasTexture 复用并限制缓存上限为 6', () => {
    const staticOnly = computeStaticObstacleSignature([
      { kind: 'container', x: 300, y: 200, width: 120, height: 50 },
    ]);
    const withBreakable = computeStaticObstacleSignature([
      { kind: 'container', x: 300, y: 200, width: 120, height: 50 },
      {
        kind: 'barricade',
        x: 600,
        y: 300,
        width: 110,
        height: 40,
        breakable: { id: 'w', health: 200, crackedHealthRatio: 0.5, collapseDamage: 200, collapseRadius: 100, bossDamageFactor: 0.25 },
      },
    ]);
    expect(withBreakable).toBe(staticOnly);

    const stored = new Set<string>();
    const removed: string[] = [];
    const created: string[] = [];
    const scene = {
      textures: {
        exists: (key: string) => stored.has(key),
        remove: (key: string) => { stored.delete(key); removed.push(key); },
        createCanvas: (key: string, width: number, height: number) => {
          expect(width).toBe(GAME_WIDTH);
          expect(height).toBe(GAME_HEIGHT);
          stored.add(key);
          created.push(key);
          const { ctx } = createMockContext2D();
          return { getContext: () => ctx, refresh: vi.fn() };
        },
      },
      add: {
        image: (_x: number, _y: number, key: string) => {
          const img = {
            key,
            depth: 0,
            setOrigin: () => img,
            setDepth: (d: number) => { img.depth = d; return img; },
          };
          return img;
        },
      },
    } as unknown as Phaser.Scene;

    const spec = { themeId: 'level_1', mood: 'dusk' as const, seedKey: 'level_1', obstacles: [] };
    const first = tryRenderCanvasBattlefield(scene, spec);
    const second = tryRenderCanvasBattlefield(scene, spec);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect((first as unknown as { depth: number }).depth).toBe(DEPTH.ground);
    // 同一关卡再次渲染直接复用缓存纹理，不重复 createCanvas
    expect(created).toHaveLength(1);
    expect(buildBattlefieldTextureKey(spec)).toBe(created[0]);

    // 连续渲染 7 个不同主题，触发 6 槽上限淘汰最早的 level_1
    for (const id of ['level_2', 'level_3', 'level_4', 'level_5', 'level_6', 'level_7']) {
      tryRenderCanvasBattlefield(scene, { themeId: id, mood: 'dusk', seedKey: id, obstacles: [] });
    }
    expect(removed).toEqual([created[0]]);
    expect(stored.size).toBe(6);
  });
});
