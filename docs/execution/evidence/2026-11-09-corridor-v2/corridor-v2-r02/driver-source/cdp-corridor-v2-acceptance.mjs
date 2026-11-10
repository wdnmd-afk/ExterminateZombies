import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'corridor-v2-r01', Number(process.argv[3] ?? 9441), { evidenceRoot: 'docs/execution/evidence/2026-11-09-corridor-v2' });
const { browser, save } = session;
const results = {};
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);

async function tap(code) {
  await browser.key(code, true);
  await sleep(130);
  await browser.key(code, false);
  await sleep(100);
}

async function start(preset) {
  if (await evaluate(() => window.__GAME__.scene.isActive('GameScene'))) {
    await tap('Escape');
    await browser.wait("window.__GAME__.scene.getScene('GameScene').getPauseReason() === 'menu'", 'pause menu');
    await browser.clickText('HUDScene', '返回主页');
  }
  await waitScene('MainMenuScene');
  await tap('Digit7');
  await waitScene('CorridorPreparationScene');
  await tap(`Digit${preset}`);
  await tap('Enter');
  await waitScene('GameScene');
  await evaluate(() => { window.__GAME__.scene.getScene('GameScene').getState().corridor.recordEligible = false; });
}

const snapshot = () => evaluate(() => {
  const game = window.__GAME__;
  const scene = game.scene.getScene('GameScene');
  const state = scene.getState();
  const metadata = window.__CORRIDOR_V2__;
  const entities = scene.physics?.world?.bodies?.entries.map(body => body.gameObject) ?? [];
  const player = entities.find(object => object instanceof metadata.Player);
  const zombies = entities.filter(object => object instanceof metadata.Zombie && object.isCombatActive());
  return {
    mode: state.mode, active: game.scene.getScenes(true).map(scene => scene.sys.settings.key),
    corridor: state.corridor ? { ...state.corridor } : null,
    player: { x: player?.x, y: player?.y, health: state.player.health },
    currentWeapon: state.player.currentWeaponId, magazines: { ...state.player.ammoInMag }, reserve: { ...state.player.ammoReserve },
    weapons: scene.getWeaponStatuses().map(status => ({ weaponId: status.weaponId, infiniteAmmo: status.infiniteAmmo, ammoInMag: status.ammoInMag, reloading: status.reloading, usable: status.usable })),
    skill: scene.getSkillStatus(), pauseReason: scene.getPauseReason(),
    zombies: zombies.map(zombie => ({ id: zombie.def.id, x: zombie.x, y: zombie.y })),
    cards: scene.children.list.filter(object => object instanceof metadata.CorridorCard && object.active).map(card => ({ kind: card.kind, x: card.x, y: card.y, hp: card.hp, maxHp: card.maxHp })),
    squad: scene.getCorridorSquadSnapshots(),
    bullets: entities.filter(object => object instanceof metadata.Bullet && object.active).map(bullet => ({ owner: bullet.owner, x: bullet.x, y: bullet.y, damage: bullet.damage })),
    fps: game.loop.actualFps,
  };
});

