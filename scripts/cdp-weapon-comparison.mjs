import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'weapon-comparison-r01', Number(process.argv[3] ?? 9723), {
  evidenceRoot: 'docs/execution/evidence/2026-12-03-campaign-navigation',
});
const { browser, save } = session;
const evaluate = (callback, value = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(value)})`);
const results = [];
try {
  await save('scope.json', { fixtureOnly: true, naturalCampaign: false, purpose: 'Compare M4A1, AA-12 and TESLA using actual projectiles, collision and enhancement rules.', controls: ['Isolated profile with prior campaign licenses and six slots.', 'Level 30 restarted per case; natural waves, scripts and drops disabled.', 'Obstacles removed only from this controlled arena, actual collision groups kept.', 'Stationary enemies use pose lock: no movement or attacks; a 5824 HP matriarch is a damage target, not a complete boss encounter.', 'Same 600 reserve per ammo category; starting magazine filled once. No replenishment during firing.', 'No skill input; base or the three real enhancements of the selected weapon.', 'Real pointer firing and R reload. Stop after 75s for boss, 30s for crowds; timeout is retained, not retried.', 'One sample per case with normal random spread/headshots; no statistical significance claim.'], distances: { boss: 200, crowd: '150-300px depending on formation' } });
  await evaluate(() => {
    const { SaveManager } = window.__ACCEPTANCE__;
    for (let level = 1; level < 30; level++) SaveManager.recordCampaignProgress(`level_${level}`, { cleared: true });
    SaveManager.setCampaignLoadout('level_30', ['pistol', 'rifle', 'aa12', 'tesla', 'ak47', 'gatling']);
  });
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation'); await browser.tap('Enter');
  await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'game');
  for (const weaponId of ['rifle', 'aa12', 'tesla']) for (const enhanced of [false, true]) for (const formation of ['column', 'spread', 'boss']) {
    const label = `${weaponId}-${enhanced ? 'enhanced' : 'base'}-${formation}`;
    await browser.release();
    await evaluate(weaponId => { const scene = window.__GAME__.scene.getScene('GameScene'); window.__COMPARISON_OLD__ = scene.getState(); scene.scene.restart({ mode: 'level', levelId: 'level_30', starterWeaponId: weaponId }); }, weaponId);
    await browser.wait("window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.getScene('GameScene').getState() !== window.__COMPARISON_OLD__", 'new comparison arena');
    const initial = await evaluate(({ weaponId, enhanced, formation }) => {
      const scene = window.__GAME__.scene.getScene('GameScene'), meta = window.__ACCEPTANCE__, state = scene.getState();
      scene.waveManager.state = 'complete'; scene.scriptedMoments.update = () => {}; scene.scriptedMoments.notifyFirstKill = () => {};
      scene.spawnDrops = () => {};
      scene.getActiveZombies().forEach(zombie => zombie.despawn()); scene.props.forEach(prop => prop.despawn());
      for (const body of scene.physics.world.staticBodies.entries) body.enable = false;
      scene.obstacleTiles.length = 0; scene.enemyNavigation.setObstacles([]);
      scene.player.teleportTo(500, 360);
      state.player.activeEnhancements = new Set(enhanced ? Object.values(meta.ENHANCEMENTS).filter(card => card.weaponId === weaponId).map(card => card.id) : []);
      const weapon = meta.EnhancementManager.resolveWeaponDef(weaponId, state.player.activeEnhancements);
      state.player.ammoInMag[weaponId] = weapon.magazineSize;
      for (const type of Object.keys(state.player.ammoReserve)) state.player.ammoReserve[type] = 600;
      const points = formation === 'boss' ? [{ x: 700, y: 360 }] : Array.from({ length: 8 }, (_, i) => formation === 'column'
        ? { x: 650 + i * 20, y: 360 }
        : { x: 690 + (i % 2) * 60, y: 285 + Math.floor(i / 2) * 50 });
      const targets = points.map(point => { const zombie = scene.spawnZombie(formation === 'boss' ? 'matriarch_boss' : 'bloodied', point, formation === 'boss' ? { healthMultiplier: 1.4, damageMultiplier: 1.1 } : undefined); zombie.applyPoseLock('left'); return zombie; });
      const probe = window.__WEAPON_COMPARISON__ = { scene, targets, started: null, killedAt: null, shotsStartedAt: null };
      scene.events.on('postupdate', () => { if (probe.started !== null && probe.killedAt === null && targets.every(target => !target.isCombatActive())) probe.killedAt = state.stats.elapsedMs; });
      return { weaponId, enhanced, formation, magazine: weapon.magazineSize, reserve: 600, targetHealth: targets.map(z => z.health), weapon, modifiers: [...state.player.activeEnhancements] };
    }, { weaponId, enhanced, formation });
    await browser.screenshot(`${label}-before`);
    await evaluate(() => { const p = window.__WEAPON_COMPARISON__; p.started = p.scene.getState().stats.elapsedMs; });
    const deadline = Date.now() + (formation === 'boss' ? 75000 : 30000); let final;
    do {
      final = await evaluate(() => { const p = window.__WEAPON_COMPARISON__, state = p.scene.getState(); return { started: p.started, now: state.stats.elapsedMs, killedAt: p.killedAt, remaining: p.targets.filter(t => t.isCombatActive()).map(t => ({ x: t.x, y: t.y, hp: t.health })), magazine: state.player.ammoInMag[state.player.currentWeaponId], reserve: { ...state.player.ammoReserve }, weapon: state.player.currentWeaponId, reloading: p.scene.isWeaponReloading(), hp: state.player.health }; });
      if (final.remaining.length === 0) break;
      assert.equal(final.weapon, weaponId);
      if (final.magazine === 0 && !final.reloading) await browser.tap('KeyR');
      const target = final.remaining[0]; await browser.move('GameScene', target.x, target.y); if (!browser.firing) await browser.fire(true);
      await sleep(50);
    } while (Date.now() < deadline);
    await browser.release();
    const result = { label, initial, final, outcome: final.remaining.length === 0 ? 'cleared' : 'timeout', elapsedSeconds: ((final.killedAt ?? final.now) - final.started) / 1000, fixtureOnly: true };
    await save(`${label}.json`, result); await browser.screenshot(`${label}-after`); results.push(result);
    browser.log('weapon-comparison', { label, outcome: result.outcome, seconds: result.elapsedSeconds, remaining: final.remaining.length });
  }
  assert.equal(browser.errors.length, 0); assert.equal(browser.failures.length, 0);
  await save('comparison.json', { completed: true, fixtureOnly: true, results, errors: browser.errors, failedRequests: browser.failures });
} catch (error) {
  process.exitCode = 1; await save('failure.json', { message: error.message, stack: error.stack, results, errors: browser.errors, failedRequests: browser.failures }); await browser.screenshot('failure').catch(() => {}); console.error(error);
} finally { await session.close(); }
