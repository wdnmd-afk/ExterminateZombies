import Phaser from 'phaser';
import type { ItemId } from '../config/items';
import { ITEMS } from '../config/items';
import { LEVELS } from '../config/levels';
import { campaignLevelNumber } from '../config/campaignProgression';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { BOSS_PHASE_TRANSITION_DROPS, ZOMBIES, isBossZombie, type ZombieId } from '../config/zombies';
import { getEndlessBossScaling } from '../config/endless';
import {
  buildMonsterReviewPlacements,
  type MonsterReviewPlacement,
} from '../config/monsterArtReview';
import { DEPTH, EVENTS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../constants';
import { Bullet } from '../entities/Bullet';
import { EnemyProjectile } from '../entities/EnemyProjectile';
import { Obstacle, type BreakableObstacleSnapshot, type ObstacleCollisionTile } from '../entities/Obstacle';
import { Player } from '../entities/Player';
import { Prop } from '../entities/Prop';
import { Zombie, type BossPhaseTransition } from '../entities/Zombie';
import { AreaEffectFactory } from '../systems/AreaEffectFactory';
import { EffectSpritePool } from '../systems/EffectSpritePool';
import { ParticleSpritePool } from '../systems/ParticleSpritePool';
import { PARTICLE_ASSET_KEYS } from '../config/particleVisuals';
import { UI_ASSET_KEYS } from '../config/uiVisuals';
import { renderBattlefield } from '../systems/BattlefieldRenderer';
import { resolveEndlessChapterTheme } from '../systems/map/EndlessThemeRotation';
import { AmbientOverlay } from '../systems/map/AmbientOverlay';
import { resolveChapterMood } from '../config/mapThemes';
import { configureHighResolutionScene } from '../systems/DisplayManager';
import { createInitialState, type GameMode, type GameState } from '../systems/GameState';
import { InputManager } from '../systems/InputManager';
import { LureSystem } from '../systems/LureSystem';
import { CountershotSystem } from '../systems/CountershotSystem';
import { LURE_SETTINGS } from '../config/tacticalDevices';
import { ItemManager } from '../systems/ItemManager';
import { MedicineManager } from '../systems/MedicineManager';
import { CharacterSkillManager } from '../systems/CharacterSkillManager';
import { DEFAULT_ACCESSIBILITY_SETTINGS, SAVE_KEYS, SaveManager } from '../systems/SaveManager';
import { WaveManager } from '../systems/WaveManager';
import {
  WeaponManager,
  type WeaponMobilityStatus,
  type WeaponReloadStatus,
  type WeaponStatus,
} from '../systems/WeaponManager';
import { createWaveRewardNotice, formatWeaponRewardLabel } from '../systems/WaveRewardRules';
import { SoundManager } from '../systems/SoundManager';
import { WeaponEffectManager } from '../systems/WeaponEffectManager';
import { EnemyAbilitySystem } from '../systems/EnemyAbilitySystem';
import {
  CampaignSpawnDirector,
  resolveCampaignFlankBias,
  type SpawnBatchContext,
} from '../systems/CampaignSpawnDirector';
import {
  LOW_HEALTH_MEDICINE_PITY_RATIO,
  getCampaignEnhancementDropScale,
  getCampaignMedicineDropScale,
  getCampaignRandomEnhancementCap,
  resolveCampaignDropChance,
  type DropSourceKind,
} from '../systems/CampaignEconomyRules';
import { EnemyNavigation } from '../systems/EnemyNavigation';
import { FlameConeSystem } from '../systems/FlameConeSystem';
import type { AabbTile } from '../utils/geometry';
import { EnhancementManager } from '../systems/EnhancementManager';
import { CorpseLayer } from '../systems/CorpseLayer';
import { DamageNumberManager } from '../systems/DamageNumberManager';
import { ScriptedMomentSystem } from '../systems/ScriptedMomentSystem';
import { SlowMotionManager } from '../systems/SlowMotionManager';
import { accessibilityFactor, type DamageImpact, type DamageNumberKind, type FeedbackTier } from '../systems/FeedbackRules';
import { resolveKnockbackDistance, shouldExecute } from '../systems/WeaponCombatRules';
import {
  advanceKillStreak,
  resolveKillSource,
  resolveKillStreakMilestone,
  resolveLevelStreakRefund,
  KILL_STREAK_WINDOW,
} from '../systems/KillStreakRules';
import { CARD_SELECTED_EVENT, WEAPON_SELECTED_EVENT } from './CardSelectionScene';
import { corridorCanOfferEnhancement, corridorHasFullArsenal, drawCorridorWeapons } from '../systems/CorridorProgression';
import { ENHANCEMENTS } from '../config/enhancements';
import type { MusicMode } from '../config/audio';
import {
  resolveDropChance,
  TESTING_AMMO_RESERVE,
  TESTING_FLAGS,
} from '../config/testing';
import { ObjectPool } from '../utils/ObjectPool';
import { SpatialHash } from '../utils/SpatialHash';
import { distanceSq } from '../utils/math';
import { angleBetween as angleBetweenPoints } from '../utils/math';
import type { ChainLightningDef, DropDef, EndlessWaveMeta, MarkOnHitDef, SlowOnHitDef, WaveDef, WaveObjectiveDef, ZombieScaling } from '../config/types';
import { formatKeybind, type Keybinds } from '../config/keybinds';
import {
  ENDLESS_PROP_MIN_DISTANCE,
  getOldestEndlessProp,
  resolveEndlessOverdrive,
} from '../systems/EndlessModePolicy';
import {
  canOpenPendingEndlessCheckpoint,
  shouldOfferEndlessCheckpoint,
  type EndlessCheckpointStatus,
} from '../systems/EndlessCheckpointRules';
import {
  MultiKillBurstTracker,
  detectUnlockedSynergyTier,
} from '../systems/ArchetypeSynergyRules';
import { CombatHighlightTracker } from '../systems/CombatHighlightRules';
import { resolveAdaptiveAmmoOpportunity } from '../systems/AmmoSupplyRules';
import { resumePhysicsAfterPause } from '../systems/SceneLifecycleRules';
import {
  BossEncounterTracker,
  DamageEventBuffer,
  cloneCombatDiagnostics,
  createCombatDiagnostics,
  type CombatDiagnosticsSnapshot,
  type PlayerDamageSource,
} from '../systems/CombatDiagnostics';
import {
  createTargetMark,
  createImpactFragmentBlasts,
  resolveTargetMarkDamageFactor,
  type TargetMarkState,
} from '../systems/EnhancementCombatRules';
import { isDeveloperCheatEnabled } from '../systems/DeveloperCheats';
import { MAX_WEAPON_LOADOUT_SIZE } from '../config/loadout';
import {
  DEFAULT_CHARACTER_ID,
  getCharacterDef,
  isCharacterId,
  type CharacterId,
} from '../config/characters';
import {
  isLastMagazineWindow,
  resolveHeadshotDamage,
  resolveIncomingPlayerDamage,
  rollHeadshot,
  scalePlayerEffect,
} from '../systems/CharacterCombatRules';
import { MEDICINES, type MedicineId } from '../config/medicine';
import type { CharacterActiveDef } from '../config/characters';
import { skillMoveSpeedMultiplier } from '../systems/CharacterSkillRules';
import { resolveDashTarget } from '../systems/CharacterSkillGeometry';
import { resolveCollapseDamage, type BreakableObstacleDamageResult } from '../systems/BreakableObstacleRules';
import { createObstacleAlert } from '../config/combatAlerts';
import { FRENZY_ENEMY_CAP, FRENZY_PRESETS, FRENZY_REWARDS, FRENZY_VERSION, isFrenzyPresetId, type FrenzyPresetId, type FrenzyRewardId } from '../config/frenzy';
import { FrenzyDirector } from '../systems/FrenzyDirector';
import { advanceFrenzy, createFrenzyRun, finishFrenzy, getFrenzyScore, isFrenzyRunning, updateFrenzyRecord, type FrenzyRecords } from '../systems/FrenzyRules';
import {
  CORRIDOR_CARDS,
  CORRIDOR_ENEMY_CAP,
  CORRIDOR_COLUMN,
  CORRIDOR_LANE,
  CORRIDOR_MAX_ALLIES,
  CORRIDOR_PRESETS,
  CORRIDOR_ASSAULT,
  CORRIDOR_BARRAGE,
  CORRIDOR_SUPPORT,
  CORRIDOR_SUPPLY_HEAL_RATIO,
  CORRIDOR_VERSION,
  CORRIDOR_WEAPON_REWARD_POOL,
  clampCorridorColumnX,
  isCorridorPresetId,
  type CorridorCardKind,
  type CorridorPresetId,
} from '../config/corridor';
import { CorridorDirector } from '../systems/CorridorDirector';
import { CORRIDOR_BUILDS, CORRIDOR_BUILD_MAX_LEVEL, CORRIDOR_ALLY_ROLE_LIMIT } from '../config/corridorBuilds';
import { createCorridorChoice, claimCorridorChoice, applyCorridorBuildChoice, type CorridorChoiceKind } from '../systems/CorridorChoiceRules';
import {
  addCorridorAlly,
  activateCorridorAssault,
  absorbCorridorDamage,
  getCorridorShield,
  grantCorridorSupport,
  resolveCorridorRewardKind,
  addCorridorBonusProjectile,
  addCorridorCardScore,
  addCorridorDamageStack,
  advanceCorridor,
  createCorridorRun,
  getCorridorAssaultStatus,
  getCorridorCardHealth,
  getCorridorFireRateFactor,
  isCorridorAssaultActive,
  resolveCorridorVolleyBonus,
  finishCorridor,
  getCorridorSurvivalBonus,
  getCorridorBossGoal,
  continueCorridorRound,
  isCorridorRunning,
  resolveCorridorPhase,
  updateCorridorRecord,
  type CorridorRecords,
} from '../systems/CorridorRules';
import { CorridorCard } from '../entities/CorridorCard';
import { AllySquad } from '../entities/Ally';

interface GameSceneData {
  mode?: GameMode;
  frenzyPresetId?: FrenzyPresetId;
  corridorPresetId?: CorridorPresetId;
  levelId?: string | null;
  starterWeaponId?: WeaponId;
  characterId?: CharacterId;
}

export interface BossStatus {
  name: string;
  health: number;
  maxHealth: number;
  phase: number | null;
  totalPhases: number | null;
  phaseLabel: string | null;
  recovery: { active: boolean; remaining: number; damageMultiplier: number };
}

/**
 * 战场被冻结的原因。
 * 「暂停」不再是一个布尔量：ESC 菜单和抽卡界面都会冻结战场，但只有前者该显示暂停菜单，
 * 否则抽卡时会有一层可点击的菜单压在卡片下面。
 */
export type PauseReason = 'menu' | 'cardSelection' | 'endlessCheckpoint';

/** 未开局或首帧之前的负重状态：完全不受影响。 */
const NO_ENCUMBRANCE: WeaponMobilityStatus = { multiplier: 1, braceRatio: 0, load: 0 };

/**
 * 抽卡场景允许缺席的宽限时长（毫秒，主循环时间）。
 * `scene.launch` 是入队执行，正常也要等一两帧才 active，所以不能一发现缺席就自愈。
 */
const CARD_SELECTION_LAUNCH_GRACE_MS = 1500;

export class GameScene extends Phaser.Scene {
  private mode: GameMode = 'level';
  private frenzyPresetId: FrenzyPresetId = 'shotgun';
  private frenzyDirector: FrenzyDirector | null = null;
  private corridorPresetId: CorridorPresetId = 'pistol';
  private corridorDirector: CorridorDirector | null = null;
  private corridorWeaponChoices: WeaponId[] = [];
  /** 漂移卡片池。只在通道模式创建;`setupPhysics` 之前就要就位,否则 overlap 注册不到组。 */
  private cardPool: ObjectPool<CorridorCard> | null = null;
  private allySquad: AllySquad | null = null;
  private levelId: string | null = 'level_1';
  private starterWeaponId: WeaponId = 'pistol';
  private characterId: CharacterId = DEFAULT_CHARACTER_ID;
  private loadoutWeaponIds: WeaponId[] = ['pistol'];
  private state!: GameState;

  private inputManager!: InputManager;
  private player!: Player;
  private bulletPool!: ObjectPool<Bullet>;
  private enemyProjectilePool!: ObjectPool<EnemyProjectile>;
  private zombiePool!: ObjectPool<Zombie>;
  private weaponManager!: WeaponManager;
  private weaponEffects!: WeaponEffectManager;
  private itemManager!: ItemManager;
  private medicineManager!: MedicineManager;
  private skillManager!: CharacterSkillManager;
  private areaEffects!: AreaEffectFactory;
  private effectSprites!: EffectSpritePool;
  private particleSprites!: ParticleSpritePool;
  private aimReticle!: Phaser.GameObjects.Image;
  private enemyAbilitySystem!: EnemyAbilitySystem;
  private lureSystem!: LureSystem;
  private countershots!: CountershotSystem;
  /** 喷火器的扇形火焰：自己负责表现与每秒伤害结算，不经过子弹池。 */
  private flameCone!: FlameConeSystem;
  private waveManager!: WaveManager;
  private corpseLayer!: CorpseLayer;
  private damageNumbers!: DamageNumberManager;
  private slowMotion!: SlowMotionManager;
  private scriptedMoments!: ScriptedMomentSystem;
  /**
   * 当帧负重状态。`update` 里算一次，移速、角色阴影和 HUD 共读同一份，
   * 避免 HUD 自己重算出一个和实际移速不一致的百分比。
   */
  private weaponMobility: WeaponMobilityStatus = NO_ENCUMBRANCE;

  /**
   * 美术检阅波已摆放的同类只数，用于把第 n 只对应到摆位表的第 n 格。
   * 只在 `TESTING_FLAGS.monsterArtReviewWave` 开启的无尽模式第 1 波使用。
   */
  private artReviewPlacedByType = new Map<ZombieId, number>();
  /** 摆位表按需构建一次并缓存：它是纯函数结果，144 次生成不必各算一遍。 */
  private artReviewPlacements: MonsterReviewPlacement[] | null = null;

  /** 连杀窗口状态。窗口判定见 `KillStreakRules.advanceKillStreak`。 */
  private killStreak = 0;
  private lastKillAt = -Infinity;
  private heartbeatEvent: Phaser.Time.TimerEvent | null = null;
  /** 连锁标记只活在当前战局；Zombie 回池前必须删除，避免复用到下一只感染体。 */
  private readonly targetMarks = new Map<Zombie, TargetMarkState>();

  private propGroup!: Phaser.GameObjects.Group;
  private props: Prop[] = [];
  private obstacleGroup!: Phaser.Physics.Arcade.StaticGroup;
  /** 掩体的视觉容器。碰撞砖在 `obstacleGroup` 里，这里留引用是为了重开一局时能销毁干净。 */
  private obstacles: Obstacle[] = [];
  /**
   * 掩体碰撞砖的纯几何快照，供扇形火焰做遮挡判定。
   * 掩体是静态的，进关时一次算好；每跳重新从 Obstacle 里拼会白白分配几百个对象。
   */
  private obstacleTiles: AabbTile[] = [];
  /** Canvas 烘焙底图引用，供无尽模式跨章时无缝替换为新场景并释放旧对象。 */
  private battlefieldBackdrop: Phaser.GameObjects.Image | null = null;
  /** 极轻量动态氛围微粒层（受无障碍闪光与减弱动态控制）。 */
  private ambientOverlay: AmbientOverlay | null = null;
  private activeEndlessChapter = 0;
  private readonly enemySpatialHash = new SpatialHash<Zombie>(96);
  private readonly enemyNavigation = new EnemyNavigation(GAME_WIDTH, GAME_HEIGHT);
  private readonly campaignSpawnDirector = new CampaignSpawnDirector();
  /** 本局战役普通/精英怪已掉落的随机强化包数量，用于后期强化节奏软上限。 */
  private campaignRandomEnhancementDrops = 0;
  /** 本局战役触发低血量医疗软保底的判定次数（供诊断复核）。 */
  private campaignMedicinePityTriggers = 0;
  /** 上/右/下/左四条边的战役普通/精英怪进场次数分布。 */
  private campaignSpawnSideCounts: [number, number, number, number] = [0, 0, 0, 0];
  /** 最近一次 Boss 战的精确刷出、阶段切换与击杀计时。 */
  private readonly bossEncounterTracker = new BossEncounterTracker();
  /** 350ms 瞬时多杀清场高光追踪器（受 2.5s 冷却防刷屏）。 */
  private readonly multiKillBurst = new MultiKillBurstTracker();
  /** 濒死反杀（CLUTCH!）与跨来源战术连携（COMBO!）追踪器。 */
  private readonly combatHighlights = new CombatHighlightTracker();
  private gameEnded = false;
  private pauseReason: PauseReason | null = null;
  /**
   * 进入冻结时的游戏主循环时间，解除冻结后据此把全部绝对时间点整体后移。
   * 这里读 `game.loop.time` 而不是 `time.now`：场景 sleep 期间 scene clock 完全不更新，
   * `time.now` 会停在入睡那一刻，唤醒回调里读到的是过期值，算出的冻结时长会短掉整段挂起时间。
   * `Clock.now` 每帧就是从 `loop.time` 赋值的，两者同源，可以直接相减。
   */
  private frozenAtLoopTime = 0;
  /** 进入抽卡冻结的主循环时间，供 `watchdogCardSelection` 判断界面是否迟迟不出现。 */
  private cardSelectionPausedAt = 0;
  private rewardContinuationPending = false;
  /** 无尽模式打完章节 Boss 后挂起的章节号；等全部抽卡/奖励结算完毕后弹出检查点。 */
  private pendingEndlessCheckpointChapter: number | null = null;
  private pendingWaveRewardNotice: ReturnType<typeof createWaveRewardNotice> = null;
  /**
   * 尚未弹出抽卡界面的强化包数量。
   *
   * 掉落改为即时生效后，一波怪同时死亡会在**同一帧**连续结算出多个强化包，而抽卡界面
   * 一次只能开一个。之前掉落物留在地上时天然形成排队（选完卡再去捡下一个），改成即时
   * 生效后这条承接机制消失，多余的强化包会静默蒸发。
   *
   * 这里改成显式排队：第一个立即开界面，其余入队，每次选卡结束后再取一个。
   */
  private pendingEnhancementPacks = 0;
  private bossDeathPendingUntil = 0;
  /** 挂起战局恢复时必须回到挂起前的战斗曲目，Boss 波不能退回普通 BGM。 */
  private battleMusicMode: Extract<MusicMode, 'battle' | 'boss'> = 'battle';
  /** 长局只保留最近 96 次实际扣血，既覆盖失败前窗口，也限制内存占用。 */
  private readonly damageEvents = new DamageEventBuffer(96);
  /** Game Over / shutdown 后返回冻结快照，避免探针读取已销毁的 Phaser 对象。 */
  private finalCombatDiagnostics: CombatDiagnosticsSnapshot | null = null;
  /** shutdown 事件触发时 Phaser Group 可能已销毁；关闭后禁止再构建实时快照。 */
  private diagnosticsRuntimeActive = false;
  private medicineUseProgressBg: Phaser.GameObjects.Rectangle | null = null;
  private medicineUseProgressFill: Phaser.GameObjects.Rectangle | null = null;

  constructor() {
    super(SCENES.game);
  }

  init(data: GameSceneData): void {
    this.mode = data.mode ?? 'level';
    if (this.mode === 'frenzy') {
      this.frenzyPresetId = isFrenzyPresetId(data.frenzyPresetId) ? data.frenzyPresetId : 'shotgun';
      const preset = FRENZY_PRESETS[this.frenzyPresetId];
      this.characterId = preset.characterId;
      this.starterWeaponId = preset.weaponId;
      this.loadoutWeaponIds = ['pistol', preset.weaponId];
      this.levelId = null;
      return;
    }
    if (this.mode === 'corridor') {
      this.corridorPresetId = isCorridorPresetId(data.corridorPresetId) ? data.corridorPresetId : 'pistol';
      const preset = CORRIDOR_PRESETS[this.corridorPresetId];
      this.characterId = preset.characterId;
      this.starterWeaponId = preset.weaponId;
      this.loadoutWeaponIds = preset.weaponId === 'pistol' ? ['pistol'] : ['pistol', preset.weaponId];
      this.levelId = null;
      return;
    }
    const requestedCharacterId = data.characterId ?? SaveManager.getPreferredCharacterId();
    this.characterId = isCharacterId(requestedCharacterId) ? requestedCharacterId : DEFAULT_CHARACTER_ID;
    const unlockedWeapons = SaveManager.getUnlockedWeapons();
    this.loadoutWeaponIds = SaveManager.getWeaponLoadout();
    const requestedStarter = data.starterWeaponId ?? SaveManager.getPreferredStarterWeapon();
    this.starterWeaponId = unlockedWeapons.includes(requestedStarter)
      && this.loadoutWeaponIds.includes(requestedStarter)
      ? requestedStarter
      : this.loadoutWeaponIds.find((weaponId) => weaponId !== 'pistol') ?? 'pistol';
    if (this.mode === 'endless') {
      this.levelId = null;
      return;
    }
    const requestedLevel = LEVELS.find((level) => level.id === data.levelId);
    this.levelId = requestedLevel?.id ?? LEVELS[0]?.id ?? 'level_1';
    this.loadoutWeaponIds = SaveManager.getCampaignLoadout(this.levelId);
    this.starterWeaponId = this.loadoutWeaponIds.includes(requestedStarter) ? requestedStarter : this.loadoutWeaponIds.find(id => id !== 'pistol') ?? 'pistol';
  }

  create(): void {
    configureHighResolutionScene(this);
    this.gameEnded = false;
    this.pauseReason = null;
    this.frozenAtLoopTime = 0;
    this.rewardContinuationPending = false;
    this.pendingEndlessCheckpointChapter = null;
    this.pendingWaveRewardNotice = null;
    this.bossDeathPendingUntil = 0;
    this.battleMusicMode = 'battle';
    this.killStreak = 0;
    this.lastKillAt = -Infinity;
    this.targetMarks.clear();
    this.damageEvents.clear();
    // 重开一局必须清零，否则第二局的检阅波会从上一局的格号接着排，直接排到表外。
    this.artReviewPlacedByType.clear();
    this.finalCombatDiagnostics = null;
    this.diagnosticsRuntimeActive = true;
    this.medicineUseProgressBg = null;
    this.medicineUseProgressFill = null;
    // 场景走 sleep/wake 复用实例，重开一局必须清掉上一局最后一帧的负重。
    this.weaponMobility = NO_ENCUMBRANCE;
    this.state = createInitialState(
      this.mode,
      this.levelId,
      this.starterWeaponId,
      this.loadoutWeaponIds,
      this.characterId,
    );
    if (this.mode === 'frenzy') {
      this.state.frenzy = createFrenzyRun(this.frenzyPresetId);
      this.state.frenzy.recordEligible = !isDeveloperCheatEnabled() && !TESTING_FLAGS.unlockAllWeapons;
      this.state.player.activeEnhancements = new Set(FRENZY_PRESETS[this.frenzyPresetId].enhancements);
      for (const weaponId of this.state.player.ownedWeapons) {
        const weapon = EnhancementManager.resolveWeaponDef(weaponId, this.state.player.activeEnhancements);
        this.state.player.ammoInMag[weaponId] = weapon.magazineSize;
      }
    } else if (this.mode === 'corridor') {
      this.initializeCorridorRun();
    }
    if (this.mode === 'level' && this.levelId) SaveManager.recordCampaignProgress(this.levelId, { attempt: true });
    this.props = [];
    this.obstacles = [];
    this.obstacleTiles = [];
    this.enemySpatialHash.clear();
    this.enemyNavigation.clear();
    this.campaignSpawnDirector.reset();
    this.campaignRandomEnhancementDrops = 0;
    this.campaignMedicinePityTriggers = 0;
    this.campaignSpawnSideCounts = [0, 0, 0, 0];
    this.bossEncounterTracker.reset();
    this.multiKillBurst.reset();
    this.combatHighlights.reset();
    SoundManager.setMusic(this.battleMusicMode);
    SoundManager.pauseMusic(false);

    this.activeEndlessChapter = 0;
    this.battlefieldBackdrop = null;
    this.ambientOverlay = null;
    if (this.mode === 'endless') {
      const initialTheme = resolveEndlessChapterTheme(1);
      this.activeEndlessChapter = initialTheme.chapter;
      this.battlefieldBackdrop = renderBattlefield(this, this.mode, this.levelId, {
        themeOverride: initialTheme.themeId,
        moodOverride: initialTheme.mood,
      });
      this.ambientOverlay = new AmbientOverlay(this, initialTheme.themeId, initialTheme.mood);
    } else {
      const currentLevel = this.mode === 'level' ? LEVELS.find((entry) => entry.id === this.levelId) : undefined;
      const ambientThemeId = this.mode === 'corridor'
        ? 'corridor'
        : this.mode !== 'level'
          ? 'endless'
          : currentLevel?.canvasThemeId ?? currentLevel?.environmentId ?? this.levelId ?? 'level_1';
      const ambientMood = resolveChapterMood(this.mode === 'level' ? campaignLevelNumber(this.levelId) : null);
      this.battlefieldBackdrop = renderBattlefield(this, this.mode, this.levelId);
      this.ambientOverlay = new AmbientOverlay(this, ambientThemeId, ambientMood);
    }
    this.physics.world.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.cameras.main.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT);

    this.inputManager = new InputManager(this);
    this.input.keyboard?.on('keydown-ESC', this.handleMenuKey, this);
    this.player = new Player(
      this,
      this.mode === 'corridor' ? CORRIDOR_COLUMN.spawnX : GAME_WIDTH / 2,
      this.mode === 'corridor' ? CORRIDOR_COLUMN.spawnY : GAME_HEIGHT / 2,
      getCharacterDef(this.characterId),
    );
    this.aimReticle = this.add.image(0, 0, UI_ASSET_KEYS.crosshair)
      .setDisplaySize(32, 32)
      .setDepth(DEPTH.hud - 1);
    this.propGroup = this.add.group();
    this.obstacleGroup = this.physics.add.staticGroup();

    this.bulletPool = new ObjectPool(this, (scene) => new Bullet(scene), 36);
    this.enemyProjectilePool = new ObjectPool(this, (scene) => new EnemyProjectile(scene), 20);
    this.zombiePool = new ObjectPool(this, (scene) => new Zombie(scene), 32);
    // 卡片池必须在这里建:setupPhysics 要用它的 phaserGroup 注册子弹 overlap。
    this.cardPool = this.mode === 'corridor'
      ? new ObjectPool<CorridorCard>(this, (scene) => new CorridorCard(scene), 3, 4)
      : null;
    this.weaponManager = new WeaponManager(this, this.state, this.bulletPool);
    this.corpseLayer = new CorpseLayer(this);
    this.damageNumbers = new DamageNumberManager(this);
    this.slowMotion = new SlowMotionManager(this);
    this.scriptedMoments = new ScriptedMomentSystem({
      levelId: this.mode === 'level' ? this.levelId : null,
      spawnZombieAt: (typeId, x, y) => this.spawnZombie(typeId, { x, y }),
      spawnProp: (itemId, x, y) => { this.spawnProp(itemId, x, y); },
      announce: (payload) => this.events.emit(EVENTS.waveAnnounced, payload),
      getPlayerPosition: () => ({ x: this.player.x, y: this.player.y }),
    });

    // 位图特效池。素材/动画缺失时 `spawn()` 返回 null，调用方各自回落到图元表现，
    // 所以这里不需要在建池前判断素材是否就绪。
    this.effectSprites = new EffectSpritePool(this);
    this.particleSprites = new ParticleSpritePool(this);
    this.weaponEffects = new WeaponEffectManager(this, this.effectSprites);
    this.areaEffects = new AreaEffectFactory({
      scene: this,
      player: this.player,
      getZombies: () => this.getActiveZombies(),
      getProps: () => this.getActiveProps(),
      damageZombie: (zombie, amount, impact) => this.damageZombie(zombie, amount, impact),
      damagePlayer: (amount, source) => this.damagePlayer(amount, source),
      detonateProp: (prop, chainSet) => this.triggerProp(prop, chainSet),
      damageObstacles: (x, y, radius, amount) => this.damageBreakableObstaclesInRadius(x, y, radius, amount, 'blast'),
      effectSprites: this.effectSprites,
      particleSprites: this.particleSprites,
    });
    this.lureSystem = new LureSystem(this, this.mode === 'level' ? this.getCurrentLevel()?.lures ?? [] : []);
    this.countershots = new CountershotSystem({
      scene: this,
      player: this.player,
      bullets: this.bulletPool.phaserGroup,
      zombies: this.zombiePool.phaserGroup,
      obstacles: this.obstacleGroup,
      areaEffects: this.areaEffects,
      isRunning: () => !this.gameEnded && this.pauseReason === null,
    });
    this.enemyAbilitySystem = new EnemyAbilitySystem({
      scene: this,
      projectilePool: this.enemyProjectilePool,
      areaEffects: this.areaEffects,
      spawnZombieAt: (typeId, x, y) => {
        if (this.mode === 'frenzy' && this.getActiveZombies().length >= FRENZY_ENEMY_CAP - 1) return null;
        if (this.state.corridor && (!isCorridorRunning(this.state.corridor) || this.state.corridor.checkpointPending || this.getActiveZombies().length >= CORRIDOR_ENEMY_CAP - 4)) return null;
        return this.spawnZombie(typeId, { x, y });
      },
      fireCountershot: (source, targetX, targetY, ability) => this.countershots.fire(source, targetX, targetY, ability),
    });
    this.flameCone = new FlameConeSystem({
      scene: this,
      getZombies: () => this.getActiveZombies(),
      getObstacleTiles: () => this.obstacleTiles,
      damageZombie: (zombie, amount) => this.damageZombie(zombie, amount),
      spawnLinger: (x, y, def) => this.areaEffects.linger(x, y, def),
    });

    this.itemManager = new ItemManager({
      scene: this,
      state: this.state,
      input: this.inputManager,
      player: this.player,
      spawnDeployable: (itemId, x, y) => this.spawnProp(
        itemId,
        x,
        y,
        this.state.player.damageMultiplier,
      ),
      detonateProp: (prop) => this.triggerProp(prop),
      getProps: () => this.getActiveProps(),
      getZombies: () => this.getActiveZombies(),
    });
    this.medicineManager = new MedicineManager({
      scene: this,
      state: this.state,
      input: this.inputManager,
    });
    this.skillManager = new CharacterSkillManager({
      scene: this,
      state: this.state,
      input: this.inputManager,
      hooks: {
        pulse: (radius, damage, knockback) => {
          this.areaEffects.playerPulse(
            this.player.x,
            this.player.y,
            radius,
            // 技能伤害同样吃角色伤害倍率，否则破阵者的 1.2 倍在技能上凭空消失。
            damage * this.state.player.damageMultiplier,
            knockback,
          );
        },
        grantInvulnerability: (durationMs) => {
          this.player.grantInvulnerability(this.time.now, durationMs);
        },
        dash: (distance) => {
          const fromX = this.player.x;
          const fromY = this.player.y;
          const target = resolveDashTarget(
            fromX,
            fromY,
            this.player.getAimAngle(),
            distance,
            this.obstacleTiles,
            { width: GAME_WIDTH, height: GAME_HEIGHT, radius: 16 },
          );
          this.spawnDashTrail(fromX, fromY, target.x, target.y);
          this.player.teleportTo(target.x, target.y);
          return { fromX, fromY };
        },
        spawnBlockingTrail: (x, y, radius, durationMs) => {
          this.areaEffects.linger(x, y, {
            kind: 'dust',
            duration: durationMs,
            radius,
            blocksEnemies: true,
            color: 0xd8e4ef,
          });
        },
        presentActivation: (active) => this.presentSkillActivation(active),
      },
    });

    this.waveManager = new WaveManager({
      scene: this,
      mode: this.mode,
      levelId: this.levelId,
      spawnZombie: (typeId, scaling, batch) => this.spawnZombie(typeId, undefined, scaling, batch),
      hasAliveEnemies: () => this.getActiveZombies().length > 0 || this.time.now < this.bossDeathPendingUntil,
      getActiveEnemyCount: () => this.getActiveZombies().length,
      onWaveStarted: (waveNumber, wave) => {
        if (this.mode === 'level' && this.levelId) SaveManager.recordCampaignProgress(this.levelId, { wave: waveNumber });
        this.state.waveIndex = waveNumber;
        this.events.emit(EVENTS.waveChanged);
        this.announceWave(waveNumber, wave);
        if (this.mode === 'endless') {
          this.spawnEndlessProps(waveNumber, wave.endless);
          const nextChapter = wave.endless?.chapter ?? 1;
          if (nextChapter !== this.activeEndlessChapter) {
            const spec = resolveEndlessChapterTheme(nextChapter);
            const nextBackdrop = renderBattlefield(this, this.mode, this.levelId, {
              themeOverride: spec.themeId,
              moodOverride: spec.mood,
            });
            if (nextBackdrop) {
              this.battlefieldBackdrop?.destroy();
              this.battlefieldBackdrop = nextBackdrop;
            }
            this.ambientOverlay?.setTheme(spec.themeId, spec.mood);
            this.activeEndlessChapter = nextChapter;
          }
        }
      },
      onSegmentStarted: (waveIndex, segmentIndex) => {
        this.scriptedMoments.notifySegmentStarted(waveIndex, segmentIndex);
      },
      onWaveCleared: (_waveNumber, wave) => this.handleWaveCleared(wave),
      onComplete: () => this.handleLevelClear(),
    });

    this.loadObstacles();
    this.loadInitialProps();
    this.setupPhysics();
    if (this.mode === 'frenzy') this.startFrenzy();
    else if (this.mode === 'corridor') this.startCorridor();
    else this.waveManager.start();
    // 通道模式柱位钳制必须挂在 POST_UPDATE：Arcade 的 `body.postUpdate` 也是这个事件，
    // 它把本帧物理步进的位移写回显示对象。只在场景 update 里钳制会留下一帧越界渲染
    // （实测低帧率下渲染位置在 96 与约 82 之间来回跳），冲刺落点同样要在这里兜住。
    if (this.mode === 'corridor') {
      this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.clampCorridorPlayer, this);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
    // 场景走 sleep/wake 挂起战局，create 每次重新注册，所以必须在 shutdown 时成对摘掉。
    this.events.on(Phaser.Scenes.Events.WAKE, this.handleWake, this);
    this.events.on(CARD_SELECTED_EVENT, this.handleCardSelected, this);
    this.events.on(WEAPON_SELECTED_EVENT, this.handleCorridorWeaponSelected, this);

    if (this.scene.isActive(SCENES.hud) || this.scene.isSleeping(SCENES.hud)) {
      this.scene.stop(SCENES.hud);
    }
    this.scene.launch(SCENES.hud);
    this.scene.bringToTop(SCENES.hud);

    this.emitStateChanged();
    this.events.emit(EVENTS.pauseChanged, this.pauseReason);
  }

  private startFrenzy(): void {
    const run = this.state.frenzy;
    if (!run) return;
    this.weaponManager.resupplyOwnedWeapons(5);
    this.frenzyDirector = new FrenzyDirector({
      scene: this,
      run,
      spawn: (id, position, scaling) => this.spawnZombie(id, position, scaling),
      enemyCount: () => this.getActiveZombies().length,
      grantReward: (id) => this.grantFrenzyReward(id),
      announce: (title, detail) => {
        if (run.phase === 'boss') {
          this.battleMusicMode = 'boss';
          SoundManager.setMusic('boss');
        }
        this.time.delayedCall(0, () => this.events.emit(EVENTS.waveAnnounced, {
          title, subtitle: detail, accent: 0xfbc02d,
        }));
      },
    });
    for (const position of [{ x: 320, y: 250 }, { x: 940, y: 250 }, { x: 510, y: 555 }]) {
      this.spawnProp('barrel_oil', position.x, position.y);
    }
    this.frenzyDirector.start();
  }

  /**
   * 通道模式开局状态：预设 run、预设强化与弹匣重填。
   *
   * 必须在 `createInitialState` 之后、建卡池与导演之前完成——`startCorridor`
   * 拿不到 `state.corridor` 时会静默返回，表现为「进了通道模式但一个僵尸都不刷、
   * 也永远不结算」的空场景；单测只覆盖纯规则，抓不到这类接线缺失。
   */
  private initializeCorridorRun(): void {
    this.corridorWeaponChoices = [];
    const run = createCorridorRun(this.corridorPresetId, Math.floor(Math.random() * 0x100000000));
    run.recordEligible = !isDeveloperCheatEnabled() && !TESTING_FLAGS.unlockAllWeapons;
    this.state.corridor = run;
    this.state.player.activeEnhancements = new Set(CORRIDOR_PRESETS[this.corridorPresetId].enhancements);
    for (const weaponId of this.state.player.ownedWeapons) {
      const weapon = EnhancementManager.resolveWeaponDef(weaponId, this.state.player.activeEnhancements);
      this.state.player.ammoInMag[weaponId] = weapon.magazineSize;
    }
  }

  /** 通道模式柱位钳制（POST_UPDATE 兜底，见 create 中的注册说明）。 */
  private clampCorridorPlayer(): void {
    if (!this.player || !this.corridorDirector) return;
    const clampedX = clampCorridorColumnX(this.player.x);
    if (clampedX === this.player.x) return;
    this.player.teleportTo(clampedX, this.player.y);
  }

  /** 通道模式开局:建卡片池与队友分队,交由 CorridorDirector 编排刷怪与投放。 */
  private startCorridor(): void {
    const run = this.state.corridor;
    if (!run) return;
    this.allySquad = new AllySquad({
      scene: this,
      bulletPool: this.bulletPool,
      getZombies: () => this.getActiveZombies(),
      getLeader: () => ({ x: this.player.x, y: this.player.y, angle: this.player.getAimAngle() }),
      getFireRateFactor: () => getCorridorFireRateFactor(this.state.corridor),
      getDamageFactor: () => resolveCorridorVolleyBonus(this.state.corridor).damageFactor,
      isAdvancing: () => !this.gameEnded && this.pauseReason === null && isCorridorRunning(this.state.corridor),
      getElapsedMs: () => this.state.corridor?.elapsedMs ?? 0,
    });
    this.corridorDirector = new CorridorDirector({
      scene: this,
      run,
      spawn: (id, position, scaling) => this.spawnZombie(id, position, scaling),
      enemyCount: () => this.getActiveZombies().length,
      getActiveZombies: () => this.getActiveZombies(),
      spawnChoice: kind => this.spawnCorridorChoice(kind),
      onCheckpoint: () => this.handleCorridorCheckpoint(),
      getPlayerPosition: () => ({ x: this.player.x, y: this.player.y }),
      onBossSpawn: (boss) => {
        this.battleMusicMode = 'boss';
        SoundManager.setMusic('boss');
        this.events.emit(EVENTS.waveAnnounced, { title: `首领进场 · ${boss.def.name}`, subtitle: '跨道追击 · 留意前摇，换位后集中火力', accent: 0xff6f4a });
      },
      onBossDefeated: () => {
        this.battleMusicMode = 'battle';
        SoundManager.setMusic('battle');
        this.grantCorridorSupply();
        this.events.emit(EVENTS.waveAnnounced, { title: '首领击破', subtitle: '反击补给就位 · 守住余下尸潮', accent: 0x8fe8ff });
      },
      onEliteDefeated: elite => {
        this.grantCorridorSupply();
        this.areaEffects.playerPulse(elite.x, elite.y, 210, 180, 0);
        this.events.emit(EVENTS.pickupCollected, { title: `${elite.def.name} 击破 · 冲击清场 / 护盾补给`, accent: 0xffd37b });
      },
      announce: (title, detail) => {
        this.time.delayedCall(0, () => this.events.emit(EVENTS.waveAnnounced, {
          title, subtitle: detail, accent: 0x8fe8ff,
        }));
      },
      onBreach: () => this.handleCorridorEnd(),
    });
    this.corridorDirector.start();
  }

  private spawnCorridorChoice(kind: CorridorChoiceKind): boolean {
    const run = this.state.corridor;
    if (!run || !isCorridorRunning(run) || !this.cardPool || this.cardPool.getActive().length > 0) return false;
    const upper = this.cardPool.tryAcquire();
    if (!upper) return false;
    upper.setActive(true);
    const lower = this.cardPool.tryAcquire();
    if (!lower) {
      upper.despawn();
      return false;
    }
    const offers = createCorridorChoice(run, kind, this.state.player.ownedWeapons, this.state.player.activeEnhancements);
    const choiceId = ++run.choiceSerial;
    run.activeChoiceId = choiceId;
    const health = getCorridorCardHealth(kind === 'arsenal' ? offers[0].kind : kind === 'ally' ? 'ally' : 'build', run);
    upper.spawn(GAME_WIDTH + 60, CORRIDOR_LANE.item.centerY, offers[0].kind, health, 'item', { id: choiceId, offer: offers[0] });
    lower.spawn(GAME_WIDTH + 60, CORRIDOR_LANE.ally.centerY, offers[1].kind, health, 'ally', { id: choiceId, offer: offers[1] });
    this.events.emit(EVENTS.pickupCollected, { title: `二选一 · ${offers[0].title} / ${offers[1].title}`, accent: 0x8fe8ff });
    return true;
  }

  private resolveAvailableCorridorCard(kind: CorridorCardKind): CorridorCardKind {
    const run = this.state.corridor;
    if (!run) return kind;
    const weapons = this.state.player.ownedWeapons;
    if (kind === 'weapon' && corridorHasFullArsenal(weapons)) return corridorCanOfferEnhancement(weapons, this.state.player.activeEnhancements) ? 'enhancement' : 'barrage';
    if (kind === 'enhancement') return !corridorHasFullArsenal(weapons) ? 'weapon' : corridorCanOfferEnhancement(weapons, this.state.player.activeEnhancements) ? 'enhancement' : 'barrage';
    const weaponAvailable = weapons.length < MAX_WEAPON_LOADOUT_SIZE && CORRIDOR_WEAPON_REWARD_POOL.some(weapon => !weapons.includes(weapon));
    return resolveCorridorRewardKind(kind, run, weaponAvailable);
  }

  private resolveCorridorCard(card: CorridorCard): void {
    const run = this.state.corridor;
    if (!run || !isCorridorRunning(run) || !card.active) return;
    const offer = card.offer;
    if (card.choiceId !== null) {
      const definition = CORRIDOR_CARDS[card.kind];
      if (!claimCorridorChoice(run, card.choiceId, offer ?? { id: card.kind, kind: card.kind, title: definition.title, description: definition.subtitle, accent: definition.accent })) return;
      this.cardPool?.forEachActive(sibling => {
        if (sibling !== card && sibling.choiceId === card.choiceId) sibling.despawn();
      });
    }
    const toast = (title: string, accent: number) => {
      this.events.emit(EVENTS.pickupCollected, { title, accent });
      SoundManager.play('pickup');
    };
    let applied = true;
    switch (card.kind) {
      case 'build':
        applied = Boolean(offer?.buildId && applyCorridorBuildChoice(run, offer.buildId));
        if (!applied) this.grantCorridorSupply();
        this.events.emit(EVENTS.weaponChanged);
        break;
      case 'projectile':
        applied = addCorridorBonusProjectile(run);
        if (!applied) this.grantCorridorSupply();
        this.events.emit(EVENTS.weaponChanged);
        break;
      case 'damage':
        applied = addCorridorDamageStack(run);
        if (!applied) this.grantCorridorSupply();
        this.events.emit(EVENTS.weaponChanged);
        break;
      case 'weapon': {
        if (!offer?.weaponId) {
          applied = this.openCorridorWeaponChoice();
          if (!applied) this.grantCorridorSupply();
          break;
        }
        const owned = new Set(this.state.player.ownedWeapons);
        const candidateId = offer?.weaponId ?? CORRIDOR_WEAPON_REWARD_POOL.find((weaponId) => !owned.has(weaponId));
        applied = candidateId ? this.weaponManager.pickupWeapon(candidateId, false) : false;
        if (!applied) this.grantCorridorSupply();
        break;
      }
      case 'enhancement':
        applied = this.handleEnhancementPickup();
        if (!applied) this.grantCorridorSupply();
        break;
      case 'supply':
        this.grantCorridorSupply();
        break;
      case 'barrage':
        this.fireCorridorBarrage();
        break;
      case 'ally':
        applied = Boolean(this.allySquad?.trySpawnAlly(offer?.allyRole));
        if (applied) addCorridorAlly(run, offer?.allyRole);
        else {
          this.grantCorridorSupply();
          applied = false;
        }
        break;
    }
    addCorridorCardScore(run, card.kind);
    this.state.score += CORRIDOR_CARDS[card.kind].scoreBonus;
    this.events.emit(EVENTS.scoreChanged);
    const accent = offer?.accent ?? CORRIDOR_CARDS[card.kind].accent;
    const title = offer?.title ?? CORRIDOR_CARDS[card.kind].title;
    const detail = offer?.weaponId ? `已编入第 ${this.state.player.ownedWeapons.indexOf(offer.weaponId) + 1} 槽` : (offer?.description ?? CORRIDOR_CARDS[card.kind].subtitle).replace(/\n/g, ' · ');
    const label = applied
      ? `已选择 · ${title} · ${detail}`
      : `击破 · ${title} · 已达上限，转为战地整补`;
    toast(label, accent);
    this.spawnImpactBurst(card.x, card.y, accent, 8);
    card.despawn();
  }

  private openCorridorWeaponChoice(): boolean {
    const run = this.state.corridor;
    if (!run || !isCorridorRunning(run) || this.pauseReason !== null) return false;
    const choices = drawCorridorWeapons(run, this.state.player.ownedWeapons);
    if (choices.length === 0) return false;
    this.corridorWeaponChoices = choices;
    this.scene.launch(SCENES.cardSelection, { weaponChoices: choices, ownedWeaponCount: this.state.player.ownedWeapons.length });
    this.scene.bringToTop(SCENES.cardSelection);
    this.setPause('cardSelection');
    return true;
  }

  private handleCorridorWeaponSelected(weaponId: WeaponId | null): void {
    const run = this.state.corridor;
    if (!run || !isCorridorRunning(run) || this.pauseReason !== 'cardSelection' || this.corridorWeaponChoices.length === 0) return;
    if (weaponId !== null && !this.corridorWeaponChoices.includes(weaponId)) return;
    if (weaponId && this.weaponManager.pickupWeapon(weaponId, true)) {
      run.choicesMade.push({ at: run.elapsedMs, offerId: `weapon:${weaponId}`, label: WEAPONS[weaponId].name });
      this.events.emit(EVENTS.pickupCollected, { title: `已装备 ${WEAPONS[weaponId].name} · 军械 ${this.state.player.ownedWeapons.length}/6`, accent: WEAPONS[weaponId].color });
    }
    this.corridorWeaponChoices = [];
    this.handleCardSelected(null);
  }

  private grantCorridorSupply(): void {
    if (!this.state.corridor || !grantCorridorSupport(this.state.corridor)) return;
    this.weaponManager.refillCurrentMagazine();
    const player = this.state.player;
    player.health = Math.min(player.maxHealth, player.health + Math.ceil(player.maxHealth * CORRIDOR_SUPPLY_HEAL_RATIO));
    this.events.emit(EVENTS.healthChanged);
    this.events.emit(EVENTS.characterSkillChanged);
  }

  private fireCorridorBarrage(): void {
    const run = this.state.corridor;
    if (!run || !isCorridorRunning(run)) return;
    run.barragesUsed += 1;
    CORRIDOR_BARRAGE.centers.forEach((positionX, index) => {
      this.time.delayedCall(index * CORRIDOR_BARRAGE.intervalMs, () => {
        if (this.gameEnded || !isCorridorRunning(this.state.corridor)) return;
        this.areaEffects.playerPulse(positionX, CORRIDOR_LANE.main.centerY, CORRIDOR_BARRAGE.radius, CORRIDOR_BARRAGE.damage, 0);
      });
    });
  }

  private updateCorridorSkill(blocked: boolean): void {
    if (blocked || !this.inputManager.justPressed('useSkill')) return;
    if (!activateCorridorAssault(this.state.corridor)) return;
    SoundManager.play('streak');
    this.events.emit(EVENTS.characterSkillChanged);
    this.events.emit(EVENTS.pickupCollected, { title: `${CORRIDOR_ASSAULT.name} · 全队火力爆发`, accent: CORRIDOR_ASSAULT.accentColor });
  }

  private handleCorridorEnd(): void {
    const run = this.state.corridor;
    if (!run || this.gameEnded || isCorridorRunning(run) || run.phase === 'checkpoint') return;
    this.gameEnded = true;
    this.medicineManager.clearOnDeath();
    this.destroyMedicineUseProgress();
    this.physics.world.resume();
    this.state.score += getCorridorSurvivalBonus(run);
    this.finalCombatDiagnostics = this.buildCombatDiagnostics();
    const records = SaveManager.load<CorridorRecords>(SAVE_KEYS.corridorRecords, {});
    const newRecord = updateCorridorRecord(records, CORRIDOR_VERSION, run, this.state.score);
    if (newRecord) SaveManager.save(SAVE_KEYS.corridorRecords, records);
    SoundManager.play('gameOver');
    this.scene.start(SCENES.corridorResult, {
      run: structuredClone(run),
      totalScore: this.state.score,
      newRecord,
      best: records[CORRIDOR_VERSION]?.[run.presetId] ?? null,
      weapons: [...this.state.player.ownedWeapons], enhancements: [...this.state.player.activeEnhancements],
    });
  }

  private handleCorridorCheckpoint(): void {
    const run = this.state.corridor;
    if (!run || run.phase !== 'checkpoint' || this.pauseReason !== null || this.gameEnded) return;
    this.cardPool?.forEachActive(card => card.despawn());
    run.activeChoiceId = null;
    this.bulletPool.forEachActive(bullet => bullet.despawn());
    this.enemyProjectilePool.forEachActive(projectile => projectile.despawn());
    this.countershots.clearProjectiles();
    this.areaEffects.clearTransientEffects();
    this.slowMotion.reset();
    this.setPause('menu');
    const totalScore = this.state.score + getCorridorSurvivalBonus(run);
    const records = SaveManager.load<CorridorRecords>(SAVE_KEYS.corridorRecords, {});
    const newRecord = updateCorridorRecord(records, CORRIDOR_VERSION, run, totalScore);
    if (newRecord) SaveManager.save(SAVE_KEYS.corridorRecords, records);
    this.scene.sleep(SCENES.hud);
    this.scene.launch(SCENES.corridorResult, {
      run: structuredClone(run), totalScore, newRecord,
      best: records[CORRIDOR_VERSION]?.[run.presetId] ?? null, canContinue: true,
      weapons: [...this.state.player.ownedWeapons], enhancements: [...this.state.player.activeEnhancements],
    });
    this.scene.sleep();
  }

  continueCorridorChallenge(): boolean {
    const run = this.state.corridor;
    if (!run || this.gameEnded || !continueCorridorRound(run)) return false;
    this.scene.wake();
    this.events.emit(EVENTS.waveAnnounced, { title: `继续挑战 · 第 ${run.round + 1} 轮`, subtitle: '保留构筑与队伍 · 更强的三位首领正在接近', accent: 0x8fe8ff });
    return true;
  }

  private grantFrenzyReward(id: FrenzyRewardId): void {
    const reward = FRENZY_REWARDS[id];
    if (id === 'ammo') this.weaponManager.refillCurrentMagazine();
    if (id === 'supply') {
      const player = this.state.player;
      player.health = Math.min(player.maxHealth, player.health + Math.ceil(player.maxHealth * 0.35));
      this.itemManager.addItem('mine', 2);
      this.weaponManager.resupplyOwnedWeapons(2);
      this.events.emit(EVENTS.healthChanged);
      this.events.emit(EVENTS.itemChanged);
    }
    if (this.state.frenzy) this.state.score = getFrenzyScore(this.state.frenzy).total;
    this.events.emit(EVENTS.scoreChanged);
    this.events.emit(EVENTS.pickupCollected, { title: `${reward.name} · ${reward.description}`, accent: 0xfbc02d });
    SoundManager.play('streak');
  }

  private handleFrenzyEnd(): void {
    const run = this.state.frenzy;
    if (!run || this.gameEnded || isFrenzyRunning(run)) return;
    this.gameEnded = true;
    this.medicineManager.clearOnDeath();
    this.destroyMedicineUseProgress();
    this.physics.world.resume();
    this.state.score = getFrenzyScore(run).total;
    this.finalCombatDiagnostics = this.buildCombatDiagnostics();
    if (isDeveloperCheatEnabled()) run.recordEligible = false;
    const records = SaveManager.load<FrenzyRecords>(SAVE_KEYS.frenzyRecords, {});
    const newRecord = updateFrenzyRecord(records, FRENZY_VERSION, run);
    if (newRecord) SaveManager.save(SAVE_KEYS.frenzyRecords, records);
    SoundManager.play(run.phase === 'won' ? 'levelClear' : 'gameOver');
    this.scene.start(SCENES.frenzyResult, {
      run: { ...run, targets: { ...run.targets } },
      newRecord,
      best: records[FRENZY_VERSION]?.[run.presetId] ?? null,
    });
  }

  private handleCardSelected(enhancementId: string | null): void {
    if (this.state.corridor && (!isCorridorRunning(this.state.corridor) || this.pauseReason !== 'cardSelection')) return;
    if (this.state.corridor && enhancementId && !corridorHasFullArsenal(this.state.player.ownedWeapons)) return;
    this.corridorWeaponChoices = [];
    if (enhancementId) {
      const previousEnhancements = new Set(this.state.player.activeEnhancements);
      this.state.player.activeEnhancements.add(enhancementId);
      const card = ENHANCEMENTS[enhancementId];
      if (card) {
        if (this.state.corridor) this.state.corridor.choicesMade.push({ at: this.state.corridor.elapsedMs, offerId: `enhancement:${enhancementId}`, label: card.cardTitle });
        const notice = this.resolveCardSelectionNotice?.(card.cardTitle, previousEnhancements)
          ?? { title: `强化 · ${card.cardTitle}`, accent: 0x58c9dd };
        this.events.emit(EVENTS.pickupCollected, notice);
      }
      // 强化会改写弹匣容量、射速和连发方式，必须让 HUD 重新读一次生效后的定义。
      this.events.emit(EVENTS.weaponChanged);
      this.events.emit(EVENTS.ammoChanged);
    }
    this.scene.stop(SCENES.cardSelection);
    this.inputManager?.clearBufferedActions();
    this.setPause(null);
    if (this.tryOpenPendingEndlessCheckpoint?.()) {
      return;
    }
    if (this.rewardContinuationPending) {
      this.rewardContinuationPending = false;
      this.waveManager.continueAfterReward();
    }
    // 排队中的强化包在本次抽卡收尾后立刻续上，顺序与掉落顺序一致。
    // 放在 continueAfterReward 之后：波次奖励的解冻优先，避免两条暂停链互相压住。
    this.drainPendingEnhancementPacks();
    if (this.pauseReason === null) this.flushPendingWaveRewardNotice();
  }

  /** 组合选卡提示与刚跨过门槛的流派成形/精通共鸣提示。 */
  private resolveCardSelectionNotice(
    cardTitle: string,
    previousEnhancements: ReadonlySet<string>,
  ): { title: string; accent: number } {
    const unlockedSynergy = detectUnlockedSynergyTier(previousEnhancements, this.state.player.activeEnhancements);
    if (!unlockedSynergy) {
      return { title: `强化 · ${cardTitle}`, accent: 0x58c9dd };
    }
    return {
      title: `强化 · ${cardTitle}\n流派${unlockedSynergy.tierLabel} · ${unlockedSynergy.label}`,
      accent: unlockedSynergy.accent,
    };
  }

  /** 若无尽章节 Boss 的全部奖励与排队抽卡已收尾，则打开章间检查点并返回 true。 */
  private tryOpenPendingEndlessCheckpoint(): boolean {
    if (this.pendingEndlessCheckpointChapter === null) return false;
    this.drainPendingEnhancementPacks();
    if (!canOpenPendingEndlessCheckpoint({
      mode: this.mode,
      pendingChapter: this.pendingEndlessCheckpointChapter,
      pendingEnhancementPacks: this.pendingEnhancementPacks,
      pauseReason: this.pauseReason,
      gameEnded: this.gameEnded,
    })) {
      return this.pauseReason !== null;
    }
    this.flushPendingWaveRewardNotice();
    this.openEndlessCheckpoint();
    return true;
  }

  private flushPendingWaveRewardNotice(): void {
    const notice = this.pendingWaveRewardNotice;
    this.pendingWaveRewardNotice = null;
    if (notice) this.events.emit(EVENTS.pickupCollected, notice);
  }

  /**
   * 弹出一个排队中的强化包。
   *
   * 只弹一个而不是循环弹完：`handleEnhancementPickup` 成功会重新进入
   * `pauseReason === 'cardSelection'`，剩下的必须等下一次 `handleCardSelected`。
   * 循环会在同一帧连续 launch 同一个场景，把前一次的卡面直接顶掉。
   */
  private drainPendingEnhancementPacks(): void {
    if (this.pendingEnhancementPacks <= 0) return;
    if (this.pauseReason !== null || this.gameEnded) return;

    this.pendingEnhancementPacks -= 1;
    if (!this.handleEnhancementPickup()) {
      // 没能弹出来（例如已经被其它原因暂停）就把这一份放回队列，不静默丢弃。
      this.pendingEnhancementPacks += 1;
    }
  }

  update(_time: number, delta: number): void {
    if (this.gameEnded) return;
    if (this.pauseReason !== null) {
      this.watchdogCardSelection();
      return;
    }

    const frenzy = this.state.frenzy;
    if (frenzy) {
      if (!isFrenzyRunning(frenzy)) return;
      if (isDeveloperCheatEnabled()) frenzy.recordEligible = false;
      advanceFrenzy(frenzy, delta);
      this.state.stats.elapsedMs = frenzy.elapsedMs;
      if (!isFrenzyRunning(frenzy)) {
        this.handleFrenzyEnd();
        return;
      }
    } else if (this.state.corridor) {
      const corridor = this.state.corridor;
      if (!isCorridorRunning(corridor)) return;
      if (isDeveloperCheatEnabled()) corridor.recordEligible = false;
      advanceCorridor(corridor, delta);
      this.state.stats.elapsedMs = corridor.elapsedMs;
      if (!isCorridorRunning(corridor)) {
        this.handleCorridorEnd();
        return;
      }
    } else {
      this.state.stats.elapsedMs += delta;
    }
    this.updateEndlessOverdrive(this.time.now);
    const weaponId = this.state.player.currentWeaponId;
    this.state.stats.weaponUsageMs[weaponId] = (this.state.stats.weaponUsageMs[weaponId] ?? 0) + delta;
    // 无对象分配地累计有限武器可用时长，替代每帧构造 WeaponStatus[] + filter。
    if (this.weaponManager.accumulateWeaponAvailability(delta, this.state.stats.weaponAvailableMs)) {
      this.state.stats.finiteWeaponsUnavailableMs += delta;
    }

    const wasMedicineChanneling = this.medicineManager.isChanneling();
    this.medicineManager.update(delta);
    const lowHealth = this.state.player.health / this.state.player.maxHealth < 0.2;
    const medicineChanneling = this.medicineManager.isChanneling();
    if (!wasMedicineChanneling && medicineChanneling) {
      this.weaponManager.interruptReload();
    }
    // 开火意图上提到移速计算之前：负重要当帧生效，而武器开火本身也复用同一个值，
    // 避免同一帧从输入里读两次得到不一致的结果。
    const fireHeld = !medicineChanneling && this.inputManager.isDown('fire');
    const fireJustPressed = !medicineChanneling && this.inputManager.justPressed('fire');
    // 技能在 player.update 之前处理：相位疾冲会直接改坐标，晚一步会被本帧的
    // 速度积分覆盖，表现为「按了 E 但只挪了一点」。
    if (this.mode === 'corridor') this.updateCorridorSkill(medicineChanneling);
    else this.skillManager.update(medicineChanneling);
    const skillActive = this.mode === 'corridor' ? isCorridorAssaultActive(this.state.corridor) : this.skillManager.isActive();
    const character = getCharacterDef(this.state.player.characterId);
    // 负重必须在 player.update 之前推进，否则移速会慢一帧（说明见 WeaponManager.updateMobility）。
    this.weaponMobility = this.weaponManager.updateMobility(delta, fireHeld);
    this.player.update(
      this.inputManager,
      this.state.player.moveSpeed
        * (lowHealth ? 1.2 : 1)
        * this.medicineManager.getMoveSpeedMultiplier()
        * this.weaponMobility.multiplier
        * skillMoveSpeedMultiplier(character.active, this.mode !== 'corridor' && skillActive),
    );
    this.player.setSkillActive(skillActive, this.mode === 'corridor' ? CORRIDOR_ASSAULT.accentColor : character.accentColor);
    const shield = this.mode === 'corridor' ? getCorridorShield(this.state.corridor) : 0;
    this.player.setShieldCharge(shield / CORRIDOR_SUPPORT.shield, `护盾 ${Math.ceil(shield)}`);
    this.player.setEncumbrance(this.weaponMobility.load);
    this.syncMedicineUseProgress();
    this.updateCharacterPassive(delta);
    this.syncLowHealthFeedback(lowHealth);
    SoundManager.setListenerPosition(this.player.x, this.player.y);
    this.handleWeaponInput();
    this.player.setWeaponVisual(this.state.player.currentWeaponId);
    const fireFeedback = this.weaponManager.update(
      this.time.now,
      this.player,
      fireHeld,
      fireJustPressed,
    );
    this.player.updateWeaponPose(delta, this.weaponManager.getReloadStatus());
    if (fireFeedback) {
      this.player.playFireFeedback(fireFeedback.color);
      this.weaponEffects.playFire(
        fireFeedback,
        this.state.player.currentWeaponId,
        this.weaponMobility.braceRatio,
      );
    }
    // 必须在 player.update 之后：火焰跟着枪口画，早一步就会挂在上一帧的位置上。
    this.flameCone.update(this.time.now, this.weaponManager.getActiveCone(), this.player.getMuzzle());
    this.weaponEffects.update(
      this.time.now,
      this.state.player.currentWeaponId,
      this.player.getMuzzle(),
      this.weaponMobility.braceRatio,
    );
    const pointerWorld = this.inputManager.getPointerWorld();
    this.aimReticle.setPosition(pointerWorld.x, pointerWorld.y);
    this.itemManager.update(!medicineChanneling);
    this.lureSystem.update(
      this.time.now, this.player,
      this.inputManager.justPressed('interact') && !medicineChanneling,
      formatKeybind(this.getKeybinds().interact),
    );
    this.areaEffects.update(this.time.now);
    this.ambientOverlay?.update(delta, this.time.now);
    this.countershots.update();
    this.updateBullets();
    this.updateEnemyProjectiles();
    this.updateCards();
    this.updateZombies(delta);
    if (this.frenzyDirector) this.frenzyDirector.update(this.player);
    else if (this.corridorDirector) {
      this.corridorDirector.update();
      this.allySquad?.update();
    } else this.waveManager.update(this.time.now);
    // 剧本时刻的条件触发（如濒死包夹）走每帧心跳；未配置时刻的模式内部直接短路。
    this.scriptedMoments.update(
      this.state.waveIndex,
      this.state.player.maxHealth > 0 ? this.state.player.health / this.state.player.maxHealth : 0,
    );
  }

  /**
   * 抽卡冻结看门狗。
   *
   * `pauseReason === 'cardSelection'` 是一个只有抽卡场景能解开的锁：解冻只发生在
   * `CARD_SELECTED_EVENT` 上，而只有 `CardSelectionScene` 会发这个事件。
   * 一旦抽卡场景没能真正跑起来（历史故障：`setPause` 的 pauseChanged 监听器抛异常，
   * 把已排队的 `scene.launch` 连带废掉），这把锁就永远解不开，整局彻底卡死。
   *
   * 这里不去猜为什么没起来，只守住「冻结必须有对应界面」这条不变量：
   * 宽限期内允许缺席（`scene.launch` 是入队执行，需要几帧才生效），
   * 超时则按「跳过本次强化」收场——宁可损失一张卡，也不能让玩家丢掉整局。
   * 详见 questions/2026-08-22-强化卡拾取卡死.md
   */
  private watchdogCardSelection(): void {
    if (this.pauseReason !== 'cardSelection') return;
    if (this.scene.isActive(SCENES.cardSelection) || this.scene.isSleeping(SCENES.cardSelection)) return;
    // 用主循环时间而不是场景时钟：冻结期间 timeScale 为 0，场景计时器不再累计。
    const stalledFor = this.game.loop.time - this.cardSelectionPausedAt;
    if (stalledFor < CARD_SELECTION_LAUNCH_GRACE_MS) return;

    console.error(
      `[GameScene] 抽卡界面在 ${Math.round(stalledFor)}ms 内没有启动，`
      + '按跳过本次强化自愈，避免整局卡死',
    );
    this.events.emit(EVENTS.pickupCollected, { title: '强化界面异常 · 已跳过', accent: 0xff7668 });
    this.handleCardSelected(null);
  }

  getState(): GameState {
    return this.state;
  }

  getModeLabel(): string {
    if (this.mode === 'frenzy') return '狂潮挑战';
    if (this.mode === 'corridor') return '通道模式';
    return this.mode === 'endless' ? '无尽模式' : '关卡模式';
  }

  getLevelLabel(): string {
    if (this.mode === 'frenzy') return FRENZY_PRESETS[this.frenzyPresetId].name;
    if (this.mode === 'corridor') return CORRIDOR_PRESETS[this.corridorPresetId].name;
    if (this.mode === 'endless') return '生存战场';
    return this.getCurrentLevel()?.name ?? this.levelId ?? '未知关卡';
  }

  getWaveTotal(): number | null {
    if (this.mode !== 'level') return null;
    const level = this.getCurrentLevel();
    if (!level) return null;
    return level.waves.length + (level.boss ? 1 : 0);
  }

  getEndlessWaveMeta(): EndlessWaveMeta | null {
    return this.mode === 'endless' ? this.waveManager.getEndlessWaveMeta() : null;
  }

  /** 通道模式 HUD 读数。非通道或未开局返回 null。 */
  getCorridorStatus(): {
    elapsedMs: number;
    phaseIndex: number;
    phaseName: string;
    bonusProjectiles: number;
    damageStacks: number;
    allies: number;
    maxAllies: number;
    cardKills: number;
    shield: number;
    shieldRemainingMs: number;
    bossesDefeated: number;
    bossGoal: number;
    buildName: string;
    buildLevel: number;
    clearing: boolean;
    weaponCount: number;
    enhancementCount: number;
    enemies: number;
    elitesAlive: number;
    elitesDefeated: number;
  } | null {
    const run = this.state?.corridor;
    if (this.mode !== 'corridor' || !run) return null;
    const summary = this.corridorDirector?.getPhaseSummary() ?? resolveCorridorPhase(run.elapsedMs);
    return {
      elapsedMs: run.elapsedMs,
      phaseIndex: summary.index,
      phaseName: summary.name,
      bonusProjectiles: run.bonusProjectiles,
      damageStacks: run.damageStacks,
      allies: this.allySquad?.count ?? 0,
      maxAllies: CORRIDOR_MAX_ALLIES,
      cardKills: run.cardKills,
      shield: getCorridorShield(run),
      shieldRemainingMs: getCorridorShield(run) > 0 ? Math.max(0, run.shieldUntilMs - run.elapsedMs) : 0,
      bossesDefeated: run.bossesDefeated,
      bossGoal: getCorridorBossGoal(run),
      buildName: run.buildId ? CORRIDOR_BUILDS[run.buildId].name : '构筑待选',
      buildLevel: run.buildLevel,
      clearing: run.checkpointPending,
      weaponCount: this.state.player.ownedWeapons.length,
      enhancementCount: this.state.player.activeEnhancements.size,
      enemies: this.getActiveZombies().length,
      elitesAlive: this.getActiveZombies().filter(zombie => zombie.elite).length,
      elitesDefeated: run.elitesDefeated,
    };
  }

  /**
   * 固定关卡当前阶段的可读目标。无尽模式恒为 null（那边由 `getEndlessWaveMeta` 承担）。
   *
   * `waveIndex` 是 1 基的；Boss 波的下标会越过 `waves` 数组，此时返回 null，
   * 由 Boss 专属播报接手，不需要额外分支。
   */
  getWaveObjective(): WaveObjectiveDef | null {
    if (this.mode !== 'level') return null;
    return this.getCurrentLevel()?.waves[this.state.waveIndex - 1]?.objective ?? null;
  }

  getEndlessOverdriveStatus(): {
    multiplier: number;
    remaining: number;
    milestone: number;
    label: string;
    color: number;
    ammoFree: boolean;
  } | null {
    if (this.mode !== 'endless') return null;
    const overdrive = this.state.player.endlessOverdrive;
    if (!overdrive) return null;
    const referenceTime = this.pauseReason !== null && this.frozenAtLoopTime > 0
      ? this.frozenAtLoopTime
      : this.time.now;
    if (referenceTime >= overdrive.expiresAt) return null;
    return {
      multiplier: overdrive.multiplier,
      remaining: Math.max(0, overdrive.expiresAt - referenceTime),
      milestone: overdrive.milestone,
      label: overdrive.label,
      color: overdrive.color,
      ammoFree: Boolean(overdrive.ammoFree),
    };
  }

  private updateCharacterPassive(delta: number): void {
    const character = getCharacterDef(this.state.player.characterId);
    const passive = character.passive;
    const runtime = this.state.player.characterPassive;

    if (passive.kind === 'stationaryCalibration') {
      const wasCalibrated = runtime.calibrated;
      runtime.stationaryMs = this.player.isMoving() ? 0 : runtime.stationaryMs + delta;
      runtime.calibrated = runtime.stationaryMs >= passive.durationMs;
      if (runtime.calibrated !== wasCalibrated) {
        this.events.emit(EVENTS.characterChanged);
      }
    }

    this.player.setPassiveActive(this.isPassiveContributing(), character.accentColor);
  }

  /**
   * 被动此刻是否真的在给收益。
   *
   * 这是指示环唯一的判据，也是「被动可见」这件事的定义：环亮起来的那一刻，
   * 玩家的下一枪或下一次受伤确实会因为被动而不同。因此每个 kind 都必须对应到
   * 它在战斗结算里真正生效的条件，不能图省事一律常亮——常亮等于没有信息。
   */
  private isPassiveContributing(): boolean {
    const passive = getCharacterDef(this.state.player.characterId).passive;
    switch (passive.kind) {
      // 还没用掉时亮着：它表达的是「你还有一次垫底的机会」，用掉后熄灭本身就是强反馈。
      case 'lastStand':
        return this.state.player.characterPassive.lastStandAvailable;
      case 'stationaryCalibration':
        return this.state.player.characterPassive.calibrated;
      // 减伤是无条件的，但只在真正会吃到伤害的场合才有意义；常亮会让它退化成装饰。
      // 取「附近有敌人」作为判据：这正是减伤即将生效的时刻。
      case 'armorPlate':
        return this.hasEnemyWithin(150);
      case 'movingFire':
        return this.player.isMoving();
      case 'lastMagazine': {
        const weaponId = this.state.player.currentWeaponId;
        const weapon = EnhancementManager.resolveWeaponDef(
          weaponId,
          this.state.player.activeEnhancements,
        );
        return isLastMagazineWindow(
          getCharacterDef(this.state.player.characterId),
          this.state.player.ammoInMag[weaponId] ?? 0,
          weapon.magazineSize,
        );
      }
      default:
        return false;
    }
  }

  private hasEnemyWithin(radius: number): boolean {
    const radiusSq = radius * radius;
    return this.getActiveZombies().some(
      (zombie) => distanceSq(this.player.x, this.player.y, zombie.x, zombie.y) <= radiusSq,
    );
  }

  /** 技能释放的画面反馈。瞬发与持续型共用，差异只在光环大小。 */
  private presentSkillActivation(active: CharacterActiveDef): void {
    const character = getCharacterDef(this.state.player.characterId);
    const isBurst = active.durationMs === 0;
    const ring = this.add.circle(
      this.player.x,
      this.player.y,
      isBurst ? 34 : 26,
      character.accentColor,
      0.18,
    ).setDepth(DEPTH.effect);
    ring.setStrokeStyle(4, character.accentColor, 0.95);
    this.tweens.add({
      targets: ring,
      scale: isBurst ? 3.4 : 2.2,
      alpha: 0,
      duration: isBurst ? 380 : 300,
      ease: 'Cubic.Out',
      onComplete: () => ring.destroy(),
    });
  }

  /** 相位疾冲的位移残影：沿路径留下几段渐隐的角色色轨迹，让瞬移可被读成"冲过去了"。 */
  private spawnDashTrail(fromX: number, fromY: number, toX: number, toY: number): void {
    const accent = getCharacterDef(this.state.player.characterId).accentColor;
    const segments = 6;
    for (let index = 0; index <= segments; index += 1) {
      const t = index / segments;
      const ghost = this.add.circle(
        fromX + (toX - fromX) * t,
        fromY + (toY - fromY) * t,
        13,
        accent,
        0.32,
      ).setDepth(DEPTH.effect);
      this.tweens.add({
        targets: ghost,
        alpha: 0,
        scale: 0.5,
        duration: 240 + index * 26,
        onComplete: () => ghost.destroy(),
      });
    }
  }

  hasBossWave(): boolean {
    return this.mode === 'level' && Boolean(this.getCurrentLevel()?.boss);
  }

  getPauseReason(): PauseReason | null {
    return this.pauseReason;
  }

  /** HUD 暂停菜单的「继续游戏」。 */
  resumeFromMenu(): void {
    if (this.pauseReason !== 'menu') return;
    this.setPause(null);
  }

  /** HUD 读无尽章间检查点摘要；未处于检查点时返回 null。 */
  getEndlessCheckpointStatus(): EndlessCheckpointStatus | null {
    if (this.mode !== 'endless' || this.pauseReason !== 'endlessCheckpoint' || this.pendingEndlessCheckpointChapter === null) {
      return null;
    }
    return {
      chapter: this.pendingEndlessCheckpointChapter,
      waveNumber: this.state.waveIndex,
      score: this.state.score,
      kills: this.state.stats.kills,
      enhancements: this.state.player.activeEnhancements.size,
    };
  }

  /** 无尽章间检查点：保留构筑继续挑战下一章。 */
  continueEndlessAfterCheckpoint(): void {
    if (this.pauseReason !== 'endlessCheckpoint') return;
    this.pendingEndlessCheckpointChapter = null;
    this.inputManager?.clearBufferedActions();
    this.setPause(null);
    if (this.rewardContinuationPending) {
      this.rewardContinuationPending = false;
      this.waveManager.continueAfterReward();
    }
    this.flushPendingWaveRewardNotice();
  }

  /**
   * 无尽章间检查点：主动见好就收结算本局（`2026-09-30-fun-first-game-roadmap.md` §7.2）。
   * 仅记录本局真实得分与最佳波次，不解锁固定关卡、不发放永久数值或重复奖励。
   */
  finishEndlessAtCheckpoint(): void {
    if (this.mode !== 'endless' || this.pauseReason !== 'endlessCheckpoint' || this.gameEnded) return;
    const chapter = this.pendingEndlessCheckpointChapter ?? 1;
    this.pendingEndlessCheckpointChapter = null;
    this.rewardContinuationPending = false;
    this.setPause(null);
    this.medicineManager.clearOnDeath();
    this.destroyMedicineUseProgress();
    this.gameEnded = true;
    this.finalCombatDiagnostics = this.buildCombatDiagnostics();
    SoundManager.play('levelClear');
    this.events.emit(EVENTS.gameOver);
    this.recordEndlessBest();

    this.scene.start(SCENES.gameOver, {
      mode: this.mode,
      levelId: null,
      score: this.state.score,
      wave: this.state.waveIndex,
      elapsedMs: this.state.stats.elapsedMs,
      kills: this.state.stats.kills,
      bossDefeated: this.state.stats.bossDefeated,
      enhancements: this.state.player.activeEnhancements.size,
      bestKillStreak: this.state.stats.bestKillStreak,
      characterId: this.state.player.characterId,
      starterWeaponId: this.starterWeaponId,
      headshots: this.state.stats.headshots,
      executions: this.state.stats.executions,
      pierceHits: this.state.stats.pierceHits,
      killsBySource: this.state.stats.killsBySource,
      oilBarrelsTriggered: this.state.stats.oilBarrelsTriggered,
      flourBarrelsTriggered: this.state.stats.flourBarrelsTriggered,
      minesTriggered: this.state.stats.minesTriggered,
      weaponUsageMs: this.state.stats.weaponUsageMs,
      weaponEmptyEvents: this.state.stats.weaponEmptyEvents,
      ammoAmountsByType: this.state.stats.ammoAmountsByType,
      ammoPityTriggers: this.state.stats.ammoPityTriggers,
      finiteWeaponsUnavailableMs: this.state.stats.finiteWeaponsUnavailableMs,
      bossEncounter: this.bossEncounterTracker?.snapshot() ?? null,
      activeEnhancementIds: [...this.state.player.activeEnhancements],
      endlessExtracted: true,
      extractedChapter: chapter,
    });
  }

  /**
   * HUD 暂停菜单的「返回主页」：挂起本局并回到主菜单。
   *
   * 战斗场景走 `sleep` 而不是 `stop`——实体、对象池、波次进度和已激活强化都留在内存里，
   * 主菜单的「继续游戏」才能把同一局原样接回来。代价是这局会一直占用内存，
   * 直到玩家恢复它，或在主菜单开新局把它顶掉。
   */
  suspendToMainMenu(): void {
    if (this.gameEnded) return;
    if (this.state.frenzy && !isFrenzyRunning(this.state.frenzy)) return;
    if (this.state.corridor && !isCorridorRunning(this.state.corridor)) return;
    // 挂起后玩家可能再也不回来，无尽纪录先落盘，避免这一局的波次白打。
    this.recordEndlessBest();
    // 场景操作全部按 FIFO 排队执行：必须先让自己进入 sleeping，
    // 主菜单的 create 才能查到挂起的战局并显示「继续游戏」。
    this.scene.sleep(SCENES.hud);
    this.scene.sleep();
    this.scene.run(SCENES.mainMenu, {
      selectedLevelId: this.mode === 'level' ? this.levelId ?? undefined : undefined,
    });
  }

  /** GameScene 只处理暂停菜单；强化界面的 ESC 由 CardSelectionScene 自己消费。 */
  private handleMenuKey(event: KeyboardEvent): void {
    if (event.repeat || this.gameEnded) return;
    this.toggleMenu();
  }

  private toggleMenu(): void {
    if (this.state.frenzy && !isFrenzyRunning(this.state.frenzy)) return;
    if (this.state.corridor && !isCorridorRunning(this.state.corridor)) return;
    if (this.pauseReason === 'menu') {
      this.setPause(null);
      return;
    }
    if (this.pauseReason !== null) return;
    this.setPause('menu');
  }

  /** 主菜单点「继续游戏」直接回到战斗，不再要求玩家在暂停菜单里确认第二次。 */
  private handleWake(): void {
    // 挂起期间玩家可能去设置页改过键位，恢复战局时重读一次。
    this.inputManager.reloadBinds();
    this.applyDeveloperCheatLoadout();
    this.scene.wake(SCENES.hud);
    this.scene.bringToTop(SCENES.hud);
    SoundManager.setMusic(this.battleMusicMode);
    this.setPause(null);
    // 放在解除冻结之后：HUD 的换弹提示要读平移过的时间点才是准的。
    this.emitStateChanged();
  }

  private applyDeveloperCheatLoadout(): void {
    if (this.mode !== 'endless') return;
    if (!isDeveloperCheatEnabled()) return;

    const selectedLoadout = SaveManager.getWeaponLoadout();
    this.state.player.ownedWeapons = [...selectedLoadout];
    if (!selectedLoadout.includes(this.state.player.currentWeaponId)) {
      this.state.player.currentWeaponId = SaveManager.getPreferredStarterWeapon();
    }
    for (const weaponId of selectedLoadout) {
      this.state.player.ammoInMag[weaponId] ??= WEAPONS[weaponId].magazineSize;
    }
    for (const ammoType of Object.keys(TESTING_AMMO_RESERVE) as Array<keyof typeof TESTING_AMMO_RESERVE>) {
      this.state.player.ammoReserve[ammoType] = Math.max(
        this.state.player.ammoReserve[ammoType],
        TESTING_AMMO_RESERVE[ammoType],
      );
    }
  }

  isWeaponReloading(): boolean {
    return this.weaponManager.isReloading;
  }

  getWeaponReloadStatus(): WeaponReloadStatus | null {
    return this.weaponManager.getReloadStatus();
  }

  getWeaponPoseDiagnostics() {
    return this.player.getWeaponPoseDiagnostics();
  }

  /** HUD 读当帧负重。缓存 `update` 的结果而不是重算，保证 HUD 与实际移速永远同一个数。 */
  getWeaponMobility(): WeaponMobilityStatus {
    return this.weaponMobility;
  }

  getWeaponStatuses(): WeaponStatus[] {
    return this.weaponManager.getWeaponStatuses();
  }

  getBossStatus(): BossStatus | null {
    const boss = this.getActiveZombies().find((zombie) => isBossZombie(zombie.def.id));
    if (!boss) return null;
    const phase = boss.getBossPhaseStatus();
    return {
      name: boss.def.name,
      health: Math.max(0, boss.health),
      // 无尽章节缩放后配置基线不再是本只的上限，血条必须按实例上限画。
      maxHealth: boss.maxHealth,
      phase: phase?.phase ?? null,
      totalPhases: phase?.totalPhases ?? null,
      phaseLabel: phase?.label ?? null,
      recovery: boss.getRecoveryStatus(this.time.now),
    };
  }

  getKeybinds(): Readonly<Keybinds> {
    return this.inputManager.getBinds();
  }

  getTacticalMechanicSnapshot() {
    return {
      lures: this.lureSystem.getSnapshots(this.pauseReason === null ? this.time.now : this.frozenAtLoopTime),
      countershots: this.countershots.getActiveCount(),
    };
  }

  /** HUD 读主动技能的冷却与窗口。场景尚未 create 完时返回 null。 */
  getSkillStatus(): ReturnType<CharacterSkillManager['getStatus']> | null {
    if (this.mode === 'corridor' && this.state?.corridor) return getCorridorAssaultStatus(this.state.corridor);
    return this.skillManager?.getStatus() ?? null;
  }

  getCorridorSquadSnapshots() {
    return this.allySquad?.getDiagnostics() ?? [];
  }

  /**
   * CDP 长流程使用的只读快照。场景尚未创建时返回 null；场景结束后返回终局冻结副本，
   * 不再触碰已经销毁的物理世界、对象池或区域效果。
   */
  getCombatDiagnostics(): CombatDiagnosticsSnapshot | null {
    if (this.finalCombatDiagnostics) {
      return cloneCombatDiagnostics(this.finalCombatDiagnostics);
    }
    if (!this.diagnosticsRuntimeActive) return null;
    return this.buildCombatDiagnostics();
  }

  /**
   * 活跃对象与帧率快照。
   *
   * 性能压测（`PROJECT_MASTER_PLAN` §5.15 的 50/100/150 活跃敌人档位）需要把 FPS
   * 与「当时场上有多少实体、处在哪个段落、同屏上限是多少」对应起来，
   * 否则拿到的只是一个无法归因的孤立数字。做成显式访问器而不是临时探针，
   * 是为了让不同轮次的测量口径一致、结果可比。
   */
  getPerformanceStats(): {
    fps: number;
    zombies: number;
    bullets: number;
    enemyProjectiles: number;
    props: number;
    damageNumbers: number;
    corpses: number;
    wave: ReturnType<WaveManager['getProgressSnapshot']>;
    /**
     * 各主要对象池的同时存活峰值与上限命中次数。
     *
     * 审计缺口 B 要求先取实景峰值再定 `maxSize`，否则常量是凭空写的
     * （`2026-09-09-combat-baseline-audit.md` §6.2）。这里把峰值一并挂进已有的
     * 性能快照，而不是新开一个探针入口：两者的采样时机必须一致，
     * 否则「150 敌时特效峰值多少」这个问题拿不到能对齐的两个数字。
     */
    pools: {
      bullets: ReturnType<ObjectPool<Bullet>['getUsage']>;
      enemyProjectiles: ReturnType<ObjectPool<EnemyProjectile>['getUsage']>;
      zombies: ReturnType<ObjectPool<Zombie>['getUsage']>;
      effectSprites: ReturnType<EffectSpritePool['getUsage']>;
      particleSprites: ReturnType<ParticleSpritePool['getUsage']>;
    };
  } {
    return {
      fps: Math.round(this.game.loop.actualFps),
      zombies: this.getActiveZombies().length,
      bullets: this.bulletPool.getActive().length,
      enemyProjectiles: this.enemyProjectilePool.getActive().length + this.countershots.getActiveCount(),
      props: this.getActiveProps().length,
      damageNumbers: this.damageNumbers.activeCount,
      corpses: this.corpseLayer.activeCount,
      wave: this.waveManager.getProgressSnapshot(),
      pools: {
        bullets: this.bulletPool.getUsage(),
        enemyProjectiles: this.enemyProjectilePool.getUsage(),
        zombies: this.zombiePool.getUsage(),
        effectSprites: this.effectSprites.getUsage(),
        particleSprites: this.particleSprites.getUsage(),
      },
    };
  }

  getScriptedMomentDiagnostics() {
    return this.scriptedMoments.getDiagnostics();
  }

  /** 第三关危墙的只读快照，供 V3/V4 验证耐久、裂损与坍塌状态。 */
  getBreakableObstacleSnapshots(): BreakableObstacleSnapshot[] {
    return this.obstacles.flatMap((obstacle) => {
      const snapshot = obstacle.getBreakableSnapshot();
      return snapshot ? [{ ...snapshot }] : [];
    });
  }

  private setupPhysics(): void {
    this.physics.add.overlap(
      this.bulletPool.phaserGroup,
      this.zombiePool.phaserGroup,
      (bulletObj, zombieObj) => {
        const bullet = bulletObj as Bullet;
        const zombie = zombieObj as Zombie;
        if (!bullet.active || !zombie.active || bullet.hitSet.has(zombie)) return;

        bullet.hitSet.add(zombie);
        this.resolveBulletHit(bullet, zombie);
        if (bullet.penetration <= 0) {
          this.finishBullet(bullet, zombie.x, zombie.y);
        } else {
          bullet.penetration -= 1;
        }
      },
      undefined,
      this,
    );

    this.physics.add.overlap(
      this.enemyProjectilePool.phaserGroup,
      this.player,
      (projectileObj) => {
        const projectile = projectileObj as EnemyProjectile;
        if (!projectile.active) return;
        this.damagePlayer(projectile.damage, 'projectile');
        projectile.despawn();
      },
      undefined,
      this,
    );

    this.physics.add.overlap(
      this.bulletPool.phaserGroup,
      this.propGroup,
      (bulletObj, propObj) => {
        const bullet = bulletObj as Bullet;
        const prop = propObj as Prop;
        if (!bullet.active || !prop.active || bullet.hitSet.has(prop)) return;

        bullet.hitSet.add(prop);
        SoundManager.playAt('metalImpact', prop.x, prop.y);
        this.spawnImpactBurst(prop.x, prop.y, prop.def.color, 4);
        const shouldTrigger = prop.applyDamage(bullet.damage);
        if (shouldTrigger) {
          this.triggerProp(prop);
        }
        this.finishBullet(bullet, prop.x, prop.y);
      },
      undefined,
      this,
    );

    // 通道模式：子弹 ↔ 漂移卡片。命中消耗子弹，击破在 resolveCorridorCard 里当帧结算。
    // 非通道模式 cardPool 为 null,注册空组等价于跳过(Phaser 接受空 Group overlap)。
    if (this.cardPool) {
      this.physics.add.overlap(
        this.bulletPool.phaserGroup,
        this.cardPool.phaserGroup,
        (bulletObj, cardObj) => {
          const bullet = bulletObj as Bullet;
          const card = cardObj as CorridorCard;
          if (!bullet.active || bullet.owner === 'ally' || !card.active || bullet.hitSet.has(card)) return;

          bullet.hitSet.add(card);
          SoundManager.playAt('metalImpact', card.x, card.y);
          this.spawnImpactBurst(card.x, card.y, card.def.accent, 4);
          const destroyed = card.applyDamage(bullet.damage + bullet.getImpactDamage());
          if (destroyed) {
            this.resolveCorridorCard(card);
          }
          this.finishBullet(bullet, card.x, card.y);
        },
        undefined,
        this,
      );
    }

    this.physics.add.overlap(
      this.enemyProjectilePool.phaserGroup,
      this.obstacleGroup,
      (projectileObj) => {
        const projectile = projectileObj as EnemyProjectile;
        if (projectile.active) projectile.despawn();
      },
      undefined,
      this,
    );

    this.physics.add.overlap(
      this.player,
      this.zombiePool.phaserGroup,
      (_playerObj, zombieObj) => {
        const zombie = zombieObj as Zombie;
        if (!zombie.active) return;
        const damage = zombie.tryAttack(this.time.now);
        if (damage > 0) {
          SoundManager.playAt('enemyAttack', zombie.x, zombie.y);
          this.damagePlayer(damage, 'melee');
        }
      },
      undefined,
      this,
    );

    // —— 障碍物：默认只阻挡；第三关危墙会消费子弹伤害并在坍塌后移除碰撞砖。 ——
    this.physics.add.collider(this.player, this.obstacleGroup);
    this.physics.add.collider(this.zombiePool.phaserGroup, this.obstacleGroup);
    this.physics.add.overlap(
      this.bulletPool.phaserGroup,
      this.obstacleGroup,
      (bulletObj, obstacleObj) => {
        const bullet = bulletObj as Bullet;
        const tile = obstacleObj as ObstacleCollisionTile;
        const obstacle = tile.ownerObstacle;
        if (!bullet.active) return;

        if (obstacle?.isBreakable) {
          // 同一颗子弹可能在一个物理步穿过同一危墙的多块阶梯砖，只允许每面墙结算一次。
          if (bullet.hitSet.has(obstacle)) return;
          bullet.hitSet.add(obstacle);
          const result = obstacle.applyDamage(bullet.damage);
          this.handleObstacleDamage(obstacle, result, 'bullet');
          this.finishBullet(bullet, bullet.x, bullet.y);
          return;
        }

        SoundManager.playAt('metalImpact', bullet.x, bullet.y);
        this.spawnImpactBurst(bullet.x, bullet.y, 0xbbbbbb, 3);
        if (bullet.tryBounceFromObstacle({
          left: tile.body.left,
          right: tile.body.right,
          top: tile.body.top,
          bottom: tile.body.bottom,
        })) return;
        this.finishBullet(bullet, bullet.x, bullet.y);
      },
      undefined,
      this,
    );
  }

  private handleWeaponInput(): void {
    if (this.medicineManager.isChanneling()) return;
    if (this.inputManager.justPressed('reload')) {
      this.weaponManager.reload();
    }
    if (this.inputManager.justPressed('nextWeapon')) {
      this.weaponManager.cycle(1);
    }
    if (this.inputManager.justPressed('prevWeapon')) {
      this.weaponManager.cycle(-1);
    }
    if (this.inputManager.justPressed('weapon1')) this.weaponManager.switchByIndex(0);
    if (this.inputManager.justPressed('weapon2')) this.weaponManager.switchByIndex(1);
    if (this.inputManager.justPressed('weapon3')) this.weaponManager.switchByIndex(2);
    if (this.inputManager.justPressed('weapon4')) this.weaponManager.switchByIndex(3);
    if (this.inputManager.justPressed('weapon5')) this.weaponManager.switchByIndex(4);
    if (this.inputManager.justPressed('weapon6')) this.weaponManager.switchByIndex(5);
  }

  private updateBullets(): void {
    this.bulletPool.forEachActive((bullet) => {
      if (bullet.tick()) this.finishBullet(bullet, bullet.x, bullet.y);
    });
  }

  private finishBullet(bullet: Bullet, x: number, y: number): void {
    if (!bullet.active) return;
    const impactEffect = bullet.consumeImpactEffect();
    const impactLinger = bullet.impactLinger ? { ...bullet.impactLinger } : null;
    const impactFragments = bullet.impactFragments ? { ...bullet.impactFragments } : null;
    bullet.despawn();
    if (impactLinger) this.areaEffects.linger(x, y, impactLinger);
    if (!impactEffect) return;
    this.areaEffects.explode(x, y, impactEffect);
    if (impactFragments) {
      for (const fragment of createImpactFragmentBlasts(x, y, impactEffect, impactFragments)) {
        this.areaEffects.explode(fragment.x, fragment.y, fragment.effect);
      }
    }
  }

  private updateEnemyProjectiles(): void {
    this.enemyProjectilePool.forEachActive((projectile) => projectile.tick());
  }

  /** 漂移卡片推进;飘出左缘的卡直接作废(不结算、不补偿)。 */
  private updateCards(): void {
    if (this.mode !== 'corridor' || !this.cardPool) return;
    const run = this.state.corridor!;
    for (const card of this.cardPool.getActive()) {
      let replacement = this.resolveAvailableCorridorCard(card.kind);
      const offer = card.offer;
      const invalid = (offer?.weaponId && this.state.player.ownedWeapons.includes(offer.weaponId))
        || (offer?.buildId && run.buildLevel >= CORRIDOR_BUILD_MAX_LEVEL)
        || (offer?.allyRole && run.allyRoles.filter(role => role === offer.allyRole).length >= CORRIDOR_ALLY_ROLE_LIMIT);
      const growthTransition = !card.offer?.weaponId && (card.kind === 'weapon' || card.kind === 'enhancement') && (replacement === 'weapon' || replacement === 'enhancement');
      if (card.choiceId !== null && !growthTransition && (replacement !== card.kind || invalid)) {
        replacement = card.lane === 'item' ? 'barrage' : 'supply';
        const sibling = this.cardPool.getActive().find(candidate => candidate !== card && candidate.choiceId === card.choiceId);
        if (sibling?.kind === replacement) replacement = replacement === 'barrage' ? 'supply' : 'barrage';
      }
      if (replacement !== card.kind) card.replaceReward(replacement, getCorridorCardHealth(replacement, this.state.corridor!));
      if (card.tick()) card.despawn();
    }
    if (run.activeChoiceId !== null && !this.cardPool.getActive().some(card => card.choiceId === run.activeChoiceId)) run.activeChoiceId = null;
  }

  private updateZombies(_delta: number): void {
    const zombies = this.getActiveZombies();
    this.enemySpatialHash.rebuild(zombies);
    const maxRadius = zombies.reduce((largest, zombie) => Math.max(largest, zombie.def.radius), 0);
    const queryRadius = maxRadius * 2 + 12;
    for (const zombie of zombies) {
      zombie.blocked = this.areaEffects.isEnemyBlocked(zombie.x, zombie.y);
    }

    for (const zombie of zombies) {
      let separationX = 0;
      let separationY = 0;
      const accumulateSeparation = (other: Zombie): void => {
        if (other === zombie) return;
        const dx = zombie.x - other.x;
        const dy = zombie.y - other.y;
        const minDistance = zombie.def.radius + other.def.radius + 12;
        const dist2 = dx * dx + dy * dy;
        if (dist2 <= 0 || dist2 > minDistance * minDistance) return;

        const dist = Math.sqrt(dist2);
        const force = (minDistance - dist) / minDistance * 60;
        separationX += (dx / dist) * force;
        separationY += (dy / dist) * force;
      };
      if (typeof this.enemySpatialHash.forEachInRadius === 'function') {
        this.enemySpatialHash.forEachInRadius(zombie.x, zombie.y, queryRadius, accumulateSeparation);
      } else {
        for (const other of this.enemySpatialHash.queryRadius(zombie.x, zombie.y, queryRadius)) {
          accumulateSeparation(other);
        }
      }
      const abilityEvent = zombie.updateAbility(this.time.now, this.player.x, this.player.y);
      if (abilityEvent) this.enemyAbilitySystem.handle(zombie, abilityEvent);
      // 通道模式只把「行军目标」钉在突破点；技能仍然打玩家（与其他模式一致），
      // 否则远程感染体会朝墙开火、贴脸冲刺也失效，玩家站在侧道就完全无伤。
      // 冲刺把僵尸短暂带出主通道后，下一帧的行军目标会把它拉回中线。
      const corridorTarget = this.corridorDirector?.getSeekTarget(zombie) ?? null;
      const frenzyTarget = this.frenzyDirector?.getSeekTarget(zombie, this.player);
      const lureTarget = this.lureSystem.getTarget(this.time.now, zombie, this.player);
      const seekTarget = corridorTarget ?? frenzyTarget ?? lureTarget;
      // 猎杀目标追击玩家时必须贴身，不能套用诱饵的停靠距离而永远碰不到玩家。
      // 通道模式 arrivalRadius 必须为 0:僵尸要继续走进突破线,而不是停在目标点上。
      const arrivalRadius = corridorTarget
        ? 0
        : frenzyTarget
          ? frenzyTarget === this.player ? 0 : 16
          : lureTarget ? LURE_SETTINGS.arrivalRadius + zombie.def.radius : 0;
      const destination = seekTarget ?? this.player;
      const center = zombie.body.center;
      const offsetX = center.x - zombie.x, offsetY = center.y - zombie.y;
      const navigationTarget = { x: destination.x + offsetX, y: destination.y + offsetY };
      const laneBias = this.resolveCampaignNavigationBias?.(zombie, seekTarget !== null) ?? 0;
      const waypoint = this.mode === 'level' && !isBossZombie(zombie.def.id)
        ? (laneBias !== 0
          ? this.enemyNavigation.getWaypoint(center, navigationTarget, zombie.def.radius, laneBias)
          : this.enemyNavigation.getWaypoint(center, navigationTarget, zombie.def.radius))
        : navigationTarget;
      zombie.seek(
        this.time.now,
        waypoint.x - offsetX,
        waypoint.y - offsetY,
        separationX, separationY, waypoint === center ? 1 : waypoint === navigationTarget ? arrivalRadius : 0,
      );
    }
  }

  /** 读取当前战役敌人应采用的翼侧分流偏置；非战役或教学前五关恒为 0。 */
  private resolveCampaignNavigationBias(zombie: Zombie, hasLureTarget: boolean): number {
    if (this.mode !== 'level') return 0;
    const levelNumber = campaignLevelNumber(this.levelId) ?? 1;
    return resolveCampaignFlankBias({
      levelNumber,
      typeId: zombie.def.id as ZombieId,
      isBoss: isBossZombie(zombie.def.id),
      hasLureTarget,
      spawnSequence: zombie.spawnSequence,
      eliteAbilityKind: zombie.elite?.ability.kind,
    });
  }

  private loadInitialProps(): void {
    if (this.mode !== 'level') return;

    const level = LEVELS.find((entry) => entry.id === this.levelId) ?? LEVELS[0];
    if (!level) return;

    for (const propPlacement of level.props) {
      this.spawnProp(propPlacement.type as ItemId, propPlacement.x, propPlacement.y);
    }
  }

  private loadObstacles(): void {
    if (this.mode !== 'level') return;

    const level = LEVELS.find((entry) => entry.id === this.levelId) ?? LEVELS[0];
    if (!level?.obstacles) return;

    for (const placement of level.obstacles) {
      const obstacle = new Obstacle(this, placement);
      this.obstacles.push(obstacle);
      // 进碰撞组的是碰撞砖而不是掩体本身：Arcade 静态刚体不能旋转，斜放掩体必须靠
      // 多块轴对齐砖才能贴合贴图（理由见 Obstacle 的类文档串）。
      for (const tile of obstacle.collisionTiles) {
        this.obstacleGroup.add(tile);
      }
    }
    this.rebuildObstacleTiles();
  }

  /** 坍塌移除碰撞砖后重建供冲刺/扇形遮挡使用的几何快照。 */
  private rebuildObstacleTiles(): void {
    this.obstacleTiles.length = 0;
    for (const obstacle of this.obstacles) {
      for (const tile of obstacle.collisionTiles) {
        this.obstacleTiles.push({
          x: tile.x,
          y: tile.y,
          width: tile.width,
          height: tile.height,
        });
      }
    }
    this.enemyNavigation.setObstacles(this.obstacleTiles);
  }

  /** 对爆炸覆盖范围内的危墙结算结构伤害；遍历障碍对象而不是碰撞砖，避免重复扣血。 */
  private damageBreakableObstaclesInRadius(
    x: number,
    y: number,
    radius: number,
    amount: number,
    source: 'blast',
  ): void {
    for (const obstacle of [...this.obstacles]) {
      if (!obstacle.isBreakable || !obstacle.intersectsCircle(x, y, radius)) continue;
      const result = obstacle.applyDamage(amount);
      this.handleObstacleDamage(obstacle, result, source);
    }
  }

  /** 处理危墙的裂损反馈与一次性坍塌副作用。 */
  private handleObstacleDamage(
    obstacle: Obstacle,
    result: BreakableObstacleDamageResult | null,
    source: 'bullet' | 'blast',
  ): void {
    if (!result || !result.damaged || !obstacle.breakable) return;

    if (source === 'bullet') {
      SoundManager.playAt('metalImpact', obstacle.x, obstacle.y);
      this.spawnImpactBurst(obstacle.x, obstacle.y, 0xc7a37a, result.collapsedNow ? 6 : 3);
    }
    if (result.crackedNow) {
      this.events.emit(
        EVENTS.combatAlert,
        createObstacleAlert(obstacle.breakable.id, 'cracked'),
      );
    }
    if (!result.collapsedNow) return;

    // 先移除碰撞砖，再重建扇形/冲刺使用的几何快照；否则视觉开了口，逻辑仍会挡路。
    obstacle.collapseCollision();
    this.rebuildObstacleTiles();
    if (source === 'bullet') SoundManager.playAt('explosion', obstacle.x, obstacle.y);
    this.events.emit(
      EVENTS.combatAlert,
      createObstacleAlert(obstacle.breakable.id, 'collapsed'),
    );
    this.requestCombatSlowMotion('A', this.time.now);
    this.spawnObstacleCollapseFeedback(obstacle);

    const collapseRadius = obstacle.breakable.collapseRadius;
    const collapseDamage = obstacle.breakable.collapseDamage;
    const radiusSq = collapseRadius * collapseRadius;
    for (const zombie of [...this.getActiveZombies()]) {
      if (distanceSq(obstacle.x, obstacle.y, zombie.x, zombie.y) > radiusSq) continue;
      const damage = resolveCollapseDamage(
        collapseDamage,
        isBossZombie(zombie.def.id),
        obstacle.breakable.bossDamageFactor,
      );
      if (damage <= 0) continue;
      this.damageZombie(zombie, damage, {
        angle: angleBetweenPoints(obstacle.x, obstacle.y, zombie.x, zombie.y),
        kind: 'explosion',
      });
    }
  }

  /** 低成本程序化碎片只表达坍塌时序，主体仍使用现有位图障碍。 */
  private spawnObstacleCollapseFeedback(obstacle: Obstacle): void {
    const colors = [0xb06b42, 0x8f5b43, 0x6f6254, 0xd09a58, 0x7e4e3a, 0x9c795d];
    for (let index = 0; index < colors.length; index += 1) {
      const angle = (Math.PI * 2 * index) / colors.length;
      const distance = 12 + (index % 3) * 8;
      const piece = this.add.rectangle(
        obstacle.x + Math.cos(angle) * distance,
        obstacle.y + Math.sin(angle) * distance,
        10 + (index % 2) * 5,
        5 + (index % 3) * 2,
        colors[index],
        0.95,
      ).setDepth(DEPTH.effect);
      piece.setRotation(obstacle.rotation + angle);
      this.tweens.add({
        targets: piece,
        x: piece.x + Math.cos(angle) * (28 + index * 3),
        y: piece.y + Math.sin(angle) * (28 + index * 3),
        angle: Phaser.Math.RadToDeg(piece.rotation) + (index % 2 === 0 ? 35 : -35),
        alpha: 0,
        scale: 0.55,
        duration: 260 + index * 24,
        ease: 'Cubic.Out',
        onComplete: () => piece.destroy(),
      });
    }
  }

  private spawnEndlessProps(waveNumber: number, meta?: EndlessWaveMeta): void {
    if (meta?.kind === 'tactical') {
      this.spawnEndlessTacticalLine();
      return;
    }
    const spawnCount = Math.min(3, 1 + Math.floor(waveNumber / 3));
    const choices: ItemId[] = ['barrel_oil', 'barrel_flour'];

    for (let i = 0; i < spawnCount; i++) {
      this.trimEndlessProps();
      const itemId = choices[Phaser.Math.Between(0, choices.length - 1)];
      let x = 0;
      let y = 0;
      let attempts = 0;
      do {
        x = Phaser.Math.Between(120, GAME_WIDTH - 120);
        y = Phaser.Math.Between(120, GAME_HEIGHT - 120);
        attempts += 1;
      } while (attempts < 12 && (
        distanceSq(x, y, this.player.x, this.player.y) < 180 * 180
        || this.getActiveProps().some((prop) => distanceSq(x, y, prop.x, prop.y) < ENDLESS_PROP_MIN_DISTANCE ** 2)
      ));
      if (attempts >= 12 && this.getActiveProps().some((prop) => distanceSq(x, y, prop.x, prop.y) < ENDLESS_PROP_MIN_DISTANCE ** 2)) {
        continue;
      }
      this.spawnProp(itemId, x, y);
    }
  }

  /**
   * 爆破事件波在玩家对侧铺一条可读的油桶链，确保环境高光不是完全依赖随机落点。
   * 纵向位置始终选在玩家所在半场的对面，避免波次开始时直接把玩家夹在爆炸链里。
   */
  private spawnEndlessTacticalLine(): void {
    const y = this.player.y < GAME_HEIGHT / 2 ? GAME_HEIGHT - 150 : 150;
    for (let index = 0; index < 5; index += 1) {
      this.trimEndlessProps();
      this.spawnProp('barrel_oil', 430 + index * 105, y);
    }
  }

  private trimEndlessProps(): void {
    const activeProps = this.getActiveProps();
    getOldestEndlessProp(activeProps)?.despawn();
  }

  private spawnProp(itemId: ItemId, x: number, y: number, playerDamageMultiplier = 1): Prop {
    const prop = this.props.find((entry) => !entry.active) ?? this.createProp();
    prop.spawn(x, y, itemId, playerDamageMultiplier);
    return prop;
  }

  private createProp(): Prop {
    const prop = new Prop(this);
    this.props.push(prop);
    this.propGroup.add(prop);
    return prop;
  }

  /**
   * 生成一只感染体。
   * 默认从画布外随机一边进场；`at` 用于剧本时刻的列队与包夹阵型，直接落在指定坐标。
   * 返回生成出的实体，供召唤技能记账它自己的存活上限。
   */
  private spawnZombie(
    typeId: ZombieId,
    at?: { x: number; y: number },
    instanceScaling?: ZombieScaling,
    batch?: SpawnBatchContext,
  ): Zombie {
    const zombie = this.zombiePool.acquire();
    this.targetMarks.delete(zombie);
    const margin = 24;
    let x = at?.x ?? 0;
    let y = at?.y ?? 0;
    const scaling = instanceScaling ?? this.resolveSpawnScaling(typeId);

    // 美术检阅波：按摆位表落到网格里并钉死朝向，不走随机边生成。
    const review = at ? null : this.resolveArtReviewPlacement(typeId);
    if (review) {
      zombie.spawn(review.x, review.y, typeId, scaling);
      zombie.applyPoseLock(review.facing);
      return zombie;
    }

    if (!at) {
      if (this.mode === 'level' && !isBossZombie(typeId)) {
        const placement = this.campaignSpawnDirector.pickSpawnPosition({
          levelNumber: campaignLevelNumber(this.levelId) ?? 1,
          typeId,
          isElite: Boolean(scaling?.elite),
          eliteAbilityKind: scaling?.elite?.ability.kind,
          batch,
          player: { x: this.player.x, y: this.player.y },
          width: GAME_WIDTH,
          height: GAME_HEIGHT,
          margin,
        });
        x = placement.x;
        y = placement.y;
        this.campaignSpawnSideCounts[placement.side] += 1;
      } else {
        const side = Phaser.Math.Between(0, 3);
        switch (side) {
          case 0:
            x = Phaser.Math.Between(margin, GAME_WIDTH - margin);
            y = -margin;
            break;
          case 1:
            x = GAME_WIDTH + margin;
            y = Phaser.Math.Between(margin, GAME_HEIGHT - margin);
            break;
          case 2:
            x = Phaser.Math.Between(margin, GAME_WIDTH - margin);
            y = GAME_HEIGHT + margin;
            break;
          default:
            x = -margin;
            y = Phaser.Math.Between(margin, GAME_HEIGHT - margin);
            break;
        }
      }
    }

    zombie.spawn(x, y, typeId, scaling);
    const isBoss = isBossZombie(typeId);
    if (isBoss) {
      this.bossEncounterTracker.recordSpawn(typeId, this.state.stats.elapsedMs);
    }
    const marker = this.add.circle(x, y, isBoss ? 40 : 22, 0x000000, 0).setDepth(DEPTH.effect);
    marker.setStrokeStyle(isBoss ? 5 : 3, isBoss ? 0xff825c : 0xffdd8a, 0.75);
    this.tweens.add({
      targets: marker,
      scale: 0.45,
      alpha: 0,
      duration: isBoss ? 420 : 260,
      onComplete: () => marker.destroy(),
    });
    return zombie;
  }

  /**
   * 取本次生成要套用的实例缩放。
   *
   * 固定关卡与无尽首领各自使用对应曲线。战役精英由波段传入实例配置，
   * 不在此处按类型推断，避免同类普通怪与召唤物被意外升级。
   */
  private resolveSpawnScaling(typeId: ZombieId): ZombieScaling | undefined {
    if (this.mode === 'level') {
      const boss = LEVELS.find((level) => level.id === this.levelId)?.boss;
      return boss?.type === typeId ? boss.scaling : undefined;
    }
    if (this.mode !== 'endless' || !isBossZombie(typeId)) return undefined;
    const chapter = this.waveManager.getEndlessWaveMeta()?.chapter ?? 1;
    return getEndlessBossScaling(chapter);
  }

  /**
   * 取本只在检阅摆位表里的格子。非检阅波返回 null。
   *
   * 按类型各自计数而不是用全局序号：`WaveManager` 的生成队列虽然在检阅波不打乱，
   * 但按类型计数对顺序不敏感，日后若改动队列构造方式也不会错位。
   */
  private resolveArtReviewPlacement(typeId: ZombieId): MonsterReviewPlacement | null {
    if (!this.waveManager?.isArtReviewWave()) return null;

    const placed = this.artReviewPlacedByType.get(typeId) ?? 0;
    this.artReviewPlacedByType.set(typeId, placed + 1);
    this.artReviewPlacements ??= buildMonsterReviewPlacements();
    return this.artReviewPlacements.find(
      (entry) => entry.typeId === typeId && entry.indexInType === placed,
    ) ?? null;
  }

  /**
   * 子弹命中感染体的完整结算：距离衰减、穿透加成、处决、击退与分级反馈。
   *
   * 击退方向取子弹速度方向而不是「子弹指向感染体」：重叠瞬间两者位置极近，
   * 用位置差算出的角度会在贴脸命中时剧烈抖动。
   */
  private resolveBulletHit(bullet: Bullet, zombie: Zombie): void {
    if (this.state.frenzy && !isFrenzyRunning(this.state.frenzy)) return;
    const impactAngle = bullet.body.velocity.length() > 0 ? bullet.body.velocity.angle() : null;
    // 顺序不能颠倒：`resolveHitDamage` 用「本次命中之前」的命中数算穿透加成，
    // 先 registerHit 会让第一个目标就吃到加成。
    const markDamageFactor = this.resolveTargetMarkDamageFactor(zombie);
    const baseDamage = bullet.resolveHitDamage() * markDamageFactor;
    const hitCount = bullet.registerHit();
    // 处决对 Boss 无效：否则残血 Boss 会被一发霰弹跳过整个第二阶段。
    const isBoss = isBossZombie(zombie.def.id);
    const executed = !isBoss
      && shouldExecute(bullet.executeThreshold, zombie.health, zombie.def.health);
    const isHeadshot = !executed && rollHeadshot(bullet.headshotChance, Math.random());
    const rawDamage = isHeadshot
      ? resolveHeadshotDamage(baseDamage, bullet.headshotMultiplier)
      : baseDamage;
    const damage = executed
      ? zombie.health
      : rawDamage * (this.state.player.health / this.state.player.maxHealth < 0.2 ? 1.5 : 1);
    // 穿透播报只属于以穿透为签名的武器，霰弹弹丸的顺带穿透不占强调额度。
    const isSignaturePierce = bullet.hasChainBonus && hitCount >= 2;
    const kind: DamageNumberKind = executed
      ? 'execute'
      : isHeadshot
        ? 'critical'
        : isSignaturePierce
          ? 'pierce'
          : 'normal';

    if (isHeadshot) this.state.stats.headshots += 1;
    if (executed) this.state.stats.executions += 1;
    if (isSignaturePierce) this.state.stats.pierceHits += 1;
    if (executed) SoundManager.playAt('execute', zombie.x, zombie.y);
    else if (isHeadshot) SoundManager.playAt('critical', zombie.x, zombie.y);
    else if (isSignaturePierce) SoundManager.playAt('pierce', zombie.x, zombie.y);

    SoundManager.playAt('impact', zombie.x, zombie.y);
    this.spawnImpactBurst(
      zombie.x,
      zombie.y,
      executed || isHeadshot ? 0xffd54a : 0xffffff,
      bullet.penetration > 0 ? 3 : 5,
    );

    if (impactAngle !== null && !isBoss) {
      zombie.applyKnockback(
        impactAngle,
        resolveKnockbackDistance(bullet.knockback, zombie.def.radius),
      );
    }

    if (isSignaturePierce) {
      this.damageNumbers.showLabel(
        zombie.x,
        zombie.y - zombie.def.radius - 26,
        `×${hitCount} PIERCE!`,
        'pierce',
      );
      if (hitCount >= 4) {
        this.requestCombatSlowMotion('A', this.time.now);
      }
    }
    // Barrett 等显式配置该字段的武器，只在普通感染体的致死命中上触发。
    // Boss 已有独立 S 级死亡慢动作，同一枪不能重复请求两套反馈。
    if (!isBoss && damage >= zombie.health && bullet.killSlowMotionTier) {
      this.requestCombatSlowMotion(bullet.killSlowMotionTier, this.time.now);
    }

    if (bullet.markOnHit && damage < zombie.health) {
      this.applyTargetMark(zombie, bullet.markOnHit);
    }

    const killExplosion = !isBoss && damage >= zombie.health && bullet.killExplosion
      ? {
          x: zombie.x,
          y: zombie.y,
          effect: {
            ...bullet.killExplosion,
            lingering: bullet.killExplosion.lingering ? { ...bullet.killExplosion.lingering } : undefined,
          },
        }
      : null;
    this.damageZombie(zombie, damage, { angle: impactAngle, kind });
    if (bullet.slowOnHit) {
      zombie.applySlow(bullet.slowOnHit.speedMultiplier, bullet.slowOnHit.duration);
    }
    // 链式闪电放在主命中结算之后：首个目标必须先按正常规则吃到伤害（含爆头与处决），
    // 跳跃只是额外的传导。放在之前会让"第一跳"变成不受爆头判定影响的另一套结算。
    if (bullet.chainLightning) {
      this.resolveChainLightning(zombie, baseDamage, bullet.chainLightning, bullet.slowOnHit);
    }
    if (killExplosion) {
      this.areaEffects.explode(killExplosion.x, killExplosion.y, killExplosion.effect);
    }
  }

  /**
   * 链式闪电的逐跳传导。
   *
   * 每跳取半径内**最近的未命中目标**而不是随机目标：最近优先让电弧的折线读起来
   * 像是在"就近传导"，随机会画出交叉的乱线，玩家看不出跳跃顺序。
   *
   * 起跳伤害用首个目标的 `baseDamage`（未经爆头/处决放大的值）：否则一次幸运爆头
   * 会把整条链的每一跳都乘上爆头倍率，单发上限失控。
   *
   * Boss 参与传导但不被排除在链外——它血厚，被电到几跳是合理回报；
   * 排除它反而会让"打 Boss 时这把枪突然变弱"这种玩家无法归因的落差。
   */
  private resolveChainLightning(
    origin: Zombie,
    baseDamage: number,
    chain: ChainLightningDef,
    slow: SlowOnHitDef | null,
  ): void {
    const visited = new Set<Zombie>([origin]);
    let current = origin;
    let damage = baseDamage;

    for (let jump = 0; jump < chain.jumps; jump += 1) {
      damage *= chain.damageFactor;
      if (damage < 1) break;

      let nearest: Zombie | null = null;
      let nearestDistSq = chain.radius * chain.radius;
      for (const candidate of this.enemySpatialHash.queryRadius(current.x, current.y, chain.radius)) {
        if (!candidate.active || visited.has(candidate)) continue;
        const distSq = distanceSq(current.x, current.y, candidate.x, candidate.y);
        if (distSq > nearestDistSq) continue;
        nearest = candidate;
        nearestDistSq = distSq;
      }
      if (!nearest) break;

      this.spawnLightningArc(current.x, current.y, nearest.x, nearest.y, chain.color);
      visited.add(nearest);
      // 先取坐标：`damageZombie` 可能致死并回池，回池后读到的是下一只的坐标。
      const nextX = nearest.x;
      const nextY = nearest.y;
      const target = nearest;
      if (slow) target.applySlow(slow.speedMultiplier, slow.duration);
      this.damageZombie(target, damage, {
        angle: angleBetweenPoints(current.x, current.y, nextX, nextY),
        kind: 'normal',
      });
      current = target;
    }
  }

  /** 两点之间的一道折线电弧。中点抖动让它读成放电而不是一条直线。 */
  private spawnLightningArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color: number,
  ): void {
    const settings = SaveManager.load(SAVE_KEYS.accessibilitySettings, DEFAULT_ACCESSIBILITY_SETTINGS);
    if (accessibilityFactor(settings.flash) <= 0) return;

    const graphics = this.add.graphics().setDepth(DEPTH.effect);
    graphics.lineStyle(2, color, 0.95);
    graphics.beginPath();
    graphics.moveTo(fromX, fromY);
    // 三段折线：段数再多在 150px 的跳距上分辨不出来，只是多画几笔。
    const segments = 3;
    for (let index = 1; index < segments; index += 1) {
      const t = index / segments;
      const jitter = 10;
      graphics.lineTo(
        fromX + (toX - fromX) * t + Phaser.Math.Between(-jitter, jitter),
        fromY + (toY - fromY) * t + Phaser.Math.Between(-jitter, jitter),
      );
    }
    graphics.lineTo(toX, toY);
    graphics.strokePath();
    this.tweens.add({
      targets: graphics,
      alpha: 0,
      duration: 150,
      onComplete: () => graphics.destroy(),
    });
  }

  private resolveTargetMarkDamageFactor(zombie: Zombie): number {
    const mark = this.targetMarks.get(zombie);
    const factor = resolveTargetMarkDamageFactor(mark, this.time.now);
    if (mark && factor === 1 && this.time.now >= mark.expiresAt) {
      this.targetMarks.delete(zombie);
    }
    return factor;
  }

  private applyTargetMark(zombie: Zombie, effect: MarkOnHitDef): void {
    const previous = this.targetMarks.get(zombie);
    const isNewMark = !previous || this.time.now >= previous.expiresAt;
    this.targetMarks.set(zombie, createTargetMark(effect, this.time.now));
    if (isNewMark) {
      this.damageNumbers.showLabel(
        zombie.x,
        zombie.y - zombie.def.radius - 24,
        'MARKED',
        'pierce',
      );
    }
  }

  private damageZombie(zombie: Zombie, amount: number, impact?: DamageImpact): void {
    if (this.state.corridor && !isCorridorRunning(this.state.corridor)) return;
    if (this.state.frenzy && !isFrenzyRunning(this.state.frenzy)) return;
    if (!zombie.active) return;
    const resolvedAmount = amount * zombie.getIncomingDamageMultiplier(this.time.now);
    const dead = zombie.hurt(resolvedAmount);
    // 致死那一击的数字也要显示：玩家需要看到「最后一发打了多少」。
    this.damageNumbers.show(zombie.x, zombie.y - zombie.def.radius, resolvedAmount, impact?.kind ?? 'normal');
    const phaseTransition = zombie.consumeBossPhaseTransition();
    if (phaseTransition) this.handleBossPhaseTransition(zombie, phaseTransition);
    if (dead) {
      this.handleZombieDeath(zombie, impact);
    }
  }

  private handleZombieDeath(zombie: Zombie, impact?: DamageImpact): void {
    if (!zombie.active) return;
    if (this.state.frenzy && !isFrenzyRunning(this.state.frenzy)) return;

    // 致死帧锁定通关，死亡动画只负责表现，不能再被超时或同帧爆炸改判。
    if (this.frenzyDirector?.lockBossDefeat(zombie)) this.physics.world.pause();

    if (isBossZombie(zombie.def.id)) {
      const started = zombie.beginDeathAnimation(() => this.finalizeZombieDeath(zombie, impact));
      if (!started) return;
      this.bossEncounterTracker?.recordDefeat(this.state?.stats?.elapsedMs ?? 0);
      SoundManager.playAt('bossDeath', zombie.x, zombie.y);
      this.requestCombatSlowMotion('S', this.time.now);
      this.spawnBossDeathLeadIn(zombie.x, zombie.y, zombie.def.color);
      return;
    }

    this.finalizeZombieDeath(zombie, impact);
  }

  private finalizeZombieDeath(zombie: Zombie, impact?: DamageImpact): void {
    if (!zombie.active) return;
    this.frenzyDirector?.onDeath(zombie);
    this.corridorDirector?.onDeath(zombie);

    const { x, y } = zombie;
    this.targetMarks.delete(zombie);
    const explosion = zombie.def.explodeOnDeath;
    const isBoss = isBossZombie(zombie.def.id);
    // 快照必须在 despawn 之前取：回池后 sprite 会被下一只感染体覆写。
    const corpse = zombie.getCorpseSnapshot();
    this.state.stats.kills += 1;
    if (isBoss) {
      this.state.stats.bossDefeated = true;
      // 给 Boss 死亡音画留出完整收束时间，避免击杀后一帧就切走结算场景。
      this.bossDeathPendingUntil = this.time.now + 900;
    }
    this.state.score += zombie.def.scoreValue;
    // 击杀不再回血：治疗是药品的唯一职责。原先每杀一只普通感染体回 10 点，
    // 等于把「清场」和「回血」绑成同一个动作，药品只在血量骤降时才有意义。
    // 去掉之后血量只能靠绷带/急救/饮料恢复，掉落表里的药品才真正是资源。
    // 无尽 Boss 已由章节节点保证一次强化，过滤 Boss 自带的 100% 强化包，
    // 否则同一场 Boss 会固定给两次强化，十波章节的成长预算会失控。
    const drops = isBoss && this.mode === 'endless'
      ? zombie.def.drops.filter((drop) => drop.type !== 'enhancement_pack')
      : zombie.def.drops;
    this.spawnDrops(drops, isBoss ? 'boss' : 'regular');
    this.spawnDeathBurst(x, y, zombie.def.color, isBoss);
    this.spawnBloodBurst(x, y, isBoss ? 14 : 8);
    // Boss 已经播完自己的死亡动画，再让残影滑出去会和刚定格的倒地帧打架。
    this.corpseLayer.spawn(
      x,
      y,
      corpse,
      isBoss ? null : impact?.angle ?? null,
      isBoss ? 0 : Phaser.Math.Between(38, 64),
    );
    if (!isBoss) SoundManager.playAt('enemyDeath', x, y);
    zombie.despawn();
    this.events.emit(EVENTS.scoreChanged);
    this.registerKill(isBoss, impact?.kind);

    if (this.state.frenzy) {
      this.state.frenzy.kills = this.state.stats.kills;
      this.state.frenzy.bestStreak = this.state.stats.bestKillStreak;
      this.state.score = getFrenzyScore(this.state.frenzy).total;
      this.events.emit(EVENTS.scoreChanged);
    }

    if (explosion) {
      this.areaEffects.explode(x, y, explosion);
    }
    if (this.state.frenzy?.phase === 'won') this.handleFrenzyEnd();
  }

  /**
   * 连杀累计与里程碑播报。
   * 窗口判定放在 `KillStreakRules`，这里只负责状态推进、事件广播与反馈编排。
   */
  private registerKill(_isBoss: boolean, kind?: DamageNumberKind): void {
    const now = this.time.now;
    // 来源账本记的是「击杀」而不是「命中」，与 stats.headshots 等命中计数刻意分开：
    // 同一次爆头没打死时只进命中计数，打死了才进这里。
    this.state.stats.killsBySource[resolveKillSource(kind)] += 1;
    if (this.state.stats.kills === 1) this.scriptedMoments.notifyFirstKill();
    this.killStreak = advanceKillStreak(this.killStreak, this.lastKillAt, now, KILL_STREAK_WINDOW);
    this.lastKillAt = now;
    this.state.stats.bestKillStreak = Math.max(this.state.stats.bestKillStreak, this.killStreak);
    this.events.emit(EVENTS.killStreakChanged, this.killStreak);

    const milestone = resolveKillStreakMilestone(this.killStreak);
    if (!milestone) {
      return;
    }

    this.events.emit(EVENTS.killStreakMilestone, {
      label: milestone.label,
      count: milestone.count,
      color: milestone.color,
    });
    SoundManager.play('streak');
    this.requestCombatSlowMotion(milestone.tier, now);
    this.activateEndlessOverdrive(now);
    this.applyLevelStreakReward(now);
    const burst = this.multiKillBurst?.recordKill(now, source);
    if (burst) {
      this.requestCombatSlowMotion('A', now);
      this.events.emit(EVENTS.pickupCollected, {
        title: burst.label,
        accent: burst.color,
      });
    }
    const healthRatio = this.state.player.maxHealth > 0
      ? this.state.player.health / this.state.player.maxHealth
      : 1;
    const highlights = this.combatHighlights?.recordKill(now, source, healthRatio) ?? [];
    for (const highlight of highlights) {
      this.state.score += highlight.bonusScore;
      this.events.emit(EVENTS.scoreChanged);
      this.events.emit(EVENTS.pickupCollected, {
        title: highlight.label,
        accent: highlight.color,
      });
    }
  }

  /**
   * 固定关卡的连杀奖励：退还角色主动技能冷却。
   *
   * 与 `activateEndlessOverdrive` 互斥——两个模式的奖励刻意不同轴（那边伤害倍率，这里技能充能），
   * 理由见 `KillStreakRules.LEVEL_STREAK_SKILL_REFUNDS` 注释。
   * 技能已就绪时 `refundCooldown` 返回 0，此时不播报，避免弹出无意义提示。
   */
  private applyLevelStreakReward(now: number): void {
    if (this.mode !== 'level') return;
    const refund = resolveLevelStreakRefund(this.killStreak);
    if (!refund) return;
    const applied = this.skillManager?.refundCooldown(refund.refundMs, now) ?? 0;
    if (applied <= 0) return;
    this.events.emit(EVENTS.pickupCollected, {
      title: refund.label,
      accent: 0x8fe8ff,
    });
  }

  private activateEndlessOverdrive(now: number): void {
    if (this.mode !== 'endless') return;
    const spec = resolveEndlessOverdrive(this.killStreak);
    if (!spec) return;
    const current = this.state.player.endlessOverdrive;
    // 同档或更低档不覆盖活跃过载，避免反复续杯；高档覆盖低档而不叠乘。
    if (current && now < current.expiresAt && current.multiplier >= spec.multiplier) return;

    this.state.player.endlessOverdrive = {
      multiplier: spec.multiplier,
      expiresAt: now + spec.durationMs,
      milestone: spec.streak,
      label: spec.label,
      color: spec.color,
      ammoFree: spec.ammoFree,
    };
    if (spec.ammoFree) {
      // 仅补满触发当下手持的有限武器弹匣（并正确取消换弹），不补备用弹、切枪不重复发放。
      this.weaponManager.refillCurrentMagazine();
    }
    this.events.emit(EVENTS.endlessOverdriveChanged);
    this.events.emit(EVENTS.pickupCollected, {
      title: `${spec.label} · ×${spec.multiplier.toFixed(2)}${spec.ammoFree ? ' · 免耗弹' : ''} · ${spec.durationMs / 1000}s`,
      accent: spec.color,
    });
  }

  private updateEndlessOverdrive(now: number): void {
    const overdrive = this.state.player.endlessOverdrive;
    if (!overdrive || now < overdrive.expiresAt) return;
    this.state.player.endlessOverdrive = null;
    this.events.emit(EVENTS.endlessOverdriveChanged);
  }

  private requestCombatSlowMotion(tier: FeedbackTier, now: number): void {
    // 竞速中不因辅助设置改变物理速度；终态已锁定后才允许终结慢动作。
    if (this.mode === 'frenzy' && this.state.frenzy?.phase !== 'won') return;
    this.slowMotion.requestByTier(tier, now);
  }

  private syncLowHealthFeedback(lowHealth: boolean): void {
    if (lowHealth && !this.heartbeatEvent) {
      SoundManager.play('heartbeat');
      this.heartbeatEvent = this.time.addEvent({ delay: 900, loop: true, callback: () => SoundManager.play('heartbeat') });
      return;
    }
    if (!lowHealth && this.heartbeatEvent) {
      this.heartbeatEvent.remove(false);
      this.heartbeatEvent = null;
    }
  }

  private handleBossPhaseTransition(zombie: Zombie, transition: BossPhaseTransition): void {
    this.bossEncounterTracker.recordPhaseTransition(
      transition.phase,
      transition.label,
      this.state.stats.elapsedMs,
    );
    SoundManager.play('bossPhase');
    const pulse = this.add.circle(zombie.x, zombie.y, zombie.def.radius, 0xf5bd3d, 0.18).setDepth(DEPTH.effect);
    pulse.setStrokeStyle(5, 0xffe69a, 0.95);
    this.tweens.add({
      targets: pulse,
      scale: 3.2,
      alpha: 0,
      duration: 520,
      ease: 'Cubic.Out',
      onComplete: () => pulse.destroy(),
    });
    this.events.emit(EVENTS.waveAnnounced, {
      title: `PHASE ${transition.phase} / ${transition.totalPhases}`,
      subtitle: `${zombie.def.name} · ${transition.label}`,
      accent: 0xff6f4a,
    });
    // 拉长后的 Boss 战靠这一份补给维持火力，理由见 BOSS_PHASE_TRANSITION_DROPS 的注释。
    this.spawnDrops(BOSS_PHASE_TRANSITION_DROPS, 'boss');
  }

  /**
   * 结算一组掉落定义。
   *
   * 不再接收坐标：掉落改为即时生效后没有落地实体，`applyDrop` 全程只写库存与事件，
   * 位置不再有任何消费者。保留一个用不到的坐标参数只会让调用方误以为掉落还有落点。
   */
  private spawnDrops(drops: DropDef[], source: DropSourceKind = 'regular'): void {
    let adaptiveAmmoResolved = false;
    for (const drop of drops) {
      if (this.mode === 'frenzy' && drop.type === 'enhancement_pack') continue;
      // P2 正式切片的强化由阶段节点保证，随机掉落不能绕过冻结内容或改变节奏。
      // 武器已不在掉落表内（`DropDef` 层面就不再有 weapon 变体），因此这里只需拦强化包。
      if (this.levelId === 'level_2' && drop.type === 'enhancement_pack') continue;
      if (this.mode === 'corridor' && (drop.type === 'ammo' || drop.type === 'enhancement_pack')) continue;

      let resolvedDrop = drop;
      let adaptiveAmmo = false;
      if (drop.type === 'ammo' && drop.ammoMode === 'adaptive') {
        // 一个感染体即使误配了多条自适应弹药，也只能解析一次补给机会。
        if (adaptiveAmmoResolved) continue;
        adaptiveAmmoResolved = true;
        const decision = resolveAdaptiveAmmoOpportunity(
          this.state.player,
          resolveDropChance(drop),
          this.state.ammoSupply.lowAmmoMisses,
        );
        this.state.ammoSupply.lowAmmoMisses = decision.nextLowAmmoMisses;
        if (decision.highStockSuppressed) this.state.stats.highStockSuppressions += 1;
        if (!decision.ammoType || decision.amount <= 0) continue;
        adaptiveAmmo = true;
        if (decision.forced) this.state.stats.ammoPityTriggers += 1;
        resolvedDrop = {
          type: 'ammo',
          ammoMode: 'fixed',
          ammoType: decision.ammoType,
          amount: decision.amount,
          chance: 1,
        };
      } else {
        const playerHealthRatio = this.state.player.maxHealth > 0
          ? this.state.player.health / this.state.player.maxHealth
          : 1;
        const emergencyMedicineCount = (this.state.player.medicines.bandage ?? 0)
          + (this.state.player.medicines.medkit ?? 0);
        const effectiveChance = resolveCampaignDropChance(drop, {
          mode: this.mode,
          levelId: this.levelId,
          source,
          randomEnhancementDropsGranted: this.campaignRandomEnhancementDrops,
          playerHealthRatio,
          emergencyMedicineCount,
        });
        if (effectiveChance <= 0 || Math.random() > effectiveChance) {
          continue;
        }
        if (
          this.mode === 'level'
          && source === 'regular'
          && drop.type === 'medicine'
          && playerHealthRatio < LOW_HEALTH_MEDICINE_PITY_RATIO
          && emergencyMedicineCount <= 0
        ) {
          this.campaignMedicinePityTriggers += 1;
        }
      }

      if (resolvedDrop.type === 'ammo') {
        if (resolvedDrop.ammoMode !== 'fixed') continue;
        this.state.stats.ammoDropsByType[resolvedDrop.ammoType] += 1;
        this.state.stats.ammoAmountsByType[resolvedDrop.ammoType] += resolvedDrop.amount;
        if (adaptiveAmmo) this.state.stats.adaptiveAmmoDrops += 1;
      }

      const applied = this.applyDrop(resolvedDrop);
      if (applied && resolvedDrop.type === 'enhancement_pack' && this.mode === 'level' && source === 'regular') {
        this.campaignRandomEnhancementDrops += 1;
      }
    }
  }

  /**
   * 掉落即时结算。不再生成落地实体，感染体死亡的同一帧就把补给写进库存。
   *
   * 返回值语义已经变了：过去 `false` 表示「没吃下，掉落物留在地上等下次」，
   * 现在没有「下次」，`false` 只表示「这一份没有进库存」（满仓或卡池空）。
   * 满仓那一份由 `notifyDropWasted` 显式告知玩家，而不是静默蒸发。
   */
  private applyDrop(drop: DropDef): boolean {
    if (drop.type === 'ammo') {
      if (this.mode === 'corridor') return true;
      if (drop.ammoMode !== 'fixed') return false;
      this.weaponManager.addAmmo(drop.ammoType, drop.amount ?? 0);
      const ammoLabel = drop.ammoType === 'heavy'
        ? '重型弹药'
        : drop.ammoType === 'shell'
          ? '霰弹'
          : drop.ammoType === 'explosive'
            ? '爆炸弹药'
            : drop.ammoType === 'belt'
              ? '机枪弹链'
              : drop.ammoType === 'fuel'
                ? '燃料'
                : '轻型弹药';
      this.events.emit(EVENTS.pickupCollected, { title: `${ammoLabel} +${drop.amount ?? 0}`, accent: 0xfbc02d });
      SoundManager.play('pickup');
      return true;
    }

    if (drop.type === 'medicine') {
      const medicineId = drop.medicineId as MedicineId;
      const medicine = MEDICINES[medicineId];
      const added = this.medicineManager.addMedicine(medicineId, drop.amount);
      if (added > 0) {
        this.events.emit(EVENTS.pickupCollected, {
          title: `${medicine.name} +${added}`,
          accent: medicine.color,
        });
        SoundManager.play('pickup');
        return true;
      }
      this.notifyDropWasted(`${medicine.name} · 已满`, medicine.color);
      return false;
    }

    if (drop.type === 'item') {
      if (!drop.itemId || !(drop.itemId in ITEMS)) return false;
      const itemDef = ITEMS[drop.itemId as ItemId];
      const added = this.itemManager.addItem(drop.itemId as ItemId, drop.amount ?? 1);
      if (added > 0) {
        this.events.emit(EVENTS.pickupCollected, { title: `${itemDef.name} +${added}`, accent: itemDef.color });
        SoundManager.play('pickup');
        return true;
      }
      this.notifyDropWasted(`${itemDef.name} · 已满`, itemDef.color);
      return false;
    }

    // 强化包必须排队：一波怪同帧死亡时会掉出多个，而抽卡界面一次只能开一个。
    // 第一个立即弹出，其余入队，等玩家选完卡在 handleCardSelected 里逐个弹。
    if (drop.type === 'enhancement_pack') {
      if (this.mode === 'corridor' && !corridorHasFullArsenal(this.state.player.ownedWeapons)) {
        this.grantCorridorSupply();
        this.events.emit(EVENTS.pickupCollected, { title: '强化包 · 战地整补', accent: 0x8fe8ff });
        SoundManager.play('pickup');
        return true;
      }
      if (this.pauseReason !== null) {
        this.pendingEnhancementPacks += 1;
        return true;
      }
      return this.handleEnhancementPickup();
    }

    // 武器不再作为敌人掉落发放，改走关卡阶段奖励（见 handleWaveRewards 的 weapon 分支）。
    // 掉落随机，玩家可能整局拿不到某把枪；阶段奖励是确定节点，同时由 SaveManager 记许可。
    // 掉落表里已经没有 weapon 条目（由 tests/weapon-loadout.test.ts 断言守住），
    // 走到这里说明配置有残留，按未处理返回。
    return false;
  }

  /**
   * 满仓导致这一份补给作废时的提示。
   *
   * 掉落改成即时结算后没有「留在地上等下次」这条退路，不给提示的话玩家会
   * 完全看不出自己漏掉了什么。用与正常拾取相同的吐司通道，但文案标明「已满」，
   * 且不播 `pickup` 音效——避免听起来像成功入库。
   */
  private notifyDropWasted(title: string, accent: number): void {
    this.events.emit(EVENTS.pickupCollected, { title, accent });
  }

  private handleEnhancementPickup(): boolean {
    if (this.mode === 'frenzy') return false;
    if (this.mode === 'corridor' && !corridorCanOfferEnhancement(this.state.player.ownedWeapons, this.state.player.activeEnhancements)) return false;
    if (this.pauseReason !== null) return false;

    const drawnCards = EnhancementManager.drawEnhancements(
      this.state.player.ownedWeapons,
      this.state.player.activeEnhancements,
      this.state.player.currentWeaponId,
    );

    // 卡池被拿空时不再弹出空白抽卡界面：那样只会强行暂停一次战斗，
    // 还把强化包白白消耗掉。这里直接消耗掉并给出提示。
    if (drawnCards.length === 0) {
      this.events.emit(EVENTS.pickupCollected, { title: '暂无可用增强', accent: 0x58c9dd });
      SoundManager.play('pickup');
      return true;
    }

    const cardSelectionData = {
      cards: drawnCards,
      // 卡面要按玩家当前的实际数值算涨幅，所以把已激活强化一起传过去。
      activeEnhancements: [...this.state.player.activeEnhancements],
    };
    const cardSelectionScene = this.scene.get(SCENES.cardSelection);
    if (this.scene.isActive(SCENES.cardSelection) || this.scene.isSleeping(SCENES.cardSelection)) {
      cardSelectionScene.scene.restart(cardSelectionData);
    } else {
      this.scene.launch(SCENES.cardSelection, cardSelectionData);
    }
    this.scene.setVisible(true, SCENES.cardSelection);
    this.scene.bringToTop(SCENES.cardSelection);
    this.setPause('cardSelection');
    this.scene.bringToTop(SCENES.cardSelection);
    return true;
  }

  /** 波次清场总入口：先发放全部波次奖励，再视无尽章节 Boss 情况挂载章间检查点。 */
  private handleWaveCleared(wave: WaveDef): boolean {
    const pausedForReward = this.handleWaveRewards(wave);
    if (!shouldOfferEndlessCheckpoint(this.mode, wave)) {
      return pausedForReward;
    }
    this.pendingEndlessCheckpointChapter = wave.endless?.chapter ?? 1;
    if (pausedForReward) {
      return true;
    }
    this.rewardContinuationPending = true;
    this.openEndlessCheckpoint();
    return true;
  }

  private openEndlessCheckpoint(): void {
    if (this.gameEnded || this.pauseReason !== null) return;
    this.setPause('endlessCheckpoint');
  }

  private handleWaveRewards(wave: WaveDef): boolean {
    const rewards = wave.rewards ?? [];
    if (rewards.length === 0) return false;

    const rewardLabels: string[] = [];
    let rewardAccent = wave.endless?.accent ?? 0x58c9dd;

    for (const reward of rewards) {
      if (reward.type === 'weapon') {
        if (!(reward.weaponId in WEAPONS)) continue;
        const weaponId = reward.weaponId as WeaponId;
        const alreadyOwned = this.state.player.ownedWeapons.includes(weaponId);
        const addedToRun = this.weaponManager.pickupWeapon(weaponId, true, reward.ammo);
        const licenseUnlocked = SaveManager.unlockWeapon(weaponId);
        rewardLabels.push(formatWeaponRewardLabel({
          weaponName: WEAPONS[weaponId].name,
          alreadyOwned,
          addedToRun,
          licenseUnlocked,
          loadoutFull: this.state.player.ownedWeapons.length >= MAX_WEAPON_LOADOUT_SIZE,
        }));
        rewardAccent = WEAPONS[weaponId].color;
        continue;
      }
      if (reward.type === 'resupply') {
        const amount = this.weaponManager.resupplyOwnedWeapons(reward.magazines);
        if (amount > 0) rewardLabels.push(`弹药 +${amount}`);
        continue;
      }
      if (reward.type === 'medicine') {
        const added = this.medicineManager.addMedicine(reward.medicineId, reward.amount);
        if (added > 0) rewardLabels.push(`${MEDICINES[reward.medicineId].name}×${added}`);
        continue;
      }
      if (reward.type === 'item') {
        if (!(reward.itemId in ITEMS)) continue;
        const itemId = reward.itemId as ItemId;
        const added = this.itemManager.addItem(itemId, reward.amount);
        if (added > 0) rewardLabels.push(`${ITEMS[itemId].name}×${added}`);
      }
    }

    // HUD 共用一条拾取提示，同帧逐项发送会让药品覆盖武器许可信息。
    const hasEnhancement = rewards.some((reward) => reward.type === 'enhancement');
    const rewardNotice = createWaveRewardNotice(rewardLabels, wave.endless?.kind === 'boss', rewardAccent);
    if (rewardNotice) {
      // 抽卡会把提示冻结在透明首帧，且选卡提示会覆盖它；奖励已发放，汇总等队列收尾再显示。
      if (hasEnhancement) this.pendingWaveRewardNotice = rewardNotice;
      else this.events.emit(EVENTS.pickupCollected, rewardNotice);
      SoundManager.play('pickup');
    }

    if (!hasEnhancement) return false;
    this.rewardContinuationPending = true;
    const opened = this.handleEnhancementPickup();
    if (!opened || this.pauseReason !== 'cardSelection') {
      this.rewardContinuationPending = false;
      this.flushPendingWaveRewardNotice();
      return false;
    }
    return true;
  }

  private damagePlayer(amount: number, source: PlayerDamageSource): void {
    if (this.gameEnded) return;
    if (this.state.corridor && !isCorridorRunning(this.state.corridor)) return;
    if (this.state.frenzy && !isFrenzyRunning(this.state.frenzy)) return;
    const now = this.time.now;
    const incomingAmount = amount;
    const character = getCharacterDef(this.state.player.characterId);
    const resolvedAmount = resolveIncomingPlayerDamage(
      character,
      amount,
      source,
      this.skillManager.isActive(),
    );
    if (resolvedAmount <= 0 || !this.player.takeDamage(resolvedAmount, now)) return;

    const healthDamage = this.mode === 'corridor' ? absorbCorridorDamage(this.state.corridor, resolvedAmount) : resolvedAmount;
    if (healthDamage < resolvedAmount) {
      this.events.emit(EVENTS.pickupCollected, { title: `护盾抵挡 ${Math.round(resolvedAmount - healthDamage)}`, accent: 0x8fe8ff });
    }

    const healthBefore = this.state.player.health;
    let healthAfter = Math.max(0, healthBefore - healthDamage);
    const runtime = this.state.player.characterPassive;
    if (healthAfter <= 0 && character.passive.kind === 'lastStand' && runtime.lastStandAvailable) {
      healthAfter = 1;
      runtime.lastStandAvailable = false;
      this.player.grantInvulnerability(now, character.passive.invulnerabilityMs);
      this.events.emit(EVENTS.characterChanged);
      this.events.emit(EVENTS.waveAnnounced, {
        title: 'LAST STAND',
        subtitle: `${character.codename} · ${character.passive.name}`,
        accent: character.accentColor,
      });
    }
    this.state.player.health = healthAfter;
    this.damageEvents.push({
      at: now,
      wave: this.state.waveIndex,
      source,
      incomingAmount,
      amount: healthBefore - healthAfter,
      healthBefore,
      healthAfter,
      x: this.player.x,
      y: this.player.y,
    });
    SoundManager.play(healthDamage > 0 ? 'hurt' : 'metalImpact');
    this.events.emit(EVENTS.healthChanged);
    // 玩家受伤会打断连杀节奏，计数立即归零，避免"边挨打边刷连杀"。
    if (healthDamage > 0) {
      this.killStreak = 0;
      this.events.emit(EVENTS.killStreakChanged, this.killStreak);
    }

    if (this.state.player.health <= 0) {
      this.handleGameOver();
    }
  }

  private triggerProp(prop: Prop, chainSet = new Set<Prop>()): void {
    if (!prop.markTriggered()) return;

    chainSet.add(prop);
    const { x, y } = prop;
    const effect = scalePlayerEffect(prop.def.effect, prop.playerDamageMultiplier) ?? prop.def.effect;
    if (prop.def.id === 'barrel_oil') this.state.stats.oilBarrelsTriggered += 1;
    else if (prop.def.id === 'barrel_flour') this.state.stats.flourBarrelsTriggered += 1;
    else if (prop.def.id === 'mine') this.state.stats.minesTriggered += 1;
    prop.despawn();
    this.areaEffects.explode(x, y, effect, chainSet);
  }

  private handleGameOver(): void {
    if (this.gameEnded) return;
    if (this.state.frenzy) {
      finishFrenzy(this.state.frenzy, 'dead');
      this.handleFrenzyEnd();
      return;
    }
    if (this.state.corridor) {
      finishCorridor(this.state.corridor, 'dead');
      this.handleCorridorEnd();
      return;
    }
    if (this.mode === 'level' && this.levelId) SaveManager.recordCampaignProgress(this.levelId, { score: this.state.score, elapsedMs: this.state.stats.elapsedMs, wave: this.state.waveIndex });
    if (this.pauseReason !== null) this.setPause(null);
    this.medicineManager.clearOnDeath();
    this.destroyMedicineUseProgress();
    this.gameEnded = true;
    // 必须在 scene.start 触发 shutdown 前冻结，否则 CDP 只能读到已销毁对象。
    this.finalCombatDiagnostics = this.buildCombatDiagnostics();
    SoundManager.play('gameOver');
    this.events.emit(EVENTS.gameOver);

    this.recordEndlessBest();

    this.scene.start(SCENES.gameOver, {
      mode: this.mode,
      levelId: this.levelId,
      score: this.state.score,
      wave: this.state.waveIndex,
      elapsedMs: this.state.stats.elapsedMs,
      kills: this.state.stats.kills,
      bossDefeated: this.state.stats.bossDefeated,
      enhancements: this.state.player.activeEnhancements.size,
      bestKillStreak: this.state.stats.bestKillStreak,
      characterId: this.state.player.characterId,
      starterWeaponId: this.starterWeaponId,
      headshots: this.state.stats.headshots,
      executions: this.state.stats.executions,
      pierceHits: this.state.stats.pierceHits,
      killsBySource: this.state.stats.killsBySource,
      oilBarrelsTriggered: this.state.stats.oilBarrelsTriggered,
      flourBarrelsTriggered: this.state.stats.flourBarrelsTriggered,
      minesTriggered: this.state.stats.minesTriggered,
      weaponUsageMs: this.state.stats.weaponUsageMs,
      weaponEmptyEvents: this.state.stats.weaponEmptyEvents,
      ammoAmountsByType: this.state.stats.ammoAmountsByType,
      ammoPityTriggers: this.state.stats.ammoPityTriggers,
      finiteWeaponsUnavailableMs: this.state.stats.finiteWeaponsUnavailableMs,
      bossEncounter: this.bossEncounterTracker?.snapshot() ?? null,
      activeEnhancementIds: [...this.state.player.activeEnhancements],
    });
  }

  /** 无尽纪录只在波次超过历史最好成绩时写盘；结算与主动挂起共用同一处逻辑。 */
  private recordEndlessBest(): void {
    if (this.mode !== 'endless') return;
    const best = SaveManager.load<number>(SAVE_KEYS.endlessBestWave, 0);
    if (this.state.waveIndex > best) {
      SaveManager.save(SAVE_KEYS.endlessBestWave, this.state.waveIndex);
    }
  }

  private async handleLevelClear(): Promise<void> {
    if (this.mode !== 'level' || this.gameEnded) return;
    if (this.pauseReason !== null) this.setPause(null);
    this.medicineManager.clearOnDeath();
    this.destroyMedicineUseProgress();
    this.gameEnded = true;
    this.finalCombatDiagnostics = this.buildCombatDiagnostics();
    SoundManager.play('levelClear');

    const currentIndex = LEVELS.findIndex((entry) => entry.id === this.levelId);
    const nextLevelId = currentIndex >= 0 ? LEVELS[currentIndex + 1]?.id ?? null : null;
    const unlocked = SaveManager.load<string[]>(SAVE_KEYS.unlockedLevels, [LEVELS[0]?.id ?? 'level_1']);
    const newlyUnlockedLevelId = nextLevelId && !unlocked.includes(nextLevelId) ? nextLevelId : null;
    const unlockedWeaponIds = SaveManager.recordCampaignProgress(this.levelId!, {
      cleared: true, score: this.state.score, elapsedMs: this.state.stats.elapsedMs, wave: this.state.waveIndex,
    });
    await SaveManager.flush();

    this.events.emit(EVENTS.levelClear);
    this.scene.start(SCENES.levelClear, {
      levelId: this.levelId,
      nextLevelId,
      score: this.state.score,
      wave: this.state.waveIndex,
      elapsedMs: this.state.stats.elapsedMs,
      kills: this.state.stats.kills,
      bossDefeated: this.state.stats.bossDefeated,
      enhancements: this.state.player.activeEnhancements.size,
      bestKillStreak: this.state.stats.bestKillStreak,
      characterId: this.state.player.characterId,
      starterWeaponId: this.starterWeaponId,
      headshots: this.state.stats.headshots,
      executions: this.state.stats.executions,
      pierceHits: this.state.stats.pierceHits,
      killsBySource: this.state.stats.killsBySource,
      oilBarrelsTriggered: this.state.stats.oilBarrelsTriggered,
      flourBarrelsTriggered: this.state.stats.flourBarrelsTriggered,
      minesTriggered: this.state.stats.minesTriggered,
      weaponUsageMs: this.state.stats.weaponUsageMs,
      weaponEmptyEvents: this.state.stats.weaponEmptyEvents,
      ammoAmountsByType: this.state.stats.ammoAmountsByType,
      ammoPityTriggers: this.state.stats.ammoPityTriggers,
      finiteWeaponsUnavailableMs: this.state.stats.finiteWeaponsUnavailableMs,
      bossEncounter: this.bossEncounterTracker?.snapshot() ?? null,
      activeEnhancementIds: [...this.state.player.activeEnhancements],
      unlockedLevelId: newlyUnlockedLevelId,
      unlockedWeaponIds,
    });
  }

  private emitStateChanged(): void {
    this.events.emit(EVENTS.characterChanged);
    this.events.emit(EVENTS.healthChanged);
    this.events.emit(EVENTS.ammoChanged);
    this.events.emit(EVENTS.weaponChanged);
    this.events.emit(EVENTS.itemChanged);
    this.events.emit(EVENTS.medicineChanged);
    this.events.emit(EVENTS.scoreChanged);
    this.events.emit(EVENTS.waveChanged);
    this.events.emit(EVENTS.killStreakChanged, this.killStreak);
    this.events.emit(EVENTS.endlessOverdriveChanged);
  }

  private getActiveZombies(): Zombie[] {
    return this.zombiePool.getActive();
  }

  private getActiveProps(): Prop[] {
    return this.props.filter((prop) => prop.active);
  }

  private getCurrentLevel() {
    return LEVELS.find((entry) => entry.id === this.levelId) ?? null;
  }

  private buildCombatDiagnostics(): CombatDiagnosticsSnapshot | null {
    // GameScene 实例可在 create 前被 SceneManager 取得，此时所有运行时对象都尚不存在。
    if (!this.diagnosticsRuntimeActive || !this.state || !this.player || !this.waveManager) return null;

    const zombies = this.zombiePool?.getActive() ?? [];
    const activeEnemies: Record<string, number> = {};
    for (const zombie of zombies) {
      activeEnemies[zombie.def.id] = (activeEnemies[zombie.def.id] ?? 0) + 1;
    }
    const areaCounts = this.areaEffects?.getActiveCounts() ?? { lingerZones: 0, enemyBlasts: 0 };
    const currentWeaponId = this.state.player.currentWeaponId;
    const overdrive = this.getEndlessOverdriveStatus();

    return createCombatDiagnostics(this.damageEvents, {
      capturedAt: this.time?.now ?? 0,
      mode: this.mode,
      waveNumber: this.state.waveIndex,
      gameEnded: this.gameEnded,
      pauseReason: this.pauseReason,
      player: {
        characterId: this.state.player.characterId,
        health: this.state.player.health,
        maxHealth: this.state.player.maxHealth,
        x: this.player.x,
        y: this.player.y,
        currentWeaponId,
        ownedWeapons: [...this.state.player.ownedWeapons],
        ammoInMag: this.state.player.ammoInMag[currentWeaponId] ?? 0,
        ammoReserve: { ...this.state.player.ammoReserve },
      },
      wave: this.waveManager.getProgressSnapshot(),
      overdrive: overdrive
        ? {
            multiplier: overdrive.multiplier,
            remaining: overdrive.remaining,
            milestone: overdrive.milestone,
            label: overdrive.label,
          }
        : null,
      objects: {
        zombies: zombies.length,
        bullets: this.bulletPool?.getActive().length ?? 0,
        enemyProjectiles: (this.enemyProjectilePool?.getActive().length ?? 0) + (this.countershots?.getActiveCount() ?? 0),
        props: this.getActiveProps().length,
        damageNumbers: this.damageNumbers?.activeCount ?? 0,
        corpses: this.corpseLayer?.activeCount ?? 0,
        lingerZones: areaCounts.lingerZones,
        enemyBlasts: areaCounts.enemyBlasts,
      },
      activeEnemies,
      bossEncounter: this.bossEncounterTracker.snapshot(),
      campaignBalance: this.mode === 'level'
        ? (() => {
            const levelNumber = campaignLevelNumber(this.levelId) ?? 1;
            return {
              levelId: this.levelId,
              randomEnhancementDropsGranted: this.campaignRandomEnhancementDrops,
              randomEnhancementCap: getCampaignRandomEnhancementCap(levelNumber),
              enhancementDropScale: getCampaignEnhancementDropScale(levelNumber),
              medicineDropScale: getCampaignMedicineDropScale(levelNumber),
              medicinePityTriggers: this.campaignMedicinePityTriggers,
              spawnSideCounts: [...this.campaignSpawnSideCounts] as [number, number, number, number],
            };
          })()
        : null,
    });
  }

  private setPause(reason: PauseReason | null): void {
    if (this.pauseReason === reason) return;
    const wasPaused = this.pauseReason !== null;
    this.pauseReason = reason;
    if (reason === 'cardSelection') this.cardSelectionPausedAt = this.game.loop.time;
    // Phaser 在 shutdown 期间可能已经销毁 Arcade World；正常唤醒与销毁清理
    // 必须允许处于不同的生命周期阶段，不能把恢复物理当成清理的前置条件。
    const world = this.physics?.world;

    if (reason !== null && !wasPaused) {
      this.frozenAtLoopTime = this.game.loop.time;
      // 冻结期间 update 不再跑，火焰会定格在画面上；先收火，解冻后按住扳机自然重开。
      this.flameCone?.stop();
      world?.pause();
      this.time.timeScale = 0;
      this.tweens.pauseAll();
      SoundManager.pauseMusic(true);
    } else if (reason === null) {
      this.time.timeScale = 1;
      this.tweens.resumeAll();
      SoundManager.pauseMusic(false);
      // world 不存在只可能发生在 shutdown 等清理阶段；此时战斗不会继续，
      // 不应再平移已经准备销毁的武器、波次和实体计时器。
      resumePhysicsAfterPause(
        world,
        this.game.loop.time,
        this.frozenAtLoopTime,
        (offset) => this.shiftBattleTimers(offset),
      );
    }

    // HUD 只是表现层，但它订阅了这个事件。监听器抛异常时绝不能把冻结状态机带塌：
    // 曾经 HUD 在这里对已销毁的补间调用 pause() 抛出 TypeError，异常沿着
    // 物理碰撞回调一路上抛，导致 `handleEnhancementPickup` 里已经排队的
    // `scene.launch(CardSelectionScene)` 永远没被处理——战场冻结、抽卡界面不存在，
    // 而只有抽卡界面能解冻，整局永久卡死。
    // 这里隔离的是「表现层没画好」，换回的是「核心状态机始终自洽」；
    // 异常仍然打到 console.error，不会被静默吞掉。
    // 详见 questions/2026-08-22-强化卡拾取卡死.md
    try {
      this.events.emit(EVENTS.pauseChanged, this.pauseReason);
    } catch (error) {
      console.error('[GameScene] pauseChanged 监听器抛出异常，已隔离以保住冻结状态机', error);
    }
  }

  /**
   * 把战场里所有基于 `time.now` 的绝对时间点整体后移冻结时长。
   *
   * Phaser 的场景时钟在冻结期间仍然跟随真实时间前进——`timeScale = 0` 只冻结 TimerEvent
   * 的累计 elapsed，`time.now` 照常推进。不做这次平移的话：暂停半分钟再继续，
   * 本波剩余敌人会在几帧内全部刷出、残留区直接过期、已经读条的敌方轰炸和已经进入前摇的
   * 技能会立刻结算成无法躲避的命中。
   *
   * 平移量是精确的冻结时长，因此恢复后的战场与冻结瞬间完全一致。
   */
  private shiftBattleTimers(offset: number): void {
    if (offset <= 0) return;
    this.waveManager.shiftTimers(offset);
    this.weaponManager.shiftTimers(offset);
    this.weaponEffects.shiftTimers(offset);
    this.flameCone.shiftTimers(offset);
    this.areaEffects.shiftTimers(offset);
    this.ambientOverlay?.shiftTimers(offset);
    this.lureSystem.shiftTimers(offset);
    this.player.shiftTimers(offset);
    // 技能冷却与持续窗口都是绝对时间点：不平移的话暂停 30 秒回来，冷却会凭空走完，
    // 已经开着的过载窗口会立刻过期。
    this.skillManager.shiftTimers(offset);
    // 连杀窗口同样基于 time.now：抽卡冻结不该把玩家攒起来的连杀白清掉。
    this.lastKillAt += offset;
    this.multiKillBurst.shiftTimers(offset);
    this.combatHighlights.shiftTimers(offset);
    if (this.state.player.endlessOverdrive) {
      this.state.player.endlessOverdrive.expiresAt += offset;
    }
    for (const zombie of this.getActiveZombies()) {
      zombie.shiftTimers(offset);
    }
    for (const mark of this.targetMarks.values()) {
      mark.expiresAt += offset;
    }
  }

  private announceWave(waveNumber: number, wave: WaveDef): void {
    const level = this.getCurrentLevel();
    const total = this.getWaveTotal();
    const isBossWave = this.mode === 'level' && !!level?.boss && waveNumber === level.waves.length + 1;
    const endlessMeta = wave.endless;

    if ((isBossWave && level?.boss) || endlessMeta?.kind === 'boss') {
      this.battleMusicMode = 'boss';
      SoundManager.setMusic(this.battleMusicMode);
      SoundManager.play('bossWave');
      const bossId = endlessMeta?.bossId ?? level?.boss?.type;
      const bossName = bossId ? ZOMBIES[bossId]?.name ?? 'Boss' : 'Boss';
      this.events.emit(EVENTS.waveAnnounced, {
        title: endlessMeta ? `CHAPTER ${endlessMeta.chapter} · BOSS` : 'BOSS WAVE',
        subtitle: `${bossName} 已进入战场`,
        accent: 0xff6f4a,
      });
      return;
    }

    this.battleMusicMode = 'battle';
    SoundManager.setMusic(this.battleMusicMode);
    SoundManager.play('wave');
    // 播报数据源优先级：无尽波次信息 > 固定关卡阶段目标 > 通用兜底。
    // 三者互斥（`validate.ts` 已拦截同时配置），固定关卡缺省时仍回落到原文案，不影响未配置目标的九关。
    const objective = wave.objective;
    this.events.emit(EVENTS.waveAnnounced, {
      title: endlessMeta?.title
        ?? objective?.title
        ?? `WAVE ${waveNumber}${total ? ` / ${total}` : ''}`,
      subtitle: endlessMeta
        ? `W${waveNumber} · ${endlessMeta.subtitle}`
        : objective
          ? `W${waveNumber}${total ? `/${total}` : ''} · ${objective.subtitle}`
          : `${this.getLevelLabel()} 推进中`,
      accent: endlessMeta?.accent ?? objective?.accent ?? 0xfbc02d,
    });
  }

  /** 战场内短读条跟随角色，侧栏之外也能看清当前药品进度。 */
  private syncMedicineUseProgress(): void {
    const activeUse = this.state.player.medicineUse;
    if (!activeUse) {
      this.destroyMedicineUseProgress();
      return;
    }

    const def = MEDICINES[activeUse.medicineId];
    const left = this.player.x - 20;
    const top = this.player.y + 22;
    if (!this.medicineUseProgressBg || !this.medicineUseProgressFill) {
      this.medicineUseProgressBg = this.add.rectangle(left, top, 40, 4, 0x0f0e13, 0.9)
        .setOrigin(0, 0.5)
        .setDepth(DEPTH.effect)
        .setStrokeStyle(1, def.color, 0.8);
      this.medicineUseProgressFill = this.add.rectangle(left, top, 40, 4, def.color, 0.96)
        .setOrigin(0, 0.5)
        .setDepth(DEPTH.effect);
    }

    const progress = activeUse.durationMs > 0
      ? Phaser.Math.Clamp(activeUse.elapsedMs / activeUse.durationMs, 0, 1)
      : 1;
    this.medicineUseProgressBg.setPosition(left, top).setStrokeStyle(1, def.color, 0.8);
    this.medicineUseProgressFill
      .setPosition(left, top)
      .setFillStyle(def.color, 0.96);
    this.medicineUseProgressFill.width = 40 * progress;
  }

  private destroyMedicineUseProgress(): void {
    this.medicineUseProgressBg?.destroy();
    this.medicineUseProgressFill?.destroy();
    this.medicineUseProgressBg = null;
    this.medicineUseProgressFill = null;
  }

  private spawnImpactBurst(x: number, y: number, color: number, count: number): void {
    const settings = SaveManager.load(SAVE_KEYS.accessibilitySettings, DEFAULT_ACCESSIBILITY_SETTINGS);
    const factor = accessibilityFactor(settings.flash);
    if (factor <= 0) return;
    count = Math.max(1, Math.round(count * factor));
    for (let i = 0; i < count; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const distance = Phaser.Math.Between(10, 24);
      const spark = this.particleSprites.spawn(PARTICLE_ASSET_KEYS.spark, {
        x,
        y,
        size: Phaser.Math.Between(5, 8),
        tint: color,
        blend: 'add',
        depth: DEPTH.effect,
      });
      if (!spark) continue;
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        scale: 0.4,
        duration: Phaser.Math.Between(120, 180),
        onComplete: () => this.particleSprites.release(spark),
      });
    }
  }

  private spawnDeathBurst(x: number, y: number, color: number, isBoss: boolean): void {
    const settings = SaveManager.load(SAVE_KEYS.accessibilitySettings, DEFAULT_ACCESSIBILITY_SETTINGS);
    const flashFactor = accessibilityFactor(settings.flash);
    if (flashFactor <= 0) return;
    const ring = this.add.circle(x, y, isBoss ? 26 : 18, color, 0.16 * flashFactor).setDepth(DEPTH.effect);
    ring.setStrokeStyle(isBoss ? 4 : 3, color, 0.9 * flashFactor);
    this.tweens.add({
      targets: ring,
      scale: isBoss ? 2.4 : 1.8,
      alpha: 0,
      duration: isBoss ? 320 : 220,
      onComplete: () => ring.destroy(),
    });
  }

  /**
   * 击杀血液粒子。
   * 暗红小圆点加重击杀的分量，与命中火花（白色）在颜色上分开，
   * 玩家扫一眼就能区分「打中了」和「打死了」。位图粒子替换属于 G5-3。
   */
  private spawnBloodBurst(x: number, y: number, count: number): void {
    const settings = SaveManager.load(SAVE_KEYS.accessibilitySettings, DEFAULT_ACCESSIBILITY_SETTINGS);
    if (!settings.blood) return;
    for (let i = 0; i < count; i++) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const distance = Phaser.Math.Between(14, 46);
      const drop = this.particleSprites.spawn(PARTICLE_ASSET_KEYS.blood, {
        x,
        y,
        size: Phaser.Math.Between(6, 11),
        tint: 0x8e1b18,
        depth: DEPTH.effect,
      });
      if (!drop) continue;
      this.tweens.add({
        targets: drop,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        scale: 0.3,
        duration: Phaser.Math.Between(220, 380),
        ease: 'Cubic.Out',
        onComplete: () => this.particleSprites.release(drop),
      });
    }
  }

  private spawnBossDeathLeadIn(x: number, y: number, color: number): void {
    const settings = SaveManager.load(SAVE_KEYS.accessibilitySettings, DEFAULT_ACCESSIBILITY_SETTINGS);
    const flashFactor = accessibilityFactor(settings.flash);
    if (flashFactor <= 0) return;
    const core = this.add.circle(x, y, 22, color, 0.32 * flashFactor).setDepth(DEPTH.effect);
    core.setStrokeStyle(4, 0xffd7a3, 0.9 * flashFactor);
    this.tweens.add({
      targets: core,
      scale: 2.8,
      alpha: 0,
      duration: 720,
      yoyo: true,
      onComplete: () => core.destroy(),
    });
  }

  private handleShutdown(): void {
    // Phaser 的 shutdown 事件可能晚于 Group 销毁；此后只允许读取切场景前已冻结的快照。
    this.diagnosticsRuntimeActive = false;
    if (this.pauseReason !== null) {
      // shutdown 不是一次可继续的“恢复”：场景及其物理世界即将销毁，
      // 只复位场景时钟和补间，避免触碰已释放的 Arcade World。
      this.pauseReason = null;
      this.time.timeScale = 1;
      this.tweens.resumeAll();
    }
    this.events.off(Phaser.Scenes.Events.WAKE, this.handleWake, this);
    this.events.off(CARD_SELECTED_EVENT, this.handleCardSelected, this);
    this.events.off(WEAPON_SELECTED_EVENT, this.handleCorridorWeaponSelected, this);
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.clampCorridorPlayer, this);
    this.input.keyboard?.off('keydown-ESC', this.handleMenuKey, this);
    // 挂起过的战局里 HUD 处于 sleeping，`isActive` 查不到，必须一并判断否则会漏关。
    if (this.scene.isActive(SCENES.hud) || this.scene.isSleeping(SCENES.hud)) {
      this.scene.stop(SCENES.hud);
    }
    this.weaponManager.destroy();
    this.frenzyDirector?.destroy();
    this.frenzyDirector = null;
    this.corridorDirector?.destroy();
    this.corridorDirector = null;
    this.allySquad?.destroy();
    this.allySquad = null;
    this.cardPool = null;
    this.flameCone?.destroy();
    this.medicineManager.clearOnDeath();
    this.destroyMedicineUseProgress();
    this.targetMarks.clear();
    this.enemySpatialHash.clear();
    this.enemyNavigation.clear();
    this.campaignSpawnDirector.reset();
    this.campaignRandomEnhancementDrops = 0;
    this.campaignMedicinePityTriggers = 0;
    this.campaignSpawnSideCounts = [0, 0, 0, 0];
    this.bossEncounterTracker.reset();
    this.multiKillBurst.reset();
    this.combatHighlights.reset();
    this.ambientOverlay?.destroy();
    this.ambientOverlay = null;
    this.battlefieldBackdrop?.destroy();
    this.battlefieldBackdrop = null;
    this.activeEndlessChapter = 0;
    SoundManager.pauseMusic(false);
    this.heartbeatEvent?.remove(false);
    this.heartbeatEvent = null;
    // 顺序要紧：areaEffects 先归还它持有的循环精灵，再销毁池子本身。
    // 反过来会对已销毁的 Phaser 组调 release，抛 "Cannot read properties of null"。
    this.countershots.destroy();
    this.lureSystem.destroy();
    this.areaEffects.destroy();
    this.particleSprites.destroy();
    this.weaponEffects.destroy();
    this.effectSprites.destroy();
    // 慢动作缩放挂在 physics/anims 上，不复位会被下一局继承。
    this.slowMotion.reset();
    this.damageNumbers.destroy();
    this.corpseLayer.destroy();
  }
}
