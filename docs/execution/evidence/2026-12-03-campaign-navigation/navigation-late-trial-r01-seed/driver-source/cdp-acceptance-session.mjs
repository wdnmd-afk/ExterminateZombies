import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { createServer as createPortProbe } from 'node:net';
import { basename, join, relative, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer, preview } from 'vite';

export function getRendererConfiguration(mode = 'swiftshader') {
  if (mode === 'auto') return { args: [], description: 'Headless default renderer; FPS not a target-device performance claim' };
  if (mode === 'canvas') return { args: ['--disable-webgl', '--disable-webgl2'], description: 'Headless forced Canvas fallback; not a target-device performance claim' };
  if (mode === 'swiftshader') return { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], description: 'Headless SwiftShader; FPS not a target-device performance claim' };
  throw new Error(`未知验收渲染模式：${mode}`);
}

export function assertResumeOrigin(previousUrl, currentUrl) {
  if (new URL(previousUrl).origin !== new URL(currentUrl).origin) throw new Error(`续验必须使用原存档站点 ${new URL(previousUrl).origin}，不能把新端口的空存档当旧存档`);
}

export function analyzePauseProgress(before, paused, held, after) {
  const frozenElapsed = held.elapsedMs - paused.state.stats.elapsedMs;
  const frozenFrenzyElapsed = paused.state.frenzy ? held.frenzyElapsedMs - paused.state.frenzy.elapsedMs : null;
  const result = { frozenElapsed, frozenFrenzyElapsed, activeElapsed: after.state.stats.elapsedMs - before.state.stats.elapsedMs, passed: frozenElapsed === 0 && (frozenFrenzyElapsed === null || frozenFrenzyElapsed === 0) };
  const earlier = before.state.player.endlessOverdrive;
  const later = after.state.player.endlessOverdrive;
  if (earlier) {
    result.overdriveBefore = Math.max(0, earlier.expiresAt - before.sceneTime);
    result.overdriveAfter = later ? Math.max(0, later.expiresAt - after.sceneTime) : 0;
    result.overdriveExpected = Math.max(0, result.overdriveBefore - result.activeElapsed);
    result.overdriveResidual = result.overdriveAfter - result.overdriveExpected;
    result.overdriveSuperseded = Boolean(later && later.milestone !== earlier.milestone);
    result.passed &&= !result.overdriveSuperseded && Math.abs(result.overdriveResidual) < 250;
  }
  return result;
}

