import type { ObstaclePlacement } from '../../config/types';
import { GAME_HEIGHT, GAME_WIDTH } from '../../constants';
import { rgba, type Rng } from './MapNoise';
import type { ChapterMood, MapThemeDef } from './MapThemes';

/** 统一西北来光的静态掩体投影偏移（像素）。 */
export const OBSTACLE_SHADOW_OFFSET_X = 11;
export const OBSTACLE_SHADOW_OFFSET_Y = 13;

/**
 * L3：废土叙事磨损（裂纹、急刹胎痕、弹坑焦痕、干涸血渍、散落碎石）。
 */
export function paintEnvironmentalWear(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  const density = theme.wearDensity;

  // 1. 地面龟裂分叉细纹
  const crackCount = Math.round(18 * density);
  ctx.strokeStyle = 'rgba(6,6,8,0.44)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < crackCount; i += 1) {
    let x = 44 + rng() * (GAME_WIDTH - 88);
    let y = 44 + rng() * (GAME_HEIGHT - 88);
    let angle = rng() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segments = 3 + Math.floor(rng() * 4);
    for (let s = 0; s < segments; s += 1) {
      angle += (rng() - 0.5) * 1.1;
      const len = 10 + rng() * 20;
      x += Math.cos(angle) * len;
      y += Math.sin(angle) * len;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 2. 爆炸焦黑弹坑 / 油污渍
  const scorchCount = Math.round(10 * density);
  for (let i = 0; i < scorchCount; i += 1) {
    const sx = 64 + rng() * (GAME_WIDTH - 128);
    const sy = 64 + rng() * (GAME_HEIGHT - 128);
    const radius = 14 + rng() * 34;
    const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, radius);
    grad.addColorStop(0, 'rgba(6,5,5,0.52)');
    grad.addColorStop(0.6, 'rgba(14,12,10,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. 克制的干涸血渍（暗褐红，不与活体血液冲突）
  const bloodCount = Math.round(7 * density);
  for (let i = 0; i < bloodCount; i += 1) {
    const bx = 70 + rng() * (GAME_WIDTH - 140);
    const by = 70 + rng() * (GAME_HEIGHT - 140);
    ctx.fillStyle = 'rgba(72,18,18,0.24)';
    ctx.beginPath();
    ctx.ellipse(bx, by, 7 + rng() * 16, 4 + rng() * 10, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. 零星碎石与杂物微点
  const rubbleCount = Math.round(90 * density);
  for (let i = 0; i < rubbleCount; i += 1) {
    const rx = 28 + rng() * (GAME_WIDTH - 56);
    const ry = 28 + rng() * (GAME_HEIGHT - 56);
    const size = 1.5 + rng() * 3;
    ctx.fillStyle = rng() > 0.5 ? rgba(theme.detailColor, 0.24) : 'rgba(8,8,10,0.38)';
    ctx.fillRect(rx, ry, size, size * (0.7 + rng() * 0.6));
  }
}

/**
 * L4：按本关真实静态掩体烘焙统一西北光照的长投影与底部接触 AO。
 * 显式跳过 `obstacle.breakable`（可破坏危墙拥有独立动态投影，坍塌后消失）。
 */
export function paintBakedObstacleShadows(
  ctx: CanvasRenderingContext2D,
  obstacles: readonly ObstaclePlacement[],
): void {
  for (let i = 0; i < obstacles.length; i += 1) {
    const obstacle = obstacles[i];
    if (obstacle.breakable) continue;
    const rad = ((obstacle.rotation ?? 0) * Math.PI) / 180;
    const hw = obstacle.width / 2;
    const hh = obstacle.height / 2;

    // 1. 柔和长投影（沿东南方向投射）
    ctx.save();
    ctx.translate(obstacle.x + OBSTACLE_SHADOW_OFFSET_X, obstacle.y + OBSTACLE_SHADOW_OFFSET_Y);
    ctx.rotate(rad);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(-hw - 2, -hh - 2, obstacle.width + 4, obstacle.height + 4);
    ctx.restore();

    // 2. 紧贴地面的深色接触阴影（AO），彻底消除掩体浮空感
    ctx.save();
    ctx.translate(obstacle.x + 3, obstacle.y + 4);
    ctx.rotate(rad);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(-hw - 4, -hh - 4, obstacle.width + 8, obstacle.height + 8);
    ctx.restore();
  }
}

/**
 * L5：局部氛围灯光、章节气候叠色、边缘暗角与立体世界边界围栏。
 */
export function paintLightingAndBoundary(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  mood: ChapterMood,
): void {
  // 1. 章节气候整体色调叠加（11–20 关冷蓝夜战；21–30 关危机焦烟压迫）
  if (mood === 'night_alert') {
    ctx.fillStyle = 'rgba(8,18,34,0.22)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  } else if (mood === 'crisis') {
    ctx.fillStyle = 'rgba(26,10,14,0.16)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  }

  // 2. 主题径向氛围灯光（克制 alpha，营造环境层次而不刺眼）
  const moodBoost = mood === 'night_alert' ? 1.25 : mood === 'crisis' ? 1.15 : 1;
  for (const light of theme.lights) {
    const alpha = Math.min(0.22, light.alpha * moodBoost);
    const grad = ctx.createRadialGradient(light.x, light.y, 4, light.x, light.y, light.radius);
    grad.addColorStop(0, rgba(light.color, alpha));
    grad.addColorStop(0.55, rgba(light.color, alpha * 0.36));
    grad.addColorStop(1, rgba(light.color, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 夜战章节额外增加四角微弱应急红灯晕
  if (mood === 'night_alert') {
    for (const [lx, ly] of [[72, 72], [GAME_WIDTH - 72, GAME_HEIGHT - 72]] as const) {
      const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, 150);
      grad.addColorStop(0, 'rgba(255,74,56,0.14)');
      grad.addColorStop(1, 'rgba(255,74,56,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lx, ly, 150, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. 四角边缘暗角（Vignette），自然引导视线回到战场中心
  const vignette = ctx.createRadialGradient(
    GAME_WIDTH / 2,
    GAME_HEIGHT / 2,
    GAME_HEIGHT * 0.42,
    GAME_WIDTH / 2,
    GAME_HEIGHT / 2,
    GAME_WIDTH * 0.66,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, `rgba(0,0,0,${theme.vignetteAlpha})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // 4. 20px 立体世界边界墙体（保持与原 drawWorldBoundary 相同的 20px 可玩区口径）
  const thickness = 20;
  ctx.fillStyle = rgba(theme.borderColor, 0.96);
  ctx.fillRect(0, 0, GAME_WIDTH, thickness);
  ctx.fillRect(0, GAME_HEIGHT - thickness, GAME_WIDTH, thickness);
  ctx.fillRect(0, 0, thickness, GAME_HEIGHT);
  ctx.fillRect(GAME_WIDTH - thickness, 0, thickness, GAME_HEIGHT);

  // 边界内侧金属护栏高光与外侧倒角暗线
  ctx.strokeStyle = rgba(theme.accentColor, 0.42);
  ctx.lineWidth = 2;
  ctx.strokeRect(thickness + 1, thickness + 1, GAME_WIDTH - (thickness + 1) * 2, GAME_HEIGHT - (thickness + 1) * 2);

  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(thickness - 2, thickness - 2, GAME_WIDTH - (thickness - 2) * 2, GAME_HEIGHT - (thickness - 2) * 2);
}
