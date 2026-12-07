import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'navigation-r01', Number(process.argv[3] ?? 9721), {
  evidenceRoot: 'docs/execution/evidence/2026-12-03-campaign-navigation',
});
const { browser, save } = session;
const evaluate = (callback, value = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(value)})`);
const cases = [
  { id: 'station-walker', level: 22, type: 'walker', from: { x: 621.1429286499258, y: 609 }, target: { x: 632.4188204073299, y: 348.3152788052078 } },
  { id: 'ruins-crawler', level: 27, type: 'crawler', from: { x: 950.9082115679057, y: 584.5599643069173 }, target: { x: 776.5255061675385, y: 363.6873410052559 } },
  { id: 'ruins-walker', level: 27, type: 'walker', from: { x: 1052.8232458831835, y: 396.21344041843014 }, target: { x: 776.5255061675385, y: 363.6873410052559 } },
];
const results = [];
async function prepare(testCase) {
  await browser.release();
  await evaluate(level => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    window.__NAVIGATION_OLD_STATE__ = scene.getState();
    scene.scene.restart({ mode: 'level', levelId: `level_${level}`, starterWeaponId: 'pistol' });
  }, testCase.level);
  await browser.wait("window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.getScene('GameScene').getState() !== window.__NAVIGATION_OLD_STATE__", 'restarted scene');
  await evaluate(async testCase => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    scene.waveManager.state = 'complete';
    scene.scriptedMoments.update = () => {};
    scene.scriptedMoments.notifyFirstKill = () => {};
    scene.getActiveZombies().forEach(zombie => zombie.despawn());
    scene.props.forEach(prop => prop.despawn());
    scene.player.teleportTo(testCase.target.x, testCase.target.y);
    const zombie = scene.spawnZombie(testCase.type, testCase.from);
    const { navigationSegmentClear } = await import('/src/systems/EnemyNavigation.ts');
    const actualNavigation = scene.enemyNavigation.getWaypoint.bind(scene.enemyNavigation);
    let previous = { x: zombie.body.center.x, y: zombie.body.center.y };
    const probe = window.__NAVIGATION_PROBE__ = { scene, zombie, samples: [], violations: [], actualNavigation, updateSamples: [], navigationActive: false };
    scene.enemyNavigation.getWaypoint = (_from, target) => target;
    scene.events.on('postupdate', () => {
      if (!zombie.active) return;
      const point = { x: zombie.body.center.x, y: zombie.body.center.y };
      if (!navigationSegmentClear(previous, point, zombie.def.radius - 0.6, scene.obstacleTiles)) probe.violations.push({ from: previous, to: point });
      previous = point;
      if (probe.samples.length === 0 || scene.time.now - probe.samples.at(-1).at > 100) probe.samples.push({ at: scene.time.now, x: zombie.x, y: zombie.y, body: point, distance: Math.hypot(zombie.x - scene.player.x, zombie.y - scene.player.y), hp: scene.getState().player.health, navigation: probe.navigationActive });
    });
  }, testCase);
}
const report = () => evaluate(() => { const p = window.__NAVIGATION_PROBE__; return { samples: p.samples, violations: p.violations, current: { x: p.zombie.x, y: p.zombie.y, distance: Math.hypot(p.zombie.x - p.scene.player.x, p.zombie.y - p.scene.player.y) }, diagnostics: p.scene.enemyNavigation.getDiagnostics(), hp: p.scene.getState().player.health, active: p.scene.scene.isActive() }; });
try {
  await save('scope.json', { fixtureOnly: true, inputOnly: false, controls: ['Real menu for initial entry; direct restart to levels 22 and 27.', 'Natural spawning/scripted events disabled; one enemy and stationary player placed at recorded stall positions.', 'First 3 seconds use the old direct-seek navigation output for comparison, then restore production routing.', 'No health, speed, damage or collision override; actual Zombie abilities and Arcade physics run.', 'Pause uses real Escape key; observations use body centers and collision tiles.'], expected: 'Each formerly obstructed enemy closes to within 45px in 55s without crossing solid tiles; pause freezes position; no browser exceptions.' });
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation');
  await browser.tap('Enter'); await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'initial game');
  for (const testCase of cases) {
    await prepare(testCase); await sleep(3000);
    const before = await report(); await save(`${testCase.id}-before.json`, before); await browser.screenshot(`${testCase.id}-before`);
    await evaluate(() => { const p = window.__NAVIGATION_PROBE__; p.scene.enemyNavigation.getWaypoint = p.actualNavigation; p.navigationActive = true; });
    if (testCase.id === 'station-walker') {
      await sleep(1500); await browser.tap('Escape');
      await browser.wait("window.__GAME__.scene.getScene('GameScene').getPauseReason() === 'menu'", 'pause');
      const paused = await report(); await sleep(1000); const held = await report();
      assert.equal(held.current.x, paused.current.x); assert.equal(held.current.y, paused.current.y);
      await save('pause-check.json', { passed: true, paused: paused.current, held: held.current });
      await browser.tap('Escape');
    }
    const deadline = Date.now() + 55000; let latest;
    do { await sleep(250); latest = await report(); } while (Date.now() < deadline && latest.current.distance > 45 && latest.active);
    await save(`${testCase.id}-after.json`, latest); await browser.screenshot(`${testCase.id}-after`);
    assert.ok(latest.current.distance <= 45, `${testCase.id}: enemy did not reach player`);
    assert.equal(latest.violations.length, 0, `${testCase.id}: solid collision crossed`);
    assert.ok(latest.diagnostics.detours > 0);
    results.push({ id: testCase.id, passed: true, distance: latest.current.distance, samples: latest.samples.length, diagnostics: latest.diagnostics });
    browser.log('navigation-case', results.at(-1));
  }
  assert.equal(browser.errors.length, 0); assert.equal(browser.failures.length, 0);
  await save('result.json', { passed: true, results, fixtureOnly: true });
} catch (error) {
  process.exitCode = 1; await save('failure.json', { message: error.message, stack: error.stack, results, state: await report().catch(() => null), errors: browser.errors, failedRequests: browser.failures });
  await browser.screenshot('failure').catch(() => {}); console.error(error);
} finally { await session.close(); }
