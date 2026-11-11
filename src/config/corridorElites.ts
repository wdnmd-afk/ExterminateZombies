import type { ZombieEliteDef } from './types';
import type { NormalZombieId } from './zombies';

export const CORRIDOR_ELITE_FIRST_MS = 18_000;
export const CORRIDOR_ELITE_INTERVAL_MS = 22_000;
export const CORRIDOR_ELITE_LIMIT = 3;
export const CORRIDOR_ELITES: readonly { type: NormalZombieId; healthMultiplier: number; movementMultiplier: number; elite: ZombieEliteDef; hint: string }[] = [
  {
    type: 'stalker', healthMultiplier: 12, movementMultiplier: 2,
    hint: '红线锁定后横向换位 · 冲锋结束是集火窗口',
    elite: { id: 'charger', name: '精英 · 破阵猎手', color: 0xff8c64, scale: 1.18,
      ability: { kind: 'dash', cooldown: 4200, windup: 750, recovery: 1200, minRange: 110, maxRange: 700, dashSpeed: 340, dashDuration: 850, recoveryDamageMultiplier: 1.6 } },
  },
  {
    type: 'oddity', healthMultiplier: 8, movementMultiplier: 1.1,
    hint: '脚下双重爆区 · 持续换位并优先击杀炮手',
    elite: { id: 'artillery', name: '精英 · 腐蚀炮手', color: 0xd5a2ff, scale: 1.18,
      ability: { kind: 'barrage', cooldown: 5100, windup: 1100, recovery: 850, minRange: 0, maxRange: 1250, damage: 14, radius: 78, blastCount: 2, spread: 145, stagger: 340, recoveryDamageMultiplier: 1.35 } },
  },
  {
    type: 'bloater', healthMultiplier: 6, movementMultiplier: 1.8,
    hint: '持续召来快尸 · 打断源头，别只清小兵',
    elite: { id: 'summoner', name: '精英 · 育群者', color: 0xa8e879, scale: 1.12,
      ability: { kind: 'summon', cooldown: 6500, windup: 1250, recovery: 1100, minRange: 0, maxRange: 1450, summonTypes: ['runner', 'crawler'], count: 6, maxAlive: 16, spawnRadius: 72, recoveryDamageMultiplier: 1.4 } },
  },
];
