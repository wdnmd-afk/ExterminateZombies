import Phaser from 'phaser';
import { CORRIDOR_ALLY, CORRIDOR_MAX_ALLIES } from '../config/corridor';
import { getCharacterDef, type CharacterId } from '../config/characters';
import { CORRIDOR_ALLY_ROLES, CORRIDOR_ALLY_ROLE_LIMIT, nextCorridorAllyRole, type CorridorAllyRole } from '../config/corridorBuilds';
import type { WeaponId } from '../config/weapons';
import { isBossZombie } from '../config/zombies';
import { DEPTH } from '../constants';
import { advanceCorridorAlly, getCorridorAllyTarget } from '../systems/CorridorRules';
import { getWeaponGameplayVisual, resolveWeaponMount, type WeaponGameplayVisual, type WeaponMountOffsets } from '../systems/WeaponAssetManager';
import { WeaponPoseController, resolveWeaponPoseTransform } from '../systems/WeaponPoseRules';
import type { Zombie } from './Zombie';
import type { ObjectPool } from '../utils/ObjectPool';
import type { Bullet } from './Bullet';

export class Ally extends Phaser.GameObjects.Container {
  readonly weaponId: WeaponId;
  readonly characterId: CharacterId;
  private readonly bodySprite: Phaser.GameObjects.Image;
  private readonly handSprite: Phaser.GameObjects.Image | null;
  private readonly weaponSprite: Phaser.GameObjects.Image;
  private readonly muzzleFlash: Phaser.GameObjects.Arc;
  private readonly visual: WeaponGameplayVisual;
  private readonly mount: WeaponMountOffsets;
  private readonly pose = new WeaponPoseController();
  private readonly motionPreference = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  private reducedMotion = false;
  private readonly handleMotionChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
  };
  private aimAngle = 0;
  private walkingOffset = 0;
  private flashRemainingMs = 0;
  private nextFireAt = 0;
  private shotsFired = 0;
  /** 索敌缓存：目标仍存活且在射程内时在 75ms 窗口内复用，减少 240 敌同屏时的重复全量扫描。 */
  private cachedTarget: Zombie | null = null;
  private cachedTargetToken = 0;
  private nextRetargetAtMs = 0;

  constructor(scene: Phaser.Scene, readonly role: CorridorAllyRole) {
    super(scene, 0, 0);
    this.reducedMotion = this.motionPreference?.matches ?? false;
    this.motionPreference?.addEventListener?.('change', this.handleMotionChange);
    const profile = CORRIDOR_ALLY_ROLES[role];
    this.weaponId = profile.weaponId;
    this.characterId = profile.characterId;
    const character = getCharacterDef(this.characterId);
    this.visual = getWeaponGameplayVisual(this.weaponId);
    this.mount = resolveWeaponMount(this.visual, character.gripAnchor, character.spriteScale);
    this.pose.setWeapon(this.weaponId);
    const shadow = scene.add.ellipse(0, 14, 28, 11, 0x000000, 0.28);
    const marker = scene.add.ellipse(0, 14, 34, 15, 0x000000, 0).setStrokeStyle(1.5, CORRIDOR_ALLY.color, 0.65);
    this.weaponSprite = scene.add.image(0, 0, this.visual.textureKey, this.visual.frame).setScale(this.visual.scale);
    this.weaponSprite.setDisplayOrigin(this.visual.gripX, this.visual.boreY);
    this.bodySprite = scene.add.image(0, 0, character.textureKey).setScale(character.spriteScale);
    this.handSprite = character.handTextureKey ? scene.add.image(0, 0, character.handTextureKey).setScale(character.spriteScale) : null;
    this.muzzleFlash = scene.add.circle(0, 0, 4, 0xffefbc, 0.9).setVisible(false);
    this.add([shadow, marker, this.weaponSprite, this.bodySprite, ...(this.handSprite ? [this.handSprite] : []), this.muzzleFlash]);
    scene.add.existing(this);
    this.setDepth(DEPTH.player - 1);
    this.setActive(false).setVisible(false);
    this.applyPose();
  }

  spawn(positionX: number, positionY: number): void {
    this.nextFireAt = 0;
    this.cachedTarget = null;
    this.cachedTargetToken = 0;
    this.nextRetargetAtMs = 0;
    this.setPosition(positionX, positionY).setActive(true).setVisible(true);
  }

  override destroy(fromScene?: boolean): void {
    this.motionPreference?.removeEventListener?.('change', this.handleMotionChange);
    this.cachedTarget = null;
    super.destroy(fromScene);
  }

  private getMuzzle(): { x: number; y: number; angle: number } {
    const barrelLength = (this.visual.muzzleX - this.visual.gripX) * this.weaponSprite.scaleX;
    const angle = this.weaponSprite.rotation;
    return {
      x: this.x + this.weaponSprite.x + Math.cos(angle) * barrelLength,
      y: this.y + this.weaponSprite.y + Math.sin(angle) * barrelLength,
      angle,
    };
  }

  private applyPose(): void {
    const transform = resolveWeaponPoseTransform(this.pose.getPose(), this.aimAngle, this.walkingOffset, this.mount);
    this.weaponSprite.setPosition(transform.weapon.x, transform.weapon.y).setRotation(transform.weapon.angle);
    for (const layer of this.handSprite ? [this.bodySprite, this.handSprite] : [this.bodySprite]) {
      layer.setPosition(transform.body.x, transform.body.y).setRotation(transform.body.angle);
    }
    const muzzle = this.getMuzzle();
    this.muzzleFlash.setPosition(muzzle.x - this.x, muzzle.y - this.y);
  }

  getDiagnostics() {
    return {
      characterId: this.characterId, weaponId: this.weaponId, role: this.role,
      x: this.x, y: this.y, active: this.active,
      bodyTexture: this.bodySprite.texture.key, weaponTexture: this.weaponSprite.texture.key,
      handTexture: this.handSprite?.texture.key ?? null,
      muzzle: this.getMuzzle(), shotsFired: this.shotsFired,
    };
  }

  update(
    elapsedMs: number,
    deltaMs: number,
    formationTarget: { x: number; y: number },
    leaderAngle: number,
    zombies: readonly Zombie[],
    fireRateFactor: number,
    fire: (angle: number, positionX: number, positionY: number, role: CorridorAllyRole) => boolean,
  ): void {
    if (!this.active) return;
    const moving = Math.hypot(formationTarget.x - this.x, formationTarget.y - this.y) > 2;
    const next = advanceCorridorAlly(this, formationTarget, deltaMs);
    this.setPosition(next.x, next.y);
    this.pose.setReducedMotion(this.reducedMotion);
    this.pose.advance(deltaMs, null);
    this.walkingOffset = moving && !this.reducedMotion ? Math.sin(elapsedMs / 75) * 1.2 : 0;
    this.flashRemainingMs = Math.max(0, this.flashRemainingMs - deltaMs);
    this.muzzleFlash.setVisible(this.flashRemainingMs > 0);
    const profile = CORRIDOR_ALLY_ROLES[this.role];
    const rangeSq = CORRIDOR_ALLY.range * CORRIDOR_ALLY.range;
    let target = this.cachedTarget;
    const cachedValid = target !== null
      && target.isCombatActive()
      && target.getLifecycleToken() === this.cachedTargetToken
      && ((target.x - this.x) ** 2 + (target.y - this.y) ** 2) <= rangeSq;

    if (!cachedValid || elapsedMs >= this.nextRetargetAtMs) {
      target = null;
      let bestPriority = Infinity;
      for (let i = 0; i < zombies.length; i += 1) {
        const zombie = zombies[i];
        if (!zombie.isCombatActive()) continue;
        const distanceSq = (zombie.x - this.x) ** 2 + (zombie.y - this.y) ** 2;
        if (distanceSq > rangeSq) continue;
        const priority = profile.priority === 'boss'
          ? (isBossZombie(zombie.def.id) ? -1e9 : -zombie.maxHealth * 1000) + distanceSq / 1000
          : profile.priority === 'breach' ? (isBossZombie(zombie.def.id) ? 1e9 : 0) + zombie.x * 1000 + distanceSq / 1000 : distanceSq;
        if (priority >= bestPriority) continue;
        bestPriority = priority;
        target = zombie;
      }
      this.cachedTarget = target;
      this.cachedTargetToken = target ? target.getLifecycleToken() : 0;
      this.nextRetargetAtMs = elapsedMs + 75;
    }
    this.aimAngle = target ? Math.atan2(target.y - this.y, target.x - this.x) : leaderAngle;
    this.applyPose();
    if (!target || elapsedMs < this.nextFireAt) return;
    this.pose.prepareForShot();
    this.applyPose();
    const muzzle = this.getMuzzle();
    if (!fire(muzzle.angle, muzzle.x, muzzle.y, this.role)) return;
    this.nextFireAt = elapsedMs + profile.fireIntervalMs * fireRateFactor;
    this.shotsFired += 1;
    this.pose.fire();
    this.flashRemainingMs = 60;
    this.muzzleFlash.setVisible(true);
    this.applyPose();
  }
}

