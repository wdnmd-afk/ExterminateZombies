import type { WaveEnemyEntry, ZombieEliteDef } from './types';
import { ZOMBIES, type NormalZombieId } from './zombies';

/** 战役使用独立节奏；前两关保留手枪和 MP5 教学。 */
const ELITES: readonly { type: NormalZombieId; hint: string; elite: ZombieEliteDef }[] = [
  {
    type: 'stalker', hint: '横移躲冲锋，结束后集火',
    elite: { id: 'campaign-charger', name: '精英 · 破阵猎手', color: 0xff8c64, scale: 1.18,
      ability: { kind: 'dash', cooldown: 4400, windup: 850, recovery: 1400, minRange: 100, maxRange: 650, dashSpeed: 350, dashDuration: 750, recoveryDamageMultiplier: 1.65 } },
  },
  {
    type: 'oddity', hint: '离开爆区，优先击杀炮手',
    elite: { id: 'campaign-artillery', name: '精英 · 腐蚀炮手', color: 0xd5a2ff, scale: 1.18,
      ability: { kind: 'barrage', cooldown: 5400, windup: 1200, recovery: 1200, minRange: 0, maxRange: 1400, damage: 16, radius: 76, blastCount: 2, spread: 140, stagger: 380, recoveryDamageMultiplier: 1.4 } },
  },
  {
    type: 'bloater', hint: '先断召唤源，再清追兵',
    elite: { id: 'campaign-summoner', name: '精英 · 育群者', color: 0xa8e879, scale: 1.14,
      ability: { kind: 'summon', cooldown: 6800, windup: 1400, recovery: 1300, minRange: 0, maxRange: 1400, summonTypes: ['runner', 'crawler'], count: 4, maxAlive: 8, spawnRadius: 70, recoveryDamageMultiplier: 1.5 } },
  },
];

/** 返回此阶段的精英类型索引；第二名安排在另一段落，避免同帧叠加机制。 */
export function getCampaignElitePlan(level: number, stage: number, stages: number): number[] {
  if (level <= 2 || (level <= 5 && stage !== stages - 1)
    || (level <= 7 && stage < stages - 2)) return [];
  const unlocked = level <= 5 ? 1 : level === 6 ? 2 : 3;
  const first = (level + stage) % unlocked;
  const paired = level >= 21 || (level >= 16 && stage >= stages - 2);
  return paired ? [first, (first + 1) % unlocked] : [first];
}

export function getCampaignEliteHint(level: number, stage: number, stages: number): string {
  return getCampaignElitePlan(level, stage, stages).map(index => ELITES[index].hint).join('；');
}

/** 替换段落中的一只普通感染体，保持总只数；精英增量血量单独受测。 */
export function applyCampaignElites(groups: WaveEnemyEntry[][], level: number, stage: number, stages: number): WaveEnemyEntry[][] {
  const result = structuredClone(groups);
  const plan = getCampaignElitePlan(level, stage, stages);
  for (const [index, kind] of plan.entries()) {
    const profile = ELITES[kind];
    const group = result[plan.length === 1 ? result.length - 1 : result.length - 2 + index];
    const base = group.find(entry => entry.type === profile.type && !entry.scaling)
      ?? group.find(entry => !entry.scaling && entry.count > 0);
    if (!base) continue;
    base.count -= 1;
    if (!base.count) group.splice(group.indexOf(base), 1);
    group.push({ type: profile.type, count: 1, scaling: {
      healthMultiplier: (240 + level * 28) / ZOMBIES[profile.type].health,
      damageMultiplier: 1,
      movementMultiplier: kind === 0 ? 1.2 : kind === 2 ? 1.35 : 1,
      elite: structuredClone(profile.elite),
    } });
  }
  return result;
}
