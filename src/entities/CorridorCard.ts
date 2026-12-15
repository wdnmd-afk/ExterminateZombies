import Phaser from 'phaser';
import { DEPTH } from '../constants';
import { CORRIDOR_CARDS, CORRIDOR_CARD_CULL_X, type CorridorCardDef, type CorridorCardKind, type CorridorRewardLane } from '../config/corridor';
import { UI_FONT_FAMILY } from '../ui/fonts';
import { CORRIDOR_CHOICE_DRIFT_SPEED } from '../config/corridorBuilds';
import type { CorridorChoiceOffer } from '../systems/CorridorChoiceRules';

const CARD_WIDTH = 96;
const CARD_HEIGHT = 112;
const HP_BAR_WIDTH = 72;
const HP_BAR_HEIGHT = 5;

/**
 * 通道模式漂移卡片。
 *
 * 程序绘制(CardSelectionScene 同款 Graphics + Text 思路),零新图片素材。
 * 卡片有 HP:玩家必须把它打爆才能在下一帧拿走内容;漏看则飘出左缘消失。
 * 结构与 `Prop` 同一套「池化容器 + arcade body + applyDamage」约定。
 */
export class CorridorCard extends Phaser.GameObjects.Container {
  declare body: Phaser.Physics.Arcade.Body;

  def!: CorridorCardDef;
  kind!: CorridorCardKind;
  lane: CorridorRewardLane = 'item';
  hp = 0;
  maxHp = 0;
  choiceId: number | null = null;
  offer: CorridorChoiceOffer | null = null;

