import { CORRIDOR_CARDS, CORRIDOR_MAX_ALLIES, CORRIDOR_MAX_BONUS_PROJECTILES, CORRIDOR_MAX_DAMAGE_STACKS, type CorridorCardKind } from '../config/corridor';
import { CORRIDOR_ALLY_ROLES, CORRIDOR_ALLY_ROLE_IDS, CORRIDOR_ALLY_ROLE_LIMIT, CORRIDOR_BUILDS, CORRIDOR_BUILD_IDS, CORRIDOR_BUILD_MAX_LEVEL, CORRIDOR_PREFERRED_BUILD, type CorridorAllyRole, type CorridorBuildId } from '../config/corridorBuilds';
import { MAX_WEAPON_LOADOUT_SIZE } from '../config/loadout';
import { WEAPONS, type WeaponId } from '../config/weapons';
import type { WeaponDef } from '../config/types';
import type { CorridorRun } from './CorridorRules';
import { corridorCanOfferEnhancement, corridorHasFullArsenal } from './CorridorProgression';

export type CorridorChoiceKind = 'build' | 'ally' | 'reward' | 'arsenal';

export interface CorridorChoiceOffer {
  id: string;
  kind: CorridorCardKind;
  title: string;
  description: string;
  accent: number;
  buildId?: CorridorBuildId;
  allyRole?: CorridorAllyRole;
  weaponId?: WeaponId;
}

function randomIndex(run: CorridorRun, length: number): number {
  run.randomState = (Math.imul(run.randomState, 1664525) + 1013904223) >>> 0;
  return Math.floor(run.randomState / 0x100000000 * length);
}

function utility(kind: 'supply' | 'barrage' | 'projectile' | 'damage'): CorridorChoiceOffer {
  const definition = CORRIDOR_CARDS[kind];
  return { id: kind, kind, title: definition.title, description: definition.subtitle, accent: definition.accent };
}

function buildOffer(id: CorridorBuildId, level: number): CorridorChoiceOffer {
  const build = CORRIDOR_BUILDS[id];
  const description = level === 1 ? build.description : id === 'pierce'
    ? `额外贯穿 ${level * 2} 体\n${level === 3 ? '贯穿增伤与击退' : '连续命中逐次增伤'}`
    : id === 'explosive' ? `标记增伤 ${level * 12}%\n扩大击杀爆破范围`
      : `命中减速 ${Math.round((0.25 + level * 0.1) * 100)}%\n更强击退与迟滞`;
  return { id: `build:${id}:${level}`, kind: 'build', buildId: id, title: `${build.name}${['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][level]}`, description, accent: build.accent };
}

function choosePair(run: CorridorRun, candidates: CorridorChoiceOffer[]): [CorridorChoiceOffer, CorridorChoiceOffer] {
  const pool = [...candidates];
  const first = pool.splice(randomIndex(run, pool.length), 1)[0];
  const second = pool[randomIndex(run, pool.length)];
  return [first, second];
}

