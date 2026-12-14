/**
 * 受控武器对比的用例矩阵与几何点位生成器（无浏览器依赖，供实景脚本与 Node 单测共用）。
 */

export const COMPARISON_PLAYER_ORIGIN = { x: 420, y: 360 };
export const COMPARISON_DISTANCES = Object.freeze({
  close: 120,
  mid: 200,
  far: 290,
});

const ALL_ENHANCEMENTS_BY_WEAPON = Object.freeze({
  rifle: ['rifle_less_spread', 'rifle_heavy_barrel', 'rifle_tactical_reload'],
  aa12: ['aa12_drum', 'aa12_slug', 'aa12_dragon'],
  tesla: ['tesla_overcharge', 'tesla_arc_split', 'tesla_conductive'],
});

const AA12_PHASE2_BUILDS = Object.freeze([
  { id: 'base', enhancementIds: [] },
  { id: 'drum', enhancementIds: ['aa12_drum'] },
  { id: 'dragon', enhancementIds: ['aa12_dragon'] },
  { id: 'slug', enhancementIds: ['aa12_slug'] },
  { id: 'drum-dragon', enhancementIds: ['aa12_drum', 'aa12_dragon'] },
  { id: 'drum-slug', enhancementIds: ['aa12_drum', 'aa12_slug'] },
  { id: 'all', enhancementIds: ['aa12_drum', 'aa12_slug', 'aa12_dragon'] },
]);

/**
 * 构建武器对比用例列表。
 * - `baseline`：与 2026-12-03 一期 18 组用例完全一致（200px，base/enhanced）。
 * - `aa12-matrix`：二期核心矩阵——覆盖 AA-12 七种合法构筑在 120/200/290px 的单体与中距清群表现，
 *   并附带 M4A1 / TESLA 基础与满卡在 120/200/290px 的横向参照。
 */
export function buildComparisonCases(suite = 'baseline') {
  if (suite === 'baseline') {
    const cases = [];
    for (const weaponId of ['rifle', 'aa12', 'tesla']) {
      for (const enhanced of [false, true]) {
        for (const formation of ['column', 'spread', 'boss']) {
          const distanceId = 'mid';
          cases.push({
            label: `${weaponId}-${enhanced ? 'enhanced' : 'base'}-${formation}`,
            weaponId,
            buildId: enhanced ? 'enhanced' : 'base',
            enhancementIds: enhanced ? [...ALL_ENHANCEMENTS_BY_WEAPON[weaponId]] : [],
            formation,
            distanceId,
            distance: COMPARISON_DISTANCES[distanceId],
          });
        }
      }
    }
    return cases;
  }

  if (suite === 'aa12-matrix') {
    const cases = [];
    // 1. AA-12 全部合法部分构筑 × 三档交战距离（单体 Boss 输出对比）
    for (const build of AA12_PHASE2_BUILDS) {
      for (const distanceId of ['close', 'mid', 'far']) {
        cases.push({
          label: `aa12-${build.id}-boss-${distanceId}`,
          weaponId: 'aa12',
          buildId: build.id,
          enhancementIds: [...build.enhancementIds],
          formation: 'boss',
          distanceId,
          distance: COMPARISON_DISTANCES[distanceId],
        });
      }
      // 2. AA-12 各部分构筑在近/中距的纵列与分散清群表现
      for (const formation of ['column', 'spread']) {
        for (const distanceId of ['close', 'mid']) {
          cases.push({
            label: `aa12-${build.id}-${formation}-${distanceId}`,
            weaponId: 'aa12',
            buildId: build.id,
            enhancementIds: [...build.enhancementIds],
            formation,
            distanceId,
            distance: COMPARISON_DISTANCES[distanceId],
          });
        }
      }
    }
    // 3. M4A1 与 TESLA 在相同三档距离的单体与中距清群参照
    for (const weaponId of ['rifle', 'tesla']) {
      for (const enhanced of [false, true]) {
        const buildId = enhanced ? 'all' : 'base';
        const enhancementIds = enhanced ? [...ALL_ENHANCEMENTS_BY_WEAPON[weaponId]] : [];
        for (const distanceId of ['close', 'mid', 'far']) {
          cases.push({
            label: `${weaponId}-${buildId}-boss-${distanceId}`,
            weaponId,
            buildId,
            enhancementIds: [...enhancementIds],
            formation: 'boss',
            distanceId,
            distance: COMPARISON_DISTANCES[distanceId],
          });
        }
      }
    }
    return cases;
  }

  throw new Error(`Unsupported weapon comparison suite: ${suite}`);
}

/**
 * 按玩家站位与目标交战距离生成受控靶场点位，保证所有目标均落在 1280×720 安全区内。
 */
export function buildFormationPoints(formation, distance, player = COMPARISON_PLAYER_ORIGIN) {
  if (formation === 'boss') {
    return [{ x: player.x + distance, y: player.y }];
  }
  if (formation === 'column') {
    const startX = player.x + distance;
    return Array.from({ length: 8 }, (_, index) => ({
      x: startX + index * 20,
      y: player.y,
    }));
  }
  if (formation === 'spread') {
    const startX = player.x + distance;
    return Array.from({ length: 8 }, (_, index) => ({
      x: startX + (index % 2) * 60,
      y: player.y - 75 + Math.floor(index / 2) * 50,
    }));
  }
  throw new Error(`Unsupported formation: ${formation}`);
}

/** 从实景运行结果提炼紧凑摘要，保留所有超时与残余血量记录。 */
export function summarizeComparisonResults(suite, results) {
  return {
    suite,
    controlled: true,
    productionParameters: true,
    combatAIEnabled: false,
    totalCases: results.length,
    clearedCases: results.filter((entry) => entry.outcome === 'cleared').length,
    timeoutCases: results.filter((entry) => entry.outcome !== 'cleared').map((entry) => entry.label),
    cases: results.map((entry) => ({
      label: entry.label,
      weapon: entry.initial.weaponId,
      buildId: entry.initial.buildId,
      enhancementIds: entry.initial.modifiers,
      formation: entry.initial.formation,
      distanceId: entry.initial.distanceId,
      distance: entry.initial.distance,
      seconds: Number(entry.elapsedSeconds.toFixed(3)),
      outcome: entry.outcome,
      remainingHealth: entry.final.remaining.reduce((sum, target) => sum + target.hp, 0),
    })),
  };
}
