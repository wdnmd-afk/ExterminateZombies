import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchesOwnedWeaponReward } from '../scripts/audit-weapon-reward-followup.mjs';

const node = { levelId: 'level_2', stage: 1, name: 'MP5' };
const event = { type: 'pickup', levelId: 'level_2', waveIndex: 1, payload: { title: '阶段补给 · MP5\n弹药 +80' } };

describe('奖励补证不跨关卡或混淆持有分支', () => {
  it('接受正确关卡阶段的真实裸武器名提示', () => assert.equal(matchesOwnedWeaponReward(node, event), true));
  it('拒绝同一批次其他关卡的同名奖励', () => assert.equal(matchesOwnedWeaponReward(node, { ...event, levelId: 'level_1' }), false));
  it('拒绝另一阶段或零基下标', () => assert.equal(matchesOwnedWeaponReward(node, { ...event, waveIndex: 0 }), false));
  it('拒绝把编队已满许可分支冒充已持有补给', () => assert.equal(matchesOwnedWeaponReward(node, { ...event, payload: { title: '阶段补给 · MP5 · 编队已满，许可解锁' } }), false));
  it('拒绝缺少关卡标签的历史整批提示', () => assert.equal(matchesOwnedWeaponReward(node, { ...event, levelId: undefined }), false));
  it('拒绝非拾取事件和空提示', () => {
    assert.equal(matchesOwnedWeaponReward(node, { ...event, type: 'combat' }), false);
    assert.equal(matchesOwnedWeaponReward(node, { ...event, payload: {} }), false);
  });
});
