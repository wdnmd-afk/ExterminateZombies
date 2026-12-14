import { describe, expect, it } from 'vitest';
import {
  BossEncounterTracker,
  DamageEventBuffer,
  cloneCombatDiagnostics,
  createCombatDiagnostics,
  type CombatDiagnosticsInput,
  type PlayerDamageEvent,
} from '../src/systems/CombatDiagnostics';

function event(at: number): PlayerDamageEvent {
  return {
    at,
    wave: 1,
    source: 'melee',
    incomingAmount: 10,
    amount: 10,
    healthBefore: 100,
    healthAfter: 90,
    x: 640,
    y: 360,
  };
}

function diagnosticsInput(): CombatDiagnosticsInput {
  return {
    capturedAt: 1000,
    mode: 'endless',
    waveNumber: 8,
    gameEnded: false,
    pauseReason: null,
    player: {
      characterId: 'watcher',
      health: 80,
      maxHealth: 100,
      x: 640,
      y: 360,
      currentWeaponId: 'smg',
      ownedWeapons: ['smg', 'pistol'],
      ammoInMag: 20,
      ammoReserve: { light: 40, heavy: 0, shell: 0, explosive: 0, belt: 0, fuel: 0, energy: 0 },
    },
    wave: {
      waveIndex: 7,
      segmentIndex: 0,
      segmentCount: 1,
      concurrentCap: null,
      pendingInSegment: 3,
      state: 'spawning',
      endless: null,
    },
    overdrive: null,
    objects: {
      zombies: 6,
      bullets: 2,
      enemyProjectiles: 1,
      props: 4,
      damageNumbers: 1,
      corpses: 8,
      lingerZones: 1,
      enemyBlasts: 0,
    },
    activeEnemies: { walker: 4, lurker: 2 },
  };
}

describe('战斗诊断伤害环形记录', () => {
  it('保留按时间顺序排列的最近事件并淘汰最旧事件', () => {
    const buffer = new DamageEventBuffer(2);
    buffer.push(event(100));
    buffer.push(event(200));
    buffer.push(event(300));

    expect(buffer.snapshot().map((entry) => entry.at)).toEqual([200, 300]);
  });

  it('清空后可以安全复用', () => {
    const buffer = new DamageEventBuffer(2);
    buffer.push(event(100));
    buffer.clear();

    expect(buffer.snapshot()).toEqual([]);
  });

  it('快照与输入对象和环形记录保持隔离', () => {
    const buffer = new DamageEventBuffer(2);
    const damageEvent = event(100);
    const input = diagnosticsInput();
    buffer.push(damageEvent);

    const snapshot = createCombatDiagnostics(buffer, input);
    damageEvent.healthAfter = 1;
    input.player.ammoReserve.light = 0;
    input.player.ownedWeapons.length = 0;
    input.activeEnemies.walker = 0;
    input.wave.endless = {
      kind: 'swarm',
      chapter: 1,
      chapterWave: 4,
      label: '尸潮',
      title: 'HORDE WAVE',
      subtitle: '维持连杀，释放持续火力',
      accent: 0xef7f3d,
    };

    expect(snapshot.damageEvents[0]?.healthAfter).toBe(90);
    expect(snapshot.player.ammoReserve.light).toBe(40);
    expect(snapshot.player.ownedWeapons).toEqual(['smg', 'pistol']);
    expect(snapshot.activeEnemies.walker).toBe(4);
    expect(snapshot.wave.endless).toBeNull();
  });

  it('返回终局快照的深复制，外部修改不会污染保留证据', () => {
    const buffer = new DamageEventBuffer(2);
    buffer.push(event(100));
    const frozen = createCombatDiagnostics(buffer, diagnosticsInput());
    const copy = cloneCombatDiagnostics(frozen);

    copy.player.ammoReserve.light = 0;
    copy.player.ownedWeapons.length = 0;
    copy.activeEnemies.walker = 0;
    copy.damageEvents[0]!.healthAfter = 1;
    copy.wave.endless = {
      kind: 'boss',
      chapter: 2,
      chapterWave: 10,
      label: '首领',
      title: 'BOSS WAVE',
      subtitle: '章节首领率领护卫进入战场',
      accent: 0xff6f4a,
    };

    expect(frozen.player.ammoReserve.light).toBe(40);
    expect(frozen.player.ownedWeapons).toEqual(['smg', 'pistol']);
    expect(frozen.activeEnemies.walker).toBe(4);
    expect(frozen.damageEvents[0]?.healthAfter).toBe(90);
    expect(frozen.wave.endless).toBeNull();
  });
});

describe('Boss 阶段精确计时与战役诊断隔离', () => {
  it('按不含暂停的战斗计时准确拆出三阶段时长与总时长，并支持重开清零', () => {
    const tracker = new BossEncounterTracker();
    expect(tracker.snapshot()).toBeNull();

    tracker.recordSpawn('matriarch_boss', 100_000);
    tracker.recordPhaseTransition(2, '母巢苏醒', 112_500);
    tracker.recordPhaseTransition(2, '母巢苏醒', 113_000); // 重复阶段应忽略
    tracker.recordPhaseTransition(3, '母巢产卵', 124_000);
    tracker.recordDefeat(133_200);
    tracker.recordDefeat(140_000); // 重复击杀应忽略

    expect(tracker.snapshot()).toEqual({
      bossType: 'matriarch_boss',
      spawnedAtMs: 100_000,
      defeatedAtMs: 133_200,
      phaseTransitions: [
        { phase: 2, label: '母巢苏醒', atMs: 112_500 },
        { phase: 3, label: '母巢产卵', atMs: 124_000 },
      ],
      phaseDurationsMs: [12_500, 11_500, 9_200],
      totalDurationMs: 33_200,
    });

    tracker.reset();
    expect(tracker.snapshot()).toBeNull();
  });

  it('cloneCombatDiagnostics 深复制 bossEncounter 与 campaignBalance，防止外部改写污染终局证据', () => {
    const buffer = new DamageEventBuffer(2);
    const tracker = new BossEncounterTracker();
    tracker.recordSpawn('hunter_boss', 50_000);
    tracker.recordDefeat(68_000);

    const frozen = createCombatDiagnostics(buffer, {
      ...diagnosticsInput(),
      mode: 'level',
      bossEncounter: tracker.snapshot(),
      campaignBalance: {
        levelId: 'level_25',
        randomEnhancementDropsGranted: 6,
        randomEnhancementCap: 7,
        enhancementDropScale: 0.35,
        medicineDropScale: 0.4,
        medicinePityTriggers: 1,
        spawnSideCounts: [12, 15, 13, 14],
      },
    });
    const copy = cloneCombatDiagnostics(frozen);
    copy.bossEncounter!.phaseDurationsMs[0] = 0;
    copy.campaignBalance!.spawnSideCounts[0] = 999;

    expect(frozen.bossEncounter?.phaseDurationsMs).toEqual([18_000]);
    expect(frozen.campaignBalance?.spawnSideCounts).toEqual([12, 15, 13, 14]);
  });
});
