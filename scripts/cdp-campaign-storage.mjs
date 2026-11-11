import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const session = await startAcceptanceSession(process.argv[2] ?? 'campaign-storage-r01', Number(process.argv[3] ?? 9511), { evidenceRoot: 'docs/execution/evidence/2026-11-11-campaign-progress' });
const { browser, save } = session;
const evaluate = (callback, argument = null) => browser.evaluate(`(${callback.toString()})(${JSON.stringify(argument)})`);
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);
const results = {};

async function reload() {
  const origin = await browser.evaluate('performance.timeOrigin');
  await browser.send('Page.reload');
  await browser.wait(`performance.timeOrigin !== ${origin} && window.__GAME__?.scene.isActive('MainMenuScene')`, 'database and new page ready', 60000);
  await sleep(750);
}

const read = () => evaluate(async () => {
  const { SaveManager, SAVE_KEYS } = await import('/src/systems/SaveManager.ts');
  await SaveManager.flush();
  return {
    storage: SaveManager.getStorageStatus(), weapons: SaveManager.getUnlockedWeapons(),
    levels: SaveManager.load(SAVE_KEYS.unlockedLevels, []),
    records: SaveManager.load(SAVE_KEYS.campaignRecords, {}),
    loadouts: SaveManager.load(SAVE_KEYS.campaignLoadouts, {}),
    last: SaveManager.load(SAVE_KEYS.lastCampaignLevel, 'level_1'),
    audio: SaveManager.load(SAVE_KEYS.audioSettings, {}),
  };
});

