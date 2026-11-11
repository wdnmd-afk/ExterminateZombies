import type { CharacterId } from './characters';
import type { WeaponId } from './weapons';
import type { BossZombieId, ZombieId } from './zombies';
import { GAME_HEIGHT, GAME_WIDTH } from '../constants';

/**
 * 通道模式配置。
 *
 * 与狂潮（`config/frenzy.ts`）同一套「配置 + 纯规则 + 战场编排」结构。
 * 全部调参旋钮集中在这里：真人验收时觉得难度不对，只需要改这一份文件。
 */
export const CORRIDOR_VERSION = 'lane-v5';

export const CORRIDOR_ENEMY_CAP = 240;
export const CORRIDOR_FIRST_SPAWN_MS = 650;
export const CORRIDOR_PROJECTILE_RANGE = Math.ceil(Math.hypot(GAME_WIDTH, GAME_HEIGHT)) + 128;
export const CORRIDOR_AK = { damageFactor: 0.82, fireRateFactor: 1.15, penetration: 1 } as const;
export const CORRIDOR_FIRST_BOSS_MS = 90_000;
export const CORRIDOR_BOSS_INTERVAL_MS = 75_000;
export const CORRIDOR_BOSS_WARNING_MS = 3500;
export const CORRIDOR_BOSS_BREATHER_MS = 20_000;
export const CORRIDOR_BOSS_ESCORT_FACTOR = 1;
export const CORRIDOR_BOSSES: readonly { id: BossZombieId; healthMultiplier: number; damageMultiplier: number; movementMultiplier: number }[] = [
  { id: 'tank_boss', healthMultiplier: 1.8, damageMultiplier: 1, movementMultiplier: 4 },
  { id: 'hunter_boss', healthMultiplier: 2.8, damageMultiplier: 1, movementMultiplier: 2 },
  { id: 'bomber_boss', healthMultiplier: 4.4, damageMultiplier: 1.1, movementMultiplier: 2 },
];
export const CORRIDOR_ASSAULT = {
  name: '齐射指令',
  description: '全队集火 5.5 秒：射击间隔缩短 35%，伤害提高 25%。',
  durationMs: 5500,
  cooldownMs: 22000,
  fireRateFactor: 0.65,
  damageMultiplier: 1.25,
  accentColor: 0xffbd59,
} as const;

export const CORRIDOR_PRESET_IDS = ['pistol', 'shotgun', 'rifle'] as const;
export type CorridorPresetId = typeof CORRIDOR_PRESET_IDS[number];

export interface CorridorPreset {
  id: CorridorPresetId;
  name: string;
  description: string;
  characterId: CharacterId;
  weaponId: WeaponId;
  enhancements: readonly string[];
}

export const CORRIDOR_PRESETS: Record<CorridorPresetId, CorridorPreset> = {
  pistol: {
    id: 'pistol', name: '精准守门', description: '沙漠之鹰 · 高爆头 · 全通道射程',
    characterId: 'watcher', weaponId: 'pistol',
    enhancements: [],
  },
  shotgun: {
    id: 'shotgun', name: '霰弹封廊', description: 'SPAS-12 · 十二弹丸封线 · 逐发装填',
    characterId: 'breacher', weaponId: 'shotgun',
    enhancements: [],
  },
  rifle: {
    id: 'rifle', name: '穿透封锁', description: 'M4A1 · 穿透纵队 · 全通道射程',
    characterId: 'eagle_eye', weaponId: 'rifle',
    enhancements: [],
  },
};

export function isCorridorPresetId(value: unknown): value is CorridorPresetId {
  return typeof value === 'string' && CORRIDOR_PRESET_IDS.some((id) => id === value);
}

/**
 * 三条横向通道,各占 240px 带。120/360/600 的中心让僵尸群避开
 * 世界边界 20px 带与 HUD 底部危险渐变,读数线不复用铁轨美术。
 */
export const CORRIDOR_LANE = {
  item: { centerY: 120, top: 0, bottom: 240 },
  main: { centerY: 360, top: 240, bottom: 480 },
  ally: { centerY: 600, top: 480, bottom: 720 },
} as const;

export type CorridorLaneId = keyof typeof CORRIDOR_LANE;

/** 玩家柱位:x 被钳在这个区间,y 跨三条通道自由。 */
export const CORRIDOR_COLUMN = { minX: 96, maxX: 240, spawnX: 120, spawnY: CORRIDOR_LANE.main.centerY } as const;

