import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'arsenal-controlled-r01', Number(process.argv[3] ?? 9499), { evidenceRoot: 'docs/execution/evidence/2026-11-10-corridor-arsenal' });
const { browser, save } = session;
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const snapshot = () => browser.evaluate('window.__CORRIDOR_FIXTURE__.snapshot()');
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);
const results = { weapons: [], elites: [] };

async function prepareCrate() {
  return evaluate(() => {
    const scene = window.__ARSENAL_PROBE__.scene;
    scene.cardPool.forEachActive(card => card.despawn());
    scene.bulletPool.forEachActive(bullet => bullet.despawn());
    scene.weaponManager.refillCurrentMagazine();
    if (!scene.spawnCorridorChoice('arsenal')) throw new Error('crate unavailable');
    scene.cardPool.forEachActive(card => card.body.reset(850, card.y));
    return scene.cardPool.getActive().map(card => ({ kind: card.kind, hp: card.hp, lane: card.lane }));
  });
}

async function shootCrate() {
  const deadline = Date.now() + 20000;
  try {
    while (Date.now() < deadline) {
      const state = await snapshot();
      if (state.selection) return state;
      if (state.diagnostics.pauseReason === 'cardSelection') { await sleep(80); continue; }
      const crate = state.cards.find(card => card.lane === 'item');
      if (!crate) throw new Error('crate disappeared without choice');
      const flight = Math.hypot(crate.x - state.player.x, crate.y - state.player.y) / state.weapon.bulletSpeed;
      await browser.move('GameScene', crate.x + crate.vx * flight, crate.y);
      await browser.fire(true);
      await sleep(state.weapon.chargeShot ? 1200 : 120);
      if (!state.weapon.auto) await browser.fire(false);
    }
    throw new Error('crate shooting timeout');
  } finally { await browser.fire(false); }
}

