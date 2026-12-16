import type Phaser from 'phaser';
import type { ObstaclePlacement } from '../../config/types';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH } from '../../constants';
import { createDeterministicRng, hashSeedInt } from './MapNoise';
import { paintBattlefieldLandmarks } from './MapLandmarkPainter';
import { paintBattlefieldSurface } from './MapSurfacePainter';
import { resolveMapTheme, type ChapterMood } from './MapThemes';
import { paintBakedObstacleShadows, paintEnvironmentalWear, paintLightingAndBoundary } from './MapWearAndLighting';

export interface CanvasBattlefieldBakeSpec {
  themeId: string;
  mood: ChapterMood;
  seedKey: string;
  obstacles: readonly ObstaclePlacement[];
}

/** 最多驻留 6 张 1280×720 烘焙底图纹理，超限时 FIFO 淘汰旧纹理释放 GPU 显存。 */
const MAX_CACHED_BATTLEFIELD_TEXTURES = 6;
const cachedTextureOrder = new WeakMap<Phaser.Textures.TextureManager, string[]>();

/** 生成静态掩体布局的紧凑指纹（跳过可破坏危墙，保证重开同关命中缓存）。 */
export function computeStaticObstacleSignature(obstacles: readonly ObstaclePlacement[]): string {
  const parts: string[] = [];
  for (let i = 0; i < obstacles.length; i += 1) {
    const item = obstacles[i];
    if (item.breakable) continue;
    parts.push(`${item.kind}:${Math.round(item.x)},${Math.round(item.y)},${Math.round(item.width)}x${Math.round(item.height)}@${Math.round(item.rotation ?? 0)}`);
  }
  return parts.length === 0 ? 'open' : hashSeedInt(parts.join('|')).toString(36);
}

export function buildBattlefieldTextureKey(spec: CanvasBattlefieldBakeSpec): string {
  const layoutSig = computeStaticObstacleSignature(spec.obstacles);
  return `baked-bf:${spec.themeId}:${spec.mood}:${hashSeedInt(spec.seedKey).toString(36)}:${layoutSig}`;
}

/**
 * 纯 Canvas 2D 六层战场烘焙入口（独立于 Phaser TextureManager，可直接单测）。
 *
 * 绘制顺序：
 * L0/L1 宏观分形地表与材质肌理 → L2 主题建筑地标 → L3 废土叙事磨损
 * → L4 静态掩体接地阴影与 AO → L5 局部氛围光晕、暗角与 20px 世界边界。
 */
export function bakeBattlefieldToContext(
  ctx: CanvasRenderingContext2D,
  spec: CanvasBattlefieldBakeSpec,
): void {
  const theme = resolveMapTheme(spec.themeId);
  const rng = createDeterministicRng(`${spec.seedKey}:${spec.themeId}:${spec.mood}`);

  paintBattlefieldSurface(ctx, theme, `${spec.seedKey}:${spec.themeId}`, rng);
  paintBattlefieldLandmarks(ctx, theme, rng);
  paintEnvironmentalWear(ctx, theme, rng);
  paintBakedObstacleShadows(ctx, spec.obstacles);
  paintLightingAndBoundary(ctx, theme, spec.mood);
}

/**
 * 尝试通过 Phaser `textures.createCanvas` 烘焙整张战场底图并挂载到 `DEPTH.ground`。
 * 返回挂载的 `Phaser.GameObjects.Image`；若当前运行环境不支持 Canvas 纹理（如纯 Node 测试桩），
 * 返回 `null` 让调用方安全回退既有渲染路径。
 */
export function tryRenderCanvasBattlefield(
  scene: Phaser.Scene,
  spec: CanvasBattlefieldBakeSpec,
): Phaser.GameObjects.Image | null {
  const textures = scene.textures;
  if (!textures || typeof textures.createCanvas !== 'function') return null;

  const key = buildBattlefieldTextureKey(spec);
  if (!textures.exists(key)) {
    const canvasTexture = textures.createCanvas(key, GAME_WIDTH, GAME_HEIGHT);
    if (!canvasTexture) return null;
    const ctx = canvasTexture.getContext();
    if (!ctx) {
      textures.remove?.(key);
      return null;
    }
    bakeBattlefieldToContext(ctx, spec);
    canvasTexture.refresh();
    registerCachedTexture(textures, key);
  }

  return scene.add
    .image(0, 0, key)
    .setOrigin(0, 0)
    .setDepth(DEPTH.ground);
}

function registerCachedTexture(textures: Phaser.Textures.TextureManager, key: string): void {
  let order = cachedTextureOrder.get(textures);
  if (!order) {
    order = [];
    cachedTextureOrder.set(textures, order);
  }
  const existingIndex = order.indexOf(key);
  if (existingIndex >= 0) order.splice(existingIndex, 1);
  order.push(key);

  while (order.length > MAX_CACHED_BATTLEFIELD_TEXTURES) {
    const oldest = order.shift();
    if (oldest && textures.exists(oldest)) {
      textures.remove?.(oldest);
    }
  }
}
