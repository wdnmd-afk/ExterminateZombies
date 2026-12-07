import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const runId = process.argv[2];
const port = Number(process.argv[3]);
const start = Number(process.argv[4]);
const end = Number(process.argv[5] ?? start);
assert.ok(/^[a-z0-9-]+$/.test(runId));
assert.ok(Number.isInteger(port) && port > 1024 && port < 64000);
assert.ok(Number.isInteger(start) && Number.isInteger(end) && start >= 1 && start <= end && end <= 30);
const evidenceRoot = process.env.EZ_EVIDENCE_ROOT ?? 'docs/execution/evidence/2026-12-03-campaign-navigation';
const seedId = `${runId}-seed`;
const seed = await startAcceptanceSession(seedId, port, { evidenceRoot });
try {
  await seed.save('scope.json', { fixtureOnly: true, scope: `New isolated profile with prior level 1-${start - 1} completion records and earned licenses only. Subsequent ${start}-${end} combat uses normal menus and input. This is not a natural 1-30 unlock chain.`, overrides: ['Prior level progress only'], healthAmmoEnemyOverrides: false });
  await seed.browser.evaluate(`(async () => { const { SaveManager, SAVE_KEYS } = window.__ACCEPTANCE__; for (let level = 1; level < ${start}; level++) SaveManager.recordCampaignProgress('level_' + level, { cleared: true }); SaveManager.save(SAVE_KEYS.lastCampaignLevel, 'level_${start}'); await SaveManager.flush(); })()`);
} finally { await seed.close(); }
const directory = resolve(evidenceRoot, runId);
const exitCode = await new Promise((accept, reject) => {
  const child = spawn(process.execPath, ['scripts/cdp-scene-acceptance.mjs', 'campaign', runId, String(port), String(end), String(start), seedId], {
    windowsHide: true, stdio: 'inherit', env: { ...process.env, EZ_EVIDENCE_ROOT: evidenceRoot, EZ_ACCEPTANCE_TACTICAL: '1' },
  });
  child.once('error', reject); child.once('close', accept);
});
if (exitCode !== 0) process.exitCode = exitCode ?? 1;
else {
  const summary = JSON.parse(readFileSync(join(directory, 'summary.json'), 'utf8'));
  const passed = summary.results.length === end - start + 1 && summary.results.every(result => result.outcome === 'LevelClearScene');
  writeFileSync(join(directory, 'trial-summary.json'), JSON.stringify({ passed, controlledProgressFixture: true, naturalUnlockChain: false, start, end, seedId, healthAmmoEnemyOverrides: false, results: summary.results }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ trial: runId, passed, start, end, results: summary.results }));
}
