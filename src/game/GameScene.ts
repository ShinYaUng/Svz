import Phaser from "phaser";
import { Player } from "./entities/Player";
import { Enemy } from "./entities/Enemy";
import { Ally } from "./entities/Ally";
import { Projectile } from "./entities/Projectile";
import type { AllyKind, EnemyKind } from "./types";

type UnitBtn = {
  kind: AllyKind;
  cost: number;
  root: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Arc;
  icon: Phaser.GameObjects.Text;
  costText: Phaser.GameObjects.Text;
};

export class GameScene extends Phaser.Scene {
  private worldWidth = 3200;

  private ground!: Phaser.GameObjects.Rectangle;
  private baseWall!: Phaser.GameObjects.Rectangle;

  private player!: Player;
  private enemies!: Phaser.GameObjects.Group;
  private allies!: Phaser.GameObjects.Group;

  private allyProjectiles!: Phaser.GameObjects.Group;
  private enemyProjectiles!: Phaser.GameObjects.Group;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: any;

  // ===== game state =====
  private baseHP = 300;
  private baseHPMax = 300;

  private energy = 0;
  private energyMax = 30;
  private energyLevel = 1;
  private energyLevelMax = 8;

  private coins = 0;

  // แสดงเหมือนในรูป
  private wave = 1;
  private spawnedThisWave = 0;
  private waveSize = 8;
  private waveTimer?: Phaser.Time.TimerEvent;
  private waitingNextWave = false;

  // ===== background =====
  private fog1!: Phaser.GameObjects.Rectangle;
  private fog2!: Phaser.GameObjects.Rectangle;

  // ===== UI layer =====
  private ui!: Phaser.GameObjects.Container;

  // top-left: pause + base percent
  private basePctText!: Phaser.GameObjects.Text;
  private basePctFill!: Phaser.GameObjects.Rectangle;

  // top-center
  private playerHpFill!: Phaser.GameObjects.Rectangle;

  // top-right
  private coinText1!: Phaser.GameObjects.Text;
  private coinText2!: Phaser.GameObjects.Text;

  // bottom-left
  private energyFill!: Phaser.GameObjects.Rectangle;
  private energyLevelText!: Phaser.GameObjects.Text;
  private energyInfoText!: Phaser.GameObjects.Text;

  // bottom: unit buttons
  private unitBtns: UnitBtn[] = [];

  // overlay
  private isGameOver = false;
  private isPaused = false;
  private overlay?: Phaser.GameObjects.Container;

  constructor() {
    super("GameScene");
  }