const readDatabase = () => evaluate(async () => {
  const { SAVE_DATABASE_NAME, SAVE_DATABASE_STORE } = await import('/src/systems/BrowserSaveDatabase.ts');
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(SAVE_DATABASE_NAME, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(SAVE_DATABASE_STORE, 'readonly');
      const request = transaction.objectStore(SAVE_DATABASE_STORE).getAll();
      transaction.oncomplete = () => resolve(Object.fromEntries(request.result.filter(entry => entry.value !== null).map(entry => [entry.key, JSON.parse(entry.value)])));
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { database.close(); }
});

try {
  await save('scope.json', {
    scope: '独立浏览器数据库迁移与关卡军械门禁。真实菜单开局和锁定武器点击；受控设置结算数据，验证持久化，不代表自然通关。',
    controlled: ['通过真实结算入口保存一次受控成绩', '仅清除隔离测试站点的localStorage以验证数据库恢复', '仅删除隔离站点数据库后构造v7旧存档', '临时阻止该测试页访问IndexedDB以验证备用路径', '调用重置接口并刷新验证两种存储一致'],
    expected: '首次整备不发六枪；第一关只有手枪；通关才发许可；数据库保存成绩、关卡和配装；旧数据不丢失，失败启动能恢复，重置不复活旧进度。',
  });
  const fresh = await read();
  assert.equal(fresh.storage, 'indexeddb');
  assert.deepEqual(fresh.weapons, ['pistol']);
  assert.deepEqual(fresh.levels, ['level_1']);
  await browser.clickText('MainMenuScene', '进入战前整备');
  await waitScene('PreparationScene');
  await sleep(550);
  const preparation = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('PreparationScene');
    return { loadout: scene.loadoutWeaponIds, allowed: [...scene.unlockedWeaponIds], editorOpen: scene.loadoutEditorOpen };
  });
  assert.deepEqual(preparation.loadout, ['pistol']);
  assert.deepEqual(preparation.allowed, ['pistol']);
  assert.equal(preparation.editorOpen, false);
  await browser.screenshot('fresh-preparation');
  await browser.clickText('PreparationScene', '编辑武器库');
  await sleep(250);
  const locked = await evaluate(() => {
    const scene = window.__GAME__.scene.getScene('PreparationScene');
    const bounds = scene.loadoutEditorCards.get('rpg').box.getBounds();
    return { x: bounds.centerX, y: bounds.centerY };
  });
  await browser.click('PreparationScene', locked.x, locked.y);
  assert.deepEqual(await evaluate(() => window.__GAME__.scene.getScene('PreparationScene').loadoutEditorDraft), ['pistol']);
  await browser.screenshot('locked-weapons');
  await browser.tap('Escape');
  await browser.tap('Enter');
  await waitScene('GameScene');
  assert.deepEqual(await evaluate(() => window.__GAME__.scene.getScene('GameScene').getState().player.ownedWeapons), ['pistol']);
  await browser.screenshot('first-level-pistol');
  await evaluate(async () => {
    const scene = window.__GAME__.scene.getScene('GameScene');
    scene.getState().score = 420;
    scene.getState().stats.elapsedMs = 60000;
    scene.getState().waveIndex = 3;
    await scene.handleLevelClear();
  });
  await waitScene('LevelClearScene');
  await browser.screenshot('clear-unlocks-mp5');
  const completed = await read();
  const database = await readDatabase();
  assert.deepEqual(completed.weapons, ['pistol', 'smg']);
  assert.deepEqual(database.unlockedLevels, ['level_1', 'level_2']);
  assert.equal(database.campaignRecords.level_1.bestScore, 420);
  assert.equal(database.campaignRecords.level_1.clears, 1);
  await evaluate(() => localStorage.clear());
  await reload();
  assert.deepEqual(await read(), completed);
  assert.equal(await evaluate(() => window.__GAME__.scene.getScene('MainMenuScene').selectedLevelId), 'level_2');
  await browser.screenshot('database-restored-without-localstorage');
  results.fresh = { preparation, completed, database };

  await evaluate(async () => {
    const { SaveManager, SAVE_KEYS } = await import('/src/systems/SaveManager.ts');
    const { WEAPONS } = await import('/src/config/weapons.ts');
    const { SAVE_DATABASE_NAME } = await import('/src/systems/BrowserSaveDatabase.ts');
    await SaveManager.flush();
    await new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase(SAVE_DATABASE_NAME);
      request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
    });
    localStorage.clear();
    for (const [key, value] of Object.entries({
      [SAVE_KEYS.saveVersion]: 7,
      [SAVE_KEYS.unlockedLevels]: ['level_1', 'level_2', 'level_3'],
      [SAVE_KEYS.unlockedWeapons]: Object.keys(WEAPONS),
      [SAVE_KEYS.weaponLoadout]: ['pistol', 'rpg', 'rifle', 'barrett', 'ak47', 'shotgun'],
      [SAVE_KEYS.initialWeaponSelectionCompleted]: true,
      [SAVE_KEYS.audioSettings]: { enabled: false, masterVolume: 0.37, effectsVolume: 0.6, musicVolume: 0.2 },
    })) localStorage.setItem(`ez:${key}`, JSON.stringify(value));
  });
  await reload();
  const migrated = await read();
  assert.equal(migrated.storage, 'indexeddb');
  assert.equal(migrated.weapons.length, 17);
  assert.deepEqual(migrated.levels, ['level_1', 'level_2', 'level_3']);
  assert.equal(migrated.audio.masterVolume, 0.37);
  await browser.clickText('MainMenuScene', '郊外');
  await browser.clickText('MainMenuScene', '进入战前整备');
  await waitScene('PreparationScene');
  assert.deepEqual(await evaluate(() => window.__GAME__.scene.getScene('PreparationScene').loadoutWeaponIds), ['pistol']);
  await browser.screenshot('legacy-full-license-first-level-restricted');
  results.migration = { migrated, database: await readDatabase() };

  await evaluate(async () => {
    const { SaveManager } = await import('/src/systems/SaveManager.ts');
    SaveManager.recordCampaignProgress('level_3', { attempt: true, wave: 1, score: 111 });
    await SaveManager.flush();
  });

  const blocked = await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new DOMException('test storage block', 'SecurityError'); } });" });
  await reload();
  assert.equal((await read()).storage, 'fallback');
  await evaluate(async () => {
    const { SaveManager } = await import('/src/systems/SaveManager.ts');
    SaveManager.recordCampaignProgress('level_3', { attempt: true, wave: 2, score: 333 });
    SaveManager.setCampaignLoadout('level_3', ['pistol', 'shotgun']);
    await SaveManager.flush();
  });
  await reload();
  const fallback = await read();
  assert.equal(fallback.records.level_3.bestScore, 333);
  assert.deepEqual(fallback.loadouts.level_3, ['pistol', 'shotgun']);
  await browser.screenshot('blocked-database-local-progress');
  await browser.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: blocked.identifier });
  await reload();
  const recovered = await read();
  assert.equal(recovered.storage, 'indexeddb');
  assert.equal(recovered.records.level_3.bestScore, 333);
  assert.deepEqual((await readDatabase()).campaignLoadouts.level_3, ['pistol', 'shotgun']);
  results.fallback = { fallback, recovered };

  await evaluate(async () => {
    const { SaveManager } = await import('/src/systems/SaveManager.ts');
    SaveManager.resetProgress('level_1');
    await SaveManager.flush();
  });
  await reload();
  const reset = await read();
  assert.deepEqual(reset.levels, ['level_1']);
  assert.deepEqual(reset.weapons, ['pistol']);
  assert.deepEqual(reset.records, {});
  assert.deepEqual(reset.loadouts, {});
  assert.equal(reset.audio.masterVolume, 0.37);
  assert.deepEqual((await readDatabase()).campaignRecords, {});
  results.reset = reset;
  await browser.screenshot('reset-persisted');
  assert.equal(browser.errors.length, 0);
  assert.equal(browser.failures.length, 0);
  await save('storage-summary.json', results);
  console.log(JSON.stringify({ passed: true, cases: Object.keys(results), browserErrors: browser.errors.length }));
} catch (error) {
  process.exitCode = 1;
  await save('storage-failure.json', { message: error.message, stack: error.stack, results });
  await browser.screenshot('storage-failure').catch(() => {});
  console.error(error);
} finally { await session.close(); }