try {
  await save('scope.json', {
    controlled: ['暂停自然刷怪及投放', '原血量补给放在可见位置并补满弹匣', '按配置生成精英并放进攻击距离', '精英回池后复用为普通僵尸'],
    realInput: ['真实菜单开局', '射击补给后用数字键选择武器和强化', '长按选择键后验证不误切武器', 'ESC跳过', '红圈内真实移动'],
    expected: '未满六槽不出现强化；选枪前不授予、选枪后正确装备；满槽复用原有强化；精英冲锋、爆区、召唤均执行；回池不继承精英能力，旧爆区取消；无运行时错误。',
  });
  await browser.clickText('MainMenuScene', '通道挑战');
  await waitScene('CorridorPreparationScene');
  await browser.tap('Digit3');
  await browser.screenshot('preparation');
  await browser.tap('Enter');
  await waitScene('GameScene');
  await evaluate(async () => {
    const [{ attachCorridorFixture }, { CORRIDOR_ELITES }, { ZOMBIES }] = await Promise.all([
      import('/scripts/cdp-corridor-fixture.mjs'), import('/src/config/corridorElites.ts'), import('/src/config/zombies.ts'),
    ]);
    const scene = window.__GAME__.scene.getScene('GameScene');
    attachCorridorFixture(window.__GAME__);
    scene.getState().corridor.recordEligible = false;
    for (const field of ['nextSpawnAt', 'nextSurgeAt', 'nextBossAt', 'nextChoiceAt', 'nextEliteAt']) scene.corridorDirector[field] = Infinity;
    const probe = { scene, encounters: CORRIDOR_ELITES, definitions: ZOMBIES, events: [], speed: 0, blasts: 0, active: null };
    const handle = scene.enemyAbilitySystem.handle.bind(scene.enemyAbilitySystem);
    scene.enemyAbilitySystem.handle = (zombie, event) => {
      if (zombie.elite) probe.events.push({ id: zombie.elite.id, kind: event.ability.kind, phase: event.phase, at: scene.time.now });
      return handle(zombie, event);
    };
    scene.events.on('postupdate', () => {
      if (probe.active?.isCombatActive()) probe.speed = Math.max(probe.speed, Math.hypot(probe.active.body.velocity.x, probe.active.body.velocity.y));
      probe.blasts = Math.max(probe.blasts, scene.areaEffects.getActiveCounts().enemyBlasts);
    });
    window.__ARSENAL_PROBE__ = probe;
  });

  await prepareCrate();
  const skipped = await shootCrate();
  assert.equal(skipped.ownedWeapons.length, 2);
  await browser.tap('Escape');
  await browser.wait("!window.__GAME__.scene.isActive('CardSelectionScene')", 'skip choice');
  assert.equal((await snapshot()).ownedWeapons.length, 2);
  assert.equal((await snapshot()).diagnostics.pauseReason, null);

  for (let slot = 2; slot < 6; slot += 1) {
    const crates = await prepareCrate();
    assert.equal(crates[0].kind, 'weapon');
    const before = await shootCrate();
    assert.equal(before.selection.weapon, true);
    assert.equal(before.ownedWeapons.length, slot);
    assert.equal(before.enhancements.length, 0);
    assert.equal(before.selection.offers.length, 4);
    await sleep(650);
    const frozen = await snapshot();
    assert.equal(frozen.corridor.elapsedMs, before.corridor.elapsedMs);
    await browser.screenshot(`weapon-choice-${slot}`);
    const preferred = ['rpg', 'm79', 'aa12', 'tesla', 'gatling', 'smg', 'shotgun', 'ak47', 'm16a4', 'barrett', 'dual_uzi', 'railgun'];
    const choice = before.selection.offers.map((offer, index) => ({ offer, index })).sort((first, second) => preferred.indexOf(first.offer.id) - preferred.indexOf(second.offer.id))[0];
    const key = `Digit${choice.index + 1}`;
    await browser.key(key, true);
    await sleep(350);
    const after = await snapshot();
    await browser.key(key, false);
    assert.equal(after.ownedWeapons.length, slot + 1);
    assert.equal(after.weapon.id, choice.offer.id, 'selection key must not switch to another weapon slot');
    assert.equal(after.diagnostics.pauseReason, null);
    assert.equal(after.cards.length, 0);
    results.weapons.push({ before: before.ownedWeapons, chosen: choice.offer.id, after: after.ownedWeapons, equipped: after.weapon.id, frozenElapsed: frozen.corridor.elapsedMs });
  }

  const crates = await prepareCrate();
  assert.equal(crates[0].kind, 'enhancement');
  const enhancement = await shootCrate();
  assert.equal(enhancement.selection.weapon, false);
  assert.equal(enhancement.ownedWeapons.length, 6);
  assert.equal(enhancement.selection.offers.length, 4);
  await sleep(650);
  await browser.screenshot('full-arsenal-enhancements');
  const chosenEnhancement = enhancement.selection.offers[0];
  await browser.tap('Digit1');
  await browser.wait("!window.__GAME__.scene.isActive('CardSelectionScene')", 'enhancement applied');
  const enhanced = await snapshot();
  assert.deepEqual(enhanced.enhancements, [chosenEnhancement.id]);
  assert.equal(enhanced.weapon.id, enhancement.weapon.id, 'enhancement key must not change equipped weapon');
  results.enhancement = { owned: enhanced.ownedWeapons, selected: chosenEnhancement, applied: enhanced.enhancements };

  for (let index = 0; index < 3; index += 1) {
    await evaluate(encounterIndex => {
      const probe = window.__ARSENAL_PROBE__;
      const scene = probe.scene;
      scene.getActiveZombies().forEach(zombie => zombie.despawn());
      scene.areaEffects.clearTransientEffects();
      scene.bulletPool.forEachActive(bullet => bullet.despawn());
      scene.player.teleportTo(180, 360);
      const encounter = probe.encounters[encounterIndex];
      probe.events = [];
      probe.speed = 0;
      probe.blasts = 0;
      probe.active = scene.spawnZombie(encounter.type, { x: encounterIndex === 0 ? 640 : 940, y: 360 }, {
        healthMultiplier: encounter.healthMultiplier, damageMultiplier: 1, movementMultiplier: encounter.movementMultiplier, elite: encounter.elite,
      });
    }, index);
    await browser.wait('window.__ARSENAL_PROBE__.events.some(event => event.phase === "windup")', 'elite windup');
    await browser.screenshot(`elite-${index}-windup`);
    if (index < 2) await browser.key('KeyW', true);
    await browser.wait('window.__ARSENAL_PROBE__.events.some(event => event.phase === "execute")', 'elite executed');
    await sleep(350);
    await browser.key('KeyW', false);
    const execution = await evaluate(() => {
      const probe = window.__ARSENAL_PROBE__;
      return { events: probe.events, maxSpeed: probe.speed, maxBlasts: probe.blasts, count: probe.scene.getActiveZombies().length, name: probe.active.def.name, id: probe.active.elite.id, health: probe.active.health };
    });
    if (index === 0) assert.ok(execution.maxSpeed >= 330);
    if (index === 1) assert.equal(execution.maxBlasts, 2);
    if (index === 2) assert.equal(execution.count, 7);
    results.elites.push(execution);
    await browser.screenshot(`elite-${index}-executed`);
  }

  results.reuse = await evaluate(() => {
    const probe = window.__ARSENAL_PROBE__;
    const scene = probe.scene;
    scene.getActiveZombies().forEach(zombie => zombie.despawn());
    scene.areaEffects.clearTransientEffects();
    const encounter = probe.encounters[1];
    const elite = scene.spawnZombie(encounter.type, { x: 940, y: 360 }, { healthMultiplier: encounter.healthMultiplier, damageMultiplier: 1, elite: encounter.elite });
    const event = elite.updateAbility(scene.time.now, scene.player.x, scene.player.y);
    scene.enemyAbilitySystem.handle(elite, event);
    const queued = scene.areaEffects.getActiveCounts().enemyBlasts;
    elite.despawn();
    elite.spawn(1100, 360, 'walker');
    scene.areaEffects.update(scene.time.now);
    return { queued, remaining: scene.areaEffects.getActiveCounts().enemyBlasts, elite: elite.elite, ability: elite.def.ability ?? null, name: elite.def.name, normalName: probe.definitions.walker.name };
  });
  assert.equal(results.reuse.queued, 2);
  assert.equal(results.reuse.remaining, 0);
  assert.equal(results.reuse.elite, null);
  assert.equal(results.reuse.ability, null);
  assert.equal(results.reuse.name, results.reuse.normalName);
  assert.equal(browser.errors.length, 0);
  assert.equal(browser.failures.length, 0);
  await save('controlled-summary.json', results);
  console.log(JSON.stringify({ passed: true, weapons: results.weapons.map(choice => choice.chosen), enhancement: results.enhancement.selected.id, elites: results.elites.map(elite => elite.id), reuse: results.reuse, browserErrors: browser.errors.length }));
} catch (error) {
  process.exitCode = 1;
  await save('controlled-failure.json', { message: error.message, stack: error.stack, results, state: await snapshot().catch(() => null) });
  await browser.screenshot('controlled-failure').catch(() => {});
  console.error(error);
} finally { await session.close(); }
