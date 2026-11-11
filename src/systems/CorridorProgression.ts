import { ENHANCEMENTS } from '../config/enhancements';
import { MAX_WEAPON_LOADOUT_SIZE } from '../config/loadout';
import { WEAPONS, type WeaponId } from '../config/weapons';
import type { CorridorRun } from './CorridorRules';

export const CORRIDOR_SELECTABLE_WEAPONS: readonly WeaponId[] = ['rifle', 'shotgun', 'smg', 'ak47', 'barrett', 'rpg', 'm79', 'm16a4', 'gatling', 'aa12', 'dual_uzi', 'tesla', 'railgun'];

export function corridorHasFullArsenal(owned: readonly WeaponId[]): boolean {
  return new Set(owned).size >= MAX_WEAPON_LOADOUT_SIZE;
}

export function corridorCanOfferEnhancement(owned: readonly WeaponId[], active: ReadonlySet<string>): boolean {
  return corridorHasFullArsenal(owned) && Object.values(ENHANCEMENTS).some(card => owned.includes(card.weaponId as WeaponId) && !active.has(card.id));
}

export function drawCorridorWeapons(run: CorridorRun, owned: readonly WeaponId[]): WeaponId[] {
  if (corridorHasFullArsenal(owned)) return [];
  const pool = CORRIDOR_SELECTABLE_WEAPONS.filter(id => !owned.includes(id));
  const choices: WeaponId[] = [];
  while (pool.length > 0 && choices.length < 4) {
    run.randomState = (Math.imul(run.randomState, 1664525) + 1013904223) >>> 0;
    choices.push(pool.splice(Math.floor(run.randomState / 0x100000000 * pool.length), 1)[0]);
  }
  return choices;
}

export function corridorWeaponDescription(id: WeaponId): { title: string; description: string } {
  const weapon = WEAPONS[id];
  if ('chargeShot' in weapon) return { title: '蓄力贯穿', description: '按住蓄力、松开发射。打穿重甲纵队，蓄力期间注意换位。' };
  if ('chainLightning' in weapon) return { title: '跳电清群', description: '电流在相邻感染体间跳跃，适合铺开的密集尸潮。' };
  if ('impactEffect' in weapon) return { title: '爆破清场', description: '范围爆炸清理密群，适合处理精英周围的护卫。注意换弹空档。' };
  if (weapon.pellets > 1) return { title: '扇面封线', description: '多弹丸覆盖整片通道，近处击退效果更稳，远处伤害衰减。' };
  if (weapon.penetration >= 3) return { title: '纵队贯穿', description: '沿一条射线连续贯穿敌人，适合清理前后重叠的尸群。' };
  return { title: '持续压制', description: '密集连射处理近处缺口，精英进场时可快速转火。' };
}
