import Phaser from 'phaser';
import { ITEMS, type ItemId } from '../config/items';
import { FRENZY_DURATION_MS } from '../config/frenzy';
import { formatFrenzyTime } from '../systems/FrenzyRules';
import { formatCorridorTime } from '../systems/CorridorRules';
import { EVENTS, GAME_HEIGHT, GAME_WIDTH, SCENES } from '../constants';
import type { GameScene, PauseReason } from './GameScene';
import {
  configureHighResolutionScene,
  DISPLAY_HAS_HUD_SIDEBARS,
  DISPLAY_HUD_SIDEBAR_TIER,
  DISPLAY_SIDEBAR_WIDTH,
  getRuntimeDisplayLayout,
  subscribeDisplayLayout,
  type RuntimeDisplayLayout,
} from '../systems/DisplayManager';
import { EnhancementManager } from '../systems/EnhancementManager';
import { SoundManager } from '../systems/SoundManager';
import { MENU_KEY, formatKeybind, type GameAction } from '../config/keybinds';
import {
  shouldPresentCombatAlert,
  type CombatAlert,
  type CombatAlertTone,
} from '../config/combatAlerts';
import { resolveKillStreakColor } from '../systems/KillStreakRules';
import { UI_FONT_FAMILY } from '../ui/fonts';
import { isDeveloperCheatEnabled } from '../systems/DeveloperCheats';
import { fitTextWidth } from '../ui/layout';
import { syncFittedText, syncText } from '../ui/textSync';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { GAME_WEAPON_TEXTURE_KEYS } from '../systems/WeaponAssetManager';
import { MEDICINE_TEXTURE_KEYS, PROP_TEXTURE_KEYS } from '../systems/EnvironmentAssetManager';
import { ENHANCEMENTS } from '../config/enhancements';
import { MAX_WEAPON_LOADOUT_SIZE } from '../config/loadout';
import { getCampaignSlotLimit } from '../config/campaignProgression';
import type { HudSidebarTier } from '../ui/displayLayout';
import { getCharacterDef } from '../config/characters';
import {
  MEDICINES,
  MEDICINE_IDS,
  type MedicineId,
} from '../config/medicine';

interface KillStreakMilestonePayload {
  label: string;
  count: number;
  color: number;
}

interface WaveAnnouncementPayload {
  title: string;
  subtitle: string;
  accent: number;
}

interface PickupToastPayload {
  title: string;
  accent: number;
}

function toHexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/**
 * 暂停/恢复一个「可能已经播完」的补间引用，返回仍然有效的引用（失效则返回 null）。
 *
 * Phaser 播完补间后会把它移出 TweenManager，此时 `pause()` / `resume()` 会在内部
 * 派发回调时读到 null 并抛 TypeError。缓存补间引用的字段必须先做存活判定再操作，
 * 判定口径与 `getTweenRemaining` 保持一致：播完的补间既不 playing 也不 paused。
 */
function setTweenPaused(
  tween: Phaser.Tweens.Tween | null,
  paused: boolean,
): Phaser.Tweens.Tween | null {
  if (!tween) return null;
  if (!tween.isPlaying() && !tween.isPaused()) return null;
  if (paused) {
    tween.pause();
  } else {
    tween.resume();
  }
  return tween;
}

interface HudLayoutSnapshot {
  announcement: WaveAnnouncementPayload | null;
  announcementRemaining: number;
  combatAlert: CombatAlert | null;
  combatAlertRemaining: number;
  pickupToast: PickupToastPayload | null;
  pickupToastRemaining: number;
  killStreak: number;
  milestone: KillStreakMilestonePayload | null;
  milestoneRemaining: number;
  arsenalPinned: boolean;
  arsenalRemaining: number | null;
  controlHintRemaining: number | null;
  weaponUsability: Array<[WeaponId, boolean]>;
}

const SIDE_PANEL_MAX_WIDTH = 220;
/**
 * 压缩档内容面板下界。侧栏最小 120px、减去 6px 内缩即 114px，
 * 因此这个下界正常情况下总会被满足，只作为异常侧栏宽度的防御值。
 */
const COMPACT_SIDE_PANEL_MIN_WIDTH = 114;
const COMPACT_SIDE_PANEL_MAX_WIDTH = 156;
/** 军械面板内缩，取消微型形态后各档一致。 */
const ARSENAL_PANEL_PADDING = 8;
/**
 * 右侧栏道具区高度：标题行 24 + 单槽 44 + 上下内边距 16。
 * 道具区已从左侧栏移到右侧栏——它与药品同属「可数、会消耗、需盯数量」的资源，
 * 与右侧栏原有的进度/波次/分数同族；左侧栏只保留生命、弹药、武器这类连续状态量。
 */
const RIGHT_ITEM_PANEL_HEIGHT = 84;
/** 道具区标题行高度。与药品区取同一值，保证两区视觉节奏一致。 */
const RIGHT_ITEM_HEADING_HEIGHT = 24;
const RIGHT_MEDICINE_PANEL_HEIGHT = 180;
const MEDICINE_SLOT_HEIGHT = 44;
const MEDICINE_SLOT_GAP = 4;
/**
 * 药品槽图标边长。三张源图都是 32×32 画布，按原生尺寸显示即整数倍缩放
 * （ART_BIBLE §2），也是 44px 槽内不压住上下描边的最大值。
 */
const MEDICINE_ICON_SIZE = 32;
/** 药品槽文本列起点：让出图标宽度与 4px 间隔。 */
const MEDICINE_TEXT_LEFT = MEDICINE_ICON_SIZE + 4;
/** 药品槽键位角标列宽。名称起点与名称可用宽度都依赖它，抽成常量避免两处各写字面量后走偏。 */
const MEDICINE_KEY_COLUMN_WIDTH = 24;
/** 右侧栏 Boss 槽固定高度：无 Boss 时保留留白，不让下方区块上移。 */
const RIGHT_BOSS_SLOT_HEIGHT = 108;
const ARSENAL_SLOT_GAP = 4;
/**
 * 主动技能槽高度。
 *
 * 放在左侧栏军械带**下方**而不是右侧栏：左侧栏承载「角色自身的连续状态量」
 *（生命、当前武器、弹药、军械带），技能属于同一族；右侧栏是「可数的消耗资源」
 *（道具、药品）与战局进度，技能既不可数也不会被消耗掉。
 *
 * 高度 62：两行文本（名称行 + 状态行）加一条 4px 冷却条，再留上下内边距。
 * 最宽档军械带结束于 y≈577，其下还有约 143px，因此这一槽不会把内容顶出画面。
 */
const SKILL_PANEL_HEIGHT = 62;
const ARSENAL_DISPLAY_MS = 1800;
const CONTROL_HINT_DISPLAY_MS = 3200;

interface ArsenalSlotRefs {
  container: Phaser.GameObjects.Container;
  box: Phaser.GameObjects.Rectangle;
  image: Phaser.GameObjects.Image;
  index: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  ammo: Phaser.GameObjects.Text;
  reloadBg: Phaser.GameObjects.Rectangle;
  reloadFill: Phaser.GameObjects.Rectangle;
}

interface SkillSlotRefs {
  container: Phaser.GameObjects.Container;
  box: Phaser.GameObjects.Rectangle;
  /** 冷却条底槽与填充。填充宽度按冷却进度推进，满宽即就绪。 */
  cooldownBg: Phaser.GameObjects.Rectangle;
  cooldownFill: Phaser.GameObjects.Rectangle;
  key: Phaser.GameObjects.Text;
  name: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text;
}

interface MedicineSlotRefs {
  container: Phaser.GameObjects.Container;
  box: Phaser.GameObjects.Rectangle;
  progressFill: Phaser.GameObjects.Rectangle;
  key: Phaser.GameObjects.Text;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  count: Phaser.GameObjects.Text;
}

const MEDICINE_ACTIONS = {
  bandage: 'useBandage',
  medkit: 'useMedkit',
  energy_drink: 'useEnergyDrink',
} satisfies Record<MedicineId, GameAction>;

const LEFT_PANEL_TOP = 18;
const COMBAT_ALERT_WIDTH = 440;
const COMBAT_ALERT_LEFT = GAME_WIDTH / 2 - COMBAT_ALERT_WIDTH / 2;
const COMBAT_ALERT_CENTER_X = COMBAT_ALERT_LEFT + COMBAT_ALERT_WIDTH / 2;

const RIGHT_PANEL_TOP = 18;

let USE_SIDE_HUD = false;
let USE_FULL_SIDE_HUD = false;
let USE_NARROW_SIDE_HUD = false;
let SIDE_PANEL_WIDTH = 0;
let ARSENAL_COLUMNS = 4;
let ARSENAL_SLOT_HEIGHT = 40;
let ARSENAL_IMAGE_MAX_WIDTH = 32;
let ARSENAL_IMAGE_MAX_HEIGHT = 20;
let ARSENAL_IMAGE_CENTER_X = 27;
let ARSENAL_TEXT_LEFT = 45;
let ARSENAL_HEADING_HEIGHT = 24;
let LEFT_PANEL_LEFT = 20;
let LEFT_PANEL_WIDTH = 400;
let LEFT_PANEL_HEIGHT = 104;
let LEFT_PANEL_PADDING_X = 14;
let LEFT_PANEL_TEXT_LEFT = 34;
let LEFT_COLUMN_MAX_WIDTH = 238;
let ITEM_COLUMN_LEFT = 350;
let ITEM_COLUMN_MAX_WIDTH = 56;
let AMMO_BAR_WIDTH = 232;
let HEALTH_BAR_WIDTH = 120;
let ARSENAL_SLOT_WIDTH = 93;
let ARSENAL_SLOT_TEXT_WIDTH = 42;
let SIDE_ARSENAL_PANEL_HEIGHT = 0;
let RIGHT_PANEL_RIGHT = GAME_WIDTH - 20;
let RIGHT_PANEL_WIDTH = 330;
let RIGHT_PANEL_HEIGHT = 64;
let RIGHT_PANEL_PADDING_X = 14;
let RIGHT_PANEL_TEXT_RIGHT = RIGHT_PANEL_RIGHT - RIGHT_PANEL_PADDING_X;
let RIGHT_PANEL_TEXT_LEFT = RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH + RIGHT_PANEL_PADDING_X;
let RIGHT_PANEL_TEXT_MAX_WIDTH = RIGHT_PANEL_WIDTH - RIGHT_PANEL_PADDING_X * 2;
let BOSS_HEALTH_WIDTH = 320;
let LEVEL_PROGRESS_WIDTH = RIGHT_PANEL_TEXT_MAX_WIDTH;
let LEVEL_PROGRESS_Y = RIGHT_PANEL_TOP + 103;
let RIGHT_SUMMARY_TOP = 0;
let RIGHT_SUMMARY_HEIGHT = 0;
let RIGHT_MEDICINE_PANEL_TOP = 0;
let RIGHT_ITEM_PANEL_TOP = 0;
/**
 * 技能槽落点。
 *
 * 侧栏档接在军械带下方（同属左侧栏的角色状态族）；无侧栏档放到左面板右侧的空白区，
 * 因为那一档军械带是临时浮出的，接在它下面会跟着一起消失——而技能冷却必须常驻可见，
 * 它是玩家规划下一次爆发的唯一依据。
 */
let SKILL_PANEL_LEFT = 0;
let SKILL_PANEL_TOP = 0;
let SKILL_PANEL_WIDTH = 0;

/**
 * 药品名称可用宽度。随侧栏档位变化，因此每次读取 `RIGHT_PANEL_TEXT_MAX_WIDTH` 现算：
 * 让出文本列起点、键位角标列宽与数量列右侧的 2px 余量。
 * 压缩档 90px 内容宽下得 28px，两字名称按 13px 正好放下，不触发 `fitTextWidth` 缩字号。
 */
function resolveMedicineNameMaxWidth(): number {
  return Math.max(
    20,
    RIGHT_PANEL_TEXT_MAX_WIDTH - MEDICINE_TEXT_LEFT - MEDICINE_KEY_COLUMN_WIDTH - 2,
  );
}

function resolveSidePanelWidth(tier: HudSidebarTier, sidebarWidth: number): number {
  if (tier === 'full') return SIDE_PANEL_MAX_WIDTH;
  if (tier === 'compact') {
    return Phaser.Math.Clamp(
      sidebarWidth - 6,
      COMPACT_SIDE_PANEL_MIN_WIDTH,
      COMPACT_SIDE_PANEL_MAX_WIDTH,
    );
  }
  return 0;
}

/**
 * 重算全部布局常量。
 *
 * `USE_SIDE_HUD` 为 false 的战场内 HUD 形态（`displayLayout` 的 `'fallback'` 档）在
 * `MIN_FIXED_SIDEBAR_WIDTH` 生效后已不可达——`sidebarWidth` 恒 >= 压缩档下界。
 * 本函数与 `createPanels()` 等处的 `USE_SIDE_HUD ? ... : ...` 分支因此都只会走前一支。
 * 保留原因：这些分支散布在二十余处布局常量里，删除属独立重构，需另开执行文档。
 * 在此之前不要顺手清理——它仍是侧栏宽度出现异常值时的唯一兜底形态。
 */
