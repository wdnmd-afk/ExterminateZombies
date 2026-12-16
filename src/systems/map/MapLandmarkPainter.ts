import { GAME_HEIGHT, GAME_WIDTH } from '../../constants';
import { rgba, type Rng } from './MapNoise';
import type { MapThemeDef } from './MapThemes';

/**
 * L2：各主题专属建筑地标与低对比度战术路面标记。
 * 每套主题拥有完全独立的空间结构与视觉记忆点，彻底消除「同地板换滤镜」的廉价感。
 */
export function paintBattlefieldLandmarks(
  ctx: CanvasRenderingContext2D,
  theme: MapThemeDef,
  rng: Rng,
): void {
  switch (theme.id) {
    case 'level_1':
      paintOutskirtsRoad(ctx, theme, rng);
      break;
    case 'level_2':
      paintAbandonedStation(ctx, theme, rng);
      break;
    case 'level_3':
      paintCityCrossroad(ctx, theme, rng);
      break;
    case 'level_4':
      paintDrainageCanals(ctx, theme, rng);
      break;
    case 'level_5':
      paintQuarantineClinic(ctx, theme, rng);
      break;
    case 'level_6':
      paintPortRailYard(ctx, theme, rng);
      break;
    case 'level_7':
      paintCollapsedStreet(ctx, theme, rng);
      break;
    case 'level_8':
      paintResearchHall(ctx, theme, rng);
      break;
    case 'level_9':
      paintIncineratorFurnace(ctx, theme, rng);
      break;
    case 'level_10':
      paintInfectionOutpost(ctx, theme, rng);
      break;
    case 'corridor':
      paintCorridorArmoredDeck(ctx, theme, rng);
      break;
    case 'highway_overpass':
      paintHighwayOverpass(ctx, theme, rng);
      break;
    case 'helipad_roof':
      paintHelipadRoof(ctx, theme);
      break;
    case 'subway_hub':
      paintSubwayHub(ctx, theme, rng);
      break;
    case 'military_depot':
      paintMilitaryDepot(ctx, theme, rng);
      break;
    case 'reactor_vault':
      paintReactorVault(ctx, theme);
      break;
    case 'hive_cathedral':
      paintHiveCathedral(ctx, theme, rng);
      break;
    case 'endless':
    default:
      paintContainmentArena(ctx, theme, rng);
      break;
  }
}

/** 公共工具：带黄黑斜纹的危险/装卸区。 */
function paintHazardZone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: number,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(16,14,12,0.52)';
  ctx.fillRect(x, y, w, h);
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = rgba(accent, 0.24);
  ctx.lineWidth = 6;
  for (let offset = -h; offset < w + h; offset += 24) {
    ctx.beginPath();
    ctx.moveTo(x + offset, y);
    ctx.lineTo(x + offset + h, y + h);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = rgba(accent, 0.42);
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

/** 公共工具：带碎石道砟、木枕阴影与双轨高光的铁路带。 */
function paintRailTrackBand(
  ctx: CanvasRenderingContext2D,
  yTop: number,
  bandHeight: number,
  rng: Rng,
): void {
  // 碎石道砟槽
  const grad = ctx.createLinearGradient(0, yTop, 0, yTop + bandHeight);
  grad.addColorStop(0, 'rgba(10,11,13,0.72)');
  grad.addColorStop(0.2, 'rgba(38,36,34,0.68)');
  grad.addColorStop(0.8, 'rgba(34,32,30,0.68)');
  grad.addColorStop(1, 'rgba(10,11,13,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, yTop, GAME_WIDTH, bandHeight);

  // 道砟碎石颗粒
  for (let i = 0; i < 460; i += 1) {
    const sx = rng() * GAME_WIDTH;
    const sy = yTop + 6 + rng() * (bandHeight - 12);
    ctx.fillStyle = rng() > 0.5 ? 'rgba(115,108,98,0.22)' : 'rgba(12,11,10,0.34)';
    ctx.fillRect(sx, sy, 2 + rng() * 3, 2 + rng() * 2);
  }

  const rail1 = yTop + Math.round(bandHeight * 0.28);
  const rail2 = yTop + Math.round(bandHeight * 0.72);

  // 枕木阴影与木纹
  for (let x = 8; x < GAME_WIDTH; x += 28) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x + 2, rail1 - 12, 9, rail2 - rail1 + 26);
    ctx.fillStyle = '#2d231c';
    ctx.fillRect(x, rail1 - 13, 8, rail2 - rail1 + 26);
    ctx.fillStyle = 'rgba(110,88,68,0.28)';
    ctx.fillRect(x + 1, rail1 - 12, 2, rail2 - rail1 + 24);
  }

  // 双钢轨（暗槽 + 锈体 + 顶部冷灰高光）
  for (const ry of [rail1, rail2]) {
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, ry + 3, GAME_WIDTH, 4);
    ctx.fillStyle = '#5c4b42';
    ctx.fillRect(0, ry - 2, GAME_WIDTH, 6);
    ctx.fillStyle = 'rgba(196,208,214,0.48)';
    ctx.fillRect(0, ry - 1, GAME_WIDTH, 2);
  }
}

