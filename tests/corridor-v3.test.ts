import { describe, expect, it } from 'vitest';
import { CORRIDOR_AK, CORRIDOR_MAX_ALLIES, CORRIDOR_SUPPORT } from '../src/config/corridor';
import { WEAPONS } from '../src/config/weapons';
import { absorbCorridorDamage, activateCorridorAssault, advanceCorridor, createCorridorRun, getCorridorShield, grantCorridorSupport, resolveCorridorRewardKind, resolveCorridorShotBudget, resolveCorridorWeapon } from '../src/systems/CorridorRules';

describe('通道v3反打与武器取舍', () => {
  it('AK只在通道下降持续火力和穿透，不改原始武器或M4定位', () => {
    const original = structuredClone(WEAPONS.ak47);
    const weapon = resolveCorridorWeapon(WEAPONS.ak47);
    expect(weapon.damage).toBeCloseTo(original.damage * CORRIDOR_AK.damageFactor);
    expect(weapon.fireRate).toBeGreaterThan(original.fireRate);
    expect(weapon.penetration).toBe(1);
    expect(WEAPONS.ak47).toEqual(original);
    expect(resolveCorridorWeapon(WEAPONS.rifle).damage).toBe(WEAPONS.rifle.damage);
  });

  it('额外齐射消耗弹匣，剩余一发仍可开火，不凭空复制免费输出', () => {
    const run = createCorridorRun('rifle');
    run.bonusProjectiles = 3;
    expect(resolveCorridorShotBudget(run, 30, 1)).toEqual({ extraBursts: 3, ammoCost: 4 });
    expect(resolveCorridorShotBudget(run, 2, 1)).toEqual({ extraBursts: 1, ammoCost: 2 });
    expect(resolveCorridorShotBudget(run, 1, 1)).toEqual({ extraBursts: 0, ammoCost: 1 });
    expect(resolveCorridorShotBudget(undefined, 30, 1)).toEqual({ extraBursts: 0, ammoCost: 1 });
  });

  it('满成长、满编队、武器池无空位都换成有效战术奖励', () => {
    const run = createCorridorRun('rifle');
    run.alliesSummoned = CORRIDOR_MAX_ALLIES;
    run.bonusProjectiles = 3;
    run.damageStacks = 2;
    for (const kind of ['ally', 'projectile', 'damage', 'weapon'] as const) expect(resolveCorridorRewardKind(kind, run, false)).toBe('barrage');
    expect(resolveCorridorRewardKind('ally', run, true, 'supply')).toBe('supply');
    expect(resolveCorridorRewardKind('supply', run)).toBe('supply');
  });

  it('补给提供有上限的护盾和冷却返还，护盾能耗尽且过期', () => {
    const run = createCorridorRun('rifle');
    activateCorridorAssault(run);
    const before = run.assaultReadyAtMs;
    grantCorridorSupport(run);
    expect(run.assaultReadyAtMs).toBe(before - CORRIDOR_SUPPORT.cooldownRefundMs);
    expect(getCorridorShield(run)).toBe(60);
    expect(absorbCorridorDamage(run, 25)).toBe(0);
    expect(getCorridorShield(run)).toBe(35);
    expect(absorbCorridorDamage(run, 50)).toBe(15);
    expect(run.shieldAbsorbed).toBe(60);
    grantCorridorSupport(run);
    const remaining = run.shieldUntilMs;
    advanceCorridor(run, 0);
    expect(run.shieldUntilMs).toBe(remaining);
    advanceCorridor(run, CORRIDOR_SUPPORT.durationMs);
    expect(getCorridorShield(run)).toBe(0);
    expect(absorbCorridorDamage(run, 10)).toBe(10);
  });

  it('连续补给不会叠成无限护盾或无限延长当前齐射窗口', () => {
    const run = createCorridorRun('rifle');
    activateCorridorAssault(run);
    const until = run.assaultUntilMs;
    for (let count = 0; count < 5; count += 1) grantCorridorSupport(run);
    expect(run.shield).toBe(CORRIDOR_SUPPORT.shield);
    expect(run.assaultUntilMs).toBe(until);
    expect(activateCorridorAssault(run)).toBe(false);
    expect(absorbCorridorDamage(run, NaN)).toBe(0);
  });
});
