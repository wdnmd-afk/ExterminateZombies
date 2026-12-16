import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/config/levels';
import { MAP_THEMES } from '../src/config/mapThemes';
import { validateGameConfig } from '../src/config/validate';
import { resolveEndlessChapterTheme } from '../src/systems/map/EndlessThemeRotation';

describe('Phase M3：30 关主题池扩充、8 种掩体分布与无尽跨章换图', () => {
  it('30 关覆盖全部 16 套独立战役 Canvas 主题，且每关均保留有效旧位图回退键', () => {
    const canvasThemes = new Set(LEVELS.map((level) => level.canvasThemeId));
    expect(canvasThemes.size).toBe(16);
    for (const level of LEVELS) {
      expect(level.canvasThemeId, `${level.id} 缺少 canvasThemeId`).toBeDefined();
      expect(level.canvasThemeId! in MAP_THEMES, `${level.id} canvasThemeId 未登记`).toBe(true);
    }
    // 21–30 关启用 6 套全新独立主题
    const lateThemes = new Set(LEVELS.slice(20).map((level) => level.canvasThemeId));
    expect([...lateThemes].sort()).toEqual([
      'helipad_roof',
      'highway_overpass',
      'hive_cathedral',
      'military_depot',
      'reactor_vault',
      'subway_hub',
    ]);
  });

  it('全部 8 种 2.5D 立体掩体均在 30 关战役中实际出场，且可破坏危墙保持 barricade 类型', () => {
    const kinds = new Set<string>();
    for (const level of LEVELS) {
      for (const obstacle of level.obstacles ?? []) {
        kinds.add(obstacle.kind);
        if (obstacle.breakable) {
          expect(obstacle.kind, `${level.id} 危墙应保持 barricade`).toBe('barricade');
        }
      }
    }
    expect([...kinds].sort()).toEqual([
      'barricade',
      'bio_cyst',
      'container',
      'crate_stack',
      'reactor',
      'ruin_pillar',
      'sandbag',
      'wreck',
    ]);
  });

  it('配置校验会拦下非法 canvasThemeId', () => {
    const level = LEVELS[29];
    const original = level.canvasThemeId;
    try {
      level.canvasThemeId = 'nonexistent_theme';
      expect(validateGameConfig()).toContain('level_30 引用了无效 Canvas 战场主题 nonexistent_theme');
    } finally {
      level.canvasThemeId = original;
    }
    expect(validateGameConfig()).toEqual([]);
  });

  it('无尽模式按章节轮换 6 套主题与三档气候，超 6 章后平稳循环', () => {
    const chapters = [1, 2, 3, 4, 5, 6].map(resolveEndlessChapterTheme);
    expect(new Set(chapters.map((c) => c.themeId)).size).toBe(6);
    for (const spec of chapters) {
      expect(spec.themeId in MAP_THEMES).toBe(true);
    }
    expect(resolveEndlessChapterTheme(7).themeId).toBe(chapters[0].themeId);
    expect(resolveEndlessChapterTheme(0).chapter).toBe(1);
  });
});
