import { describe, expect, it } from 'vitest';
import { CORRIDOR_BUILD_IDS, CORRIDOR_BUILDS, CORRIDOR_PREFERRED_BUILD } from '../src/config/corridorBuilds';
import { CORRIDOR_PRESET_IDS, CORRIDOR_VERSION } from '../src/config/corridor';
import { WEAPONS } from '../src/config/weapons';
import { applyCorridorBuildChoice, applyCorridorBuildWeapon, claimCorridorChoice, createCorridorChoice } from '../src/systems/CorridorChoiceRules';
import { addCorridorAlly, advanceCorridor, completeCorridorRound, continueCorridorRound, createCorridorRun, getCorridorBossGoal, getCorridorSurvivalBonus, resolveCorridorWeapon, updateCorridorRecord, type CorridorRecords } from '../src/systems/CorridorRules';

describe('通道复玩选择', () => {
  it.each(CORRIDOR_PRESET_IDS)('%s 首组保证偏好路线，顺序和另一条路线随种子变化', preset => {
    const pairs = new Set<string>();
    for (let seed = 0; seed < 80; seed += 1) {
      const pair = createCorridorChoice(createCorridorRun(preset, seed * 7919), 'build', []);
      expect(pair).toHaveLength(2);
      expect(new Set(pair.map(offer => offer.buildId)).size).toBe(2);
      expect(pair.map(offer => offer.buildId)).toContain(CORRIDOR_PREFERRED_BUILD[preset]);
      pairs.add(pair.map(offer => offer.id).join('/'));
    }
    expect(pairs.size).toBe(4);
  });

  it('相同种子可复现完整抽取序列，不依赖全局随机数', () => {
    const first = createCorridorRun('rifle', 87654321);
    const second = createCorridorRun('rifle', 87654321);
    applyCorridorBuildChoice(first, 'pierce');
    applyCorridorBuildChoice(second, 'pierce');
    for (let index = 0; index < 20; index += 1) expect(createCorridorChoice(first, 'reward', ['pistol', 'rifle'])).toEqual(createCorridorChoice(second, 'reward', ['pistol', 'rifle']));
  });

  it('每组只能领奖一次，旧组、过期组与结算期间不可领取', () => {
    const run = createCorridorRun('rifle');
    const [upper, lower] = createCorridorChoice(run, 'build', []);
    run.activeChoiceId = 2;
    expect(claimCorridorChoice(run, 1, upper)).toBe(false);
    expect(claimCorridorChoice(run, 2, lower)).toBe(true);
    expect(claimCorridorChoice(run, 2, upper)).toBe(false);
    expect(run.choicesMade.map(choice => choice.offerId)).toEqual([lower.id]);
    run.activeChoiceId = 3;
    run.phase = 'checkpoint';
    expect(claimCorridorChoice(run, 3, upper)).toBe(false);
  });

  it.each(CORRIDOR_BUILD_IDS)('%s 成型前保证升级机会，封顶后奖励不再浪费在核心上', build => {
    const run = createCorridorRun('rifle', 1234);
    applyCorridorBuildChoice(run, build);
    for (let level = 2; level <= 3; level += 1) {
      const pair = createCorridorChoice(run, 'reward', ['pistol', 'rifle']);
      expect(pair.filter(offer => offer.buildId === build)).toHaveLength(1);
      expect(applyCorridorBuildChoice(run, build)).toBe(true);
    }
    expect(applyCorridorBuildChoice(run, build)).toBe(false);
    const otherBuild = CORRIDOR_BUILD_IDS.find(candidate => candidate !== build)!;
    expect(applyCorridorBuildChoice(run, otherBuild)).toBe(false);
    for (let index = 0; index < 50; index += 1) {
      const pair = createCorridorChoice(run, 'reward', ['pistol', 'rifle']);
      expect(pair.every(offer => offer.kind !== 'build')).toBe(true);
      for (const offer of pair) if (offer.weaponId) {
        expect(CORRIDOR_BUILDS[build].weapons).toContain(offer.weaponId);
        expect(['pistol', 'rifle']).not.toContain(offer.weaponId);
      }
    }
  });

  it('同职责最多两人，总人数四人；满成长满武器仍有两种有用支援', () => {
    const run = createCorridorRun('rifle');
    applyCorridorBuildChoice(run, 'pierce');
    expect(addCorridorAlly(run, 'sniper')).toBe(true);
    expect(addCorridorAlly(run, 'sniper')).toBe(true);
    expect(addCorridorAlly(run, 'sniper')).toBe(false);
    const offers = createCorridorChoice(run, 'ally', []);
    expect(new Set(offers.map(offer => offer.allyRole))).toEqual(new Set(['gunner', 'control']));
    addCorridorAlly(run, 'control');
    addCorridorAlly(run, 'gunner');
    expect(addCorridorAlly(run, 'control')).toBe(false);
    expect(createCorridorChoice(run, 'ally', []).map(offer => offer.kind).sort()).toEqual(['barrage', 'supply']);
    run.buildLevel = 3;
    run.bonusProjectiles = 3;
    run.damageStacks = 2;
    expect(createCorridorChoice(run, 'reward', ['pistol', 'rifle', 'ak47', 'smg', 'shotgun', 'rpg']).map(offer => offer.kind).sort()).toEqual(['barrage', 'supply']);
  });
});

