import Phaser from "phaser";
import type { AllyKind, Damageable } from "../types";
import { Enemy } from "./Enemy";

export type ShootFn = (x: number, y: number, velX: number, damage: number) => void;

export class Ally extends Phaser.GameObjects.Rectangle implements Damageable {
  declare body: Phaser.Physics.Arcade.Body;

  kind: AllyKind;

  hpMax: number;
  hp: number;

  private moveSpeed: number;

  private meleeRange: number;
  private meleeDamage: number;
  private meleeCooldownMs: number;
  private nextMeleeAt = 0;

  private windupMs: number;
  private isWindingUp = false;
  private windupTarget: Enemy | null = null;

  private shoot?: ShootFn;
  private range: number;
  private shotDamage: number;
  private shotCooldownMs: number;
  private nextShotAt = 0;

  private walkPhase = Math.random() * Math.PI * 2;
  private isDying = false;

  private getMaxAdvanceX() {
    const padding = this.kind === "archer" ? 300 : 140;
    const worldW = this.scene.physics.world.bounds.width || this.scene.scale.width;
    return worldW - padding;
  }

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    kind: AllyKind,
    shoot?: ShootFn
  ) {
    const color = kind === "archer" ? 0x4ade80 : kind === "spearman" ? 0xfbbf24 : 0x60a5fa;
    super(scene, x, y, 30, 46, color, 1);

    this.kind = kind;
    this.shoot = shoot;

    if (kind === "archer") {
      this.hpMax = 55;
      this.hp = 55;
      this.moveSpeed = 70;
      this.meleeRange = 44;
      this.meleeDamage = 4;
      this.meleeCooldownMs = 650;
      this.windupMs = 240;
      this.range = 320;
      this.shotDamage = 12;
      this.shotCooldownMs = 500;
    } else if (kind === "spearman") {
      this.hpMax = 75;
      this.hp = 75;
      this.moveSpeed = 90;
      this.meleeRange = 66;
      this.meleeDamage = 10;
      this.meleeCooldownMs = 700;
      this.windupMs = 260;
      this.range = 0;
      this.shotDamage = 0;
      this.shotCooldownMs = 0;
    } else {
      this.hpMax = 140;
      this.hp = 140;
      this.moveSpeed = 55;
      this.meleeRange = 58;
      this.meleeDamage = 14;
      this.meleeCooldownMs = 900;
      this.windupMs = 340;
      this.range = 0;
      this.shotDamage = 0;
      this.shotCooldownMs = 0;
    }

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setCollideWorldBounds(true);
    this.body.setSize(this.width, this.height);
  }

  takeDamage(dmg: number) {
    if (this.isDying) return;

    this.hp -= dmg;

    this.setFillStyle(0xffffff);
    this.body.setVelocityX(-60);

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
      angle: -30,
      duration: 240,
      ease: "Cubic.easeIn",
      onComplete: () => this.destroy()
    });
  }

  private getColor() {
    return this.kind === "archer" ? 0x4ade80 : this.kind === "spearman" ? 0xfbbf24 : 0x60a5fa;
  }

  private setMoveVelocity(vx: number) {
    this.body.setVelocityX(vx);
    this.updateWalkAnim(vx);
  }

  updateAI(enemies: Phaser.GameObjects.Group) {
    if (!this.active || this.isDying) return;

    const now = this.scene.time.now;
    const maxAdvanceX = this.getMaxAdvanceX();

    if (this.isWindingUp) {
      this.setMoveVelocity(0);
      return;
    }

    let best: Enemy | null = null;
    let bestDx = Number.POSITIVE_INFINITY;

    enemies.getChildren().forEach((obj) => {
      const e = obj as Enemy;
      if (!e.active) return;
      const dx = e.x - this.x;
      if (dx < 0) return;
      if (dx < bestDx) {
        bestDx = dx;
        best = e;
      }
    });

    if (!best) {
      if (this.x >= maxAdvanceX) {
        this.setMoveVelocity(0);
      } else {
        this.setMoveVelocity(this.moveSpeed);
      }
      return;
    }

    if (this.kind === "archer" && this.shoot) {
      if (bestDx <= this.range) {
        this.setMoveVelocity(0);
        if (now >= this.nextShotAt) {
          this.nextShotAt = now + this.shotCooldownMs;
          this.playAttackAnim();
          this.shoot(this.x + 18, this.y - 10, 420, this.shotDamage);
        }
        return;
      }
    }

    if (bestDx <= this.meleeRange) {
      this.setMoveVelocity(0);
      if (now < this.nextMeleeAt) return;

      this.isWindingUp = true;
      this.windupTarget = best;
      this.setFillStyle(0xffffff, 0.35);

      this.scene.time.delayedCall(this.windupMs, () => {
        if (!this.active || this.isDying || !this.scene) return;

        this.isWindingUp = false;
        this.setFillStyle(this.getColor());

        const t = this.windupTarget;
        this.windupTarget = null;

        if (!t || !t.active) return;

        const dx = t.x - this.x;
        if (dx < 0 || dx > this.meleeRange) return;

        this.playAttackAnim();
        t.takeDamage(this.meleeDamage);
        this.nextMeleeAt = this.scene.time.now + this.meleeCooldownMs;
      });

      return;
    }

    this.setMoveVelocity(this.moveSpeed);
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
      scaleX: 1.08,
      scaleY: 0.92,
      yoyo: true,
      duration: 70,
      ease: "Quad.easeOut"
    });

    this.scene.time.delayedCall(70, () => {
      if (!this.active || this.isDying) return;
      this.setFillStyle(this.getColor());
    });
  }
}
