import Phaser from 'phaser';
import type { AmmoType, LingerDef, SlowOnHitDef, WeaponDef } from '../config/types';
import { type WeaponId } from '../config/weapons';
import { MAX_WEAPON_LOADOUT_SIZE } from '../config/loadout';
import type { GameState } from './GameState';
import type { Bullet } from '../entities/Bullet';
import type { ObjectPool } from '../utils/ObjectPool';
import type { Player } from '../entities/Player';
import { degToRad, randRange } from '../utils/math';
import { EVENTS } from '../constants';
import { EnhancementManager } from './EnhancementManager';
import { isEndlessOverdriveAmmoFree } from './EndlessModePolicy';
import { frenzyAmmoFree, frenzyDamageMultiplier } from './FrenzyRules';
import { getCorridorFireRateFactor, resolveCorridorShotBudget, resolveCorridorVolleyBonus, resolveCorridorWeapon } from './CorridorRules';
import { WEAPON_RELOAD_EVENTS } from '../config/audio';
import { createEmptyAmmoAlert } from '../config/combatAlerts';
import { SoundManager } from './SoundManager';
import { isWeaponUsable as resolveWeaponUsable } from './AmmoSupplyRules';
import {
  advanceBraceRatio,
  resolveBraceRampMs,
  resolveSpinUpFireRate,
  resolveSpreadMultiplier,
  resolveWeaponMobilityMultiplier,
} from './WeaponCombatRules';
import { resolveWeaponVolley } from './EnhancementCombatRules';
import { isDeveloperCheatEnabled } from './DeveloperCheats';
import { getCharacterDef } from '../config/characters';
import {
  resolveHeadshotChance,
  resolveMovementPenalty,
  resolveWeaponDamageMultiplier,
  scalePlayerEffect,
} from './CharacterCombatRules';
import {
  isSkillActive,
  skillFireRateFactor,
  skillHeadshotMultiplierBonus,
  skillPenetrationBonus,
  skillSuppressesAmmoCost,
} from './CharacterSkillRules';

export interface WeaponFireFeedback {
  x: number;
  y: number;
  angle: number;
  color: number;
  pellets: number;
  burstCount: number;
  ammoChainTriggered: boolean;
  /** 扇形持续攻击的击发：只是在扣燃料，表现层不该再画枪口闪光与弹道拖尾。 */
  coneAttack: boolean;
}

/**
 * 扇形武器在当前帧真正生效的攻击参数，`null` 表示这一帧没有喷火。
 * 由 `FlameConeSystem` 每帧读取来画火焰并按每秒伤害结算。
 * 伤害相关的数值已经乘过角色与弹匣倍率，消费方直接用即可。
 */
export interface ActiveConeAttack {
  weaponId: WeaponId;
  range: number;
  /** 扇形总张角(度)。 */
  angle: number;
  damagePerSecond: number;
  tickRate: number;
  color: number;
  /** 扇形内周期性刷新的残留地火；缺省不留。 */
  linger: LingerDef | null;
  /** 扇形命中附加的减速；缺省不减速。冷冻喷射器用它替代喷火器的持续伤害。 */
  slow: SlowOnHitDef | null;
}

export interface WeaponReloadStatus {
  weaponId: WeaponId;
  remaining: number;
  total: number;
  progress: number;
}

/** 当前武器负重对机动性的影响。`load` 是给表现层用的 0~ 的"被拖慢了多少"。 */
export interface WeaponMobilityStatus {
  /** 移速倍率 0.3~1。 */
  multiplier: number;
  /** 架枪进度 0~1。 */
  braceRatio: number;
  /** `1 - multiplier`，HUD 文案与角色阴影直接读它。 */
  load: number;
}

export interface WeaponStatus {
  weaponId: WeaponId;
  ammoInMag: number;
  ammoReserve: number;
  infiniteAmmo: boolean;
  usable: boolean;
  reloading: boolean;
  reloadProgress: number;
}

/**
 * 武器系统。管当前武器的射速冷却、弹匣、换弹、切枪。
 * 开火时按 pellets 循环、以 spread 随机散射,从枪口生成子弹(走子弹池)。
 * 弹药/弹匣状态都写在 GameState.player,HUD 通过事件同步。
 */
export class WeaponManager {
  private scene: Phaser.Scene;
  private state: GameState;
  private bulletPool: ObjectPool<Bullet>;

