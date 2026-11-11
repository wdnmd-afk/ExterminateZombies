import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'campaign-elites-r01', Number(process.argv[3] ?? 9531), {
  evidenceRoot: 'docs/execution/evidence/2026-11-11-campaign-progress',
});
const { browser, save } = session;
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const results = { stages: [], abilities: [] };

async function restart(level) {
  await evaluate(levelNumber => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    window.__PREVIOUS_CAMPAIGN_STATE__ = scene.getState();
    scene.scene.restart({ mode: 'level', levelId: `level_${levelNumber}`, starterWeaponId: 'pistol' });
  }, level);
  await browser.wait(`window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.getScene('GameScene').getState() !== window.__PREVIOUS_CAMPAIGN_STATE__ && window.__GAME__.scene.getScene('GameScene').getState().levelId === 'level_${level}'`, 'campaign scene restarted');
  await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    scene.waveManager.state = 'complete';
    scene.scriptedMoments.update = () => {};
    scene.scriptedMoments.notifySegmentStarted = () => {};
    scene.scriptedMoments.notifyFirstKill = () => {};
    scene.getActiveZombies().forEach(zombie => zombie.despawn());
    scene.areaEffects.clearTransientEffects();
    const probe = { scene, events: [], maxSpeed: 0, maxBlasts: 0, active: null, recovery: null };
    const handle = scene.enemyAbilitySystem.handle.bind(scene.enemyAbilitySystem);
    scene.enemyAbilitySystem.handle = (zombie, event) => {
      if (zombie.elite) probe.events.push({ id: zombie.elite.id, kind: event.ability.kind, phase: event.phase, at: scene.time.now });
      return handle(zombie, event);
    };
    scene.events.on('postupdate', () => {
      if (probe.active?.isCombatActive()) {
        probe.maxSpeed = Math.max(probe.maxSpeed, Math.hypot(probe.active.body.velocity.x, probe.active.body.velocity.y));
        const recovery = probe.active.getRecoveryStatus(scene.time.now);
        if (recovery.active) probe.recovery = recovery;
      }
      probe.maxBlasts = Math.max(probe.maxBlasts, scene.areaEffects.getActiveCounts().enemyBlasts);
    });
    window.__CAMPAIGN_ELITES__ = probe;
  });
}

async function prepareAbility(kind) {
  return evaluate(async requestedKind => {
    const { LEVELS } = await import('/src/config/levels.ts');
    const entries = LEVELS[14].waves.flatMap(wave => wave.segments.flatMap(segment => segment.enemies));
    const entry = entries.find(enemy => enemy.scaling?.elite?.ability.kind === requestedKind);
    if (!entry) throw new Error(`No campaign elite: ${requestedKind}`);
    const probe = window.__CAMPAIGN_ELITES__;
    const scene = probe.scene;
    scene.getActiveZombies().forEach(zombie => zombie.despawn());
    scene.areaEffects.clearTransientEffects();
    scene.bulletPool.forEachActive(bullet => bullet.despawn());
    scene.enemyProjectilePool.forEachActive(projectile => projectile.despawn());
    scene.player.teleportTo(400, 400);
    probe.events = [];
    probe.maxSpeed = 0;
    probe.maxBlasts = 0;
    probe.recovery = null;
    probe.active = scene.spawnZombie(entry.type, { x: requestedKind === 'dash' ? 780 : 1050, y: 400 }, entry.scaling);
    return { id: entry.scaling.elite.id, ability: entry.scaling.elite.ability, healthBefore: scene.getState().player.health };
  }, kind);
}

