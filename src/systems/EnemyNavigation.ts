import type { AabbTile } from '../utils/geometry';

export interface NavigationPoint { x: number; y: number }

function pointBoxDistanceSquared(point: NavigationPoint, tile: AabbTile): number {
  const dx = Math.max(0, Math.abs(point.x - tile.x) - tile.width / 2);
  const dy = Math.max(0, Math.abs(point.y - tile.y) - tile.height / 2);
  return dx * dx + dy * dy;
}

/** Swept circle against the actual collision tiles, including rounded corner clearance. */
export function navigationSegmentClear(from: NavigationPoint, to: NavigationPoint, radius: number, tiles: readonly AabbTile[]): boolean {
  const clearance = Math.max(0, radius - 0.05);
  const radiusSquared = clearance * clearance;
  const dx = to.x - from.x, dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  for (const tile of tiles) {
    const left = tile.x - tile.width / 2, right = tile.x + tile.width / 2;
    const top = tile.y - tile.height / 2, bottom = tile.y + tile.height / 2;
    if (Math.max(from.x, to.x) < left - clearance || Math.min(from.x, to.x) > right + clearance
      || Math.max(from.y, to.y) < top - clearance || Math.min(from.y, to.y) > bottom + clearance) continue;
    if (pointBoxDistanceSquared(from, tile) < radiusSquared || pointBoxDistanceSquared(to, tile) < radiusSquared) return false;
    let enter = 0, exit = 1;
    if (dx === 0) { if (from.x < left || from.x > right) enter = Infinity; }
    else { const a = (left - from.x) / dx, b = (right - from.x) / dx; enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b)); }
    if (dy === 0) { if (from.y < top || from.y > bottom) enter = Infinity; }
    else { const a = (top - from.y) / dy, b = (bottom - from.y) / dy; enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b)); }
    if (enter <= exit) return false;
    if (lengthSquared === 0 || clearance === 0) continue;
    for (let corner = 0; corner < 4; corner++) {
      const x = corner & 1 ? right : left, y = corner & 2 ? bottom : top;
      const fraction = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared));
      const offsetX = from.x + fraction * dx - x, offsetY = from.y + fraction * dy - y;
      if (offsetX * offsetX + offsetY * offsetY < radiusSquared) return false;
    }
  }
  return true;
}

interface PreparedTile extends AabbTile {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function pointPreparedBoxDistanceSquared(point: NavigationPoint, tile: PreparedTile): number {
  const dx = Math.max(0, Math.abs(point.x - tile.x) - tile.width / 2);
  const dy = Math.max(0, Math.abs(point.y - tile.y) - tile.height / 2);
  return dx * dx + dy * dy;
}

function segmentClearPrepared(
  from: NavigationPoint,
  to: NavigationPoint,
  radius: number,
  tiles: readonly PreparedTile[],
): boolean {
  const clearance = Math.max(0, radius - 0.05);
  const radiusSquared = clearance * clearance;
  const dx = to.x - from.x, dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const minX = Math.min(from.x, to.x), maxX = Math.max(from.x, to.x);
  const minY = Math.min(from.y, to.y), maxY = Math.max(from.y, to.y);
  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i];
    const { left, right, top, bottom } = tile;
    if (maxX < left - clearance || minX > right + clearance
      || maxY < top - clearance || minY > bottom + clearance) continue;
    if (pointPreparedBoxDistanceSquared(from, tile) < radiusSquared
      || pointPreparedBoxDistanceSquared(to, tile) < radiusSquared) return false;
    let enter = 0, exit = 1;
    if (dx === 0) { if (from.x < left || from.x > right) enter = Infinity; }
    else { const a = (left - from.x) / dx, b = (right - from.x) / dx; enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b)); }
    if (dy === 0) { if (from.y < top || from.y > bottom) enter = Infinity; }
    else { const a = (top - from.y) / dy, b = (bottom - from.y) / dy; enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b)); }
    if (enter <= exit) return false;
    if (lengthSquared === 0 || clearance === 0) continue;
    for (let corner = 0; corner < 4; corner++) {
      const x = corner & 1 ? right : left, y = corner & 2 ? bottom : top;
      const fraction = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared));
      const offsetX = from.x + fraction * dx - x, offsetY = from.y + fraction * dy - y;
      if (offsetX * offsetX + offsetY * offsetY < radiusSquared) return false;
    }
  }
  return true;
}

interface NavigationGrid {
  links: number[][];
  walkable: Uint8Array;
  fields: Map<number, Int16Array>;
  /** 缓存同半径下最近 8 个精确目标坐标对应的可达终点格，避免 64 只怪同帧重复 49 次碰撞搜格。 */
  goalCache: Map<string, number>;
}