export async function startAcceptanceSession(runId, port, options = {}) {
  const renderer = getRendererConfiguration(process.env.EZ_CHROME_RENDERER);
  if (!/^[a-z0-9-]+$/.test(runId)) throw new Error('Invalid acceptance run id');
  if (options.resumeRunId && !/^[a-z0-9-]+$/.test(options.resumeRunId)) throw new Error('Invalid resume run id');
  const workspace = resolve('.');
  // 证据根目录默认沿用 2026-10-08 批次；新批次可用 options.evidenceRoot 指定，
  // 避免把通道模式等新用例混进历史目录。默认值保持原状，已有驱动不受影响。
  const evidenceRoot = options.evidenceRoot ?? process.env.EZ_EVIDENCE_ROOT ?? 'docs/execution/evidence/2026-10-08-scene-acceptance';
  const directory = join(workspace, evidenceRoot, runId);
  const profile = join(workspace, `.debug-scene-${options.resumeRunId ?? runId}`);
  if (existsSync(directory) || (!options.resumeRunId && existsSync(profile))) throw new Error('Run directory already exists; preserve it and choose a new id');
  if (options.resumeRunId && !existsSync(profile)) throw new Error('Requested natural-save profile does not exist');
  if (relative(workspace, profile).startsWith('..')) throw new Error('Profile is outside workspace');
  const chromePath = resolve(process.env.EZ_BROWSER_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe');
  if (!existsSync(chromePath)) throw new Error(`Browser executable does not exist: ${chromePath}`);
  const endpoint = `http://127.0.0.1:${port}`;
  const metadata = { runId, startedAt: new Date().toISOString(), profile, endpoint, browserExecutable: chromePath, errors: [], independentProfile: true, resumedFrom: options.resumeRunId ?? null };
  metadata.sourceHashes = Object.fromEntries([...new Set(['src/scenes/GameScene.ts', 'src/scenes/SettingsScene.ts', 'src/scenes/PreparationScene.ts', 'src/scenes/MainMenuScene.ts', 'src/scenes/CardSelectionScene.ts', 'src/entities/Player.ts', 'src/systems/WeaponManager.ts', 'src/systems/WeaponPoseRules.ts', 'src/systems/ScriptedMomentSystem.ts', 'src/config/scriptedMoments.ts', 'src/config/uiVisuals.ts', 'src/systems/BattlefieldRenderer.ts', 'src/ui/components.ts', 'src/ui/bitmapFrame.ts', 'src/ui/debrief.ts', 'src/config/testing.ts', 'scripts/cdp-scene-acceptance.mjs', 'scripts/cdp-acceptance-session.mjs', 'scripts/cdp-combat-policy.mjs', 'scripts/cdp-boss-observer.mjs', relative(workspace, resolve(process.argv[1])).replaceAll('\\', '/')])].map(path => [path, createHash('sha256').update(readFileSync(join(workspace, path))).digest('hex')]));
  let devServer;
  let chrome;
  let browser;
  let closing = false;
  const save = async (name, value) => writeFile(join(directory, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  metadata.sourceHashes['src/systems/DisplayManager.ts'] = createHash('sha256').update(readFileSync(join(workspace, 'src/systems/DisplayManager.ts'))).digest('hex');
  metadata.sourceHashes['src/config/lateCampaignMoments.ts'] = createHash('sha256').update(readFileSync(join(workspace, 'src/config/lateCampaignMoments.ts'))).digest('hex');
  metadata.sourceHashes['src/scenes/HUDScene.ts'] = createHash('sha256').update(readFileSync(join(workspace, 'src/scenes/HUDScene.ts'))).digest('hex');
  metadata.sourceHashes['src/entities/Bullet.ts'] = createHash('sha256').update(readFileSync(join(workspace, 'src/entities/Bullet.ts'))).digest('hex');
  metadata.sourceHashes['src/config/campaignElites.ts'] = createHash('sha256').update(readFileSync(join(workspace, 'src/config/campaignElites.ts'))).digest('hex');
  if (existsSync(join(workspace, 'src/systems/EnemyNavigation.ts'))) metadata.sourceHashes['src/systems/EnemyNavigation.ts'] = createHash('sha256').update(readFileSync(join(workspace, 'src/systems/EnemyNavigation.ts'))).digest('hex');
  if (existsSync(join(workspace, 'scripts/cdp-corridor-policy.mjs'))) metadata.sourceHashes['scripts/cdp-corridor-policy.mjs'] = createHash('sha256').update(readFileSync(join(workspace, 'scripts/cdp-corridor-policy.mjs'))).digest('hex');
  for (const path of ['src/systems/BrowserSaveDatabase.ts', 'src/systems/SaveManager.ts', 'src/systems/CampaignProgress.ts', 'src/systems/GameState.ts', 'src/config/campaignProgression.ts', 'src/config/campaign.ts', 'src/systems/WaveManager.ts', 'src/scenes/BootScene.ts', 'src/scenes/LevelClearScene.ts']) {
    if (existsSync(join(workspace, path))) metadata.sourceHashes[path] = createHash('sha256').update(readFileSync(join(workspace, path))).digest('hex');
  }
  // 通道模式用例单独留存其源码指纹，便于回溯本批读数对应的代码。
  for (const path of ['src/config/corridor.ts', 'src/config/corridorBuilds.ts', 'src/config/corridorElites.ts', 'src/systems/CorridorProgression.ts', 'src/systems/CorridorChoiceRules.ts', 'src/systems/CorridorRules.ts', 'src/systems/CorridorDirector.ts', 'src/entities/CorridorCard.ts', 'src/entities/Ally.ts', 'src/scenes/CorridorPreparationScene.ts', 'src/scenes/CorridorResultScene.ts', 'src/entities/Zombie.ts', 'src/systems/EnemyAbilitySystem.ts', 'scripts/cdp-corridor-fixture.mjs']) {
    if (existsSync(join(workspace, path))) metadata.sourceHashes[path] = createHash('sha256').update(readFileSync(join(workspace, path))).digest('hex');
  }
  const close = async () => {
    if (closing) return;
    closing = true;
    if (browser?.socket?.readyState === WebSocket.OPEN) {
      try {
        await browser.release();
        await save('browser-events.json', { errors: browser.errors, failedRequests: browser.failures, requests: browser.requests.size });
        await browser.send('Browser.close');
      } catch (error) { if (error.message !== 'CDP 连接已关闭') metadata.errors.push(`browser cleanup: ${error.message}`); }
      browser.socket.close();
    }
    if (chrome) {
      for (let count = 0; count < 40 && chrome.exitCode === null && chrome.signalCode === null; count++) await sleep(100);
      if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill();
      metadata.browserClosed = chrome.exitCode !== null || chrome.signalCode !== null;
    }
    if (devServer) {
      try { await devServer.close(); metadata.devServerClosed = true; }
      catch (error) { metadata.errors.push(`server cleanup: ${error.message}`); }
    }
    metadata.finishedAt = new Date().toISOString();
    await save('session.json', metadata);
  };
  try {
    const portProbe = createPortProbe();
    await new Promise((accept, reject) => { portProbe.once('error', reject); portProbe.listen(port, '127.0.0.1', accept); });
    await new Promise((accept, reject) => portProbe.close((error) => error ? reject(error) : accept()));
    await mkdir(directory, { recursive: true });
    await mkdir(join(directory, 'driver-source'));
    for (const path of Object.keys(metadata.sourceHashes).filter(path => path.startsWith('scripts/'))) await copyFile(join(workspace, path), join(directory, 'driver-source', basename(path)));
    if (!options.resumeRunId) await mkdir(profile);
    metadata.url = `http://127.0.0.1:${port + 1000}/`;
    if (options.resumeRunId) {
      const previousPath = join(workspace, evidenceRoot, options.resumeRunId, 'session.json');
      const previous = JSON.parse(readFileSync(previousPath, 'utf8'));
      assertResumeOrigin(previous.url, metadata.url);
      metadata.resumedOrigin = new URL(previous.url).origin;
    }
    metadata.production = options.production === true;
    if (metadata.production) {
      if (!existsSync(join(workspace, 'dist/index.html'))) throw new Error('先构建本地 dist，生产采样不能回退到开发服务器');
      const production = await preview({ root: workspace, logLevel: 'warn', preview: { host: '127.0.0.1', port: port + 1000, strictPort: true, open: false } });
      devServer = { close: () => new Promise((accept, reject) => production.httpServer.close(error => error ? reject(error) : accept())) };
    } else {
      devServer = await createServer({ root: workspace, logLevel: 'warn', server: { host: '127.0.0.1', port: port + 1000, strictPort: true, open: false } });
      await devServer.listen();
    }
    chrome = spawn(chromePath, [
      '--headless=new', '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      ...renderer.args, '--window-size=1600,1000',
      '--force-device-scale-factor=1', 'about:blank',
    ], { windowsHide: true, stdio: 'ignore' });
    metadata.browserPid = chrome.pid;
    chrome.on('error', (error) => { metadata.errors.push(error.message); });
    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline && !ready) {
      if (chrome.exitCode !== null || metadata.errors.length) throw new Error('Browser launch failed');
      try {
        const targets = await (await fetch(`${endpoint}/json/list`, { signal: AbortSignal.timeout(1000) })).json();
        ready = targets.some((target) => target.type === 'page' && target.url === 'about:blank');
      } catch {}
      if (!ready) await sleep(200);
    }
    if (!ready) throw new Error('Isolated browser did not become ready');
    process.env.EZ_EVIDENCE_DIR = directory;
    process.env.EZ_CDP_ENDPOINT = endpoint;
    const { CampaignBrowser } = await import('./cdp-campaign-browser.mjs');
    browser = new CampaignBrowser();
    await browser.connect();
    const originalSend = browser.send.bind(browser);
    browser.send = (method, params) => {
      if (method.startsWith('Input.')) appendFileSync(join(directory, 'inputs.jsonl'), JSON.stringify({ at: Date.now(), method, params }) + '\n');
      return originalSend(method, params);
    };
    metadata.browserVersion = await browser.send('Browser.getVersion');
    metadata.rendering = renderer.description;
    await browser.send('Page.navigate', { url: metadata.url });
    if (metadata.production) {
      await browser.wait("document.querySelector('canvas')?.width > 0 && document.fonts.status === 'loaded'", 'production canvas and fonts', 120000);
      await sleep(8000);
      metadata.testing = { production: true, developerGlobalAbsent: await browser.evaluate('typeof window.__GAME__ === "undefined"'), readyProbe: 'Canvas/字体就绪；真实菜单与战斗由截图单独核验' };
      if (!metadata.testing.developerGlobalAbsent) throw new Error('生产页面出现开发全局，拒绝当作生产性能基线');
      metadata.gpu = await browser.evaluate(`(() => { const canvas = document.querySelector('canvas'); const gl = canvas.getContext('webgl') || canvas.getContext('webgl2'); if (!gl) return { type: 'canvas' }; const debug = gl.getExtension('WEBGL_debug_renderer_info'); return { type: 'webgl', renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER), vendor: gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR) }; })()`);
      await browser.screenshot('production-boot');
      browser.log('production-ready', { runId, url: metadata.url, version: metadata.browserVersion.product });
      return { browser, save, close, directory, metadata };
    }
    await browser.wait("window.__GAME__?.scene.isActive('MainMenuScene')", 'normal preload', 120000);
    await sleep(700);
    metadata.gpu = await browser.evaluate(`(() => { const gl = window.__GAME__.renderer.gl; if (!gl) return { type: 'canvas' }; const debug = gl.getExtension('WEBGL_debug_renderer_info'); return { type: 'webgl', renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER), vendor: gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR) }; })()`);
    await browser.screenshot('boot-menu');
    await browser.evaluate(`(async () => {
      const [{ WEAPONS }, { Zombie }, { Prop }, { EnemyProjectile }, { CountershotProjectile }, { EVENTS, DEPTH }, { SaveManager, SAVE_KEYS }, { EnhancementManager }, { ENHANCEMENTS }, { FRENZY_TARGETS, FRENZY_VERSION }, { ZOMBIES }, { getFrenzyScore }, { CHARACTERS }] = await Promise.all([
        import('/src/config/weapons.ts'), import('/src/entities/Zombie.ts'), import('/src/entities/Prop.ts'),
        import('/src/entities/EnemyProjectile.ts'), import('/src/entities/CountershotProjectile.ts'), import('/src/constants.ts'), import('/src/systems/SaveManager.ts'),
        import('/src/systems/EnhancementManager.ts'), import('/src/config/enhancements.ts'), import('/src/config/frenzy.ts'), import('/src/config/zombies.ts'), import('/src/systems/FrenzyRules.ts'), import('/src/config/characters.ts')
      ]);
      window.__ACCEPTANCE__ = { WEAPONS, Zombie, Prop, EnemyProjectile, CountershotProjectile, EVENTS, DEPTH, SaveManager, SAVE_KEYS, EnhancementManager, ENHANCEMENTS, FRENZY_TARGETS, FRENZY_VERSION, ZOMBIES, getFrenzyScore, CHARACTERS, tactical: ${options.tactical === true}, queue: [] };
    })()`);
    browser.log('ready', { runId, url: metadata.url, version: metadata.browserVersion.product });
    metadata.testing = await browser.evaluate("(async () => { const { TESTING_FLAGS } = await import('/src/config/testing.ts'); const { isDeveloperCheatEnabled } = await import('/src/systems/DeveloperCheats.ts'); return { flags: TESTING_FLAGS, developerCheat: isDeveloperCheatEnabled() }; })()");
    return { browser, save, close, directory, metadata };
  } catch (error) {
    metadata.errors.push(error.message);
    if (existsSync(directory)) await close();
    throw error;
  }
}

export const snapshotExpression = `(() => {
  const game = window.__GAME__, scene = game.scene.getScene('GameScene'), meta = window.__ACCEPTANCE__;
  const active = game.scene.getScenes(true).map(entry => entry.sys.settings.key);
  const result = { active, at: game.loop.time, frame: game.loop.frame, fps: game.loop.actualFps, canvas: { width: game.scale.gameSize.width, height: game.scale.gameSize.height } };
  if (!active.some(key => ['GameScene', 'HUDScene', 'CardSelectionScene', 'LevelClearScene', 'GameOverScene', 'FrenzyResultScene'].includes(key))) return result;
  const state = scene.getState();
  result.sceneTime = scene.time.now;
  const diagnostics = scene.getCombatDiagnostics();
  result.diagnostics = diagnostics;
  if (!state) return result;
  result.state = { mode: state.mode, levelId: state.levelId, wave: state.waveIndex, stats: state.stats, player: { characterId: state.player.characterId, health: state.player.health, maxHealth: state.player.maxHealth, weapon: state.player.currentWeaponId, owned: state.player.ownedWeapons, magazines: state.player.ammoInMag, reserve: state.player.ammoReserve, medicines: state.player.medicines, medicineUse: state.player.medicineUse, items: state.player.items, currentItemId: state.player.currentItemId, enhancements: [...state.player.activeEnhancements] }, frenzy: state.frenzy };
  result.state.player.endlessOverdrive = state.player.endlessOverdrive;
  result.scriptedMoments = scene.getScriptedMomentDiagnostics();
  result.events = meta.queue.splice(0);
  if (!scene.physics.world || diagnostics?.gameEnded || !active.includes('GameScene')) return result;
  if (!scene.events.listeners(meta.EVENTS.pickupCollected).includes(meta.listener)) {
    meta.listener = payload => { meta.queue.push({ at: game.loop.time, levelId: scene.getState().levelId, waveIndex: scene.getState().waveIndex, type: 'pickup', payload }); if (meta.queue.length > 300) meta.queue.shift(); };
    scene.events.on(meta.EVENTS.pickupCollected, meta.listener);
  }
  if (meta.tactical && !scene.events.listeners(meta.EVENTS.combatAlert).includes(meta.alertListener)) {
    meta.alertListener = payload => {
      if (!payload.key.startsWith('boss-ability-')) return;
      const enemies = scene.physics.world?.bodies.entries.map(body => body.gameObject).filter(object => object instanceof meta.Zombie && object.isCombatActive()) ?? [];
      const boss = enemies.find(object => object.def.id.endsWith('_boss'));
      if (boss) meta.queue.push({ at: game.loop.time, combatAt: scene.getState().stats.elapsedMs, type: 'boss-ability', payload, boss: { id: boss.def.id, token: boss.getLifecycleToken(), x: boss.x, y: boss.y, phase: boss.getBossPhaseStatus().phase }, player: scene.getCombatDiagnostics().player, otherEnemyCount: enemies.length - 1 });
      if (meta.queue.length > 300) meta.queue.shift();
    };
    scene.events.on(meta.EVENTS.combatAlert, meta.alertListener);
    meta.phaseListener = payload => { if (payload.title.startsWith('PHASE ')) meta.queue.push({ at: game.loop.time, combatAt: scene.getState().stats.elapsedMs, type: 'boss-phase', payload }); };
    scene.events.on(meta.EVENTS.waveAnnounced, meta.phaseListener);
  }
  result.weapon = meta.tactical ? meta.EnhancementManager.resolveWeaponDef(state.player.currentWeaponId, state.player.activeEnhancements) : meta.WEAPONS[state.player.currentWeaponId];
  result.weaponStatuses = scene.getWeaponStatuses();
  result.weaponPose = scene.getWeaponPoseDiagnostics();
  if (meta.tactical) result.weaponDefinitions = Object.fromEntries(state.player.ownedWeapons.map(id => [id, meta.EnhancementManager.resolveWeaponDef(id, state.player.activeEnhancements)]));
  result.character = meta.CHARACTERS[state.player.characterId];
  result.reloading = scene.isWeaponReloading();
  result.reload = scene.getWeaponReloadStatus();
  result.skill = scene.getSkillStatus();
  result.boss = scene.getBossStatus();
  result.performance = scene.getPerformanceStats();
  result.walls = scene.getBreakableObstacleSnapshots();
  const bodies = scene.physics.world.bodies.entries.filter(body => body.enable).map(body => body.gameObject);
  result.enemies = bodies.filter(object => object instanceof meta.Zombie && object.isCombatActive()).map(object => ({ id: object.def.id, token: object.getLifecycleToken(), x: object.x, y: object.y, vx: object.body.velocity.x, vy: object.body.velocity.y, health: object.health, maxHealth: object.maxHealth, radius: object.def.radius, abilityKind: object.def.ability?.kind ?? null, deathExplosionRadius: object.def.explodeOnDeath?.radius ?? 0, phase: object.getBossPhaseStatus() }));
  result.projectiles = bodies.filter(object => object.active && (object instanceof meta.EnemyProjectile || (object instanceof meta.CountershotProjectile && object.flight.side === 'hostile'))).map(object => ({ x: object.x, y: object.y, vx: object.body.velocity.x, vy: object.body.velocity.y, radius: object.body.halfWidth, kind: object instanceof meta.CountershotProjectile ? 'countershot' : 'normal', damage: object instanceof meta.CountershotProjectile ? object.ability.damage : object.damage, sourceId: object instanceof meta.CountershotProjectile ? object.getCurrentSource()?.def.id ?? null : null }));
  const activeBoss = result.enemies.find(enemy => enemy.id.endsWith('_boss'));
  if (activeBoss) result.bossDefinition = meta.ZOMBIES[activeBoss.id];
  result.props = bodies.filter(object => object instanceof meta.Prop && object.active && !object.triggered).map(object => ({ id: object.itemId, x: object.x, y: object.y, radius: object.def.effect.radius, lingering: object.def.effect.lingering }));
  result.tiles = scene.physics.world.staticBodies.entries.filter(body => body.enable && body.gameObject.ownerObstacle).map(body => ({ x: body.center.x, y: body.center.y, width: body.width, height: body.height }));
  result.cores = scene.children.list.filter(object => object.type === 'Arc' && object.visible && object.depth === meta.DEPTH.pickup && object.radius === 21).map(object => ({ x: object.x, y: object.y }));
  result.blastWarnings = scene.children.list.filter(object => object.type === 'Arc' && object.visible && object.depth === meta.DEPTH.effect && object.fillColor === 0xe75b45 && object.fillAlpha === 0.16).map(object => ({ x: object.x, y: object.y, radius: object.radius }));
  if (state.frenzy) result.frenzyTargets = meta.FRENZY_TARGETS.map(definition => {
    const matches = result.enemies.filter(enemy => enemy.id === definition.zombieId && enemy.maxHealth === Math.round(meta.ZOMBIES[definition.zombieId].health * definition.healthMultiplier));
    return { id: definition.id, status: state.frenzy.targets[definition.id], enemy: matches.length === 1 ? matches[0] : null };
  });
  return result;
})()`;
