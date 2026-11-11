import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'campaign-hud-r01', Number(process.argv[3] ?? 9532), {
  evidenceRoot: 'docs/execution/evidence/2026-11-11-campaign-progress',
});
const { browser, save } = session;
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const results = [];

try {
  await save('scope.json', { fixtureOnly: true, scope: '真实菜单首关HUD；仅前置合法许可与第15关合法四枪编队后重启战局。停止刷怪专门检查HUD，不代表自然通关。', expected: '首关1/1、五个未开放槽；第15关4/4、两个未开放槽。' });
  await browser.clickText('MainMenuScene', '进入战前整备');
  await browser.wait("window.__GAME__.scene.isActive('PreparationScene')", 'preparation');
  await browser.tap('Enter');
  await browser.wait("window.__GAME__.scene.isActive('GameScene')", 'game');
  for (const level of [1, 15]) {
    if (level === 15) {
      await evaluate(async () => {
        const { SaveManager } = await import('/src/systems/SaveManager.ts');
        for (let level = 1; level < 15; level++) SaveManager.recordCampaignProgress(`level_${level}`, { cleared: true });
        SaveManager.setCampaignLoadout('level_15', ['pistol', 'rifle', 'ak47', 'barrett']);
        await SaveManager.flush();
        const scene = window.__GAME__.scene.getScene('GameScene');
        window.__PREVIOUS_HUD_STATE__ = scene.getState();
        scene.scene.restart({ mode: 'level', levelId: 'level_15', starterWeaponId: 'rifle' });
      });
      await browser.wait("window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.getScene('GameScene').getState() !== window.__PREVIOUS_HUD_STATE__ && window.__GAME__.scene.getScene('GameScene').getState().levelId === 'level_15'", 'level 15 restart');
    }
    await evaluate(() => { window.__GAME__.scene.getScene('GameScene').waveManager.state = 'complete'; });
    await sleep(500);
    const texts = await browser.texts('HUDScene');
    const label = texts.find(entry => entry.text.startsWith('出战武器'))?.text;
    const locked = texts.filter(entry => entry.text === '未开放').length;
    const explanations = texts.filter(entry => entry.text === '后续章节解锁').length;
    assert.equal(label, `出战武器  ${level === 1 ? '1/1' : '4/4'}`);
    assert.equal(locked, level === 1 ? 5 : 2);
    assert.equal(explanations, locked);
    const state = await evaluate(() => {
      const state = window.__GAME__.scene.getScene('GameScene').getState();
      return { levelId: state.levelId, owned: state.player.ownedWeapons, starter: state.player.currentWeaponId };
    });
    results.push({ level, label, locked, explanations, state });
    await browser.screenshot(`level-${level}-hud`);
  }
  assert.equal(browser.errors.length, 0);
  assert.equal(browser.failures.length, 0);
  await save('hud-summary.json', { fixtureOnly: true, results, browserErrors: browser.errors.length, failedRequests: browser.failures.length });
  console.log(JSON.stringify({ passed: true, results }));
} catch (error) {
  process.exitCode = 1;
  await save('hud-failure.json', { message: error.message, stack: error.stack, results });
  await browser.screenshot('hud-failure').catch(() => {});
  console.error(error);
} finally { await session.close(); }
