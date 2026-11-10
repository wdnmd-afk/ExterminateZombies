import Phaser from 'phaser';
import { DEPTH, GAME_WIDTH } from '../constants';
import {
  CORRIDOR_BAND_JITTER,
  CORRIDOR_BOSSES,
  CORRIDOR_BOSS_INTERVAL_MS,
  CORRIDOR_BOSS_WARNING_MS,
  CORRIDOR_BOSS_BREATHER_MS,
  CORRIDOR_BOSS_ESCORT_FACTOR,
  CORRIDOR_FIRST_BOSS_MS,
  CORRIDOR_BREACH_X,
  CORRIDOR_ENEMY_CAP,
  CORRIDOR_FIRST_SPAWN_MS,
  CORRIDOR_ITEM_CARD_FIRST_AT_MS,
  CORRIDOR_ITEM_CARD_INTERVAL_MS,
  CORRIDOR_ALLY_CARD_FIRST_AT_MS,
  CORRIDOR_ALLY_CARD_INTERVAL_MS,
  CORRIDOR_LANE,
  CORRIDOR_PHASES,
  CORRIDOR_SPAWN_X,
  CORRIDOR_SURGE_COUNT,
  CORRIDOR_SURGE_GAP_MS,
  CORRIDOR_SURGE_INTERVAL_MS,
  CORRIDOR_SURGE_START_MS,
  getCorridorHealthScaling,
  type CorridorCardKind,
  type CorridorRewardLane,
} from '../config/corridor';
import { isBossZombie, ZOMBIES, type ZombieId } from '../config/zombies';
import type { ZombieScaling } from '../config/types';
import type { Zombie } from '../entities/Zombie';
import { UI_FONT_FAMILY } from '../ui/fonts';
import {
  finishCorridor,
  isCorridorRunning,
  resolveCorridorPhase,
  resolveCorridorRewardKind,
  type CorridorPhaseSummary,
  type CorridorRun,
} from './CorridorRules';

interface CorridorHooks {
  scene: Phaser.Scene;
  run: CorridorRun;
  spawn: (id: ZombieId, position: { x: number; y: number }, scaling?: ZombieScaling) => Zombie;
  enemyCount: () => number;
  /** 只读僵尸列表,供突破扫描。 */
  getActiveZombies: () => readonly Zombie[];
  /** 请求往对应通道投一张卡;返回 false 表示池满或被拒。 */
  spawnCard: (kind: CorridorCardKind, lane?: CorridorRewardLane) => boolean;
  getPlayerPosition: () => { x: number; y: number };
  onBossSpawn: (boss: Zombie) => void;
  onBossDefeated: (boss: Zombie) => void;
  announce: (title: string, detail: string) => void;
  /** 有一只僵尸越过了突破线;GameScene 负责终局。 */
  onBreach: (zombie: Zombie) => void;
}

/**
 * 通道模式战场编排器(镜像 `FrenzyDirector`)。
 *
 * 全部节奏钟读 `run.elapsedMs`,而这个钟只在战场未冻结的帧里推进,
 * 所以暂停/抽卡冻结时刷怪与涌浪天然停摆,不需要 shiftTimers 一类的补偿。
 */
export class CorridorDirector {
  private nextSpawnAt = CORRIDOR_FIRST_SPAWN_MS;
  private spawnIndex = 0;
  private nextSurgeAt = CORRIDOR_SURGE_START_MS;
  private surgeQueue = 0;
  private nextSurgeSpawnAt = 0;
  private nextItemCardAt = CORRIDOR_ITEM_CARD_FIRST_AT_MS;
  private nextAllyCardAt = CORRIDOR_ALLY_CARD_FIRST_AT_MS;
  private itemCardSerial = 0;
  private supportCardSerial = 0;
  private nextBossAt = CORRIDOR_FIRST_BOSS_MS;
  private bossIndex = 0;
  private bossWarning = false;
  private activeBoss: Zombie | null = null;
  private bossPriorityUntilMs = 0;
  private announcedPhase: number;
  private breachAnnounced = false;

  constructor(private readonly hooks: CorridorHooks) {
    this.announcedPhase = 0;
  }

  start(): void {
    const phase = CORRIDOR_PHASES[0];
    this.nextSpawnAt = CORRIDOR_FIRST_SPAWN_MS;
    this.hooks.announce('通道防线 · 无尽尸潮', '守住主通道,漏一只即失败;打穿漂移卡拿火力');
    if (phase) this.hooks.announce(`第 1 阶段 · ${phase.name}`, '密集尸潮压境 · 打穿奖励卡，召集左右队友');
  }

  update(): void {
    const { run } = this.hooks;
    if (!isCorridorRunning(run)) return;
    this.updateBoss();
    this.announcePhaseChanged();
    this.updateSpawning();
    this.updateSurge();
    this.updateCards();
    this.updateBreach();
  }

