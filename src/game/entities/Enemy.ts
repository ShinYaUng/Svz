import Phaser from "phaser";
import type { Damageable, EnemyKind } from "../types";
import type { ShootFn } from "./Ally";

export class Enemy extends Phaser.GameObjects.Rectangle {
  declare body: Phaser.Physics.Arcade.Body;

  kind: EnemyKind;

  hp: number;
  speed: number;

  dpsToBase: number;

  meleeRange: number;
  meleeDamage: number;
  meleeCooldownMs: number;
  private nextMeleeAt = 0;

  range: number;
  shootMinRange: number;
  shotDamage: number;
  shotCooldownMs: number;
  private nextShotAt = 0;

  private attackingBase = false;
  private shoot?: ShootFn;

  private windupMs: number;
  private isWindingUp = false;
  private windupTarget: Damageable | null = null;

  private walkPhase = Math.random() * Math.PI * 2;
  private isDying = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    wave: number,
    kind: EnemyKind,
    shoot?: ShootFn
  ) {
    const color = kind === "runner" ? 0xff66cc : kind === "brute" ? 0x8a8a8a : 0xb36bff;
    super(scene, x, y, 34, 48, color);

    this.kind = kind;
    this.shoot = shoot;

    const w = Math.max(0, wave - 1);

    if (kind === "runner") {
      this.hp = 35 + w * 6;
      this.speed = 125 + w * 2;
      this.meleeRange = 48;
      this.meleeDamage = 8 + w;
      this.meleeCooldownMs = 520;
      this.dpsToBase = 10 + w;
      this.range = 0;
      this.shootMinRange = 0;
      this.shotDamage = 0;
      this.shotCooldownMs = 0;
      this.windupMs = 220;
    } else if (kind === "brute") {
      this.hp = 110 + w * 12;
      this.speed = 55 + w;
      this.meleeRange = 58;
      this.meleeDamage = 18 + w * 2;
      this.meleeCooldownMs = 800;
      this.dpsToBase = 16 + w * 2;
      this.range = 0;
      this.shootMinRange = 0;
      this.shotDamage = 0;
      this.shotCooldownMs = 0;
      this.windupMs = 420;
    } else {
      this.hp = 60 + w * 8;
      this.speed = 80 + w;
      this.meleeRange = 52;
      this.meleeDamage = 10 + w;
      this.meleeCooldownMs = 700;
      this.dpsToBase = 10 + w;
      this.range = 280;
      this.shootMinRange = 90;
      this.shotDamage = 10 + w;
      this.shotCooldownMs = 500;
      this.windupMs = 300;
    }

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setCollideWorldBounds(true);
    this.body.setSize(this.width, this.height);
  }

  private getColor() {
    return this.kind === "runner" ? 0xff66cc : this.kind === "brute" ? 0x8a8a8a : 0xb36bff;
  }

  private setMoveVelocity(vx: number) {
    this.body.setVelocityX(vx);
    this.updateWalkAnim(vx);
  }

  startWalking() {
    if (this.isDying) return;
    this.setMoveVelocity(-this.speed);
  }

  setAttackingBase(on: boolean) {
    this.attackingBase = on;
    if (on) this.setMoveVelocity(0);
  }

  isAttackingBase() {
    return this.attackingBase;
  }

  takeDamage(dmg: number) {
    if (this.isDying) return;

    this.hp -= dmg;

    this.setFillStyle(0xffffff);
    this.body.setVelocityX(50);

    this.scene.time.delayedCall(60, () => {
      if (!this.active || this.isDying) return;
      this.setFillStyle(this.getColor());
    });
  }

  startDeath() {
    if (this.isDying || !this.active) return;

    this.isDying = true;
    this.setActive(false);
    this.body.enable = false;

    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 0.2,
      scaleY: 0.2,
      angle: 30,
      duration: 240,
      ease: "Cubic.easeIn",
      onComplete: () => this.destroy()
    });
  }

  updateAI(
    nowMs: number,
    player: Damageable,
    allies: Phaser.GameObjects.Group,
    baseAttackLineX: number
  ) {
    if (this.isDying) return;

    if (this.attackingBase) {
      this.setMoveVelocity(0);
      return;
    }

    if (this.x <= baseAttackLineX) {
      this.setAttackingBase(true);
      return;
    }

    const target = this.pickNearestTarget(player, allies);

    if (!target) {
      this.setMoveVelocity(-this.speed);
      return;
    }

    const dx = this.x - target.x;

    if (this.isWindingUp) {
      this.setMoveVelocity(0);
      return;
    }

    if (this.kind === "shooter" && this.shoot) {
      if (dx >= this.shootMinRange && dx <= this.range) {
        this.setMoveVelocity(0);
        if (nowMs >= this.nextShotAt) {
          this.nextShotAt = nowMs + this.shotCooldownMs;
          this.playAttackAnim();
          this.shoot(this.x - 18, this.y - 8, -340, this.shotDamage);
        }
        return;
      }
    }

    if (dx >= 0 && dx <= this.meleeRange) {
      this.setMoveVelocity(0);
      if (nowMs < this.nextMeleeAt) return;

      this.isWindingUp = true;
      this.windupTarget = target;
      this.setFillStyle(0xffffff, 0.35);

      this.scene.time.delayedCall(this.windupMs, () => {
        if (!this.active || this.isDying || !this.scene) return;

        const sceneTime = this.scene.time;
        if (!sceneTime) return;

        this.isWindingUp = false;
        this.setFillStyle(this.getColor());

        const t = this.windupTarget;
        this.windupTarget = null;

        if (!t || !t.active) return;
        if (!this.inMeleeRange(t)) return;

        this.playAttackAnim();
        t.takeDamage(this.meleeDamage);
        this.nextMeleeAt = sceneTime.now + this.meleeCooldownMs;
      });

      return;
    }

    this.setMoveVelocity(-this.speed);
  }

  private updateWalkAnim(vx: number) {
    if (Math.abs(vx) < 5) {
      this.angle = Phaser.Math.Linear(this.angle, 0, 0.2);
      return;
    }

    const t = this.scene.time.now * 0.02 + this.walkPhase;
    const sway = Math.sin(t) * 4 * Math.sign(vx);
    this.angle = Phaser.Math.Linear(this.angle, sway, 0.25);
  }

  private playAttackAnim() {
    this.setFillStyle(0xffffff);

    this.scene.tweens.add({
      targets: this,
      scaleX: 1.1,
      scaleY: 0.9,
      yoyo: true,
      duration: 70,
      ease: "Quad.easeOut"
    });

    this.scene.time.delayedCall(70, () => {
      if (!this.active || this.isDying) return;
      this.setFillStyle(this.getColor());
    });
  }

  private inMeleeRange(target: Damageable) {
    if (!target.active) return false;
    const dx = this.x - target.x;
    return dx >= 0 && dx <= this.meleeRange;
  }

  private pickNearestTarget(player: Damageable, allies: Phaser.GameObjects.Group): Damageable | null {
    let best: Damageable | null = null;
    let bestDx = Number.POSITIVE_INFINITY;

    const consider = (t: Damageable) => {
      if (!t.active) return;
      const dx = this.x - t.x;
      if (dx < 0) return;
      if (dx < bestDx) {
        bestDx = dx;
        best = t;
      }
    };

    allies.getChildren().forEach((obj) => consider(obj as unknown as Damageable));
    consider(player);

    return best;
  }
}
