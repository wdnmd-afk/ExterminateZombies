/**
 * 保持 `systems/map/MapThemes` 路径兼容，真实纯数据表归属 `src/config/mapThemes.ts`
 * 以保证 Vite `game-config` chunk 无任何反向依赖 `systems/`。
 */
export {
  MAP_THEMES,
  resolveChapterMood,
  resolveMapTheme,
  type ChapterMood,
  type MapLightDef,
  type MapSurfaceKind,
  type MapThemeDef,
} from '../../config/mapThemes';