/** 1. 郊外荒路：弯曲双车道柏油公路、碎石路肩、杂草丛与旧路基。 */
function paintOutskirtsRoad(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 宽阔破损沥青公路带（略带斜向弧度）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 290);
  ctx.bezierCurveTo(360, 260, 880, 355, GAME_WIDTH, 295);
  ctx.lineTo(GAME_WIDTH, 470);
  ctx.bezierCurveTo(880, 520, 360, 440, 0, 465);
  ctx.closePath();
  ctx.fillStyle = 'rgba(26,28,30,0.78)';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(82,74,56,0.36)';
  ctx.stroke();

  // 磨损黄色中心虚线
  ctx.strokeStyle = rgba(theme.accentColor, 0.34);
  ctx.lineWidth = 4;
  ctx.setLineDash([34, 24]);
  ctx.beginPath();
  ctx.moveTo(0, 378);
  ctx.bezierCurveTo(360, 350, 880, 438, GAME_WIDTH, 382);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 两侧旧检查站水泥地基
  for (const [bx, by, bw, bh] of [[42, 76, 286, 62], [876, 594, 348, 66]] as const) {
    ctx.fillStyle = 'rgba(42,46,42,0.72)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.strokeStyle = rgba(theme.accentColor, 0.2);
    ctx.lineWidth = 1;
    for (let x = bx + 28; x < bx + bw; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, by + 2);
      ctx.lineTo(x, by + bh - 2);
      ctx.stroke();
    }
  }

  // 自然暗绿杂草簇（带柔边，不再是生硬三角形）
  for (let i = 0; i < 65; i += 1) {
    const gx = 28 + rng() * (GAME_WIDTH - 56);
    const gy = rng() < 0.5 ? 28 + rng() * 220 : 500 + rng() * 190;
    ctx.fillStyle = rng() > 0.4 ? 'rgba(42,58,36,0.5)' : 'rgba(66,74,44,0.34)';
    ctx.beginPath();
    ctx.ellipse(gx, gy, 10 + rng() * 18, 5 + rng() * 10, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 2. 废车站编组场：双线铁路道砟、中央维修月台、广播站圆环底座与两侧油桶危险区。 */
function paintAbandonedStation(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  paintRailTrackBand(ctx, 92, 116, rng);
  paintRailTrackBand(ctx, 512, 116, rng);

  // 中央混凝土维修月台（带边缘台阶阴影与黄色安全线）
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(92, 240, GAME_WIDTH - 184, 240);
  ctx.fillStyle = 'rgba(48,53,58,0.72)';
  ctx.fillRect(96, 244, GAME_WIDTH - 192, 232);
  ctx.strokeStyle = rgba(theme.accentColor, 0.34);
  ctx.lineWidth = 3;
  ctx.strokeRect(108, 256, GAME_WIDTH - 216, 208);

  // 月台中央校准十字与出生圆环
  ctx.strokeStyle = rgba(theme.accentColor, 0.32);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(GAME_WIDTH / 2, GAME_HEIGHT / 2, 52, 0, Math.PI * 2);
  ctx.moveTo(GAME_WIDTH / 2 - 68, GAME_HEIGHT / 2);
  ctx.lineTo(GAME_WIDTH / 2 + 68, GAME_HEIGHT / 2);
  ctx.moveTo(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 68);
  ctx.lineTo(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 68);
  ctx.stroke();

  // 左右油桶高危装卸槽
  paintHazardZone(ctx, 204, 298, 132, 124, theme.accentColor);
  paintHazardZone(ctx, 944, 298, 132, 124, theme.accentColor);
}

/** 3. 封锁城区十字路口：人行道高差阴影、双向沥青道路、磨损斑马线与井盖。 */
function paintCityCrossroad(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 四角人行道地砖块（带路沿石高光与排水沟阴影）
  const corners = [
    [20, 20, 440, 195],
    [820, 20, 440, 195],
    [20, 505, 440, 195],
    [820, 505, 440, 195],
  ] as const;
  for (const [cx, cy, cw, ch] of corners) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(cx - 2, cy - 2, cw + 6, ch + 6);
    ctx.fillStyle = 'rgba(54,57,62,0.76)';
    ctx.fillRect(cx, cy, cw, ch);
    ctx.strokeStyle = 'rgba(130,136,144,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx + 2, cy + 2, cw - 4, ch - 4);
  }

  // 横纵主干道双黄线
  ctx.strokeStyle = rgba(theme.accentColor, 0.36);
  ctx.lineWidth = 3;
  ctx.setLineDash([42, 26]);
  ctx.beginPath();
  ctx.moveTo(40, GAME_HEIGHT / 2);
  ctx.lineTo(440, GAME_HEIGHT / 2);
  ctx.moveTo(840, GAME_HEIGHT / 2);
  ctx.lineTo(GAME_WIDTH - 40, GAME_HEIGHT / 2);
  ctx.moveTo(GAME_WIDTH / 2, 40);
  ctx.lineTo(GAME_WIDTH / 2, 200);
  ctx.moveTo(GAME_WIDTH / 2, 520);
  ctx.lineTo(GAME_WIDTH / 2, GAME_HEIGHT - 40);
  ctx.stroke();
  ctx.setLineDash([]);

  // 四组磨损斑马线
  ctx.fillStyle = 'rgba(218,214,200,0.18)';
  for (let i = 0; i < 7; i += 1) {
    ctx.fillRect(485 + i * 44, 212, 24, 52);
    ctx.fillRect(485 + i * 44, 456, 24, 52);
    ctx.fillRect(422, 250 + i * 32, 48, 16);
    ctx.fillRect(810, 250 + i * 32, 48, 16);
  }

  // 下水道圆井盖
  for (const [mx, my] of [[540, 320], [745, 410], [280, 360], [1000, 360]] as const) {
    ctx.fillStyle = 'rgba(18,20,22,0.85)';
    ctx.beginPath();
    ctx.arc(mx, my, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(128,134,142,0.34)';
    ctx.lineWidth = 2;
    ctx.stroke();
    void rng;
  }
}

/** 4. 地下排水渠：四条深绿渐变水渠、水波反光与锈蚀横跨格栅桥。 */
function paintDrainageCanals(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  const canalXs = [220, 500, 780, 1060];
  for (const cx of canalXs) {
    // 渠壁阴影与深水渐变
    const grad = ctx.createLinearGradient(cx - 52, 0, cx + 52, 0);
    grad.addColorStop(0, 'rgba(6,12,15,0.88)');
    grad.addColorStop(0.22, 'rgba(16,38,44,0.82)');
    grad.addColorStop(0.5, 'rgba(24,58,64,0.78)');
    grad.addColorStop(0.78, 'rgba(16,38,44,0.82)');
    grad.addColorStop(1, 'rgba(6,12,15,0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 50, 26, 100, GAME_HEIGHT - 52);

    // 混凝土护岸边
    ctx.strokeStyle = rgba(theme.accentColor, 0.34);
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 50, 26, 100, GAME_HEIGHT - 52);

    // 锈蚀钢格栅检修桥（上中下三段）
    for (const by of [140, 330, 520]) {
      ctx.fillStyle = 'rgba(38,46,48,0.84)';
      ctx.fillRect(cx - 54, by, 108, 60);
      ctx.strokeStyle = 'rgba(10,14,16,0.6)';
      ctx.lineWidth = 2;
      for (let gx = cx - 46; gx <= cx + 46; gx += 12) {
        ctx.beginPath();
        ctx.moveTo(gx, by + 4);
        ctx.lineTo(gx, by + 56);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(theme.detailColor, 0.4);
      ctx.strokeRect(cx - 54, by, 108, 60);
    }

    // 水面微弱流动高光纹
    ctx.strokeStyle = 'rgba(126,214,224,0.14)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 14; i += 1) {
      const wy = 40 + rng() * (GAME_HEIGHT - 80);
      const wx = cx - 32 + rng() * 64;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx, wy + 12 + rng() * 18);
      ctx.stroke();
    }
  }
}

/** 5. 临时检疫分诊所：环氧隔离区、黄黑防疫线、四角医疗十字与分诊编号。 */
function paintQuarantineClinic(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 中央隔离区围框
  ctx.strokeStyle = rgba(theme.accentColor, 0.3);
  ctx.lineWidth = 4;
  ctx.strokeRect(96, 76, GAME_WIDTH - 192, GAME_HEIGHT - 152);
  ctx.strokeStyle = 'rgba(220,174,64,0.28)';
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 12]);
  ctx.strokeRect(122, 102, GAME_WIDTH - 244, GAME_HEIGHT - 204);
  ctx.setLineDash([]);

  // 四角分诊医疗十字（带底圈）
  for (const [cx, cy] of [[250, 190], [1030, 190], [250, 530], [1030, 530]] as const) {
    ctx.fillStyle = 'rgba(20,30,30,0.48)';
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(198,224,218,0.16)';
    ctx.fillRect(cx - 30, cy - 9, 60, 18);
    ctx.fillRect(cx - 9, cy - 30, 18, 60);
    ctx.strokeStyle = 'rgba(198,224,218,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 中央消毒喷淋地漏格
  ctx.fillStyle = 'rgba(10,14,16,0.58)';
  ctx.fillRect(GAME_WIDTH / 2 - 44, GAME_HEIGHT / 2 - 44, 88, 88);
  ctx.strokeStyle = rgba(theme.detailColor, 0.34);
  ctx.lineWidth = 2;
  for (let y = GAME_HEIGHT / 2 - 36; y <= GAME_HEIGHT / 2 + 36; y += 12) {
    ctx.beginPath();
    ctx.moveTo(GAME_WIDTH / 2 - 38, y);
    ctx.lineTo(GAME_WIDTH / 2 + 38, y);
    ctx.stroke();
  }
  void rng;
}

