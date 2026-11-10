import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'corridor-v3-r01', Number(process.argv[3] ?? 9461), { evidenceRoot: 'docs/execution/evidence/2026-11-09-corridor-v3' });
const { browser, save } = session;
const results = {};
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);
const snapshot = () => browser.evaluate('window.__CORRIDOR_FIXTURE__.snapshot()');

try {
  await save('scope.json', { fixtureOnly: true, controlled: ['推进导演至首领时点', 'Boss进入第二阶段并放到技能距离', '招满队友/编队和成长上限', '将卡片削至半血检查转换', '受控击败Boss并生成扫线靶群'], realInput: ['菜单入口', '技能E', '暂停恢复'], limits: '这里只验接线、实际技能和效果，不代表自然取得构筑、自然Boss通关、难度或TTK；自然试玩另行记录。' });
  await browser.tap('Digit7');
  await waitScene('CorridorPreparationScene');
  await browser.tap('Digit3');
  await browser.tap('Enter');
  await waitScene('GameScene');
  await evaluate(async () => {
    const [{ attachCorridorFixture }, config, rules, { WEAPONS }, { Zombie }, { EVENTS }] = await Promise.all([
      import('/scripts/cdp-corridor-fixture.mjs'), import('/src/config/corridor.ts'), import('/src/systems/CorridorRules.ts'), import('/src/config/weapons.ts'), import('/src/entities/Zombie.ts'), import('/src/constants.ts'),
    ]);
    const game = window.__GAME__;
    const scene = game.scene.getScene('GameScene');
    attachCorridorFixture(game);
    scene.getState().corridor.recordEligible = false;
    const probe = { shakeCalls: 0, shakeFrames: 0, maximumBossSpeed: 0, boss: null, config, rules, WEAPONS, Zombie, announcements: [] };
    for (const current of game.scene.getScenes(true)) {
      const camera = current.cameras.main;
      const original = camera.shake.bind(camera);
      camera.shake = (...args) => { probe.shakeCalls += 1; return original(...args); };
    }
    scene.events.on(EVENTS.waveAnnounced, payload => probe.announcements.push(payload));
    scene.events.on('postupdate', () => {
      if (scene.cameras.main.shakeEffect.isRunning) probe.shakeFrames += 1;
      if (probe.boss?.body && probe.boss.isCombatActive()) probe.maximumBossSpeed = Math.max(probe.maximumBossSpeed, Math.hypot(probe.boss.body.velocity.x, probe.boss.body.velocity.y));
    });
    window.__CORRIDOR_V3__ = probe;
  });
  const warning = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const probe = window.__CORRIDOR_V3__;
    scene.getState().corridor.elapsedMs = probe.config.CORRIDOR_FIRST_BOSS_MS - probe.config.CORRIDOR_BOSS_WARNING_MS;
    scene.corridorDirector.update();
    return { boss: scene.getBossStatus(), version: probe.config.CORRIDOR_VERSION };
  });
  assert.equal(warning.version, 'lane-v3');
  assert.equal(warning.boss, null);
  await sleep(150);
  await browser.screenshot('boss-warning');
  const entry = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const probe = window.__CORRIDOR_V3__;
    scene.getState().corridor.elapsedMs = probe.config.CORRIDOR_FIRST_BOSS_MS;
    scene.corridorDirector.update();
    probe.boss = scene.physics.world.bodies.entries.map(body=>body.gameObject).find(object=>object instanceof probe.Zombie && object.def.id.includes('boss') && object.isCombatActive());
    return { boss: scene.getBossStatus(), count: scene.getState().corridor.bossesSpawned, target: scene.corridorDirector.getSeekTarget(probe.boss), player: scene.getCombatDiagnostics().player };
  });
  assert.equal(entry.count, 1);
  assert.ok(entry.boss.maxHealth > 0);
  await sleep(250);
  await save('boss-entry.json', entry);
  await browser.screenshot('boss-entry');

  await browser.tap('KeyE');
  const support = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const state = scene.getState();
    const before = { health: state.player.health, maxHealth: state.player.maxHealth, skill: scene.getSkillStatus(), until: state.corridor.assaultUntilMs };
    scene.grantCorridorSupply();
    return { before, shield: scene.getCorridorStatus().shield, after: scene.getSkillStatus(), until: state.corridor.assaultUntilMs };
  });
  assert.equal(support.before.health, support.before.maxHealth);
  assert.equal(support.shield, 60);
  assert.ok(support.before.skill.cooldownRemaining > support.after.cooldownRemaining);
  assert.equal(support.until, support.before.until);
  await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const probe = window.__CORRIDOR_V3__;
    window.__CORRIDOR_FIXTURE__.parkPlayer(180, 600);
    probe.boss.body.reset(480, 600);
    scene.damageZombie(probe.boss, probe.boss.maxHealth * 0.5, { angle: 0, kind: 'normal' });
  });
  await browser.wait('window.__CORRIDOR_V3__.maximumBossSpeed > 180', 'actual boss dash', 12000);
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getState().corridor.shieldAbsorbed > 0", 'boss damage absorbed by shield', 12000);
  await browser.tap('Escape');
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getPauseReason()==='menu'", 'pause combat');
  const absorbed = await snapshot();
  const motion = await evaluate(() => ({ maximumBossSpeed: window.__CORRIDOR_V3__.maximumBossSpeed, shakeCalls: window.__CORRIDOR_V3__.shakeCalls, shakeFrames: window.__CORRIDOR_V3__.shakeFrames }));
  assert.ok(absorbed.corridor.shieldAbsorbed > 0);
  assert.equal(absorbed.player.health, support.before.health);
  assert.equal(motion.shakeCalls, 0);
  assert.equal(motion.shakeFrames, 0);
  await save('boss-pressure-and-shield.json', { support, absorbed, motion });
  await browser.screenshot('shield-counterplay');
  results.bossPressure = { passed: true, maximumSpeed: motion.maximumBossSpeed, absorbed: absorbed.corridor.shieldAbsorbed };

  const conversion = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    const probe = window.__CORRIDOR_V3__;
    const state = scene.getState();
    for (const card of scene.cardPool.getActive()) card.despawn();
    scene.spawnCorridorCard('ally', 'ally');
    const card = scene.cardPool.getActive()[0];
    card.applyDamage(card.maxHp / 2);
    const before = { hp: card.hp, maxHp: card.maxHp, kind: card.kind, x: card.x, y: card.y };
    for (let index=0;index<probe.config.CORRIDOR_MAX_ALLIES;index+=1) if(scene.allySquad.trySpawnAlly()) probe.rules.addCorridorAlly(state.corridor);
    state.corridor.bonusProjectiles = 3;
    state.corridor.damageStacks = 2;
    state.player.ownedWeapons = ['pistol','rifle','ak47','smg','shotgun','rpg'];
    for (const weapon of state.player.ownedWeapons) state.player.ammoInMag[weapon]=probe.WEAPONS[weapon].magazineSize;
    scene.updateCards();
    const after = { hp: card.hp, maxHp: card.maxHp, kind: card.kind, lane: card.lane, x: card.x, y: card.y };
    card.despawn();
    for (let index=0;index<2;index+=1) { state.corridor.elapsedMs += probe.config.CORRIDOR_ALLY_CARD_INTERVAL_MS; scene.corridorDirector.update(); }
    const cards = scene.cardPool.getActive().map(card=>({kind:card.kind,lane:card.lane,y:card.y}));
    return { before, after, cards, members: scene.getCorridorSquadSnapshots() };
  });
  assert.equal(conversion.after.kind, 'barrage');
  assert.equal(conversion.after.lane, 'ally');
  assert.equal(conversion.after.y, conversion.before.y);
  assert.ok(Math.abs(conversion.after.hp/conversion.after.maxHp - conversion.before.hp/conversion.before.maxHp)<0.002);
  assert.ok(conversion.cards.every(card=>card.kind==='barrage'||card.kind==='supply'));
  assert.deepEqual([...new Set(conversion.cards.filter(card=>card.lane==='ally').map(card=>card.kind))].sort(), ['barrage','supply']);
  await save('adaptive-lower-lane.json', conversion);
  results.adaptiveCards = { passed: true, lowerLaneKinds: ['barrage','supply'], preservesDamageRatio: true };

  await evaluate(() => {
    const scene=window.__GAME__.scene.getScene('GameScene');
    const boss=window.__CORRIDOR_V3__.boss;
    scene.damageZombie(boss,boss.health*10,{angle:0,kind:'normal'});
  });
  await browser.tap('Escape');
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getState().corridor.bossesDefeated===1", 'boss defeat completes without ending corridor', 15000);
  const defeated=await snapshot();
  assert.ok(defeated.active.includes('GameScene'));
  assert.equal(defeated.corridor.phase,'running');
  assert.equal(defeated.status.shield,60);
  await save('boss-defeated.json',defeated);
  results.bossDefeat={passed:true,continues:true};

  const barrageBefore=await evaluate(()=>{
    const scene=window.__GAME__.scene.getScene('GameScene');
    const probe=window.__CORRIDOR_V3__;
    for(const card of scene.cardPool.getActive()) card.despawn();
    for(const positionX of probe.config.CORRIDOR_BARRAGE.centers) scene.spawnZombie('walker',{x:positionX,y:360});
    const before={kills:scene.getState().stats.kills,health:scene.getState().player.health,barrages:scene.getState().corridor.barragesUsed};
    scene.spawnCorridorCard('barrage','ally');
    scene.resolveCorridorCard(scene.cardPool.getActive()[0]);
    return before;
  });
  await sleep(220);
  await browser.screenshot('barrage-sweep');
  await sleep(1000);
  const barrageAfter=await snapshot();
  assert.ok(barrageAfter.stats.kills >= barrageBefore.kills+3);
  assert.equal(barrageAfter.player.health,barrageBefore.health);
  assert.equal(barrageAfter.corridor.barragesUsed,barrageBefore.barrages+1);
  await save('barrage-result.json',{before:barrageBefore,after:barrageAfter});
  results.barrage={passed:true,kills:barrageAfter.stats.kills-barrageBefore.kills};

  await browser.tap('Escape');
  await browser.wait("window.__GAME__.scene.getScene('GameScene').getPauseReason()==='menu'", 'open menu');
  await browser.clickText('HUDScene','返回主页');
  await waitScene('MainMenuScene');
  await browser.tap('Digit5');
  await waitScene('SettingsScene');
  await sleep(250);
  const settingsTexts=(await browser.texts('SettingsScene')).map(entry=>entry.text);
  assert.ok(!settingsTexts.includes('震屏'));
  assert.ok(settingsTexts.includes('闪光') && settingsTexts.includes('慢动作') && settingsTexts.includes('血液'));
  await save('settings-no-shake.json',{texts:settingsTexts});
  await browser.screenshot('settings-no-shake');
  results.settings={passed:true,shakeControlAbsent:true};

  const final=await evaluate(()=>({shakeCalls:window.__CORRIDOR_V3__.shakeCalls,shakeFrames:window.__CORRIDOR_V3__.shakeFrames}));
  assert.deepEqual(final,{shakeCalls:0,shakeFrames:0});
  assert.deepEqual(browser.errors,[]);
  assert.deepEqual(browser.failures,[]);
  await save('result.json',{passed:true,fixtureOnly:true,results,camera:final,errors:browser.errors,failures:browser.failures});
  console.log(JSON.stringify({passed:true,results,camera:final}));
} catch(error) {
  process.exitCode=1;
  await save('failure.json',{message:error.message,stack:error.stack,results,state:await snapshot().catch(()=>null)});
  await browser.screenshot('failure').catch(()=>{});
  console.error(error);
} finally { await session.close(); }