  private frame: Phaser.GameObjects.Graphics;
  private titleText: Phaser.GameObjects.Text;
  private subtitleText: Phaser.GameObjects.Text;
  private hpBack: Phaser.GameObjects.Rectangle;
  private hpFill: Phaser.GameObjects.Rectangle;
  private hpText: Phaser.GameObjects.Text;
  private choiceText: Phaser.GameObjects.Text;
  /** 脏检查缓存，避免高射速命中同一卡片时对无变化的整数血量反复触发 Canvas 重绘。 */
  private lastHpText = '';
  private lastHpColor: number | null = null;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);

    this.frame = scene.add.graphics();
    this.titleText = scene.add.text(0, -22, '', {
      fontFamily: UI_FONT_FAMILY, fontSize: '14px', color: '#f4eedd', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.subtitleText = scene.add.text(0, 2, '', {
      fontFamily: UI_FONT_FAMILY, fontSize: '10px', color: '#bdb8af',
      align: 'center', wordWrap: { width: CARD_WIDTH - 12, useAdvancedWrap: true },
    }).setOrigin(0.5, 0);
    this.hpBack = scene.add.rectangle(0, -CARD_HEIGHT / 2 - 9, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x111116, 0.9);
    this.hpFill = scene.add.rectangle(0, -CARD_HEIGHT / 2 - 9, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0xfbc02d);
    this.hpFill.setOrigin(0, 0.5).setPosition(-HP_BAR_WIDTH / 2, -CARD_HEIGHT / 2 - 9);
    this.hpText = scene.add.text(0, -CARD_HEIGHT / 2 - 25, '', {
      fontFamily: UI_FONT_FAMILY, fontSize: '11px', color: '#f4eedd',
    }).setOrigin(0.5);
    this.choiceText = scene.add.text(0, CARD_HEIGHT / 2 + 14, '', { fontFamily: UI_FONT_FAMILY, fontSize: '11px', color: '#e7e1cd', stroke: '#11151a', strokeThickness: 3 }).setOrigin(0.5);

    this.add([
      this.hpBack,
      this.hpFill,
      this.hpText,
      this.frame,
      this.titleText,
      this.subtitleText,
      this.choiceText,
    ]);
    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setDepth(DEPTH.pickup);
    this.setActive(false);
    this.setVisible(false);
    this.body.enable = false;
  }

  spawn(x: number, y: number, kind: CorridorCardKind, health = CORRIDOR_CARDS[kind].hp, lane: CorridorRewardLane = kind === 'ally' ? 'ally' : 'item', choice?: { id: number; offer: CorridorChoiceOffer }): void {
    this.kind = kind;
    this.lane = lane;
    this.choiceId = choice?.id ?? null;
    this.offer = choice ? { ...choice.offer } : null;
    const def = CORRIDOR_CARDS[kind] as CorridorCardDef;
    this.def = def;
    this.maxHp = Number.isFinite(health) && health > 0 ? health : def.hp;
    this.hp = this.maxHp;
    this.lastHpText = '';
    this.lastHpColor = null;

    this.setPosition(x, y);
    this.frame.setAlpha(1);
    this.paint();

    this.setActive(true);
    this.setVisible(true);
    this.body.enable = true;
    this.body.reset(x, y);
    this.body.setSize(CARD_WIDTH, CARD_HEIGHT);
    this.body.setCircle(Math.max(CARD_WIDTH, CARD_HEIGHT) / 2, -CARD_WIDTH / 2, -CARD_HEIGHT / 2);
    this.body.setImmovable(true);
    this.body.setAllowGravity(false);
    this.body.setVelocityX(-(choice ? CORRIDOR_CHOICE_DRIFT_SPEED : def.driftSpeed));
  }

  replaceReward(kind: CorridorCardKind, health: number): void {
    if (!this.active || this.kind === kind || this.hp <= 0) return;
    const ratio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.kind = kind;
    this.def = CORRIDOR_CARDS[kind];
    this.offer = null;
    this.maxHp = health;
    this.hp = Math.max(1, Math.ceil(health * ratio));
    this.body.setVelocityX(-(this.choiceId === null ? this.def.driftSpeed : CORRIDOR_CHOICE_DRIFT_SPEED));
    this.paint();
  }

  /** 被子弹命中。返回 true 表示 HP 耗尽,应立即结算内容。 */
  applyDamage(amount: number): boolean {
    if (!this.active || this.hp <= 0 || !Number.isFinite(amount) || amount <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.scene.tweens.killTweensOf(this.frame);
    this.scene.tweens.add({ targets: this.frame, alpha: 0.35, duration: 40, yoyo: true });
    this.paintHp();
    return this.hp <= 0;
  }

  /** 漂移推进。返回 true 表示已飘出左缘,该卡作废。 */
  tick(): boolean {
    if (!this.active) return false;
    return this.x < CORRIDOR_CARD_CULL_X;
  }

  despawn(): void {
    this.scene.tweens.killTweensOf(this.frame);
    this.lastHpText = '';
    this.lastHpColor = null;
    this.setActive(false);
    this.setVisible(false);
    this.body.enable = false;
    this.body.stop();
  }

  private paint(): void {
    this.paintHp();
    this.frame.clear();
    const accent = this.offer?.accent ?? this.def.accent;
    this.frame.fillStyle(0x14141a, 0.94);
    this.frame.fillRoundedRect(-CARD_WIDTH / 2, -CARD_HEIGHT / 2, CARD_WIDTH, CARD_HEIGHT, 10);
    this.frame.lineStyle(2, accent, 0.9);
    this.frame.strokeRoundedRect(-CARD_WIDTH / 2, -CARD_HEIGHT / 2, CARD_WIDTH, CARD_HEIGHT, 10);
    this.frame.lineStyle(1, accent, 0.25);
    this.frame.strokeRoundedRect(-CARD_WIDTH / 2 + 4, -CARD_HEIGHT / 2 + 4, CARD_WIDTH - 8, CARD_HEIGHT - 8, 7);
    this.titleText.setText(this.offer?.title ?? this.def.title).setColor('#f4eedd');
    this.subtitleText.setText(this.offer?.description ?? this.def.subtitle);
    this.choiceText.setText(this.choiceId === null ? '' : `二选一 #${this.choiceId}`).setVisible(this.choiceId !== null);
  }

  private paintHp(): void {
    const ratio = this.maxHp > 0 ? Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1) : 0;
    const nextText = `${Math.ceil(this.hp)} / ${Math.ceil(this.maxHp)}`;
    if (this.lastHpText !== nextText) {
      this.lastHpText = nextText;
      this.hpText.setText(nextText);
    }
    const nextColor = this.offer?.accent ?? this.def?.accent ?? 0xfbc02d;
    if (this.lastHpColor !== nextColor) {
      this.lastHpColor = nextColor;
      this.hpFill.setFillStyle(nextColor);
    }
    this.hpFill.width = Math.max(0, HP_BAR_WIDTH * ratio);
  }
}