export interface AllySquadHooks {
  scene: Phaser.Scene;
  bulletPool: ObjectPool<Bullet>;
  getZombies: () => readonly Zombie[];
  getLeader: () => { x: number; y: number; angle: number };
  isAdvancing: () => boolean;
  getElapsedMs: () => number;
  getFireRateFactor: () => number;
  getDamageFactor: () => number;
}

export class AllySquad {
  private readonly members: Ally[] = [];
  private lastElapsedMs = 0;
  private readonly boundFire = (
    angle: number,
    positionX: number,
    positionY: number,
    role: CorridorAllyRole,
  ): boolean => this.fireBullet(angle, positionX, positionY, role);

  constructor(private readonly hooks: AllySquadHooks) {}

  trySpawnAlly(selectedRole?: CorridorAllyRole): boolean {
    if (this.members.length >= CORRIDOR_MAX_ALLIES) return false;
    const role = selectedRole ?? nextCorridorAllyRole(this.members.map(member => member.role));
    if (this.members.filter(member => member.role === role).length >= CORRIDOR_ALLY_ROLE_LIMIT) return false;
    const index = this.members.length;
    const position = getCorridorAllyTarget(index, this.hooks.getLeader());
    const ally = new Ally(this.hooks.scene, role);
    ally.spawn(position.x, position.y);
    this.members.push(ally);
    return true;
  }

