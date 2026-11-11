import { describe, expect, it, vi } from 'vitest';
import { CORRIDOR_PRESETS } from '../src/config/corridor';
import { CORRIDOR_ELITES } from '../src/config/corridorElites';
import { ENHANCEMENTS } from '../src/config/enhancements';
import { WEAPONS, type WeaponId } from '../src/config/weapons';
import { EVENTS, SCENES } from '../src/constants';
import { createCorridorChoice } from '../src/systems/CorridorChoiceRules';
import { corridorCanOfferEnhancement, corridorHasFullArsenal, drawCorridorWeapons } from '../src/systems/CorridorProgression';
import { createCorridorRun, isCorridorRunning } from '../src/systems/CorridorRules';
import { EnhancementManager } from '../src/systems/EnhancementManager';
import { sceneMethod } from './helpers/scene-method';

const fullArsenal: WeaponId[] = ['pistol', 'rifle', 'shotgun', 'tesla', 'rpg', 'barrett'];

describe('先选武器，再开放既有强化卡', () => {
  it('所有开局预设都不提前附送强化', () => {
    for (const preset of Object.values(CORRIDOR_PRESETS)) expect(preset.enhancements).toEqual([]);
  });

  it('一到五槽只出现武器补给，所有候选可选且不重复、不直接发枪', () => {
    for (let count = 1; count < 6; count += 1) {
      const owned = fullArsenal.slice(0, count);
      const before = [...owned];
      for (let seed = 1; seed < 30; seed += 1) {
        const run = createCorridorRun('rifle', seed * 1237);
        expect(createCorridorChoice(run, 'arsenal', owned)[0].kind).toBe('weapon');
        const choices = drawCorridorWeapons(run, owned);
        expect(choices).toHaveLength(4);
        expect(new Set(choices).size).toBe(4);
        expect(choices.every(id => !owned.includes(id) && WEAPONS[id])).toBe(true);
        expect(corridorCanOfferEnhancement(owned, new Set())).toBe(false);
      }
      expect(owned).toEqual(before);
    }
  });

  it('满六个不同武器后才抽取关卡同款、尚未领取的本局强化', () => {
    const run = createCorridorRun('rifle');
    const active = new Set(['rifle_heavy_barrel']);
    expect(corridorHasFullArsenal(['rifle', 'rifle', 'rifle', 'rifle', 'rifle', 'rifle'])).toBe(false);
    expect(drawCorridorWeapons(run, fullArsenal)).toEqual([]);
    expect(createCorridorChoice(run, 'arsenal', fullArsenal, active)[0].kind).toBe('enhancement');
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const cards = EnhancementManager.drawEnhancements(fullArsenal, active);
      expect(cards).toHaveLength(4);
      expect(cards.every(card => card === ENHANCEMENTS[card.id] && fullArsenal.includes(card.weaponId as WeaponId) && !active.has(card.id))).toBe(true);
    }
  });

  it('本局强化全部拿完时换有效支援，不再弹空卡池', () => {
    const run = createCorridorRun('rifle');
    const active = new Set(Object.keys(ENHANCEMENTS));
    run.alliesSummoned = 4;
    run.allyRoles = ['gunner', 'gunner', 'sniper', 'control'];
    expect(corridorCanOfferEnhancement(fullArsenal, active)).toBe(false);
    expect(createCorridorChoice(run, 'arsenal', fullArsenal, active).map(offer => offer.kind)).toEqual(['barrage', 'supply']);
  });
});

