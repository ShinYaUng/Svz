import Phaser from "phaser";

export class Projectile extends Phaser.GameObjects.Rectangle {
  declare body: Phaser.Physics.Arcade.Body;
  damage: number;

  private lifeMs: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    damage: number,
    velX: number,
    lifeMs: number
  ) {
    super(scene, x, y, w, h, color, 1);

    this.damage = damage;
    this.lifeMs = lifeMs;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.body.setAllowGravity(false);
    this.body.setVelocityX(velX);

    scene.time.delayedCall(lifeMs, () => {
      if (!this.active) return;
      this.destroy();
    });
  }
}