/** Shared destination fields: one search serves every enemy of the same radius. */
export class EnemyNavigation {
  private tiles: PreparedTile[] = [];
  private readonly grids = new Map<number, NavigationGrid>();
  private readonly columns: number;
  private readonly rows: number;
  private readonly stepX: number;
  private readonly stepY: number;
  private readonly points: NavigationPoint[];
  private fieldBuilds = 0;
  private detours = 0;

  constructor(private readonly width = 1280, private readonly height = 720, cellSize = 24) {
    this.columns = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    // Equal edge lengths keep the shared breadth-first distance strictly descending.
    this.stepX = cellSize;
    this.stepY = cellSize;
    this.points = Array.from({ length: this.columns * this.rows }, (_, index) => ({
      x: (index % this.columns + 0.5) * this.stepX,
      y: (Math.floor(index / this.columns) + 0.5) * this.stepY,
    }));
  }

  setObstacles(tiles: readonly AabbTile[]): void {
    this.clear();
    this.tiles = tiles.map(tile => ({
      ...tile,
      left: tile.x - tile.width / 2,
      right: tile.x + tile.width / 2,
      top: tile.y - tile.height / 2,
      bottom: tile.y + tile.height / 2,
    }));
  }

  clear(): void {
    this.tiles = [];
    this.grids.clear();
    this.fieldBuilds = 0;
    this.detours = 0;
  }

  getDiagnostics(): { grids: number; fields: number; fieldBuilds: number; detours: number } {
    return { grids: this.grids.size, fields: [...this.grids.values()].reduce((sum, grid) => sum + grid.fields.size, 0), fieldBuilds: this.fieldBuilds, detours: this.detours };
  }

  getWaypoint(from: NavigationPoint, target: NavigationPoint, radius: number, laneBias = 0): NavigationPoint {
    const bias = Number.isFinite(laneBias) ? Math.max(-1, Math.min(1, laneBias)) : 0;
    if (this.tiles.length === 0 || segmentClearPrepared(from, target, radius, this.tiles)) {
      if (bias === 0) return target;
      return this.resolveOpenFlankWaypoint(from, target, radius, bias);
    }
    const grid = this.getGrid(radius);
    if (!segmentClearPrepared(from, from, radius, this.tiles)) return this.escapeOverlap(from, radius, grid);
    const goal = this.resolveGoalIndex(grid, target);
    if (goal < 0) return from;
    const field = this.getField(grid, goal);
    const toTargetX = target.x - from.x, toTargetY = target.y - from.y;
    const toTargetDist = Math.hypot(toTargetX, toTargetY);
    const perpX = toTargetDist > 1 ? -toTargetY / toTargetDist : 0;
    const perpY = toTargetDist > 1 ? toTargetX / toTargetDist : 0;
    let best: NavigationPoint = from, bestScore = Infinity, bestRemaining = Infinity;
    this.nearby(from, index => {
      const remaining = field[index];
      if (remaining < 0) return;
      const point = this.points[index];
      const stepScore = Math.hypot(point.x - from.x, point.y - from.y) + remaining * Math.min(this.stepX, this.stepY);
      // 仅在近等距合法通道间做温和侧向分流（上限 6px < 24px 步长），不破坏最短路收敛性。
      const lateral = bias !== 0 ? ((point.x - from.x) * perpX + (point.y - from.y) * perpY) * bias : 0;
      const flankBonus = bias !== 0 ? Math.max(-6, Math.min(6, lateral * 0.12)) : 0;
      const score = stepScore - flankBonus;
      if ((score < bestScore - 0.01 || (Math.abs(score - bestScore) <= 0.01 && remaining < bestRemaining))
        && segmentClearPrepared(from, point, radius, this.tiles)) {
        best = point; bestScore = score; bestRemaining = remaining;
      }
    });
    if (best !== from) this.detours++;
    return best;
  }

  private resolveGoalIndex(grid: NavigationGrid, target: NavigationPoint): number {
    const key = `${Math.round(target.x * 2)}:${Math.round(target.y * 2)}`;
    const cached = grid.goalCache.get(key);
    if (cached !== undefined) return cached;

    let goal = -1, closest = Infinity;
    this.nearby(target, index => {
      if (!grid.walkable[index]) return;
      const point = this.points[index];
      const distance = Math.hypot(point.x - target.x, point.y - target.y);
      if (distance < closest && segmentClearPrepared(point, target, 0, this.tiles)) {
        goal = index;
        closest = distance;
      }
    });
    if (grid.goalCache.size >= 8) {
      grid.goalCache.delete(grid.goalCache.keys().next().value!);
    }
    grid.goalCache.set(key, goal);
    return goal;
  }

  /**
   * 视线开阔且处于中远距离时，按实体侧向偏置生成温和弧线前瞻点，打破敌人排成单列直线。
   * 距目标 130px 以内平滑归零为直线贴身，且前瞻点必须通过碰撞净空与边界校验。
   */
  private resolveOpenFlankWaypoint(
    from: NavigationPoint,
    target: NavigationPoint,
    radius: number,
    bias: number,
  ): NavigationPoint {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 130) return target;