function refreshHudLayoutConstants(): void {
  USE_SIDE_HUD = DISPLAY_HAS_HUD_SIDEBARS;
  USE_FULL_SIDE_HUD = DISPLAY_HUD_SIDEBAR_TIER === 'full';
  SIDE_PANEL_WIDTH = resolveSidePanelWidth(DISPLAY_HUD_SIDEBAR_TIER, DISPLAY_SIDEBAR_WIDTH);
  // 固定侧栏 120px 经 resolveSidePanelWidth() 得面板 114px，必然落在窄压缩形态。
  // 曾计划把边界降到 130 以换取宽形态的大图标，但 114px 面板下宽形态的弹药文本区只剩 34px
  // （窄形态有 42px），反而更挤，因此维持 140 不变。
  USE_NARROW_SIDE_HUD = USE_SIDE_HUD && !USE_FULL_SIDE_HUD && SIDE_PANEL_WIDTH < 140;

  ARSENAL_COLUMNS = USE_SIDE_HUD ? 1 : 4;
  ARSENAL_SLOT_HEIGHT = USE_FULL_SIDE_HUD ? 56 : USE_SIDE_HUD ? 44 : 40;
  ARSENAL_IMAGE_MAX_WIDTH = USE_FULL_SIDE_HUD ? 52 : USE_NARROW_SIDE_HUD ? 32 : USE_SIDE_HUD ? 40 : 32;
  ARSENAL_IMAGE_MAX_HEIGHT = USE_FULL_SIDE_HUD ? 30 : USE_NARROW_SIDE_HUD ? 20 : USE_SIDE_HUD ? 24 : 20;
  ARSENAL_IMAGE_CENTER_X = USE_FULL_SIDE_HUD ? 38 : USE_NARROW_SIDE_HUD ? 25 : USE_SIDE_HUD ? 32 : 27;
  ARSENAL_TEXT_LEFT = USE_FULL_SIDE_HUD ? 72 : USE_NARROW_SIDE_HUD ? 50 : USE_SIDE_HUD ? 58 : 45;
  ARSENAL_HEADING_HEIGHT = USE_SIDE_HUD ? 24 : 0;

  LEFT_PANEL_LEFT = USE_SIDE_HUD
    ? -DISPLAY_SIDEBAR_WIDTH / 2 - SIDE_PANEL_WIDTH / 2
    : 20;
  LEFT_PANEL_WIDTH = USE_SIDE_HUD ? SIDE_PANEL_WIDTH : 400;
  LEFT_PANEL_HEIGHT = USE_SIDE_HUD ? 155 : 104;
  LEFT_PANEL_PADDING_X = USE_SIDE_HUD ? 12 : 14;
  LEFT_PANEL_TEXT_LEFT = LEFT_PANEL_LEFT + LEFT_PANEL_PADDING_X;
  LEFT_COLUMN_MAX_WIDTH = USE_SIDE_HUD ? LEFT_PANEL_WIDTH - LEFT_PANEL_PADDING_X * 2 : 238;
  AMMO_BAR_WIDTH = USE_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : 232;
  HEALTH_BAR_WIDTH = USE_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : 120;
  ARSENAL_SLOT_WIDTH = USE_SIDE_HUD ? LEFT_PANEL_WIDTH - 16 : 93;
  ARSENAL_SLOT_TEXT_WIDTH = ARSENAL_SLOT_WIDTH - ARSENAL_TEXT_LEFT - 6;
  SIDE_ARSENAL_PANEL_HEIGHT = MAX_WEAPON_LOADOUT_SIZE * ARSENAL_SLOT_HEIGHT
    + (MAX_WEAPON_LOADOUT_SIZE - 1) * ARSENAL_SLOT_GAP
    + ARSENAL_PANEL_PADDING * 2
    + ARSENAL_HEADING_HEIGHT;

  RIGHT_PANEL_RIGHT = USE_SIDE_HUD
    ? GAME_WIDTH + DISPLAY_SIDEBAR_WIDTH / 2 + SIDE_PANEL_WIDTH / 2
    : GAME_WIDTH - 20;
  RIGHT_PANEL_WIDTH = USE_SIDE_HUD ? SIDE_PANEL_WIDTH : 330;
  RIGHT_PANEL_HEIGHT = USE_FULL_SIDE_HUD ? 142 : USE_SIDE_HUD ? 128 : 64;
  RIGHT_PANEL_PADDING_X = USE_SIDE_HUD ? 12 : 14;
  RIGHT_PANEL_TEXT_RIGHT = RIGHT_PANEL_RIGHT - RIGHT_PANEL_PADDING_X;
  RIGHT_PANEL_TEXT_LEFT = RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH + RIGHT_PANEL_PADDING_X;
  RIGHT_PANEL_TEXT_MAX_WIDTH = RIGHT_PANEL_WIDTH - RIGHT_PANEL_PADDING_X * 2;
  BOSS_HEALTH_WIDTH = USE_SIDE_HUD ? RIGHT_PANEL_WIDTH - 28 : 320;
  LEVEL_PROGRESS_WIDTH = RIGHT_PANEL_TEXT_MAX_WIDTH;
  LEVEL_PROGRESS_Y = RIGHT_PANEL_TOP + (USE_FULL_SIDE_HUD ? 111 : 103);
  RIGHT_SUMMARY_TOP = RIGHT_PANEL_TOP + RIGHT_PANEL_HEIGHT + RIGHT_BOSS_SLOT_HEIGHT;
  RIGHT_SUMMARY_HEIGHT = USE_FULL_SIDE_HUD ? 90 : USE_SIDE_HUD ? 52 : 0;
  RIGHT_MEDICINE_PANEL_TOP = RIGHT_SUMMARY_TOP + RIGHT_SUMMARY_HEIGHT + 8;
  RIGHT_ITEM_PANEL_TOP = RIGHT_MEDICINE_PANEL_TOP + RIGHT_MEDICINE_PANEL_HEIGHT + 8;
  SKILL_PANEL_LEFT = USE_SIDE_HUD ? LEFT_PANEL_LEFT : LEFT_PANEL_LEFT + LEFT_PANEL_WIDTH + 10;
  SKILL_PANEL_WIDTH = USE_SIDE_HUD ? LEFT_PANEL_WIDTH : 168;
  SKILL_PANEL_TOP = USE_SIDE_HUD
    ? LEFT_PANEL_TOP + LEFT_PANEL_HEIGHT + 8 + SIDE_ARSENAL_PANEL_HEIGHT + 8
    : LEFT_PANEL_TOP;
  // 道具槽内容起点：让出 20px 键位角标与 24px 图标，名称与数量排在其右。
  ITEM_COLUMN_LEFT = USE_SIDE_HUD ? RIGHT_PANEL_TEXT_LEFT + 48 : LEFT_PANEL_LEFT + 330;
  ITEM_COLUMN_MAX_WIDTH = USE_SIDE_HUD
    ? RIGHT_PANEL_TEXT_RIGHT - ITEM_COLUMN_LEFT
    : LEFT_PANEL_LEFT + LEFT_PANEL_WIDTH - LEFT_PANEL_PADDING_X - ITEM_COLUMN_LEFT;
}

refreshHudLayoutConstants();

const COMBAT_ALERT_STYLES: Record<CombatAlertTone, {
  background: number;
  accent: number;
  title: string;
  subtitle: string;
}> = {
  status: { background: 0x10251f, accent: 0x65c694, title: '#dfffea', subtitle: '#a7d8bb' },
  warning: { background: 0x2b220f, accent: 0xfbc02d, title: '#fff0bd', subtitle: '#d6c382' },
  danger: { background: 0x2b1110, accent: 0xef654d, title: '#ffe1d8', subtitle: '#e9a79a' },
};

/** 暂停菜单的一项。`paint` 由 hover 和「重新打开时复位」共用，避免残留高亮态。 */
interface PauseMenuItem {
  objects: Phaser.GameObjects.GameObject[];
  label: Phaser.GameObjects.Text;
  paint: (hovered: boolean) => void;
}

const HUD_STATE_EVENTS = [
  EVENTS.characterChanged,
  EVENTS.healthChanged,
  EVENTS.ammoChanged,
  EVENTS.itemChanged,
  EVENTS.medicineChanged,
  EVENTS.characterSkillChanged,
  EVENTS.scoreChanged,
  EVENTS.waveChanged,
  EVENTS.endlessOverdriveChanged,
] as const;

export class HUDScene extends Phaser.Scene {
  private gameScene!: GameScene;
  private leftHudRoot!: Phaser.GameObjects.Container;
  private rightHudRoot!: Phaser.GameObjects.Container;
  private leftSidebarBackdrop!: Phaser.GameObjects.Rectangle;
  private rightSidebarBackdrop!: Phaser.GameObjects.Rectangle;
  private leftSidebarEdge!: Phaser.GameObjects.Rectangle;
  private rightSidebarEdge!: Phaser.GameObjects.Rectangle;
  private currentHudTier: HudSidebarTier = DISPLAY_HUD_SIDEBAR_TIER;
  private currentHudSidebarWidth = DISPLAY_SIDEBAR_WIDTH;
  private currentHudPanelWidth = SIDE_PANEL_WIDTH;
  private unsubscribeHudLayout: (() => void) | null = null;
  private layoutDirtyWhileSleeping = false;
  private pendingLayoutSnapshot: HudLayoutSnapshot | null = null;
  private pendingLayoutGameState: object | null = null;

  private leftPanel!: Phaser.GameObjects.Rectangle;
  private weaponText!: Phaser.GameObjects.Text;
  private ammoText!: Phaser.GameObjects.Text;
  private ammoDetailText!: Phaser.GameObjects.Text;
  private ammoProgressFill!: Phaser.GameObjects.Rectangle;
  private healthText!: Phaser.GameObjects.Text;
  private characterText!: Phaser.GameObjects.Text;
  private healthFill!: Phaser.GameObjects.Rectangle;
  private healthPulseFill!: Phaser.GameObjects.Rectangle;
  private itemIcon!: Phaser.GameObjects.Image;
  private itemText!: Phaser.GameObjects.Text;
  private itemDetailText!: Phaser.GameObjects.Text;
  private itemUseKeyText!: Phaser.GameObjects.Text;
  private itemSwitchHintText!: Phaser.GameObjects.Text;
  private arsenalPanel!: Phaser.GameObjects.Rectangle;
  private arsenalTitleText!: Phaser.GameObjects.Text;
  private arsenalContainer!: Phaser.GameObjects.Container;
  private arsenalHideCall: Phaser.Time.TimerEvent | null = null;
  private readonly arsenalSlots: ArsenalSlotRefs[] = [];
  private readonly medicineSlots = new Map<MedicineId, MedicineSlotRefs>();
  private skillSlot: SkillSlotRefs | null = null;
  private readonly previousWeaponUsability = new Map<WeaponId, boolean>();
  private rightPanel!: Phaser.GameObjects.Rectangle;
  private levelText!: Phaser.GameObjects.Text;
  private modeText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private enhancementText!: Phaser.GameObjects.Text;
  private levelProgressBg!: Phaser.GameObjects.Rectangle;
  private levelProgressFill!: Phaser.GameObjects.Rectangle;
  private levelProgressTicks!: Phaser.GameObjects.Graphics;
  private levelProgressLabels!: Phaser.GameObjects.Container;
  private levelProgressLabelSignature = '';
  private bossWaveMarkerText!: Phaser.GameObjects.Text;
  private bossPanel!: Phaser.GameObjects.Container;
  private bossNameText!: Phaser.GameObjects.Text;
  private bossHealthFill!: Phaser.GameObjects.Rectangle;
  private bossRecoveryText!: Phaser.GameObjects.Text;

  private announcementContainer!: Phaser.GameObjects.Container;
  private announcementBg!: Phaser.GameObjects.Rectangle;
  private announcementTitle!: Phaser.GameObjects.Text;
  private announcementSubtitle!: Phaser.GameObjects.Text;
  private announcementTween: Phaser.Tweens.Tween | null = null;
  private activeAnnouncement: WaveAnnouncementPayload | null = null;

  private combatAlertContainer!: Phaser.GameObjects.Container;
  private combatAlertBg!: Phaser.GameObjects.Rectangle;
  private combatAlertTitle!: Phaser.GameObjects.Text;
  private combatAlertSubtitle!: Phaser.GameObjects.Text;
  private combatAlertTween: Phaser.Tweens.Tween | null = null;
  private activeCombatAlert: CombatAlert | null = null;

  private pickupToastContainer!: Phaser.GameObjects.Container;
  private pickupToastBg!: Phaser.GameObjects.Rectangle;
  private pickupToastText!: Phaser.GameObjects.Text;
  private pickupToastTween: Phaser.Tweens.Tween | null = null;
  private activePickupToast: PickupToastPayload | null = null;

  private killStreakText!: Phaser.GameObjects.Text;
  private killStreakLabel!: Phaser.GameObjects.Text;
  private killStreakTween: Phaser.Tweens.Tween | null = null;
  private milestoneText!: Phaser.GameObjects.Text;
  private milestoneTween: Phaser.Tweens.Tween | null = null;
  private activeMilestone: KillStreakMilestonePayload | null = null;
  private currentKillStreak = 0;