  /**
   * 主通道僵尸永远朝突破点行军:直线冲刺在两点之间天然贴着通道中线,
   * 拼 separation 不至于跨界。
   */
  getSeekTarget(zombie: Zombie): { x: number; y: number } {
    if (isBossZombie(zombie.def.id)) return this.hooks.getPlayerPosition();
    return { x: CORRIDOR_BREACH_X, y: CORRIDOR_LANE.main.centerY };
  }

  /**
   * 行军目标点（与 `getSeekTarget` 同值）。
   *
   * 注意：**目前没有被运行时调用**。技能（冲刺/远程）仍以玩家为目标，见
   * `GameScene.updateZombies` 的说明——把技能目标也钉在这里会让远程敌人朝墙开火。
   * 保留该访问器是为了探针与后续「让技能留在通道内」的调整，不要误以为它已生效。
   */
  getAbilityTarget(): { x: number; y: number } {
    return { x: CORRIDOR_BREACH_X, y: CORRIDOR_LANE.main.centerY };
  }

  /** HUD 读的当前阶段摘要。 */
  getPhaseSummary(): CorridorPhaseSummary {
    return resolveCorridorPhase(this.hooks.run.elapsedMs);
  }

  destroy(): void {
    this.breachAnnounced = true;
    this.activeBoss = null;
  }

  onDeath(zombie: Zombie): void {
    if (zombie !== this.activeBoss || !isCorridorRunning(this.hooks.run)) return;
    this.activeBoss = null;
    this.hooks.run.bossesDefeated += 1;
    this.bossPriorityUntilMs = this.hooks.run.elapsedMs + 2000;
    this.nextBossAt = Math.max(this.nextBossAt, this.hooks.run.elapsedMs + CORRIDOR_BOSS_BREATHER_MS);
    this.hooks.onBossDefeated(zombie);
  }

  private updateBoss(): void {
    if (this.activeBoss) return;
    const { run } = this.hooks;
    const encounter = CORRIDOR_BOSSES[this.bossIndex % CORRIDOR_BOSSES.length];
    if (!this.bossWarning && run.elapsedMs >= this.nextBossAt - CORRIDOR_BOSS_WARNING_MS) {
      this.bossWarning = true;
      this.bossPriorityUntilMs = this.nextBossAt + CORRIDOR_BOSS_WARNING_MS;
      this.hooks.announce('首领来袭', `${ZOMBIES[encounter.id].name}进场 · 首领会跨道追击，准备换位`);
    }
    if (run.elapsedMs < this.nextBossAt || this.hooks.enemyCount() >= CORRIDOR_ENEMY_CAP) return;
    const cycle = Math.floor(this.bossIndex / CORRIDOR_BOSSES.length);
    this.activeBoss = this.hooks.spawn(encounter.id, { x: CORRIDOR_SPAWN_X, y: CORRIDOR_LANE.main.centerY }, {
      healthMultiplier: encounter.healthMultiplier * (1 + cycle * 0.35),
      damageMultiplier: Math.min(1.8, encounter.damageMultiplier + cycle * 0.1),
      movementMultiplier: encounter.movementMultiplier,
    });
    run.bossesSpawned += 1;
    this.bossPriorityUntilMs = run.elapsedMs + CORRIDOR_BOSS_WARNING_MS;
    this.bossIndex += 1;
    this.bossWarning = false;
    this.nextBossAt = run.elapsedMs + CORRIDOR_BOSS_INTERVAL_MS;
    this.hooks.onBossSpawn(this.activeBoss);
  }

  private announcePhaseChanged(): void {
    const summary = this.getPhaseSummary();
    if (summary.index === this.announcedPhase) return;
    this.announcedPhase = summary.index;
    if (this.hooks.run.elapsedMs >= this.bossPriorityUntilMs) this.hooks.announce(`第 ${summary.index + 1} 阶段 · ${summary.name}`, '尸潮构成升级,注意通道密度');
  }

  private updateSpawning(): void {
    const { run } = this.hooks;
    const summary = resolveCorridorPhase(run.elapsedMs);
    if (run.elapsedMs < this.nextSpawnAt) return;
    this.nextSpawnAt = run.elapsedMs + summary.phase.intervalMs;
    const count = this.activeBoss ? Math.ceil(summary.phase.batchSize * CORRIDOR_BOSS_ESCORT_FACTOR) : summary.phase.batchSize;
    for (let index = 0; index < count; index += 1) {
      if (this.hooks.enemyCount() >= CORRIDOR_ENEMY_CAP - (this.activeBoss ? 0 : 1)) return;
      this.spawnFromPhase(summary.phase.weights);
    }
  }

