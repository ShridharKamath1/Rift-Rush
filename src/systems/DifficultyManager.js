import { ENEMIES, SPAWNABLE_ENEMIES } from '../config.js';

/**
 * Base difficulty curve. A saturating exponential keeps early progress noticeable while
 * preventing runaway difficulty late in a run.
 *
 *   k(t) = 1 - e^(-t/110)
 */
export function baseDifficulty(t) {
  const k = 1 - Math.exp(-Math.max(0, t) / 110);
  return {
    intensity: k,
    speedMul: 1 + 0.8 * k,
    spawnInterval: 1.45 - (1.45 - 0.3) * k,
    maxEnemies: Math.round(6 + 22 * k),
    tier: Math.floor(Math.max(0, t) / 30),
  };
}

/** Spawn weight for an enemy type: zero before unlock, then ramps from 30% to 100% over 30 s. */
export function typeWeight(def, t) {
  if (t < def.unlock) return 0;
  const ramp = Math.min(1, 0.3 + (0.7 * (t - def.unlock)) / 30);
  return def.weight * ramp;
}

export const PRESSURE_MIN = 0.8;
export const PRESSURE_MAX = 1.25;

/**
 * Adaptive pressure multiplier (applied to spawn rate).
 *  - Playing flawlessly for a while raises pressure up to +25 %.
 *  - Being low on health relieves pressure down to -20 %.
 */
export function pressureFactor(calmSeconds, healthRatio) {
  let p = 1 + Math.min(calmSeconds / 60, 1) * 0.25;
  if (healthRatio < 0.35) p -= 0.2;
  return Math.min(PRESSURE_MAX, Math.max(PRESSURE_MIN, p));
}

export class DifficultyManager {
  constructor(timeScale = 1) {
    this.timeScale = timeScale;
    this.t = 0;
    this.calm = 0;
    this.weights = SPAWNABLE_ENEMIES.map(() => 0);
    this.types = SPAWNABLE_ENEMIES;
    this.params = { ...baseDifficulty(0), pressure: 1, t: 0, weights: this.weights };
  }

  notifyDamage() {
    this.calm = 0;
  }

  /** Advance by `dt` real seconds. Mutates and returns the shared params object (no allocation). */
  update(dt, healthRatio) {
    this.t += dt * this.timeScale;
    this.calm += dt;
    const base = baseDifficulty(this.t);
    const pressure = pressureFactor(this.calm, healthRatio);
    const p = this.params;
    p.t = this.t;
    p.intensity = base.intensity;
    p.speedMul = base.speedMul;
    p.tier = base.tier;
    p.pressure = pressure;
    p.spawnInterval = base.spawnInterval / pressure;
    p.maxEnemies = base.maxEnemies;
    for (let i = 0; i < this.types.length; i++) {
      this.weights[i] = typeWeight(ENEMIES[this.types[i]], this.t);
    }
    return p;
  }
}