  private lastFireAt = -Infinity;
  private reloadingUntil = 0;
  private reloadEvent: Phaser.Time.TimerEvent | null = null;
  private reloadToken = 0;
  private reloadingWeaponId: WeaponId | null = null;
  private reloadStartedAt = 0;
  private reloadDuration = 0;
  /** 同一轮空弹状态只提示一次，避免自动武器持续按住时每帧刷新警报。 */
  private emptyAlertWeaponId: WeaponId | null = null;
  /** Trigger hold start for spin-up weapons. Null means the barrels are at rest. */
  private triggerHeldSince: number | null = null;
  /**
   * 架枪进度 0~1，驱动持续开火的移速衰减。
   * 用 delta 累加而不是读 `triggerHeldSince`：松扳机后要按 `BRACE_RECOVERY_FACTOR` 平滑回落，
   * 时间戳表达不了"回落中"这个状态。也因此它不需要参与 `shiftTimers`（说明见 `updateMobility`）。
   */
  private braceRatio = 0;
  /** 弹链按武器独立计数；未激活弹链时归零，保证拿卡后从第 1 发开始计算。 */
  private readonly shotCounters: Partial<Record<WeaponId, number>> = {};
  /** 本帧扳机是否按住。扇形火焰按帧存在，不能跟着射速冷却一闪一闪。 */
  private coneFiring = false;
  private activeCone: ActiveConeAttack | null = null;
  /**
   * 蓄力起始时间；`null` 表示没在蓄力。
   *
   * 与 `triggerHeldSince` 分开：后者服务于加特林预热（松手立刻回落、按住即累积），
   * 而蓄力必须在**松手那一帧**仍然可读，否则算不出这一发的强度。
   */
  private chargeStartedAt: number | null = null;
  /** 上一帧扳机状态，用于检出「松手」这个边沿。 */
  private wasFireHeld = false;
  /**
   * 有效武器定义缓存：同一帧内 `updateMobility` / `resolveFire` / `tryFire` / `resolveActiveCone`
   * 会多次读取有效定义，按强化集合内容与通道构筑状态自动失效，避免每秒数百次深克隆。
   */
  private readonly weaponDefCache = new Map<WeaponId, WeaponDef>();
  private cachedEnhancementIds: string[] = [];
  private cachedMode: GameState['mode'] | null = null;
  private cachedCorridorBuildId: string | null = null;
  private cachedCorridorBuildLevel = 0;

  constructor(scene: Phaser.Scene, state: GameState, bulletPool: ObjectPool<Bullet>) {
    this.scene = scene;
    this.state = state;
    this.bulletPool = bulletPool;
  }

  private syncWeaponDefCache(): void {
    const enhancements = this.state.player.activeEnhancements;
    const mode = this.state.mode;
    const corridorBuildId = mode === 'corridor' ? (this.state.corridor?.buildId ?? null) : null;
    const corridorBuildLevel = mode === 'corridor' ? (this.state.corridor?.buildLevel ?? 0) : 0;

    let unchanged = this.cachedMode === mode
      && this.cachedCorridorBuildId === corridorBuildId
      && this.cachedCorridorBuildLevel === corridorBuildLevel
      && this.cachedEnhancementIds.length === enhancements.size;

    if (unchanged) {
      for (let i = 0; i < this.cachedEnhancementIds.length; i += 1) {
        if (!enhancements.has(this.cachedEnhancementIds[i])) {
          unchanged = false;
          break;
        }
      }
    }
    if (unchanged) return;

    this.weaponDefCache.clear();
    this.cachedMode = mode;
    this.cachedCorridorBuildId = corridorBuildId;
    this.cachedCorridorBuildLevel = corridorBuildLevel;
    this.cachedEnhancementIds = [...enhancements];
  }

  private getEffectiveWeaponDef(weaponId: WeaponId): WeaponDef {
    this.syncWeaponDefCache();
    const cached = this.weaponDefCache.get(weaponId);
    if (cached) return cached;

    const weapon = EnhancementManager.resolveWeaponDef(weaponId, this.state.player.activeEnhancements);
    const resolved = this.state.mode === 'corridor' ? resolveCorridorWeapon(weapon, this.state.corridor) : weapon;
    this.weaponDefCache.set(weaponId, resolved);
    return resolved;
  }

  private get current(): WeaponDef {
    return this.getEffectiveWeaponDef(this.state.player.currentWeaponId);
  }

  get isReloading(): boolean {
    return this.reloadingWeaponId !== null && this.scene.time.now < this.reloadingUntil;
  }

  getReloadStatus(): WeaponReloadStatus | null {
    if (!this.isReloading || !this.reloadingWeaponId || this.reloadDuration <= 0) return null;
    const remaining = Math.max(0, this.reloadingUntil - this.scene.time.now);
    return {
      weaponId: this.reloadingWeaponId,
      remaining,
      total: this.reloadDuration,
      progress: Phaser.Math.Clamp((this.scene.time.now - this.reloadStartedAt) / this.reloadDuration, 0, 1),
    };
  }