describe('武器和强化选择实际场景接线', () => {
  it('打开武器面板不会授予武器，只有有效选择后才编入并装备，重复选择被拦截', () => {
    const run = createCorridorRun('rifle');
    const subject: any = {
      state: { corridor: run, player: { ownedWeapons: ['pistol', 'rifle'] } },
      pauseReason: null,
      corridorWeaponChoices: [],
      scene: { launch: vi.fn(), bringToTop: vi.fn() },
      setPause(reason: string) { this.pauseReason = reason; },
      events: { emit: vi.fn() },
      handleCardSelected: vi.fn(),
      weaponManager: { pickupWeapon: vi.fn(() => true) },
    };
    const open = sceneMethod('openCorridorWeaponChoice', { drawCorridorWeapons, isCorridorRunning, SCENES });
    const choose = sceneMethod('handleCorridorWeaponSelected', { isCorridorRunning, EVENTS, WEAPONS });
    expect(open.call(subject)).toBe(true);
    expect(subject.weaponManager.pickupWeapon).not.toHaveBeenCalled();
    expect(subject.scene.launch.mock.calls[0][1].weaponChoices).toHaveLength(4);
    choose.call(subject, 'pistol');
    expect(subject.handleCardSelected).not.toHaveBeenCalled();
    const selected = subject.corridorWeaponChoices[1];
    choose.call(subject, selected);
    choose.call(subject, selected);
    expect(subject.weaponManager.pickupWeapon).toHaveBeenCalledExactlyOnceWith(selected, true);
    expect(subject.handleCardSelected).toHaveBeenCalledExactlyOnceWith(null);
    expect(run.choicesMade[0].offerId).toBe(`weapon:${selected}`);
  });

  it('满槽补给复用 CardSelectionScene，选择后进入实际武器效果并解除冻结', () => {
    const run = createCorridorRun('rifle');
    const subject: any = {
      mode: 'corridor', state: { corridor: run, player: { ownedWeapons: [...fullArsenal], activeEnhancements: new Set() } },
      pauseReason: null,
      scene: { get: vi.fn(), isActive: () => false, isSleeping: () => false, launch: vi.fn(), setVisible: vi.fn(), bringToTop: vi.fn(), stop: vi.fn() },
      setPause(reason: string | null) { this.pauseReason = reason; },
      events: { emit: vi.fn() },
      drainPendingEnhancementPacks: vi.fn(), flushPendingWaveRewardNotice: vi.fn(),
    };
    const pickup = sceneMethod('handleEnhancementPickup', { corridorCanOfferEnhancement, EnhancementManager, SCENES, EVENTS });
    const resolve = sceneMethod('handleCardSelected', { corridorHasFullArsenal, isCorridorRunning, ENHANCEMENTS, EVENTS, SCENES });
    expect(pickup.call(subject)).toBe(true);
    const [scene, data] = subject.scene.launch.mock.calls[0];
    expect(scene).toBe(SCENES.cardSelection);
    expect(data.cards).toHaveLength(4);
    const selected = data.cards[0];
    const before = EnhancementManager.resolveWeaponDef(selected.weaponId, subject.state.player.activeEnhancements);
    resolve.call(subject, selected.id);
    expect(subject.pauseReason).toBe(null);
    expect(subject.state.player.activeEnhancements.has(selected.id)).toBe(true);
    const after = EnhancementManager.resolveWeaponDef(selected.weaponId, subject.state.player.activeEnhancements);
    expect(after).not.toEqual(before);
    resolve.call(subject, data.cards[1].id);
    expect(subject.state.player.activeEnhancements.size).toBe(1);
  });
});

describe('机制精英配置', () => {
  it('三种精英使用普通模型和独立机制，攻击前摇与恢复窗口可见，召唤受限', () => {
    expect(CORRIDOR_ELITES.map(encounter => encounter.elite.ability.kind)).toEqual(['dash', 'barrage', 'summon']);
    for (const encounter of CORRIDOR_ELITES) {
      expect(encounter.type.includes('boss')).toBe(false);
      expect(encounter.elite.scale).toBeLessThan(1.3);
      expect(encounter.elite.ability.windup).toBeGreaterThanOrEqual(700);
      expect(encounter.elite.ability.recovery).toBeGreaterThanOrEqual(800);
      if (encounter.elite.ability.kind === 'summon') expect(encounter.elite.ability.maxAlive).toBeLessThanOrEqual(16);
    }
  });
});
