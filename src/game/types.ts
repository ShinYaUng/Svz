export type EnemyKind = "runner" | "brute" | "shooter";
export type AllyKind = "archer" | "spearman" | "tank";

export type Damageable = {
  x: number;
  y: number;
  active: boolean;
  hp: number;
  hpMax: number;
  takeDamage: (dmg: number) => void;
};
