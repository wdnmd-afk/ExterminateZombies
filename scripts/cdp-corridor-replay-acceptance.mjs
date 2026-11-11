import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'replay-controlled-r01', Number(process.argv[3] ?? 9491), { evidenceRoot: 'docs/execution/evidence/2026-11-10-corridor-replay' });
const { browser, save } = session;
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const snap = () => browser.evaluate('window.__CORRIDOR_FIXTURE__.snapshot()');
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);
const results = {};

async function shootCard(offerId) {
  const deadline = Date.now() + 16000;
  let initial = null;
  try {
    while (Date.now() < deadline) {
      const state = await snap();
      const card = state.cards.find(candidate => candidate.offer?.id === offerId);
      if (!card) {
        assert.ok(initial, 'card existed before shooting');
        return state;
      }
      initial ??= card;
      const flight = Math.hypot(card.x - state.player.x, card.y - state.player.y) / state.weapon.bulletSpeed;
      await browser.move('GameScene', card.x + card.vx * flight, card.y);
      await browser.fire(true);
      await sleep(130);
    }
    throw new Error(`真实射击未击破 ${offerId}`);
  } finally {
    await browser.fire(false);
  }
}

try {
  await save('scope.json', {
    controlled: ['暂停自然刷怪', '卡组移到可见位置，保持原血量', '补满弹匣以隔离射击用例', '构筑效果用例直接切换核心并生成靶群', '满编与阶段目标前置'],
    realInput: ['主菜单及预设', '真实鼠标射击击破二选一', '真实武器弹丸命中', '结果页C续战与Enter结束'],
    limits: '验证实际接线和生命周期；不证明自然难度、通关或好玩。自然对局另录。',
  });
  await browser.clickText('MainMenuScene', '通道挑战');
  await waitScene('CorridorPreparationScene');
  await browser.tap('Digit3');
  await browser.screenshot('preparation');
  await browser.tap('Enter');
  await waitScene('GameScene');
  await evaluate(async () => {
    const [{ attachCorridorFixture }, rules, { Bullet }] = await Promise.all([
      import('/scripts/cdp-corridor-fixture.mjs'), import('/src/systems/CorridorRules.ts'), import('/src/entities/Bullet.ts'),
    ]);
    const scene = window.__GAME__.scene.getScene('GameScene');
    attachCorridorFixture(window.__GAME__);
    const run = scene.getState().corridor;
    run.recordEligible = false;
    for (const field of ['nextSpawnAt', 'nextSurgeAt', 'nextBossAt', 'nextChoiceAt']) scene.corridorDirector[field] = Infinity;
    const probe = { scene, rules, bullets: [], blasts: 0, shakes: 0 };
    const fire = Bullet.prototype.fire;
    Bullet.prototype.fire = function(options) {
      if (probe.bullets.length < 500) probe.bullets.push({ ...options });
      return fire.call(this, options);
    };
    const explode = scene.areaEffects.explode.bind(scene.areaEffects);
    scene.areaEffects.explode = (...args) => { probe.blasts += 1; return explode(...args); };
    for (const current of window.__GAME__.scene.getScenes(true)) {
      const shake = current.cameras.main.shake.bind(current.cameras.main);
      current.cameras.main.shake = (...args) => { probe.shakes += 1; return shake(...args); };
    }
    probe.spawnPair = kind => {
      scene.bulletPool.forEachActive(bullet => bullet.despawn());
      scene.weaponManager.refillCurrentMagazine();
      if (!scene.spawnCorridorChoice(kind)) throw new Error('pair unavailable');
      scene.cardPool.forEachActive(card => card.body.reset(980, card.y));
      return scene.cardPool.getActive().map(card => ({ offer: card.offer, choiceId: card.choiceId, hp: card.hp, y: card.y }));
    };
    window.__REPLAY_PROBE__ = probe;
  });
  const pair = await evaluate(() => window.__REPLAY_PROBE__.spawnPair('build'));
  assert.equal(pair.length, 2);
  assert.equal(new Set(pair.map(card => card.choiceId)).size, 1);
  await browser.screenshot('core-two-choices');
  const chosen = pair.find(card => card.offer.buildId === 'pierce');
  const afterCore = await shootCard(chosen.offer.id);
  assert.equal(afterCore.corridor.buildId, 'pierce');
  assert.equal(afterCore.corridor.cardKills, 1);
  assert.equal(afterCore.corridor.choicesMade.length, 1);
  assert.equal(afterCore.cards.length, 0);
  results.core = { pair, after: afterCore.corridor };
  await browser.screenshot('core-selected');

  const allyPair = await evaluate(() => window.__REPLAY_PROBE__.spawnPair('ally'));
  const allyChoice = allyPair.find(card => card.offer.allyRole === 'sniper') ?? allyPair[0];
  const afterAlly = await shootCard(allyChoice.offer.id);
  assert.equal(afterAlly.allies.length, 1);
  assert.equal(afterAlly.allies[0].role, allyChoice.offer.allyRole);
  assert.ok(afterAlly.allies[0].bodyTexture);
  results.recruitment = afterAlly.allies;

  const weaponChoice = await evaluate(() => {
    const probe = window.__REPLAY_PROBE__;
    const scene = probe.scene;
    scene.getState().corridor.buildLevel = 3;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const offers = probe.spawnPair('reward');
      const weapon = offers.find(card => card.offer.weaponId);
      if (weapon) return { ...weapon, currentWeapon: scene.getState().player.currentWeaponId };
      scene.cardPool.forEachActive(card => card.despawn());
    }
    throw new Error('武器奖励未出现');
  });
  const afterWeapon = await shootCard(weaponChoice.offer.id);
  assert.equal(afterWeapon.weapon.id, weaponChoice.currentWeapon);
  assert.ok(await evaluate(weaponId => window.__REPLAY_PROBE__.scene.getState().player.ownedWeapons.includes(weaponId), weaponChoice.offer.weaponId));
  assert.equal(afterWeapon.cards.length, 0);
  results.weaponReward = { offer: weaponChoice.offer, currentWeapon: afterWeapon.weapon.id };

  results.effects = [];
  for (const buildId of ['pierce', 'explosive', 'control']) {
    await evaluate(build => {
      const probe = window.__REPLAY_PROBE__;
      const scene = probe.scene;
      scene.bulletPool.forEachActive(bullet => bullet.despawn());
      scene.getActiveZombies().forEach(zombie => zombie.despawn());
      scene.allySquad.members.forEach(member => member.setActive(false));
      scene.getState().corridor.buildId = build;
      scene.getState().corridor.buildLevel = 2;
      scene.weaponManager.refillCurrentMagazine();
      probe.bullets.length = 0;
      probe.blasts = 0;
      scene.player.teleportTo(180, 360);
      probe.targets = build === 'control'
        ? [scene.spawnZombie('tank', { x: 800, y: 360 })]
        : [scene.spawnZombie('walker', { x: 780, y: 360 }), scene.spawnZombie('walker', { x: 840, y: build === 'explosive' ? 390 : 360 }), scene.spawnZombie('walker', { x: 900, y: 360 })];
    }, buildId);
    await browser.move('GameScene', 800, 360);
    await browser.fire(true);
    await sleep(1400);
    await browser.fire(false);
    const effects = await evaluate(() => {
      const probe = window.__REPLAY_PROBE__;
      return { bullets: probe.bullets.filter(bullet => bullet.owner !== 'ally'), blasts: probe.blasts, targets: probe.targets.map(target => ({ active: target.isCombatActive(), health: target.health, slow: target.slowMultiplier, slowUntil: target.slowUntil })), shakes: probe.shakes };
    });
    assert.ok(effects.bullets.length > 0);
    if (buildId === 'pierce') {
      assert.ok(effects.bullets.every(bullet => bullet.penetration >= 4));
      assert.ok(effects.targets.filter(target => !target.active).length >= 2);
    } else if (buildId === 'explosive') {
      assert.ok(effects.bullets.every(bullet => bullet.killExplosion && bullet.markOnHit));
      assert.ok(effects.blasts > 0);
    } else {
      assert.ok(effects.bullets.every(bullet => bullet.slowOnHit));
      assert.ok(effects.targets[0].slow < 1);
    }
    assert.equal(effects.shakes, 0);
    results.effects.push({ buildId, ...effects });
    await browser.screenshot(`build-${buildId}`);
  }

  await evaluate(() => {
    const probe = window.__REPLAY_PROBE__;
    const scene = probe.scene;
    scene.getActiveZombies().forEach(zombie => zombie.despawn());
    scene.bulletPool.forEachActive(bullet => bullet.despawn());
    scene.allySquad.destroy();
    scene.getState().corridor.allyRoles = [];
    scene.getState().corridor.alliesSummoned = 0;
    for (const role of ['gunner', 'sniper', 'control']) {
      scene.allySquad.trySpawnAlly(role);
      probe.rules.addCorridorAlly(scene.getState().corridor, role);
    }
    probe.bullets.length = 0;
    scene.spawnZombie('tank_boss', { x: 1000, y: 600 });
    scene.spawnZombie('tank', { x: 650, y: 310 });
    scene.spawnZombie('walker', { x: 420, y: 390 });
  });
  await sleep(500);
  results.roles = await evaluate(() => ({ members: window.__REPLAY_PROBE__.scene.getCorridorSquadSnapshots(), bullets: window.__REPLAY_PROBE__.bullets.filter(bullet => bullet.owner === 'ally') }));
  assert.equal(new Set(results.roles.members.map(member => member.bodyTexture)).size, 3);
  assert.ok(results.roles.bullets.some(bullet => bullet.damage === 24 && bullet.penetration === 0));
  assert.ok(results.roles.bullets.some(bullet => bullet.damage === 95 && bullet.penetration === 2 && bullet.angle > 0.2));
  assert.ok(results.roles.bullets.some(bullet => bullet.damage === 14 && bullet.slowOnHit && Math.abs(bullet.angle) < 0.7));
  await browser.screenshot('three-ally-roles');

  results.conversion = await evaluate(() => {
    const probe = window.__REPLAY_PROBE__;
    const scene = probe.scene;
    scene.getActiveZombies().forEach(zombie => zombie.despawn());
    scene.allySquad.members.forEach(member => member.setActive(true));
    probe.spawnPair('ally');
    scene.cardPool.getActive().forEach(card => card.applyDamage(card.maxHp / 2));
    while (scene.allySquad.count < 4) {
      if (!scene.allySquad.trySpawnAlly()) throw new Error('roster unavailable');
      probe.rules.addCorridorAlly(scene.getState().corridor);
    }
    scene.updateCards();
    return { cards: scene.cardPool.getActive().map(card => ({ kind: card.kind, ratio: card.hp / card.maxHp, choiceId: card.choiceId, vx: card.body.velocity.x })), allies: scene.getCorridorSquadSnapshots() };
  });
  assert.deepEqual(results.conversion.cards.map(card => card.kind).sort(), ['barrage', 'supply']);
  assert.ok(results.conversion.cards.every(card => Math.abs(card.ratio - 0.5) < 0.01));
  assert.equal(new Set(results.conversion.cards.map(card => card.vx)).size, 1);
  await browser.screenshot('roster-full-useful-choices');

  const bankBefore = await evaluate(() => {
    const probe = window.__REPLAY_PROBE__;
    const scene = probe.scene;
    const state = scene.getState();
    state.corridor.bossesDefeated = 3;
    state.corridor.bossesSpawned = 3;
    state.corridor.checkpointPending = true;
    const survivor = scene.spawnZombie('walker', { x: 1000, y: 360 });
    scene.corridorDirector.update();
    const phaseWithSurvivor = state.corridor.phase;
    scene.damageZombie(survivor, 999999);
    const combatScore = state.score;
    scene.corridorDirector.update();
    return { phaseWithSurvivor, combatScore, run: structuredClone(state.corridor) };
  });
  assert.equal(bankBefore.phaseWithSurvivor, 'running');
  await waitScene('CorridorResultScene');
  const checkpoint = await snap();
  const report = await evaluate(() => window.__GAME__.scene.getScene('CorridorResultScene').result);
  assert.equal(report.totalScore, bankBefore.combatScore + Math.floor(bankBefore.run.elapsedMs / 1000) * 2);
  assert.equal(checkpoint.score, bankBefore.combatScore);
  await browser.screenshot('three-boss-completed');
  await sleep(1200);
  const frozen = await snap();
  assert.equal(frozen.corridor.elapsedMs, checkpoint.corridor.elapsedMs);
  assert.equal(frozen.score, checkpoint.score);
  await browser.tap('KeyC');
  await waitScene('GameScene');
  await sleep(250);
  const resumed = await snap();
  assert.equal(resumed.corridor.phase, 'running');
  assert.equal(resumed.corridor.round, 1);
  assert.equal(resumed.status.bossGoal, 6);
  assert.equal(resumed.corridor.buildId, checkpoint.corridor.buildId);
  assert.deepEqual(resumed.corridor.allyRoles, checkpoint.corridor.allyRoles);
  assert.equal(resumed.score, checkpoint.score);
  assert.equal(resumed.diagnostics.pauseReason, null);
  assert.ok(resumed.corridor.elapsedMs > checkpoint.corridor.elapsedMs);
  results.checkpoint = { before: bankBefore, checkpoint, report, frozen, resumed };
  await browser.screenshot('continued-same-team');

  await evaluate(() => {
    const scene = window.__REPLAY_PROBE__.scene;
    scene.getState().corridor.bossesDefeated = 6;
    scene.getState().corridor.checkpointPending = true;
    scene.corridorDirector.update();
  });
  await waitScene('CorridorResultScene');
  await browser.tap('Enter');
  await waitScene('CorridorPreparationScene');
  const cleanup = await evaluate(() => ({ sleeping: window.__GAME__.scene.isSleeping('GameScene'), active: window.__GAME__.scene.getScenes(true).map(scene => scene.sys.settings.key), hudSleeping: window.__GAME__.scene.isSleeping('HUDScene') }));
  assert.equal(cleanup.sleeping, false);
  assert.equal(cleanup.hudSleeping, false);
  assert.ok(!cleanup.active.includes('GameScene'));
  results.cleanup = cleanup;
  assert.equal(browser.errors.length, 0);
  await save('controlled-summary.json', results);
  console.log(JSON.stringify({ passed: true, effects: results.effects.map(entry => entry.buildId), resultChecks: Object.keys(results), browserErrors: browser.errors.length }));
} catch (error) {
  process.exitCode = 1;
  await save('controlled-failure.json', { message: error.message, stack: error.stack, results });
  await browser.screenshot('controlled-failure').catch(() => {});
  console.error(error);
} finally {
  await session.close();
}
