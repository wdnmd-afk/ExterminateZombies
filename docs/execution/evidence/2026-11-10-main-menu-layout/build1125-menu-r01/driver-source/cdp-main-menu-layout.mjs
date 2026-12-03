import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

const observeOnly = process.argv.includes('--observe');
const session = await startAcceptanceSession(process.argv[2] ?? 'menu-layout-r01', Number(process.argv[3] ?? 9497), { evidenceRoot: 'docs/execution/evidence/2026-11-10-main-menu-layout' });
const { browser, save } = session;
const reports = [];
const waitScene = name => browser.wait(`window.__GAME__.scene.isActive('${name}')`, name);

async function inspect(name, width, height) {
  await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await browser.move('MainMenuScene', 760, 240);
  await sleep(700);
  const layout = await browser.evaluate(`(() => {
    const scene = window.__GAME__.scene.getScene('MainMenuScene');
    const objects = [];
    const visit = (object, visible) => {
      visible = visible && object.visible !== false && object.alpha !== 0;
      if (visible) objects.push(object);
      if (object.list) object.list.forEach(child => visit(child, visible));
    };
    scene.children.list.forEach(object => visit(object, true));
    const rectangle = object => {
      const bounds = object.getBounds();
      return { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom, x: bounds.centerX, y: bounds.centerY };
    };
    const labels = objects.filter(object => typeof object.text === 'string');
    const buttons = objects.filter(object => object.type === 'Rectangle' && object.input?.enabled && object.getBounds().left > 790).map(object => {
      const bounds = rectangle(object);
      const label = labels.find(candidate => Math.abs(candidate.getBounds().centerX - bounds.x) < 2 && Math.abs(candidate.getBounds().centerY - bounds.y) < 2);
      return { ...bounds, label: label?.text ?? null, text: label ? rectangle(label) : null };
    });
    const footer = objects.find(object => object.type === 'Rectangle' && object.width > 1000 && Math.abs(object.y - 628) < 1);
    return { buttons, footer: rectangle(footer), canResume: scene.scene.isSleeping('GameScene'), texts: labels.map(object => ({ text: object.text, ...rectangle(object) })) };
  })()`);
  const overlaps = [];
  for (let first = 0; first < layout.buttons.length; first += 1) {
    const button = layout.buttons[first];
    for (const other of layout.buttons.slice(first + 1)) {
      const horizontal = Math.min(button.right, other.right) - Math.max(button.left, other.left);
      const vertical = Math.min(button.bottom, other.bottom) - Math.max(button.top, other.top);
      if (horizontal > 0 && vertical > 0) overlaps.push({ first: button.label, second: other.label, horizontal, vertical });
    }
  }
  reports.push({ name, width, height, ...layout, overlaps });
  await browser.screenshot(name);
  if (!observeOnly) {
    assert.deepEqual(overlaps, [], name);
    assert.equal(layout.buttons.length, layout.canResume ? 9 : 8);
    for (const button of layout.buttons) {
      assert.ok(button.label && button.text, `missing label: ${name}`);
      assert.ok(button.left >= 814 && button.right <= 1212, `horizontal alignment: ${name}/${button.label}`);
      assert.ok(button.bottom <= layout.footer.top - 8, `footer clearance: ${name}/${button.label}`);
      assert.ok(button.text.left >= button.left + 8 && button.text.right <= button.right - 8, `text fit: ${name}/${button.label}`);
      assert.ok(button.text.top >= button.top + 4 && button.text.bottom <= button.bottom - 4, `text height: ${name}/${button.label}`);
    }
  }
}

try {
  await save('scope.json', { observeOnly, scope: '真实首页、窗口尺寸变化、主菜单各入口点击、通道开局后暂停返回主页及继续。检查按钮不重叠、列边缘对齐、文字在按钮内、页脚至少8像素间距。无战斗数值或存档注入。', viewports: ['1920x1080', '1366x768', '960x720'] });
  await inspect('menu-wide', 1920, 1080);
  await inspect('menu-laptop', 1366, 768);
  await inspect('menu-narrow', 960, 720);
  await browser.clickText('MainMenuScene', '下一页 ›');
  await inspect('menu-page-two', 960, 720);
  await browser.clickText('MainMenuScene', '下一页 ›');
  await inspect('menu-page-three', 960, 720);
  if (!observeOnly) {
    const destinations = [
      ['进入战前整备', 'PreparationScene'], ['无尽模式', 'PreparationScene'],
      ['狂潮挑战', 'FrenzyPreparationScene'], ['武器库', 'WeaponLibraryScene'],
      ['怪物图鉴', 'MonsterLibraryScene'], ['设置', 'SettingsScene'], ['制作与许可', 'CreditsScene'],
    ];
    for (const [label, destination] of destinations) {
      await browser.clickText('MainMenuScene', label);
      await waitScene(destination);
      await browser.tap('Escape');
      await waitScene('MainMenuScene');
      await sleep(700);
    }
  }
  await browser.clickText('MainMenuScene', '通道挑战');
  await waitScene('CorridorPreparationScene');
  await browser.tap('Enter');
  await waitScene('GameScene');
  await browser.tap('Escape');
  await browser.clickText('HUDScene', '返回主页');
  await waitScene('MainMenuScene');
  await inspect('menu-resume-narrow', 960, 720);
  await inspect('menu-resume-wide', 1920, 1080);
  if (!observeOnly) {
    await browser.clickText('MainMenuScene', '进入整备');
    await waitScene('PreparationScene');
    await browser.tap('Escape');
    await waitScene('MainMenuScene');
    await sleep(700);
    assert.equal(await browser.evaluate("window.__GAME__.scene.isSleeping('GameScene')"), true);
    await browser.clickText('MainMenuScene', '继续游戏');
    await waitScene('GameScene');
    assert.equal(await browser.evaluate("window.__GAME__.scene.getScene('GameScene').getPauseReason()"), null);
    await browser.screenshot('resumed-game');
    assert.equal(browser.errors.length, 0);
    assert.equal(browser.failures.length, 0);
  }
  await save('layout-report.json', { passed: !observeOnly, reports, errors: browser.errors, failures: browser.failures });
  console.log(JSON.stringify({ observeOnly, reports: reports.map(report => ({ name: report.name, overlaps: report.overlaps, buttons: report.buttons.length })), browserErrors: browser.errors.length }));
} catch (error) {
  process.exitCode = 1;
  await save('failure.json', { message: error.message, stack: error.stack, reports });
  await browser.screenshot('failure').catch(() => {});
  console.error(error);
} finally {
  await session.close();
}
