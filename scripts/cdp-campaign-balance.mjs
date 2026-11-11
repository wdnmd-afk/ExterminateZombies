import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const runId = process.argv[2] ?? 'campaign-natural-r01';
const levelNumber = Number(process.argv[4] ?? 1);
const maxSeconds = Number(process.argv[5] ?? 240);
const session = await startAcceptanceSession(runId, Number(process.argv[3] ?? 9512), { evidenceRoot: 'docs/execution/evidence/2026-11-11-campaign-progress' });
const { browser, save } = session;
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const results = [];

async function play(level) {
  const label = `${runId}-level-${level}`;
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/cdp-campaign-play.mjs', label, String(maxSeconds)], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, EZ_RECORD_INPUTS: join(session.directory, 'combat-inputs.jsonl') },
    });
    child.stdout.on('data', output => appendFileSync(join(session.directory, 'combat.log'), output));
    child.stderr.on('data', output => appendFileSync(join(session.directory, 'combat-errors.log'), output));
    child.on('error', reject);
    child.on('close', resolve);
  });
  assert.equal(exitCode, 0, 'combat driver finished without errors');
  const result = JSON.parse(readFileSync(join(session.directory, `${label}-result.json`), 'utf8'));
  results.push(result);
  return result;
}

try {
  await save('scope.json', {
    levelNumber, maxSeconds,
    scope: levelNumber === 1 ? '全新存档真实菜单、首关手枪自然对局；通关才进入第二关并选择刚解锁的MP5。' : `仅前置开放第1至${levelNumber - 1}关及对应合法许可、设置本关合法编队；战斗中无血量、敌人或弹药注入，不代表自然解锁前置关卡。`,
    assertions: ['实际初始武器遵守本关范围', '战斗只用真实键鼠', '记录失败与时间上限', '数据库提交后刷新仍保留最新进度'],
  });
  if (levelNumber > 1) {
    await evaluate(async level => {
      const { SaveManager, SAVE_KEYS } = await import('/src/systems/SaveManager.ts');
      for (let prior = 1; prior < level; prior += 1) SaveManager.recordCampaignProgress(`level_${prior}`, { cleared: true });
      SaveManager.setCampaignLoadout(`level_${level}`, ['pistol', 'rifle', 'ak47', 'barrett', 'tesla', 'rpg']);
      SaveManager.setPreferredStarterWeapon('rifle');
      SaveManager.save(SAVE_KEYS.lastCampaignLevel, `level_${level}`);
      await SaveManager.flush();
    }, levelNumber);
    const timeOrigin = await browser.evaluate('performance.timeOrigin');
    await browser.send('Page.reload');
    await browser.wait(`performance.timeOrigin !== ${timeOrigin} && window.__GAME__?.scene.isActive('MainMenuScene')`, 'fixture reload', 60000);
    await sleep(800);
  }
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation');
  await sleep(450);
  await browser.screenshot('preparation');
  await browser.tap('Enter');
  await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'game');
  const initial = await browser.snapshot();
  if (levelNumber === 1) assert.deepEqual(initial.state.owned, ['pistol']);
  await save('initial-state.json', initial);
  const first = await play(levelNumber);
  if (levelNumber === 1 && first.outcome === 'level-clear') {
    const weapons = await evaluate(async () => {
      const { SaveManager } = await import('/src/systems/SaveManager.ts');
      await SaveManager.flush();
      return SaveManager.getUnlockedWeapons();
    });
    assert.deepEqual(weapons, ['pistol', 'smg']);
    await browser.clickText('LevelClearScene', '下一关整备');
    await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'next preparation');
    await sleep(400);
    await browser.tap('ArrowRight');
    await browser.tap('Enter');
    await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'next game');
    const next = await browser.snapshot();
    assert.deepEqual(next.state.owned, ['pistol', 'smg']);
    assert.equal(next.state.weapon, 'smg');
    await play(2);
  }
  const progress = await evaluate(async () => {
    const { SaveManager, SAVE_KEYS } = await import('/src/systems/SaveManager.ts');
    await SaveManager.flush();
    return { levels: SaveManager.load(SAVE_KEYS.unlockedLevels, []), weapons: SaveManager.getUnlockedWeapons(), records: SaveManager.load(SAVE_KEYS.campaignRecords, {}) };
  });
  const completedOrigin = await browser.evaluate('performance.timeOrigin');
  await browser.send('Page.reload');
  await browser.wait(`performance.timeOrigin !== ${completedOrigin} && window.__GAME__?.scene.isActive('MainMenuScene')`, 'completed progress reload', 60000);
  const restoredProgress = await evaluate(async () => {
    const { SaveManager, SAVE_KEYS } = await import('/src/systems/SaveManager.ts');
    return { levels: SaveManager.load(SAVE_KEYS.unlockedLevels, []), weapons: SaveManager.getUnlockedWeapons(), records: SaveManager.load(SAVE_KEYS.campaignRecords, {}) };
  });
  assert.deepEqual(restoredProgress, progress, 'latest combat progress survives a real page reload');
  assert.equal(browser.errors.length, 0);
  await save('balance-summary.json', { results: results.map(result => ({ outcome: result.outcome, wallSeconds: result.wallSeconds, final: result.final, samples: result.samples })), progress, restoredProgress });
  console.log(JSON.stringify({ runs: results.map(result => ({ outcome: result.outcome, seconds: result.wallSeconds, level: result.samples[0]?.state.levelId })), progress, browserErrors: browser.errors.length }));
} catch (error) {
  process.exitCode = 1;
  await save('balance-failure.json', { message: error.message, stack: error.stack, results });
  await browser.screenshot('balance-failure').catch(() => {});
  console.error(error);
} finally { await session.close(); }
