import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';
import {
  COMPARISON_DISTANCES,
  COMPARISON_PLAYER_ORIGIN,
  buildComparisonCases,
  buildFormationPoints,
  summarizeComparisonResults,
} from './cdp-weapon-comparison-matrix.mjs';

const runId = process.argv[2] ?? 'weapon-comparison-r01';
const cdpPort = Number(process.argv[3] ?? 9723);
const suite = process.argv[4] ?? 'baseline';
const evidenceRoot = process.env.EZ_EVIDENCE_ROOT ?? (
  suite === 'baseline'
    ? 'docs/execution/evidence/2026-12-03-campaign-navigation'
    : 'docs/execution/evidence/2026-12-14-campaign-balance-phase2'
);

const cases = buildComparisonCases(suite);
const session = await startAcceptanceSession(runId, cdpPort, { evidenceRoot });
const { browser, save } = session;
const evaluate = (callback, value = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(value)})`);
const results = [];

try {
  await save('scope.json', {
    suite,
    caseCount: cases.length,
    fixtureOnly: true,
    naturalCampaign: false,
    purpose: suite === 'baseline'
      ? 'Compare M4A1, AA-12 and TESLA using actual projectiles, collision and enhancement rules.'
      : 'Compare AA-12 legal partial builds (drum/dragon/slug combinations) and M4A1/TESLA baselines across close (120px), mid (200px) and far (290px) distances.',
    controls: [
      'Isolated profile with prior campaign licenses and six slots.',
      'Level 30 restarted per case; natural waves, scripts and drops disabled.',
      'Obstacles removed only from this controlled arena, actual collision groups kept.',
      'Stationary enemies use pose lock: no movement or attacks; a 5824 HP matriarch is a damage target, not a complete boss encounter.',
      'Same 600 reserve per ammo category; starting magazine filled once. No replenishment during firing.',
      'No skill input; exact enhancement subset specified per case.',
      'Real pointer firing and R reload. Stop after 75s for boss, 30s for crowds; timeout is retained, not retried.',
      'One sample per case with normal random spread/headshots; no statistical significance claim.',
    ],
    playerOrigin: COMPARISON_PLAYER_ORIGIN,
    distances: COMPARISON_DISTANCES,
  });

  await evaluate(() => {
    const { SaveManager } = window.__ACCEPTANCE__;
    for (let level = 1; level < 30; level++) SaveManager.recordCampaignProgress(`level_${level}`, { cleared: true });
    SaveManager.setCampaignLoadout('level_30', ['pistol', 'rifle', 'aa12', 'tesla', 'ak47', 'gatling']);
  });
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation');
  await browser.tap('Enter');
  await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'game');

  for (const testCase of cases) {
    const { label, weaponId, buildId, enhancementIds, formation, distanceId, distance } = testCase;
    const points = buildFormationPoints(formation, distance, COMPARISON_PLAYER_ORIGIN);
    await browser.release();
    await evaluate((nextWeaponId) => {
      const scene = window.__GAME__.scene.getScene('GameScene');
      window.__COMPARISON_OLD__ = scene.getState();
      scene.scene.restart({ mode: 'level', levelId: 'level_30', starterWeaponId: nextWeaponId });
    }, weaponId);
    await browser.wait(
      "window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.getScene('GameScene').getState() !== window.__COMPARISON_OLD__",
      'new comparison arena',
    );

    const initial = await evaluate(({ weaponId, buildId, enhancementIds, formation, distanceId, distance, playerOrigin, points }) => {
      const scene = window.__GAME__.scene.getScene('GameScene');
      const meta = window.__ACCEPTANCE__;
      const state = scene.getState();
      scene.waveManager.state = 'complete';
      scene.scriptedMoments.update = () => {};
      scene.scriptedMoments.notifyFirstKill = () => {};
      scene.spawnDrops = () => {};
      scene.getActiveZombies().forEach((zombie) => zombie.despawn());
      scene.props.forEach((prop) => prop.despawn());
      for (const body of scene.physics.world.staticBodies.entries) body.enable = false;
      scene.obstacleTiles.length = 0;
      scene.enemyNavigation.setObstacles([]);
      scene.player.teleportTo(playerOrigin.x, playerOrigin.y);
      state.player.activeEnhancements = new Set(enhancementIds);
      const weapon = meta.EnhancementManager.resolveWeaponDef(weaponId, state.player.activeEnhancements);
      state.player.ammoInMag[weaponId] = weapon.magazineSize;
      for (const type of Object.keys(state.player.ammoReserve)) state.player.ammoReserve[type] = 600;
      const targets = points.map((point) => {
        const zombie = scene.spawnZombie(
          formation === 'boss' ? 'matriarch_boss' : 'bloodied',
          point,
          formation === 'boss' ? { healthMultiplier: 1.4, damageMultiplier: 1.1 } : undefined,
        );
        zombie.applyPoseLock('left');
        return zombie;
      });
      const probe = window.__WEAPON_COMPARISON__ = { scene, targets, started: null, killedAt: null };
      scene.events.on('postupdate', () => {
        if (probe.started !== null && probe.killedAt === null && targets.every((target) => !target.isCombatActive())) {
          probe.killedAt = state.stats.elapsedMs;
        }
      });
      return {
        weaponId,
        buildId,
        formation,
        distanceId,
        distance,
        magazine: weapon.magazineSize,
        reserve: 600,
        targetHealth: targets.map((z) => z.health),
        weapon,
        modifiers: [...state.player.activeEnhancements],
      };
    }, {
      weaponId,
      buildId,
      enhancementIds,
      formation,
      distanceId,
      distance,
      playerOrigin: COMPARISON_PLAYER_ORIGIN,
      points,
    });

    await browser.screenshot(`${label}-before`);
    await evaluate(() => {
      const probe = window.__WEAPON_COMPARISON__;
      probe.started = probe.scene.getState().stats.elapsedMs;
    });
    const deadline = Date.now() + (formation === 'boss' ? 75000 : 30000);
    let final;
    do {
      final = await evaluate(() => {
        const probe = window.__WEAPON_COMPARISON__;
        const state = probe.scene.getState();
        return {
          started: probe.started,
          now: state.stats.elapsedMs,
          killedAt: probe.killedAt,
          remaining: probe.targets
            .filter((target) => target.isCombatActive())
            .map((target) => ({ x: target.x, y: target.y, hp: target.health })),
          magazine: state.player.ammoInMag[state.player.currentWeaponId],
          reserve: { ...state.player.ammoReserve },
          weapon: state.player.currentWeaponId,
          reloading: probe.scene.isWeaponReloading(),
          hp: state.player.health,
        };
      });
      if (final.remaining.length === 0) break;
      assert.equal(final.weapon, weaponId);
      if (final.magazine === 0 && !final.reloading) await browser.tap('KeyR');
      const target = final.remaining[0];
      await browser.move('GameScene', target.x, target.y);
      if (!browser.firing) await browser.fire(true);
      await sleep(50);
    } while (Date.now() < deadline);

    await browser.release();
    const result = {
      label,
      initial,
      final,
      outcome: final.remaining.length === 0 ? 'cleared' : 'timeout',
      elapsedSeconds: ((final.killedAt ?? final.now) - final.started) / 1000,
      fixtureOnly: true,
    };
    await save(`${label}.json`, result);
    await browser.screenshot(`${label}-after`);
    results.push(result);
    browser.log('weapon-comparison', {
      label,
      distance,
      outcome: result.outcome,
      seconds: result.elapsedSeconds,
      remaining: final.remaining.length,
    });
  }

  assert.equal(browser.errors.length, 0);
  assert.equal(browser.failures.length, 0);
  await save('comparison.json', {
    suite,
    completed: true,
    fixtureOnly: true,
    results,
    errors: browser.errors,
    failedRequests: browser.failures,
  });
  await save('summary.json', summarizeComparisonResults(suite, results));
} catch (error) {
  process.exitCode = 1;
  await save('failure.json', {
    suite,
    message: error.message,
    stack: error.stack,
    results,
    errors: browser.errors,
    failedRequests: browser.failures,
  });
  await browser.screenshot('failure').catch(() => {});
  console.error(error);
} finally {
  await session.close();
}