  private pauseOverlay!: Phaser.GameObjects.Container;
  private readonly pauseMenuItems: PauseMenuItem[] = [];
  private pauseAudioText!: Phaser.GameObjects.Text;
  /** 无尽模式章间检查点面板（继续下一章 / 主动结算撤离）。 */
  private endlessCheckpointOverlay!: Phaser.GameObjects.Container;
  private readonly endlessCheckpointItems: PauseMenuItem[] = [];
  private endlessCheckpointTitle!: Phaser.GameObjects.Text;
  private endlessCheckpointSummary!: Phaser.GameObjects.Text;
  private controlHintText!: Phaser.GameObjects.Text;
  private controlHintHideCall: Phaser.Time.TimerEvent | null = null;
  private dangerEdges: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super(SCENES.hud);
  }

  create(): void {
    refreshHudLayoutConstants();
    this.currentHudTier = DISPLAY_HUD_SIDEBAR_TIER;
    this.currentHudSidebarWidth = DISPLAY_SIDEBAR_WIDTH;
    this.currentHudPanelWidth = SIDE_PANEL_WIDTH;
    this.layoutDirtyWhileSleeping = false;
    const pendingLayoutSnapshot = this.pendingLayoutSnapshot;
    const pendingLayoutGameState = this.pendingLayoutGameState;
    this.pendingLayoutSnapshot = null;
    this.pendingLayoutGameState = null;
    this.activeAnnouncement = null;
    this.announcementTween = null;
    this.activeCombatAlert = null;
    this.combatAlertTween = null;
    this.activePickupToast = null;
    this.pickupToastTween = null;
    this.activeMilestone = null;
    this.milestoneTween = null;
    this.killStreakTween = null;
    this.currentKillStreak = 0;
    this.medicineSlots.clear();
    // 场景走 sleep/wake 复用实例，重建 UI 前必须丢掉上一局的引用，
    // 否则 refresh 会操作已被 destroy 的对象（与 medicineSlots 同一个理由）。
    this.skillSlot = null;
    configureHighResolutionScene(this, { includeSidebars: true });
    this.gameScene = this.scene.get(SCENES.game) as GameScene;
    const layoutSnapshot = pendingLayoutGameState === this.gameScene.getState()
      ? pendingLayoutSnapshot
      : null;

    this.createPanels();
    this.createMedicinePanel();
    this.createSkillSlot();
    this.createArsenal();
    this.createBossPanel();
    this.createAnnouncement();
    this.createCombatAlert();
    this.createPickupToast();
    this.createKillStreak();
    this.createPauseOverlay();
    this.createEndlessCheckpointOverlay();
    this.createDangerOverlay();
    this.createHudRoots();

    for (const eventName of HUD_STATE_EVENTS) {
      this.gameScene.events.on(eventName, this.refresh, this);
    }
    this.gameScene.events.on(EVENTS.weaponChanged, this.handleWeaponChanged, this);
    this.gameScene.events.on(EVENTS.waveAnnounced, this.showWaveAnnouncement, this);
    this.gameScene.events.on(EVENTS.combatAlert, this.showCombatAlert, this);
    this.gameScene.events.on(EVENTS.pickupCollected, this.showPickupToast, this);
    this.gameScene.events.on(EVENTS.pauseChanged, this.syncPauseOverlay, this);
    this.gameScene.events.on(EVENTS.killStreakChanged, this.showKillStreak, this);
    this.gameScene.events.on(EVENTS.killStreakMilestone, this.showKillStreakMilestone, this);

    // 暂停菜单与无尽章间检查点的快捷键。场景自身的 keyboard 插件会在 shutdown 时清掉监听。
    this.input.keyboard?.on('keydown-ONE', this.handlePrimaryOverlayAction, this);
    this.input.keyboard?.on('keydown-TWO', this.handleSecondaryOverlayAction, this);
    this.input.keyboard?.on('keydown-ENTER', this.continueEndlessChapter, this);
    this.input.keyboard?.on('keydown-M', this.toggleAudio, this);

    this.unsubscribeHudLayout = subscribeDisplayLayout(this.handleDisplayLayoutChanged.bind(this));
    this.events.on(Phaser.Scenes.Events.WAKE, this.handleHudWake, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
    if (layoutSnapshot) {
      this.previousWeaponUsability.clear();
      for (const [weaponId, usable] of layoutSnapshot.weaponUsability) {
        this.previousWeaponUsability.set(weaponId, usable);
      }
    }
    this.refresh();
    this.syncPauseOverlay(this.gameScene.getPauseReason());
    if (layoutSnapshot) {
      this.restoreHudLayoutSnapshot(layoutSnapshot);
    } else {
      this.showArsenal();
      this.showControlHint();
    }
    if (this.gameScene.getPauseReason() === 'cardSelection' && this.scene.isActive(SCENES.cardSelection)) {
      this.scene.bringToTop(SCENES.cardSelection);
    }
    const latestLayout = getRuntimeDisplayLayout();
    if (latestLayout.hudSidebarTier !== this.currentHudTier
      || latestLayout.sidebarWidth !== this.currentHudSidebarWidth
      || resolveSidePanelWidth(latestLayout.hudSidebarTier, latestLayout.sidebarWidth) !== this.currentHudPanelWidth) {
      this.handleDisplayLayoutChanged(latestLayout);
    }
  }

  private refreshFrenzyPresentation(): void {
    const run = this.gameScene.getState().frenzy;
    if (!run) return;
    const remaining = FRENZY_DURATION_MS - run.elapsedMs;
    const cores = Object.values(run.targets).filter((status) => status === 'collected').length;
    syncFittedText(
      this.modeText,
      `狂潮 ${formatFrenzyTime(remaining)}`,
      USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : 142,
      remaining <= 30_000 ? '#ff825c' : '#fbc02d',
    );
    syncFittedText(
      this.waveText,
      run.phase === 'boss' || run.phase === 'won' ? '最终目标 · 斩杀首领' : `核心 ${cores}/3 · 猎杀并拾取`,
      RIGHT_PANEL_TEXT_MAX_WIDTH,
    );
    const rewards: string[] = [];
    const compact = USE_SIDE_HUD && !USE_FULL_SIDE_HUD;
    if (run.ammoUntilMs > run.elapsedMs) rewards.push(`${compact ? '弹' : '弹匣免耗 '}${Math.ceil((run.ammoUntilMs - run.elapsedMs) / 1000)}s`);
    if (run.breachUntilMs > run.elapsedMs) rewards.push(`${compact ? '伤' : '火力 ×1.5 · '}${Math.ceil((run.breachUntilMs - run.elapsedMs) / 1000)}s`);
    this.enhancementText
      .setVisible(true)
      .setPosition(RIGHT_PANEL_TEXT_LEFT, USE_SIDE_HUD ? RIGHT_SUMMARY_TOP + 32 : RIGHT_PANEL_TOP + RIGHT_PANEL_HEIGHT + 8);
    syncFittedText(
      this.enhancementText,
      rewards.length ? rewards.join(compact ? '  ' : '\n') : '猎杀 · 掠夺 · 斩首',
      RIGHT_PANEL_TEXT_MAX_WIDTH,
    );
  }

  /**
   * 通道模式读数:存活计时、当前阶段、构筑成长(弹道/火力/队友)。
   * 与狂潮同一块 HUD 区域,互斥(只有对应模式会返回非 null)。
   */
  private refreshCorridorPresentation(): void {
    const status = this.gameScene.getCorridorStatus();
    if (!status) return;
    syncFittedText(
      this.modeText,
      `通道 ${formatCorridorTime(status.elapsedMs)}`,
      USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : 142,
      '#8fe8ff',
    );
    syncFittedText(
      this.waveText,
      `${status.weaponCount < 6 ? `军械 ${status.weaponCount}/6` : `强化 ${status.enhancementCount}`}\n${status.clearing ? '清场' : '尸潮'} ${status.enemies} · 精英 ${status.elitesAlive}`,
      RIGHT_PANEL_TEXT_MAX_WIDTH,
    );
    const compact = USE_SIDE_HUD && !USE_FULL_SIDE_HUD;
    const parts = [
      `${compact ? '友' : '队友 '}${status.allies}/${status.maxAllies}`,
      `${compact ? '首领' : '首领击破 '}${status.bossesDefeated}/${status.bossGoal}`,
    ];
    this.enhancementText
      .setVisible(true)
      .setPosition(RIGHT_PANEL_TEXT_LEFT, USE_SIDE_HUD ? RIGHT_SUMMARY_TOP + 32 : RIGHT_PANEL_TOP + RIGHT_PANEL_HEIGHT + 8);
    syncFittedText(this.enhancementText, parts.join(compact ? '  ' : ' · '), RIGHT_PANEL_TEXT_MAX_WIDTH);
  }

  update(time: number): void {
    this.refreshFrenzyPresentation();
    this.refreshCorridorPresentation();
    const state = this.gameScene.getState();
    const ratio = state.player.maxHealth > 0 ? state.player.health / state.player.maxHealth : 0;
    const danger = Phaser.Math.Clamp((0.42 - ratio) / 0.42, 0, 1);
    const pulse = (Math.sin(time / 130) + 1) * 0.5;
    const alpha = danger * (0.08 + pulse * 0.18);

    for (const edge of this.dangerEdges) {
      edge.setAlpha(alpha);
    }
    if (this.gameScene.getPauseReason() === null) {
      this.refreshAmmoPresentation();
      this.refreshArsenal(false);
    }
    this.refreshMedicinePresentation(time);
    // 每帧刷而不是只听事件：冷却与窗口是连续量，事件只在开始/结束两端触发，
    // 中间的读秒和进度条必须靠每帧推进（与药品读条同一处理）。
    this.refreshSkillPresentation();
    this.refreshBossStatus();
    this.refreshKillStreakPresentation(false);
  }

  private createHudRoots(): void {
    this.leftHudRoot = this.add.container(0, 0);
    this.rightHudRoot = this.add.container(0, 0);
    if (!USE_SIDE_HUD) return;

    const leftObjects: Phaser.GameObjects.GameObject[] = [];
    const rightObjects: Phaser.GameObjects.GameObject[] = [];
    for (const gameObject of [...this.children.list]) {
      if (gameObject === this.leftHudRoot || gameObject === this.rightHudRoot) continue;
      if (gameObject === this.leftSidebarBackdrop
        || gameObject === this.rightSidebarBackdrop
        || gameObject === this.leftSidebarEdge
        || gameObject === this.rightSidebarEdge) continue;
      if (gameObject === this.arsenalContainer) {
        leftObjects.push(gameObject);
        continue;
      }
      if (gameObject === this.bossPanel
        || gameObject === this.levelProgressTicks
        || gameObject === this.levelProgressLabels) {
        rightObjects.push(gameObject);
        continue;
      }
      if (!('x' in gameObject) || typeof gameObject.x !== 'number') continue;
      if (gameObject.x < 0) leftObjects.push(gameObject);
      if (gameObject.x > GAME_WIDTH) rightObjects.push(gameObject);
    }
    this.leftHudRoot.add(leftObjects);
    this.rightHudRoot.add(rightObjects);
  }

  private handleDisplayLayoutChanged(
    layout: Readonly<RuntimeDisplayLayout>,
  ): void {
    const nextPanelWidth = resolveSidePanelWidth(layout.hudSidebarTier, layout.sidebarWidth);
    if (layout.hudSidebarTier === this.currentHudTier && nextPanelWidth === this.currentHudPanelWidth) {
      if (layout.hasHudSidebars) {
        const sidebarDelta = (layout.sidebarWidth - this.currentHudSidebarWidth) / 2;
        this.leftHudRoot.x -= sidebarDelta;
        this.rightHudRoot.x += sidebarDelta;
        this.layoutSidebarBackdrops(layout.sidebarWidth);
      }
      this.currentHudSidebarWidth = layout.sidebarWidth;
      this.layoutDirtyWhileSleeping = false;
      return;
    }

    if (this.sys.isSleeping()) {
      this.layoutDirtyWhileSleeping = true;
      return;
    }
    this.restartForDisplayLayout();
  }

  private handleHudWake(): void {
    if (!this.layoutDirtyWhileSleeping) return;
    this.layoutDirtyWhileSleeping = false;
    this.restartForDisplayLayout();
  }

  private restartForDisplayLayout(): void {
    this.pendingLayoutSnapshot = this.captureHudLayoutSnapshot();
    this.pendingLayoutGameState = this.gameScene.getState();
    refreshHudLayoutConstants();
    this.currentHudTier = DISPLAY_HUD_SIDEBAR_TIER;
    this.currentHudSidebarWidth = DISPLAY_SIDEBAR_WIDTH;
    this.currentHudPanelWidth = SIDE_PANEL_WIDTH;
    this.scene.restart();
  }

  private captureHudLayoutSnapshot(): HudLayoutSnapshot {
    return {
      announcement: this.activeAnnouncement ? { ...this.activeAnnouncement } : null,
      announcementRemaining: this.getTweenRemaining(this.announcementTween),
      combatAlert: this.activeCombatAlert ? { ...this.activeCombatAlert } : null,
      combatAlertRemaining: this.getTweenRemaining(this.combatAlertTween),
      pickupToast: this.activePickupToast ? { ...this.activePickupToast } : null,
      pickupToastRemaining: this.getTweenRemaining(this.pickupToastTween),
      killStreak: this.currentKillStreak,
      milestone: this.activeMilestone ? { ...this.activeMilestone } : null,
      milestoneRemaining: this.getTweenRemaining(this.milestoneTween),
      arsenalPinned: USE_SIDE_HUD && this.arsenalContainer.visible,
      arsenalRemaining: this.arsenalContainer.visible && !USE_SIDE_HUD
        ? this.arsenalHideCall?.getRemaining() ?? ARSENAL_DISPLAY_MS
        : null,
      controlHintRemaining: this.controlHintText.visible
        ? this.controlHintHideCall?.getRemaining() ?? CONTROL_HINT_DISPLAY_MS
        : null,
      weaponUsability: [...this.previousWeaponUsability.entries()],
    };
  }

  private restoreHudLayoutSnapshot(snapshot: HudLayoutSnapshot): void {
    if (snapshot.announcement && snapshot.announcementRemaining > 0) {
      this.showWaveAnnouncement(snapshot.announcement, snapshot.announcementRemaining);
    }
    if (snapshot.combatAlert && snapshot.combatAlertRemaining > 0) {
      this.showCombatAlert({ ...snapshot.combatAlert, duration: snapshot.combatAlertRemaining });
    }
    if (snapshot.pickupToast && snapshot.pickupToastRemaining > 0) {
      this.showPickupToast(snapshot.pickupToast, snapshot.pickupToastRemaining);
    }
    this.showKillStreak(snapshot.killStreak);
    if (snapshot.milestone && snapshot.milestoneRemaining > 0) {
      this.showKillStreakMilestone(snapshot.milestone, snapshot.milestoneRemaining);
    }

    if (USE_SIDE_HUD) {
      this.showArsenal();
    } else if (snapshot.arsenalPinned) {
      this.showArsenal();
    } else if (snapshot.arsenalRemaining !== null) {
      this.showArsenal(snapshot.arsenalRemaining);
    }
    if (snapshot.controlHintRemaining !== null && snapshot.controlHintRemaining > 0) {
      this.showControlHint(snapshot.controlHintRemaining);
    }
  }

  private getTweenRemaining(tween: Phaser.Tweens.Tween | null): number {
    if (!tween || (!tween.isPlaying() && !tween.isPaused())) return 0;
    const duration = tween.totalDuration || tween.duration;
    const progress = Number.isFinite(tween.totalProgress)
      ? Phaser.Math.Clamp(tween.totalProgress, 0, 1)
      : 0;
    return Math.max(0, duration * (1 - progress));
  }

  private layoutSidebarBackdrops(sidebarWidth: number): void {
    const width = Math.max(1, sidebarWidth);
    this.leftSidebarBackdrop.setPosition(-width / 2, GAME_HEIGHT / 2).setSize(width, GAME_HEIGHT);
    this.rightSidebarBackdrop.setPosition(GAME_WIDTH + width / 2, GAME_HEIGHT / 2).setSize(width, GAME_HEIGHT);
  }

  private createPanels(): void {
    const sidebarWidth = Math.max(1, DISPLAY_SIDEBAR_WIDTH);
    this.leftSidebarBackdrop = this.add.rectangle(
      -sidebarWidth / 2,
      GAME_HEIGHT / 2,
      sidebarWidth,
      GAME_HEIGHT,
      0x080b10,
      0.96,
    ).setVisible(USE_SIDE_HUD);
    this.rightSidebarBackdrop = this.add.rectangle(
      GAME_WIDTH + sidebarWidth / 2,
      GAME_HEIGHT / 2,
      sidebarWidth,
      GAME_HEIGHT,
      0x0d0b09,
      0.96,
    ).setVisible(USE_SIDE_HUD);
    this.leftSidebarEdge = this.add.rectangle(0, GAME_HEIGHT / 2, 2, GAME_HEIGHT, 0x58c9dd, 0.48)
      .setVisible(USE_SIDE_HUD);
    this.rightSidebarEdge = this.add.rectangle(GAME_WIDTH, GAME_HEIGHT / 2, 2, GAME_HEIGHT, 0xfbc02d, 0.48)
      .setVisible(USE_SIDE_HUD);
    this.add.text(LEFT_PANEL_LEFT, 2, USE_NARROW_SIDE_HUD ? 'OPERATIVE' : 'OPERATIVE  //  状态', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '10px',
      color: '#58c9dd',
    }).setVisible(USE_SIDE_HUD);
    this.add.text(RIGHT_PANEL_TEXT_LEFT, 2, USE_NARROW_SIDE_HUD ? 'MISSION' : 'MISSION  //  情报', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '10px',
      color: '#fbc02d',
    }).setVisible(USE_SIDE_HUD);

    this.leftPanel = this.add.rectangle(
      LEFT_PANEL_LEFT + LEFT_PANEL_WIDTH / 2,
      LEFT_PANEL_TOP,
      LEFT_PANEL_WIDTH,
      LEFT_PANEL_HEIGHT,
      USE_SIDE_HUD ? 0x11151c : 0x101116,
      USE_SIDE_HUD ? 0.62 : 0.82,
    );
    this.leftPanel.setOrigin(0.5, 0);
    this.leftPanel.setStrokeStyle(
      2,
      USE_SIDE_HUD ? 0x58c9dd : 0xf4eedd,
      USE_SIDE_HUD ? 0.22 : 0.42,
    );

    this.characterText = this.add.text(LEFT_PANEL_TEXT_LEFT, LEFT_PANEL_TOP + (USE_NARROW_SIDE_HUD ? 7 : 10), '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: USE_NARROW_SIDE_HUD ? '10px' : '12px',
      color: '#58c9dd',
    });

    this.weaponText = this.add.text(
      LEFT_PANEL_TEXT_LEFT,
      LEFT_PANEL_TOP + (USE_NARROW_SIDE_HUD ? 59 : USE_SIDE_HUD ? 50 : 36),
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: USE_NARROW_SIDE_HUD ? '18px' : '22px',
      color: '#f4eedd',
      },
    );

    this.ammoText = this.add.text(
      USE_SIDE_HUD ? LEFT_PANEL_TEXT_LEFT : LEFT_PANEL_TEXT_LEFT + LEFT_COLUMN_MAX_WIDTH,
      LEFT_PANEL_TOP + (USE_NARROW_SIDE_HUD ? 87 : USE_SIDE_HUD ? 79 : 35),
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: USE_NARROW_SIDE_HUD ? '18px' : '22px',
      color: '#f4eedd',
      },
    ).setOrigin(USE_SIDE_HUD ? 0 : 1, 0);

    // 详情行的纵位分三档。压缩档原本整行隐藏（弹药信息已上提到 `ammoText`），
    // 且 +109 会和 +121/+132 的弹药条重叠，所以压缩档把它挪到弹药条下方的空白区并常显：
    // `full` 档需要 260px 侧栏（约 2.5:1 超宽屏），普通 16:9 一律落在压缩档，
    // 只做宽屏形态等于绝大多数玩家永远看不到负重百分比。
    // 面板高 155，弹药条底边最低 153，这一行放在 130/139 仍完整落在面板内。
    const ammoDetailY = LEFT_PANEL_TOP + (
      USE_SIDE_HUD
        ? USE_FULL_SIDE_HUD ? 109 : USE_NARROW_SIDE_HUD ? 130 : 139
        : 68
    );
    this.ammoDetailText = this.add.text(
      LEFT_PANEL_TEXT_LEFT,
      ammoDetailY,
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '12px',
      color: '#aab2b8',
      },
    );

    const ammoBarY = LEFT_PANEL_TOP + (USE_NARROW_SIDE_HUD ? 121 : USE_SIDE_HUD ? 132 : 91);
    this.add.rectangle(LEFT_PANEL_TEXT_LEFT, ammoBarY, AMMO_BAR_WIDTH, 6, 0xffffff, 0.14)
      .setOrigin(0, 0.5);
    this.ammoProgressFill = this.add.rectangle(LEFT_PANEL_TEXT_LEFT, ammoBarY, AMMO_BAR_WIDTH, 6, 0x65c694, 0.96)
      .setOrigin(0, 0.5);

    this.healthText = this.add.text(
      USE_SIDE_HUD ? LEFT_PANEL_TEXT_LEFT + LEFT_COLUMN_MAX_WIDTH : LEFT_PANEL_TEXT_LEFT + LEFT_COLUMN_MAX_WIDTH,
      LEFT_PANEL_TOP + (USE_NARROW_SIDE_HUD ? 25 : USE_SIDE_HUD ? 9 : 4),
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#f4eedd',
      },
    ).setOrigin(1, 0);

    const healthBarX = USE_SIDE_HUD ? LEFT_PANEL_TEXT_LEFT : LEFT_PANEL_TEXT_LEFT + 112;
    const healthBarY = LEFT_PANEL_TOP + (USE_NARROW_SIDE_HUD ? 48 : USE_SIDE_HUD ? 38 : 27);
    this.add.rectangle(healthBarX, healthBarY, HEALTH_BAR_WIDTH, 8, 0xffffff, 0.14).setOrigin(0, 0.5);
    this.healthPulseFill = this.add.rectangle(healthBarX, healthBarY, HEALTH_BAR_WIDTH, 8, 0xf59a8d, 0.18).setOrigin(0, 0.5);
    this.healthFill = this.add.rectangle(healthBarX, healthBarY, HEALTH_BAR_WIDTH, 8, 0xd9574e, 0.98).setOrigin(0, 0.5);

    if (USE_SIDE_HUD) {
      this.add.rectangle(
        LEFT_PANEL_TEXT_LEFT,
        LEFT_PANEL_TOP + 148,
        LEFT_COLUMN_MAX_WIDTH,
        1,
        0xf4eedd,
        0.18,
      )
        .setOrigin(0, 0.5);
    } else {
      this.add.rectangle(LEFT_PANEL_LEFT + 288, LEFT_PANEL_TOP + 12, 1, LEFT_PANEL_HEIGHT - 24, 0xf4eedd, 0.18)
        .setOrigin(0.5, 0);
    }

    // 道具区已从左侧栏移到右侧栏：底色与描边跟随右侧栏的警戒黄体系，不再用左侧的青色。
    const itemSlotTop = RIGHT_ITEM_PANEL_TOP + RIGHT_ITEM_HEADING_HEIGHT;
    this.add.rectangle(
      RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH / 2,
      RIGHT_ITEM_PANEL_TOP,
      RIGHT_PANEL_WIDTH,
      RIGHT_ITEM_PANEL_HEIGHT,
      0x17140f,
      0.62,
    ).setOrigin(0.5, 0).setStrokeStyle(2, 0xfbc02d, 0.18).setVisible(USE_SIDE_HUD);

    this.add.text(RIGHT_PANEL_TEXT_LEFT, RIGHT_ITEM_PANEL_TOP + 6, '道具', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#8d9298',
    }).setVisible(USE_SIDE_HUD);

    // 标题行右端标切换键，槽内标使用键：两者分工不同，放在一起容易误解成同一个操作。
    this.itemSwitchHintText = this.add.text(RIGHT_PANEL_TEXT_RIGHT, RIGHT_ITEM_PANEL_TOP + 7, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '11px',
      color: '#6c757c',
    }).setOrigin(1, 0).setVisible(USE_SIDE_HUD);

    this.itemUseKeyText = this.add.text(RIGHT_PANEL_TEXT_LEFT, itemSlotTop + 8, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '12px',
      color: '#fbc02d',
    }).setVisible(USE_SIDE_HUD);

    this.itemIcon = this.add.image(
      USE_SIDE_HUD ? RIGHT_PANEL_TEXT_LEFT + 32 : LEFT_PANEL_LEFT + 308,
      USE_SIDE_HUD ? itemSlotTop + 16 : LEFT_PANEL_TOP + 52,
      PROP_TEXTURE_KEYS.mine,
    );
    // 侧栏下缩到 24px：114px 面板的内容宽只有 90px，图标必须给键位角标与数量让位。
    this.itemIcon.setDisplaySize(USE_SIDE_HUD ? 24 : 32, USE_SIDE_HUD ? 24 : 32);
    this.itemText = this.add.text(
      ITEM_COLUMN_LEFT,
      USE_SIDE_HUD ? itemSlotTop + 8 : LEFT_PANEL_TOP + 31,
      '',
      {
        fontFamily: UI_FONT_FAMILY,
        fontSize: USE_SIDE_HUD ? '14px' : '16px',
        color: '#f4eedd',
      },
    );
    // 数量落到槽内第二行并右对齐：90px 单行装不下「键位 + 图标 + 名称 + 数量」四段。
    this.itemDetailText = this.add.text(
      USE_SIDE_HUD ? RIGHT_PANEL_TEXT_RIGHT : ITEM_COLUMN_LEFT,
      USE_SIDE_HUD ? itemSlotTop + 26 : LEFT_PANEL_TOP + 58,
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#fbc02d',
      },
    ).setOrigin(USE_SIDE_HUD ? 1 : 0, 0);

    this.rightPanel = this.add.rectangle(
      RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH / 2,
      RIGHT_PANEL_TOP,
      RIGHT_PANEL_WIDTH,
      RIGHT_PANEL_HEIGHT,
      USE_SIDE_HUD ? 0x17140f : 0x101116,
      USE_SIDE_HUD ? 0.62 : 0.82,
    );
    this.rightPanel.setOrigin(0.5, 0);
    this.rightPanel.setStrokeStyle(
      2,
      USE_SIDE_HUD ? 0xfbc02d : 0xf4eedd,
      USE_SIDE_HUD ? 0.22 : 0.42,
    );

    this.modeText = this.add.text(RIGHT_PANEL_TEXT_LEFT, RIGHT_PANEL_TOP + (USE_SIDE_HUD ? 10 : 8), '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#fbc02d',
    });

    this.levelText = this.add.text(USE_SIDE_HUD ? RIGHT_PANEL_TEXT_LEFT : RIGHT_PANEL_TEXT_RIGHT, RIGHT_PANEL_TOP + (USE_SIDE_HUD ? 32 : 8), '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '12px',
      color: '#aab2b8',
    }).setOrigin(USE_SIDE_HUD ? 0 : 1, 0).setVisible(!USE_SIDE_HUD || USE_FULL_SIDE_HUD);

    this.waveText = this.add.text(RIGHT_PANEL_TEXT_LEFT, RIGHT_PANEL_TOP + (USE_SIDE_HUD ? 58 : 33), '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '20px',
      color: '#f4eedd',
    });

    this.levelProgressBg = this.add.rectangle(
      RIGHT_PANEL_TEXT_LEFT,
      LEVEL_PROGRESS_Y,
      LEVEL_PROGRESS_WIDTH,
      USE_FULL_SIDE_HUD ? 9 : 7,
      0xffffff,
      0.14,
    ).setOrigin(0, 0.5).setVisible(USE_SIDE_HUD);
    this.levelProgressFill = this.add.rectangle(
      RIGHT_PANEL_TEXT_LEFT,
      LEVEL_PROGRESS_Y,
      LEVEL_PROGRESS_WIDTH,
      USE_FULL_SIDE_HUD ? 9 : 7,
      0x65c694,
      0.96,
    ).setOrigin(0, 0.5).setVisible(USE_SIDE_HUD);
    this.levelProgressTicks = this.add.graphics().setVisible(USE_FULL_SIDE_HUD);
    this.levelProgressLabels = this.add.container(0, 0).setVisible(USE_FULL_SIDE_HUD);
    this.levelProgressLabelSignature = '';
    this.bossWaveMarkerText = this.add.text(RIGHT_PANEL_TEXT_RIGHT, LEVEL_PROGRESS_Y + 8, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '10px',
      color: '#ef725f',
    }).setOrigin(1, 0).setVisible(false);

    this.add.rectangle(
      RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH / 2,
      RIGHT_SUMMARY_TOP,
      RIGHT_PANEL_WIDTH,
      RIGHT_SUMMARY_HEIGHT,
      0x17140f,
      0.62,
    ).setOrigin(0.5, 0).setStrokeStyle(2, 0xfbc02d, 0.18).setVisible(USE_SIDE_HUD);

    this.scoreText = this.add.text(
      USE_SIDE_HUD ? RIGHT_PANEL_TEXT_LEFT : RIGHT_PANEL_TEXT_RIGHT,
      USE_SIDE_HUD ? RIGHT_SUMMARY_TOP + 10 : RIGHT_PANEL_TOP + 36,
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#d7d4cb',
      },
    ).setOrigin(USE_SIDE_HUD ? 0 : 1, 0);

    this.enhancementText = this.add.text(
      RIGHT_PANEL_TEXT_LEFT,
      RIGHT_SUMMARY_TOP + 32,
      '',
      {
        fontFamily: UI_FONT_FAMILY,
        fontSize: USE_FULL_SIDE_HUD ? '12px' : '13px',
        color: '#9ed7e2',
        lineSpacing: 2,
      },
    ).setVisible(USE_FULL_SIDE_HUD);

    this.controlHintText = this.add.text(
      USE_SIDE_HUD ? RIGHT_PANEL_TEXT_LEFT : GAME_WIDTH - 24,
      GAME_HEIGHT - 22,
      '',
      {
      fontFamily: UI_FONT_FAMILY,
      fontSize: USE_SIDE_HUD ? '12px' : '13px',
      color: '#d7d4cb',
      backgroundColor: '#101116cc',
      padding: { x: 10, y: 6 },
      wordWrap: USE_SIDE_HUD
        ? { width: Math.max(80, RIGHT_PANEL_TEXT_MAX_WIDTH - 20), useAdvancedWrap: true }
        : undefined,
      },
    ).setOrigin(USE_SIDE_HUD ? 0 : 1, 1);
    this.controlHintText.setAlpha(0).setVisible(false);
  }

  private createMedicinePanel(): void {
    const slotWidth = RIGHT_PANEL_TEXT_MAX_WIDTH;

    this.add.rectangle(
      RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH / 2,
      RIGHT_MEDICINE_PANEL_TOP,
      RIGHT_PANEL_WIDTH,
      RIGHT_MEDICINE_PANEL_HEIGHT,
      0x17140f,
      0.62,
    ).setOrigin(0.5, 0).setStrokeStyle(2, 0xfbc02d, 0.18).setVisible(USE_SIDE_HUD);

    this.add.text(RIGHT_PANEL_TEXT_LEFT, RIGHT_MEDICINE_PANEL_TOP + 6, '药品', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#8d9298',
    }).setVisible(USE_SIDE_HUD);

    MEDICINE_IDS.forEach((medicineId, index) => {
      const def = MEDICINES[medicineId];
      const slotTop = RIGHT_MEDICINE_PANEL_TOP
        + RIGHT_ITEM_HEADING_HEIGHT
        + 8
        + index * (MEDICINE_SLOT_HEIGHT + MEDICINE_SLOT_GAP);
      const container = this.add.container(
        RIGHT_PANEL_TEXT_LEFT,
        slotTop + MEDICINE_SLOT_HEIGHT / 2,
      ).setVisible(USE_SIDE_HUD);
      const box = this.add.rectangle(
        slotWidth / 2,
        0,
        slotWidth,
        MEDICINE_SLOT_HEIGHT,
        0x191913,
        0.78,
      ).setStrokeStyle(1, 0xfbc02d, 0.12);
      const progressFill = this.add.rectangle(
        0,
        0,
        slotWidth,
        MEDICINE_SLOT_HEIGHT,
        def.color,
        0.16,
      ).setOrigin(0, 0.5).setVisible(false);
      // 图标占满槽高（44px 槽内 32px 图标），源图就是 32×32，因此不缩放、无重采样。
      // 键位与名称改排第二列的上行、数量排下行：90px 内容宽单行放不下「图标 + 键位 + 名称 + 数量」。
      const icon = this.add.image(
        MEDICINE_ICON_SIZE / 2,
        0,
        MEDICINE_TEXTURE_KEYS[medicineId],
      ).setDisplaySize(MEDICINE_ICON_SIZE, MEDICINE_ICON_SIZE);
      const key = this.add.text(MEDICINE_TEXT_LEFT, -11, '', {
        fontFamily: UI_FONT_FAMILY,
        fontSize: '10px',
        color: '#fbc02d',
      }).setOrigin(0, 0.5);
      const name = this.add.text(MEDICINE_TEXT_LEFT + MEDICINE_KEY_COLUMN_WIDTH, -11, def.name, {
        fontFamily: UI_FONT_FAMILY,
        fontSize: '13px',
        color: '#f4eedd',
      }).setOrigin(0, 0.5);
      const count = this.add.text(slotWidth, 11, '', {
        fontFamily: UI_FONT_FAMILY,
        fontSize: '12px',
        color: '#fbc02d',
      }).setOrigin(1, 0.5);
      container.add([box, progressFill, icon, key, name, count]);
      fitTextWidth(name, resolveMedicineNameMaxWidth());
      this.medicineSlots.set(medicineId, {
        container,
        box,
        progressFill,
        key,
        icon,
        name,
        count,
      });
    });
  }

  /**
   * 主动技能槽。
   *
   * 三条信息按重要性从上到下：键位 + 技能名（按什么、是什么）、状态行（现在能不能用）、
   * 冷却条（还要多久）。冷却条用宽度而不是数字做主表达——玩家在战斗中是用余光扫它的，
   * 长度变化比读秒数快得多；秒数只作为状态行的补充。
   */
  private createSkillSlot(): void {
    const box = this.add.rectangle(
      SKILL_PANEL_WIDTH / 2,
      SKILL_PANEL_HEIGHT / 2,
      SKILL_PANEL_WIDTH,
      SKILL_PANEL_HEIGHT,
      USE_SIDE_HUD ? 0x11151c : 0x101116,
      USE_SIDE_HUD ? 0.68 : 0.9,
    ).setStrokeStyle(2, 0x58c9dd, 0.22);
    const key = this.add.text(10, 12, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '10px',
      color: '#fbc02d',
    }).setOrigin(0, 0.5);
    const name = this.add.text(10 + 28, 12, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#f4eedd',
    }).setOrigin(0, 0.5);
    const status = this.add.text(10, 32, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '11px',
      color: '#8d9298',
    }).setOrigin(0, 0.5);
    const cooldownBg = this.add.rectangle(
      10,
      SKILL_PANEL_HEIGHT - 12,
      SKILL_PANEL_WIDTH - 20,
      4,
      0xf4eedd,
      0.16,
    ).setOrigin(0, 0.5);
    const cooldownFill = this.add.rectangle(
      10,
      SKILL_PANEL_HEIGHT - 12,
      SKILL_PANEL_WIDTH - 20,
      4,
      0x58c9dd,
      0.95,
    ).setOrigin(0, 0.5);
    const container = this.add.container(SKILL_PANEL_LEFT, SKILL_PANEL_TOP, [
      box,
      key,
      name,
      status,
      cooldownBg,
      cooldownFill,
    ]);
    fitTextWidth(name, SKILL_PANEL_WIDTH - 48);
    this.skillSlot = { container, box, cooldownBg, cooldownFill, key, name, status };
  }

  /**
   * 技能槽状态刷新。
   *
   * 三种状态各有明确的颜色语义，不共用一套：
   *   窗口期 → 角色强调色 + 剩余秒数（"正在爽"）
   *   已就绪 → 青色 + "就绪"（"可以按"）
   *   冷却中 → 灰色 + 剩余秒数（"还不能按"）
   * 冷却条在窗口期改为表达**窗口剩余**而不是冷却进度：窗口开着时玩家关心的是
   * "还剩多久"，冷却要等窗口结束后才成为有效信息。
   */
  private refreshSkillPresentation(): void {
    const slot = this.skillSlot;
    if (!slot) return;
    const status = this.gameScene.getSkillStatus();
    if (!status) {
      slot.container.setVisible(false);
      return;
    }
    slot.container.setVisible(true);

    const binds = this.gameScene.getKeybinds();
    syncText(slot.key, formatKeybind(binds.useSkill));
    syncText(slot.name, status.name);

    if (status.active && status.activeDuration > 0) {
      const remainingRatio = status.activeRemaining / status.activeDuration;
      syncText(slot.status, `生效中 ${(status.activeRemaining / 1000).toFixed(1)}s`, toHexColor(status.accentColor));
      slot.box.setStrokeStyle(2, status.accentColor, 0.95);
      slot.cooldownFill.setFillStyle(status.accentColor, 0.95);
      slot.cooldownFill.width = (SKILL_PANEL_WIDTH - 20) * Phaser.Math.Clamp(remainingRatio, 0, 1);
      return;
    }

    if (status.ready) {
      syncText(slot.status, '就绪', '#65c694');
      slot.box.setStrokeStyle(2, 0x65c694, 0.7);
      slot.cooldownFill.setFillStyle(0x65c694, 0.95);
      slot.cooldownFill.width = SKILL_PANEL_WIDTH - 20;
      return;
    }

    syncText(slot.status, `冷却 ${(status.cooldownRemaining / 1000).toFixed(1)}s`, '#8d9298');
    slot.box.setStrokeStyle(2, 0x58c9dd, 0.22);
    slot.cooldownFill.setFillStyle(0x58c9dd, 0.95);
    slot.cooldownFill.width = (SKILL_PANEL_WIDTH - 20) * status.cooldownProgress;
  }

  private createArsenal(): void {
    this.arsenalPanel = this.add.rectangle(
      LEFT_PANEL_LEFT,
      LEFT_PANEL_TOP + LEFT_PANEL_HEIGHT + 8,
      1,
      1,
      USE_SIDE_HUD ? 0x11151c : 0x101116,
      USE_SIDE_HUD ? 0.68 : 0.9,
    )
      .setOrigin(0, 0)
      .setStrokeStyle(2, USE_SIDE_HUD ? 0x58c9dd : 0xf4eedd, USE_SIDE_HUD ? 0.2 : 0.36);
    this.arsenalTitleText = this.add.text(0, 0, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '12px',
      color: '#aab2b8',
    }).setVisible(USE_SIDE_HUD);
    this.arsenalSlots.length = 0;
    this.previousWeaponUsability.clear();

    for (let index = 0; index < MAX_WEAPON_LOADOUT_SIZE; index++) {
      const box = this.add.rectangle(0, 0, ARSENAL_SLOT_WIDTH, ARSENAL_SLOT_HEIGHT, 0x23252b, 0.96)
        .setOrigin(0, 0)
        .setStrokeStyle(1, 0xf4eedd, 0.2);
      const slotNumber = this.add.text(6, 4, String(index + 1), {
        fontFamily: UI_FONT_FAMILY,
        fontSize: '10px',
        color: '#aab2b8',
      });
      const image = this.add.image(
        ARSENAL_IMAGE_CENTER_X,
        ARSENAL_SLOT_HEIGHT / 2,
        GAME_WEAPON_TEXTURE_KEYS.pistol,
      ).setVisible(false);
      const name = this.add.text(ARSENAL_TEXT_LEFT, USE_FULL_SIDE_HUD ? 7 : 4, '', {
        fontFamily: UI_FONT_FAMILY,
        fontSize: USE_FULL_SIDE_HUD ? '12px' : '10px',
        color: '#f4eedd',
      });
      const ammo = this.add.text(
        ARSENAL_TEXT_LEFT,
        USE_FULL_SIDE_HUD ? 31 : USE_SIDE_HUD ? 22 : 21,
        '--',
        {
        fontFamily: UI_FONT_FAMILY,
        fontSize: USE_FULL_SIDE_HUD ? '12px' : '11px',
        color: '#aab2b8',
        },
      ).setOrigin(0, 0);
      const reloadBg = this.add.rectangle(ARSENAL_TEXT_LEFT, ARSENAL_SLOT_HEIGHT - 4, ARSENAL_SLOT_TEXT_WIDTH, 3, 0xf4eedd, 0.16)
        .setOrigin(0, 0.5)
        .setVisible(false);
      const reloadFill = this.add.rectangle(ARSENAL_TEXT_LEFT, ARSENAL_SLOT_HEIGHT - 4, ARSENAL_SLOT_TEXT_WIDTH, 3, 0x58c9dd, 0.95)
        .setOrigin(0, 0.5)
        .setVisible(false);
      const container = this.add.container(0, 0, [box, slotNumber, image, name, ammo, reloadBg, reloadFill]);
      this.arsenalSlots.push({
        container,
        box,
        image,
        index: slotNumber,
        name,
        ammo,
        reloadBg,
        reloadFill,
      });
    }
    this.arsenalContainer = this.add.container(0, 0, [
      this.arsenalPanel,
      this.arsenalTitleText,
      ...this.arsenalSlots.map((slot) => slot.container),
    ]);
    this.arsenalContainer.setVisible(false).setAlpha(0);
  }

  private layoutArsenal(statusCount: number): void {
    const state = this.gameScene.getState();
    const slotLimit = state.mode === 'level' ? getCampaignSlotLimit(state.levelId) : MAX_WEAPON_LOADOUT_SIZE;
    const visibleCount = Phaser.Math.Clamp(statusCount, 0, this.arsenalSlots.length);
    const layoutCount = USE_SIDE_HUD ? MAX_WEAPON_LOADOUT_SIZE : visibleCount;
    const columns = Math.max(1, Math.min(ARSENAL_COLUMNS, layoutCount));
    const rows = Math.max(1, Math.ceil(layoutCount / ARSENAL_COLUMNS));
    const padding = ARSENAL_PANEL_PADDING;
    const headingHeight = USE_SIDE_HUD ? ARSENAL_HEADING_HEIGHT : 0;
    const panelWidth = columns * ARSENAL_SLOT_WIDTH + (columns - 1) * ARSENAL_SLOT_GAP + padding * 2;
    const panelHeight = USE_SIDE_HUD
      ? SIDE_ARSENAL_PANEL_HEIGHT
      : rows * ARSENAL_SLOT_HEIGHT + (rows - 1) * ARSENAL_SLOT_GAP + padding * 2 + headingHeight;
    const panelTop = LEFT_PANEL_TOP + LEFT_PANEL_HEIGHT + 8;

    this.arsenalPanel.setPosition(LEFT_PANEL_LEFT, panelTop).setSize(panelWidth, panelHeight);
    this.arsenalTitleText
      .setPosition(LEFT_PANEL_LEFT + padding, panelTop + 5)
      .setText(`出战武器  ${visibleCount}/${slotLimit}`);
    this.arsenalSlots.forEach((slot, index) => {
      const column = index % ARSENAL_COLUMNS;
      const row = Math.floor(index / ARSENAL_COLUMNS);
      slot.container.setPosition(
        LEFT_PANEL_LEFT + padding + column * (ARSENAL_SLOT_WIDTH + ARSENAL_SLOT_GAP),
        panelTop + padding + headingHeight + row * (ARSENAL_SLOT_HEIGHT + ARSENAL_SLOT_GAP),
      );
    });
  }

  private createAnnouncement(): void {
    this.announcementBg = this.add.rectangle(GAME_WIDTH / 2, 126, 430, 108, 0xf4eedd, 0.98);
    this.announcementBg.setStrokeStyle(5, 0x0f0e13);
    this.announcementTitle = this.add.text(GAME_WIDTH / 2, 94, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '38px',
      color: '#0f0e13',
      stroke: '#fbc02d',
      strokeThickness: 3,
    }).setOrigin(0.5);
    this.announcementSubtitle = this.add.text(GAME_WIDTH / 2, 128, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '18px',
      color: '#39424b',
      align: 'center',
      wordWrap: { width: 382, useAdvancedWrap: true },
    }).setOrigin(0.5, 0);

    this.announcementContainer = this.add.container(0, -24, [
      this.announcementBg,
      this.announcementTitle,
      this.announcementSubtitle,
    ]);
    this.announcementContainer.setAlpha(0);
    this.announcementContainer.setScale(0.92);
  }

  private createCombatAlert(): void {
    // 常驻状态已移入侧栏，警报回到战场中线，保证左右宽屏留白不会改变注意力锚点。
    this.combatAlertBg = this.add.rectangle(COMBAT_ALERT_CENTER_X, 208, COMBAT_ALERT_WIDTH, 48, 0x2b220f, 0.97);
    this.combatAlertBg.setStrokeStyle(3, 0xfbc02d, 0.95);
    this.combatAlertTitle = this.add.text(GAME_WIDTH / 2, 198, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '22px',
      color: '#fff0bd',
    }).setOrigin(0.5);
    this.combatAlertSubtitle = this.add.text(GAME_WIDTH / 2, 218, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#d6c382',
    }).setOrigin(0.5);

    this.combatAlertContainer = this.add.container(0, -8, [
      this.combatAlertBg,
      this.combatAlertTitle,
      this.combatAlertSubtitle,
    ]);
    this.combatAlertContainer.setAlpha(0);
    this.combatAlertContainer.setVisible(false);
  }

  private createPickupToast(): void {
    this.pickupToastBg = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT - 92, 320, 42, 0x0f0e13, 0.9);
    this.pickupToastBg.setStrokeStyle(3, 0xfbc02d, 0.95);
    this.pickupToastText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 92, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '24px',
      color: '#f4eedd',
      align: 'center',
      wordWrap: { width: GAME_WIDTH - 112, useAdvancedWrap: true },
    }).setOrigin(0.5);
    this.pickupToastContainer = this.add.container(0, 0, [this.pickupToastBg, this.pickupToastText]);
    this.pickupToastContainer.setAlpha(0);
    this.pickupToastContainer.setVisible(false);
  }

  private createKillStreak(): void {
    // 连杀区下移到道具区之后：药品与道具是常驻资源，连杀是按需出现的战斗反馈，
    // 排在常驻资源之下更符合阅读顺序。这里依赖道具区底边，药品区落地时无需再改本行。
    const streakTop = USE_SIDE_HUD
      ? RIGHT_ITEM_PANEL_TOP + RIGHT_ITEM_PANEL_HEIGHT + 12
      : RIGHT_PANEL_TOP + RIGHT_PANEL_HEIGHT + 10;
    this.killStreakLabel = this.add.text(RIGHT_PANEL_TEXT_RIGHT, streakTop, '连杀', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#8d9298',
    }).setOrigin(1, 0);
    this.killStreakText = this.add.text(RIGHT_PANEL_TEXT_RIGHT, streakTop + 17, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '34px',
      color: '#f4eedd',
      stroke: '#0f0e13',
      strokeThickness: 4,
    }).setOrigin(1, 0);
    this.killStreakLabel.setVisible(false);
    this.killStreakText.setVisible(false);

    this.milestoneText = this.add.text(GAME_WIDTH / 2, 300, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '58px',
      color: '#ffd54a',
      stroke: '#0f0e13',
      strokeThickness: 8,
    }).setOrigin(0.5);
    this.milestoneText.setVisible(false);
    this.milestoneText.setAlpha(0);
  }

  private createBossPanel(): void {
    const compactBossPanel = USE_SIDE_HUD && !USE_FULL_SIDE_HUD;
    const bossCenterX = USE_SIDE_HUD
      ? RIGHT_PANEL_RIGHT - RIGHT_PANEL_WIDTH / 2
      : GAME_WIDTH / 2 + 56;
    const bossCenterY = USE_SIDE_HUD ? RIGHT_PANEL_TOP + RIGHT_PANEL_HEIGHT + 58 : 40;
    const bossPanelWidth = USE_SIDE_HUD ? RIGHT_PANEL_WIDTH : 390;
    const bossPanelHeight = USE_SIDE_HUD ? 90 : 50;
    const bossNameY = USE_SIDE_HUD ? bossCenterY - (compactBossPanel ? 16 : 31) : 25;
    const bossHealthY = USE_SIDE_HUD ? bossCenterY + (compactBossPanel ? 18 : 0) : 51;
    const bossRecoveryY = USE_SIDE_HUD ? bossCenterY + (compactBossPanel ? 35 : 27) : 68;
    const background = this.add.rectangle(bossCenterX, bossCenterY, bossPanelWidth, bossPanelHeight, 0x130f11, 0.94);
    background.setStrokeStyle(3, 0xef725f, 0.85);
    this.bossNameText = this.add.text(bossCenterX, bossNameY, '', {
      fontFamily: UI_FONT_FAMILY,
      fontStyle: 'bold',
      fontSize: compactBossPanel ? '16px' : '14px',
      color: '#ffe2d8',
      align: 'center',
    }).setLineSpacing(compactBossPanel ? -4 : 0).setOrigin(0.5);
    this.bossRecoveryText = this.add.text(bossCenterX, bossRecoveryY, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '12px',
      color: '#9ff0b3',
    }).setOrigin(0.5);
    const bossHealthLeft = bossCenterX - BOSS_HEALTH_WIDTH / 2;
    const healthBackground = this.add.rectangle(bossHealthLeft, bossHealthY, BOSS_HEALTH_WIDTH, 11, 0x2a1a1c).setOrigin(0, 0.5);
    this.bossHealthFill = this.add.rectangle(bossHealthLeft, bossHealthY, BOSS_HEALTH_WIDTH, 11, 0xd94a3a).setOrigin(0, 0.5);
    this.bossPanel = this.add.container(0, 0, [background, this.bossNameText, healthBackground, this.bossHealthFill, this.bossRecoveryText]);
    this.bossPanel.setVisible(false);
  }

  private createPauseOverlay(): void {
    // HUD 场景实例会跨局复用，重新 create 时旧菜单项指向已销毁的对象，必须先清空。
    this.pauseMenuItems.length = 0;
    const shade = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x09080b, 0.66);
    // 底板从整块米白改成黑色战术台面 + 顶部警戒黄条。米白版与主菜单、武器库、
    // 结算页确立的「黑台面 + 旧纸白信息层 + 警戒黄操作焦点」是两套语言
    // （口径见 docs/playDesign/角色与战前整备系统.md §8.1），而且它压在战场上时
    // 会和同为米白的波次横幅叠成一片。
    const board = this.add.rectangle(GAME_WIDTH / 2, 370, 440, 330, 0x0f0e13, 0.97);
    board.setStrokeStyle(2, 0xf4eedd, 0.22);
    const accent = this.add.rectangle(GAME_WIDTH / 2, 207, 440, 4, 0xfbc02d);
    const title = this.add.text(GAME_WIDTH / 2, 246, 'PAUSED', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '52px',
      color: '#f4eedd',
      stroke: '#0f0e13',
      strokeThickness: 4,
    }).setOrigin(0.5);
    const body = this.add.text(GAME_WIDTH / 2, 286, '战场已冻结', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '17px',
      color: '#8e8b92',
    }).setOrigin(0.5);

    const resume = this.createPauseMenuItem(336, '继续游戏', '1', this.resumeRun);
    const audio = this.createPauseMenuItem(396, '', 'M', this.toggleAudio);
    const home = this.createPauseMenuItem(456, '返回主页', '2', this.leaveToMainMenu);
    this.pauseAudioText = audio.label;
    this.refreshPauseAudioLabel();
    this.pauseMenuItems.push(resume, audio, home);

    const hint = this.add.text(GAME_WIDTH / 2, 504, `${formatKeybind(MENU_KEY)} 也可直接继续战斗`, {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '13px',
      color: '#6c757c',
    }).setOrigin(0.5);

    this.pauseOverlay = this.add.container(0, 0, [
      shade, board, accent, title, body,
      ...resume.objects, ...audio.objects, ...home.objects, hint,
    ]);
    // 暂停菜单必须始终覆盖战斗 HUD、Boss 条和临时提示。
    this.pauseOverlay.setDepth(10_000);
    // 容器隐藏时子对象不参与命中测试，所以抽卡界面期间不会留下可点击的幽灵按钮。
    this.pauseOverlay.setVisible(false);
    this.pauseOverlay.setAlpha(0);
  }

  private createEndlessCheckpointOverlay(): void {
    this.endlessCheckpointItems.length = 0;
    const shade = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x09080b, 0.72);
    const board = this.add.rectangle(GAME_WIDTH / 2, 366, 480, 344, 0x0f0e13, 0.97);
    board.setStrokeStyle(2, 0x58c9dd, 0.36);
    const accent = this.add.rectangle(GAME_WIDTH / 2, 196, 480, 4, 0x58c9dd);
    this.endlessCheckpointTitle = this.add.text(GAME_WIDTH / 2, 238, 'CHAPTER CLEARED', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '36px',
      fontStyle: 'bold',
      color: '#f4eedd',
      stroke: '#0f0e13',
      strokeThickness: 4,
    }).setOrigin(0.5);
    this.endlessCheckpointSummary = this.add.text(GAME_WIDTH / 2, 286, '', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '15px',
      color: '#b7c2c8',
      align: 'center',
    }).setOrigin(0.5);

    const nextChapter = this.createPauseMenuItem(356, '继续下一章', '1', this.continueEndlessChapter);
    const extract = this.createPauseMenuItem(422, '见好就收 · 结算', '2', this.extractEndlessRun);
    this.endlessCheckpointItems.push(nextChapter, extract);

    const hint = this.add.text(GAME_WIDTH / 2, 486, '按 Enter / 1 保留构筑继续；按 2 主动结算（仅记本局成绩，不解锁战役）', {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '12px',
      color: '#7c858c',
      align: 'center',
    }).setOrigin(0.5);

    this.endlessCheckpointOverlay = this.add.container(0, 0, [
      shade,
      board,
      accent,
      this.endlessCheckpointTitle,
      this.endlessCheckpointSummary,
      ...nextChapter.objects,
      ...extract.objects,
      hint,
    ]);
    this.endlessCheckpointOverlay.setDepth(10_000);
    this.endlessCheckpointOverlay.setVisible(false);
    this.endlessCheckpointOverlay.setAlpha(0);
  }

  private isEndlessCheckpointOpen(): boolean {
    return this.gameScene.getPauseReason() === 'endlessCheckpoint';
  }

  private handlePrimaryOverlayAction(): void {
    if (this.isEndlessCheckpointOpen()) {
      this.continueEndlessChapter();
      return;
    }
    this.resumeRun();
  }

  private handleSecondaryOverlayAction(): void {
    if (this.isEndlessCheckpointOpen()) {
      this.extractEndlessRun();
      return;
    }
    this.leaveToMainMenu();
  }

  private continueEndlessChapter(): void {
    if (!this.isEndlessCheckpointOpen()) return;
    SoundManager.play('uiConfirm');
    this.gameScene.continueEndlessAfterCheckpoint();
  }

  private extractEndlessRun(): void {
    if (!this.isEndlessCheckpointOpen()) return;
    SoundManager.play('uiConfirm');
    this.gameScene.finishEndlessAtCheckpoint();
  }

  private createPauseMenuItem(
    y: number,
    label: string,
    shortcut: string,
    onSelect: () => void,
  ): PauseMenuItem {
    const box = this.add.rectangle(GAME_WIDTH / 2, y, 300, 50, 0x1d1d24);
    box.setStrokeStyle(3, 0x0f0e13);
    const text = this.add.text(GAME_WIDTH / 2 - 18, y, label, {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '25px',
      color: '#f4eedd',
    }).setOrigin(0.5);
    const key = this.add.text(GAME_WIDTH / 2 + 132, y, `[${shortcut}]`, {
      fontFamily: UI_FONT_FAMILY,
      fontSize: '14px',
      color: '#fbc02d',
    }).setOrigin(1, 0.5);

    const paint = (hovered: boolean): void => {
      box.fillColor = hovered ? 0xfbc02d : 0x1d1d24;
      text.setColor(hovered ? '#0f0e13' : '#f4eedd');
      key.setColor(hovered ? '#5c4a12' : '#fbc02d');
    };

    box.setInteractive({ useHandCursor: true })
      .on('pointerover', () => {
        paint(true);
        SoundManager.play('uiMove');
      })
      .on('pointerout', () => paint(false))
      .on('pointerup', onSelect, this);

    return { objects: [box, text, key], label: text, paint };
  }

  /** 暂停菜单第一项。菜单未打开时忽略，避免数字键在战斗中误触。 */
  private resumeRun(): void {
    if (!this.isPauseMenuOpen()) return;
    SoundManager.play('uiConfirm');
    this.gameScene.resumeFromMenu();
  }

  private toggleAudio(): void {
    if (!this.isPauseMenuOpen()) return;
    const enabled = SoundManager.toggleEnabled();
    this.refreshPauseAudioLabel();
    if (enabled) SoundManager.play('uiConfirm');
  }

  private refreshPauseAudioLabel(): void {
    if (!this.pauseAudioText) return;
    this.pauseAudioText.setText(`声音 ${SoundManager.isEnabled() ? '开启' : '关闭'}`);
  }

  /** 暂停菜单第二项：挂起本局回到主页，战局由主页的「继续游戏」接回。 */
  private leaveToMainMenu(): void {
    if (!this.isPauseMenuOpen()) return;
    SoundManager.play('uiConfirm');
    this.gameScene.suspendToMainMenu();
  }

  private isPauseMenuOpen(): boolean {
    return this.gameScene.getPauseReason() === 'menu';
  }

  private createDangerOverlay(): void {
    const top = this.add.rectangle(GAME_WIDTH / 2, 0, GAME_WIDTH, 44, 0xd32f2f, 1).setOrigin(0.5, 0);
    const bottom = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT, GAME_WIDTH, 64, 0xd32f2f, 1).setOrigin(0.5, 1);
    const left = this.add.rectangle(0, GAME_HEIGHT / 2, 56, GAME_HEIGHT, 0xd32f2f, 1).setOrigin(0, 0.5);
    const right = this.add.rectangle(GAME_WIDTH, GAME_HEIGHT / 2, 56, GAME_HEIGHT, 0xd32f2f, 1).setOrigin(1, 0.5);
    this.dangerEdges = [top, bottom, left, right];
    for (const edge of this.dangerEdges) {
      edge.setAlpha(0);
    }
  }

  private refresh(): void {
    const state = this.gameScene.getState();
    const itemId = state.player.currentItemId;
    const itemCount = itemId ? state.player.items[itemId] ?? 0 : 0;
    const itemLabel = itemId ? ITEMS[itemId as ItemId].name : '无';
    const keybinds = this.gameScene.getKeybinds();
    const healthRatio = state.player.maxHealth > 0 ? state.player.health / state.player.maxHealth : 0;
    const totalWaves = this.gameScene.getWaveTotal();
    const character = getCharacterDef(state.player.characterId);
    const passiveStatus = character.passive.kind === 'lastStand'
      ? state.player.characterPassive.lastStandAvailable ? '余生就绪' : '余生已用'
      : character.passive.kind === 'stationaryCalibration'
        ? state.player.characterPassive.calibrated ? '校准完成' : '校准中'
        : character.passive.name;

    this.refreshAmmoPresentation();
    this.refreshArsenal(true);

    const displayHealth = Math.ceil(state.player.health);
    this.healthText.setText(USE_NARROW_SIDE_HUD
      ? `HP ${displayHealth}/${state.player.maxHealth}`
      : `${displayHealth}/${state.player.maxHealth}`);
    this.characterText
      .setText(`${character.codename} · ${passiveStatus}`)
      .setColor(toHexColor(character.accentColor));
    this.healthFill.width = HEALTH_BAR_WIDTH * Phaser.Math.Clamp(healthRatio, 0, 1);
    this.healthPulseFill.width = HEALTH_BAR_WIDTH;
    this.healthFill.fillColor = healthRatio <= 0.25 ? 0xe33d35 : healthRatio <= 0.55 ? 0xe59a18 : 0xd9574e;

    this.itemText.setText(itemLabel);
    this.itemDetailText.setText(itemId ? `×${itemCount}` : '空');
    this.itemIcon.setVisible(Boolean(itemId));
    if (itemId) this.itemIcon.setTexture(PROP_TEXTURE_KEYS[itemId as ItemId]);
    // 键位角标走 formatKeybind()，改键后自动跟随，不写死 Q/F。
    this.itemUseKeyText.setText(`[${formatKeybind(keybinds.deployItem)}]`);
    this.itemSwitchHintText.setText(`[${formatKeybind(keybinds.nextItem)}] 切换`);

    const modeLabel = this.gameScene.getModeLabel();
    const levelLabel = this.gameScene.getLevelLabel();
    const endlessMeta = this.gameScene.getEndlessWaveMeta();
    this.modeText.setText(USE_SIDE_HUD && !USE_FULL_SIDE_HUD
      ? endlessMeta ? `${modeLabel} · 章节 ${endlessMeta.chapter}` : `${modeLabel} · ${levelLabel}`
      : modeLabel);
    this.levelText.setText(endlessMeta ? `${levelLabel} · C${endlessMeta.chapter}/${endlessMeta.chapterWave}` : levelLabel);
    // 固定关卡与无尽模式共用同一个「WAVE N · 目标」格式：
    // 无尽读 endlessMeta.label，固定关卡读阶段 objective.label，未配置目标的关卡保持原样。
    const waveObjective = this.gameScene.getWaveObjective();
    this.waveText.setText(totalWaves
      ? waveObjective
        ? `WAVE ${state.waveIndex}/${totalWaves} · ${waveObjective.label}`
        : `WAVE ${state.waveIndex}/${totalWaves}`
      : endlessMeta
        ? `WAVE ${state.waveIndex} · ${endlessMeta.label}`
        : `WAVE ${state.waveIndex}`);
    this.scoreText.setText(USE_FULL_SIDE_HUD
      ? `${state.score} 分`
      : `${state.score} 分  ·  强化 ${state.player.activeEnhancements.size}`);
    const enhancementNames = [...state.player.activeEnhancements]
      .map((enhancementId) => ENHANCEMENTS[enhancementId]?.cardTitle)
      .filter((name): name is string => Boolean(name));
    this.enhancementText.setText(USE_FULL_SIDE_HUD
      ? [`强化 ${enhancementNames.length} 项`, ...enhancementNames.slice(-2).map((name) => `▸ ${name}`)].join('\n')
      : `强化 ${enhancementNames.length}`);
    this.refreshLevelProgress(state.waveIndex, totalWaves);
    this.refreshFrenzyPresentation();
    this.refreshCorridorPresentation();
    this.refreshMedicinePresentation(this.time.now);
    this.refreshSkillPresentation();
    this.controlHintText.setText(
      `${formatKeybind(MENU_KEY)} 菜单  ·  ${formatKeybind(keybinds.useSkill)} 技能  ·  ${formatKeybind(keybinds.nextWeapon)}/${formatKeybind(keybinds.prevWeapon)} 切换武器  ·  ${formatKeybind(keybinds.deployItem)} 布置道具`,
    );

    fitTextWidth(this.healthText, USE_NARROW_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : USE_SIDE_HUD ? 80 : 70);
    fitTextWidth(
      this.characterText,
      USE_NARROW_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : USE_SIDE_HUD ? Math.max(64, LEFT_COLUMN_MAX_WIDTH - 86) : 140,
    );
    fitTextWidth(this.itemText, ITEM_COLUMN_MAX_WIDTH);
    // 数量已右对齐到槽内第二行，可用宽度是整条内容宽而不是名称列宽。
    fitTextWidth(this.itemDetailText, USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : ITEM_COLUMN_MAX_WIDTH);
    fitTextWidth(this.itemSwitchHintText, RIGHT_PANEL_TEXT_MAX_WIDTH);
    fitTextWidth(this.modeText, USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : 142);
    fitTextWidth(this.levelText, USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : 150);
    fitTextWidth(this.waveText, USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : 132);
    fitTextWidth(this.scoreText, USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : 160);
    fitTextWidth(this.enhancementText, RIGHT_PANEL_TEXT_MAX_WIDTH);
    fitTextWidth(this.controlHintText, USE_SIDE_HUD ? RIGHT_PANEL_TEXT_MAX_WIDTH : GAME_WIDTH - 48);
  }

  private refreshMedicinePresentation(time: number): void {
    const state = this.gameScene.getState();
    const keybinds = this.gameScene.getKeybinds();
    const activeUse = state.player.medicineUse;
    const overTimeHeal = state.player.overTimeHeal;

    for (const medicineId of MEDICINE_IDS) {
      const slot = this.medicineSlots.get(medicineId);
      if (!slot) continue;
      const def = MEDICINES[medicineId];
      const count = state.player.medicines[medicineId] ?? 0;
      const isUsing = activeUse?.medicineId === medicineId;
      const isOverTimeActive = medicineId === 'energy_drink' && overTimeHeal !== null;
      const isEmpty = count <= 0 && !isUsing && !isOverTimeActive;
      const isUnavailable = !isEmpty
        && !isUsing
        && !isOverTimeActive
        && def.instantHeal > 0
        && state.player.health >= state.player.maxHealth;

      slot.container.setVisible(USE_SIDE_HUD).setAlpha(isEmpty ? 0.35 : 1);
      // 键位角标按列宽减 4px 间隔收口，保证名称起点不被长键名（如 `[F12]`）推走。
      syncFittedText(slot.key, `[${formatKeybind(keybinds[MEDICINE_ACTIONS[medicineId]])}]`, MEDICINE_KEY_COLUMN_WIDTH - 4);
      syncFittedText(slot.name, def.name, resolveMedicineNameMaxWidth(), isUnavailable ? '#777f84' : '#f4eedd');
      // 满血不可用时图标同步转灰：名称变灰但图标仍鲜亮会读成「可用」。
      if (isUnavailable) slot.icon.setTint(0x6d757c);
      else slot.icon.clearTint();
      slot.box.setFillStyle(0x191913, 0.78).setStrokeStyle(
        isUsing ? 2 : 1,
        isUsing ? def.color : 0xfbc02d,
        isUsing ? 0.92 : 0.12,
      );

      if (isUsing && activeUse) {
        const progress = activeUse.durationMs > 0
          ? Phaser.Math.Clamp(activeUse.elapsedMs / activeUse.durationMs, 0, 1)
          : 1;
        slot.progressFill.setVisible(true).setFillStyle(def.color, 0.16);
        slot.progressFill.width = RIGHT_PANEL_TEXT_MAX_WIDTH * progress;
        syncFittedText(slot.count, `${Math.max(0, (activeUse.durationMs - activeUse.elapsedMs) / 1000).toFixed(1)}s`, 40);
      } else {
        slot.progressFill.setVisible(false);
        syncFittedText(
          slot.count,
          isOverTimeActive && overTimeHeal
            ? `${Math.max(1, Math.ceil(overTimeHeal.remainingMs / 1000))}s`
            : `×${count}`,
          40,
        );
      }

      // 饮料持续期间图标缓慢呼吸：原来呼吸的是颜色竖条，竖条已被图标取代，
      // 呼吸通道跟着搬到图标上，保持「持续效果生效中」这一信号不丢。
      const pulseAlpha = isOverTimeActive
        ? 0.62 + (Math.sin(time / 360) + 1) * 0.18
        : 1;
      slot.icon.setAlpha(pulseAlpha);
    }
  }

  private refreshLevelProgress(waveIndex: number, totalWaves: number | null): void {
    const visible = USE_SIDE_HUD && totalWaves !== null && totalWaves > 0;
    this.levelProgressBg.setVisible(visible);
    this.levelProgressFill.setVisible(visible);
    this.levelProgressTicks.clear().setVisible(visible && USE_FULL_SIDE_HUD);
    this.levelProgressLabels.setVisible(visible && USE_FULL_SIDE_HUD);
    this.bossWaveMarkerText.setVisible(visible && this.gameScene.hasBossWave());
    if (!visible || totalWaves === null) return;

    this.levelProgressFill.width = LEVEL_PROGRESS_WIDTH * Phaser.Math.Clamp(waveIndex / totalWaves, 0, 1);
    if (USE_FULL_SIDE_HUD) {
      const tickStep = totalWaves > 12 ? Math.ceil(totalWaves / 8) : 1;
      this.levelProgressTicks.lineStyle(1, 0xf4eedd, 0.36);
      for (let wave = tickStep; wave < totalWaves; wave += tickStep) {
        const x = RIGHT_PANEL_TEXT_LEFT + LEVEL_PROGRESS_WIDTH * wave / totalWaves;
        this.levelProgressTicks.lineBetween(x, LEVEL_PROGRESS_Y - 5, x, LEVEL_PROGRESS_Y + 5);
      }

      const labelSignature = String(totalWaves);
      if (this.levelProgressLabelSignature !== labelSignature) {
        this.levelProgressLabelSignature = labelSignature;
        this.levelProgressLabels.removeAll(true);
        const labelStep = Math.max(1, Math.ceil(totalWaves / 4));
        const labelWaves = new Set<number>([1, totalWaves]);
        for (let wave = 1; wave <= totalWaves; wave += labelStep) labelWaves.add(wave);
        for (const wave of [...labelWaves].sort((a, b) => a - b)) {
          const x = RIGHT_PANEL_TEXT_LEFT + LEVEL_PROGRESS_WIDTH * wave / totalWaves;
          this.levelProgressLabels.add(this.add.text(x, LEVEL_PROGRESS_Y + 8, `W${wave}`, {
            fontFamily: UI_FONT_FAMILY,
            fontSize: '8px',
            color: '#777f84',
          }).setOrigin(0.5, 0));
        }
      }
    }
    this.bossWaveMarkerText
      .setPosition(
        RIGHT_PANEL_TEXT_RIGHT,
        USE_FULL_SIDE_HUD ? LEVEL_PROGRESS_Y - 19 : LEVEL_PROGRESS_Y + 8,
      )
      .setText(USE_FULL_SIDE_HUD ? 'BOSS' : 'B');
  }

  private handleWeaponChanged(): void {
    this.refresh();
    this.showArsenal();
  }

  private showArsenal(duration = ARSENAL_DISPLAY_MS): void {
    this.refreshArsenal(true);
    this.arsenalHideCall?.remove(false);
    this.arsenalHideCall = null;
    this.tweens.killTweensOf(this.arsenalContainer);
    if (USE_SIDE_HUD) {
      this.arsenalContainer.setVisible(true).setAlpha(1).setY(0);
      return;
    }
    if (duration <= 0) {
      this.arsenalContainer.setVisible(false).setAlpha(0);
      return;
    }
    this.arsenalContainer.setVisible(true).setAlpha(0).setY(-4);
    this.tweens.add({
      targets: this.arsenalContainer,
      alpha: 1,
      y: 0,
      duration: 140,
      ease: 'Cubic.Out',
    });
    this.arsenalHideCall = this.time.delayedCall(duration, () => {
      this.tweens.add({
        targets: this.arsenalContainer,
        alpha: 0,
        y: -4,
        duration: 220,
        ease: 'Cubic.In',
        onComplete: () => this.arsenalContainer.setVisible(false),
      });
      this.arsenalHideCall = null;
    });
  }

  private showControlHint(duration = CONTROL_HINT_DISPLAY_MS): void {
    this.controlHintHideCall?.remove(false);
    this.tweens.killTweensOf(this.controlHintText);
    this.controlHintText.setVisible(true).setAlpha(0);
    this.tweens.add({ targets: this.controlHintText, alpha: 1, duration: 180 });
    this.controlHintHideCall = this.time.delayedCall(duration, () => {
      this.tweens.add({
        targets: this.controlHintText,
        alpha: 0,
        duration: 280,
        onComplete: () => this.controlHintText.setVisible(false),
      });
      this.controlHintHideCall = null;
    });
  }

  /** 弹药详情行每帧刷新，文案长度差别大，统一在这里收缩宽度。 */
  private setAmmoDetail(text: string): void {
    syncFittedText(this.ammoDetailText, text, LEFT_COLUMN_MAX_WIDTH);
  }

  private refreshAmmoPresentation(): void {
    const state = this.gameScene.getState();
    // 必须读强化后的定义，否则「连射改造」「加长弹匣」这类卡在 HUD 上不会体现。
    const weapon = EnhancementManager.resolveWeaponDef(
      state.player.currentWeaponId,
      state.player.activeEnhancements,
    );
    const ammoInMag = state.player.ammoInMag[state.player.currentWeaponId] ?? 0;
    const ammoReserve = weapon.infiniteAmmo || state.mode === 'corridor' || isDeveloperCheatEnabled()
      ? '∞'
      : state.player.ammoReserve[weapon.ammoType] ?? 0;
    const reload = this.gameScene.getWeaponReloadStatus();
    const compactSideHud = USE_SIDE_HUD && !USE_FULL_SIDE_HUD;
    // 负重必须写清扣了多少，否则「移速变慢」会被误读成掉帧或输入丢失。
    // 两种形态：宽屏挂在详情行末尾，压缩档独占详情行——压缩档把弹药信息上提到了
    // `ammoText`，详情行本来就是空的，正好用来承载负重，不必新增一行或挤压现有文字。
    // `full` 档要求 260px 侧栏（约 2.5:1 超宽屏），普通 16:9 一律走压缩档，
    // 所以只做宽屏形态等于绝大多数玩家看不到这个数字。
    const load = this.gameScene.getWeaponMobility().load;
    const loadLine = load > 0.005 ? `负重 -${Math.round(load * 100)}%` : '';
    const loadTag = loadLine ? ` · ${loadLine}` : '';

    // 每帧都会走这里：仅在文案或宽度变化时收缩，避免长武器名顶到弹药数上同时消除无效重绘。
    syncFittedText(this.weaponText, weapon.name, USE_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : LEFT_COLUMN_MAX_WIDTH - 76);

    if (reload) {
      // 逐发填装的进度条读弹匣填充度而不是单发计时：玩家关心的是「现在有几发能打」，
      // 而不是当前这一发装到哪了。
      if (weapon.reloadMode === 'shell') {
        if (compactSideHud) {
          syncFittedText(this.ammoText, `装填 ${ammoInMag}/${weapon.magazineSize}`, LEFT_COLUMN_MAX_WIDTH, '#58c9dd');
          this.setAmmoDetail(loadLine);
        } else {
          syncFittedText(this.ammoText, `${ammoInMag}/${weapon.magazineSize}`, USE_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : 76, '#58c9dd');
          this.setAmmoDetail(`逐发装填 ${ammoInMag}/${weapon.magazineSize} · 开火可打断${loadTag}`);
        }
        this.ammoProgressFill.fillColor = 0x58c9dd;
        this.ammoProgressFill.width = AMMO_BAR_WIDTH * Phaser.Math.Clamp(
          weapon.magazineSize > 0 ? ammoInMag / weapon.magazineSize : 0,
          0,
          1,
        );
        return;
      }
      if (compactSideHud) {
        syncFittedText(this.ammoText, `换弹 ${(reload.remaining / 1000).toFixed(1)}s`, LEFT_COLUMN_MAX_WIDTH, '#58c9dd');
        this.setAmmoDetail(loadLine);
      } else {
        syncFittedText(this.ammoText, `${ammoInMag}/${weapon.magazineSize}`, USE_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : 76, '#58c9dd');
        this.setAmmoDetail(`换弹中 · ${(reload.remaining / 1000).toFixed(1)} s${loadTag}`);
      }
      this.ammoProgressFill.fillColor = 0x58c9dd;
      this.ammoProgressFill.width = AMMO_BAR_WIDTH * reload.progress;
      return;
    }

    const ammoRatio = weapon.magazineSize > 0 ? ammoInMag / weapon.magazineSize : 0;
    const ammoColor = ammoInMag <= 0 ? '#ff7668' : ammoRatio <= 0.25 ? '#fbc02d' : '#f4eedd';
    syncFittedText(
      this.ammoText,
      compactSideHud ? `${ammoInMag}/${weapon.magazineSize} · 备${ammoReserve}` : `${ammoInMag}/${weapon.magazineSize}`,
      USE_SIDE_HUD ? LEFT_COLUMN_MAX_WIDTH : 76,
      ammoColor,
    );
    this.setAmmoDetail(compactSideHud ? loadLine : `备用 ${ammoReserve} · ${weapon.auto ? '连发' : '点射'}${loadTag}`);
    this.ammoProgressFill.width = AMMO_BAR_WIDTH * Phaser.Math.Clamp(ammoRatio, 0, 1);
    if (ammoInMag <= 0) {
      this.ammoProgressFill.fillColor = 0xe34f42;
    } else if (ammoRatio <= 0.25) {
      this.ammoProgressFill.fillColor = 0xe59a18;
    } else {
      this.ammoProgressFill.fillColor = 0x65c694;
    }
  }

  private refreshArsenal(allowReactivationHighlight: boolean): void {
    const state = this.gameScene.getState();
    const slotLimit = state.mode === 'level' ? getCampaignSlotLimit(state.levelId) : MAX_WEAPON_LOADOUT_SIZE;
    const statuses = this.gameScene.getWeaponStatuses();
    const currentStatus = statuses.find((status) => status.weaponId === state.player.currentWeaponId);
    const currentWeaponEmpty = currentStatus !== undefined && !currentStatus.usable;
    this.layoutArsenal(statuses.length);

    this.arsenalSlots.forEach((slot, index) => {
      const status = statuses[index];
      if (!status) {
        if (!USE_SIDE_HUD) {
          slot.container.setVisible(false);
          return;
        }
        slot.container.setVisible(true).setAlpha(0.58);
        slot.image.setVisible(false);
        syncText(slot.index, String(index + 1), '#666d72');
        syncText(slot.name, index >= slotLimit ? '未开放' : '空槽', '#777f84');
        syncFittedText(slot.ammo, index >= slotLimit ? '后续章节解锁' : '待编入', ARSENAL_SLOT_TEXT_WIDTH, '#5f666b');
        slot.reloadBg.setVisible(false);
        slot.reloadFill.setVisible(false);
        slot.box.setFillStyle(0x191b20, 0.72).setStrokeStyle(1, 0xf4eedd, 0.12);
        return;
      }
      slot.container.setVisible(true);

      const weaponId = status.weaponId;
      const weapon = WEAPONS[weaponId];
      const isCurrent = weaponId === state.player.currentWeaponId;
      const textureKey = GAME_WEAPON_TEXTURE_KEYS[weaponId];
      slot.image.setVisible(true);
      if (slot.image.texture.key !== textureKey) {
        slot.image.setTexture(textureKey);
      }
      const imageScale = Math.min(
        ARSENAL_IMAGE_MAX_WIDTH / slot.image.width,
        ARSENAL_IMAGE_MAX_HEIGHT / slot.image.height,
      );
      slot.image.setScale(imageScale).setAlpha(status.usable ? 1 : 0.25);
      syncFittedText(
        slot.name,
        index === 0 ? `锁 · ${weapon.name}` : weapon.name,
        ARSENAL_SLOT_TEXT_WIDTH,
        isCurrent ? '#0f0e13' : status.usable ? '#f4eedd' : '#8e8b88',
      );
      syncFittedText(
        slot.ammo,
        `${status.ammoInMag}/${status.infiniteAmmo ? '∞' : status.ammoReserve}`,
        ARSENAL_SLOT_TEXT_WIDTH,
        isCurrent ? '#31302d' : status.usable ? '#c4c8cb' : '#ff7668',
      );
      syncText(
        slot.index,
        String(index + 1),
        isCurrent ? '#0f0e13' : index === 0 ? '#58c9dd' : status.usable ? '#aab2b8' : '#777575',
      );

      if (isCurrent && !status.usable) {
        slot.box.setFillStyle(0x9f3a32, 0.78).setStrokeStyle(3, 0xfbc02d, 0.95);
      } else if (isCurrent) {
        slot.box.setFillStyle(0xfbc02d, 0.96).setStrokeStyle(3, 0x0f0e13, 0.95);
      } else if (status.usable && currentWeaponEmpty) {
        slot.box.setFillStyle(0x183038, 0.96).setStrokeStyle(2, 0x58c9dd, 0.9);
      } else if (status.usable) {
        slot.box.setFillStyle(0x23252b, 0.96).setStrokeStyle(1, 0xf4eedd, 0.22);
      } else {
        slot.box.setFillStyle(0x2b2325, 0.82).setStrokeStyle(1, 0xb9473e, 0.55);
      }

      slot.reloadBg.setVisible(status.reloading);
      slot.reloadFill.setVisible(status.reloading);
      slot.reloadFill.width = ARSENAL_SLOT_TEXT_WIDTH * status.reloadProgress;

      const previousUsable = this.previousWeaponUsability.get(weaponId);
      if (allowReactivationHighlight && previousUsable === false && status.usable) {
        this.tweens.killTweensOf(slot.container);
        slot.container.setAlpha(0.45);
        this.tweens.add({ targets: slot.container, alpha: 1, duration: 240, ease: 'Cubic.Out' });
      } else if (!this.tweens.isTweening(slot.container)) {
        slot.container.setAlpha(1);
      }
      this.previousWeaponUsability.set(weaponId, status.usable);
    });
  }

  private refreshBossStatus(): void {
    const boss = this.gameScene.getBossStatus();
    if (!boss) {
      this.bossPanel.setVisible(false);
      return;
    }
    this.bossPanel.setVisible(true);
    const phaseLabel = boss.phase && boss.totalPhases && boss.phaseLabel
      ? `  //  P${boss.phase}/${boss.totalPhases} ${boss.phaseLabel}`
      : '';
    // 紧凑侧栏按语义分行，避免完整标题被宽度适配缩成不可读的细线。
    const compactTitle = phaseLabel
      ? `${boss.name}\nBOSS P${boss.phase}/${boss.totalPhases}\n${boss.phaseLabel}`
      : `BOSS\n${boss.name}`;
    const nextTitle = USE_SIDE_HUD && !USE_FULL_SIDE_HUD ? compactTitle : `BOSS  //  ${boss.name}${phaseLabel}`;
    const bossMaxWidth = USE_SIDE_HUD ? RIGHT_PANEL_WIDTH - 20 : 360;
    if (this.bossNameText.text !== nextTitle) {
      this.bossNameText.setText(nextTitle);
      fitTextWidth(this.bossNameText, bossMaxWidth);
    }
    const ratio = boss.maxHealth > 0 ? Phaser.Math.Clamp(boss.health / boss.maxHealth, 0, 1) : 0;
    this.bossHealthFill.width = BOSS_HEALTH_WIDTH * ratio;
    this.bossHealthFill.fillColor = boss.phase && boss.phase > 1 ? 0xf57f17 : 0xd94a3a;
    const recoveryText = boss.recovery.active
      ? boss.recovery.damageMultiplier > 1
        ? `破甲×${boss.recovery.damageMultiplier.toFixed(2)} ${(boss.recovery.remaining / 1000).toFixed(1)}s`
        : `反击 ${(boss.recovery.remaining / 1000).toFixed(1)}s`
      : '';
    if (this.bossRecoveryText.text !== recoveryText) {
      this.bossRecoveryText.setText(recoveryText);
      fitTextWidth(this.bossRecoveryText, bossMaxWidth);
    }
  }

  private showWaveAnnouncement(payload: WaveAnnouncementPayload, totalDuration = 1420): void {
    this.activeAnnouncement = { ...payload };
    this.announcementTitle.setText(payload.title);
    this.announcementSubtitle.setText(payload.subtitle);
    const announcementTop = Math.min(72, this.announcementTitle.y - this.announcementTitle.height / 2 - 10);
    this.announcementSubtitle.y = Math.max(128, this.announcementTitle.y + this.announcementTitle.height / 2 + 12);
    const announcementHeight = Math.max(108, this.announcementSubtitle.y + this.announcementSubtitle.height + 12 - announcementTop);
    this.announcementBg.setSize(430, announcementHeight);
    this.announcementBg.y = announcementTop + announcementHeight / 2;
    this.announcementBg.fillColor = payload.accent === 0xff6f4a ? 0x24130f : 0xf4eedd;
    this.announcementTitle.setColor(payload.accent === 0xff6f4a ? '#fff0e6' : '#0f0e13');
    this.announcementTitle.setStroke(payload.accent === 0xff6f4a ? '#ff9f76' : '#fbc02d', 3);
    this.announcementSubtitle.setColor(payload.accent === 0xff6f4a ? '#ffd7c9' : '#39424b');

    this.tweens.killTweensOf(this.announcementContainer);
    this.announcementTween = null;
    this.announcementContainer.setAlpha(0);
    this.announcementContainer.setScale(0.92);
    this.announcementContainer.y = -24;

    const fadeDuration = Math.min(260, Math.max(1, Math.floor(totalDuration / 2)));
    const holdDuration = Math.max(0, totalDuration - fadeDuration * 2);
    this.announcementTween = this.tweens.add({
      targets: this.announcementContainer,
      alpha: 1,
      scale: 1,
      y: 0,
      ease: 'Back.Out',
      duration: fadeDuration,
      hold: holdDuration,
      yoyo: true,
      onYoyo: () => {
        this.announcementContainer.y = 0;
      },
      onComplete: () => {
        this.activeAnnouncement = null;
        this.announcementTween = null;
      },
    });
    if (this.gameScene.getPauseReason() !== null) this.announcementTween.pause();
  }

  private showCombatAlert(payload: CombatAlert): void {
    if (!shouldPresentCombatAlert(this.activeCombatAlert, payload)) return;

    const style = COMBAT_ALERT_STYLES[payload.tone];
    this.activeCombatAlert = payload;
    this.combatAlertBg.fillColor = style.background;
    this.combatAlertBg.setStrokeStyle(3, style.accent, 0.95);
    this.combatAlertTitle.setText(payload.title).setColor(style.title);
    this.combatAlertSubtitle.setText(payload.subtitle).setColor(style.subtitle);
    fitTextWidth(this.combatAlertTitle, COMBAT_ALERT_WIDTH - 44);
    fitTextWidth(this.combatAlertSubtitle, COMBAT_ALERT_WIDTH - 44);

    this.tweens.killTweensOf(this.combatAlertContainer);
    this.combatAlertTween = null;
    this.combatAlertContainer.setVisible(true);
    this.combatAlertContainer.setAlpha(0);
    this.combatAlertContainer.y = -8;

    const fadeDuration = Math.min(130, Math.max(1, Math.floor(payload.duration / 2)));
    const holdDuration = Math.max(0, payload.duration - fadeDuration * 2);
    this.combatAlertTween = this.tweens.add({
      targets: this.combatAlertContainer,
      alpha: 1,
      y: 0,
      duration: fadeDuration,
      hold: holdDuration,
      yoyo: true,
      ease: 'Cubic.Out',
      onComplete: () => {
        this.combatAlertContainer.setVisible(false);
        this.activeCombatAlert = null;
        this.combatAlertTween = null;
      },
    });

    if (this.gameScene.getPauseReason() !== null) {
      this.combatAlertTween.pause();
    }
  }

  /** 连杀计数。0 时整块隐藏，避免非战斗状态留一个空标签。 */
  private showKillStreak(streak: number): void {
    this.currentKillStreak = streak;
    this.refreshKillStreakPresentation(true);
  }

  private refreshKillStreakPresentation(animate: boolean): void {
    const overdrive = this.gameScene.getEndlessOverdriveStatus();
    if (this.currentKillStreak <= 1 && !overdrive) {
      this.killStreakLabel.setVisible(false);
      this.killStreakText.setVisible(false);
      this.tweens.killTweensOf(this.killStreakText);
      this.killStreakTween = null;
      return;
    }

    // 全量侧栏加入药品区后，连杀与开局提示共用底部纵向空间；进入战斗即收起临时提示。
    if (this.controlHintText.visible) {
      this.controlHintHideCall?.remove(false);
      this.controlHintHideCall = null;
      this.tweens.killTweensOf(this.controlHintText);
      this.controlHintText.setVisible(false).setAlpha(0);
    }
    this.killStreakLabel.setVisible(true);
    this.killStreakText.setVisible(true);
    syncText(
      this.killStreakLabel,
      overdrive
        ? `${overdrive.label} ×${overdrive.multiplier.toFixed(2)}${overdrive.ammoFree ? ' · 免耗' : ''} · ${(overdrive.remaining / 1000).toFixed(1)}s`
        : '连杀',
      overdrive ? toHexColor(overdrive.color) : '#8d9298',
    );
    syncText(
      this.killStreakText,
      this.currentKillStreak > 1
        ? `×${this.currentKillStreak}`
        : `火力 ×${overdrive?.multiplier.toFixed(2) ?? '1.00'}`,
      toHexColor(overdrive?.color ?? resolveKillStreakColor(this.currentKillStreak)),
    );

    if (!animate) return;

    this.tweens.killTweensOf(this.killStreakText);
    this.killStreakText.setScale(1.3);
    this.killStreakTween = this.tweens.add({
      targets: this.killStreakText,
      scale: 1,
      duration: 150,
      ease: 'Back.Out',
      // 和另外四条播报补间保持同一约定：播完立刻交还引用。
      // 这条只有 150ms，连杀期间字段几乎一直指着一具已销毁的补间，
      // 曾是「拾取强化包整局卡死」的直接来源。
      onComplete: () => {
        this.killStreakTween = null;
      },
    });

    if (this.gameScene.getPauseReason() !== null) {
      this.killStreakTween.pause();
    }
  }

  private showKillStreakMilestone(payload: KillStreakMilestonePayload, totalDuration = 980): void {
    this.activeMilestone = { ...payload };
    this.milestoneText.setText(payload.label);
    this.milestoneText.setColor(`#${payload.color.toString(16).padStart(6, '0')}`);

    this.tweens.killTweensOf(this.milestoneText);
    this.milestoneTween = null;
    this.milestoneText.setVisible(true);
    this.milestoneText.setAlpha(0);
    this.milestoneText.setScale(0.6);
    const fadeDuration = Math.min(180, Math.max(1, Math.floor(totalDuration / 2)));
    const holdDuration = Math.max(0, totalDuration - fadeDuration * 2);
    this.milestoneTween = this.tweens.add({
      targets: this.milestoneText,
      alpha: 1,
      scale: 1,
      duration: fadeDuration,
      hold: holdDuration,
      yoyo: true,
      ease: 'Back.Out',
      onComplete: () => {
        this.milestoneText.setVisible(false);
        this.activeMilestone = null;
        this.milestoneTween = null;
      },
    });

    if (this.gameScene.getPauseReason() !== null) {
      this.milestoneTween.pause();
    }
  }

  private showPickupToast(payload: PickupToastPayload, totalDuration = 980): void {
    this.activePickupToast = { ...payload };
    this.pickupToastBg.setStrokeStyle(3, payload.accent, 0.95);
    this.pickupToastText.setText(payload.title);
    this.pickupToastBg.setSize(
      Math.max(320, Math.min(GAME_WIDTH - 80, this.pickupToastText.width + 32)),
      Math.max(42, this.pickupToastText.height + 18),
    );
    this.tweens.killTweensOf(this.pickupToastContainer);
    this.pickupToastTween = null;
    this.pickupToastContainer.setVisible(true);
    this.pickupToastContainer.setAlpha(0);
    this.pickupToastContainer.y = 0;
    const fadeDuration = Math.min(180, Math.max(1, Math.floor(totalDuration / 2)));
    const holdDuration = Math.max(0, totalDuration - fadeDuration * 2);
    this.pickupToastTween = this.tweens.add({
      targets: this.pickupToastContainer,
      alpha: 1,
      y: -24,
      duration: fadeDuration,
      hold: holdDuration,
      yoyo: true,
      onComplete: () => {
        this.pickupToastContainer.setVisible(false);
        this.activePickupToast = null;
        this.pickupToastTween = null;
      },
    });

    if (this.gameScene.getPauseReason() !== null) {
      this.pickupToastTween.pause();
    }
  }

  /**
   * 冻结/恢复五条播报补间。
   *
   * 这些字段保存的是「上一次播放留下的引用」，播完之后 Phaser 会把补间移出
   * TweenManager 并清掉它的内部引用；此时再调用 `pause()` 会在补间内部
   * 派发 `onPause` 时读到 null 而抛 TypeError。
   *
   * 这个抛出点极其致命：调用链是 `GameScene.setPause` → `pauseChanged` 事件 → 本方法，
   * 异常会把 `setPause` 整个打断。拾取强化包时的表现是——战场已经冻结、
   * 抽卡场景却还没来得及启动，而只有抽卡场景能发 `CARD_SELECTED_EVENT` 解冻，
   * 于是整局永久卡死。排查过程见 `questions/2026-08-22-强化卡拾取卡死.md`。
   *
   * 存活判定复用本文件 `getTweenRemaining` 的同一套口径：播完的补间既不 playing 也不 paused。
   * 顺手把失效引用清空，避免同一具尸体被反复探测。
   */
  private setBroadcastTweensPaused(paused: boolean): void {
    this.announcementTween = setTweenPaused(this.announcementTween, paused);
    this.combatAlertTween = setTweenPaused(this.combatAlertTween, paused);
    this.pickupToastTween = setTweenPaused(this.pickupToastTween, paused);
    this.killStreakTween = setTweenPaused(this.killStreakTween, paused);
    this.milestoneTween = setTweenPaused(this.milestoneTween, paused);
  }

  private syncPauseOverlay(reason: PauseReason | null): void {
    this.tweens.killTweensOf(this.pauseOverlay);
    if (reason !== null) {
      this.setBroadcastTweensPaused(true);
    } else {
      this.setBroadcastTweensPaused(false);
      this.refreshAmmoPresentation();
    }

    // ESC 菜单与无尽章间检查点各自独占覆盖层；抽卡自带独立场景，不叠加菜单。
    if (reason === 'endlessCheckpoint') {
      this.pauseOverlay.setVisible(false);
      this.pauseOverlay.setAlpha(0);
      const status = this.gameScene.getEndlessCheckpointStatus();
      if (status) {
        this.endlessCheckpointTitle.setText(`第 ${status.chapter} 章已肃清`);
        this.endlessCheckpointSummary.setText(
          `已完成第 ${status.waveNumber} 波 · 得分 ${status.score} · 击杀 ${status.kills} · 已选强化 ${status.enhancements}`,
        );
        fitTextWidth(this.endlessCheckpointSummary, 440);
      }
      for (const item of this.endlessCheckpointItems) {
        item.paint(false);
      }
      this.endlessCheckpointOverlay.setVisible(true);
      this.endlessCheckpointOverlay.setAlpha(1);
      this.children.bringToTop(this.endlessCheckpointOverlay);
      return;
    }

    this.endlessCheckpointOverlay.setVisible(false);
    this.endlessCheckpointOverlay.setAlpha(0);

    if (reason !== 'menu') {
      this.pauseOverlay.setVisible(false);
      this.pauseOverlay.setAlpha(0);
      if (reason === 'cardSelection' && this.scene.isActive(SCENES.cardSelection)) {
        this.scene.bringToTop(SCENES.cardSelection);
      }
      return;
    }

    for (const item of this.pauseMenuItems) {
      item.paint(false);
    }
    this.refreshPauseAudioLabel();
    this.pauseOverlay.setVisible(true);
    this.pauseOverlay.setAlpha(1);
    this.children.bringToTop(this.pauseOverlay);
  }

  private handleShutdown(): void {
    this.unsubscribeHudLayout?.();
    this.unsubscribeHudLayout = null;
    this.events.off(Phaser.Scenes.Events.WAKE, this.handleHudWake, this);
    this.arsenalHideCall?.remove(false);
    this.arsenalHideCall = null;
    this.controlHintHideCall?.remove(false);
    this.controlHintHideCall = null;
    for (const eventName of HUD_STATE_EVENTS) {
      this.gameScene.events.off(eventName, this.refresh, this);
    }
    this.gameScene.events.off(EVENTS.weaponChanged, this.handleWeaponChanged, this);
    this.gameScene.events.off(EVENTS.waveAnnounced, this.showWaveAnnouncement, this);
    this.gameScene.events.off(EVENTS.combatAlert, this.showCombatAlert, this);
    this.gameScene.events.off(EVENTS.pickupCollected, this.showPickupToast, this);
    this.gameScene.events.off(EVENTS.pauseChanged, this.syncPauseOverlay, this);
    this.gameScene.events.off(EVENTS.killStreakChanged, this.showKillStreak, this);
    this.gameScene.events.off(EVENTS.killStreakMilestone, this.showKillStreakMilestone, this);
    if (!this.pendingLayoutSnapshot) {
      this.pendingLayoutGameState = null;
      this.layoutDirtyWhileSleeping = false;
      this.activeAnnouncement = null;
      this.activeCombatAlert = null;
      this.activePickupToast = null;
      this.activeMilestone = null;
      this.currentKillStreak = 0;
    }
  }
}
