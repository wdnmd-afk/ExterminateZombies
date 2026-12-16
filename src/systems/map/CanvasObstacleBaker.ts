import type Phaser from 'phaser';
import type { ObstacleKind } from '../../config/types';
import { createDeterministicRng, rgba, type Rng } from './MapNoise';

export interface ObstacleBakeSpec {
  kind: ObstacleKind;
  width: number;
  height: number;
  /** 颜色/纹理变体号（0..3），按坐标哈希决定，避免同屏幕所有集装箱一模一样。 */
  variant?: number;
}

const MAX_CACHED_OBSTACLE_TEXTURES = 48;
const cachedObstacleKeys = new WeakMap<Phaser.Textures.TextureManager, string[]>();

const CONTAINER_PALETTES = [
  { body: 0x3b5362, roof: 0x4b687a, dark: 0x24343e, rust: 0x7b4730 }, // 工业海蓝
  { body: 0x5d3932, roof: 0x74473e, dark: 0x3b221e, rust: 0x8d5736 }, // 锈红货运
  { body: 0x42513e, roof: 0x53664e, dark: 0x293326, rust: 0x705336 }, // 军用橄榄
  { body: 0x5c533c, roof: 0x72674b, dark: 0x3a3425, rust: 0x835535 }, // 沙黄工业
] as const;

export function buildObstacleTextureKey(spec: ObstacleBakeSpec): string {
  const w = Math.max(16, Math.round(spec.width));
  const h = Math.max(16, Math.round(spec.height));
  const v = ((spec.variant ?? 0) % 4 + 4) % 4;
  return `baked-obs:${spec.kind}:${w}x${h}:v${v}`;
}

/**
 * 纯 Canvas 2D 绘制单个 2.5D 顶视掩体（尺寸严格等于 width × height，无不等比拉伸）。
 */
export function bakeObstacleToContext(
  ctx: CanvasRenderingContext2D,
  spec: ObstacleBakeSpec,
): void {
  const w = Math.max(16, Math.round(spec.width));
  const h = Math.max(16, Math.round(spec.height));
  const variant = ((spec.variant ?? 0) % 4 + 4) % 4;
  const rng = createDeterministicRng(`${spec.kind}:${w}x${h}:v${variant}`);

  ctx.clearRect(0, 0, w, h);
  switch (spec.kind) {
    case 'container':
      paintContainer(ctx, w, h, variant, rng);
      break;
    case 'wreck':
      paintWreck(ctx, w, h, variant, rng);
      break;
    case 'barricade':
      paintBarricade(ctx, w, h, rng);
      break;
    case 'sandbag':
      paintSandbag(ctx, w, h, rng);
      break;
    case 'crate_stack':
      paintCrateStack(ctx, w, h, variant, rng);
      break;
    case 'reactor':
      paintReactor(ctx, w, h, variant, rng);
      break;
    case 'ruin_pillar':
      paintRuinPillar(ctx, w, h, rng);
      break;
    case 'bio_cyst':
      paintBioCyst(ctx, w, h, variant, rng);
      break;
  }
}

/**
 * 在浏览器 Phaser 环境中获取或烘焙对应尺寸的 2.5D 掩体纹理键。
 * 无 Canvas 上下文时返回 null，调用方回退既有位图键。
 */
export function tryResolveBakedObstacleKey(
  scene: Phaser.Scene,
  spec: ObstacleBakeSpec,
): string | null {
  const textures = scene.textures;
  if (!textures || typeof textures.createCanvas !== 'function') return null;

  const w = Math.max(16, Math.round(spec.width));
  const h = Math.max(16, Math.round(spec.height));
  const key = buildObstacleTextureKey(spec);
  if (textures.exists(key)) return key;

  const canvasTexture = textures.createCanvas(key, w, h);
  if (!canvasTexture) return null;
  const ctx = canvasTexture.getContext();
  if (!ctx) {
    textures.remove?.(key);
    return null;
  }
  bakeObstacleToContext(ctx, spec);
  canvasTexture.refresh();
  registerObstacleTexture(textures, key);
  return key;
}

