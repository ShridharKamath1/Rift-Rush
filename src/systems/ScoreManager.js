import { SCORING } from '../config.js';

/** Tracks score and the combo multiplier for one run. */
export class ScoreManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.points = 0; // integer score
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this._carry = 0; // fractional survival points
  }

  get score() {
    return this.points;
  }

  /** x1.0 at combo 0 up to x5.0 at the cap. */
  get multiplier() {
    return 1 + Math.min(this.combo, SCORING.comboCap) / (SCORING.comboCap / 4);
  }

  tick(dt) {
    this._carry += dt * SCORING.survivalPerSecond;
    const whole = Math.floor(this._carry);
    if (whole > 0) {
      this.points += whole;
      this._carry -= whole;
    }
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.breakCombo();
    }
  }

  _gain(base) {
    const pts = Math.round(base * this.multiplier);
    this.points += pts;
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboTimer = SCORING.comboWindow;
    return pts;
  }

  addKill(base) {
    return this._gain(base);
  }

  addPickup(base) {
    return this._gain(base);
  }

  /** Flat bonus, unaffected by the multiplier. */
  addBonus(points) {
    this.points += Math.max(0, Math.round(points));
  }

  breakCombo() {
    this.combo = 0;
    this.comboTimer = 0;
  }
}
