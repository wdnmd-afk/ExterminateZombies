import { GAME_HEIGHT, GAME_WIDTH } from '../../constants';
import { fbm2D, hashSeedInt, hexToRgb, mixRgb, rgba, type Rng } from './MapNoise';
import type { MapThemeDef } from './MapThemes';

/**
 * L0 + L1：宏观分形地表与材质肌理绘制器。
 *
 * 为保证切关烘焙耗时稳定在 10–25ms，FBM 分形底图按 1/4 分辨率（320×180）
 * 生成离屏缓冲后再双线性放大绘制到 1280×720 画布，接着叠加高清晰度的板缝、
 * 沥青砾石、金属铆钉或湿滑反光等微观肌理。
 */
export function paintBattlefieldSurface(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  seedKey: string,
  rng: Rng,
): void {
  paintMacroNoiseTerrain(ctx, theme, seedKey);
  paintSurfaceMicroTexture(ctx, theme, rng);
}

function paintMacroNoiseTerrain(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  seedKey: string,
): void {
  ctx.fillStyle = rgba(theme.baseColor, 1);
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // 仅在浏览器环境具备离屏 canvas 创建能力时渲染像素级 FBM 底图；测试桩环境平滑降级为大色块叠加。
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const lowW = 320;
    const lowH = 180;
    const offscreen = document.createElement('canvas');
    offscreen.width = lowW;
    offscreen.height = lowH;
    const lowCtx = offscreen.getContext('2d');
    if (lowCtx && typeof lowCtx.createImageData === 'function') {
      const image = lowCtx.createImageData(lowW, lowH);
      const data = image.data;
      const baseRgb = hexToRgb(theme.baseColor);
      const midRgb = hexToRgb(theme.midColor);
      const detailRgb = hexToRgb(theme.detailColor);
      const seed = hashSeedInt(`${seedKey}:terrain`);
      const scale = Math.max(8, theme.noiseScale / 4);
      const strength = theme.noiseStrength;

      for (let y = 0; y < lowH; y += 1) {
        const ny = y / scale;
        for (let x = 0; x < lowW; x += 1) {
          const n = fbm2D(x / scale, ny, seed, 3);
          const ridge = fbm2D(x / (scale * 0.45), y / (scale * 0.45), seed + 7919, 2);
          const t = Math.max(0, Math.min(1, (n - 0.25) * 1.45 * strength));
          let color = mixRgb(baseRgb, midRgb, t);
          if (ridge > 0.68) {
            color = mixRgb(color, detailRgb, (ridge - 0.68) * 0.55 * strength);
          }
          const idx = (y * lowW + x) * 4;
          data[idx] = color.r;
          data[idx + 1] = color.g;
          data[idx + 2] = color.b;
          data[idx + 3] = 255;
        }
      }
      lowCtx.putImageData(image, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offscreen, 0, 0, GAME_WIDTH, GAME_HEIGHT);
      ctx.restore();
      return;
    }
  }

  // 无 DOM 离屏缓冲时的程序化色块降级
  const seed = hashSeedInt(`${seedKey}:fallback`);
  for (let i = 0; i < 42; i += 1) {
    const px = ((seed + i * 263) % (GAME_WIDTH - 120)) + 40;
    const py = ((seed + i * 191) % (GAME_HEIGHT - 100)) + 40;
    const rw = 60 + ((i * 37) % 120);
    const rh = 36 + ((i * 29) % 80);
    ctx.fillStyle = rgba(theme.midColor, 0.28);
    ctx.fillRect(px, py, rw, rh);
  }
}

function paintSurfaceMicroTexture(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  switch (theme.surface) {
    case 'clinic_tile':
    case 'lab_panel':
    case 'subway_tile':
      paintTiledFloor(ctx, theme, theme.surface === 'subway_tile' ? 48 : 64, rng);
      break;
    case 'port_concrete':
    case 'ballast_concrete':
    case 'containment_slab':
    case 'helipad_roof':
    case 'military_pad':
      paintConcreteSlabs(ctx, theme, 96, rng);
      break;
    case 'corridor_deck':
    case 'reactor_plate':
    case 'scorched_steel':
      paintSteelDeckPlates(ctx, theme, rng);
      break;
    case 'asphalt_city':
    case 'highway_deck':
    case 'rubble_street':
      paintAsphaltGrain(ctx, theme, rng);
      break;
    case 'dirt_road':
    case 'wet_drainage':
      paintOrganicSoilGrain(ctx, theme, rng);
      break;
    case 'bio_corrupted':
    case 'hive_abyss':
      paintBioCrustGrain(ctx, theme, rng);
      break;
  }
}