function registerObstacleTexture(textures: Phaser.Textures.TextureManager, key: string): void {
  let order = cachedObstacleKeys.get(textures);
  if (!order) {
    order = [];
    cachedObstacleKeys.set(textures, order);
  }
  order.push(key);
  while (order.length > MAX_CACHED_OBSTACLE_TEXTURES) {
    const oldest = order.shift();
    if (oldest && textures.exists(oldest)) {
      textures.remove?.(oldest);
    }
  }
}

/** 1. 货运集装箱：瓦楞凹凸波纹、四角锁扣角件、受光斜坡与局部锈迹。 */
function paintContainer(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number, rng: Rng): void {
  const palette = CONTAINER_PALETTES[variant];
  const horizontal = w >= h;

  // 2.5D 底部/右侧立体阴影立面
  ctx.fillStyle = rgba(palette.dark, 1);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = rgba(palette.body, 1);
  ctx.fillRect(2, 2, w - 6, h - 6);
  ctx.fillStyle = rgba(palette.roof, 1);
  ctx.fillRect(4, 4, w - 10, h - 10);

  // 瓦楞槽纹（沿长边垂直排布）
  const step = 10;
  if (horizontal) {
    for (let x = 10; x < w - 12; x += step) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x, 5, 3, h - 12);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x + 3, 5, 2, h - 12);
    }
  } else {
    for (let y = 10; y < h - 12; y += step) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(5, y, w - 12, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(5, y + 3, w - 12, 2);
    }
  }

  // 四角集装箱加固钢件
  ctx.fillStyle = 'rgba(24,26,28,0.85)';
  for (const [cx, cy] of [[1, 1], [w - 9, 1], [1, h - 9], [w - 9, h - 9]] as const) {
    ctx.fillRect(cx, cy, 8, 8);
  }

  // 局部锈蚀斑块与顶部受光棱线
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = rgba(palette.rust, 0.34);
    ctx.beginPath();
    ctx.ellipse(10 + rng() * (w - 20), 10 + rng() * (h - 20), 5 + rng() * 12, 3 + rng() * 7, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(2, h - 4);
  ctx.lineTo(2, 2);
  ctx.lineTo(w - 4, 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0,0,0,0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}

/** 2. 废弃卡车/装甲车：车头引擎盖、深色碎裂风挡、帆布货箱肋骨与轮胎边缘。 */
function paintWreck(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number, rng: Rng): void {
  const cabRatio = 0.28;
  const cabW = Math.max(22, Math.round(w * cabRatio));
  const bedW = Math.max(24, w - cabW - 6);
  const paintColors = [0x4c585c, 0x5c493e, 0x455444, 0x545058] as const;
  const cabColor = paintColors[variant];

  // 四轮探出边缘
  ctx.fillStyle = '#151618';
  for (const wx of [Math.round(cabW * 0.4), w - Math.round(bedW * 0.28)] as const) {
    ctx.fillRect(wx - 8, 0, 16, 6);
    ctx.fillRect(wx - 8, h - 6, 16, 6);
  }

  // 驾驶室（左侧）
  ctx.fillStyle = rgba(cabColor, 1);
  ctx.fillRect(3, 6, cabW, h - 12);
  ctx.strokeStyle = 'rgba(0,0,0,0.68)';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 6, cabW, h - 12);

  // 碎裂前风挡（暗青玻璃）
  ctx.fillStyle = '#18252b';
  ctx.fillRect(6, 10, Math.max(8, Math.round(cabW * 0.36)), h - 20);
  ctx.strokeStyle = 'rgba(170,210,224,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(8, 14);
  ctx.lineTo(13, h * 0.45);
  ctx.lineTo(9, h * 0.65);
  ctx.stroke();

  // 后货箱与帆布顶肋骨
  const bedX = cabW + 4;
  ctx.fillStyle = '#383b36';
  ctx.fillRect(bedX, 4, bedW, h - 8);
  ctx.fillStyle = '#4a4e46';
  ctx.fillRect(bedX + 3, 7, bedW - 8, h - 14);
  for (let rx = bedX + 12; rx < bedX + bedW - 8; rx += 18) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(rx, 6, 3, h - 12);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(rx + 3, 6, 2, h - 12);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(bedX, 4, bedW, h - 8);

  // 引擎盖焦痕/弹孔
  ctx.fillStyle = 'rgba(18,12,10,0.45)';
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(10 + rng() * (w - 20), 10 + rng() * (h - 20), 2.5 + rng() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 3. 混凝土路障/防爆围墙：倒角水泥顶面、黄黑斜纹警示条与模板螺栓孔。 */
function paintBarricade(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng): void {
  // 立体侧面与顶面
  ctx.fillStyle = '#35383c';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#5a5f64';
  ctx.fillRect(2, 2, w - 5, h - 5);
  ctx.fillStyle = '#6f7479';
  ctx.fillRect(4, 4, w - 9, h - 10);

  // 分段浇筑接缝
  const segmentStep = Math.max(28, Math.round(Math.max(w, h) / 4));
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 1.5;
  if (w >= h) {
    for (let x = segmentStep; x < w - 12; x += segmentStep) {
      ctx.beginPath();
      ctx.moveTo(x, 2);
      ctx.lineTo(x, h - 2);
      ctx.stroke();
    }
  } else {
    for (let y = segmentStep; y < h - 12; y += segmentStep) {
      ctx.beginPath();
      ctx.moveTo(2, y);
      ctx.lineTo(w - 2, y);
      ctx.stroke();
    }
  }

  // 顶部警示黄条与混凝土风化斑点
  ctx.fillStyle = 'rgba(222,174,56,0.48)';
  if (w >= h) {
    for (let x = 8; x < w - 14; x += 22) ctx.fillRect(x, 4, 10, 4);
  } else {
    for (let y = 8; y < h - 14; y += 22) ctx.fillRect(4, y, 4, 10);
  }

  for (let i = 0; i < 28; i += 1) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(4 + rng() * (w - 8), 4 + rng() * (h - 8), 2, 2);
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}

/** 4. 沙袋防线工事：两排交错叠放的麻布沙袋圆弧与缝线。 */
function paintSandbag(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng): void {
  const horizontal = w >= h;
  const rows = horizontal ? Math.max(2, Math.round(h / 16)) : Math.max(2, Math.round(w / 16));
  const bagLong = 24;
  const bagShort = Math.max(10, (horizontal ? h : w) / rows);

  ctx.fillStyle = 'rgba(22,19,15,0.55)';
  ctx.fillRect(2, 2, w - 4, h - 4);

  for (let row = 0; row < rows; row += 1) {
    const stagger = (row % 2) * (bagLong / 2);
    const count = Math.ceil(((horizontal ? w : h) + bagLong) / bagLong);
    for (let i = 0; i < count; i += 1) {
      const along = i * bagLong - stagger;
      const across = row * bagShort;
      const bx = horizontal ? along : across;
      const by = horizontal ? across : along;
      const bw = horizontal ? bagLong - 2 : bagShort - 1;
      const bh = horizontal ? bagShort - 1 : bagLong - 2;
      if (bx + bw < 1 || by + bh < 1 || bx > w - 1 || by > h - 1) continue;

      const shade = 0.85 + rng() * 0.24;
      const r = Math.min(255, Math.round(118 * shade));
      const g = Math.min(255, Math.round(104 * shade));
      const b = Math.min(255, Math.round(78 * shade));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.ellipse(bx + bw / 2, by + bh / 2, Math.max(4, bw / 2), Math.max(4, bh / 2), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(26,20,14,0.68)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
}

/** 5. 军用补给箱堆：木箱 + 金属弹药箱拼装组合、十字捆扎带与军用涂装。 */
function paintCrateStack(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number, rng: Rng): void {
  ctx.fillStyle = '#24211b';
  ctx.fillRect(0, 0, w, h);

  const cols = Math.max(1, Math.round(w / 44));
  const rows = Math.max(1, Math.round(h / 36));
  const cellW = (w - 4) / cols;
  const cellH = (h - 4) / rows;
  const baseTones = [0x68543a, 0x4b5842, 0x5c4f3d, 0x454f54] as const;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = 2 + c * cellW;
      const y = 2 + r * cellH;
      const cw = cellW - 2;
      const ch = cellH - 2;
      const tone = baseTones[(variant + r + c) % baseTones.length];
      ctx.fillStyle = rgba(tone, 1);
      ctx.fillRect(x, y, cw, ch);
      ctx.strokeStyle = 'rgba(0,0,0,0.62)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, cw, ch);

      // 十字钢带与箱角加固
      ctx.fillStyle = 'rgba(20,22,20,0.45)';
      ctx.fillRect(x + cw * 0.45, y + 1, Math.max(2, cw * 0.1), ch - 2);
      ctx.fillRect(x + 1, y + ch * 0.45, cw - 2, Math.max(2, ch * 0.1));
      ctx.fillStyle = 'rgba(230,192,84,0.42)';
      ctx.fillRect(x + 4, y + 4, Math.min(10, cw * 0.3), 3);
    }
  }
  void rng;
}

/** 6. 实验/能源反应罐：高光金属卧罐、法兰箍环与微弱蓝/橙指示灯。 */
function paintReactor(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number, rng: Rng): void {
  const glowColor = variant % 2 === 0 ? 0x52e0f5 : 0xff8c3a;
  // 底座框架
  ctx.fillStyle = '#1e2429';
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // 圆柱罐体渐变高光
  const horizontal = w >= h;
  const grad = horizontal
    ? ctx.createLinearGradient(0, 6, 0, h - 6)
    : ctx.createLinearGradient(6, 0, w - 6, 0);
  grad.addColorStop(0, '#3a4852');
  grad.addColorStop(0.32, '#738996');
  grad.addColorStop(0.68, '#3f4f59');
  grad.addColorStop(1, '#20282e');
  ctx.fillStyle = grad;
  ctx.fillRect(6, 6, w - 12, h - 12);

  // 法兰钢环与核心状态窗
  ctx.fillStyle = '#252d33';
  if (horizontal) {
    for (const frac of [0.22, 0.5, 0.78]) ctx.fillRect(w * frac - 3, 4, 6, h - 8);
  } else {
    for (const frac of [0.22, 0.5, 0.78]) ctx.fillRect(4, h * frac - 3, w - 8, 6);
  }
  ctx.fillStyle = rgba(glowColor, 0.72);
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, Math.max(4, Math.min(w, h) * 0.14), 0, Math.PI * 2);
  ctx.fill();
  void rng;
}

/** 7. 崩塌建筑断壁/柱墩：不规则水泥断面、外露锈蚀钢筋与周边碎块。 */
function paintRuinPillar(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng): void {
  ctx.fillStyle = '#33302e';
  ctx.beginPath();
  ctx.moveTo(4, 6);
  ctx.lineTo(w * 0.45, 2);
  ctx.lineTo(w - 5, 5);
  ctx.lineTo(w - 2, h * 0.55);
  ctx.lineTo(w - 6, h - 3);
  ctx.lineTo(w * 0.35, h - 2);
  ctx.lineTo(3, h - 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#5c5853';
  ctx.fillRect(6, 6, w - 13, h - 13);

  // 断裂斜纹与外露钢筋
  ctx.strokeStyle = '#1d1a18';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(6 + rng() * (w - 12), 6);
    ctx.lineTo(6 + rng() * (w - 12), h - 6);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8b5336';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 5; i += 1) {
    const sx = 6 + rng() * (w - 12);
    const sy = 6 + rng() * (h - 12);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (rng() - 0.5) * 18, sy + (rng() - 0.5) * 18);
    ctx.stroke();
  }
}

/** 8. 感染巨茧/骨质菌柱：暗紫肉质脉冲轮廓、发光脓疱与有机纹理。 */
function paintBioCyst(ctx: CanvasRenderingContext2D, w: number, h: number, variant: number, rng: Rng): void {
  const cx = w / 2;
  const cy = h / 2;
  const grad = ctx.createRadialGradient(cx - w * 0.12, cy - h * 0.12, 4, cx, cy, Math.max(w, h) * 0.55);
  grad.addColorStop(0, variant % 2 === 0 ? '#7d338c' : '#8a2b62');
  grad.addColorStop(0.55, '#461a52');
  grad.addColorStop(1, '#200b26');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, w * 0.46, h * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16,4,22,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 发光感染脓疱节点
  for (let i = 0; i < 5; i += 1) {
    const px = w * 0.24 + rng() * (w * 0.52);
    const py = h * 0.24 + rng() * (h * 0.52);
    ctx.fillStyle = 'rgba(232,102,196,0.58)';
    ctx.beginPath();
    ctx.arc(px, py, 3 + rng() * 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
