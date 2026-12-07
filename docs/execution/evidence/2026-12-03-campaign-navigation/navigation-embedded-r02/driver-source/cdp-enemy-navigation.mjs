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
  { id: 'embedded-crawler', level: 27, type: 'crawler', from: { x: 358.45510038302905, y: 581.9127857431926 }, target: { x: 622.3294731452745, y: 287.14749698457285 }, embedded: true },
  { id: 'embedded-runner', level: 27, type: 'runner', from: { x: 262.1767541168162, y: 346.0972642863521 }, target: { x: 629.001208817858, y: 216.32625278315012 }, embedded: true },
];
const results = [];
const extendedOnly = process.argv.includes('--extended-only');
const embeddedOnly = process.argv.includes('--embedded-only');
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
    if (testCase.embedded) zombie.abilityReadyAt = zombie.getAllAbilities().map(() => scene.time.now + 60000);
    const { navigationSegmentClear } = await import('/src/systems/EnemyNavigation.ts');
    const actualNavigation = scene.enemyNavigation.getWaypoint.bind(scene.enemyNavigation);
    let previous = { x: zombie.body.center.x, y: zombie.body.center.y };
    const probe = window.__NAVIGATION_PROBE__ = { scene, zombie, samples: [], violations: [], actualNavigation, updateSamples: [], navigationActive: false, escaped: !testCase.embedded, escapedAt: null };
    scene.enemyNavigation.getWaypoint = (from, target) => testCase.embedded ? from : target;
    scene.events.on('postupdate', () => {
      if (!zombie.active) return;
      const point = { x: zombie.body.center.x, y: zombie.body.center.y };
      if (probe.escaped && !navigationSegmentClear(previous, point, zombie.def.radius - 0.6, scene.obstacleTiles)) probe.violations.push({ from: previous, to: point });
      if (!probe.escaped && navigationSegmentClear(point, point, zombie.def.radius - 0.6, scene.obstacleTiles)) { probe.escaped = true; probe.escapedAt = scene.time.now; }
      previous = point;
      if (probe.samples.length === 0 || scene.time.now - probe.samples.at(-1).at > 100) probe.samples.push({ at: scene.time.now, x: zombie.x, y: zombie.y, body: point, distance: Math.hypot(zombie.x - scene.player.x, zombie.y - scene.player.y), hp: scene.getState().player.health, navigation: probe.navigationActive });
    });
  }, testCase);
}
const report = () => evaluate(() => { const p = window.__NAVIGATION_PROBE__; return { samples: p.samples, violations: p.violations, escaped: p.escaped, escapedAt: p.escapedAt, current: { x: p.zombie.x, y: p.zombie.y, distance: Math.hypot(p.zombie.x - p.scene.player.x, p.zombie.y - p.scene.player.y) }, diagnostics: p.scene.enemyNavigation.getDiagnostics(), hp: p.scene.getState().player.health, active: p.scene.scene.isActive() }; });
try {
  if (extendedOnly) await save('extended-scope.json', { fixtureOnly: true, controlled: ['Direct level-3 restart, stationary player and one walker; no natural spawning.', 'Apply 260 structure damage through the actual collapse handler, then observe real enemy crossing.', 'Restart level 22 and place 64 ordinary walkers for five seconds; record update timing without changing speeds/damage.'], targetDevicePerformanceAcceptance: false });
  if (embeddedOnly) await save('embedded-scope.json', { fixtureOnly: true, controls: ['Place the real crawler at recorded embedded body coordinates; postpone the next dash for 60 seconds to isolate ordinary movement recovery.', 'Before phase returns its own position, reproducing the original no-route output; after phase restores production navigation.', 'An escape during the baseline is rejected; successful recovery must occur after restoring navigation.'] });
  await save('scope.json', { fixtureOnly: true, inputOnly: false, controls: ['Real menu for initial entry; direct restart to levels 22 and 27.', 'Natural spawning/scripted events disabled; one enemy and stationary player placed at recorded stall positions.', 'First 3 seconds use the old direct-seek navigation output for comparison, then restore production routing.', 'No health, speed, damage or collision override; actual Zombie abilities and Arcade physics run.', 'Pause uses real Escape key; observations use body centers and collision tiles.'], expected: 'Each formerly obstructed enemy closes to within 45px in 55s without crossing solid tiles; pause freezes position; no browser exceptions.' });
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation');
  await browser.tap('Enter'); await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'initial game');
  for (const testCase of extendedOnly ? [] : embeddedOnly ? cases.filter(testCase => testCase.embedded) : cases) {
    await prepare(testCase); await sleep(3000);
    const before = await report(); await save(`${testCase.id}-before.json`, before); await browser.screenshot(`${testCase.id}-before`);
    if (testCase.embedded) assert.equal(before.escaped, false, 'embedded fixture must not escape before production navigation is restored');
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
    assert.ok(testCase.embedded ? latest.diagnostics.grids > 0 && latest.escapedAt > before.samples.at(-1).at : latest.diagnostics.detours > 0);
    assert.equal(latest.escaped, true);
    results.push({ id: testCase.id, passed: true, distance: latest.current.distance, samples: latest.samples.length, diagnostics: latest.diagnostics });
    browser.log('navigation-case', results.at(-1));
  }
  if (extendedOnly) {
    await prepare({ level: 3, type: 'walker', from: { x: 600, y: 300 }, target: { x: 180, y: 300 } });
    const wall = await evaluate(() => {
      const p = window.__NAVIGATION_PROBE__, scene = p.scene;
      scene.enemyNavigation.getWaypoint = p.actualNavigation; p.navigationActive = true;
      const target = { x: scene.player.x, y: scene.player.y };
      const before = { route: scene.enemyNavigation.getWaypoint(p.zombie.body.center, target, p.zombie.def.radius), grid: scene.enemyNavigation.getDiagnostics(), tiles: scene.obstacleTiles.length };
      // Controlled structure damage goes through the real collapse / geometry rebuild path.
      scene.damageBreakableObstaclesInRadius(360, 300, 20, 260, 'blast');
      const invalidated = scene.enemyNavigation.getDiagnostics();
      const after = { route: scene.enemyNavigation.getWaypoint(p.zombie.body.center, target, p.zombie.def.radius), grid: scene.enemyNavigation.getDiagnostics(), tiles: scene.obstacleTiles.length };
      return { target, before, invalidated, after, wall: scene.getBreakableObstacleSnapshots().find(w => w.id === 'level3-west-wall') };
    });
    assert.ok(wall.before.grid.grids > 0); assert.equal(wall.invalidated.grids, 0);
    assert.ok(wall.after.tiles < wall.before.tiles); assert.equal(wall.wall.stage, 'collapsed');
    await save('wall-invalidation.json', wall); await browser.screenshot('wall-collapsed');
    await browser.wait('Math.hypot(window.__NAVIGATION_PROBE__.zombie.x - window.__NAVIGATION_PROBE__.scene.player.x, window.__NAVIGATION_PROBE__.zombie.y - window.__NAVIGATION_PROBE__.scene.player.y) < 45', 'enemy crosses the real collapsed opening', 30000);
    const crossing = await report(); assert.equal(crossing.violations.length, 0);
    await save('wall-crossing.json', crossing); await browser.screenshot('wall-crossed');
    results.push({ id: 'wall-collapse', passed: true, tilesBefore: wall.before.tiles, tilesAfter: wall.after.tiles, distance: crossing.current.distance });

    await prepare(cases[0]);
    await evaluate(() => {
      const p = window.__NAVIGATION_PROBE__, scene = p.scene;
      scene.enemyNavigation.getWaypoint = p.actualNavigation; p.navigationActive = true;
      for (let index = 1; index < 64; index++) scene.spawnZombie('walker', { x: 180 + (index % 16) * 58, y: 620 + Math.floor(index / 16) * 20 });
      const update = scene.updateZombies.bind(scene);
      scene.updateZombies = delta => { const start = performance.now(); update(delta); p.updateSamples.push(performance.now() - start); };
    });
    await sleep(5000);
    const pressure = await evaluate(() => {
      const p = window.__NAVIGATION_PROBE__;
      const values = [...p.updateSamples].sort((a, b) => a - b);
      return { enemies: p.scene.getActiveZombies().length, frames: values.length, p95UpdateMs: values[Math.floor(values.length * 0.95)], maximumUpdateMs: values.at(-1), navigation: p.scene.enemyNavigation.getDiagnostics(), fps: window.__GAME__.loop.actualFps };
    });
    assert.equal(pressure.enemies, 64); assert.ok(pressure.frames > 50);
    assert.equal(pressure.navigation.grids, 1); assert.equal(pressure.navigation.fields, 1);
    await save('pressure-64.json', { ...pressure, scope: 'Five-second local development observation with 64 controlled walkers; not target-device performance certification.' });
    await browser.screenshot('pressure-64');
    results.push({ id: 'shared-navigation-64', passed: true, ...pressure });
  }
  assert.equal(browser.errors.length, 0); assert.equal(browser.failures.length, 0);
  await save('result.json', { passed: true, results, fixtureOnly: true });
} catch (error) {
  process.exitCode = 1; await save('failure.json', { message: error.message, stack: error.stack, results, state: await report().catch(() => null), errors: browser.errors, failedRequests: browser.failures });
  await browser.screenshot('failure').catch(() => {}); console.error(error);
} finally { await session.close(); }
