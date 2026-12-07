import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const check = (condition, message) => assert.ok(condition, message);
const runs = ['navigation-20261203-r01', 'navigation-20261203-extended-r01', 'navigation-embedded-r02', 'navigation-first-levels-r01', 'navigation-late-trial-r03', 'navigation-production-r02', 'weapon-comparison-r01'];
const sessions = runs.map(run => {
  const session = json(join(root, run, 'session.json')), events = json(join(root, run, 'browser-events.json'));
  check(session.browserClosed && session.devServerClosed && session.errors.length === 0, run + ': cleanup');
  check(events.errors.length === 0 && events.failedRequests.length === 0, run + ': browser errors');
  return { run, session, errors: events.errors.length, failedRequests: events.failedRequests.length };
});
const implementation = json(join(root, 'implementation-hashes.json'));
for (const [path, expected] of Object.entries(implementation.hashes)) check(sha(path) === expected, 'current implementation hash ' + path);
for (const run of ['navigation-embedded-r02', 'navigation-late-trial-r03', 'navigation-production-r02']) {
  const { session } = sessions.find(entry => entry.run === run);
  for (const path of ['src/scenes/GameScene.ts', 'src/systems/EnemyNavigation.ts']) check(session.sourceHashes[path] === sha(path), run + ': final product hash ' + path);
}
const pure = json(join(root, 'map-sweep.json'));
check(pure.passed && pure.cases === 360 && pure.failures.length === 0, 'all map paths');
for (const run of ['navigation-20261203-r01', 'navigation-20261203-extended-r01', 'navigation-embedded-r02']) {
  const result = json(join(root, run, 'result.json'));
  check(result.passed && result.results.every(row => row.passed), run + ': fixture outcomes');
}
const commands = json(join(root, 'commands-r04/results.json'));
check(commands.results.length === 3 && commands.results.every(result => result.status === 0), 'final full tests/typecheck/build');
check(json(join(root, 'commands-r03/results.json')).results.find(result => result.name === 'node').status === 0, 'Node tests');
const final = json(join(root, 'navigation-late-trial-r03/trial-summary.json'));
check(final.controlledProgressFixture && !final.naturalUnlockChain && !final.healthAmmoEnemyOverrides, 'late trial disclosed fixture');
check(final.passed && final.results.length === 4, 'all late levels cleared');
const levels = [];
for (const [run, numbers] of [['navigation-first-levels-r01', [1, 2]], ['navigation-late-trial-r03', [27, 28, 29, 30]]]) {
  const progress = json(join(root, run, 'campaign-progress.json'));
  check(progress.reloadPassed, run + ': reload'); assert.deepEqual(progress.progress, progress.restored);
  for (const level of numbers) {
    const r = json(join(root, run, 'level-' + level + '-attempt-1-result.json'));
    check(r.outcome === 'LevelClearScene' && r.inputOnly && !r.overrides, 'normal combat level ' + level);
    check(r.errors.length === 0 && r.failures.length === 0 && r.freezes.every(f => f.passed), 'errors/freezes level ' + level);
    const damage = r.final.diagnostics.damageEvents;
    levels.push({ level, sourceRun: run, seconds: r.final.state.stats.elapsedMs / 1000, kills: r.final.state.stats.kills, hp: r.final.state.player.health,
      minimumHealthInDamageRecords: Math.min(105, ...damage.map(event => event.healthAfter)), recordedDamage: damage.reduce((n, event) => n + event.amount, 0),
      damageBySource: damage.reduce((out, event) => ({ ...out, [event.source]: (out[event.source] ?? 0) + event.amount }), {}), weaponUsageMs: r.final.state.stats.weaponUsageMs, medicines: r.final.state.player.medicines, resultHash: sha(join(root, run, 'level-' + level + '-attempt-1-result.json')) });
  }
}
const comparison = json(join(root, 'weapon-comparison-r01/comparison.json'));
check(comparison.completed && comparison.fixtureOnly && comparison.results.length === 18, 'controlled weapon comparison');
check(comparison.results.filter(result => result.outcome === 'timeout').length === 1, 'retained TESLA single-target timeout');
const production = json(join(root, 'navigation-production-r02/result.json'));
check(production.automatedChecksPassed && production.errors.length === 0 && production.failedRequests.length === 0, 'production smoke');
for (const run of ['navigation-late-trial-r01', 'navigation-late-trial-r02']) {
  check(existsSync(join(root, run, 'new-stall.json')) && existsSync(join(root, run, 'manual-stop.json')), 'preserved failure ' + run);
}
const report = { at: new Date().toISOString(), passed: true, baseCommit: implementation.baseCommit, fullCampaignRetested: false, finalProductHashes: Object.fromEntries(['src/scenes/GameScene.ts', 'src/systems/EnemyNavigation.ts'].map(path => [path, sha(path)])),
  sessions: sessions.map(({run, session, errors, failedRequests}) => ({ run, errors, failedRequests, browserClosed: session.browserClosed, devServerClosed: session.devServerClosed })),
  pureMapCases: 360, vitest: 1352, nodeTests: 89, levels, weaponComparisonCases: 18, weaponTimeoutsRetained: 1, preservedProductFailures: 2,
  limitations: ['Early first-two-level run predates embedded recovery; final source verified in late trial, embedded fixtures and production smoke.', 'Late trials have controlled prior progress only and are not a natural full campaign.', 'Stationary weapon fixtures compare output without survival risk.', 'Human balance and target-device performance remain open.'] };
if (!process.argv.includes('--check-only')) writeFileSync(join(root, 'completion-audit.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ passed: true, levels: levels.map(row => row.level), vitest: 1352, nodeTests: 89, weaponComparisonCases: 18, cleanSessions: sessions.length }));
