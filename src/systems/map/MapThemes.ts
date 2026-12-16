/**
 * 战场 Canvas 烘焙主题与章节气候氛围配置表。
 *
 * 所有底色严格遵循低明度暗调原则（`relativeLuminance <= 0.30`），
 * 为红圈预警、子弹拖尾、感染体轮廓与补给掉落留出清晰的视觉对比度。
 */

export type MapSurfaceKind =
  | 'dirt_road'
  | 'ballast_concrete'
  | 'asphalt_city'
  | 'wet_drainage'
  | 'clinic_tile'
  | 'port_concrete'
  | 'rubble_street'
  | 'lab_panel'
  | 'scorched_steel'
  | 'bio_corrupted'
  | 'containment_slab'
  | 'corridor_deck'
  | 'highway_deck'
  | 'helipad_roof'
  | 'subway_tile'
  | 'military_pad'
  | 'reactor_plate'
  | 'hive_abyss';

export type ChapterMood = 'dusk' | 'night_alert' | 'crisis';

export interface MapLightDef {
  x: number;
  y: number;
  radius: number;
  color: number;
  alpha: number;
}

export interface MapThemeDef {
  id: string;
  label: string;
  surface: MapSurfaceKind;
  /** 主底色（最暗大面积地表）。 */
  baseColor: number;
  /** 次底色（噪声高地/铺装块变化）。 */
  midColor: number;
  /** 磨损/细节高光色（裂纹、石砾、金属边）。 */
  detailColor: number;
  /** 战术标线与特征色（标线、警戒带、导引符）。 */
  accentColor: number;
  /** 边界墙体底色。 */
  borderColor: number;
  /** 噪声宏观尺度（像素）。 */
  noiseScale: number;
  /** 噪声明暗对比强度（0~1）。 */
  noiseStrength: number;
  /** 叙事磨损密度（裂纹、胎痕、血渍、碎石的缩放倍率）。 */
  wearDensity: number;
  /** 主题局部氛围光点（路灯、应急灯、炉火、反应堆、母巢等）。 */
  lights: readonly MapLightDef[];
  /** 四角暗角强度（0~0.55）。 */
  vignetteAlpha: number;
}