    const blend = Math.min(1, (distance - 130) / 230);
    const angleOffset = bias * blend * (Math.PI / 9); // 最大 20° 弧线包抄
    const lookAhead = Math.min(96, distance * 0.45);
    const heading = Math.atan2(dy, dx) + angleOffset;
    const candidate = {
      x: from.x + Math.cos(heading) * lookAhead,
      y: from.y + Math.sin(heading) * lookAhead,
    };
    const inset = Math.max(radius, 8);
    if (candidate.x < inset || candidate.x > this.width - inset
      || candidate.y < inset || candidate.y > this.height - inset) {
      return target;
    }
    if (this.tiles.length > 0 && !segmentClearPrepared(from, candidate, radius, this.tiles)) {
      return target;
    }
    return candidate;
  }

  private escapeOverlap(from: NavigationPoint, radius: number, grid: NavigationGrid): NavigationPoint {
    // Recover only from the connected cover already containing this body. Adjacent
    // slices form one rotated obstacle; unrelated cover must still block the path.
    const overlapping = this.tiles.filter(tile => !segmentClearPrepared(from, from, radius, [tile]));
    const connected = new Set(overlapping);
    for (const tile of connected) for (const candidate of this.tiles) {
      if (Math.abs(tile.x - candidate.x) <= (tile.width + candidate.width) / 2 + 0.1
        && Math.abs(tile.y - candidate.y) <= (tile.height + candidate.height) / 2 + 0.1) connected.add(candidate);
    }
    const cover = [...connected], remaining = this.tiles.filter(tile => !connected.has(tile));
    let best: NavigationPoint = from, shortest = Infinity;
    this.nearby(from, index => {
      if (!grid.walkable[index]) return;
      const point = this.points[index], distance = Math.hypot(point.x - from.x, point.y - from.y);
      if (distance >= shortest || !segmentClearPrepared(from, point, radius, remaining)) return;
      const steps = Math.ceil(distance / 2);
      let outside = false;
      for (let step = 1; step <= steps; step++) {
        const next = { x: from.x + (point.x - from.x) * step / steps, y: from.y + (point.y - from.y) * step / steps };
        const clear = segmentClearPrepared(next, next, radius, cover);
        if (outside && !clear) return;
        outside ||= clear;
      }
      best = point; shortest = distance;
    });
    return best;
  }

  private nearby(point: NavigationPoint, visit: (index: number) => void): void {
    const column = Math.max(0, Math.min(this.columns - 1, Math.floor(point.x / this.stepX)));
    const row = Math.max(0, Math.min(this.rows - 1, Math.floor(point.y / this.stepY)));
    for (let y = Math.max(0, row - 3); y <= Math.min(this.rows - 1, row + 3); y++) {
      for (let x = Math.max(0, column - 3); x <= Math.min(this.columns - 1, column + 3); x++) visit(y * this.columns + x);
    }
  }

  private getGrid(radius: number): NavigationGrid {
    const existing = this.grids.get(radius);
    if (existing) return existing;
    const walkable = new Uint8Array(this.points.length);
    const links = this.points.map((): number[] => []);
    for (let index = 0; index < this.points.length; index++) {
      const point = this.points[index];
      walkable[index] = Number(point.x >= radius && point.x <= this.width - radius && point.y >= radius && point.y <= this.height - radius
        && segmentClearPrepared(point, point, radius, this.tiles));
    }
    for (let index = 0; index < this.points.length; index++) {
      if (!walkable[index]) continue;
      for (const next of [index % this.columns < this.columns - 1 ? index + 1 : -1, index + this.columns]) {
        if (next < 0 || next >= this.points.length || !walkable[next]
          || !segmentClearPrepared(this.points[index], this.points[next], radius, this.tiles)) continue;
        links[index].push(next); links[next].push(index);
      }
    }
    const grid: NavigationGrid = {
      walkable,
      links,
      fields: new Map<number, Int16Array>(),
      goalCache: new Map<string, number>(),
    };
    this.grids.set(radius, grid);
    return grid;
  }

  private getField(grid: NavigationGrid, goal: number): Int16Array {
    const existing = grid.fields.get(goal);
    if (existing) return existing;
    const distances = new Int16Array(this.points.length).fill(-1);
    const queue = new Int32Array(this.points.length);
    let size = 1;
    queue[0] = goal; distances[goal] = 0;
    for (let cursor = 0; cursor < size; cursor++) {
      const index = queue[cursor];
      for (const neighbor of grid.links[index]) {
        if (distances[neighbor] >= 0) continue;
        distances[neighbor] = distances[index] + 1;
        queue[size++] = neighbor;
      }
    }
    // Bound memory when the player crosses many cells; lure fields also share this cache.
    if (grid.fields.size >= 4) grid.fields.delete(grid.fields.keys().next().value!);
    grid.fields.set(goal, distances);
    this.fieldBuilds++;
    return distances;
  }
}