try {
  await save('scope.json', {
    fixtureOnly: true,
    scope: '战役精英受控机制验收，不代表自然通关、解锁或最终难度。首次通过真实菜单开局，后续重启指定关卡。',
    controlled: [
      '跳至配置中含精英的阶段，缩短WaveManager生成等待并移除普通怪；仍由真实队列与GameScene生成精英',
      '停用环境剧本，避免独立机制验证被其他敌群混入',
      '按第15关真实配置生成三类精英，玩家与精英放置在攻击距离内',
      '用真实键盘避让冲锋；炮击留在预警圈内验证实际扣血；恢复窗口用固定10点伤害验证易伤',
      '致死伤害用于验证炮击取消，再复用同一对象为普通感染体验证生命周期清理',
    ],
    expected: '3/8/15/30关真实阶段队列保留精英标识；冲锋、双爆区、召唤和恢复易伤生效；死亡取消未执行爆区；复用后无精英属性；零浏览器异常。',
  });
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation');
  await browser.tap('Enter');
  await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'game');

  for (const level of [3, 8, 15, 30]) {
    await restart(level);
    const expected = await evaluate(async levelNumber => {
      const { LEVELS } = await import('/src/config/levels.ts');
      const scene = window.__CAMPAIGN_ELITES__.scene;
      const level = LEVELS[levelNumber - 1];
      const waveIndex = level.waves.findIndex(wave => wave.segments.some(segment => segment.enemies.some(entry => entry.scaling?.elite)));
      const wave = level.waves[waveIndex];
      const segmentIndex = wave.segments.findIndex(segment => segment.enemies.some(entry => entry.scaling?.elite));
      const expected = wave.segments.slice(segmentIndex).flatMap(segment => segment.enemies).filter(entry => entry.scaling?.elite).map(entry => ({ type: entry.type, id: entry.scaling.elite.id, health: Math.round(entry.scaling.healthMultiplier * window.__ACCEPTANCE__.ZOMBIES[entry.type].health) }));
      scene.waveManager.scheduleWave(waveIndex, scene.time.now);
      scene.waveManager.nextTransitionAt = scene.time.now;
      scene.waveManager.update(scene.time.now);
      scene.waveManager.beginSegment(segmentIndex, scene.time.now);
      return { level: levelNumber, waveIndex, segmentIndex, elites: expected };
    }, level);
    const deadline = Date.now() + 20000;
    let spawned = [];
    while (Date.now() < deadline) {
      spawned = await evaluate(() => {
        const scene = window.__CAMPAIGN_ELITES__.scene;
        scene.getActiveZombies().filter(zombie => !zombie.elite).forEach(zombie => zombie.despawn());
        scene.waveManager.nextSpawnAt = scene.time.now;
        scene.waveManager.nextTransitionAt = scene.time.now;
        return scene.getActiveZombies().filter(zombie => zombie.elite).map(zombie => ({ type: zombie.def.id, id: zombie.elite.id, health: zombie.maxHealth, name: zombie.def.name, label: zombie.eliteLabel?.text, visible: zombie.eliteLabel?.visible }));
      });
      if (spawned.length >= expected.elites.length) break;
      await sleep(80);
    }
    assert.deepEqual(spawned.map(({ type, id, health }) => ({ type, id, health })).sort((a, b) => a.id.localeCompare(b.id)), expected.elites.sort((a, b) => a.id.localeCompare(b.id)));
    assert.ok(spawned.every(elite => elite.visible && elite.label.includes(elite.name)));
    await evaluate(() => {
      const scene = window.__CAMPAIGN_ELITES__.scene;
      scene.waveManager.state = 'complete';
      scene.getActiveZombies().filter(zombie => zombie.elite).forEach((zombie, index) => zombie.body.reset(850 + index * 150, 400));
    });
    await sleep(100);
    await browser.screenshot(`level-${level}-stage-elites`);
    results.stages.push({ ...expected, actual: spawned });
  }

  await restart(1);
  for (const kind of ['dash', 'barrage', 'summon']) {
    const expected = await prepareAbility(kind);
    await browser.wait('window.__CAMPAIGN_ELITES__.events.some(event => event.phase === "windup")', `${kind} windup`);
    await browser.screenshot(`${kind}-windup`);
    if (kind === 'dash') await browser.key('KeyS', true);
    await browser.wait('window.__CAMPAIGN_ELITES__.events.some(event => event.phase === "execute")', `${kind} execute`);
    if (kind === 'dash') {
      await sleep(expected.ability.dashDuration + 70);
      await browser.key('KeyS', false);
    } else await sleep(100);
    const execution = await evaluate(() => {
      const probe = window.__CAMPAIGN_ELITES__;
      const scene = probe.scene;
      const recovery = probe.active.getRecoveryStatus(scene.time.now);
      const health = probe.active.health;
      scene.damageZombie(probe.active, 10);
      return {
        events: probe.events, maxSpeed: probe.maxSpeed, maxBlasts: probe.maxBlasts, recovery,
        damage: health - probe.active.health, playerHealth: scene.getState().player.health,
        minions: scene.getActiveZombies().filter(zombie => zombie !== probe.active).map(zombie => ({ type: zombie.def.id, elite: zombie.elite })),
        active: { id: probe.active.elite.id, health: probe.active.health, name: probe.active.def.name },
      };
    });
    assert.equal(execution.recovery.active, true);
    assert.ok(execution.recovery.damageMultiplier > 1);
    assert.ok(Math.abs(execution.damage - expected.ability.recoveryDamageMultiplier * 10) < 0.001);
    if (kind === 'dash') assert.ok(execution.maxSpeed >= expected.ability.dashSpeed * 0.95);
    if (kind === 'barrage') {
      assert.equal(execution.maxBlasts, expected.ability.blastCount);
      assert.ok(execution.playerHealth < expected.healthBefore, 'standing in blast must cause real player damage');
    }
    if (kind === 'summon') {
      assert.equal(execution.minions.length, expected.ability.count);
      assert.ok(execution.minions.every(minion => minion.elite === null && expected.ability.summonTypes.includes(minion.type)));
    }
    results.abilities.push({ kind, expected, execution });
    await browser.screenshot(`${kind}-executed`);
  }

  await prepareAbility('barrage');
  await browser.wait('window.__CAMPAIGN_ELITES__.events.some(event => event.phase === "windup")', 'cancellation windup');
  results.cancellation = await evaluate(() => {
    const probe = window.__CAMPAIGN_ELITES__;
    const scene = probe.scene;
    const elite = probe.active;
    const queued = scene.areaEffects.getActiveCounts().enemyBlasts;
    const token = elite.getLifecycleToken();
    scene.damageZombie(elite, elite.health * 2);
    const dead = !elite.isCombatActive();
    elite.spawn(1100, 400, 'walker');
    scene.areaEffects.update(scene.time.now);
    return { queued, dead, remaining: scene.areaEffects.getActiveCounts().enemyBlasts, oldToken: token, newToken: elite.getLifecycleToken(), elite: elite.elite, ability: elite.def.ability ?? null, labelVisible: elite.eliteLabel?.visible, name: elite.def.name, expectedName: window.__ACCEPTANCE__.ZOMBIES.walker.name };
  });
  assert.equal(results.cancellation.queued, 2);
  assert.equal(results.cancellation.dead, true);
  assert.equal(results.cancellation.remaining, 0);
  assert.ok(results.cancellation.newToken > results.cancellation.oldToken);
  assert.equal(results.cancellation.elite, null);
  assert.equal(results.cancellation.ability, null);
  assert.equal(results.cancellation.labelVisible, false);
  assert.equal(results.cancellation.name, results.cancellation.expectedName);
  await browser.screenshot('normal-reused-after-elite-death');
  assert.equal(browser.errors.length, 0);
  assert.equal(browser.failures.length, 0);
  await save('elites-summary.json', { fixtureOnly: true, ...results, browserErrors: browser.errors.length, failedRequests: browser.failures.length });
  console.log(JSON.stringify({ passed: true, fixtureOnly: true, stages: results.stages.map(stage => stage.level), abilities: results.abilities.map(ability => ability.kind), cancellation: results.cancellation, browserErrors: browser.errors.length }));
} catch (error) {
  process.exitCode = 1;
  await browser.release().catch(() => {});
  await save('elites-failure.json', { message: error.message, stack: error.stack, results, state: await browser.snapshot().catch(() => null) });
  await browser.screenshot('elites-failure').catch(() => {});
  console.error(error);
} finally { await session.close(); }