  private updateSurge(): void {
    const { run } = this.hooks;
    if (run.elapsedMs >= this.nextSurgeAt) {
      this.nextSurgeAt = run.elapsedMs + CORRIDOR_SURGE_INTERVAL_MS;
      this.surgeQueue = this.activeBoss ? Math.ceil(CORRIDOR_SURGE_COUNT * CORRIDOR_BOSS_ESCORT_FACTOR) : CORRIDOR_SURGE_COUNT;
      this.nextSurgeSpawnAt = run.elapsedMs;
      if (run.elapsedMs >= this.bossPriorityUntilMs) this.hooks.announce('尸潮涌浪', '密集行军将穿过主通道,守住缺口');
    }
    if (this.surgeQueue <= 0 || run.elapsedMs < this.nextSurgeSpawnAt) return;
    this.nextSurgeSpawnAt = run.elapsedMs + CORRIDOR_SURGE_GAP_MS;
    this.surgeQueue -= 1;
    if (this.hooks.enemyCount() < CORRIDOR_ENEMY_CAP - (this.activeBoss ? 0 : 1)) {
      this.spawnAt('walker');
    }
  }

  private updateCards(): void {
    const { run } = this.hooks;
    if (run.elapsedMs >= this.nextItemCardAt) {
      this.nextItemCardAt = run.elapsedMs + CORRIDOR_ITEM_CARD_INTERVAL_MS;
      this.requestItemCard();
    }
    if (run.elapsedMs >= this.nextAllyCardAt) {
      this.nextAllyCardAt = run.elapsedMs + CORRIDOR_ALLY_CARD_INTERVAL_MS;
      const fallback = this.supportCardSerial % 2 === 0 ? 'barrage' : 'supply';
      const kind = resolveCorridorRewardKind('ally', run, true, fallback);
      if (this.hooks.spawnCard(kind, 'ally') && kind !== 'ally') this.supportCardSerial += 1;
    }
  }

  /** 道具通道均匀轮转四类卡;被拒(池满)不消耗序列,下一轮重试同一类。 */
  private requestItemCard(): void {
    const kinds: readonly CorridorCardKind[] = ['projectile', 'weapon', 'damage', 'supply'];
    const kind = resolveCorridorRewardKind(kinds[this.itemCardSerial % kinds.length], this.hooks.run, true, this.itemCardSerial % 2 === 0 ? 'barrage' : 'supply');
    if (this.hooks.spawnCard(kind, 'item')) {
      this.itemCardSerial += 1;
    }
  }

  private updateBreach(): void {
    if (this.breachAnnounced) return;
    if (this.hooks.enemyCount() <= 0) return;
    // 突破扫描交给 GameScene 的僵尸遍历太远;直接扫池是 O(cap),可接受。
    for (const zombie of this.hooks.getActiveZombies()) {
      if (!zombie.active || isBossZombie(zombie.def.id)) continue;
      if (zombie.x <= CORRIDOR_BREACH_X) {
        this.breachAnnounced = true;
        finishCorridor(this.hooks.run, 'breached');
        this.hooks.onBreach(zombie);
        return;
      }
    }
  }

  private spawnFromPhase(weights: Readonly<Record<string, number>>): void {
    const id = pickWeighted(weights, this.spawnIndex);
    this.spawnAt(id);
  }

  private spawnAt(id: ZombieId): void {
    const serial = this.spawnIndex++;
    const jitter = ((serial * 137 + 41) % (CORRIDOR_BAND_JITTER * 2 + 1)) - CORRIDOR_BAND_JITTER;
    const scaling: ZombieScaling = {
      healthMultiplier: getCorridorHealthScaling(this.hooks.run.elapsedMs),
      damageMultiplier: 1,
    };
    this.hooks.spawn(id, {
      x: CORRIDOR_SPAWN_X,
      y: CORRIDOR_LANE.main.centerY + jitter,
    }, scaling);
  }
}

function pickWeighted(weights: Readonly<Record<string, number>>, serial: number): ZombieId {
  // 确定性轮转而不是 Math.random:同一阶段内连刷的组合可复现,难度评审能对上数。
  const entries = Object.entries(weights);
  const spin = (serial * 733 + 211) % 1000;
  let accumulator = 0;
  for (const [id, weight] of entries) {
    accumulator += weight * 1000;
    if (spin < accumulator) return id as ZombieId;
  }
  const fallback = entries[entries.length - 1];
  return (fallback ? fallback[0] : 'walker') as ZombieId;
}

/** 右缘刷怪传送门的静态读数(带内对齐检查),只在调试面板用。 */
export const CORRIDOR_SPAWN_PORTAL_X = GAME_WIDTH - 8;
export const CORRIDOR_SPAWN_MARKER_DEPTH = DEPTH.effect;
export const CORRIDOR_PHASE_FONT = UI_FONT_FAMILY;
