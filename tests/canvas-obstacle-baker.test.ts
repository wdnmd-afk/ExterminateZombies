import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import type { ObstacleKind } from '../src/config/types';
import { OBSTACLE_TEXTURE_KEYS } from '../src/config/environmentTextures';
import {
  bakeObstacleToContext,
  buildObstacleTextureKey,
  tryResolveBakedObstacleKey,
} from '../src/systems/map/CanvasObstacleBaker';

const ALL_KINDS: readonly ObstacleKind[] = [
  'container',
  'wreck',
  'barricade',
  'sandbag',
  'crate_stack',
  'reactor',
  'ruin_pillar',
  'bio_cyst',
];

function createMockCtx() {
  let drawOps = 0;
  const grad = { addColorStop: vi.fn() };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    clearRect: vi.fn(),
    fillRect: vi.fn(() => { drawOps += 1; }),
    strokeRect: vi.fn(() => { drawOps += 1; }),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(() => { drawOps += 1; }),
    ellipse: vi.fn(() => { drawOps += 1; }),
    fill: vi.fn(() => { drawOps += 1; }),
    stroke: vi.fn(() => { drawOps += 1; }),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, getOps: () => drawOps };
}

describe('2.5D 立体掩体 Canvas 动态烘焙（Phase M2）', () => {
  it('全部 8 种掩体均拥有回退位图键且均可按任意宽高完成 2.5D 绘制', () => {
    for (const kind of ALL_KINDS) {
      expect(OBSTACLE_TEXTURE_KEYS[kind]).toBeTruthy();
      const { ctx, getOps } = createMockCtx();
      bakeObstacleToContext(ctx, { kind, width: 150, height: 60, variant: 2 });
      expect(getOps(), `${kind} 应产出非空绘制`).toBeGreaterThan(5);
    }
  });

  it('同规格同变体复用缓存纹理，无 Canvas 能力时安全返回 null 回退位图', () => {
    const fallbackScene = { textures: { exists: () => false } } as unknown as Phaser.Scene;
    expect(tryResolveBakedObstacleKey(fallbackScene, { kind: 'sandbag', width: 120, height: 40 })).toBeNull();

    const stored = new Set<string>();
    const created: string[] = [];
    const scene = {
      textures: {
        exists: (key: string) => stored.has(key),
        remove: (key: string) => stored.delete(key),
        createCanvas: (key: string) => {
          stored.add(key);
          created.push(key);
          const { ctx } = createMockCtx();
          return { getContext: () => ctx, refresh: vi.fn() };
        },
      },
    } as unknown as Phaser.Scene;

    const spec = { kind: 'reactor' as const, width: 140, height: 64, variant: 1 };
    const first = tryResolveBakedObstacleKey(scene, spec);
    const second = tryResolveBakedObstacleKey(scene, spec);
    expect(first).toBe(buildObstacleTextureKey(spec));
    expect(second).toBe(first);
    expect(created).toHaveLength(1);
  });
});