  get count(): number { return this.members.length; }

  getDiagnostics() { return this.members.map(member => member.getDiagnostics()); }

  update(): void {
    if (!this.hooks.isAdvancing()) return;
    const zombies = this.hooks.getZombies();
    const elapsedMs = this.hooks.getElapsedMs();
    const deltaMs = Math.max(0, elapsedMs - this.lastElapsedMs);
    this.lastElapsedMs = elapsedMs;
    const leader = this.hooks.getLeader();
    const fireRateFactor = this.hooks.getFireRateFactor();
    for (let index = 0; index < this.members.length; index += 1) {
      this.members[index].update(
        elapsedMs,
        deltaMs,
        getCorridorAllyTarget(index, leader),
        leader.angle,
        zombies,
        fireRateFactor,
        this.boundFire,
      );
    }
  }

  destroy(): void {
    for (const ally of this.members) ally.destroy();
    this.members.length = 0;
  }

  private fireBullet(angle: number, positionX: number, positionY: number, role: CorridorAllyRole): boolean {
    const bullet = this.hooks.bulletPool.tryAcquire();
    if (!bullet) return false;
    const profile = CORRIDOR_ALLY_ROLES[role];
    bullet.fire({
      x: positionX, y: positionY, angle,
      speed: profile.bulletSpeed,
      damage: profile.damage * this.hooks.getDamageFactor(),
      penetration: profile.penetration, range: CORRIDOR_ALLY.range,
      color: profile.accent, radius: CORRIDOR_ALLY.bulletRadius,
      slowOnHit: profile.slowOnHit,
      headshotChance: 0, headshotMultiplier: 1, owner: 'ally',
    });
    return true;
  }
}
