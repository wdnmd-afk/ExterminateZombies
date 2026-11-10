import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'content-smoke-r01', Number(process.argv[3] ?? 9425));
const { browser, save } = session;
const results = {};
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);

async function startFixture(mode, levelId = null) {
  await evaluate(data => {
    const game = window.__GAME__;
    game.scene.scenes.forEach(scene => game.scene.stop(scene.sys.settings.key));
    game.scene.start('GameScene', { ...data, characterId: 'watcher', starterWeaponId: 'pistol' });
  }, { mode, levelId });
  await browser.wait(`window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.isActive('HUDScene') && window.__GAME__.scene.getScene('GameScene').getState()?.mode === '${mode}'`, 'fresh fixture');
}

async function sampleMovement(key) {
  await browser.key(key, true);
  try {
    return await evaluate(() => new Promise(resolve => {
      const game = window.__GAME__;
      const scene = game.scene.getScene('GameScene');
      const player = scene.physics.world.bodies.entries.map(body => body.gameObject).find(object => object instanceof window.__CONTENT_SMOKE__.Player);
      const started = performance.now();
      const samples = [];
      const sample = () => {
        samples.push({ frame: game.loop.frame, x: player.x, bodyX: player.body.center.x, fps: game.loop.actualFps });
        if (performance.now() - started >= 1600) resolve(samples);
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
  } finally {
    await browser.key(key, false);
  }
}

async function shoot() {
  await sleep(1300);
  await browser.move('GameScene', 1180, 360);
  await browser.fire(true);
  await sleep(120);
  await browser.fire(false);
  const shot = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const bullets = scene.physics.world.bodies.entries.map(body => body.gameObject).filter(object => object instanceof window.__CONTENT_SMOKE__.Bullet && object.active);
    return { damage: bullets.map(bullet => bullet.damage), overdrive: scene.getEndlessOverdriveStatus(), health: scene.getState().player.health };
  });
  assert.ok(shot.damage.length > 0, 'Real mouse input must produce a live bullet');
  return shot;
}

try {
  await save('scope.json', {
    fixtureOnly: true,
    scope: '通道真实菜单入口与左右移动；受控越界落点、强化包调用；无尽受控连杀档位配合真实开火；固定关卡受控连杀后走真实菜单进入无尽。独立浏览器存档，不改用户存档。',
    limits: '不证明自然达成连杀、道具正式掉率、整关通关、目标设备性能或真人体验。CPU节流仅用于边界回归。',
  });
  await evaluate(async () => {
    const [{ Player }, { Bullet }, { EnhancementManager }] = await Promise.all([import('/src/entities/Player.ts'), import('/src/entities/Bullet.ts'), import('/src/systems/EnhancementManager.ts')]);
    window.__CONTENT_SMOKE__ = { Player, Bullet, EnhancementManager };
  });
  await browser.clickText('MainMenuScene', '通道挑战');
  await waitScene('CorridorPreparationScene');
  await browser.tap('Digit3');
  await browser.tap('Enter');
  await waitScene('GameScene');
  const movement = [];
  for (const rate of [1, 6]) {
    await browser.send('Emulation.setCPUThrottlingRate', { rate });
    for (const key of ['KeyA', 'KeyD']) {
      const samples = await sampleMovement(key);
      movement.push({ rate, key, samples });
      await save(`corridor-${rate}-${key}.json`, { rate, key, samples });
      assert.ok(samples.length >= 5);
      assert.ok(samples.every(sample => sample.x >= 96 - 0.001 && sample.x <= 240 + 0.001), 'Column clamp must hold after every rendered frame');
      assert.ok(Math.abs(samples.at(-1).x - (key === 'KeyA' ? 96 : 240)) < 0.001, 'Movement must reach the requested boundary');
    }
  }
  await browser.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const landings = [];
  for (const target of [-500, 5000]) {
    const landing = await evaluate(target => new Promise(resolve => {
      const scene = window.__GAME__.scene.getScene('GameScene');
      const player = scene.physics.world.bodies.entries.map(body => body.gameObject).find(object => object instanceof window.__CONTENT_SMOKE__.Player);
      player.teleportTo(target, player.y);
      requestAnimationFrame(() => requestAnimationFrame(() => resolve({ target, x: player.x, bodyX: player.body.center.x })));
    }), target);
    assert.equal(landing.x, target < 0 ? 96 : 240);
    landings.push(landing);
  }
  const conversion = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const state = scene.getState();
    const before = { ...state.player.ammoReserve };
    const expected = Object.fromEntries(Object.keys(before).map(ammoType => [ammoType, 0]));
    for (const weaponId of state.player.ownedWeapons) {
      const weapon = window.__CONTENT_SMOKE__.EnhancementManager.resolveWeaponDef(weaponId, state.player.activeEnhancements);
      if (!weapon.infiniteAmmo) expected[weapon.ammoType] = Math.max(expected[weapon.ammoType], Math.ceil(weapon.magazineSize * 2));
    }
    const handled = scene.applyDrop({ type: 'enhancement_pack' });
    const after = { ...state.player.ammoReserve };
    const gained = Object.fromEntries(Object.keys(before).map(ammoType => [ammoType, after[ammoType] - before[ammoType]]));
    return { handled, before, after, expected, gained, paused: scene.getPauseReason(), cardScene: window.__GAME__.scene.isActive('CardSelectionScene') };
  });
  await save('corridor-conversion.json', { landings, conversion });
  assert.equal(conversion.handled, true);
  assert.equal(conversion.paused, null);
  assert.equal(conversion.cardScene, false);
  assert.deepEqual(conversion.gained, conversion.expected);
  assert.ok(Object.values(conversion.gained).some(amount => amount > 0));
  results.corridor = { passed: true, landings, conversion, movementCases: movement.length };
  await save('corridor-result.json', results.corridor);
  await browser.screenshot('corridor-boundary');

  await startFixture('endless');
  const baseline = await shoot();
  await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    scene.killStreak = 10;
    scene.activateEndlessOverdrive(scene.time.now);
  });
  const boosted = await shoot();
  assert.equal(boosted.overdrive.multiplier, 1.25);
  assert.ok(boosted.damage.every(damage => Math.abs(damage - baseline.damage[0] * 1.25) < 0.000001));
  await browser.screenshot('overdrive-live-fire');
  await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    scene.getState().player.endlessOverdrive.expiresAt = scene.time.now - 1;
  });
  const expired = await shoot();
  assert.equal(expired.overdrive, null);
  assert.ok(expired.damage.every(damage => damage === baseline.damage[0]));
  results.overdrive = { passed: true, baseline, boosted, expired };
  await save('overdrive-result.json', results.overdrive);

  await startFixture('level', 'level_1');
  await browser.tap('KeyE');
  const refund = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const before = scene.getSkillStatus();
    scene.killStreak = 20;
    scene.applyLevelStreakReward(scene.time.now);
    return { before, after: scene.getSkillStatus(), streak: scene.killStreak };
  });
  assert.ok(refund.before.cooldownRemaining > refund.after.cooldownRemaining);
  await browser.tap('Escape');
  await browser.clickText('HUDScene', '返回主页');
  await waitScene('MainMenuScene');
  await browser.clickText('MainMenuScene', '无尽模式');
  await waitScene('PreparationScene');
  if ((await browser.texts('PreparationScene')).some(entry => entry.text === '应用编队  →')) {
    for (const name of ['M4A1', 'AA-12', 'GOLDEN M249', 'TESLA COIL', 'AK-47']) {
      const entry = (await browser.texts('PreparationScene')).find(entry => entry.text === name && entry.y < 475);
      assert.ok(entry, name);
      await browser.click('PreparationScene', entry.x, entry.y);
    }
    await browser.clickText('PreparationScene', '应用编队  →');
  }
  await browser.tap('Enter');
  await waitScene('GameScene');
  const fresh = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const state = scene.getState();
    return { mode: state.mode, streak: scene.killStreak, overdrive: scene.getEndlessOverdriveStatus(), skill: scene.getSkillStatus(), kills: state.stats.kills, moments: scene.getScriptedMomentDiagnostics(), enhancements: [...state.player.activeEnhancements] };
  });
  assert.equal(fresh.mode, 'endless');
  assert.equal(fresh.streak, 0);
  assert.equal(fresh.overdrive, null);
  assert.equal(fresh.skill.ready, true);
  assert.equal(fresh.kills, 0);
  assert.deepEqual(fresh.moments.configured, []);
  assert.deepEqual(fresh.enhancements, []);
  results.reverseIsolation = { passed: true, refund, fresh };
  await save('reverse-isolation.json', results.reverseIsolation);
  await browser.screenshot('level-to-endless');
  assert.deepEqual(browser.errors, []);
  assert.deepEqual(browser.failures, []);
  await save('result.json', { passed: true, fixtureOnly: true, results, errors: browser.errors, failures: browser.failures });
  console.log(JSON.stringify({ passed: true, suites: Object.keys(results) }));
} catch (error) {
  process.exitCode = 1;
  await save('failure.json', { message: error.message, stack: error.stack, results });
  await browser.screenshot('failure').catch(() => {});
  console.error(error);
} finally {
  await browser.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
  await session.close();
}
