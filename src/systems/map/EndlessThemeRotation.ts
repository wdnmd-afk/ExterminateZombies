import type { ChapterMood } from './MapThemes';

export interface EndlessChapterThemeSpec {
  chapter: number;
  themeId: string;
  mood: ChapterMood;
}

const ENDLESS_CHAPTER_ROTATION: readonly Omit<EndlessChapterThemeSpec, 'chapter'>[] = [
  { themeId: 'level_1', mood: 'dusk' },           // 第 1 章：郊外荒路（黄昏）
  { themeId: 'level_3', mood: 'night_alert' },    // 第 2 章：封锁城区（夜战）
  { themeId: 'level_6', mood: 'night_alert' },    // 第 3 章：港口货运场（夜战）
  { themeId: 'level_8', mood: 'night_alert' },    // 第 4 章：生物研究站（夜战）
  { themeId: 'reactor_vault', mood: 'crisis' },   // 第 5 章：地下反应堆密室（危机）
  { themeId: 'hive_cathedral', mood: 'crisis' },  // 第 6 章：终局母巢深渊（危机）
];

/**
 * 按无尽模式章节号解析当前战场主题与氛围。
 * 第 1–6 章逐章推进，后续章节按 6 章周期循环演进，解决无尽模式永远单调一张图的问题。
 */
export function resolveEndlessChapterTheme(chapter: number): EndlessChapterThemeSpec {
  const safeChapter = Number.isInteger(chapter) && chapter >= 1 ? chapter : 1;
  const entry = ENDLESS_CHAPTER_ROTATION[(safeChapter - 1) % ENDLESS_CHAPTER_ROTATION.length];
  return {
    chapter: safeChapter,
    themeId: entry.themeId,
    mood: entry.mood,
  };
}
