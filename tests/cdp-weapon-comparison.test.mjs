import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPARISON_DISTANCES,
  COMPARISON_PLAYER_ORIGIN,
  buildComparisonCases,
  buildFormationPoints,
  summarizeComparisonResults,
} from '../scripts/cdp-weapon-comparison-matrix.mjs';

test('baseline 套件与一期 18 组用例完全向后兼容', () => {
  const cases = buildComparisonCases('baseline');
  assert.equal(cases.length, 18);
  assert.equal(cases[0].label, 'rifle-base-column');
  assert.equal(cases[0].distance, 200);
  assert.equal(cases.at(-1).label, 'tesla-enhanced-boss');
});

test('aa12-matrix 套件覆盖 AA-12 七种合法构筑、三档距离及 M4A1/TESLA 参照，坐标均在战场安全区内', () => {
  const cases = buildComparisonCases('aa12-matrix');
  const aa12Builds = new Set(cases.filter((item) => item.weaponId === 'aa12').map((item) => item.buildId));
  assert.deepEqual(
    [...aa12Builds].sort(),
    ['all', 'base', 'dragon', 'drum', 'drum-dragon', 'drum-slug', 'slug'],
  );

  const distances = new Set(cases.map((item) => item.distance));
  assert.deepEqual([...distances].sort((a, b) => a - b), [
    COMPARISON_DISTANCES.close,
    COMPARISON_DISTANCES.mid,
    COMPARISON_DISTANCES.far,
  ]);

  // 核验所有阵型在三档距离下均位于 1280×720 战场安全区内，不越界。
  for (const testCase of cases) {
    const points = buildFormationPoints(testCase.formation, testCase.distance, COMPARISON_PLAYER_ORIGIN);
    assert.ok(points.length > 0);
    for (const point of points) {
      assert.ok(point.x >= 40 && point.x <= 1240, `${testCase.label} x=${point.x}`);
      assert.ok(point.y >= 40 && point.y <= 680, `${testCase.label} y=${point.y}`);
    }
  }
});

test('summarizeComparisonResults 保留超时项与剩余血量', () => {
  const summary = summarizeComparisonResults('aa12-matrix', [
    {
      label: 'aa12-drum-boss-close',
      outcome: 'cleared',
      elapsedSeconds: 9.8123,
      initial: {
        weaponId: 'aa12',
        buildId: 'drum',
        modifiers: ['aa12_drum'],
        formation: 'boss',
        distanceId: 'close',
        distance: 120,
      },
      final: { remaining: [] },
    },
    {
      label: 'tesla-base-boss-far',
      outcome: 'timeout',
      elapsedSeconds: 75.01,
      initial: {
        weaponId: 'tesla',
        buildId: 'base',
        modifiers: [],
        formation: 'boss',
        distanceId: 'far',
        distance: 290,
      },
      final: { remaining: [{ hp: 260 }] },
    },
  ]);

  assert.equal(summary.totalCases, 2);
  assert.equal(summary.clearedCases, 1);
  assert.deepEqual(summary.timeoutCases, ['tesla-base-boss-far']);
  assert.equal(summary.cases[1].remainingHealth, 260);
});