try {
  await save('scope.json', {
    fixtureOnly: true,
    input: '真实菜单／预设／键鼠射击／移动／换弹／技能／暂停恢复',
    controlled: ['射程案将玩家摆到上道', '换弹案将弹匣与备弹清零', '队友案受控招募四人', '压力案推进导演时钟', '隔离案启动关卡场景'],
    limits: '受控案不写正式纪录；不代表自然取得四队友、完整对局、真人难度或目标设备性能。奖励卡耐久案不削血，以真实子弹击破。',
  });
  const config = await evaluate(async () => {
    const [{ Player }, { Zombie }, { Bullet }, { CorridorCard }, config, rules] = await Promise.all([
      import('/src/entities/Player.ts'), import('/src/entities/Zombie.ts'), import('/src/entities/Bullet.ts'), import('/src/entities/CorridorCard.ts'), import('/src/config/corridor.ts'), import('/src/systems/CorridorRules.ts'),
    ]);
    window.__CORRIDOR_V2__ = { Player, Zombie, Bullet, CorridorCard, config, rules };
    return { version: config.CORRIDOR_VERSION, enemyCap: config.CORRIDOR_ENEMY_CAP, maxAllies: config.CORRIDOR_MAX_ALLIES, projectileRange: config.CORRIDOR_PROJECTILE_RANGE };
  });
  assert.equal(config.version, 'lane-v2');
  results.rangeAndReload = [];
  for (const preset of [1, 2, 3]) {
    await start(preset);
    await evaluate(() => {
      const scene = window.__GAME__.scene.getScene('GameScene');
      const player = scene.physics.world.bodies.entries.map(body => body.gameObject).find(object => object instanceof window.__CORRIDOR_V2__.Player);
      player.teleportTo(120, 120);
    });
    const before = await snapshot();
    await browser.move('GameScene', 1270, 120);
    await browser.fire(true);
    const range = await evaluate(() => new Promise(resolve => {
      const game = window.__GAME__;
      const scene = game.scene.getScene('GameScene');
      const started = performance.now();
      let maximumX = 0;
      let samples = 0;
      const sample = () => {
        for (const body of scene.physics.world.bodies.entries) {
          const bullet = body.gameObject;
          if (bullet instanceof window.__CORRIDOR_V2__.Bullet && bullet.active && bullet.owner === 'player') maximumX = Math.max(maximumX, bullet.x);
        }
        samples += 1;
        if (performance.now() - started >= 2200) resolve({ maximumX, samples });
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }));
    await browser.fire(false);
    const fired = await snapshot();
    await save(`preset-${preset}-range.json`, { before, range, fired });
    assert.ok(range.maximumX >= 1255, `Preset ${preset} bullets must reach the far boundary`);
    assert.ok(fired.magazines[before.currentWeapon] < before.magazines[before.currentWeapon]);
    await evaluate(() => {
      const scene = window.__GAME__.scene.getScene('GameScene');
      const state = scene.getState();
      scene.weaponManager.interruptReload();
      state.player.ammoInMag[state.player.currentWeaponId] = 0;
      for (const key of Object.keys(state.player.ammoReserve)) state.player.ammoReserve[key] = 0;
    });
    await tap('KeyR');
    await browser.wait("(() => { const scene=window.__GAME__.scene.getScene('GameScene'); const status=scene.getWeaponStatuses().find(status=>status.weaponId===scene.getState().player.currentWeaponId); return status.ammoInMag>0 && !status.reloading; })()", 'reload with zero reserve', 15000);
    const reloaded = await snapshot();
    assert.ok(reloaded.weapons.every(status => status.infiniteAmmo));
    assert.ok(Object.values(reloaded.reserve).every(amount => amount === 0));
    await save(`preset-${preset}-reload.json`, reloaded);
    results.rangeAndReload.push({ preset, passed: true, maximumX: range.maximumX, loaded: reloaded.magazines[reloaded.currentWeapon] });
  }

  await browser.wait("window.__GAME__.scene.getScene('GameScene').getState().corridor.elapsedMs >= 16000", 'natural initial density', 25000);
  const density = await snapshot();
  await save('density-16s.json', density);
  assert.ok(density.zombies.length >= 35 && density.zombies.length <= config.enemyCap);
  assert.ok(new Set(density.zombies.map(zombie => zombie.id)).size >= 2);
  await browser.screenshot('density-16s');
  results.density = { passed: true, enemies: density.zombies.length, elapsedMs: density.corridor.elapsedMs };

  const cardBefore = density.cards.find(card => card.kind === 'projectile');
  assert.ok(cardBefore && cardBefore.hp >= 720);
  await browser.move('GameScene', cardBefore.x, cardBefore.y);
  await browser.fire(true);
  await browser.wait(`window.__GAME__.scene.getScene('GameScene').children.list.some(object=>object instanceof window.__CORRIDOR_V2__.CorridorCard && object.active && object.kind==='projectile' && object.hp < ${cardBefore.hp})`, 'first card hit');
  await browser.fire(false);
  const partial = await snapshot();
  assert.ok(partial.cards.some(card => card.kind === 'projectile' && card.hp > 0));
  const deadline = Date.now() + 15000;
  let reward = partial;
  while (reward.corridor.cardKills === density.corridor.cardKills && Date.now() < deadline) {
    const card = reward.cards.find(card => card.kind === 'projectile');
    assert.ok(card);
    await browser.move('GameScene', card.x, card.y);
    await browser.fire(true);
    await sleep(120);
    reward = await snapshot();
  }
  await browser.fire(false);
  await save('hard-card.json', { before: cardBefore, partial, reward });
  assert.equal(reward.corridor.bonusProjectiles, density.corridor.bonusProjectiles + 1);
  assert.equal(reward.pauseReason, null);
  assert.ok(!reward.active.includes('CardSelectionScene'));
  results.hardCard = { passed: true, initialHp: cardBefore.hp, partialHp: partial.cards.find(card => card.kind === 'projectile')?.hp, realProjectileReward: true };

  await start(3);
  const recruitment = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const run = scene.getState().corridor;
    for (let index = 0; index < window.__CORRIDOR_V2__.config.CORRIDOR_MAX_ALLIES; index += 1) {
      if (scene.allySquad.trySpawnAlly()) window.__CORRIDOR_V2__.rules.addCorridorAlly(run);
    }
    return { fifthAccepted: scene.allySquad.trySpawnAlly(), members: scene.getCorridorSquadSnapshots() };
  });
  assert.equal(recruitment.fifthAccepted, false);
  assert.equal(recruitment.members.length, 4);
  assert.ok(recruitment.members.every(member => member.bodyTexture.startsWith('character-') && member.weaponTexture !== '__MISSING'));
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getCorridorSquadSnapshots().every(member=>member.shotsFired>0)", 'squad real firing', 15000);
  const protectedCard = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    scene.spawnCorridorCard('supply');
    const card = scene.children.list.find(object=>object instanceof window.__CORRIDOR_V2__.CorridorCard && object.active && object.kind==='supply');
    card.body.reset(600, 360);
    card.body.stop();
    const probe = { card, overlaps: 0, collider: null };
    probe.collider = scene.physics.add.overlap(scene.bulletPool.phaserGroup, card, bullet=>{ if (bullet.owner==='ally') probe.overlaps+=1; });
    window.__CORRIDOR_V2__.cardProbe = probe;
    return { hp: card.hp };
  });
  await browser.wait('window.__CORRIDOR_V2__.cardProbe.overlaps > 0', 'ally bullets pass reward without damage', 10000);
  const cardProtection = await evaluate(() => {
    const probe = window.__CORRIDOR_V2__.cardProbe;
    const result = { hp: probe.card.hp, overlaps: probe.overlaps };
    probe.collider.destroy();
    probe.card.despawn();
    return result;
  });
  assert.equal(cardProtection.hp, protectedCard.hp);
  results.allyCardProtection = { passed: true, overlaps: cardProtection.overlaps };
  const ownership = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const bullet = new window.__CORRIDOR_V2__.Bullet(scene);
    const options = { x: 300, y: 300, angle: 0, speed: 100, damage: 1, penetration: 0, range: 1500, color: 0xffffff, radius: 4, headshotChance: 0, headshotMultiplier: 1 };
    bullet.fire({ ...options, owner: 'ally' });
    const ally = bullet.owner;
    bullet.despawn();
    bullet.fire(options);
    const player = bullet.owner;
    bullet.destroy();
    return { ally, player };
  });
  assert.deepEqual(ownership, { ally: 'ally', player: 'player' });
  results.bulletOwnership = { passed: true };
  const beforeSkill = await snapshot();
  await tap('KeyE');
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getSkillStatus().active", 'assault activation');
  const boosted = await snapshot();
  assert.equal(boosted.skill.name, '齐射指令');
  assert.equal(boosted.magazines[boosted.currentWeapon], beforeSkill.magazines[beforeSkill.currentWeapon]);
  await browser.wait("window.__GAME__.scene.getScene('GameScene').physics.world.bodies.entries.some(body=>body.gameObject instanceof window.__CORRIDOR_V2__.Bullet && body.gameObject.active && body.gameObject.owner==='ally' && body.gameObject.damage>24)", 'squad damage boost');
  await browser.screenshot('squad-assault');
  await tap('KeyE');
  assert.equal((await snapshot()).corridor.assaultReadyAtMs, boosted.corridor.assaultReadyAtMs);
  await tap('Escape');
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getPauseReason()==='menu'", 'frozen squad');
  const paused = await snapshot();
  await sleep(900);
  const held = await snapshot();
  assert.equal(held.corridor.elapsedMs, paused.corridor.elapsedMs);
  assert.deepEqual(held.squad, paused.squad);
  assert.deepEqual(held.skill, paused.skill);
  await tap('Escape');
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getPauseReason()===null", 'squad resume');
  const movement = [];
  for (const key of ['KeyD', 'KeyS', 'KeyW']) {
    await browser.key(key, true);
    await sleep(key === 'KeyS' ? 1900 : 650);
    await browser.key(key, false);
    await sleep(650);
    const state = await snapshot();
    const targets = await evaluate(() => {
      const scene = window.__GAME__.scene.getScene('GameScene');
      const player = scene.physics.world.bodies.entries.map(body => body.gameObject).find(object => object instanceof window.__CORRIDOR_V2__.Player);
      return scene.getCorridorSquadSnapshots().map((member,index)=>window.__CORRIDOR_V2__.rules.getCorridorAllyTarget(index,player));
    });
    state.squad.forEach((member,index)=>assert.ok(Math.hypot(member.x-targets[index].x,member.y-targets[index].y)<5));
    movement.push({ key, state, targets });
  }
  assert.ok(movement.at(-1).state.squad.every((member,index)=>Math.hypot(member.x-recruitment.members[index].x,member.y-recruitment.members[index].y)>40));
  await save('squad-follow.json', { recruitment, beforeSkill, boosted, paused, held, movement });
  await browser.screenshot('squad-follow');
  results.squad = { passed: true, members: 4, movements: movement.length, actualModels: true, pauseVerified: true, assaultVerified: true };

  const durability = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const run = scene.getState().corridor;
    run.bonusProjectiles = 3;
    run.damageStacks = 2;
    run.elapsedMs = 180000;
    scene.spawnCorridorCard('ally');
    const card = scene.children.list.filter(object=>object instanceof window.__CORRIDOR_V2__.CorridorCard && object.active && object.kind==='ally').at(-1);
    return { hp: card.hp, expected: window.__CORRIDOR_V2__.rules.getCorridorCardHealth('ally',run) };
  });
  assert.equal(durability.hp, durability.expected);
  assert.ok(durability.hp > 1200);
  const stress = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const run = scene.getState().corridor;
    for (let step=0;step<50;step+=1) { run.elapsedMs+=1000; scene.corridorDirector.update(); }
    return { count: scene.getPerformanceStats().zombies, cap: window.__CORRIDOR_V2__.config.CORRIDOR_ENEMY_CAP };
  });
  assert.equal(stress.count, stress.cap);
  await sleep(2600);
  const visibleStress = await snapshot();
  assert.ok(visibleStress.zombies.length <= config.enemyCap);
  await save('durability-and-cap.json', { durability, stress, visibleStress });
  await browser.screenshot('dense-squad');
  results.growthAndCap = { passed: true, durability, stress };

  await evaluate(() => {
    const game = window.__GAME__;
    game.scene.scenes.forEach(scene=>game.scene.stop(scene.sys.settings.key));
    game.scene.start('GameScene',{mode:'level',levelId:'level_1',characterId:'watcher',starterWeaponId:'pistol'});
  });
  await browser.wait("window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.getScene('GameScene').getState()?.mode==='level'", 'mode isolation');
  const isolation = await evaluate(() => {
    const scene=window.__GAME__.scene.getScene('GameScene');
    return { mode:scene.getState().mode, squad:scene.getCorridorSquadSnapshots(), skill:scene.getSkillStatus(), rifle:scene.getWeaponStatuses().find(status=>status.weaponId==='rifle')??scene.weaponManager.getWeaponStatus('rifle') };
  });
  assert.deepEqual(isolation.squad, []);
  assert.equal(isolation.rifle.infiniteAmmo, false);
  assert.notEqual(isolation.skill.name, '齐射指令');
  await save('mode-isolation.json', isolation);
  results.isolation = { passed: true };
  assert.deepEqual(browser.errors, []);
  assert.deepEqual(browser.failures, []);
  await save('result.json', { passed: true, fixtureOnly: true, config, results, errors: browser.errors, failures: browser.failures });
  console.log(JSON.stringify({ passed: true, results }));
} catch (error) {
  process.exitCode = 1;
  await save('failure.json', { message: error.message, stack: error.stack, results, state: await snapshot().catch(()=>null) });
  await browser.screenshot('failure').catch(()=>{});
  console.error(error);
} finally {
  await session.close();
}