export function createCorridorChoice(run: CorridorRun, kind: CorridorChoiceKind, ownedWeapons: readonly WeaponId[], activeEnhancements: ReadonlySet<string> = new Set()): [CorridorChoiceOffer, CorridorChoiceOffer] {
  if (kind === 'arsenal') {
    const rewardKind = !corridorHasFullArsenal(ownedWeapons) ? 'weapon' : corridorCanOfferEnhancement(ownedWeapons, activeEnhancements) ? 'enhancement' : 'barrage';
    const definition = CORRIDOR_CARDS[rewardKind];
    const growth: CorridorChoiceOffer = { id: `arsenal:${rewardKind}`, kind: rewardKind, title: definition.title, description: definition.subtitle, accent: definition.accent };
    const roles = CORRIDOR_ALLY_ROLE_IDS.filter(role => run.allyRoles.filter(existing => existing === role).length < CORRIDOR_ALLY_ROLE_LIMIT);
    if (run.alliesSummoned < CORRIDOR_MAX_ALLIES && run.choiceSerial % 3 !== 2) {
      const role = roles[randomIndex(run, roles.length)];
      const profile = CORRIDOR_ALLY_ROLES[role];
      return [growth, { id: `ally:${role}`, kind: 'ally', allyRole: role, title: profile.name, description: profile.description, accent: profile.accent }];
    }
    return [growth, utility(rewardKind === 'barrage' || run.choiceSerial % 2 === 0 ? 'supply' : 'barrage')];
  }
  if (!run.buildId || kind === 'build') {
    const preferred = CORRIDOR_PREFERRED_BUILD[run.presetId];
    const alternatives = CORRIDOR_BUILD_IDS.filter(id => id !== preferred);
    const pair = [buildOffer(preferred, 1), buildOffer(alternatives[randomIndex(run, alternatives.length)], 1)] as [CorridorChoiceOffer, CorridorChoiceOffer];
    return randomIndex(run, 2) === 0 ? pair : [pair[1], pair[0]];
  }
  if (kind === 'ally' && run.alliesSummoned < CORRIDOR_MAX_ALLIES) {
    const roles = CORRIDOR_ALLY_ROLE_IDS.filter(role => run.allyRoles.filter(existing => existing === role).length < CORRIDOR_ALLY_ROLE_LIMIT);
    return choosePair(run, roles.map(role => ({ id: `ally:${role}`, kind: 'ally', allyRole: role, title: CORRIDOR_ALLY_ROLES[role].name, description: CORRIDOR_ALLY_ROLES[role].description, accent: CORRIDOR_ALLY_ROLES[role].accent })));
  }
  const candidates: CorridorChoiceOffer[] = [utility('supply'), utility('barrage')];
  if (kind === 'reward') {
    if (run.bonusProjectiles < CORRIDOR_MAX_BONUS_PROJECTILES) candidates.push(utility('projectile'));
    if (run.damageStacks < CORRIDOR_MAX_DAMAGE_STACKS) candidates.push(utility('damage'));
    if (ownedWeapons.length < MAX_WEAPON_LOADOUT_SIZE) {
      const weapons = CORRIDOR_BUILDS[run.buildId].weapons.filter(id => !ownedWeapons.includes(id));
      if (weapons.length > 0) {
        const weaponId = weapons[randomIndex(run, weapons.length)];
        candidates.push({ id: `weapon:${weaponId}`, kind: 'weapon', weaponId, title: WEAPONS[weaponId].name, description: '编入新武器\n不自动切换主武器', accent: WEAPONS[weaponId].color });
      }
    }
    if (run.buildLevel < CORRIDOR_BUILD_MAX_LEVEL) {
      const upgrade = buildOffer(run.buildId, run.buildLevel + 1);
      const alternative = candidates[randomIndex(run, candidates.length)];
      return randomIndex(run, 2) === 0 ? [upgrade, alternative] : [alternative, upgrade];
    }
  }
  return choosePair(run, candidates);
}

export function claimCorridorChoice(run: CorridorRun, choiceId: number, offer: CorridorChoiceOffer): boolean {
  if (run.phase !== 'running' || run.activeChoiceId !== choiceId) return false;
  run.activeChoiceId = null;
  run.choicesMade.push({ at: run.elapsedMs, offerId: offer.id, label: offer.title });
  return true;
}

export function applyCorridorBuildChoice(run: CorridorRun, buildId: CorridorBuildId): boolean {
  if (run.phase !== 'running' || (run.buildId !== null && run.buildId !== buildId) || run.buildLevel >= CORRIDOR_BUILD_MAX_LEVEL) return false;
  run.buildId = buildId;
  run.buildLevel += 1;
  return true;
}

export function applyCorridorBuildWeapon(weapon: WeaponDef, run?: CorridorRun): WeaponDef {
  if (!run?.buildId || run.buildLevel <= 0) return weapon;
  const level = Math.min(CORRIDOR_BUILD_MAX_LEVEL, run.buildLevel);
  if (run.buildId === 'pierce') return {
    ...weapon, color: CORRIDOR_BUILDS.pierce.accent, penetration: weapon.penetration + level * 2,
    bulletSpeed: weapon.bulletSpeed * 1.12,
    chainBonus: level >= 2 ? Math.max(weapon.chainBonus ?? 1, 1.12 + level * 0.035) : weapon.chainBonus,
    knockback: level >= 3 ? Math.max(weapon.knockback ?? 0, 30) : weapon.knockback,
  };
  if (run.buildId === 'explosive') return {
    ...weapon, color: CORRIDOR_BUILDS.explosive.accent, damage: weapon.damage * 0.92,
    markOnHit: { duration: Math.max(weapon.markOnHit?.duration ?? 0, 3000), damageFactor: Math.max(weapon.markOnHit?.damageFactor ?? 1, 1 + level * 0.12) },
    killExplosion: { ...weapon.killExplosion, kind: 'explosion', damage: Math.max(weapon.killExplosion?.damage ?? 0, Math.min(170, Math.max(45, weapon.damage * (0.85 + level * 0.35)))), radius: Math.max(weapon.killExplosion?.radius ?? 0, 78 + level * 14) },
  };
  return {
    ...weapon, color: CORRIDOR_BUILDS.control.accent, damage: weapon.damage * 0.9,
    slowOnHit: { duration: Math.max(weapon.slowOnHit?.duration ?? 0, 900 + level * 300), speedMultiplier: Math.min(weapon.slowOnHit?.speedMultiplier ?? 1, 0.75 - level * 0.1), tint: 0x9fcfff },
    knockback: Math.max(weapon.knockback ?? 0, 20 + level * 10),
  };
}
