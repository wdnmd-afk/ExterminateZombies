import { describe, expect, it } from 'vitest';
import { SpatialHash } from '../src/utils/SpatialHash';

describe('SpatialHash', () => {
  it('只返回查询覆盖格中的对象', () => {
    const hash = new SpatialHash<{ id: string; x: number; y: number }>(50);
    hash.rebuild([
      { id: 'near-a', x: 12, y: 16 },
      { id: 'near-b', x: 62, y: 18 },
      { id: 'far', x: 420, y: 360 },
    ]);

    const ids = hash.queryRadius(30, 20, 70).map((entry) => entry.id);
    expect(ids).toContain('near-a');
    expect(ids).toContain('near-b');
    expect(ids).not.toContain('far');
  });

  it('重建时清除上一帧对象', () => {
    const hash = new SpatialHash<{ id: string; x: number; y: number }>(64);
    hash.rebuild([{ id: 'old', x: 10, y: 10 }]);
    hash.rebuild([{ id: 'new', x: 10, y: 10 }]);
    expect(hash.queryRadius(10, 10, 20).map((entry) => entry.id)).toEqual(['new']);
  });

  it('支持负坐标与连续多帧桶复用，forEachInRadius 与 queryRadius 返回集合一致', () => {
    const hash = new SpatialHash<{ id: string; x: number; y: number }>(96);
    hash.rebuild([
      { id: 'neg', x: -24, y: -18 },
      { id: 'origin', x: 12, y: 15 },
      { id: 'far', x: 1260, y: 700 },
    ]);

    const visited: string[] = [];
    hash.forEachInRadius(0, 0, 100, (item) => visited.push(item.id));
    expect(visited.sort()).toEqual(['neg', 'origin']);
    expect(hash.queryRadius(0, 0, 100).map((item) => item.id).sort()).toEqual(['neg', 'origin']);

    // 第二帧迁移到新格子后，旧格子中的对象不会残留。
    hash.rebuild([{ id: 'moved', x: 500, y: 300 }]);
    expect(hash.queryRadius(0, 0, 100)).toEqual([]);
    expect(hash.queryRadius(500, 300, 40).map((item) => item.id)).toEqual(['moved']);
  });
});