  init() {
    this.isGameOver = false;
    this.isPaused = false;

    if (this.overlay) {
      this.overlay.destroy(true);
      this.overlay = undefined;
    }

    this.baseHPMax = 300;
    this.baseHP = 300;

    this.energyMax = 30;
    this.energy = 0;
    this.energyLevel = 1;

    this.coins = 0;

    this.wave = 1;
    this.spawnedThisWave = 0;
    this.waveSize = 8;
    this.waitingNextWave = false;

    if (this.waveTimer) {
      this.waveTimer.remove(false);
      this.waveTimer = undefined;
    }
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const worldW = this.worldWidth;

    this.physics.world.setBounds(0, 0, worldW, H);
    this.cameras.main.setBounds(0, 0, worldW, H);

    // ===== BACKGROUND =====
    this.add.rectangle(worldW / 2, H / 2, worldW, H, 0x070812).setDepth(-50);
    this.add.rectangle(worldW / 2, H / 2 + 60, worldW, H, 0x0c1025, 0.55).setDepth(-49);
    this.add.rectangle(150, H - 170, 520, 380, 0x1c2a55, 0.22).setDepth(-48);

    this.fog1 = this.add.rectangle(W * 0.6, H * 0.55, W * 1.4, H * 0.95, 0x0a0b12, 0.18).setDepth(-10).setScrollFactor(0);
    this.fog2 = this.add.rectangle(W * 0.2, H * 0.48, W * 1.6, H * 1.1, 0x12162f, 0.12).setDepth(-9).setScrollFactor(0);

    // ===== GROUND =====
    this.ground = this.add.rectangle(worldW / 2, H - 30, worldW, 60, 0x151a2a).setDepth(0);
    this.physics.add.existing(this.ground, true);
    this.add.rectangle(worldW / 2, H - 58, worldW, 3, 0xffffff, 0.06).setDepth(1);

    // ===== BASE (ใช้ overlap ไม่ชนติด) =====
    this.baseWall = this.add.rectangle(60, H - 90, 70, 140, 0x3a3f52).setDepth(2);
    this.physics.add.existing(this.baseWall, true);
    this.add.rectangle(70, H - 30, 140, 14, 0x000000, 0.25).setDepth(1);

    // ===== GROUPS =====
    this.enemies = this.add.group();
    this.allies = this.add.group();
    this.allyProjectiles = this.add.group();
    this.enemyProjectiles = this.add.group();

    // ===== PLAYER =====
    this.player = new Player(this, 150, H - 120, this.spawnPlayerShot);
    this.physics.add.collider(this.player, this.ground);
    this.physics.add.collider(this.player, this.baseWall);
    this.cameras.main.startFollow(this.player, true, 1, 1);

    // ally/enemy only ground (ไม่ดันกัน)
    this.physics.add.collider(this.enemies, this.ground);
    this.physics.add.collider(this.allies, this.ground);

    // ✅ ศัตรู "กัดฐาน" ด้วย overlap (ไม่ collider)
    this.physics.add.overlap(this.enemies, this.baseWall, (obj) => {
      const e = obj as Enemy;
      if (!e.active) return;
      e.setAttackingBase(true);
    });

    // ===== PROJECTILES =====
    this.physics.add.overlap(this.allyProjectiles, this.enemies, (p, obj) => {
      const proj = p as Projectile;
      const e = obj as Enemy;
      if (!proj.active || !e.active) return;
      e.takeDamage(proj.damage);
      this.spawnHitFx(proj.x, proj.y, 0xe2e8f0);
      proj.destroy();
    });

    this.physics.add.overlap(this.enemyProjectiles, this.allies, (p, obj) => {
      const proj = p as Projectile;
      const a = obj as Ally;
      if (!proj.active || !a.active) return;
      a.takeDamage(proj.damage);
      this.spawnHitFx(proj.x, proj.y, 0xc4b5fd);
      proj.destroy();
    });

    this.physics.add.overlap(this.enemyProjectiles, this.player, (p) => {
      const proj = p as Projectile;
      if (!proj.active) return;
      this.player.takeDamage(proj.damage);
      this.spawnHitFx(proj.x, proj.y, 0xc4b5fd);
      proj.destroy();
    });

    // ===== INPUT =====
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.keys = this.input.keyboard!.addKeys("A,D,ONE,TWO,THREE,R,P,U") as any;

    // ===== UI =====
    this.buildUI();

    // ===== WAVE =====
    this.startWave(this.wave);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.waveTimer?.remove(false);
      this.waveTimer = undefined;
      this.time.removeAllEvents();
    });
  }

  update(_t: number, dtMs: number) {
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) {
      this.scene.restart();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.P)) {
      this.togglePause();
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.U)) {
      this.tryUpgradeEnergy();
    }

    if (this.isGameOver || this.isPaused) return;

    const dt = dtMs / 1000;
    const now = this.time.now;

    this.energy = Math.min(this.energyMax, this.energy + this.getEnergyRegenPerSecond() * dt);

    // fog motion
    this.fog1.x -= 6 * dt;
    this.fog2.x -= 10 * dt;
    if (this.fog1.x < -200) this.fog1.x = this.scale.width + 200;
    if (this.fog2.x < -260) this.fog2.x = this.scale.width + 300;

    // player
    this.player.updateMovement(this.cursors, this.keys);
    this.player.updateRegen(dtMs);
    this.player.tryAttack(this.enemies);
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.trySummon("archer");
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.trySummon("spearman");
    if (Phaser.Input.Keyboard.JustDown(this.keys.THREE)) this.trySummon("tank");

    // allies AI
    this.allies.getChildren().forEach((obj) => {
      const a = obj as Ally;
      if (!a.active) return;
      if (a.hp <= 0) {
        a.startDeath();
        return;
      }
      a.updateAI(this.enemies);
    });

    // enemies AI + base damage
    const baseAttackLineX = 95;

    this.enemies.getChildren().forEach((obj) => {
      const e = obj as Enemy;
      if (!e.active) return;

      if (e.hp <= 0) {
        e.startDeath();
        this.coins += 3;
        this.energy = Math.min(this.energyMax, this.energy + 6);

        const txt = this.add.text(e.x, e.y - 42, "+3", {
          fontFamily: "monospace",
          fontSize: "14px",
          color: "#ffd166"
        }).setOrigin(0.5).setDepth(250);

        this.tweens.add({
          targets: txt,
          y: txt.y - 18,
          alpha: 0,
          duration: 450,
          onComplete: () => txt.destroy()
        });

        return;
      }

      // ถ้ากัดฐานอยู่ -> ลดเลือดฐาน
      if (e.isAttackingBase()) {
        e.body.setVelocityX(0);
        this.baseHP -= e.dpsToBase * dt;
        return;
      }

      e.updateAI(now, this.player, this.allies, baseAttackLineX);
    });

    // gameover
    if (this.baseHP <= 0) {
      this.baseHP = 0;
      this.isGameOver = true;
      this.physics.pause();
      this.showOverlay("GAME OVER", "BASE DESTROYED | Press R to Restart");
      return;
    }
    if (this.player.hp <= 0) {
      this.isGameOver = true;
      this.player.startDeath();
      this.physics.pause();
      this.showOverlay("GAME OVER", "YOU DIED | Press R to Restart");
      return;
    }

    // wave clear
    if (
      !this.waitingNextWave &&
      this.spawnedThisWave >= this.waveSize &&
      this.enemies.countActive(true) === 0
    ) {
      this.waitingNextWave = true;
      if (this.waveTimer) {
        this.waveTimer.remove(false);
        this.waveTimer = undefined;
      }
      this.wave++;
      this.time.delayedCall(900, () => {
        this.waitingNextWave = false;
        this.startWave(this.wave);
      });
    }

    this.updateUI();
  }

  // ================= UI =================
  private buildUI() {
    const W = this.scale.width;
    const H = this.scale.height;

    this.ui = this.add.container(0, 0).setDepth(999).setScrollFactor(0);

    // pause
    const pauseBtn = this.makeButton(16, 12, 56, 40, "II", () => this.togglePause());
    this.ui.add(pauseBtn);

    // base % panel
    const basePanel = this.makePanel(80, 12, 220, 46, 0x6b1b1b, 0.85);
    const skull = this.add.circle(90, 35, 14, 0xf1f5f9, 0.95);
    const skullTxt = this.add.text(90, 35, "☠", { fontFamily: "monospace", fontSize: "18px", color: "#111827" }).setOrigin(0.5);

    const barBg = this.add.rectangle(118, 35, 160, 14, 0x2b0c0c, 0.7).setOrigin(0, 0.5);
    this.basePctFill = this.add.rectangle(118, 35, 160, 14, 0xff3b3b, 0.95).setOrigin(0, 0.5);
    this.basePctText = this.add.text(200, 35, "100%", { fontFamily: "monospace", fontSize: "16px", color: "#ffffff" }).setOrigin(0.5);

    this.ui.add([basePanel, skull, skullTxt, barBg, this.basePctFill, this.basePctText]);

    // top-center portrait + segmented hp bar
    const topMidX = W / 2;

    const portraitOuter = this.add.circle(topMidX, 28, 22, 0xffd166, 0.95);
    const portraitInner = this.add.circle(topMidX, 28, 18, 0x1f2937, 1);
    const face = this.add.text(topMidX, 28, "😠", { fontFamily: "monospace", fontSize: "18px", color: "#ffffff" }).setOrigin(0.5);

    const hpBarW = 240;
    const hpBarH = 16;
    const hpBarX = topMidX + 34;
    const hpBarY = 28;

    const hpBg = this.add.rectangle(hpBarX, hpBarY, hpBarW, hpBarH, 0x111827, 0.7).setOrigin(0, 0.5);

    const seg = this.add.graphics().setDepth(1000);
    seg.lineStyle(2, 0xffffff, 0.12);
    for (let i = 1; i < 6; i++) {
      const x = hpBarX + (hpBarW / 6) * i;
      seg.lineBetween(x, hpBarY - 7, x, hpBarY + 7);
    }

    this.playerHpFill = this.add.rectangle(hpBarX, hpBarY, hpBarW, hpBarH, 0xfff1f2, 0.35).setOrigin(0, 0.5);

    this.ui.add([portraitOuter, portraitInner, face, hpBg, this.playerHpFill, seg]);

    // coins top-right
    const coinPanel = this.makePanel(W - 140, 12, 124, 60, 0x0b0f1a, 0.55);
    const coin1 = this.add.circle(W - 132, 28, 9, 0xe5e7eb, 0.95);
    const coin2 = this.add.circle(W - 132, 50, 9, 0xfbbf24, 0.95);

    this.coinText1 = this.add.text(W - 114, 20, "0", {
      fontFamily: "monospace",
      fontSize: "18px",
      color: "#f8fafc"
    });

    this.coinText2 = this.add.text(W - 114, 42, "0", {
      fontFamily: "monospace",
      fontSize: "18px",
      color: "#f8fafc"
    });

    this.ui.add([coinPanel, coin1, coin2, this.coinText1, this.coinText2]);

    // bottom-left LV + energy bar
    const lvCircle = this.add.circle(56, H - 70, 44, 0xf59e0b, 0.95);
    this.energyLevelText = this.add.text(56, H - 70, "EN\n1", {
      fontFamily: "monospace",
      fontSize: "16px",
      color: "#111827",
      align: "center"
    }).setOrigin(0.5);

    const enBarX = 115;
    const enBarY = H - 70;
    const enBarW = 360;
    const enBarH = 18;

    const enBg = this.add.rectangle(enBarX, enBarY, enBarW, enBarH, 0x0b0f1a, 0.55).setOrigin(0, 0.5);
    this.energyFill = this.add.rectangle(enBarX, enBarY, enBarW, enBarH, 0xff3b3b, 0.85).setOrigin(0, 0.5);
    const enStroke = this.add.rectangle(enBarX + enBarW / 2, enBarY, enBarW, enBarH, 0xffffff, 0.05)
      .setOrigin(0.5)
      .setStrokeStyle(2, 0xffffff, 0.10);

    this.energyInfoText = this.add.text(enBarX + enBarW + 12, enBarY - 8, "", {
      fontFamily: "monospace",
      fontSize: "13px",
      color: "#cbd5e1"
    });

    this.ui.add([lvCircle, this.energyLevelText, enBg, this.energyFill, enStroke, this.energyInfoText]);

    // bottom unit buttons
    const btnY = H - 26;
    const startX = 160;
    const gap = 86;

    this.unitBtns = [
      this.makeUnitBtn(startX + gap * 0, btnY, "archer", 20, "🏹"),
      this.makeUnitBtn(startX + gap * 1, btnY, "spearman", 28, "🔱"),
      this.makeUnitBtn(startX + gap * 2, btnY, "tank", 40, "🛡")
    ];
    this.unitBtns.forEach((b) => this.ui.add(b.root));

    // hint
    const hint = this.add.text(14, H - 118,
      "A/D or ←/→ move | AUTO attack | 1 Archer | 2 Spear | 3 Tank | U energy up | P pause | R restart",
      { fontFamily: "monospace", fontSize: "14px", color: "#cbd5e1" }
    );
    this.ui.add(hint);
  }

  private updateUI() {
    // base %
    const pct = Phaser.Math.Clamp(this.baseHP / this.baseHPMax, 0, 1);
    const pctInt = Math.round(pct * 100);
    this.basePctText.setText(`${pctInt}%`);
    this.basePctFill.width = 160 * pct;

    // player hp
    const hpPct = Phaser.Math.Clamp(this.player.hp / this.player.hpMax, 0, 1);
    this.playerHpFill.width = 240 * hpPct;

    // coins
    const coinGold = Math.floor(this.coins / 100);
    const coinSilver = this.coins % 100;
    this.coinText1.setText(`${coinSilver}`);
    this.coinText2.setText(`${coinGold}`);

    // energy
    const enPct = Phaser.Math.Clamp(this.energy / this.energyMax, 0, 1);
    this.energyFill.width = 360 * enPct;
    const nextCost = this.getEnergyUpgradeCost();
    const nextCostLabel = nextCost === null ? "MAX" : `${nextCost}c`;
    this.energyLevelText.setText(`EN\n${this.energyLevel}`);
    this.energyInfoText.setText(
      `${Math.floor(this.energy)}/${this.energyMax}  +${this.getEnergyRegenPerSecond().toFixed(1)}/s  UP:${nextCostLabel}`
    );

    // unit buttons highlight
    this.unitBtns.forEach((b) => {
      const ok = this.energy >= b.cost;
      b.ring.setFillStyle(ok ? 0xffd166 : 0x374151, ok ? 0.95 : 0.65);
      b.costText.setColor(ok ? "#111827" : "#e5e7eb");
      b.icon.setAlpha(ok ? 1 : 0.75);
    });
  }

  private makePanel(x: number, y: number, w: number, h: number, color: number, alpha: number) {
    const g = this.add.graphics();
    g.fillStyle(color, alpha);
    g.fillRoundedRect(x, y, w, h, 10);
    g.lineStyle(2, 0xffffff, 0.10);
    g.strokeRoundedRect(x, y, w, h, 10);
    return g;
  }

  private makeButton(x: number, y: number, w: number, h: number, label: string, onClick: () => void) {
    const bg = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x6b1b1b, 0.9).setStrokeStyle(2, 0xffffff, 0.12);
    const t = this.add.text(x + w / 2, y + h / 2, label, {
      fontFamily: "monospace",
      fontSize: "20px",
      color: "#ffffff"
    }).setOrigin(0.5);

    const c = this.add.container(0, 0, [bg, t]).setDepth(999);
    bg.setInteractive({ useHandCursor: true });

    bg.on("pointerdown", () => {
      if (this.isGameOver) return;
      onClick();
    });

    bg.on("pointerover", () => bg.setAlpha(1));
    bg.on("pointerout", () => bg.setAlpha(0.92));

    return c;
  }

  private makeUnitBtn(x: number, y: number, kind: AllyKind, cost: number, emoji: string): UnitBtn {
    const ring = this.add.circle(x, y, 34, 0xffd166, 0.95);
    const inner = this.add.circle(x, y, 30, 0x111827, 0.55);

    const icon = this.add.text(x, y - 2, emoji, {
      fontFamily: "monospace",
      fontSize: "22px",
      color: "#ffffff"
    }).setOrigin(0.5);

    const costText = this.add.text(x, y + 22, `${cost}`, {
      fontFamily: "monospace",
      fontSize: "14px",
      color: "#111827"
    }).setOrigin(0.5);

    const root = this.add.container(0, 0, [ring, inner, icon, costText]).setDepth(999);

    ring.setInteractive({ useHandCursor: true });
    ring.on("pointerdown", () => this.trySummon(kind));
    ring.on("pointerover", () => ring.setScale(1.05));
    ring.on("pointerout", () => ring.setScale(1));

    return { kind, cost, root, ring, icon, costText };
  }

  private togglePause() {
    if (this.isGameOver) return;

    this.isPaused = !this.isPaused;

    if (this.isPaused) {
      this.physics.pause();
      this.showOverlay("PAUSED", "Press P to Resume");
    } else {
      this.physics.resume();
      this.hideOverlay();
    }
  }

  private showOverlay(title: string, sub: string) {
    this.hideOverlay();

    const W = this.scale.width;
    const H = this.scale.height;

    const dim = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.55).setDepth(2000);
    const box = this.add.rectangle(W / 2, H / 2, 720, 240, 0x0b0f1a, 0.92)
      .setDepth(2001)
      .setStrokeStyle(2, 0xffffff, 0.12);

    const t1 = this.add.text(W / 2, H / 2 - 28, title, {
      fontFamily: "monospace",
      fontSize: "54px",
      color: "#ff6b6b"
    }).setOrigin(0.5).setDepth(2002);

    const t2 = this.add.text(W / 2, H / 2 + 54, sub, {
      fontFamily: "monospace",
      fontSize: "20px",
      color: "#8be9fd"
    }).setOrigin(0.5).setDepth(2002);

    this.overlay = this.add.container(0, 0, [dim, box, t1, t2]).setDepth(2000).setScrollFactor(0);
  }

  private hideOverlay() {
    if (!this.overlay) return;
    this.overlay.destroy(true);
    this.overlay = undefined;
  }

  // ================= Wave =================
  private startWave(wave: number) {
    if (this.waveTimer) {
      this.waveTimer.remove(false);
      this.waveTimer = undefined;
    }

    this.spawnedThisWave = 0;
    this.waveSize = 8 + Math.floor(wave * 1.5);

    this.spawnEnemy(wave);

    this.waveTimer = this.time.addEvent({
      delay: Math.max(520, 1100 - wave * 40),
      repeat: Math.max(0, this.waveSize - 2),
      callback: () => this.spawnEnemy(wave)
    });
  }

  private pickEnemyKind(wave: number): EnemyKind {
    const r = Math.random();
    if (wave < 4) return r < 0.75 ? "runner" : "brute";
    if (wave < 8) return r < 0.55 ? "runner" : r < 0.80 ? "brute" : "shooter";
    return r < 0.45 ? "runner" : r < 0.70 ? "brute" : "shooter";
  }

  private spawnEnemy(wave: number) {
    const H = this.scale.height;
    const spawnX = this.worldWidth - 40;
    const spawnY = H - 120;

    const kind = this.pickEnemyKind(wave);

    const e = new Enemy(
      this,
      spawnX,
      spawnY,
      wave,
      kind,
      kind === "shooter" ? this.spawnEnemyShot : undefined
    );
    this.enemies.add(e);

    this.physics.add.collider(e, this.ground);

    e.startWalking();
    this.spawnedThisWave++;
  }

  // ================= Projectiles =================
  private spawnArrow = (x: number, y: number, velX: number, damage: number) => {
    const p = new Projectile(this, x, y, 14, 4, 0xffffff, damage, velX, 1400);
    this.allyProjectiles.add(p);
  };

  private spawnPlayerShot = (x: number, y: number, velX: number, damage: number) => {
    const p = new Projectile(this, x, y, 12, 4, 0x9fd3ff, damage, velX, 1500);
    this.allyProjectiles.add(p);
  };

  private spawnEnemyShot = (x: number, y: number, velX: number, damage: number) => {
    const p = new Projectile(this, x, y, 10, 6, 0xb36bff, damage, velX, 1600);
    this.enemyProjectiles.add(p);
  };

  private spawnHitFx(x: number, y: number, color: number) {
    const spark = this.add.circle(x, y, 5, color, 0.9).setDepth(260);
    this.tweens.add({
      targets: spark,
      scale: 2.2,
      alpha: 0,
      duration: 140,
      ease: "Quad.easeOut",
      onComplete: () => spark.destroy()
    });
  }

  private getEnergyUpgradeCost() {
    if (this.energyLevel >= this.energyLevelMax) return null;
    return 20 + (this.energyLevel - 1) * 12;
  }

  private getEnergyRegenPerSecond() {
    return this.energyMax / 60;
  }

  private getEnergyMaxForLevel(level: number) {
    if (level <= 1) return 30;
    if (level >= this.energyLevelMax) return 120;
    const t = (level - 1) / (this.energyLevelMax - 1);
    return Math.round(30 + (120 - 30) * t);
  }

  private tryUpgradeEnergy() {
    if (this.isPaused || this.isGameOver) return;

    const cost = this.getEnergyUpgradeCost();
    if (cost === null) return;
    if (this.coins < cost) return;

    this.coins -= cost;
    this.energyLevel++;
    this.energyMax = this.getEnergyMaxForLevel(this.energyLevel);
    this.energy = Math.min(this.energy, this.energyMax);
  }

  // ================= Summon (ซ้ายสุดหลังฐาน) =================
  private trySummon(kind: AllyKind) {
    if (this.isPaused || this.isGameOver) return;

    const cost = kind === "archer" ? 20 : kind === "spearman" ? 28 : 40;
    if (this.energy < cost) return;

    this.energy -= cost;

    const H = this.scale.height;

    // ✅ จุดเรียก Ally ซ้ายสุด: ซ้ายของฐาน (ไม่ให้เรียกแล้วไปโผล่หลังศัตรูตอนกัดฐาน)
    const spawnX = Math.max(22, this.baseWall.x - this.baseWall.width / 2 - 18);
    const spawnY = H - 120;

    const a = new Ally(
      this,
      spawnX,
      spawnY,
      kind,
      kind === "archer" ? this.spawnArrow : undefined
    );

    this.allies.add(a);
    this.physics.add.collider(a, this.ground);
  }
}
