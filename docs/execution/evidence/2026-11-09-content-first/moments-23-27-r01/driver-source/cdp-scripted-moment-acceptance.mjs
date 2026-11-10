import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const range = process.argv[4] ?? '3-7';
assert.match(range, /^\d+-\d+$/);
const [firstLevel, lastLevel] = range.split('-').map(Number);
assert.ok(firstLevel >= 3 && lastLevel <= 30 && firstLevel <= lastLevel, 'Expected a level range within 3-30');
const levels = Array.from({ length: lastLevel - firstLevel + 1 }, (_, index) => firstLevel + index);
const session = await startAcceptanceSession(process.argv[2] ?? 'campaign-moments-r01', Number(process.argv[3] ?? 9355), { evidenceRoot: process.env.EZ_EVIDENCE_ROOT });
const { browser, save } = session;
const results = [];
let currentReport = null;

try {
  await save('scope.json', { fixtureOnly: true, levels, scope: '每次重启正式 GameScene 后暂停真实时钟，受控触发指定段落并摆放玩家，验证已接入的 ScriptedMomentSystem→GameScene.spawnProp→Prop 与广播；不证明自然阶段、解锁或通关', criteria: '各关两个时刻、每局一次、重开清空、逐点核对近身跳过、其余点真实落地、无新敌人' });
  await browser.evaluate(`(async () => {
    const [{ Player }, { Prop }, { getScriptedMoments }] = await Promise.all([import('/src/entities/Player.ts'), import('/src/entities/Prop.ts'), import('/src/config/scriptedMoments.ts')]);
    window.__MOMENT_FIXTURE__ = { Player, Prop, getScriptedMoments };
  })()`);
  for (const level of levels) {
    for (const nearPlayer of [false, true]) {
      await browser.evaluate(`(() => {
        const game = window.__GAME__;
        game.scene.scenes.forEach(scene => game.scene.stop(scene.sys.settings.key));
        game.scene.start('GameScene', { mode: 'level', levelId: 'level_${level}', characterId: 'watcher', starterWeaponId: 'pistol' });
      })()`);
      await browser.wait(`window.__GAME__.scene.isActive('GameScene') && window.__GAME__.scene.isActive('HUDScene') && window.__GAME__.scene.getScene('GameScene').getState()?.levelId === 'level_${level}'`, 'new moment fixture');
      const report = await browser.evaluate(`(() => {
        const scene = window.__GAME__.scene.getScene('GameScene'), fixture = window.__MOMENT_FIXTURE__;
        scene.scene.pause();
        const entities = () => scene.physics.world.bodies.entries.map(body => body.gameObject);
        const enemyCount = () => entities().filter(object => object instanceof window.__ACCEPTANCE__.Zombie && object.isCombatActive()).length;
        const props = () => entities().filter(object => object instanceof fixture.Prop && object.active && !object.triggered).map(prop => ({ itemId: prop.itemId, x: prop.x, y: prop.y, health: prop.health, textures: prop.list.filter(object => object.type === 'Image').map(image => image.texture.key) }));
        const player = entities().find(object => object instanceof fixture.Player);
        const moments = fixture.getScriptedMoments('level_${level}');
        const first = moments[0].actions.find(action => action.kind === 'props').points[0];
        player.teleportTo(${nearPlayer} ? first.x : 640, ${nearPlayer} ? first.y : 80);
        const expectedPlacements = moments.flatMap(moment => moment.actions.flatMap(action => action.points.map(point => ({
          itemId: action.itemId, ...point,
          skippedNearPlayer: Math.hypot(point.x - player.x, point.y - player.y) < action.minPlayerDistance,
        }))));
        const before = { diagnostics: scene.getScriptedMomentDiagnostics(), props: props(), enemyCount: enemyCount() };
        const announcements = [];
        const announcementLayouts = [];
        const observer = payload => announcements.push(payload);
        scene.events.on(window.__ACCEPTANCE__.EVENTS.waveAnnounced, observer);
        for (const moment of moments) {
          scene.scriptedMoments.notifySegmentStarted(moment.trigger.wave, moment.trigger.segment);
          const hud = window.__GAME__.scene.getScene('HUDScene');
          const banner = hud.children.list.find(object => object.type === 'Container' && object.list.some(child => child.type === 'Text' && child.text === moment.announce.title));
          const bounds = object => { const rectangle = object.getBounds(); return { left: rectangle.left, right: rectangle.right, top: rectangle.top, bottom: rectangle.bottom }; };
          announcementLayouts.push({ id: moment.id, background: bounds(banner.list.find(child => child.type === 'Rectangle')), texts: banner.list.filter(child => child.type === 'Text').map(child => ({ text: child.text, bounds: bounds(child), fontSize: child.style.fontSize })) });
        }
        const after = { diagnostics: scene.getScriptedMomentDiagnostics(), props: props(), enemyCount: enemyCount() };
        for (const moment of moments) scene.scriptedMoments.notifySegmentStarted(moment.trigger.wave, moment.trigger.segment);
        const repeated = { diagnostics: scene.getScriptedMomentDiagnostics(), props: props(), enemyCount: enemyCount() };
        scene.events.off(window.__ACCEPTANCE__.EVENTS.waveAnnounced, observer);
        return { levelId: 'level_${level}', fixtureOnly: true, nearPlayer: ${nearPlayer}, expectedPlacements, before, after, repeated, announcements, announcementLayouts, player: { x: player.x, y: player.y } };
      })()`);
      currentReport = report;
      await browser.wait("window.__GAME__.scene.isPaused('GameScene')", 'moment fixture pause applied');
      const label = `level-${level}-${nearPlayer ? 'near-player' : 'normal'}`;
      await save(`${label}.json`, report);
      assert.deepEqual(report.before.diagnostics.fired, []);
      assert.equal(report.after.diagnostics.configured.length, 2);
      assert.deepEqual(report.after.diagnostics.fired, report.after.diagnostics.configured);
      assert.equal(report.after.diagnostics.props.length, 4);
      assert.deepEqual(report.after.diagnostics.props, report.expectedPlacements);
      const placed = report.expectedPlacements.filter(prop => !prop.skippedNearPlayer).length;
      if (nearPlayer) assert.ok(placed < 4);
      else assert.equal(placed, 4);
      assert.equal(report.after.props.length - report.before.props.length, placed);
      assert.equal(report.after.enemyCount, report.before.enemyCount);
      assert.deepEqual(report.repeated, report.after);
      assert.equal(report.announcements.length, 2);
      for (const layout of report.announcementLayouts) {
        for (const text of layout.texts) {
          assert.ok(text.bounds.left >= layout.background.left && text.bounds.right <= layout.background.right, `${layout.id}: text overflows horizontally`);
          assert.ok(text.bounds.top >= layout.background.top && text.bounds.bottom <= layout.background.bottom, `${layout.id}: text overflows vertically`);
          assert.ok(Number.parseFloat(text.fontSize) >= 18, `${layout.id}: text shrunk below readable size`);
        }
      }
      for (const prop of report.after.diagnostics.props.filter(entry => !entry.skippedNearPlayer)) {
        assert.ok(report.after.props.some(entry => entry.itemId === prop.itemId && entry.x === prop.x && entry.y === prop.y && entry.health > 0 && entry.textures.length > 0));
      }
      if (!nearPlayer) { await sleep(150); await browser.screenshot(label); }
      results.push({ name: label, passed: true, fixtureOnly: true, placed, skipped: 4 - placed });
    }
  }
  assert.deepEqual(browser.errors, []); assert.deepEqual(browser.failures, []);
  await save('result.json', { passed: true, fixtureOnly: true, levels, results, errors: browser.errors, failures: browser.failures });
  console.log(JSON.stringify({ passed: true, levels, cases: results.length, placed: results.reduce((sum, result) => sum + result.placed, 0), skipped: results.reduce((sum, result) => sum + result.skipped, 0) }));
} catch (error) {
  process.exitCode = 1;
  await save('failure.json', { message: error.message, stack: error.stack, results, currentReport });
  await browser.screenshot('failure').catch(() => {});
  console.error(error);
} finally { await session.close(); }