  /**
   * 推进架枪进度并返回当前负重状态。
   *
   * 必须在 `Player.update` **之前**调用：负重要当帧生效，否则移速会慢一帧，
   * 在 4.2 秒换弹这种长窗口里表现为"松手后还会多滑一下"。
   *
   * 用 delta 而不是 `scene.time.now`：战场冻结（选卡）时 `GameScene.update` 直接 early-return，
   * 一帧 delta 都进不来，所以架枪进度天然不需要像 `reloadingUntil` 那样参与 `shiftTimers`。
   */
  updateMobility(deltaMs: number, firing: boolean): WeaponMobilityStatus {
    const w = this.current;
    // 三个条件缺一不可：
    // 换弹时枪没在转，进度必须回落，否则换完弹会带着上一轮的转速惩罚继续跑；
    // 空弹匣按住扳机只是空响，不该付架枪的机动代价（弹链打空后很容易出现）。
    const hasAmmo = (this.state.player.ammoInMag[this.state.player.currentWeaponId] ?? 0) > 0;
    const bracing = firing
      && hasAmmo
      && !this.isReloading
      && w.mobility?.sustainedFire !== undefined;
    this.braceRatio = advanceBraceRatio(
      this.braceRatio,
      deltaMs,
      resolveBraceRampMs(w.mobility, w.spinUp),
      bracing,
    );
    const multiplier = resolveWeaponMobilityMultiplier(w.mobility, {
      reloading: this.isReloading,
      braceRatio: this.braceRatio,
    });
    return { multiplier, braceRatio: this.braceRatio, load: 1 - multiplier };
  }

  /** 当前负重移速倍率。命名与 `MedicineManager.getMoveSpeedMultiplier` 对齐。 */
  getMoveSpeedMultiplier(): number {
    return resolveWeaponMobilityMultiplier(this.current.mobility, {
      reloading: this.isReloading,
      braceRatio: this.braceRatio,
    });
  }

  /**
   * 把射击冷却与换弹截止时间整体后移 `offset` 毫秒，供战场解除冻结时调用。
   * 换弹的 `delayedCall` 用累计 elapsed 计时、已被 `timeScale = 0` 冻住，
   * 但 `reloadingUntil` 是绝对时间点，不平移就会出现「HUD 显示已换好、回调其实还没跑」。
   * `lastFireAt` 初值是 -Infinity，加法后仍是 -Infinity，无需额外判断。
   */
  shiftTimers(offset: number): void {
    this.lastFireAt += offset;
    if (this.triggerHeldSince !== null) this.triggerHeldSince += offset;
    // 蓄力同样是绝对时间点：抽卡冻结 10 秒回来不该白送一发满蓄力。
    if (this.chargeStartedAt !== null) this.chargeStartedAt += offset;
    if (this.reloadingWeaponId) {
      this.reloadStartedAt += offset;
      this.reloadingUntil += offset;
    }
  }

  update(now: number, player: Player, fireHeld: boolean, fireJustPressed: boolean): WeaponFireFeedback | null {
    const feedback = this.resolveFire(now, player, fireHeld, fireJustPressed);
    // 扇形攻击不由击发事件驱动伤害，必须每帧重新回答「火现在还在不在喷」。
    this.activeCone = this.resolveActiveCone(now);
    return feedback;
  }

  /** 当前帧生效的扇形攻击参数。非扇形武器、松扳机、空弹匣或换弹中都返回 `null`。 */
  getActiveCone(): ActiveConeAttack | null {
    return this.activeCone;
  }

  private resolveActiveCone(now: number): ActiveConeAttack | null {
    const w = this.current;
    if (!w.coneAttack || !this.coneFiring || this.isReloading) return null;
    const weaponId = this.state.player.currentWeaponId;
    const mag = this.state.player.ammoInMag[weaponId] ?? 0;
    if (mag <= 0) return null;
    const damageMultiplier = this.resolvePlayerDamageMultiplier(w, mag, now);
    return {
      weaponId,
      range: w.coneAttack.range,
      angle: w.coneAttack.angle,
      damagePerSecond: w.coneAttack.damagePerSecond * damageMultiplier,
      tickRate: w.coneAttack.tickRate,
      color: w.color,
      linger: w.impactLinger
        ? {
            ...w.impactLinger,
            tickDamage: w.impactLinger.tickDamage === undefined
              ? undefined
              : w.impactLinger.tickDamage * damageMultiplier,
          }
        : null,
      slow: w.slowOnHit ?? null,
    };
  }