describe('构筑进入实际武器定义', () => {
  it('三种打法改变贯穿、击杀爆破和控制；基础武器及非通道模式保持原值', () => {
    const original = structuredClone(WEAPONS.rifle);
    const resolved = CORRIDOR_BUILD_IDS.map(build => {
      const run = createCorridorRun('rifle');
      applyCorridorBuildChoice(run, build);
      return resolveCorridorWeapon(WEAPONS.rifle, run);
    });
    expect(resolved[0].penetration).toBe(original.penetration + 2);
    expect(resolved[1].killExplosion?.damage).toBeGreaterThan(0);
    expect(resolved[1].markOnHit?.damageFactor).toBeGreaterThan(1);
    expect(resolved[2].slowOnHit?.speedMultiplier).toBeLessThan(1);
    expect(resolved[2].knockback).toBeGreaterThan(0);
    expect(applyCorridorBuildWeapon(WEAPONS.rifle)).toBe(WEAPONS.rifle);
    expect(WEAPONS.rifle).toEqual(original);
  });
});

describe('三首领阶段结算', () => {
  it('必须达成首领数且清完余敌，结算期间冻结时钟，续战只推进一次', () => {
    const run = createCorridorRun('rifle');
    applyCorridorBuildChoice(run, 'control');
    addCorridorAlly(run, 'gunner');
    run.checkpointPending = true;
    run.bossesDefeated = 2;
    expect(completeCorridorRound(run, 0)).toBe(false);
    run.bossesDefeated = 3;
    expect(completeCorridorRound(run, 1)).toBe(false);
    advanceCorridor(run, 245000);
    expect(completeCorridorRound(run, 0)).toBe(true);
    advanceCorridor(run, 10000);
    expect(run.elapsedMs).toBe(245000);
    expect(continueCorridorRound(run)).toBe(true);
    expect(continueCorridorRound(run)).toBe(false);
    expect(getCorridorBossGoal(run)).toBe(6);
    expect(run.buildId).toBe('control');
    expect(run.allyRoles).toEqual(['gunner']);
    expect(completeCorridorRound(run, 0)).toBe(false);
  });

  it('中途记分只保存快照，续战后按总存活时间记一次奖励，历史版本不覆盖', () => {
    const run = createCorridorRun('rifle');
    const records: CorridorRecords = { 'lane-v3': { rifle: { score: 999, elapsedMs: 1000 } } };
    const combatScore = 5000;
    run.elapsedMs = 240000;
    run.phase = 'checkpoint';
    updateCorridorRecord(records, CORRIDOR_VERSION, run, combatScore + getCorridorSurvivalBonus(run));
    expect(records[CORRIDOR_VERSION].rifle?.score).toBe(5480);
    continueCorridorRound(run);
    advanceCorridor(run, 60000);
    updateCorridorRecord(records, CORRIDOR_VERSION, run, combatScore + getCorridorSurvivalBonus(run));
    expect(records[CORRIDOR_VERSION].rifle?.score).toBe(5600);
    expect(records['lane-v3'].rifle?.score).toBe(999);
  });
});
