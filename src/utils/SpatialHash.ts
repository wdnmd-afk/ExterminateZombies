/**
 * 面向高频邻近查询的均匀网格。每个对象只进入一个格子，查询只遍历相邻格，
 * 用于避免无尽与通道模式中感染体之间每帧全量两层遍历。
 *
 * 性能约束：使用整数坐标键并在 `rebuild` 期间复用桶数组，避免每帧产生数千次
 * 模板字符串与短命数组分配引发 GC 抖动。
 */
export interface SpatialPoint {
  x: number;
  y: number;
}

const CELL_OFFSET = 32768;
const CELL_STRIDE = 65536;
/** 空桶长期积累的回收阈值，防止极端越界坐标让 Map 无限膨胀。 */
const MAX_RETAINED_BUCKETS = 512;

export class SpatialHash<T extends SpatialPoint> {
  private readonly cells = new Map<number, T[]>();
  private readonly activeBuckets: T[][] = [];

  constructor(private readonly cellSize: number) {}

  rebuild(items: readonly T[]): void {
    // 复用上一帧活跃桶的数组对象，仅清零 length，避免高频分配。
    for (let i = 0; i < this.activeBuckets.length; i += 1) {
      this.activeBuckets[i].length = 0;
    }
    this.activeBuckets.length = 0;
    if (this.cells.size > MAX_RETAINED_BUCKETS) {
      this.cells.clear();
    }

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const key = this.keyForCell(
        Math.floor(item.x / this.cellSize),
        Math.floor(item.y / this.cellSize),
      );
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = [];
        this.cells.set(key, bucket);
      }
      if (bucket.length === 0) {
        this.activeBuckets.push(bucket);
      }
      bucket.push(item);
    }
  }

  /** 零分配半径遍历，供每帧热路径（如感染体分离力）直接消费。 */
  forEachInRadius(x: number, y: number, radius: number, visitor: (item: T) => void): void {
    const minX = Math.floor((x - radius) / this.cellSize);
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minY = Math.floor((y - radius) / this.cellSize);
    const maxY = Math.floor((y + radius) / this.cellSize);

    for (let cellY = minY; cellY <= maxY; cellY += 1) {
      for (let cellX = minX; cellX <= maxX; cellX += 1) {
        const bucket = this.cells.get(this.keyForCell(cellX, cellY));
        if (!bucket || bucket.length === 0) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          visitor(bucket[i]);
        }
      }
    }
  }

  queryRadius(x: number, y: number, radius: number): T[] {
    const result: T[] = [];
    this.forEachInRadius(x, y, radius, (item) => {
      result.push(item);
    });
    return result;
  }

  clear(): void {
    this.activeBuckets.length = 0;
    this.cells.clear();
  }

  private keyForCell(cellX: number, cellY: number): number {
    return (cellX + CELL_OFFSET) * CELL_STRIDE + (cellY + CELL_OFFSET);
  }
}