function paintTiledFloor(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  tileSize: number,
  rng: Rng,
): void {
  // 轻微明暗交替的拼砖与接缝，避免单调纯色，同时明度差极克制。
  for (let y = 20; y < GAME_HEIGHT - 20; y += tileSize) {
    for (let x = 20; x < GAME_WIDTH - 20; x += tileSize) {
      const jitter = rng();
      if (jitter > 0.62) {
        ctx.fillStyle = rgba(theme.midColor, 0.16);
        ctx.fillRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
      } else if (jitter < 0.18) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
      }
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 20; x <= GAME_WIDTH - 20; x += tileSize) {
    ctx.moveTo(x, 20);
    ctx.lineTo(x, GAME_HEIGHT - 20);
  }
  for (let y = 20; y <= GAME_HEIGHT - 20; y += tileSize) {
    ctx.moveTo(20, y);
    ctx.lineTo(GAME_WIDTH - 20, y);
  }
  ctx.stroke();

  // 砖面细微高光边缘（西北来光）
  ctx.strokeStyle = rgba(theme.detailColor, 0.1);
  ctx.beginPath();
  for (let x = 20; x < GAME_WIDTH - 20; x += tileSize) {
    ctx.moveTo(x + 1, 20);
    ctx.lineTo(x + 1, GAME_HEIGHT - 20);
  }
  ctx.stroke();
}

function paintConcreteSlabs(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  slabSize: number,
  rng: Rng,
): void {
  // 大块现浇混凝土伸缩缝 + 随机微裂角
  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 32; x < GAME_WIDTH - 20; x += slabSize) {
    ctx.moveTo(x, 20);
    ctx.lineTo(x, GAME_HEIGHT - 20);
  }
  for (let y = 32; y < GAME_HEIGHT - 20; y += slabSize) {
    ctx.moveTo(20, y);
    ctx.lineTo(GAME_WIDTH - 20, y);
  }
  ctx.stroke();

  ctx.strokeStyle = rgba(theme.detailColor, 0.12);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 32; x < GAME_WIDTH - 20; x += slabSize) {
    ctx.moveTo(x + 1.5, 20);
    ctx.lineTo(x + 1.5, GAME_HEIGHT - 20);
  }
  ctx.stroke();

  // 水泥面细颗粒斑点
  for (let i = 0; i < 420; i += 1) {
    const x = 22 + rng() * (GAME_WIDTH - 44);
    const y = 22 + rng() * (GAME_HEIGHT - 44);
    const light = rng() > 0.5;
    ctx.fillStyle = light ? rgba(theme.detailColor, 0.12) : 'rgba(0,0,0,0.16)';
    ctx.fillRect(x, y, 1 + rng() * 2.5, 1 + rng() * 2.5);
  }
}

function paintSteelDeckPlates(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  const plateW = 128;
  const plateH = 80;
  ctx.strokeStyle = 'rgba(0,0,0,0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let y = 20; y < GAME_HEIGHT - 20; y += plateH) {
    const stagger = (Math.floor((y - 20) / plateH) % 2) * (plateW / 2);
    ctx.moveTo(20, y);
    ctx.lineTo(GAME_WIDTH - 20, y);
    for (let x = 20 + stagger; x < GAME_WIDTH - 20; x += plateW) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, Math.min(GAME_HEIGHT - 20, y + plateH));
    }
  }
  ctx.stroke();

  // 钢板四角铆钉与微弱金属拉丝高光
  ctx.fillStyle = rgba(theme.detailColor, 0.24);
  for (let y = 20; y < GAME_HEIGHT - 28; y += plateH) {
    const stagger = (Math.floor((y - 20) / plateH) % 2) * (plateW / 2);
    for (let x = 20 + stagger; x < GAME_WIDTH - 28; x += plateW) {
      ctx.fillRect(x + 6, y + 6, 3, 3);
      ctx.fillRect(x + plateW - 9, y + 6, 3, 3);
      ctx.fillRect(x + 6, y + plateH - 9, 3, 3);
      ctx.fillRect(x + plateW - 9, y + plateH - 9, 3, 3);
    }
  }

  for (let i = 0; i < 240; i += 1) {
    const x = 24 + rng() * (GAME_WIDTH - 48);
    const y = 24 + rng() * (GAME_HEIGHT - 48);
    ctx.fillStyle = rgba(theme.detailColor, 0.08 + rng() * 0.07);
    ctx.fillRect(x, y, 8 + rng() * 24, 1);
  }
}

function paintAsphaltGrain(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  // 沥青骨料细砂颗粒
  for (let i = 0; i < 950; i += 1) {
    const x = 20 + rng() * (GAME_WIDTH - 40);
    const y = 20 + rng() * (GAME_HEIGHT - 40);
    const bright = rng() > 0.55;
    ctx.fillStyle = bright ? rgba(theme.detailColor, 0.14) : 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }
}

function paintOrganicSoilGrain(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  for (let i = 0; i < 650; i += 1) {
    const x = 20 + rng() * (GAME_WIDTH - 40);
    const y = 20 + rng() * (GAME_HEIGHT - 40);
    const r = 1 + rng() * 2.2;
    ctx.fillStyle = rng() > 0.45 ? rgba(theme.detailColor, 0.15) : 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintBioCrustGrain(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  // 腐化有机菌斑与暗色脉络颗粒
  for (let i = 0; i < 180; i += 1) {
    const x = 24 + rng() * (GAME_WIDTH - 48);
    const y = 24 + rng() * (GAME_HEIGHT - 48);
    const rx = 6 + rng() * 22;
    const ry = 4 + rng() * 14;
    ctx.fillStyle = rng() > 0.5 ? rgba(theme.detailColor, 0.14) : 'rgba(12,4,18,0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}
