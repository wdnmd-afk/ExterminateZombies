import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startAcceptanceSession } from './cdp-acceptance-session.mjs';

/**
 * 通道模式 V5 自然对局驱动。
 *
 * 与 `cdp-corridor-acceptance.mjs` 的区别：这里**不做任何受控前置**——
 * 不瞬移玩家、不瞬移僵尸、不削血量、不直接改状态；只有真实键鼠输入。
 * 玩法策略：优先打漂移卡（收益高于清杂兵），否则打最近的主通道僵尸，
 * 被贴脸时上下拉开距离。局终由 naturally 突破或阵亡触发。
 */
const runId = process.argv[2] ?? 'corridor-natural-r01';
const port = Number(process.argv[3] ?? 9371);
const maxSeconds = Number(process.argv[4] ?? 300);
const presetNumber = Number(process.argv[5] ?? 3);
const preferredBuild = process.argv[6] ?? ['explosive', 'control', 'pierce'][presetNumber - 1];
const session = await startAcceptanceSession(runId, port, { evidenceRoot: process.env.EZ_EVIDENCE_ROOT ?? 'docs/execution/evidence/2026-10-28-corridor-scene' });
const { browser, save } = session;

const snap = () => browser.evaluate('window.__CORRIDOR_FIXTURE__.snapshot()');
const running = state => state.corridor && state.corridor.phase === 'running';
const distance = (first, second) => Math.hypot(first.x - second.x, first.y - second.y);

const samples = [];
const phaseLog = [];
const cardLog = [];
let lastScore = 0;
let lastCardKills = 0;
const keys = { KeyW: false, KeyS: false };

async function setKey(code, down) {
  if (keys[code] === down) return;
  keys[code] = down;
  await browser.key(code, down);
}