  private resolveFire(
    now: number,
    player: Player,
    fireHeld: boolean,
    fireJustPressed: boolean,
  ): WeaponFireFeedback | null {
    const w = this.current;
    // 蓄力武器改为「松开击发」：按住只累积，松手那一刻结算一次。
    // 不能沿用 `fireJustPressed`，否则按下即发，蓄力永远是 0。
    const wantFire = w.chargeShot
      ? this.wasFireHeld && !fireHeld
      : w.auto ? fireHeld : fireJustPressed;
    if (w.chargeShot) {
      if (this.isReloading) {
        // 换弹中不累积蓄力：枪还没装好，蓄力条会骗人。也必须在这里**清掉**已有蓄力，
        // 否则"蓄一半→触发换弹→松手→再按"会让下一发继承换弹前的起始时刻，
        // 凭空得到一发满蓄力。
        this.chargeStartedAt = null;
      } else if (fireHeld && this.chargeStartedAt === null) {
        this.chargeStartedAt = now;
      }
      // 松手不在这里清：`tryFire` 要读它算出这一发的强度，读完自己清。
    } else {
      this.chargeStartedAt = null;
    }
    this.wasFireHeld = fireHeld;
    // 扇形火焰只要按住扳机就该持续存在，不能被射速冷却切成断续的一段段。
    this.coneFiring = w.auto ? fireHeld : false;
    if (!wantFire || this.isReloading || !w.spinUp) {
      this.triggerHeldSince = null;
    } else if (this.triggerHeldSince === null) {
      this.triggerHeldSince = now;
    }
    if (this.isReloading) {
      // 逐发填装可以被开火打断并保留已装的弹：这正是它相对整弹匣换弹的取舍空间。
      // 整弹匣换弹保持原行为，必须装完才能开火。
      if (!wantFire || w.reloadMode !== 'shell') return null;
      if ((this.state.player.ammoInMag[this.state.player.currentWeaponId] ?? 0) <= 0) return null;
      this.cancelReload();
      this.emitAmmo();
    }
    return wantFire ? this.tryFire(now, player) : null;
  }

