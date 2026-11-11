import { DEFAULT_KEYBINDS, isKnownKeybindCode, type Keybinds } from '../config/keybinds';
import {
  createDefaultWeaponLoadout,
  normalizeWeaponLoadout,
} from '../config/loadout';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { campaignLevelNumber, getCampaignWeaponRewards, normalizeCampaignLoadout } from '../config/campaignProgression';
import { BrowserSaveDatabase } from './BrowserSaveDatabase';
import { normalizeCampaignRecords, updateCampaignRecord, type CampaignRecords } from './CampaignProgress';
import { normalizeFrenzyRecords } from './FrenzyRules';
import { normalizeCorridorRecords } from './CorridorRules';
import {
  DEFAULT_CHARACTER_ID,
  isCharacterId,
  type CharacterId,
} from '../config/characters';

const PREFIX = 'ez:';
export const CURRENT_SAVE_VERSION = 8;

export interface AudioSettings {
  enabled: boolean;
  masterVolume: number;
  effectsVolume: number;
  musicVolume: number;
}

export type AccessibilityLevel = 'off' | 'low' | 'medium' | 'high';
export interface AccessibilitySettings {
  shake: AccessibilityLevel;
  flash: AccessibilityLevel;
  blood: boolean;
  slowMotion: AccessibilityLevel;
}

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  shake: 'high', flash: 'high', blood: true, slowMotion: 'high',
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  enabled: false,
  masterVolume: 0.8,
  effectsVolume: 0.8,
  musicVolume: 0.45,
};

/** 存档键名常量，避免散落的字符串。 */
export const SAVE_KEYS = {
  saveVersion: 'saveVersion',
  keybinds: 'keybinds',
  unlockedLevels: 'unlockedLevels',
  endlessBestWave: 'endlessBestWave',
  frenzyRecords: 'frenzyRecords',
  corridorRecords: 'corridorRecords',
  audioSettings: 'audioSettings',
  accessibilitySettings: 'accessibilitySettings',
  unlockedWeapons: 'unlockedWeapons',
  preferredStarterWeapon: 'preferredStarterWeapon',
  weaponLoadout: 'weaponLoadout',
  initialWeaponSelectionCompleted: 'initialWeaponSelectionCompleted',
  preferredCharacterId: 'preferredCharacterId',
  campaignRecords: 'campaignRecords',
  campaignLoadouts: 'campaignLoadouts',
  lastCampaignLevel: 'lastCampaignLevel',
} as const;

/** storage 不可用时的内存兜底。 */
const memoryFallback = new Map<string, string>();
let migrationChecked = false;
let databaseHydrated = false;
let initializePromise: Promise<void> | null = null;
const database = new BrowserSaveDatabase();