try {
  await save('scope.json', {
    scope: `真实主菜单 → 通道挑战 → 预设 ${presetNumber} → Enter。零受控前置：不瞬移、不削血、不赋予武器或卡片。真实射击补给后选枪，六槽后选强化；根据尸潮与补给目标切换已拥有武器，处理精英、拦漏怪并使用齐射和药品。`,
    natural: true,
    maxSeconds,
  });

  await browser.clickText('MainMenuScene', '通道挑战');
  await browser.wait("window.__GAME__.scene.isActive('CorridorPreparationScene')", '预设页', 30000);
  await browser.tap(`Digit${presetNumber}`);
  await browser.tap('Enter');
  await browser.wait("window.__GAME__.scene.isActive('GameScene')", '战场', 30000);
  await browser.evaluate("(async () => { const { attachCorridorFixture } = await import('/scripts/cdp-corridor-fixture.mjs'); return attachCorridorFixture(window.__GAME__); })()");
  await sleep(400);

  const playRound = async (durationSeconds, stopAfterMs = Infinity, capturePrefix = '') => {
    const startedAt = Date.now();
    let lastSampleAt = 0;
    let lastScreenshotSecond = 0;
    let firing = false;
    let lastHealAt = -Infinity;
    let observedBosses = 0;
    let observedBossKills = 0;
    let unexpectedPause = null;
    let escapeY = null;
    let lastWeaponSwitchAt = 0;
    const selectionLog = [];

    while (Date.now() - startedAt < durationSeconds * 1000) {
      const state = await snap();
      if (!running(state) || state.corridor.elapsedMs >= stopAfterMs) break;
      if (state.selection) {
        if (firing) { await browser.fire(false); firing = false; }
        await setKey('KeyW', false);
        await setKey('KeyS', false);
        const priorities = ['aa12', 'shotgun', 'gatling', 'rifle', 'tesla', 'rpg', 'm79', 'smg', 'ak47', 'm16a4', 'barrett', 'dual_uzi', 'railgun'];
        const rank = offer => {
          const index = priorities.indexOf(offer.weaponId);
          return index < 0 ? priorities.length : index;
        };
        const ranked = state.selection.offers.map((offer, index) => ({ offer, index }))
          .sort((first, second) => rank(first.offer) - rank(second.offer));
        const choice = ranked[0];
        selectionLog.push({ at: state.corridor.elapsedMs, kind: state.selection.weapon ? 'weapon' : 'enhancement', offers: state.selection.offers, chosen: choice.offer.id, owned: state.ownedWeapons.length });
        await sleep(550);
        await browser.screenshot(`${capturePrefix}selection-${selectionLog.length}`);
        await browser.tap(`Digit${choice.index + 1}`);
        await sleep(200);
        continue;
      }
      if (state.diagnostics?.pauseReason === 'cardSelection') {
        if (firing) { await browser.fire(false); firing = false; }
        await browser.wait("window.__GAME__.scene.isActive('CardSelectionScene') || window.__GAME__.scene.getScene('GameScene').getPauseReason() === null", 'choice scene launch', 3000);
        continue;
      }
      // 通道模式承诺「不暂停」：一旦出现抽卡/暂停画面，这一局即判为缺陷复现并立即止损。
      if (state.active.includes('CardSelectionScene') || state.diagnostics?.pauseReason) {
        unexpectedPause = { at: Math.round(state.corridor.elapsedMs), active: state.active, pauseReason: state.diagnostics?.pauseReason ?? null };
        await browser.screenshot(`${capturePrefix}natural-unexpected-pause`);
        throw new Error(`通道模式意外暂停：${JSON.stringify(unexpectedPause)}`);
      }

      if (state.corridor.phase && !phaseLog.some(entry => entry.index === state.status.phaseIndex)) {
        phaseLog.push({ index: state.status.phaseIndex, name: state.status.phaseName, elapsedMs: Math.round(state.corridor.elapsedMs) });
      }
      if (state.corridor.cardKills > lastCardKills) {
        cardLog.push({ at: Math.round(state.corridor.elapsedMs), cardKills: state.corridor.cardKills, bonusProjectiles: state.corridor.bonusProjectiles, damageStacks: state.corridor.damageStacks, allies: state.corridor.alliesSummoned, score: state.score });
        lastCardKills = state.corridor.cardKills;
      }
      lastScore = state.score;

      // —— 目标选择：卡优先 ——
      const cards = state.cards.filter(card => card.x > 10 && card.x < 1300);
      const zombies = state.zombies.filter(zombie => zombie.x > 72 && !zombie.id.includes('boss'));
      const nearestZombie = zombies.sort((first, second) => first.x - second.x)[0] ?? null;
      const boss = state.zombies.find(zombie => zombie.id.includes('boss'));
      const elite = state.zombies.filter(zombie => zombie.elite).sort((first, second) => first.x - second.x)[0];
      const supportCard = cards.find(card => card.kind === 'supply' && card.x < 1100);
      const barrageCard = cards.find(card => card.kind === 'barrage' && card.x < 1100);
      const allyCard = cards.find(card => card.kind === 'ally' && card.x < 1100);
      const crowdWeapon = ['aa12', 'shotgun', 'gatling', 'tesla', 'rifle'].find(id => state.ownedWeapons.includes(id)) ?? state.weapon.id;
      const loadedAlternative = state.weaponStatuses.find(status => status.weaponId !== state.weapon.id && status.ammoInMag > 0);
      const preferredWeapon = state.reloading
        ? nearestZombie?.x < 300 && loadedAlternative ? loadedAlternative.weaponId : state.weapon.id
        : crowdWeapon;
      const weaponSlot = state.ownedWeapons.indexOf(preferredWeapon);
      if (weaponSlot >= 0 && state.weapon.id !== preferredWeapon && Date.now() - lastWeaponSwitchAt > 3500) {
        if (firing) { await browser.fire(false); firing = false; }
        await browser.tap(`Digit${weaponSlot + 1}`);
        lastWeaponSwitchAt = Date.now();
        continue;
      }
      let aim = null;
      if (nearestZombie?.x < 340) aim = nearestZombie;
      else if (barrageCard && zombies.length >= 30) aim = barrageCard;
      else if (supportCard && (state.player.health < state.player.maxHealth * 0.8 || (boss && state.status.shield === 0))) aim = supportCard;
      else if (elite && elite.x < 750) aim = elite;
      else if (allyCard && state.ownedWeapons.length >= 3 && state.corridor.allyRoles.length < 2) aim = allyCard;
      else if (cards.some(card => card.kind === 'weapon')) aim = cards.find(card => card.kind === 'weapon');
      else if (boss && boss.x < 1000) aim = boss;
      else if (cards.length > 0) {
        // 卡片 x 越小越接近消失，优先打最左的（时间窗口最短）。
        aim = cards.find(card => card.kind === 'enhancement')
          ?? cards.find(card => card.offer?.buildId === (state.corridor.buildId ?? preferredBuild))
          ?? cards.find(card => card.offer?.allyRole === (state.corridor.allyRoles.includes('sniper') ? 'control' : 'sniper'))
          ?? cards.sort((first, second) => first.x - second.x)[0];
      } else if (nearestZombie) aim = nearestZombie;

      // 提前量：主通道僵尸直线向左，按弹速粗略补偿。
      if (aim) {
        const flight = distance(aim, state.player) / Math.max(1, state.weapon?.bulletSpeed ?? 1000);
        const lead = Math.max(24, Math.min(1260, aim.x + (aim.vx ?? 0) * flight));
        const targetY = Math.max(32, Math.min(688, aim.y + (aim.vy ?? 0) * flight));
        await browser.move('GameScene', lead, targetY);
      }

      // —— 走位：被贴脸就上下拉开，否则回中线上半段避险 ——
      const threat = state.zombies.filter(zombie => distance({ x: zombie.x, y: zombie.y }, state.player) < 200)
        .sort((first, second) => distance(first, state.player) - distance(second, state.player))[0] ?? null;
      const warning = state.warnings?.find(warning => distance(warning, state.player) < warning.radius + 36);
      const incoming = state.projectiles?.find(projectile => {
        const speedSq = projectile.vx ** 2 + projectile.vy ** 2;
        if (speedSq === 0) return false;
        const travel = Math.max(0, Math.min(0.9, -((projectile.x - state.player.x) * projectile.vx + (projectile.y - state.player.y) * projectile.vy) / speedSq));
        return Math.hypot(projectile.x + projectile.vx * travel - state.player.x, projectile.y + projectile.vy * travel - state.player.y) < 50;
      });
      const danger = warning ?? incoming ?? threat ?? (boss && distance(boss, state.player) < 550 ? boss : null);
      if (danger && (escapeY === null || Math.abs(escapeY - state.player.y) < 30)) {
        escapeY = state.player.y < 160 ? 590 : state.player.y > 560 ? 130 : danger.y < state.player.y ? 590 : 130;
      }
      if (escapeY !== null && Math.abs(escapeY - state.player.y) >= 24) {
        const away = escapeY > state.player.y ? 'KeyS' : 'KeyW';
        await setKey(away === 'KeyW' ? 'KeyS' : 'KeyW', false);
        await setKey(away, true);
      } else {
        escapeY = null;
        await setKey('KeyW', false);
        await setKey('KeyS', false);
      }

      if (aim && !firing) { await browser.fire(true); firing = true; }
      if (!aim && firing) { await browser.fire(false); firing = false; }
      if (aim && state.weapon?.auto === false) { await sleep(90); await browser.fire(false); firing = false; }
      if (state.skill?.ready && (boss || cards.length > 0 || state.zombies.length >= 12)) await browser.tap('KeyE');
      if (!state.medicineUse && Date.now() - lastHealAt > 1500) {
        const hurt = state.player.maxHealth - state.player.health;
        let medicineKey = null;
        if (boss && !state.overTimeHeal && state.medicines?.energy_drink > 0 && state.player.health > state.player.maxHealth * 0.5) medicineKey = 'KeyC';
        else if (hurt >= (boss ? 12 : 30) && state.medicines?.bandage > 0) medicineKey = 'KeyZ';
        else if (hurt >= (boss ? 20 : 50) && state.medicines?.medkit > 0) medicineKey = 'KeyX';
        if (medicineKey) { await browser.tap(medicineKey); lastHealAt = Date.now(); }
      }
      if (state.corridor.bossesSpawned > observedBosses) {
        observedBosses = state.corridor.bossesSpawned;
        await browser.screenshot(`${capturePrefix}natural-boss-entry-${observedBosses}`);
      }
      if (state.corridor.bossesDefeated > observedBossKills) {
        observedBossKills = state.corridor.bossesDefeated;
        await browser.screenshot(`${capturePrefix}natural-boss-defeated-${observedBossKills}`);
      }

      const now = Date.now();
      if (now - lastSampleAt >= 1000) {
        lastSampleAt = now;
        samples.push({
          at: Math.round(state.corridor.elapsedMs),
          round: state.corridor.round,
          fps: Math.round(state.fps),
          phase: state.status.phaseIndex,
          score: state.score,
          kills: state.stats.kills,
          health: state.player.health,
          enemies: state.zombies.length,
          cards: state.cards.length,
          bonusProjectiles: state.corridor.bonusProjectiles,
          damageStacks: state.corridor.damageStacks,
          allies: state.corridor.alliesSummoned,
          buildId: state.corridor.buildId,
          buildLevel: state.corridor.buildLevel,
          allyRoles: state.corridor.allyRoles,
          boss: state.boss,
          shield: state.status.shield,
          shieldAbsorbed: state.corridor.shieldAbsorbed,
          barragesUsed: state.corridor.barragesUsed,
          bossesDefeated: state.corridor.bossesDefeated,
          elitesDefeated: state.corridor.elitesDefeated,
          elitesAlive: state.zombies.filter(zombie => zombie.elite).length,
          ownedWeapons: state.ownedWeapons,
          enhancements: state.enhancements,
          weaponId: state.weapon?.id,
          reloading: state.reloading,
          weaponStatuses: state.weaponStatuses,
          medicineUse: state.medicineUse,
          overTimeHeal: state.overTimeHeal,
          focus: aim?.kind ?? aim?.id ?? null,
          playerY: Math.round(state.player.y),
          nearestZombieX: nearestZombie ? nearestZombie.x : null,
        });
        if (samples.length % 15 === 0) console.log(JSON.stringify({ round: state.corridor.round, seconds: Math.round(state.corridor.elapsedMs / 1000), health: state.player.health, kills: state.stats.kills, bosses: state.corridor.bossesDefeated, weapon: state.weapon.id, fps: Math.round(state.fps) }));
      }
      const second = Math.floor((Date.now() - startedAt) / 1000);
      if (second > 0 && second % 30 === 0 && second !== lastScreenshotSecond) {
        lastScreenshotSecond = second;
        await browser.screenshot(`${capturePrefix}natural-t${String(second).padStart(3, '0')}`);
      }
      await sleep(90);
    }

    if (firing) await browser.fire(false);
    await setKey('KeyW', false);
    await setKey('KeyS', false);
    return selectionLog;
  };

  const selectionLog = await playRound(maxSeconds);

  const last = await snap();
  const ended = !running(last);
  if (ended) {
    await browser.wait("window.__GAME__.scene.isActive('CorridorResultScene')", '结算页', 15000);
    await sleep(400);
  }
  const texts = ended ? await browser.texts('CorridorResultScene') : [];
  const records = await browser.evaluate("(async () => { const { SaveManager, SAVE_KEYS } = await import('/src/systems/SaveManager.ts'); return SaveManager.load(SAVE_KEYS.corridorRecords, {}); })()");
  if (ended) await browser.screenshot('natural-result');

  const summary = {
    natural: true,
    ended,
    endReason: ended ? last.corridor.phase : 'time-cap',
    elapsedMs: Math.round(last.corridor.elapsedMs),
    score: last.score,
    kills: last.stats.kills,
    health: last.player.health,
    cardKills: last.corridor.cardKills,
    cardScore: last.corridor.cardScore,
    seed: last.corridor.seed,
    buildId: last.corridor.buildId,
    buildLevel: last.corridor.buildLevel,
    choicesMade: last.corridor.choicesMade,
    allyRoles: last.corridor.allyRoles,
    bonusProjectiles: last.corridor.bonusProjectiles,
    damageStacks: last.corridor.damageStacks,
    allies: last.corridor.alliesSummoned,
    bossesSpawned: last.corridor.bossesSpawned,
    bossesDefeated: last.corridor.bossesDefeated,
    elitesSpawned: last.corridor.elitesSpawned,
    elitesDefeated: last.corridor.elitesDefeated,
    ownedWeapons: last.ownedWeapons,
    enhancements: last.enhancements,
    selections: selectionLog,
    shieldAbsorbed: last.corridor.shieldAbsorbed,
    suppliesCollected: last.corridor.suppliesCollected,
    barragesUsed: last.corridor.barragesUsed,
    phases: phaseLog,
    cardMoments: cardLog,
    samples,
    records,
    resultTexts: texts.map(entry => entry.text),
  };
  await save('natural-summary.json', summary);
  if (process.argv[7] === '--continue-check') {
    assert.equal(ended, true, 'continuation check requires a completed result scene');
    assert.equal(last.corridor.phase, 'checkpoint', 'only a cleared checkpoint can continue');
    const beforeContinue = {
      round: last.corridor.round,
      score: last.score,
      ownedWeapons: last.ownedWeapons,
      enhancements: last.enhancements,
      allyRoles: last.corridor.allyRoles,
    };
    await browser.clickText('CorridorResultScene', '带队继续挑战');
    await browser.wait(
      'window.__GAME__.scene.isActive("GameScene") && window.__GAME__.scene.getScene("GameScene").getState().corridor?.round === ' + String(beforeContinue.round + 1),
      'continuation round starts',
      15000,
    );
    const continued = await snap();
    assert.equal(continued.corridor.phase, 'running');
    assert.equal(continued.score, beforeContinue.score, 'cumulative score is preserved');
    assert.deepEqual(continued.ownedWeapons, beforeContinue.ownedWeapons, 'arsenal is preserved');
    assert.deepEqual(continued.enhancements, beforeContinue.enhancements, 'enhancements are preserved');
    assert.deepEqual(continued.corridor.allyRoles, beforeContinue.allyRoles, 'team is preserved');
    await browser.screenshot('continuation-start');
    const continuedSelections = await playRound(60, continued.corridor.elapsedMs + 15000, 'continuation-');
    const progressed = await snap();
    assert.equal(progressed.corridor.round, beforeContinue.round + 1);
    assert.equal(progressed.corridor.phase, 'running');
    assert.ok(progressed.corridor.elapsedMs - continued.corridor.elapsedMs >= 15000, 'next round advances through real combat');
    assert.ok(progressed.stats.kills > continued.stats.kills, 'continued squad defeats naturally spawned enemies');
    assert.ok(progressed.score > continued.score, 'continued combat adds to cumulative score');
    assert.equal(browser.errors.length, 0, 'no browser exceptions during continuation');
    assert.equal(browser.failures.length, 0, 'no failed requests during continuation');
    await browser.screenshot('continuation-combat');
    await save('continuation-check.json', { passed: true, inputOnly: true, before: beforeContinue, after: continued, progressed, selections: continuedSelections });
  }
  console.log(JSON.stringify({ natural: summary.natural, ended: summary.ended, endReason: summary.endReason, elapsedMs: summary.elapsedMs, score: summary.score, kills: summary.kills, health: summary.health, bossesDefeated: summary.bossesDefeated, ownedWeapons: summary.ownedWeapons, continuationPassed: process.argv[7] === '--continue-check', errors: browser.errors.length, failedRequests: browser.failures.length }, null, 2));
} catch (error) {
  process.exitCode = 1;
  await save('natural-failure.json', { message: error.message, stack: error.stack, samples, phaseLog, cardLog, lastScore, snapshot: await snap().catch(() => null) });
  await browser.screenshot('natural-failure').catch(() => {});
  console.error(error);
} finally {
  await session.close();
}