/** 既有 10 关 + 无尽 + 通道 + M3 新增 6 套中后期独立主题，合计 18 套完整定义。 */
export const MAP_THEMES: Record<string, MapThemeDef> = {
  level_1: {
    id: 'level_1',
    label: '郊外荒路',
    surface: 'dirt_road',
    baseColor: 0x1c211b,
    midColor: 0x293025,
    detailColor: 0x5c5340,
    accentColor: 0x9c8b5c,
    borderColor: 0x111510,
    noiseScale: 68,
    noiseStrength: 0.72,
    wearDensity: 1.0,
    lights: [
      { x: 240, y: 120, radius: 190, color: 0xffc982, alpha: 0.08 },
      { x: 1020, y: 590, radius: 210, color: 0xffc982, alpha: 0.08 },
    ],
    vignetteAlpha: 0.34,
  },
  level_2: {
    id: 'level_2',
    label: '废车站编组场',
    surface: 'ballast_concrete',
    baseColor: 0x1f2225,
    midColor: 0x2d3236,
    detailColor: 0x5d6469,
    accentColor: 0xc29848,
    borderColor: 0x121417,
    noiseScale: 54,
    noiseStrength: 0.65,
    wearDensity: 1.15,
    lights: [
      { x: 350, y: 300, radius: 170, color: 0x8fe8ff, alpha: 0.08 },
      { x: 930, y: 420, radius: 170, color: 0x8fe8ff, alpha: 0.08 },
      { x: 640, y: 360, radius: 230, color: 0xffe0a0, alpha: 0.06 },
    ],
    vignetteAlpha: 0.36,
  },
  level_3: {
    id: 'level_3',
    label: '封锁城区十字口',
    surface: 'asphalt_city',
    baseColor: 0x1c1e22,
    midColor: 0x292c32,
    detailColor: 0x595e66,
    accentColor: 0xcab065,
    borderColor: 0x101216,
    noiseScale: 60,
    noiseStrength: 0.58,
    wearDensity: 1.25,
    lights: [
      { x: 160, y: 130, radius: 210, color: 0xffbf70, alpha: 0.09 },
      { x: 1120, y: 590, radius: 210, color: 0xffbf70, alpha: 0.09 },
      { x: 640, y: 150, radius: 160, color: 0xff6b52, alpha: 0.07 },
    ],
    vignetteAlpha: 0.38,
  },
  level_4: {
    id: 'level_4',
    label: '地下排水渠',
    surface: 'wet_drainage',
    baseColor: 0x151e22,
    midColor: 0x1f2d32,
    detailColor: 0x3b6369,
    accentColor: 0x589aa3,
    borderColor: 0x0b1013,
    noiseScale: 50,
    noiseStrength: 0.7,
    wearDensity: 1.0,
    lights: [
      { x: 220, y: 360, radius: 180, color: 0x62d6df, alpha: 0.08 },
      { x: 1060, y: 360, radius: 180, color: 0x62d6df, alpha: 0.08 },
    ],
    vignetteAlpha: 0.42,
  },
  level_5: {
    id: 'level_5',
    label: '临时检疫分诊所',
    surface: 'clinic_tile',
    baseColor: 0x1d2224,
    midColor: 0x293133,
    detailColor: 0x6c8580,
    accentColor: 0xb7cfc8,
    borderColor: 0x101415,
    noiseScale: 64,
    noiseStrength: 0.45,
    wearDensity: 1.1,
    lights: [
      { x: 250, y: 190, radius: 160, color: 0xff6352, alpha: 0.08 },
      { x: 1030, y: 530, radius: 160, color: 0xff6352, alpha: 0.08 },
      { x: 640, y: 360, radius: 240, color: 0xc2f2ea, alpha: 0.07 },
    ],
    vignetteAlpha: 0.36,
  },
  level_6: {
    id: 'level_6',
    label: '港口货运集散场',
    surface: 'port_concrete',
    baseColor: 0x22201d,
    midColor: 0x302d28,
    detailColor: 0x6b6254,
    accentColor: 0xb89044,
    borderColor: 0x14120e,
    noiseScale: 58,
    noiseStrength: 0.62,
    wearDensity: 1.2,
    lights: [
      { x: 300, y: 200, radius: 190, color: 0xffcb78, alpha: 0.08 },
      { x: 980, y: 520, radius: 190, color: 0xffcb78, alpha: 0.08 },
    ],
    vignetteAlpha: 0.36,
  },
  level_7: {
    id: 'level_7',
    label: '塌陷商业街',
    surface: 'rubble_street',
    baseColor: 0x1d1c20,
    midColor: 0x2b2930,
    detailColor: 0x686058,
    accentColor: 0xa6947c,
    borderColor: 0x111013,
    noiseScale: 52,
    noiseStrength: 0.74,
    wearDensity: 1.4,
    lights: [
      { x: 380, y: 240, radius: 180, color: 0xffa65c, alpha: 0.08 },
      { x: 900, y: 480, radius: 190, color: 0xff7b4d, alpha: 0.08 },
    ],
    vignetteAlpha: 0.4,
  },
  level_8: {
    id: 'level_8',
    label: '生物研究站大厅',
    surface: 'lab_panel',
    baseColor: 0x182024,
    midColor: 0x232f35,
    detailColor: 0x4b7782,
    accentColor: 0x76c4d1,
    borderColor: 0x0d1316,
    noiseScale: 66,
    noiseStrength: 0.42,
    wearDensity: 0.85,
    lights: [
      { x: 440, y: 220, radius: 190, color: 0x79e2f2, alpha: 0.09 },
      { x: 840, y: 500, radius: 190, color: 0x79e2f2, alpha: 0.09 },
      { x: 640, y: 360, radius: 220, color: 0xb0f3ff, alpha: 0.06 },
    ],
    vignetteAlpha: 0.35,
  },
  level_9: {
    id: 'level_9',
    label: '工业焚化厂',
    surface: 'scorched_steel',
    baseColor: 0x211816,
    midColor: 0x2f211e,
    detailColor: 0x7c452a,
    accentColor: 0xd97a32,
    borderColor: 0x130c0a,
    noiseScale: 50,
    noiseStrength: 0.68,
    wearDensity: 1.3,
    lights: [
      { x: 320, y: 360, radius: 230, color: 0xff6e2b, alpha: 0.12 },
      { x: 640, y: 360, radius: 250, color: 0xff893b, alpha: 0.13 },
      { x: 960, y: 360, radius: 230, color: 0xff6e2b, alpha: 0.12 },
    ],
    vignetteAlpha: 0.42,
  },
  level_10: {
    id: 'level_10',
    label: '感染源前哨',
    surface: 'bio_corrupted',
    baseColor: 0x1d1522,
    midColor: 0x2a1d31,
    detailColor: 0x6f397a,
    accentColor: 0xb768cb,
    borderColor: 0x100a14,
    noiseScale: 48,
    noiseStrength: 0.78,
    wearDensity: 1.35,
    lights: [
      { x: 640, y: 360, radius: 280, color: 0xc254e6, alpha: 0.14 },
      { x: 260, y: 220, radius: 150, color: 0x8f39b0, alpha: 0.08 },
      { x: 1020, y: 500, radius: 150, color: 0x8f39b0, alpha: 0.08 },
    ],
    vignetteAlpha: 0.45,
  },
  endless: {
    id: 'endless',
    label: '无尽隔离防区',
    surface: 'containment_slab',
    baseColor: 0x1b1a1f,
    midColor: 0x27252c,
    detailColor: 0x5c5663,
    accentColor: 0xb45345,
    borderColor: 0x0f0e13,
    noiseScale: 58,
    noiseStrength: 0.6,
    wearDensity: 1.15,
    lights: [
      { x: 200, y: 150, radius: 180, color: 0xff6652, alpha: 0.08 },
      { x: 1080, y: 150, radius: 180, color: 0xff6652, alpha: 0.08 },
      { x: 200, y: 570, radius: 180, color: 0xff6652, alpha: 0.08 },
      { x: 1080, y: 570, radius: 180, color: 0xff6652, alpha: 0.08 },
    ],
    vignetteAlpha: 0.4,
  },
  corridor: {
    id: 'corridor',
    label: '装甲防线走廊',
    surface: 'corridor_deck',
    baseColor: 0x191f1d,
    midColor: 0x242c29,
    detailColor: 0x456269,
    accentColor: 0x7fd9ed,
    borderColor: 0x0d1110,
    noiseScale: 64,
    noiseStrength: 0.44,
    wearDensity: 0.9,
    lights: [
      { x: 140, y: 360, radius: 220, color: 0x62d9f2, alpha: 0.1 },
      { x: 1210, y: 360, radius: 220, color: 0xff684d, alpha: 0.11 },
    ],
    vignetteAlpha: 0.34,
  },
  // ——— M3 预置的 6 套全新中后期独立战场主题 ———
  highway_overpass: {
    id: 'highway_overpass',
    label: '断桥高架高速',
    surface: 'highway_deck',
    baseColor: 0x1b1e23,
    midColor: 0x272c33,
    detailColor: 0x5a616c,
    accentColor: 0xd6b458,
    borderColor: 0x0f1216,
    noiseScale: 58,
    noiseStrength: 0.56,
    wearDensity: 1.35,
    lights: [
      { x: 300, y: 110, radius: 200, color: 0xffbe6b, alpha: 0.09 },
      { x: 960, y: 610, radius: 200, color: 0xffbe6b, alpha: 0.09 },
    ],
    vignetteAlpha: 0.38,
  },
  helipad_roof: {
    id: 'helipad_roof',
    label: '医院楼顶停机坪',
    surface: 'helipad_roof',
    baseColor: 0x1c2126,
    midColor: 0x283037,
    detailColor: 0x5c6d7a,
    accentColor: 0xe0b952,
    borderColor: 0x101419,
    noiseScale: 62,
    noiseStrength: 0.5,
    wearDensity: 1.0,
    lights: [
      { x: 380, y: 180, radius: 150, color: 0x6ee7b7, alpha: 0.09 },
      { x: 900, y: 180, radius: 150, color: 0x6ee7b7, alpha: 0.09 },
      { x: 380, y: 540, radius: 150, color: 0x6ee7b7, alpha: 0.09 },
      { x: 900, y: 540, radius: 150, color: 0x6ee7b7, alpha: 0.09 },
    ],
    vignetteAlpha: 0.36,
  },
  subway_hub: {
    id: 'subway_hub',
    label: '废弃地铁换乘厅',
    surface: 'subway_tile',
    baseColor: 0x1a1e22,
    midColor: 0x262d33,
    detailColor: 0x536370,
    accentColor: 0xd4ad4c,
    borderColor: 0x0e1215,
    noiseScale: 54,
    noiseStrength: 0.48,
    wearDensity: 1.2,
    lights: [
      { x: 360, y: 360, radius: 210, color: 0x99e0ff, alpha: 0.08 },
      { x: 920, y: 360, radius: 210, color: 0x99e0ff, alpha: 0.08 },
    ],
    vignetteAlpha: 0.42,
  },
  military_depot: {
    id: 'military_depot',
    label: '军械防线营地',
    surface: 'military_pad',
    baseColor: 0x1d211b,
    midColor: 0x292f25,
    detailColor: 0x616b55,
    accentColor: 0xc29e4a,
    borderColor: 0x10140e,
    noiseScale: 56,
    noiseStrength: 0.64,
    wearDensity: 1.25,
    lights: [
      { x: 180, y: 160, radius: 220, color: 0xffe49e, alpha: 0.09 },
      { x: 1100, y: 560, radius: 220, color: 0xffe49e, alpha: 0.09 },
    ],
    vignetteAlpha: 0.38,
  },
  reactor_vault: {
    id: 'reactor_vault',
    label: '地下反应堆密室',
    surface: 'reactor_plate',
    baseColor: 0x161d22,
    midColor: 0x202b33,
    detailColor: 0x426878,
    accentColor: 0x52d6e8,
    borderColor: 0x0a1014,
    noiseScale: 60,
    noiseStrength: 0.46,
    wearDensity: 0.95,
    lights: [
      { x: 640, y: 360, radius: 270, color: 0x4ae3f5, alpha: 0.13 },
      { x: 240, y: 360, radius: 150, color: 0xff8a3d, alpha: 0.08 },
      { x: 1040, y: 360, radius: 150, color: 0xff8a3d, alpha: 0.08 },
    ],
    vignetteAlpha: 0.44,
  },
  hive_cathedral: {
    id: 'hive_cathedral',
    label: '终局母巢深渊',
    surface: 'hive_abyss',
    baseColor: 0x18101c,
    midColor: 0x26172d,
    detailColor: 0x6f2d68,
    accentColor: 0xd956a8,
    borderColor: 0x0d0710,
    noiseScale: 44,
    noiseStrength: 0.84,
    wearDensity: 1.5,
    lights: [
      { x: 640, y: 360, radius: 310, color: 0xd946b8, alpha: 0.15 },
      { x: 300, y: 200, radius: 170, color: 0xff5e7a, alpha: 0.09 },
      { x: 980, y: 520, radius: 170, color: 0xff5e7a, alpha: 0.09 },
    ],
    vignetteAlpha: 0.48,
  },
};

export function resolveMapTheme(themeId: string): MapThemeDef {
  return MAP_THEMES[themeId] ?? MAP_THEMES.level_1;
}

/** 按战役关卡号推导章节氛围（1–10 黄昏废土、11–20 夜战警戒、21–30 高压危机）。 */
export function resolveChapterMood(levelNumber: number | null): ChapterMood {
  if (levelNumber === null || levelNumber <= 10) return 'dusk';
  if (levelNumber <= 20) return 'night_alert';
  return 'crisis';
}