  private tryFire(now: number, player: Player): WeaponFireFeedback | null {
    const w = this.current;
    const corridor = this.state.mode === 'corridor' ? this.state.corridor : undefined;
    const heldMs = this.triggerHeldSince === null ? 0 : now - this.triggerHeldSince;
    const character = getCharacterDef(this.state.player.characterId);
    const skillActive = isSkillActive(this.state.player.characterSkill, now);
    // 技能射速倍率乘在预热曲线之后：过载不该把加特林的预热过程一起跳过，
    // 它加速的是「已经转起来之后」的射速。
    const fireRate = resolveSpinUpFireRate(w.fireRate, w.spinUp, heldMs)
      * skillFireRateFactor(character.active, skillActive)
      * getCorridorFireRateFactor(corridor);
    if (now - this.lastFireAt < fireRate) return null;

    const mag = this.state.player.ammoInMag[this.state.player.currentWeaponId] ?? 0;
    // 每次击发消耗的弹药数。三连发步枪与双持乌兹一次扣多发，因此"还能不能开火"
    // 不是 `mag > 0` 而是 `mag >= ammoPerShot`：弹匣剩 2 发的 M16A4 打不出一次三连发。
    // 弹匣容量已按此配平（30 发 = 10 次点射），不需要额外补偿。
    const ammoPerShot = Math.max(1, Math.floor(w.ammoPerShot ?? 1));
    if (mag < ammoPerShot) {
      if (this.emptyAlertWeaponId !== this.state.player.currentWeaponId) {
        this.emptyAlertWeaponId = this.state.player.currentWeaponId;
        const emptyEvents = this.state.stats.weaponEmptyEvents;
        const currentId = this.state.player.currentWeaponId;
        emptyEvents[currentId] = (emptyEvents[currentId] ?? 0) + 1;
        SoundManager.play('empty');
        this.scene.events.emit(
          EVENTS.combatAlert,
          createEmptyAmmoAlert(this.reserveForWeapon(w) > 0),
        );
      }
      this.reload();
      return null;
    }

    this.emptyAlertWeaponId = null;
    this.lastFireAt = now;
    player.prepareForShot();
    const muzzle = player.getMuzzle();
    // 武器移动适性与角色被动共同决定承受比例，疾行者只削减额外散射，不改基础散射。
    const movementPenalty = resolveMovementPenalty(character, w.movementPenalty);
    const spreadMultiplier = resolveSpreadMultiplier(movementPenalty, player.isMoving());
    const effectiveSpread = w.spread * spreadMultiplier;
    const weaponId = this.state.player.currentWeaponId;
    const shotNumber = w.ammoChain ? (this.shotCounters[weaponId] ?? 0) + 1 : 1;
    this.shotCounters[weaponId] = w.ammoChain ? shotNumber : 0;
    const volley = resolveWeaponVolley(w, shotNumber);
    const shotBudget = resolveCorridorShotBudget(!w.coneAttack ? corridor : undefined, mag, ammoPerShot);
    const burstSpread = effectiveSpread / (volley.burstCount + shotBudget.extraBursts);
    // 蓄力比例 0~1。松手即消费，无论这一发是否真的打出去（弹匣空了也要清），
    // 否则下一次按下会继承上一次没用掉的蓄力。
    const chargeRatio = w.chargeShot && this.chargeStartedAt !== null
      ? Math.min(1, Math.max(0, (now - this.chargeStartedAt) / Math.max(1, w.chargeShot.durationMs)))
      : 0;
    this.chargeStartedAt = null;
    const chargeDamageFactor = w.chargeShot
      ? w.chargeShot.minDamageFactor
        + (w.chargeShot.maxDamageFactor - w.chargeShot.minDamageFactor) * chargeRatio
      : 1;
    const chargePenetrationBonus = w.chargeShot
      ? Math.floor(w.chargeShot.maxPenetrationBonus * chargeRatio)
      : 0;
    const playerDamageMultiplier = this.resolvePlayerDamageMultiplier(w, mag, now)
      * chargeDamageFactor
      // 通道模式火力强化叠层:与狂潮破阵强化同一条伤害入口,叠加次序无关(乘法)。
      * resolveCorridorVolleyBonus(corridor).damageFactor;
    const headshotChance = resolveHeadshotChance(
      this.state.player.headshotChance,
      character,
      w,
      this.state.player.characterPassive.calibrated,
      skillActive,
    );
    // 爆头倍率与穿透只在窗口期叠加，且爆头倍率仍受「不可爆头武器恒为 1」约束：
    // 给 RPG 加爆头倍率没有意义，它的 canHeadshot 为 false，倍率永远不会被读到。
    const headshotMultiplier = w.canHeadshot
      ? w.headshotMultiplier + skillHeadshotMultiplierBonus(character.active, skillActive)
      : w.headshotMultiplier;
    const penetration = w.penetration
      + skillPenetrationBonus(character.active, skillActive)
      + chargePenetrationBonus;
    const impactEffect = scalePlayerEffect(w.impactEffect, playerDamageMultiplier);
    const impactLinger = w.impactLinger
      ? {
          ...w.impactLinger,
          tickDamage: w.impactLinger.tickDamage === undefined
            ? undefined
            : w.impactLinger.tickDamage * playerDamageMultiplier,
        }
      : undefined;
    const killExplosion = scalePlayerEffect(w.killExplosion, playerDamageMultiplier);

    // 扇形武器不生成弹丸：这一次击发只负责扣一份燃料并给出音效反馈，
    // 伤害由 `getActiveCone()` 交给 FlameConeSystem 按每秒伤害连续结算。
    // 通道模式的弹道增幅以「额外 burst」进入同一循环,散射分布与既有 burst 完全一致。
    if (!w.coneAttack) {
      const totalBursts = volley.burstCount + shotBudget.extraBursts;
      const corridorFeedbackBursts = totalBursts;
      for (let burstIndex = 0; burstIndex < corridorFeedbackBursts; burstIndex++) {
        const burstCenter = totalBursts === 1
          ? 0
          : -effectiveSpread / 2 + burstSpread * (burstIndex + 0.5);
        for (let pelletIndex = 0; pelletIndex < volley.pelletsPerBurst; pelletIndex++) {
          const spreadRad = degToRad(burstCenter + randRange(-burstSpread / 2, burstSpread / 2));
          const b = this.bulletPool.acquire();
          b.fire({
            x: muzzle.x,
            y: muzzle.y,
            angle: muzzle.angle + spreadRad,
            speed: w.bulletSpeed,
            damage: w.damage * playerDamageMultiplier * volley.damageFactor,
            penetration,
            range: w.range,
            color: w.color,
            radius: w.projectileRadius ?? 4,
            impactEffect,
            impactLinger,
            projectileStyle: w.projectileStyle,
            headshotChance,
            headshotMultiplier,
            chainBonus: w.chainBonus,
            killSlowMotionTier: w.killSlowMotionTier,
            bounceCount: w.bounceCount,
            knockback: w.knockback,
            executeThreshold: w.executeThreshold,
            damageDropoff: w.damageDropoff,
            markOnHit: w.markOnHit,
            killExplosion,
            impactFragments: w.impactFragments,
            chainLightning: w.chainLightning,
            slowOnHit: w.slowOnHit,
          });
        }
      }
    }

    // 弹药过载期间不扣弹匣：这正是它取消「换弹节奏」这个约束的实现方式。
    // 不做成「打完自动补满」，因为那会在窗口结束的瞬间给玩家一个满弹匣，
    // 等于顺带发了一份免费补给；保持弹匣不动，窗口结束后接着原来的进度打。
    const ammoFree = skillSuppressesAmmoCost(character.active, skillActive)
      || (this.state.mode === 'frenzy' && !w.infiniteAmmo && frenzyAmmoFree(this.state.frenzy))
      || (this.state.mode === 'endless' && !w.infiniteAmmo && isEndlessOverdriveAmmoFree(this.state.player.endlessOverdrive, now));
    if (!ammoFree) {
      this.state.player.ammoInMag[this.state.player.currentWeaponId] = mag - shotBudget.ammoCost;
    }
    this.emitAmmo();

    if (!ammoFree && mag - shotBudget.ammoCost < ammoPerShot && this.reserveForWeapon(w) > 0) this.reload();

    return {
      x: muzzle.x,
      y: muzzle.y,
      angle: muzzle.angle,
      color: w.color,
      // 回报喷口反馈时要算上通道弹道增幅的额外弹,否则枪口焰粒子数与实际弹丸数不符。
      pellets: volley.totalProjectiles + shotBudget.extraBursts * volley.pelletsPerBurst,
      burstCount: volley.burstCount + shotBudget.extraBursts,
      ammoChainTriggered: volley.ammoChainTriggered,
      coneAttack: Boolean(w.coneAttack),
    };
  }

