import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function matchesOwnedWeaponReward(node, event) {
  return event.type === 'pickup' && event.levelId === node.levelId && event.waveIndex === node.stage
    && typeof event.payload?.title === 'string'
    && event.payload.title.split('\n')[0] === `阶段补给 · ${node.name}`;
}

function main() {
  const [output, ...directories] = process.argv.slice(2);
  assert.ok(output && directories.length > 0, 'Usage: node scripts/audit-weapon-reward-followup.mjs <new-report.json> <natural-run-directory>...');
  assert.equal(existsSync(output), false, 'Preserve existing evidence; choose a new report');
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  const baselinePath = 'docs/execution/evidence/2026-10-29-weapon-rewards/weapon-reward-audit-r02/nodes.json';
  const baseline = read(baselinePath);
  assert.equal(baseline.length, 18);
  const previous = baseline.filter(node => node.verdict.startsWith('delivered'));
  const gaps = baseline.filter(node => node.verdict === 'evidence-gap');
  const runs = directories.map(directory => {
    const sessionPath = join(directory, 'session.json');
    const session = read(sessionPath);
    assert.equal(session.testing.developerCheat, false);
    assert.equal(session.testing.flags.unlockAllWeapons, false);
    assert.equal(session.testing.flags.enhancementDropChance, null);
    const streamPath = join(directory, 'pickup-events.jsonl');
    const events = readFileSync(streamPath, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
    const preparationPath = join(directory, existsSync(join(directory, 'initial-save-after-selection.json')) ? 'initial-save-after-selection.json' : 'baseline-save.json');
    const preparation = read(preparationPath);
    const records = readdirSync(directory).filter(name => /^level-\d+-attempt-\d+-result\.json$/.test(name)).map(name => {
      const path = join(directory, name);
      const record = read(path);
      assert.equal(record.inputOnly, true);
      assert.equal(record.overrides, false);
      assert.deepEqual(record.errors, []);
      assert.deepEqual(record.failures, []);
      return { path, record, sha256: hash(path) };
    });
    return { directory, events, preparation, records, hashes: { [sessionPath]: hash(sessionPath), [streamPath]: hash(streamPath), [preparationPath]: hash(preparationPath) } };
  });
  const resolved = gaps.map(node => {
    for (const run of runs) {
      if (!run.preparation.loadout.includes(node.weaponId)) continue;
      const event = run.events.find(event => matchesOwnedWeaponReward(node, event));
      const result = run.records.find(entry => entry.record.final.state.levelId === node.levelId && entry.record.outcome === 'LevelClearScene');
      if (!event || !result) continue;
      return { levelId: node.levelId, stage: node.stage, weaponId: node.weaponId, name: node.name, verdict: 'delivered-natural-owned', event, result: result.path, resultSha256: result.sha256, inputOnly: true, overrides: false, alreadyInPreparationLoadout: true, sourceHashes: run.hashes };
    }
    return { levelId: node.levelId, stage: node.stage, weaponId: node.weaponId, verdict: 'evidence-gap' };
  });
  const remaining = resolved.filter(node => node.verdict === 'evidence-gap');
  const report = {
    passed: remaining.length === 0,
    totalNodes: baseline.length,
    previouslyDelivered: previous.length,
    newlyDelivered: resolved.length - remaining.length,
    delivered: previous.length + resolved.length - remaining.length,
    evidenceGap: remaining,
    baseline: { path: baselinePath, sha256: hash(baselinePath) },
    nodes: resolved,
    auditorSha256: hash(fileURLToPath(import.meta.url)),
    scope: '保留历史14节点结论；仅补4个原证据缺口。要求自然通关、合法开局已持有、关卡/阶段精确匹配、实际裸武器名提示；不以许可存量冒充编队持有，不以整批其他关提示替代目标节点。',
    limits: '不评价备弹量、奖励时机或难度，不把本次1—4关复验称作新的1—30自然链。',
  };
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ passed: report.passed, delivered: report.delivered, totalNodes: report.totalNodes, remaining: remaining.length }));
  if (!report.passed) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
