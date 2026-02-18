import Phaser from "phaser";
import type { Damageable } from "../types";
import { Enemy } from "./Enemy";
import type { ShootFn } from "./Ally";

export class Player extends Phaser.GameObjects.Rectangle implements Damageable {
  declare body: Phaser.Physics.Arcade.Body;

  hpMax = 120;
  hp = 120;

  private speed = 240;
  private meleeRange = 70;
  private meleeDamage = 14;
  private meleeCooldownMs = 500;

  private rangedRange = 340;
  private rangedDamage = 10;
  private rangedCooldownMs = 1000;

  private nextMeleeAt = 0;
  private nextRangedAt = 0;

  private shoot?: ShootFn;
  private walkPhase = Math.random() * Math.PI * 2;
  private isDying = false;
  private lastDamagedAt = 0;
  private regenDelayMs = 3000;
  private regenPerSecond = 10;

  constructor(scene: Phaser.Scene, x: number, y: number, shoot?: ShootFn) {
    super(scene, x, y, 34, 54, 0x9ca3af, 1);

    this.shoot = shoot;
    this.lastDamagedAt = scene.time.now;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setCollideWorldBounds(true);
    this.body.setSize(this.width, this.height);
  }

  takeDamage(dmg: number) {
    if (this.isDying) return;

    this.hp -= dmg;
    this.lastDamagedAt = this.scene.time.now;

    this.setFillStyle(0xffffff);
    this.body.setVelocityX(-80);

    this.scene.time.delayedCall(80, () => {
      if (!this.active || this.isDying) return;
      this.setFillStyle(0x9ca3af);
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
      duration: 280,
      ease: "Cubic.easeIn",
      onComplete: () => this.destroy()
    });
  }

  updateRegen(dtMs: number) {
    if (this.isDying || this.hp <= 0 || this.hp >= this.hpMax) return;
    if (this.scene.time.now - this.lastDamagedAt < this.regenDelayMs) return;

    const regen = this.regenPerSecond * (dtMs / 1000);
    this.hp = Math.min(this.hpMax, this.hp + regen);
  }

  updateMovement(
    cursors: Phaser.Types.Input.Keyboard.CursorKeys,
    keys: any
  ) {
    if (this.isDying) {
      this.body.setVelocityX(0);
      return;
    }

    const left = keys.A?.isDown || cursors.left?.isDown;
    const right = keys.D?.isDown || cursors.right?.isDown;

    let vx = 0;
    if (left) vx = -this.speed;
    if (right) vx = this.speed;

    this.body.setVelocityX(vx);
    this.updateWalkAnim(vx);
  }

  tryAttack(enemies: Phaser.GameObjects.Group) {
    if (this.isDying) return;

    const now = this.scene.time.now;

    let best: Enemy | null = null;
    let bestDx = Number.POSITIVE_INFINITY;

    for (const obj of enemies.getChildren()) {
      const e = obj as Enemy;
      if (!e.active) continue;
      const dx = e.x - this.x;
      if (dx < 0) continue;
      if (dx < bestDx) {
        bestDx = dx;
        best = e;
      }
    }

    if (!best) return;

    if (bestDx <= this.meleeRange) {
      if (now < this.nextMeleeAt) return;
      this.nextMeleeAt = now + this.meleeCooldownMs;
      this.playAttackAnim();
      best.takeDamage(this.meleeDamage);
      return;
    }

    if (this.shoot && bestDx <= this.rangedRange) {
      if (now < this.nextRangedAt) return;
      this.nextRangedAt = now + this.rangedCooldownMs;
      this.playAttackAnim();
      this.shoot(this.x + 18, this.y - 10, 460, this.rangedDamage);
    }
  }

  private updateWalkAnim(vx: number) {
    if (Math.abs(vx) < 5) {
      this.angle = Phaser.Math.Linear(this.angle, 0, 0.2);
      return;
    }

    const t = this.scene.time.now * 0.02 + this.walkPhase;
    const sway = Math.sin(t) * 5 * Math.sign(vx);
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
      this.setFillStyle(0x9ca3af);
    });
  }
}
