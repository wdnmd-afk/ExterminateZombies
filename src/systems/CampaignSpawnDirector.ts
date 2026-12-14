import type { ZombieAbilityDef, ZombieDef } from '../config/types';
import { ZOMBIES, type ZombieId } from '../config/zombies';

export type SpawnSide = 0 | 1 | 2 | 3;

export type CampaignEnemyRole = 'ranged' | 'flanker' | 'heavy' | 'regular';

export interface SpawnBatchContext {
  index: number;
  size: number;
}

export interface CampaignSpawnInput {
  levelNumber: number;
  typeId: ZombieId;
  isElite: boolean;
  eliteAbilityKind?: ZombieAbilityDef['kind'];
  batch?: SpawnBatchContext;
  player: { x: number; y: number };
  width: number;
  height: number;
  margin: number;
  random?: () => number;
}

export interface CampaignSpawnPlacement {
  x: number;
  y: number;
  side: SpawnSide;
  role: CampaignEnemyRole;
}

export interface CampaignFlankBiasInput {
  levelNumber: number;
  typeId: ZombieId;
  isBoss: boolean;
  hasLureTarget: boolean;
  spawnSequence: number;
  eliteAbilityKind?: ZombieAbilityDef['kind'];
}

const ALL_SIDES: readonly SpawnSide[] = [0, 1, 2, 3];
const HEAVY_TYPES = new Set<ZombieId>(['tank', 'bloater', 'headless']);
/** 远程/炮击/召唤单位与玩家的最低推荐进场距离，避免贴脸暴毙。 */
const RANGED_MIN_PLAYER_DISTANCE = 260;
/** 同边连续出生的最小推荐间距，减少多怪从同一点排成单列。 */
const SAME_SIDE_MIN_GAP = 180;

/**
 * 按能力与体型划分战役进场角色，供多侧包抄与翼侧偏置共用。
 * 优先识别精英覆盖技能，避免精英沿用基础怪的默认归类。
 */
export function classifyCampaignEnemyRole(
  typeId: ZombieId,
  eliteAbilityKind?: ZombieAbilityDef['kind'],
): CampaignEnemyRole {
  // ZOMBIES 使用 satisfies 保留字面量联合类型，需显式按 ZombieDef 读取可选 ability 字段。
  const def: ZombieDef = ZOMBIES[typeId];
  const abilityKind = eliteAbilityKind ?? def.ability?.kind;
  if (abilityKind === 'ranged' || abilityKind === 'barrage' || abilityKind === 'summon') {
    return 'ranged';
  }
  if (abilityKind === 'dash') return 'flanker';
  if (HEAVY_TYPES.has(typeId)) return 'heavy';
  return 'regular';
}

/**
 * 计算战役普通/精英敌人的导航侧向偏置（[-1, 1]）。
 *
 * - 第 1–5 关返回 0：保护教学期直观的直线追击与走位学习；
 * - Boss 与广播诱饵目标返回 0：不干扰既有机制与引流聚集；
 * - 重装单位返回 0：保持中路压迫，与两侧高速/普通包抄形成立体阵型；
 * - 第 6–15 关温和展开，第 16–30 关完整包抄，打破穿透武器一站到底的单列纵队。
 */
export function resolveCampaignFlankBias(input: CampaignFlankBiasInput): number {
  if (input.isBoss || input.hasLureTarget || input.levelNumber <= 5) return 0;

  const role = classifyCampaignEnemyRole(input.typeId, input.eliteAbilityKind);
  if (role === 'heavy') return 0;

  const lateStage = input.levelNumber >= 16;
  const sign = input.spawnSequence % 2 === 0 ? 1 : -1;

  if (role === 'flanker') {
    return sign * (lateStage ? 1 : 0.55);
  }
  if (role === 'ranged') {
    return sign * (lateStage ? 0.5 : 0.3);
  }
  // 常规怪保留约 1/3 走中路承压，其余向左右翼展开，避免中路完全真空。
  if (Math.abs(input.spawnSequence) % 3 === 0) return 0;
  return sign * (lateStage ? 0.8 : 0.45);
}

/**
 * 战役边缘进场编排器：
 * 1. 同批次（batchSize >= 2）尽量分流到不同边缘，消除同点成串刷新；
 * 2. 中后期（第 11 关起）按角色分工选边——远程/炮击/召唤错侧拉开距离，
 *    冲锋/高速侧翼从主潮垂直方向切入，制造需要换位与切枪的夹击压力。
 */
export class CampaignSpawnDirector {
  private lastAnchorSide: SpawnSide | null = null;
  private readonly lastCoordinateBySide = new Map<SpawnSide, number>();
  private batchUsedSides = new Set<SpawnSide>();

  reset(): void {
    this.lastAnchorSide = null;
    this.lastCoordinateBySide.clear();
    this.batchUsedSides.clear();
  }

