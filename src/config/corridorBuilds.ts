import type { CharacterId } from './characters';
import type { WeaponId } from './weapons';
import type { SlowOnHitDef } from './types';

export const CORRIDOR_BUILD_IDS = ['pierce', 'explosive', 'control'] as const;
export type CorridorBuildId = typeof CORRIDOR_BUILD_IDS[number];
export const CORRIDOR_BUILD_MAX_LEVEL = 3;
export const CORRIDOR_CHOICE_INTERVAL_MS = 14_000;
export const CORRIDOR_CHOICE_RETRY_MS = 1000;
export const CORRIDOR_CHOICE_DRIFT_SPEED = 44;
export const CORRIDOR_BOSSES_PER_ROUND = 3;

export const CORRIDOR_BUILDS: Record<CorridorBuildId, { name: string; description: string; accent: number; weapons: readonly WeaponId[] }> = {
  pierce: { name: '穿透火线', description: '穿透纵队\n后续强化贯穿增伤', accent: 0x8fe8ff, weapons: ['rifle', 'barrett', 'm16a4', 'railgun', 'smg'] },
  explosive: { name: '连爆标记', description: '标记增伤\n击杀触发小型爆破', accent: 0xffa35c, weapons: ['rpg', 'm79', 'ak47', 'gatling'] },
  control: { name: '迟滞弹芯', description: '命中减速与击退\n用空间换取输出', accent: 0xb9afff, weapons: ['shotgun', 'aa12', 'tesla', 'dual_uzi', 'smg'] },
};

export const CORRIDOR_PREFERRED_BUILD = { pistol: 'explosive', shotgun: 'control', rifle: 'pierce' } as const;
export const CORRIDOR_ALLY_ROLE_IDS = ['gunner', 'sniper', 'control'] as const;
export type CorridorAllyRole = typeof CORRIDOR_ALLY_ROLE_IDS[number];
export const CORRIDOR_ALLY_ROLE_LIMIT = 2;

export interface CorridorAllyProfile {
  name: string;
  description: string;
  characterId: CharacterId;
  weaponId: WeaponId;
  damage: number;
  fireIntervalMs: number;
  bulletSpeed: number;
  penetration: number;
  priority: 'nearest' | 'boss' | 'breach';
  accent: number;
  slowOnHit?: SlowOnHitDef;
}

export const CORRIDOR_ALLY_ROLES: Record<CorridorAllyRole, CorridorAllyProfile> = {
  gunner: { name: '压制枪手', description: '快速扫射\n优先处理近敌', characterId: 'bastion', weaponId: 'rifle', damage: 24, fireIntervalMs: 480, bulletSpeed: 1200, penetration: 0, priority: 'nearest', accent: 0x8fe8ff },
  sniper: { name: '狙击援兵', description: '慢射高伤\n优先首领与重装', characterId: 'watcher', weaponId: 'barrett', damage: 95, fireIntervalMs: 1500, bulletSpeed: 1800, penetration: 2, priority: 'boss', accent: 0xffd37b },
  control: { name: '控场专员', description: '迟滞追兵\n优先拦截漏怪', characterId: 'runner', weaponId: 'tesla', damage: 14, fireIntervalMs: 700, bulletSpeed: 1200, penetration: 1, priority: 'breach', accent: 0xb9afff, slowOnHit: { duration: 1200, speedMultiplier: 0.55, tint: 0x8fe8ff } },
};

export function nextCorridorAllyRole(roles: readonly CorridorAllyRole[]): CorridorAllyRole {
  return CORRIDOR_ALLY_ROLE_IDS.find(role => roles.filter(existing => existing === role).length < CORRIDOR_ALLY_ROLE_LIMIT) ?? 'gunner';
}