/** 6. 港口货运场：双吊车轨、集装箱泊位编号框与重油污斑。 */
function paintPortRailYard(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  paintRailTrackBand(ctx, 112, 86, rng);
  paintRailTrackBand(ctx, 532, 86, rng);

  // 集装箱泊位标线框
  ctx.strokeStyle = rgba(theme.accentColor, 0.28);
  ctx.lineWidth = 2;
  for (let x = 110; x < GAME_WIDTH - 140; x += 220) {
    ctx.strokeRect(x, 248, 168, 86);
    ctx.strokeRect(x, 392, 168, 86);
    ctx.beginPath();
    ctx.moveTo(x, 248);
    ctx.lineTo(x + 22, 248);
    ctx.moveTo(x + 146, 334);
    ctx.lineTo(x + 168, 334);
    ctx.stroke();
  }
}

/** 7. 塌陷商业街：贯穿中央的路面塌陷裂谷（视觉深缝与碎砖边）+ 倾斜商业地砖。 */
function paintCollapsedStreet(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 道路基线
  paintCityCrossroad(ctx, theme, rng);

  // 斜向贯穿的视觉塌陷大裂缝（不挡通行，制造强烈废墟纵深感）
  ctx.save();
  ctx.strokeStyle = 'rgba(8,7,9,0.78)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(140, 120);
  ctx.lineTo(390, 260);
  ctx.lineTo(540, 310);
  ctx.lineTo(740, 420);
  ctx.lineTo(1060, 590);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(116,104,90,0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(136, 126);
  ctx.lineTo(386, 266);
  ctx.lineTo(536, 316);
  ctx.lineTo(736, 426);
  ctx.lineTo(1056, 596);
  ctx.stroke();
  ctx.restore();
}

/** 8. 生物研究站大厅：洁净区冷蓝光带、电缆地槽与四个实验舱基座。 */
function paintResearchHall(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 中心冷蓝导引通道
  ctx.fillStyle = rgba(theme.accentColor, 0.08);
  ctx.fillRect(80, GAME_HEIGHT / 2 - 54, GAME_WIDTH - 160, 108);
  ctx.strokeStyle = rgba(theme.accentColor, 0.34);
  ctx.lineWidth = 2;
  ctx.strokeRect(80, GAME_HEIGHT / 2 - 54, GAME_WIDTH - 160, 108);

  // 方向箭头导引
  ctx.fillStyle = rgba(theme.accentColor, 0.16);
  for (let x = 160; x < GAME_WIDTH - 160; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, GAME_HEIGHT / 2 - 18);
    ctx.lineTo(x + 24, GAME_HEIGHT / 2);
    ctx.lineTo(x, GAME_HEIGHT / 2 + 18);
    ctx.lineTo(x + 8, GAME_HEIGHT / 2);
    ctx.closePath();
    ctx.fill();
  }

  // 四座实验舱基座
  for (const [cx, cy] of [[440, 200], [840, 200], [440, 520], [840, 520]] as const) {
    ctx.fillStyle = 'rgba(12,24,30,0.62)';
    ctx.fillRect(cx - 64, cy - 48, 128, 96);
    ctx.strokeStyle = rgba(theme.accentColor, 0.38);
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 64, cy - 48, 128, 96);
    ctx.strokeStyle = rgba(theme.detailColor, 0.28);
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();
  }
  void rng;
}