  pickSpawnPosition(input: CampaignSpawnInput): CampaignSpawnPlacement {
    const rand = input.random ?? Math.random;
    const role = classifyCampaignEnemyRole(input.typeId, input.eliteAbilityKind);
    const batchIndex = input.batch?.index ?? 0;
    if (batchIndex === 0) {
      this.batchUsedSides = new Set<SpawnSide>();
    }

    const side = this.pickSide(input.levelNumber, role, input.isElite, batchIndex, rand);
    this.batchUsedSides.add(side);
    if (role === 'regular' || role === 'heavy' || this.lastAnchorSide === null) {
      this.lastAnchorSide = side;
    }

    const point = this.pickCoordinateOnSide(side, input, role, rand);
    const axisValue = side === 0 || side === 2 ? point.x : point.y;
    this.lastCoordinateBySide.set(side, axisValue);
    return { x: point.x, y: point.y, side, role };
  }

  private pickSide(
    levelNumber: number,
    role: CampaignEnemyRole,
    isElite: boolean,
    batchIndex: number,
    rand: () => number,
  ): SpawnSide {
    // 教学前两关维持自然随机边，不强制多面夹击。
    if (levelNumber <= 2) {
      return ALL_SIDES[Math.floor(rand() * ALL_SIDES.length) % ALL_SIDES.length];
    }

    const unusedInBatch = ALL_SIDES.filter((side) => !this.batchUsedSides.has(side));
    const pool = unusedInBatch.length > 0 ? unusedInBatch : [...ALL_SIDES];

    // 第 3–10 关：保证同批次尽量分边，不引入强角色化包夹。
    if (levelNumber <= 10) {
      return pool[Math.floor(rand() * pool.length) % pool.length];
    }

    // 第 11–30 关：按角色和主潮边做错侧/侧翼编排。
    const anchor = this.lastAnchorSide;
    if (anchor !== null) {
      if (role === 'flanker') {
        const perpendicular = pool.filter((side) => (side % 2) !== (anchor % 2));
        if (perpendicular.length > 0) {
          return perpendicular[Math.floor(rand() * perpendicular.length) % perpendicular.length];
        }
      }
      if (role === 'ranged' || isElite) {
        const opposite = ((anchor + 2) % 4) as SpawnSide;
        if (pool.includes(opposite) && (isElite || rand() < 0.65)) {
          return opposite;
        }
        const nonAnchor = pool.filter((side) => side !== anchor);
        if (nonAnchor.length > 0) {
          return nonAnchor[Math.floor(rand() * nonAnchor.length) % nonAnchor.length];
        }
      }
    }

    // 同批首只常规怪也尽量轮换主潮边，避免多波一直从同一侧涌入。
    if (batchIndex === 0 && anchor !== null) {
      const rotated = pool.filter((side) => side !== anchor);
      if (rotated.length > 0 && rand() < 0.75) {
        return rotated[Math.floor(rand() * rotated.length) % rotated.length];
      }
    }

    return pool[Math.floor(rand() * pool.length) % pool.length];
  }

  private pickCoordinateOnSide(
    side: SpawnSide,
    input: CampaignSpawnInput,
    role: CampaignEnemyRole,
    rand: () => number,
  ): { x: number; y: number } {
    const { width, height, margin, player, levelNumber } = input;
    const isHorizontal = side === 0 || side === 2;
    const spanStart = margin;
    const spanEnd = Math.max(margin, (isHorizontal ? width : height) - margin);
    const lastAxis = this.lastCoordinateBySide.get(side);
    const minGap = levelNumber <= 2 ? 120 : SAME_SIDE_MIN_GAP;
    const needsDistance = levelNumber >= 11 && (role === 'ranged' || input.isElite);

    const samplePoint = (axis: number): { x: number; y: number } => {
      switch (side) {
        case 0: return { x: axis, y: -margin };
        case 1: return { x: width + margin, y: axis };
        case 2: return { x: axis, y: height + margin };
        default: return { x: -margin, y: axis };
      }
    };

    let bestPoint = samplePoint(spanStart + rand() * (spanEnd - spanStart));
    let bestScore = -Infinity;

    // 采样 6 个候选点取最优，既保留随机自然感，又能稳定避开上一只同边落点与贴脸点。
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const axis = spanStart + rand() * (spanEnd - spanStart);
      const point = samplePoint(axis);
      const playerDist = Math.hypot(point.x - player.x, point.y - player.y);
      const gap = lastAxis === undefined ? minGap : Math.abs(axis - lastAxis);
      const gapPenalty = gap < minGap ? -(minGap - gap) * 2 : 0;
      const distanceScore = needsDistance
        ? (playerDist >= RANGED_MIN_PLAYER_DISTANCE ? 120 : playerDist - RANGED_MIN_PLAYER_DISTANCE)
        : 0;
      const score = gapPenalty + distanceScore + Math.min(gap, minGap) * 0.25;
      if (score > bestScore) {
        bestScore = score;
        bestPoint = point;
      }
    }

    return bestPoint;
  }
}
