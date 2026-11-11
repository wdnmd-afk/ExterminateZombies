import { normalizeWeaponLoadout } from './loadout';
import { WEAPONS, type WeaponId } from './weapons';

export const CAMPAIGN_LEVEL_COUNT = 30;
export const CAMPAIGN_WEAPON_UNLOCK_LEVELS: Record<WeaponId, number> = {
  pistol: 0, smg: 1, shotgun: 2, rifle: 4, ak47: 6, m79: 8,
  dual_uzi: 10, m16a4: 12, barrett: 14, gatling: 16, flamethrower: 18,
  aa12: 20, tesla: 22, rpg: 24, cryo_sprayer: 26, railgun: 28, golden_m249: 30,
};

export function campaignLevelNumber(levelId: unknown): number | null {
  if (typeof levelId !== 'string' || !/^level_\d+$/.test(levelId)) return null;
  const value = Number(levelId.slice(6));
  return Number.isInteger(value) && value >= 1 && value <= CAMPAIGN_LEVEL_COUNT && levelId === `level_${value}` ? value : null;
}

export function getCampaignSlotLimit(levelId: string | null): number {
  const level = campaignLevelNumber(levelId) ?? 1;
  return level === 1 ? 1 : Math.min(6, 2 + Math.floor((level - 1) / 5));
}

export function getCampaignWeaponRewards(levelId: string): WeaponId[] {
  const level = campaignLevelNumber(levelId);
  return (Object.keys(WEAPONS) as WeaponId[]).filter(id => CAMPAIGN_WEAPON_UNLOCK_LEVELS[id] === level);
}

export function getCampaignAvailableWeapons(levelId: string | null, unlocked: readonly WeaponId[]): WeaponId[] {
  const level = campaignLevelNumber(levelId) ?? 1;
  return (Object.keys(WEAPONS) as WeaponId[]).filter(id => id === 'pistol' || (unlocked.includes(id) && CAMPAIGN_WEAPON_UNLOCK_LEVELS[id] < level));
}

export function normalizeCampaignLoadout(levelId: string | null, requested: unknown, unlocked: readonly WeaponId[]): WeaponId[] {
  return normalizeWeaponLoadout(requested, getCampaignAvailableWeapons(levelId, unlocked)).slice(0, getCampaignSlotLimit(levelId));
}
