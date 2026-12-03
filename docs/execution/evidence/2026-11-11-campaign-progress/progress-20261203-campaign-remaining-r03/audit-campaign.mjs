import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const outputDirectory = dirname(fileURLToPath(import.meta.url));
const root = dirname(outputDirectory);
const firstRun = join(root, 'progress-20261202-campaign-start-r01');
const middleRun = join(root, 'progress-20261202-campaign-chain-r01');
const resumedFirstRun = join(root, 'progress-20261203-campaign-remaining-r01');
const resumedSecondRun = join(root, 'progress-20261203-campaign-remaining-r02');
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const expectedLevels = level => Array.from({ length: Math.min(level + 1, 30) }, (_, i) => 'level_' + (i + 1));
const levelSummaries = [];
const checkOnly = process.argv.includes('--check-only');
const through = Number(process.argv.slice(2).find(argument => /^\d+$/.test(argument)) ?? 30);
assert.ok(Number.isInteger(through) && through >= 3 && through <= 30);
const original = json(join(firstRun, 'balance-summary.json'));
assert.deepEqual(original.progress, original.restoredProgress, 'first two levels survive reload');
const initialState = json(join(firstRun, 'initial-state.json'));
check(initialState.state.levelId === 'level_1', 'natural chain begins at level 1');
assert.deepEqual(initialState.state.owned, ['pistol'], 'new campaign starts with the pistol only');
assert.deepEqual(original.progress.levels, expectedLevels(2));
assert.deepEqual(json(join(middleRun, 'baseline-save.json')).levels, original.progress.levels);
const continuity = json(join(resumedFirstRun, 'resume-continuity.json'));
check(continuity.passed && continuity.previousCompletedLevel === 20 && continuity.resumeLevel === 21, 'resume continuity');
let previousWeapons = original.progress.weapons;
for (let level = 1; level <= through; level++) {
  const directory = level <= 2 ? firstRun : level <= 20 ? middleRun : level === 21 ? resumedFirstRun : level <= 26 ? resumedSecondRun : outputDirectory;
  const basename = level <= 2 ? 'progress-20261202-campaign-start-r01-level-' + level : 'level-' + level + '-attempt-1';
  const resultPath = join(directory, basename + '-result.json');
  check(existsSync(resultPath), 'Missing completed result for level ' + level);
  const result = json(resultPath);
  const state = result.final.state;
  const player = level <= 2 ? state : state.player;
  check(result.inputOnly === true, 'real input level ' + level);
  check(level <= 2 ? result.healthOrAmmoOverrides === false : result.overrides === false, 'no overrides level ' + level);
  check(result.outcome === (level <= 2 ? 'level-clear' : 'LevelClearScene'), 'cleared level ' + level);
  check(state.levelId === 'level_' + level && result.final.active.includes('LevelClearScene'), 'result scene level ' + level);
  check(player.health > 0 && result.final.diagnostics.wave.state === 'complete', 'complete waves level ' + level);
  check(result.final.diagnostics.objects.zombies === 0, 'no living enemies level ' + level);
  check(Object.values(state.stats.killsBySource).reduce((sum, count) => sum + count, 0) === state.stats.kills, 'kill ledger level ' + level);
  let loadout;
  let sampleCount = result.samples?.length ?? result.sampleCount;
  if (level >= 3) {
    check(result.errors.length === 0 && result.failures.length === 0, 'browser errors level ' + level);
    assert.deepEqual(result.save.levels, expectedLevels(level), 'only next level unlocked at ' + level);
    check(previousWeapons.every(id => result.save.weapons.includes(id)), 'weapon licenses retained level ' + level);
    previousWeapons = result.save.weapons;
    loadout = json(join(directory, 'level-' + level + '-loadout.json'));
    check(loadout.inputOnly === true, 'loadout real input level ' + level);
    check(loadout.applied.length === loadout.available.limit && loadout.applied[0] === 'pistol', 'slot limit level ' + level);
    check(loadout.applied.every(id => loadout.available.available.includes(id)), 'permitted weapon level ' + level);
    assert.deepEqual([...loadout.applied].sort(), [...loadout.desired].sort());
    assert.deepEqual(loadout.initial.state.player.owned, loadout.applied);
    check(loadout.initial.state.player.weapon === (loadout.desired[1] ?? 'pistol'), 'starter selected level ' + level);
    check(result.freezes.length > 0 && result.freezes.every(freeze => freeze.passed && freeze.before === freeze.after), 'card freeze level ' + level);
    const moments = result.final.scriptedMoments;
    assert.deepEqual([...moments.fired].sort(), [...moments.configured].sort(), 'scripted moments level ' + level);
    const samples = readFileSync(join(directory, basename + '-samples.jsonl'), 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
    check(samples.length === sampleCount, 'sample count level ' + level);
    check(samples.every((sample, index) => index === 0 || sample.state.stats.elapsedMs >= samples[index - 1].state.stats.elapsedMs), 'battle clock level ' + level);
  }
  const screenshot = join(directory, basename + (level <= 2 ? '-level-clear.png' : '-result.png'));
  check(existsSync(screenshot), 'result screenshot level ' + level);
  levelSummaries.push({
    level, outcome: result.outcome, battleSeconds: Number((state.stats.elapsedMs / 1000).toFixed(3)),
    wallSeconds: result.wallSeconds, kills: state.stats.kills, health: player.health,
    waves: state.wave, bossDefeated: state.stats.bossDefeated, loadout: loadout?.applied ?? player.owned,
    cardFreezeChecks: result.freezes?.length ?? null, samples: sampleCount,
    finiteWeaponsUnavailableMs: state.stats.finiteWeaponsUnavailableMs,
    scriptedMoments: result.final.scriptedMoments?.fired ?? [],
    resultSha256: createHash('sha256').update(readFileSync(resultPath)).digest('hex'),
    source: relative(process.cwd(), resultPath).replaceAll('\\', '/'),
    resultScreenshot: relative(process.cwd(), screenshot).replaceAll('\\', '/')
  });
}
if (through < 30) {
  const report = { at: new Date().toISOString(), completedSubsetPassed: true, fullNaturalChain: false, through, levels: levelSummaries, note: 'Intermediate audit only; final reload and session closure remain pending.' };
  if (!checkOnly) writeFileSync(join(outputDirectory, 'progress-audit-through' + through + '.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ completedSubsetPassed: true, through, fullNaturalChain: false }));
  process.exit(0);
}
const progress = json(join(outputDirectory, 'campaign-progress.json'));
check(progress.reloadPassed === true, 'reload completed');
assert.deepEqual(progress.progress, progress.restored);
assert.deepEqual(progress.restored.levels, expectedLevels(30));
for (const level of levelSummaries) {
  const record = progress.restored.records['level_' + level.level];
  check(record?.clears >= 1, 'persisted clear record level ' + level.level);
  check(record.bestTimeMs <= level.battleSeconds * 1000 + 2, 'persisted time level ' + level.level);
}
const session = json(join(outputDirectory, 'session.json'));
const summary = json(join(outputDirectory, 'summary.json'));
const events = json(join(outputDirectory, 'browser-events.json'));
check(session.browserClosed && session.devServerClosed && session.errors.length === 0, 'session cleanup');
check(summary.results.length === 4 && summary.results.every(result => result.outcome === 'LevelClearScene'), 'final four completed results');
check(summary.errors.length === 0 && summary.failedRequests.length === 0 && events.errors.length === 0 && events.failedRequests.length === 0, 'browser events');
assert.deepEqual(session.testing, { flags: { unlockAllWeapons: false, enhancementDropChance: null, monsterArtReviewWave: false }, developerCheat: false });
const initialSession = json(join(firstRun, 'session.json'));
const initialEvents = json(join(firstRun, 'browser-events.json'));
check(initialSession.browserClosed && initialSession.devServerClosed && initialSession.errors.length === 0, 'original natural-save session cleanup');
check(initialEvents.errors.length === 0 && initialEvents.failedRequests.length === 0, 'original browser events');
assert.deepEqual(initialSession.testing, session.testing);

check(session.profile === initialSession.profile && new URL(session.url).origin === new URL(initialSession.url).origin, 'same natural profile and origin');
const productHashes = Object.entries(session.sourceHashes).filter(([path]) => path.startsWith('src/')).map(([path, hash]) => {
  const current = createHash('sha256').update(readFileSync(path)).digest('hex');
  check(hash === current && initialSession.sourceHashes[path] === current, 'source hash ' + path);
  return { path, hash };
});

const previousSessions = [];
for (const [directory, expectedClears, expectedOutcome, nextDirectory] of [
  [resumedFirstRun, 1, 'unexpected-menu-pause', resumedSecondRun],
  [resumedSecondRun, 5, 'wall-timeout', outputDirectory],
]) {
  const previousSession = json(join(directory, 'session.json'));
  const previousSummary = json(join(directory, 'summary.json'));
  const previousProgress = json(join(directory, 'campaign-progress.json'));
  const baseline = json(join(nextDirectory, 'baseline-save.json'));
  check(previousSession.browserClosed && previousSession.devServerClosed && previousSession.errors.length === 0, 'earlier session cleanup');
  check(previousSummary.errors.length === 0 && previousSummary.failedRequests.length === 0, 'earlier browser errors');
  check(previousSummary.results.filter(result => result.outcome === 'LevelClearScene').length === expectedClears && previousSummary.results.at(-1).outcome === expectedOutcome, 'preserve earlier nonpassing result');
  check(previousProgress.reloadPassed, 'earlier reload');
  assert.deepEqual(previousProgress.progress, previousProgress.restored);
  assert.deepEqual(baseline.levels, previousProgress.restored.levels);
  assert.deepEqual(baseline.weapons, previousProgress.restored.weapons);
  check(previousSession.profile === session.profile && new URL(previousSession.url).origin === new URL(session.url).origin, 'all resumed sessions share profile and origin');
  assert.deepEqual(previousSession.testing, session.testing);
  for (const {path, hash} of productHashes) check(previousSession.sourceHashes[path] === hash, 'unchanged product throughout Dec 3: ' + path);
  previousSessions.push({runId: previousSession.runId, completedLevels: expectedClears, preservedOutcome: expectedOutcome, reloadPassed: true, browserClosed: true, devServerClosed: true});
}

const screenshotReviews = [];
for (const directory of [resumedFirstRun, resumedSecondRun, outputDirectory]) {
  const reviewFile = join(directory, 'visual-review.jsonl');
  check(existsSync(reviewFile), 'screenshot review file exists');
  for (const line of readFileSync(reviewFile, 'utf8').trim().split(String.fromCharCode(10))) {
    const review = JSON.parse(line);
    screenshotReviews.push({ ...review, path: relative(process.cwd(), join(directory, review.file)).replaceAll(String.fromCharCode(92), '/') });
  }
}
for (const level of levelSummaries.filter(result => result.level >= 21)) {
  const review = screenshotReviews.find(entry => entry.path === level.resultScreenshot);
  check(review?.passed === true, 'debrief screenshot inspected for level ' + level.level);
  check(review.sha256 === createHash('sha256').update(readFileSync(level.resultScreenshot)).digest('hex'), 'reviewed debrief hash for level ' + level.level);
}
const report = {
  screenshotReviews,
  previousSessions,
  at: new Date().toISOString(), passed: true, scope: 'Natural campaign chain 1-30 across five batches; Dec 3 covers 21-30, with level 22 navigation stall and level 27 timeout retained.',
  inputOnly: true, stateOverrides: false, fullNaturalChain: true, reloadPassed: true,
  previousInterruptedLevel21Preserved: true, priorStandaloneLevel30FailurePreserved: true, firstAttemptLevel22StallPreserved: true, firstAttemptLevel27TimeoutPreserved: true,
  humanGameplayAcceptance: false, targetDevicePerformanceAcceptance: false,
  browserVersion: session.browserVersion, gpu: session.gpu, testing: session.testing,
  sourceHashes: productHashes, browserErrors: events.errors.length, failedRequests: events.failedRequests.length,
  browserClosed: session.browserClosed, devServerClosed: session.devServerClosed,
  levels: levelSummaries, remainingBatch: levelSummaries.filter(result => result.level >= 21),
  totalBattleSeconds: Number(levelSummaries.reduce((sum, result) => sum + result.battleSeconds, 0).toFixed(3)),
  finalProgress: progress.restored,
  limitations: ['Earlier 3-20 batch ended externally during level 21; its per-level completed results remain valid, but it has no closure metadata.', 'No human balance, audio, visual quality or target-device performance signoff is implied.', 'Screenshots require a separate visual review record.']
};
if (!checkOnly) writeFileSync(join(outputDirectory, 'campaign-chain-audit.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ passed: report.passed, completedLevels: levelSummaries.length, remainingCompleted: report.remainingBatch.length, reloadPassed: report.reloadPassed, browserErrors: report.browserErrors, failedRequests: report.failedRequests, browserClosed: report.browserClosed, devServerClosed: report.devServerClosed }));