/** 把任意 x 收进柱位区间;钳制逻辑抽成纯函数,便于单测与 HUD/探针复用。 */
export function clampCorridorColumnX(x: number): number {
  if (!Number.isFinite(x)) return CORRIDOR_COLUMN.spawnX;
  return Math.min(CORRIDOR_COLUMN.maxX, Math.max(CORRIDOR_COLUMN.minX, x));
}

/**
 * 突破线。必须严格小于柱位 minX:玩家永远无法站进「漏怪判距带」里堵门,
 * 该不变量由 tests/corridor-rules.test.ts 钉死。
 */
export const CORRIDOR_BREACH_X = 72;

/** 主通道刷怪位:右缘画布外。 */
export const CORRIDOR_SPAWN_X = GAME_WIDTH + 24;
/** 刷怪 y 相对通道中心的抖动半径。 */
export const CORRIDOR_BAND_JITTER = 90;
/** 漂移卡片飘出画布左侧多少像素后判定失踪。 */
export const CORRIDOR_CARD_CULL_X = -70;

// ——— 漂移卡片 ———

export type CorridorCardKind = 'projectile' | 'weapon' | 'damage' | 'supply' | 'ally' | 'barrage' | 'build' | 'enhancement';
export type CorridorRewardLane = 'item' | 'ally';

export interface CorridorCardDef {
  kind: CorridorCardKind;
  /** 卡面标题与一句话效果说明。 */
  title: string;
  subtitle: string;
  hp: number;
  /** 右→左漂移速度(px/s)。 */
  driftSpeed: number;
  /** 击破加分。 */
  scoreBonus: number;
  accent: number;
}

export const CORRIDOR_CARDS: Record<CorridorCardKind, CorridorCardDef> = {
  enhancement: { kind: 'enhancement', title: '武器强化', subtitle: '击破后四选一\n已满武器栏', hp: 520, driftSpeed: 44, scoreBonus: 200, accent: 0x58c9dd },
  build: { kind: 'build', title: '构筑核心', subtitle: '选择本局打法', hp: 650, driftSpeed: 44, scoreBonus: 200, accent: 0x8fe8ff },
  projectile: {
    kind: 'projectile', title: '弹道增幅', subtitle: '齐射 +1组\n每组多耗1发',
    hp: 720, driftSpeed: 46, scoreBonus: 150, accent: 0xffb74d,
  },
  weapon: {
    kind: 'weapon', title: '选择武器', subtitle: '击破后四选一\n选择并装备',
    hp: 360, driftSpeed: 44, scoreBonus: 200, accent: 0xfbc02d,
  },
  damage: {
    kind: 'damage', title: '火力强化', subtitle: '伤害 ×1.25 · 可叠两层',
    hp: 900, driftSpeed: 46, scoreBonus: 150, accent: 0xef725f,
  },
  supply: {
    kind: 'supply', title: '反击补给', subtitle: '护盾 · 装满弹匣\n齐射冷却 -8秒',
    hp: 600, driftSpeed: 50, scoreBonus: 100, accent: 0x65c694,
  },
  ally: {
    kind: 'ally', title: '队友支援', subtitle: '左右编队 · 跟随开火',
    hp: 1200, driftSpeed: 48, scoreBonus: 250, accent: 0x8fe8ff,
  },
  barrage: {
    kind: 'barrage', title: '火力扫线', subtitle: '中远道三段轰击',
    hp: 650, driftSpeed: 46, scoreBonus: 150, accent: 0xff9759,
  },
};

/** 道具通道的抽取池(均匀抽取);ally 卡走队友通道,不进这个池。 */
export const CORRIDOR_ITEM_CARD_POOL: readonly CorridorCardKind[] = ['projectile', 'weapon', 'damage', 'supply'];

/** 武器补给卡的可发放池:正式表里全部弹药类型齐备,排除预设三枪与手枪。 */
export const CORRIDOR_WEAPON_REWARD_POOL: readonly WeaponId[] = [
  'smg', 'ak47', 'rpg', 'tesla', 'railgun', 'm16a4', 'gatling', 'aa12',
];

export const CORRIDOR_MAX_BONUS_PROJECTILES = 3;
export const CORRIDOR_MAX_DAMAGE_STACKS = 2;
export const CORRIDOR_MAX_ALLIES = 4;
export const CORRIDOR_SUPPLY_HEAL_RATIO = 0.2;
export const CORRIDOR_SUPPORT = { shield: 60, durationMs: 15_000, cooldownRefundMs: 8000 } as const;
export const CORRIDOR_BARRAGE = { centers: [560, 860, 1160], radius: 230, damage: 340, intervalMs: 140 } as const;

