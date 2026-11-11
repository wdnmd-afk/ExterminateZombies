import { describe, expect, it, vi } from 'vitest';
import { CORRIDOR_CARDS, CORRIDOR_LANE } from '../src/config/corridor';
import { CORRIDOR_ALLY_ROLE_LIMIT, CORRIDOR_BUILD_MAX_LEVEL } from '../src/config/corridorBuilds';
import { GAME_WIDTH, EVENTS } from '../src/constants';
import { applyCorridorBuildChoice, claimCorridorChoice, createCorridorChoice } from '../src/systems/CorridorChoiceRules';
import { addCorridorCardScore, createCorridorRun, getCorridorCardHealth, isCorridorRunning, resolveCorridorRewardKind } from '../src/systems/CorridorRules';
import { sceneMethod } from './helpers/scene-method';

function makeSubject(capacity = 2) {
  const run = createCorridorRun('rifle', 3526);
  const cards = Array.from({ length: capacity }, () => ({
    active: false, kind: 'build', lane: 'item', choiceId: null, offer: null, x: 0, y: 0, hp: 100, maxHp: 100,
    setActive(value: boolean) { this.active = value; },
    despawn() { this.active = false; },
    spawn(positionX: number, positionY: number, kind: string, health: number, lane: string, choice: any) {
      Object.assign(this, { active: true, x: positionX, y: positionY, kind, hp: health, maxHp: health, lane, choiceId: choice.id, offer: choice.offer });
    },
    replaceReward(kind: string, health: number) { this.kind = kind; this.hp = health * this.hp / this.maxHp; this.maxHp = health; this.offer = null; },
    tick: (): boolean => false,
  }));
  const subject: any = {
    state: { corridor: run, score: 0, player: { ownedWeapons: ['pistol', 'rifle'] } },
    cardPool: { tryAcquire: () => cards.find(card => !card.active), getActive: () => cards.filter(card => card.active), forEachActive: (callback: (card: any) => void) => cards.filter(card => card.active).forEach(callback) },
    events: { emit: vi.fn() },
    spawnImpactBurst: vi.fn(),
    grantCorridorSupply: vi.fn(),
    resolveAvailableCorridorCard: (kind: any) => resolveCorridorRewardKind(kind, run),
    weaponManager: { pickupWeapon: vi.fn((weapon: string) => { subject.state.player.ownedWeapons.push(weapon); return true; }) },
  };
  return { subject, run, cards };
}

const spawnPair = sceneMethod('spawnCorridorChoice', { isCorridorRunning, createCorridorChoice, getCorridorCardHealth, CORRIDOR_LANE, GAME_WIDTH, EVENTS });
const resolveCard = sceneMethod('resolveCorridorCard', { isCorridorRunning, claimCorridorChoice, applyCorridorBuildChoice, addCorridorCardScore, CORRIDOR_CARDS, EVENTS, SoundManager: { play: vi.fn() } });
const updateCards = sceneMethod('updateCards', { CORRIDOR_ALLY_ROLE_LIMIT, CORRIDOR_BUILD_MAX_LEVEL, getCorridorCardHealth });

describe('通道卡组实际接线', () => {
  it('池只剩一格时回滚占用，不改变随机序列或选择编号', () => {
    const { subject, run, cards } = makeSubject(1);
    const randomState = run.randomState;
    expect(spawnPair.call(subject, 'build')).toBe(false);
    expect(cards[0].active).toBe(false);
    expect(run.activeChoiceId).toBeNull();
    expect(run.choiceSerial).toBe(0);
    expect(run.randomState).toBe(randomState);
  });

  it('非激活池取出两张不同实例；在场组未消失时不能叠组', () => {
    const { subject, run, cards } = makeSubject();
    expect(spawnPair.call(subject, 'build')).toBe(true);
    expect(cards.every(card => card.active)).toBe(true);
    expect(cards[0].y).not.toBe(cards[1].y);
    expect(cards[0].choiceId).toBe(cards[1].choiceId);
    expect(cards[0].offer).not.toEqual(cards[1].offer);
    expect(spawnPair.call(subject, 'build')).toBe(false);
    expect(run.choiceSerial).toBe(1);
  });

  it('同帧两个命中回调只拿一次核心和分数，另一张当帧撤走', () => {
    const { subject, run, cards } = makeSubject();
    spawnPair.call(subject, 'build');
    resolveCard.call(subject, cards[0]);
    resolveCard.call(subject, cards[1]);
    resolveCard.call(subject, cards[0]);
    expect(run.buildLevel).toBe(1);
    expect(run.cardKills).toBe(1);
    expect(run.choicesMade).toHaveLength(1);
    expect(subject.state.score).toBe(CORRIDOR_CARDS.build.scoreBonus);
    expect(cards.every(card => !card.active)).toBe(true);
  });

  it('命名武器奖励交给指定武器且不强制切换当前武器', () => {
    const { subject, run, cards } = makeSubject();
    spawnPair.call(subject, 'build');
    const definition = { id: 'weapon:barrett', kind: 'weapon', title: 'Barrett', description: '新武器', weaponId: 'barrett', accent: 0xffffff };
    Object.assign(cards[0], { kind: 'weapon', offer: definition });
    resolveCard.call(subject, cards[0]);
    expect(subject.weaponManager.pickupWeapon).toHaveBeenCalledExactlyOnceWith('barrett', false);
    expect(run.choicesMade[0].offerId).toBe('weapon:barrett');
    expect(cards[1].active).toBe(false);
  });

  it('整组漂出画面即失效，下一组不会被旧回调领取', () => {
    const { subject, run, cards } = makeSubject();
    subject.mode = 'corridor';
    spawnPair.call(subject, 'build');
    for (const card of cards) card.tick = () => true;
    updateCards.call(subject);
    expect(run.activeChoiceId).toBeNull();
    resolveCard.call(subject, cards[0]);
    expect(run.cardKills).toBe(0);
    expect(spawnPair.call(subject, 'build')).toBe(true);
    expect(run.activeChoiceId).toBe(2);
  });

  it('在途武器被提前取得后转成与同组补给不同的支援，保留已打掉的比例', () => {
    const { subject, cards } = makeSubject();
    subject.mode = 'corridor';
    spawnPair.call(subject, 'build');
    Object.assign(cards[0], { kind: 'supply', offer: null });
    Object.assign(cards[1], { kind: 'weapon', offer: { weaponId: 'rifle' }, hp: 30, maxHp: 100 });
    updateCards.call(subject);
    expect(cards.map(card => card.kind)).toEqual(['supply', 'barrage']);
    expect(cards[1].hp / cards[1].maxHp).toBeCloseTo(0.3);
    expect(cards[1].choiceId).toBe(cards[0].choiceId);
  });
});