/** 9. 工业焚化厂：中央炽热炉栅、槽下橙红余烬渐变与高温警戒边。 */
function paintIncineratorFurnace(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 炉膛深槽余烬红光底色
  const glow = ctx.createLinearGradient(0, 236, 0, 484);
  glow.addColorStop(0, 'rgba(18,10,8,0.92)');
  glow.addColorStop(0.5, 'rgba(116,42,16,0.52)');
  glow.addColorStop(1, 'rgba(18,10,8,0.92)');
  ctx.fillStyle = glow;
  ctx.fillRect(24, 236, GAME_WIDTH - 48, 248);

  // 厚重铁炉栅（暗边 + 顶部金属微光）
  for (let x = 44; x < GAME_WIDTH - 36; x += 28) {
    ctx.fillStyle = '#1d1614';
    ctx.fillRect(x, 242, 10, 236);
    ctx.fillStyle = 'rgba(160,116,92,0.22)';
    ctx.fillRect(x + 1, 242, 2, 236);
  }
  ctx.strokeStyle = rgba(theme.accentColor, 0.45);
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 236, GAME_WIDTH - 48, 248);

  // 散落炽热余烬微点
  for (let i = 0; i < 60; i += 1) {
    const ex = 40 + rng() * (GAME_WIDTH - 80);
    const ey = 248 + rng() * 224;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,152,64,0.48)' : 'rgba(255,86,36,0.38)';
    ctx.beginPath();
    ctx.arc(ex, ey, 1.5 + rng() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** 10. 感染源前哨：龟裂地面、向外辐射的有机菌丝脉络与紫红核心巢坑。 */
function paintInfectionOutpost(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;

  // 放射性有机菌丝脉络
  for (let i = 0; i < 16; i += 1) {
    const angle = (Math.PI * 2 * i) / 16 + (rng() - 0.5) * 0.2;
    ctx.strokeStyle = rgba(theme.accentColor, 0.22);
    ctx.lineWidth = 2 + rng() * 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const midR = 160 + rng() * 140;
    const endR = 320 + rng() * 220;
    ctx.quadraticCurveTo(
      cx + Math.cos(angle + 0.18) * midR,
      cy + Math.sin(angle + 0.18) * midR * 0.65,
      cx + Math.cos(angle) * endR,
      cy + Math.sin(angle) * endR * 0.62,
    );
    ctx.stroke();
  }

  // 中心腐化巢坑渐变
  const pit = ctx.createRadialGradient(cx, cy, 18, cx, cy, 170);
  pit.addColorStop(0, 'rgba(96,24,116,0.72)');
  pit.addColorStop(0.55, 'rgba(54,18,68,0.42)');
  pit.addColorStop(1, 'rgba(24,12,32,0)');
  ctx.fillStyle = pit;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 180, 128, 0, 0, Math.PI * 2);
  ctx.fill();

  for (let ring = 0; ring < 4; ring += 1) {
    ctx.strokeStyle = rgba(theme.accentColor, 0.28 - ring * 0.05);
    ctx.lineWidth = 2.5 - ring * 0.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 85 + ring * 95, 60 + ring * 64, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** 11. 无尽隔离防区：双重战术收容框、四角警示三角与编号停机标线。 */
function paintContainmentArena(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  ctx.strokeStyle = rgba(theme.accentColor, 0.34);
  ctx.lineWidth = 3;
  ctx.strokeRect(104, 82, GAME_WIDTH - 208, GAME_HEIGHT - 164);
  ctx.strokeStyle = rgba(theme.detailColor, 0.26);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([20, 14]);
  ctx.strokeRect(132, 108, GAME_WIDTH - 264, GAME_HEIGHT - 216);
  ctx.setLineDash([]);

  // 中心收容十字圈
  ctx.strokeStyle = rgba(theme.accentColor, 0.26);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(GAME_WIDTH / 2, GAME_HEIGHT / 2, 74, 0, Math.PI * 2);
  ctx.stroke();

  paintHazardZone(ctx, 118, 96, 92, 64, theme.accentColor);
  paintHazardZone(ctx, GAME_WIDTH - 210, GAME_HEIGHT - 160, 92, 64, theme.accentColor);
  void rng;
}

/** 12. 通道装甲走廊：三横道金属甲板、上下补给滑轨灯光、左缘激光警戒门与右缘隔离闸门。 */
function paintCorridorArmoredDeck(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 上下两条补给滑轨暗槽（y=0..240 与 y=480..720）
  ctx.fillStyle = 'rgba(10,16,18,0.42)';
  ctx.fillRect(20, 20, GAME_WIDTH - 40, 218);
  ctx.fillRect(20, 482, GAME_WIDTH - 40, 218);

  // 上下滑轨中心导轨线
  for (const railY of [130, 590]) {
    ctx.fillStyle = 'rgba(8,12,14,0.72)';
    ctx.fillRect(260, railY - 10, GAME_WIDTH - 280, 20);
    ctx.strokeStyle = rgba(theme.accentColor, 0.28);
    ctx.lineWidth = 2;
    ctx.setLineDash([28, 18]);
    ctx.beginPath();
    ctx.moveTo(260, railY);
    ctx.lineTo(GAME_WIDTH - 24, railY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 三横道装甲分隔梁（y=240 / 480）
  for (const y of [240, 480]) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(20, y - 5, GAME_WIDTH - 40, 10);
    ctx.strokeStyle = rgba(theme.accentColor, 0.45);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(GAME_WIDTH - 20, y);
    ctx.stroke();
  }

  // 主通道向左推进箭头（提示尸潮方向）
  ctx.fillStyle = 'rgba(220,104,84,0.12)';
  for (let x = 340; x < GAME_WIDTH - 120; x += 130) {
    ctx.beginPath();
    ctx.moveTo(x, 360);
    ctx.lineTo(x + 30, 326);
    ctx.lineTo(x + 42, 326);
    ctx.lineTo(x + 12, 360);
    ctx.lineTo(x + 42, 394);
    ctx.lineTo(x + 30, 394);
    ctx.closePath();
    ctx.fill();
  }

  // 左侧防线驻守区与红色激光警戒线（x≈56）
  ctx.fillStyle = rgba(theme.accentColor, 0.08);
  ctx.fillRect(64, 20, 190, GAME_HEIGHT - 40);
  paintHazardZone(ctx, 48, 22, 16, GAME_HEIGHT - 44, 0xe05548);

  // 右侧破损隔离闸门（尸潮入口）
  paintHazardZone(ctx, GAME_WIDTH - 36, 246, 16, 228, 0xe05548);
  void rng;
}

/** M3 新增主题 1：断桥高架高速 */
function paintHighwayOverpass(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 三车道高速标线与混凝土护栏带
  ctx.fillStyle = 'rgba(42,46,52,0.82)';
  ctx.fillRect(20, 20, GAME_WIDTH - 40, 56);
  ctx.fillRect(20, GAME_HEIGHT - 76, GAME_WIDTH - 40, 56);
  ctx.strokeStyle = rgba(theme.accentColor, 0.4);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(20, 82);
  ctx.lineTo(GAME_WIDTH - 20, 82);
  ctx.moveTo(20, GAME_HEIGHT - 82);
  ctx.lineTo(GAME_WIDTH - 20, GAME_HEIGHT - 82);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(224,220,206,0.28)';
  ctx.lineWidth = 3;
  ctx.setLineDash([44, 34]);
  for (const laneY of [260, 460]) {
    ctx.beginPath();
    ctx.moveTo(30, laneY);
    ctx.lineTo(GAME_WIDTH - 30, laneY);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 桥面伸缩钢缝
  for (const fx of [360, 920]) {
    ctx.fillStyle = 'rgba(12,14,16,0.72)';
    ctx.fillRect(fx - 5, 76, 10, GAME_HEIGHT - 152);
    ctx.strokeStyle = 'rgba(150,158,166,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fx - 5, 76, 10, GAME_HEIGHT - 152);
  }
  void rng;
}

/** M3 新增主题 2：医院楼顶停机坪 */
function paintHelipadRoof(ctx: CanvasRenderingContext2D, theme: MapThemeDef): void {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  // 八角停机坪厚涂水泥台
  ctx.fillStyle = 'rgba(40,46,54,0.74)';
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = rgba(theme.accentColor, 0.45);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(232,232,226,0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, Math.PI * 2);
  ctx.stroke();

  // 中央 H 停机标识
  ctx.fillStyle = rgba(theme.accentColor, 0.34);
  ctx.fillRect(cx - 56, cy - 72, 22, 144);
  ctx.fillRect(cx + 34, cy - 72, 22, 144);
  ctx.fillRect(cx - 34, cy - 12, 68, 24);

  // 四角屋顶设备平台与着陆灯座
  for (const [lx, ly] of [[380, 180], [900, 180], [380, 540], [900, 540]] as const) {
    ctx.fillStyle = 'rgba(18,22,26,0.85)';
    ctx.beginPath();
    ctx.arc(lx, ly, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(110,231,183,0.65)';
    ctx.beginPath();
    ctx.arc(lx, ly, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** M3 新增主题 3：废弃地铁换乘厅 */
function paintSubwayHub(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 东西向地铁轨道坑槽在最上下缘，中央为拼砖站厅
  paintRailTrackBand(ctx, 22, 82, rng);
  paintRailTrackBand(ctx, GAME_HEIGHT - 104, 82, rng);

  // 站台黄色安全线与盲道纹
  for (const sy of [112, GAME_HEIGHT - 120]) {
    ctx.fillStyle = rgba(theme.accentColor, 0.42);
    ctx.fillRect(24, sy, GAME_WIDTH - 48, 8);
  }

  // 站厅中央大厅拼色地毯石框
  ctx.strokeStyle = rgba(theme.detailColor, 0.36);
  ctx.lineWidth = 3;
  ctx.strokeRect(180, 170, GAME_WIDTH - 360, GAME_HEIGHT - 340);
}

/** M3 新增主题 4：军械防线营地 */
function paintMilitaryDepot(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  // 装甲车停放区与十字行军道
  ctx.fillStyle = 'rgba(30,35,28,0.62)';
  ctx.fillRect(20, GAME_HEIGHT / 2 - 72, GAME_WIDTH - 40, 144);
  ctx.fillRect(GAME_WIDTH / 2 - 84, 20, 168, GAME_HEIGHT - 40);

  paintHazardZone(ctx, 130, 120, 160, 100, theme.accentColor);
  paintHazardZone(ctx, GAME_WIDTH - 290, GAME_HEIGHT - 220, 160, 100, theme.accentColor);

  // 装甲履带压痕
  ctx.strokeStyle = 'rgba(10,12,9,0.34)';
  ctx.lineWidth = 10;
  ctx.setLineDash([6, 6]);
  for (const ty of [324, 396]) {
    ctx.beginPath();
    ctx.moveTo(40, ty);
    ctx.lineTo(GAME_WIDTH - 40, ty);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  void rng;
}

/** M3 新增主题 5：地下反应堆密室 */
function paintReactorVault(ctx: CanvasRenderingContext2D, theme: MapThemeDef): void {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;

  // 四向粗电缆导槽
  for (const [rx, ry, rw, rh] of [
    [20, cy - 26, GAME_WIDTH - 40, 52],
    [cx - 26, 20, 52, GAME_HEIGHT - 40],
  ] as const) {
    ctx.fillStyle = 'rgba(8,14,18,0.72)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = rgba(theme.accentColor, 0.3);
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);
  }

  // 中央冷却池青光环
  const pool = ctx.createRadialGradient(cx, cy, 16, cx, cy, 124);
  pool.addColorStop(0, 'rgba(72,226,245,0.42)');
  pool.addColorStop(0.6, 'rgba(26,96,116,0.36)');
  pool.addColorStop(1, 'rgba(12,24,30,0)');
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = rgba(theme.accentColor, 0.5);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, 0, Math.PI * 2);
  ctx.stroke();
}

/** M3 新增主题 6：终局母巢深渊 */
function paintHiveCathedral(ctx: CanvasRenderingContext2D, theme: MapThemeDef, rng: Rng): void {
  paintInfectionOutpost(ctx, theme, rng);
  // 额外叠加崩塌钢拱梁骨架残骸与深渊裂纹
  ctx.strokeStyle = 'rgba(20,10,26,0.72)';
  ctx.lineWidth = 10;
  for (const offset of [-320, 320]) {
    ctx.beginPath();
    ctx.moveTo(GAME_WIDTH / 2 + offset, 24);
    ctx.lineTo(GAME_WIDTH / 2 + offset * 0.65, GAME_HEIGHT - 24);
    ctx.stroke();
  }
}
