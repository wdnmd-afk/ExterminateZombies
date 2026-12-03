import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const runId = process.argv[2] ?? 'text-layout-r01';
const port = Number(process.argv[3] ?? 9599);
const viewports = [
  { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false },
  { width: 960, height: 720, deviceScaleFactor: 2, mobile: false },
];
const results = [];
let session;

try {
  session = await startAcceptanceSession(runId, port, { evidenceRoot: 'docs/execution/evidence/2026-11-25-build-validation' });
  const { browser, save } = session;
  const waitScene = async name => {
    await browser.wait(`window.__GAME__?.scene.isActive(${JSON.stringify(name)}) && window.__GAME__.scene.getScene(${JSON.stringify(name)}).children.list.length > 0`, name, 120000);
    await sleep(900);
  };
  const readSave = () => browser.evaluate(`(async () => {
    const { SaveManager } = await import('/src/systems/SaveManager.ts');
    return { weapons: SaveManager.getUnlockedWeapons(), loadout: SaveManager.getWeaponLoadout() };
  })()`);
  const probe = sceneName => browser.evaluate(`(async () => {
    const game = window.__GAME__, scene = game.scene.getScene(${JSON.stringify(sceneName)});
    const { MONSTER_LIBRARY } = await import('/src/config/monsterLibrary.ts');
    const monsterCodes = new Map(MONSTER_LIBRARY.map((entry, index) => [entry.dossierCode, index]));
    const texts = [], objects = [], rows = [];
    const bounds = object => {
      const b = object.getBounds();
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height, x: b.centerX, y: b.centerY };
    };
    const visit = (object, visible) => {
      visible = visible && object.visible !== false && object.alpha !== 0;
      if (!visible) return;
      objects.push(object);
      if (typeof object.text === 'string' && object.text.length) texts.push({
        text: object.text, font: object.style.fontSize, letterSpacing: object.letterSpacing,
        scaleX: object.scaleX, scaleY: object.scaleY, rotation: object.rotation, alpha: object.alpha, ...bounds(object),
      });
      if (object.type === 'Container' && object.list.length >= 6 && object.list[0].type === 'Rectangle') {
        const code = object.list[2]?.text;
        const index = ${JSON.stringify(sceneName)} === 'MonsterLibraryScene' ? monsterCodes.get(code) : /^\\d+$/.test(code ?? '') ? Number(code) - 1 : undefined;
        if (index !== undefined) rows.push({ index, name: object.list[3].text, selected: object.list[0].fillColor === 0xfbc02d, ...bounds(object.list[0]) });
      }
      if (Array.isArray(object.list)) object.list.forEach(child => visit(child, visible));
    };
    scene.children.list.forEach(object => visit(object, true));
    const buttons = objects.filter(object => object.type === 'Rectangle' && object.input?.enabled).map(object => {
      const box = bounds(object);
      const label = texts.find(text => Math.abs(text.x - box.x) < 3 && Math.abs(text.y - box.y) < 3);
      return label ? { ...box, label } : null;
    }).filter(Boolean);
    const view = scene.cameras.main.worldView;
    const badge = objects.find(object => object.type === 'Container' && object.list.some(child => child.text === 'BOSS // 首领级'));
    const footer = objects.find(object => object.type === 'Rectangle' && object.width > 1000 && Math.abs(object.y - 674) < 1);
    const tacticRule = objects.find(object => object.type === 'Rectangle' && object.width === 470 && object.y > 550 && object.y < 620);
    const monsterDetail = ${JSON.stringify(sceneName)} === 'MonsterLibraryScene' ? {
      eyebrow: texts.find(text => text.text === 'ACTIVE DOSSIER'),
      badge: badge ? bounds(badge) : null,
      index: texts.find(text => /^\\d+ \\/ 18$/.test(text.text)),
      footer: footer ? bounds(footer) : null,
      tacticRule: tacticRule ? bounds(tacticRule) : null,
      summary: texts.find(text => text.left >= 740 && text.top >= 495 && Number.parseFloat(text.font) === 15),
      tactic: texts.find(text => text.left >= 740 && text.top >= 585 && Number.parseFloat(text.font) === 14),
    } : null;
    return { sceneName: ${JSON.stringify(sceneName)}, active: game.scene.getScenes(true).map(s => s.sys.settings.key), logical: { left: view.x, top: view.y, right: view.right, bottom: view.bottom, width: view.width, height: view.height }, renderBuffer: { width: game.scale.gameSize.width, height: game.scale.gameSize.height }, dpr: devicePixelRatio, texts, rows: rows.sort((a, b) => a.index - b.index), buttons, monsterDetail };
  })()`);

  const verifySpacing = report => {
    const expected = {
      'FIELD REPORT  //  SURVIVAL PROTOCOL': 2, 'EXTERMINATE ZOMBIES': 6,
      '守住防线。利用环境。活到下一波。': 1, 'ACTIVE SECTOR': 1,
      '选择作战区域': 1, 'MISSION BRIEF': 2, 'WEB BUILD  //  v0.1.0': 1,
      'PRE-MISSION LOADOUT': 2, 'SELECTED WEAPON': 2, 'ACTIVE DOSSIER': 2,
      '获取方式  //  ACQUISITION': 1,
    };
    for (const text of report.texts) {
      if (Object.hasOwn(expected, text.text)) assert.equal(text.letterSpacing, expected[text.text], `actual letter spacing: ${text.text}`);
    }
    assert.ok(report.texts.some(text => text.letterSpacing > 0), `No actual letter spacing: ${report.sceneName}`);
  };
  const verifyBounds = report => {
    // Rotated, faint side labels are deliberate decoration. All normal visible text must stay inside the logical viewport.
    const normal = report.texts.filter(text => Math.abs(text.rotation) < 0.001 && text.alpha >= 0.4);
    const outside = normal.filter(text => text.left < report.logical.left - 1 || text.top < report.logical.top - 1 || text.right > report.logical.right + 1 || text.bottom > report.logical.bottom + 1);
    assert.deepEqual(outside.map(text => ({ text: text.text, left: text.left, top: text.top, right: text.right, bottom: text.bottom })), [], `${report.sceneName} text outside viewport`);
    for (const button of report.buttons) {
      assert.ok(button.label.left >= button.left + 3 && button.label.right <= button.right - 3, `button text width: ${report.sceneName}/${button.label.text}`);
      assert.ok(button.label.top >= button.top && button.label.bottom <= button.bottom, `button text height: ${report.sceneName}/${button.label.text}`);
    }
    if (report.monsterDetail) {
      const { eyebrow, badge, index, footer, tacticRule, summary, tactic } = report.monsterDetail;
      assert.ok(eyebrow && index && footer && tacticRule && summary && tactic, 'Monster detail layout probes are complete');
      if (badge) {
        assert.ok(badge.left >= eyebrow.right + 12, 'Boss badge overlaps dossier heading');
        assert.ok(badge.right <= index.left - 12, 'Boss badge overlaps entry index');
      }
      assert.ok(summary.bottom <= tacticRule.top - 6, `Profile overlaps response divider: ${summary.text}`);
      assert.ok(tactic.bottom <= footer.top - 8, `Response crosses footer: ${tactic.text}`);
    }
  };
  const inspect = async (name, sceneName, viewport) => {
    const report = await probe(sceneName);
    results.push({ name, viewport, ...report });
    await save(`${name}.json`, report);
    await browser.screenshot(name);
    verifySpacing(report);
    verifyBounds(report);
    return report;
  };
  const cancelPress = async (name, sceneName, label, viewport) => {
    const before = await probe(sceneName);
    const button = before.buttons.find(item => item.label.text === label);
    assert.ok(button, `Missing press target: ${label}`);
    await browser.move(sceneName, button.x, button.y);
    await sleep(150);
    await browser.fire(true);
    await sleep(100);
    await browser.move(sceneName, 12, 12);
    await browser.fire(false);
    await sleep(200);
    assert.equal(await browser.evaluate(`window.__GAME__.scene.isActive(${JSON.stringify(sceneName)})`), true);
    const after = await inspect(name, sceneName, viewport);
    results.push({ name: `${name}-scale`, before: button.label, after: after.texts.find(text => text.text === label) });
  };

  await save('scope.json', {
    scope: 'Read-only Text.letterSpacing and bounds probes; real menu input into fresh-save preparation and archives; Home/End and longest archive name; real press/drag-out/release. No save or combat state injection.',
    viewports, sourceHashes: Object.fromEntries(['src/scenes/WeaponLibraryScene.ts', 'src/scenes/MonsterLibraryScene.ts', 'src/ui/archiveComponents.ts', 'src/ui/layout.ts'].map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')])),
  });
  const baseline = await readSave();
  assert.deepEqual(baseline.weapons, ['pistol']);
  assert.deepEqual(baseline.loadout, ['pistol']);
  await save('baseline-save.json', baseline);

  for (const [index, viewport] of viewports.entries()) {
    await browser.send('Emulation.setDeviceMetricsOverride', viewport);
    // A reload command can return while the old scene is still active; first observe the old game being destroyed.
    await browser.send('Page.navigate', { url: 'about:blank' });
    await browser.wait("location.href === 'about:blank' && typeof window.__GAME__ === 'undefined'", 'previous document destroyed', 120000);
    await browser.send('Page.navigate', { url: session.metadata.url });
    await waitScene('MainMenuScene');
    await inspect(`viewport-${index}-menu`, 'MainMenuScene', viewport);
    const menuLabels = await browser.texts('MainMenuScene');
    const startLabel = menuLabels.find(text => text.text.startsWith('进入战前整备'))?.text;
    assert.ok(startLabel);
    await cancelPress(`viewport-${index}-menu-after-cancel`, 'MainMenuScene', startLabel, viewport);
    await browser.clickText('MainMenuScene', startLabel);
    await waitScene('PreparationScene');
    await inspect(`viewport-${index}-preparation`, 'PreparationScene', viewport);
    await cancelPress(`viewport-${index}-preparation-after-cancel`, 'PreparationScene', '确认行动  →', viewport);
    await browser.tap('Escape');
    await waitScene('MainMenuScene');

    for (const [kind, sceneName, label, count] of [['weapon', 'WeaponLibraryScene', '武器库', 17], ['monster', 'MonsterLibraryScene', '怪物图鉴', 18]]) {
      await browser.clickText('MainMenuScene', label);
      await waitScene(sceneName);
      await browser.tap('End');
      await sleep(350);
      const last = await inspect(`viewport-${index}-${kind}-end`, sceneName, viewport);
      assert.equal(last.rows.length, count);
      assert.equal(last.rows.find(row => row.selected)?.index, count - 1);
      if (kind === 'monster') {
        for (const boss of last.rows.slice(-4, -1)) {
          await browser.move(sceneName, boss.x, boss.y);
          await sleep(450);
          const bossReport = await inspect(`viewport-${index}-monster-boss-${boss.index}`, sceneName, viewport);
          assert.equal(bossReport.rows.find(row => row.selected)?.index, boss.index);
        }
      }
      await browser.tap('Home');
      await sleep(350);
      const first = await inspect(`viewport-${index}-${kind}-home`, sceneName, viewport);
      assert.equal(first.rows.find(row => row.selected)?.index, 0);
      const longest = [...first.rows].sort((a, b) => b.name.length - a.name.length)[0];
      await browser.move(sceneName, longest.x, longest.y);
      await sleep(450);
      const selected = await inspect(`viewport-${index}-${kind}-longest`, sceneName, viewport);
      assert.equal(selected.rows.find(row => row.selected)?.index, longest.index);
      const detailTitle = selected.texts.find(text => text.text === longest.name && Number.parseFloat(text.font) >= 30);
      assert.ok(detailTitle, `Long name detail: ${longest.name}`);
      assert.equal(detailTitle.letterSpacing, kind === 'weapon' ? 1 : 0);
      await browser.tap('Escape');
      await waitScene('MainMenuScene');
    }
  }
  assert.deepEqual(await readSave(), baseline);
  assert.deepEqual(browser.errors, []);
  assert.deepEqual(browser.failures, []);
  await save('result.json', { passed: true, results, errors: browser.errors, failures: browser.failures, finalSave: await readSave(), limitations: 'Headless objective layout check only; no player feel, audio, production performance, combat or complete campaign validation.' });
  console.log(JSON.stringify({ passed: true, snapshots: results.filter(result => result.texts).length, errors: browser.errors.length, failures: browser.failures.length }));
} catch (error) {
  process.exitCode = 1;
  if (session) {
    await session.save('failure.json', { message: error.message, stack: error.stack, results });
    await session.browser.screenshot('failure').catch(() => {});
  }
  console.error(error);
} finally {
  if (session) await session.close();
}
