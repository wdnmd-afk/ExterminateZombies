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

interface NavigationGrid {
  links: number[][];
  walkable: Uint8Array;
  fields: Map<number, Int16Array>;
}

/** Shared destination fields: one search serves every enemy of the same radius. */
export class EnemyNavigation {
  private tiles: AabbTile[] = [];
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
    this.tiles = tiles.map(tile => ({ ...tile }));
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

  getWaypoint(from: NavigationPoint, target: NavigationPoint, radius: number): NavigationPoint {
    if (this.tiles.length === 0 || navigationSegmentClear(from, target, radius, this.tiles)) return target;
    const grid = this.getGrid(radius);
    if (!navigationSegmentClear(from, from, radius, this.tiles)) return this.escapeOverlap(from, radius, grid);
    let goal = -1, closest = Infinity;
    this.nearby(target, index => {
      if (!grid.walkable[index]) return;
      const point = this.points[index];
      const distance = Math.hypot(point.x - target.x, point.y - target.y);
      if (distance < closest && navigationSegmentClear(point, target, 0, this.tiles)) { goal = index; closest = distance; }
    });
    if (goal < 0) return from;
    const field = this.getField(grid, goal);
    let best: NavigationPoint = from, bestScore = Infinity, bestRemaining = Infinity;
    this.nearby(from, index => {
      const remaining = field[index];
      if (remaining < 0) return;
      const point = this.points[index];
      const score = Math.hypot(point.x - from.x, point.y - from.y) + remaining * Math.min(this.stepX, this.stepY);
      if ((score < bestScore - 0.01 || (Math.abs(score - bestScore) <= 0.01 && remaining < bestRemaining))
        && navigationSegmentClear(from, point, radius, this.tiles)) {
        best = point; bestScore = score; bestRemaining = remaining;
      }
    });
    if (best !== from) this.detours++;
    return best;
  }

  private escapeOverlap(from: NavigationPoint, radius: number, grid: NavigationGrid): NavigationPoint {
    // Recover only from the connected cover already containing this body. Adjacent
    // slices form one rotated obstacle; unrelated cover must still block the path.
    const overlapping = this.tiles.filter(tile => !navigationSegmentClear(from, from, radius, [tile]));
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
      if (distance >= shortest || !navigationSegmentClear(from, point, radius, remaining)) return;
      const steps = Math.ceil(distance / 2);
      let outside = false;
      for (let step = 1; step <= steps; step++) {
        const next = { x: from.x + (point.x - from.x) * step / steps, y: from.y + (point.y - from.y) * step / steps };
        const clear = navigationSegmentClear(next, next, radius, cover);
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
        && navigationSegmentClear(point, point, radius, this.tiles));
    }
    for (let index = 0; index < this.points.length; index++) {
      if (!walkable[index]) continue;
      for (const next of [index % this.columns < this.columns - 1 ? index + 1 : -1, index + this.columns]) {
        if (next < 0 || next >= this.points.length || !walkable[next]
          || !navigationSegmentClear(this.points[index], this.points[next], radius, this.tiles)) continue;
        links[index].push(next); links[next].push(index);
      }
    }
    const grid = { walkable, links, fields: new Map<number, Int16Array>() };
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