  reload(): void {
    if (this.isReloading) return;
    const id = this.state.player.currentWeaponId;
    const w = this.getEffectiveWeaponDef(id); // 使用增强后的武器定义

    const mag = this.state.player.ammoInMag[id] ?? 0;
    const need = w.magazineSize - mag;
    if (need <= 0) return;

    const reserve = this.reserveForWeapon(w);
    if (reserve <= 0) return;

    this.triggerHeldSince = null;

    if (w.reloadMode === 'shell') {
      this.startShellReload(id);
      return;
    }

    const reloadToken = ++this.reloadToken;
    this.reloadStartedAt = this.scene.time.now;
    this.reloadDuration = w.reloadTime;
    this.reloadingUntil = this.scene.time.now + w.reloadTime;
    this.reloadingWeaponId = id;
    SoundManager.play(WEAPON_RELOAD_EVENTS[id]);
    this.reloadEvent = this.scene.time.delayedCall(w.reloadTime, () => {
      if (reloadToken !== this.reloadToken || this.state.player.currentWeaponId !== id) return;

      const currentW = this.getEffectiveWeaponDef(id); // 再次获取定义，以防中途变化
      const canLoad = Math.min(need, this.reserveForWeapon(currentW));
      this.state.player.ammoInMag[id] = (this.state.player.ammoInMag[id] ?? 0) + canLoad;

      if (!this.hasInfiniteReserve(currentW)) {
        this.state.player.ammoReserve[currentW.ammoType] -= canLoad;
      }
      this.finishReloadState();
      SoundManager.play('weaponSwitch');
      this.emitAmmo();
    });
    this.emitAmmo();
  }

  /**
   * 逐发填装的一次装填周期。
   *
   * 每发独立结算并重新排下一发，因此开火打断时已装的弹全部保留。
   * 单发耗时由 `reloadTime / magazineSize` 推导，装满一个空弹匣的总时长与整弹匣换弹一致，
   * 不需要再为它单独配一个时间字段。
   */
  private startShellReload(id: WeaponId): void {
    const w = this.getEffectiveWeaponDef(id);
    const mag = this.state.player.ammoInMag[id] ?? 0;
    // `reload()` 已经拦掉「弹匣已满」和「没有备用弹」，所以这里只可能是递归收尾。
    if (mag >= w.magazineSize || this.reserveForWeapon(w) <= 0) {
      this.finishReloadState();
      SoundManager.play('weaponSwitch');
      this.emitAmmo();
      return;
    }

    const shellInterval = Math.max(1, w.reloadTime / Math.max(1, w.magazineSize));
    const reloadToken = ++this.reloadToken;
    this.reloadStartedAt = this.scene.time.now;
    this.reloadDuration = shellInterval;
    this.reloadingUntil = this.scene.time.now + shellInterval;
    this.reloadingWeaponId = id;
    SoundManager.play(WEAPON_RELOAD_EVENTS[id]);
    this.reloadEvent = this.scene.time.delayedCall(shellInterval, () => {
      if (reloadToken !== this.reloadToken || this.state.player.currentWeaponId !== id) return;

      const currentW = this.getEffectiveWeaponDef(id);
      const loaded = this.state.player.ammoInMag[id] ?? 0;
      if (loaded >= currentW.magazineSize || this.reserveForWeapon(currentW) <= 0) {
        this.finishReloadState();
        SoundManager.play('weaponSwitch');
        this.emitAmmo();
        return;
      }

      this.state.player.ammoInMag[id] = loaded + 1;
      if (!this.hasInfiniteReserve(currentW)) {
        this.state.player.ammoReserve[currentW.ammoType] -= 1;
      }
      this.emptyAlertWeaponId = null;
      this.emitAmmo();
      // 继续排下一发；装满或备用弹耗尽时上面的分支会收尾。
      this.startShellReload(id);
    });
    this.emitAmmo();
  }