function readRaw(key: string): string | null {
  if (databaseHydrated) return memoryFallback.get(key) ?? null;
  try {
    if (typeof window === 'undefined') return memoryFallback.get(key) ?? null;
    return window.localStorage.getItem(PREFIX + key) ?? memoryFallback.get(key) ?? null;
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

function writeRaw(key: string, value: string): void {
  memoryFallback.set(key, value);
  database.write(key, value);
  try {
    if (typeof window === 'undefined') {
      memoryFallback.set(key, value);
      return;
    }
    window.localStorage.setItem(PREFIX + key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

function removeRaw(key: string): void {
  memoryFallback.delete(key);
  database.write(key, null);
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(PREFIX + key);
  } catch {
    // localStorage 不可用时内存兜底已在上方清理。
  }
}

function parseRaw(key: string): unknown {
  const raw = readRaw(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeKeybinds(value: unknown): Keybinds {
  const source = isRecord(value) ? value : {};
  const normalized = { ...DEFAULT_KEYBINDS };
  for (const action of Object.keys(DEFAULT_KEYBINDS) as Array<keyof Keybinds>) {
    const candidate = source[action];
    if (typeof candidate === 'string' && isKnownKeybindCode(candidate)) {
      normalized[action] = candidate;
    }
  }
  return normalized;
}

export function normalizeUnlockedLevels(value: unknown): string[] {
  if (!Array.isArray(value)) return ['level_1'];
  return [...new Set(['level_1', ...value.filter((entry): entry is string => campaignLevelNumber(entry) !== null)])];
}

const KNOWN_WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

export function normalizeUnlockedWeapons(value: unknown): WeaponId[] {
  const source = Array.isArray(value) ? new Set(value) : new Set<unknown>();
  // 手枪是所有存档的保底许可，旧存档和损坏存档都不能把它移除。
  source.add('pistol');
  return KNOWN_WEAPON_IDS.filter((weaponId) => source.has(weaponId));
}

export function normalizePreferredStarterWeapon(value: unknown): WeaponId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(WEAPONS, value)
    ? value as WeaponId
    : 'pistol';
}

export function normalizeInitialWeaponSelectionCompleted(value: unknown): boolean {
  return value === true;
}

export function normalizePreferredCharacterId(value: unknown): CharacterId {
  return isCharacterId(value) ? value : DEFAULT_CHARACTER_ID;
}

export function normalizeBestWave(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

export function normalizeAudioSettings(value: unknown): AudioSettings {
  const source = isRecord(value) ? value : {};
  const clampVolume = (candidate: unknown, fallback: number): number => (
    typeof candidate === 'number' && Number.isFinite(candidate)
      ? Math.min(1, Math.max(0, candidate))
      : fallback
  );
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_AUDIO_SETTINGS.enabled,
    masterVolume: clampVolume(source.masterVolume, DEFAULT_AUDIO_SETTINGS.masterVolume),
    effectsVolume: clampVolume(source.effectsVolume, DEFAULT_AUDIO_SETTINGS.effectsVolume),
    musicVolume: clampVolume(source.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume),
  };
}

export function normalizeAccessibilitySettings(value: unknown): AccessibilitySettings {
  const source = isRecord(value) ? value : {};
  const level = (candidate: unknown, fallback: AccessibilityLevel): AccessibilityLevel => (
    candidate === 'off' || candidate === 'low' || candidate === 'medium' || candidate === 'high'
      ? candidate : fallback
  );
  return {
    shake: level(source.shake, DEFAULT_ACCESSIBILITY_SETTINGS.shake),
    flash: level(source.flash, DEFAULT_ACCESSIBILITY_SETTINGS.flash),
    blood: typeof source.blood === 'boolean' ? source.blood : DEFAULT_ACCESSIBILITY_SETTINGS.blood,
    slowMotion: level(source.slowMotion, DEFAULT_ACCESSIBILITY_SETTINGS.slowMotion),
  };
}

function normalizeValue<T>(key: string, value: unknown, fallback: T): T {
  switch (key) {
    case SAVE_KEYS.keybinds:
      return normalizeKeybinds(value) as T;
    case SAVE_KEYS.unlockedLevels:
      return normalizeUnlockedLevels(value) as T;
    case SAVE_KEYS.endlessBestWave:
      return normalizeBestWave(value) as T;
    case SAVE_KEYS.frenzyRecords:
      return normalizeFrenzyRecords(value) as T;
    case SAVE_KEYS.corridorRecords:
      return normalizeCorridorRecords(value) as T;
    case SAVE_KEYS.audioSettings:
      return normalizeAudioSettings(value) as T;
    case SAVE_KEYS.accessibilitySettings:
      return normalizeAccessibilitySettings(value) as T;
    case SAVE_KEYS.unlockedWeapons:
      return normalizeUnlockedWeapons(value) as T;
    case SAVE_KEYS.preferredStarterWeapon:
      return normalizePreferredStarterWeapon(value) as T;
    case SAVE_KEYS.weaponLoadout:
      return normalizeWeaponLoadout(
        value,
        normalizeUnlockedWeapons(parseRaw(SAVE_KEYS.unlockedWeapons)),
      ) as T;
    case SAVE_KEYS.initialWeaponSelectionCompleted:
      return normalizeInitialWeaponSelectionCompleted(value) as T;
    case SAVE_KEYS.preferredCharacterId:
      return normalizePreferredCharacterId(value) as T;
    case SAVE_KEYS.campaignRecords:
      return normalizeCampaignRecords(value) as T;
    case SAVE_KEYS.campaignLoadouts:
      return Object.fromEntries(Object.entries(isRecord(value) ? value : {}).filter(([levelId]) => campaignLevelNumber(levelId) !== null).map(([levelId, loadout]) => [levelId, normalizeCampaignLoadout(levelId, loadout, normalizeUnlockedWeapons(parseRaw(SAVE_KEYS.unlockedWeapons)))])) as T;
    case SAVE_KEYS.lastCampaignLevel:
      return (campaignLevelNumber(value) !== null ? value : campaignLevelNumber(fallback) !== null ? fallback : 'level_1') as T;
    case SAVE_KEYS.saveVersion:
      return CURRENT_SAVE_VERSION as T;
    default:
      return value === undefined ? fallback : value as T;
  }
}

function migrateLegacySave(): void {
  if (migrationChecked) return;
  migrationChecked = true;

  const storedVersion = parseRaw(SAVE_KEYS.saveVersion);
  const version = typeof storedVersion === 'number' && Number.isInteger(storedVersion)
    ? storedVersion
    : 0;
  if (version >= CURRENT_SAVE_VERSION) return;

  // 旧版本使用同名独立键；归一化后原位写回即可完成兼容迁移。
  writeRaw(SAVE_KEYS.keybinds, JSON.stringify(normalizeKeybinds(parseRaw(SAVE_KEYS.keybinds))));
  writeRaw(SAVE_KEYS.unlockedLevels, JSON.stringify(normalizeUnlockedLevels(parseRaw(SAVE_KEYS.unlockedLevels))));
  writeRaw(SAVE_KEYS.endlessBestWave, JSON.stringify(normalizeBestWave(parseRaw(SAVE_KEYS.endlessBestWave))));
  writeRaw(SAVE_KEYS.audioSettings, JSON.stringify(normalizeAudioSettings(parseRaw(SAVE_KEYS.audioSettings))));
  writeRaw(SAVE_KEYS.accessibilitySettings, JSON.stringify(normalizeAccessibilitySettings(parseRaw(SAVE_KEYS.accessibilitySettings))));
  const unlockedWeapons = normalizeUnlockedWeapons(parseRaw(SAVE_KEYS.unlockedWeapons));
  writeRaw(SAVE_KEYS.unlockedWeapons, JSON.stringify(unlockedWeapons));
  const preferred = normalizePreferredStarterWeapon(parseRaw(SAVE_KEYS.preferredStarterWeapon));
  const normalizedPreferred = unlockedWeapons.includes(preferred) ? preferred : 'pistol';
  writeRaw(
    SAVE_KEYS.preferredStarterWeapon,
    JSON.stringify(normalizedPreferred),
  );
  const storedLoadout = parseRaw(SAVE_KEYS.weaponLoadout);
  const weaponLoadout = Array.isArray(storedLoadout)
    ? normalizeWeaponLoadout(storedLoadout, unlockedWeapons)
    : createDefaultWeaponLoadout(unlockedWeapons, normalizedPreferred);
  writeRaw(SAVE_KEYS.weaponLoadout, JSON.stringify(weaponLoadout));
  writeRaw(
    SAVE_KEYS.initialWeaponSelectionCompleted,
    JSON.stringify(normalizeInitialWeaponSelectionCompleted(parseRaw(SAVE_KEYS.initialWeaponSelectionCompleted))),
  );
  writeRaw(
    SAVE_KEYS.preferredCharacterId,
    JSON.stringify(normalizePreferredCharacterId(parseRaw(SAVE_KEYS.preferredCharacterId))),
  );
  writeRaw(SAVE_KEYS.saveVersion, JSON.stringify(CURRENT_SAVE_VERSION));
}

export const SaveManager = {
  initialize(): Promise<void> {
    if (initializePromise) return initializePromise;
    initializePromise = (async () => {
      const legacy = Object.fromEntries(Object.values(SAVE_KEYS).map(key => [key, readRaw(key)]).filter(([, value]) => value !== null)) as Record<string, string>;
      const entries = await database.initialize(legacy);
      for (const [key, value] of Object.entries(entries)) {
        if (value === null) memoryFallback.delete(key);
        else memoryFallback.set(key, value);
        try {
          if (value === null) window.localStorage.removeItem(PREFIX + key);
          else window.localStorage.setItem(PREFIX + key, value);
        } catch { }
      }
      databaseHydrated = true;
      migrationChecked = false;
      migrateLegacySave();
      await database.flush();
    })();
    return initializePromise;
  },

  flush(): Promise<boolean> { return database.flush(); },

  getStorageStatus(): 'opening' | 'indexeddb' | 'fallback' { return database.getStatus(); },

  /** 读取、解析并校验已知存档；缺失或损坏时返回安全值。 */
  load<T>(key: string, fallback: T): T {
    migrateLegacySave();
    return normalizeValue(key, parseRaw(key), fallback);
  },

  /** JSON 序列化后写入。 */
  save<T>(key: string, value: T): void {
    migrateLegacySave();
    try {
      writeRaw(key, JSON.stringify(normalizeValue(key, value, value)));
    } catch {
      /* 序列化失败（如循环引用）时保留旧值，不影响本局游戏。 */
    }
  },

  getUnlockedWeapons(): WeaponId[] {
    return this.load<WeaponId[]>(SAVE_KEYS.unlockedWeapons, ['pistol']);
  },

  getPreferredStarterWeapon(): WeaponId {
    const weaponLoadout = this.getWeaponLoadout();
    const preferred = this.load<WeaponId>(SAVE_KEYS.preferredStarterWeapon, 'pistol');
    return weaponLoadout.includes(preferred) ? preferred : weaponLoadout.find((weaponId) => weaponId !== 'pistol') ?? 'pistol';
  },

  getWeaponLoadout(): WeaponId[] {
    const unlockedWeapons = this.getUnlockedWeapons();
    return normalizeWeaponLoadout(
      this.load<WeaponId[]>(SAVE_KEYS.weaponLoadout, ['pistol']),
      unlockedWeapons,
    );
  },

  needsInitialWeaponSelection(): boolean {
    return false;
  },

  completeInitialWeaponSelection(weaponIds: readonly WeaponId[]): boolean {
    const unlocked = this.getUnlockedWeapons();
    const normalized = normalizeWeaponLoadout(weaponIds, unlocked);
    if (normalized.length !== weaponIds.length || weaponIds.some(id => !unlocked.includes(id)) || new Set(weaponIds).size !== weaponIds.length) return false;
    this.setWeaponLoadout(normalized);
    this.save(SAVE_KEYS.initialWeaponSelectionCompleted, true);
    return true;
  },

  getCampaignLoadout(levelId: string): WeaponId[] {
    const loadouts = this.load<Record<string, WeaponId[]>>(SAVE_KEYS.campaignLoadouts, {});
    return normalizeCampaignLoadout(levelId, loadouts[levelId] ?? this.getWeaponLoadout(), this.getUnlockedWeapons());
  },

  setCampaignLoadout(levelId: string, loadout: readonly WeaponId[]): WeaponId[] {
    const normalized = normalizeCampaignLoadout(levelId, loadout, this.getUnlockedWeapons());
    if (campaignLevelNumber(levelId) !== null) {
      const loadouts = this.load<Record<string, WeaponId[]>>(SAVE_KEYS.campaignLoadouts, {});
      this.save(SAVE_KEYS.campaignLoadouts, { ...loadouts, [levelId]: normalized });
    }
    return normalized;
  },

  recordCampaignProgress(levelId: string, update: { attempt?: boolean; wave?: number; score?: number; elapsedMs?: number; cleared?: boolean }): WeaponId[] {
    const level = campaignLevelNumber(levelId);
    if (level === null) return [];
    const records = this.load<CampaignRecords>(SAVE_KEYS.campaignRecords, {});
    this.save(SAVE_KEYS.campaignRecords, updateCampaignRecord(records, levelId, update));
    this.save(SAVE_KEYS.lastCampaignLevel, levelId);
    const rewards: WeaponId[] = [];
    if (update.cleared) {
      const unlocked = this.load<string[]>(SAVE_KEYS.unlockedLevels, ['level_1']);
      this.save(SAVE_KEYS.unlockedLevels, [...new Set(['level_1', ...unlocked, ...(level < 30 ? [`level_${level + 1}`] : [])])]);
      for (const weaponId of getCampaignWeaponRewards(levelId)) if (this.unlockWeapon(weaponId)) rewards.push(weaponId);
      if (level < 30) this.save(SAVE_KEYS.lastCampaignLevel, `level_${level + 1}`);
    }
    return rewards;
  },

  getPreferredCharacterId(): CharacterId {
    return this.load<CharacterId>(SAVE_KEYS.preferredCharacterId, DEFAULT_CHARACTER_ID);
  },

  setPreferredCharacterId(characterId: CharacterId): void {
    this.save(SAVE_KEYS.preferredCharacterId, characterId);
  },

  setWeaponLoadout(weaponIds: readonly WeaponId[]): WeaponId[] {
    const normalized = normalizeWeaponLoadout(weaponIds, this.getUnlockedWeapons());
    this.save(SAVE_KEYS.weaponLoadout, normalized);
    const preferred = this.load<WeaponId>(SAVE_KEYS.preferredStarterWeapon, 'pistol');
    if (!normalized.includes(preferred)) {
      this.save(
        SAVE_KEYS.preferredStarterWeapon,
        normalized.find((weaponId) => weaponId !== 'pistol') ?? 'pistol',
      );
    }
    return normalized;
  },

  unlockWeapon(weaponId: WeaponId): boolean {
    const unlockedWeapons = this.getUnlockedWeapons();
    if (unlockedWeapons.includes(weaponId)) return false;
    this.save(SAVE_KEYS.unlockedWeapons, [...unlockedWeapons, weaponId]);
    const weaponLoadout = this.getWeaponLoadout();
    this.setWeaponLoadout([...weaponLoadout, weaponId]);
    return true;
  },

  setPreferredStarterWeapon(weaponId: WeaponId): boolean {
    if (!this.getWeaponLoadout().includes(weaponId)) return false;
    this.save(SAVE_KEYS.preferredStarterWeapon, weaponId);
    return true;
  },

  /** 清除战役、军械许可与无尽纪录，保留键位、音量和辅助设置。 */
  resetProgress(initialLevelId: string): void {
    this.save(SAVE_KEYS.campaignRecords, {});
    this.save(SAVE_KEYS.campaignLoadouts, {});
    this.save(SAVE_KEYS.lastCampaignLevel, initialLevelId);
    this.save(SAVE_KEYS.unlockedLevels, [initialLevelId]);
    this.save(SAVE_KEYS.endlessBestWave, 0);
    this.save(SAVE_KEYS.frenzyRecords, {});
    this.save(SAVE_KEYS.corridorRecords, {});
    this.save(SAVE_KEYS.unlockedWeapons, ['pistol']);
    this.save(SAVE_KEYS.preferredStarterWeapon, 'pistol');
    this.save(SAVE_KEYS.weaponLoadout, ['pistol']);
    this.save(SAVE_KEYS.initialWeaponSelectionCompleted, false);
    void this.flush();
  },

  /** 清除所有项目存档并恢复当前版本默认结构。 */
  resetAll(initialLevelId: string): void {
    Object.values(SAVE_KEYS).forEach(removeRaw);
    migrationChecked = false;
    this.save(SAVE_KEYS.keybinds, { ...DEFAULT_KEYBINDS });
    this.save(SAVE_KEYS.unlockedLevels, [initialLevelId]);
    this.save(SAVE_KEYS.endlessBestWave, 0);
    this.save(SAVE_KEYS.frenzyRecords, {});
    this.save(SAVE_KEYS.corridorRecords, {});
    this.save(SAVE_KEYS.audioSettings, { ...DEFAULT_AUDIO_SETTINGS });
    this.save(SAVE_KEYS.accessibilitySettings, { ...DEFAULT_ACCESSIBILITY_SETTINGS });
    this.save(SAVE_KEYS.preferredCharacterId, DEFAULT_CHARACTER_ID);
    this.save(SAVE_KEYS.unlockedWeapons, ['pistol']);
    this.save(SAVE_KEYS.preferredStarterWeapon, 'pistol');
    this.save(SAVE_KEYS.weaponLoadout, ['pistol']);
    this.save(SAVE_KEYS.initialWeaponSelectionCompleted, false);
    this.save(SAVE_KEYS.campaignRecords, {});
    this.save(SAVE_KEYS.campaignLoadouts, {});
    this.save(SAVE_KEYS.lastCampaignLevel, initialLevelId);
    void this.flush();
  },
};