// ——— 漂移卡片投放节奏(elapsedMs 域) ———

export const CORRIDOR_ITEM_CARD_FIRST_AT_MS = 4000;
export const CORRIDOR_ITEM_CARD_INTERVAL_MS = 22_000;
export const CORRIDOR_ALLY_CARD_FIRST_AT_MS = 16_000;
export const CORRIDOR_ALLY_CARD_INTERVAL_MS = 31_000;

// ——— 主通道僵尸阶段表 ———

export interface CorridorPhase {
  name: string;
  fromMs: number;
  intervalMs: number;
  batchSize: number;
  weights: Readonly<Record<string, number>>;
}

export const CORRIDOR_PHASES: readonly CorridorPhase[] = [
  {
    name: '压境', fromMs: 0, intervalMs: 950, batchSize: 6,
    weights: { walker: 0.75, drifter: 0.25 },
  },
  {
    name: '渗透', fromMs: 20_000, intervalMs: 900, batchSize: 8,
    weights: { walker: 0.55, drifter: 0.3, runner: 0.15 },
  },
  {
    name: '快袭', fromMs: 45_000, intervalMs: 800, batchSize: 10,
    weights: { walker: 0.3, drifter: 0.25, runner: 0.2, crawler: 0.1, bomber: 0.1, lurker: 0.05 },
  },
  {
    name: '压制', fromMs: 90_000, intervalMs: 740, batchSize: 12,
    weights: { walker: 0.15, runner: 0.25, drifter: 0.2, bloodied: 0.15, bomber: 0.15, lurker: 0.1 },
  },
  {
    name: '精锐', fromMs: 150_000, intervalMs: 680, batchSize: 14,
    weights: { runner: 0.2, bloodied: 0.15, headless: 0.15, drifter: 0.15, tank: 0.1, bloater: 0.05, bomber: 0.1, lurker: 0.1 },
  },
  {
    name: '狂潮', fromMs: 240_000, intervalMs: 620, batchSize: 16,
    weights: {
      runner: 0.25, crawler: 0.15, stalker: 0.2, walker: 0.15,
      bloodied: 0.05, headless: 0.05, tank: 0.05, bloater: 0.05, lurker: 0.05,
    },
  },
];

export const CORRIDOR_SURGE_START_MS = 20_000;
export const CORRIDOR_SURGE_INTERVAL_MS = 22_000;
export const CORRIDOR_SURGE_COUNT = 30;
export const CORRIDOR_SURGE_GAP_MS = 65;

/** 血量随时间上涨:每 180 秒 +20%,上限 2 倍,只作用于新刷出的实例。 */
export function getCorridorHealthScaling(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 1;
  const steps = Math.floor(elapsedMs / 180_000);
  return Math.min(2, 1 + 0.2 * steps);
}

/** 结算时的存活奖励:活过一秒记 2 分,把「活多久」也计入总分。 */
export const CORRIDOR_SURVIVAL_SCORE_PER_SECOND = 2;

/** 队友属性(集中在这里,调难度不必翻 Ally 实现)。 */
export const CORRIDOR_ALLY = {
  damage: 24,
  fireIntervalMs: 520,
  range: CORRIDOR_PROJECTILE_RANGE,
  bulletSpeed: 1200,
  bulletRadius: 4,
  color: 0x8fe8ff,
  lateralSpacing: 54,
  rowSpacing: 58,
  followSpeed: 280,
  edgeMargin: 24,
  characters: ['bastion', 'runner', 'watcher', 'breacher'] as readonly CharacterId[],
  weaponId: 'rifle' as WeaponId,
} as const;

export function isCorridorZombieKind(value: string): value is ZombieId {
  return Boolean(ZOMBIE_KIND_SET[value]);
}

const ZOMBIE_KIND_SET: Record<string, true> = {
  walker: true, runner: true, tank: true, bomber: true, drifter: true,
  bloodied: true, headless: true, bloater: true, crawler: true, stalker: true,
  lurker: true,
};

/** 结算画布内可能出现的目标 y 上限,供测试与校验避免越界配置。 */
export function assertCorridorLaneBounds(): boolean {
  return CORRIDOR_LANE.ally.bottom === GAME_HEIGHT && CORRIDOR_LANE.item.top === 0
    && CORRIDOR_SPAWN_X > GAME_WIDTH;
}