  /**
   * 清掉换弹状态字段。取消与正常收尾共用，避免两处各写一遍漏字段。
   * 同时递增 token 让仍在排队的旧回调失效 —— 逐发填装每发都会重新排一次回调，
   * 不作废的话收尾后残留的那次回调会再补装一发。
   */
  private finishReloadState(): void {
    this.reloadToken += 1;
    this.reloadEvent = null;
    this.reloadingWeaponId = null;
    this.reloadStartedAt = 0;
    this.reloadDuration = 0;
    this.reloadingUntil = 0;
    this.emptyAlertWeaponId = null;
  }

  private reserveForWeapon(weapon: WeaponDef): number {
    if (this.hasInfiniteReserve(weapon)) return Infinity;
    return this.state.player.ammoReserve[weapon.ammoType] ?? 0;
  }

  private hasInfiniteReserve(weapon: WeaponDef): boolean {
    return Boolean(weapon.infiniteAmmo || this.state.mode === 'corridor' || isDeveloperCheatEnabled());
  }

  private cancelReload(): void {
    const cancelledWeaponId = this.reloadingWeaponId;
    this.reloadEvent?.remove(false);
    this.finishReloadState();
    if (cancelledWeaponId) SoundManager.stop(WEAPON_RELOAD_EVENTS[cancelledWeaponId]);
  }

  /** 药品读条等外部动作开始时中断当前换弹，并立即刷新 HUD 状态。 */
  interruptReload(): void {
    if (!this.reloadingWeaponId) return;
    this.cancelReload();
    this.emitAmmo();
  }

  switchTo(id: WeaponId): boolean {
    if (!this.state.player.ownedWeapons.includes(id)) return false;
    if (!this.isWeaponUsable(id)) {
      this.scene.events.emit(EVENTS.combatAlert, createEmptyAmmoAlert(false));
      return false;
    }
    if (id === this.state.player.currentWeaponId) return true;
    this.cancelReload();
    this.triggerHeldSince = null;
    // 切枪立刻掐掉扇形火焰，否则换成手枪的那一帧火还挂在枪口上。
    this.coneFiring = false;
    this.activeCone = null;
    // 新武器的负重从零起算：不清零会把加特林的转速惩罚带到刚切出来的手枪上。
    this.braceRatio = 0;
    this.state.player.currentWeaponId = id;
    this.emptyAlertWeaponId = null;
    this.lastFireAt = -Infinity;
    SoundManager.play('weaponSwitch');
    if (this.state.player.ammoInMag[id] === undefined) {
      this.state.player.ammoInMag[id] = 0;
    }
    this.scene.events.emit(EVENTS.weaponChanged);
    this.emitAmmo();
    return true;
  }

  switchByIndex(index: number): void {
    const owned = this.state.player.ownedWeapons;
    if (index >= 0 && index < owned.length) this.switchTo(owned[index]);
  }

  cycle(dir: 1 | -1): void {
    const owned = this.state.player.ownedWeapons;
    if (owned.length <= 1) return;
    const cur = owned.indexOf(this.state.player.currentWeaponId);
    for (let offset = 1; offset <= owned.length; offset++) {
      const next = (cur + dir * offset + owned.length * 2) % owned.length;
      if (this.isWeaponUsable(owned[next])) {
        this.switchTo(owned[next]);
        return;
      }
    }
  }

  addAmmo(ammoType: AmmoType, amount: number): void {
    if (amount <= 0) return;
    this.state.player.ammoReserve[ammoType] += amount;
    this.emitAmmo();
  }

  /**
   * 按当前编队给每种实际持有的有限弹种补充若干弹匣。
   *
   * 同弹种可能对应多把枪（例如手枪与 MP5 都是 light），只取该弹种最大的有效弹匣，
   * 避免编入两把同弹种武器就重复领取两份章节补给。
   */
  resupplyOwnedWeapons(magazines: number): number {
    if (!Number.isFinite(magazines) || magazines <= 0) return 0;
    const additions = new Map<AmmoType, number>();
    for (const weaponId of this.state.player.ownedWeapons) {
      const weapon = this.getEffectiveWeaponDef(weaponId);
      if (weapon.infiniteAmmo) continue;
      const amount = Math.max(1, Math.ceil(weapon.magazineSize * magazines));
      additions.set(weapon.ammoType, Math.max(additions.get(weapon.ammoType) ?? 0, amount));
    }

    let total = 0;
    for (const [ammoType, amount] of additions) {
      this.state.player.ammoReserve[ammoType] += amount;
      total += amount;
    }
    if (total > 0) this.emitAmmo();
    return total;
  }

  refillCurrentMagazine(): void {
    const weaponId = this.state.player.currentWeaponId;
    const weapon = this.getEffectiveWeaponDef(weaponId);
    if (weapon.infiniteAmmo && this.state.mode !== 'corridor') return;
    this.interruptReload();
    this.state.player.ammoInMag[weaponId] = weapon.magazineSize;
    this.emitAmmo();
  }

  pickupWeapon(id: WeaponId, autoEquip = true, reserveAmount?: number): boolean {
    const def = this.getEffectiveWeaponDef(id);
    const alreadyOwned = this.state.player.ownedWeapons.includes(id);
    if (!alreadyOwned && this.state.player.ownedWeapons.length >= MAX_WEAPON_LOADOUT_SIZE) {
      return false;
    }
    const reserve = Math.max(0, reserveAmount ?? def.magazineSize);
    if (!alreadyOwned) {
      this.state.player.ownedWeapons.push(id);
      this.state.player.ammoInMag[id] = def.magazineSize;
      if (!def.infiniteAmmo) this.state.player.ammoReserve[def.ammoType] += reserve;
    } else {
      if (!def.infiniteAmmo) this.state.player.ammoReserve[def.ammoType] += reserve;
    }

    if (!alreadyOwned && autoEquip) {
      this.switchTo(id);
      return true;
    }

    this.scene.events.emit(EVENTS.weaponChanged);
    this.emitAmmo();
    return !alreadyOwned;
  }

  isWeaponUsable(id: WeaponId): boolean {
    if (this.state.player.ownedWeapons.includes(id) && (this.state.mode === 'corridor' || isDeveloperCheatEnabled())) return true;
    return resolveWeaponUsable({
      currentWeaponId: this.state.player.currentWeaponId,
      ownedWeapons: this.state.player.ownedWeapons,
      ammoInMag: this.state.player.ammoInMag,
      ammoReserve: this.state.player.ammoReserve,
    }, id);
  }

  getWeaponStatus(id: WeaponId): WeaponStatus {
    const weapon = this.getEffectiveWeaponDef(id);
    const ammoInMag = this.state.player.ammoInMag[id] ?? 0;
    const infiniteAmmo = this.hasInfiniteReserve(weapon);
    const ammoReserve = infiniteAmmo ? Infinity : this.state.player.ammoReserve[weapon.ammoType] ?? 0;
    const reload = this.getReloadStatus();
    return {
      weaponId: id,
      ammoInMag,
      ammoReserve,
      infiniteAmmo,
      usable: this.isWeaponUsable(id),
      reloading: reload?.weaponId === id,
      reloadProgress: reload?.weaponId === id ? reload.progress : 0,
    };
  }

  getWeaponStatuses(): WeaponStatus[] {
    return this.state.player.ownedWeapons.map((weaponId) => this.getWeaponStatus(weaponId));
  }

  /**
   * 供 `GameScene.update` 每帧无对象分配地累加有限武器可用时长。
   * 返回 `true` 表示当前编队存在有限武器且全部不可用。
   */
  accumulateWeaponAvailability(
    deltaMs: number,
    weaponAvailableMs: Partial<Record<WeaponId, number>>,
  ): boolean {
    const owned = this.state.player.ownedWeapons;
    let finiteCount = 0;
    let usableFiniteCount = 0;
    for (let i = 0; i < owned.length; i += 1) {
      const weaponId = owned[i];
      const weapon = this.getEffectiveWeaponDef(weaponId);
      if (this.hasInfiniteReserve(weapon)) continue;
      finiteCount += 1;
      if (this.isWeaponUsable(weaponId)) {
        usableFiniteCount += 1;
        weaponAvailableMs[weaponId] = (weaponAvailableMs[weaponId] ?? 0) + deltaMs;
      }
    }
    return finiteCount > 0 && usableFiniteCount === 0;
  }

  private emitAmmo(): void {
    this.scene.events.emit(EVENTS.ammoChanged);
  }

  private resolvePlayerDamageMultiplier(weapon: WeaponDef, ammoInMag: number, now: number): number {
    const character = getCharacterDef(this.state.player.characterId);
    const base = resolveWeaponDamageMultiplier(
      this.state.player.damageMultiplier,
      character,
      ammoInMag,
      weapon.magazineSize,
      isSkillActive(this.state.player.characterSkill, now),
    );
    const overdrive = this.state.player.endlessOverdrive;
    return base * (overdrive && now < overdrive.expiresAt ? overdrive.multiplier : 1)
      * (this.state.mode === 'frenzy' ? frenzyDamageMultiplier(this.state.frenzy) : 1);
  }

  destroy(): void {
    this.cancelReload();
    this.triggerHeldSince = null;
    this.chargeStartedAt = null;
    this.wasFireHeld = false;
    this.braceRatio = 0;
    this.coneFiring = false;
    this.activeCone = null;
    for (const weaponId of Object.keys(this.shotCounters) as WeaponId[]) {
      delete this.shotCounters[weaponId];
    }
    this.weaponDefCache.clear();
    this.cachedEnhancementIds = [];
    this.cachedMode = null;
    this.cachedCorridorBuildId = null;
    this.cachedCorridorBuildLevel = 0;
  }
}
