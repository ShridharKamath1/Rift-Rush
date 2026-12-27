import { ARENA, PLAYER, ABILITIES } from '../config.js';

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * The player's ship: smoothed movement, health, energy and the three abilities.
 * Pure logic (no DOM/audio). The Session decides what abilities *do* to the world;
 * this class only enforces cooldowns, costs and timers.
 */
export class PlayerController {
  constructor() {
    this.sensitivity = 1;
    this.reset();
  }

  reset() {
    this.x = ARENA.width / 2;
    this.y = ARENA.height * 0.62;
    this.vx = 0;
    this.vy = 0;
    this.r = PLAYER.radius;
    this.hitR = PLAYER.hitRadius;
    this.facing = -Math.PI / 2;
    this.health = PLAYER.maxHealth;
    this.maxHealth = PLAYER.maxHealth;
    this.energy = PLAYER.startEnergy;
    this.maxEnergy = PLAYER.maxEnergy;
    this.invuln = 0;
    this.hitFlash = 0;
    this.dashTime = 0;
    this.dashCd = 0;
    this.dashDx = 0;
    this.dashDy = -1;
    this.pulseCd = 0;
    this.shieldTime = 0;
    this.shieldCd = 0;
    // visual kinematics (banking, engine thrust, dash afterimages, graze rim spark)
    this.bank = 0;
    this.thrust = 0;
    this.grazeFlash = 0;
    this.afterimages = [];
    this._afterTimer = 0;
  }

  get dashing() { return this.dashTime > 0; }
  get shieldActive() { return this.shieldTime > 0; }
  get alive() { return this.health > 0; }

  /** @param {number} mx move input x (-1..1) @param {number} my move input y (-1..1) */
  update(dt, mx, my, speedMul = 1, cdMul = 1) {
    this.dashCd = Math.max(0, this.dashCd - dt * cdMul);
    this.pulseCd = Math.max(0, this.pulseCd - dt * cdMul);
    this.shieldCd = Math.max(0, this.shieldCd - dt * cdMul);
    this.shieldTime = Math.max(0, this.shieldTime - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.grazeFlash = Math.max(0, this.grazeFlash - dt);
    this.energy = Math.min(this.maxEnergy, this.energy + PLAYER.energyRegen * cdMul * dt);

    // age & cull dash afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) this.afterimages.splice(i, 1);
    }

    const prevFacing = this.facing;
    if (this.dashTime > 0) {
      this.dashTime = Math.max(0, this.dashTime - dt);
      this.vx = this.dashDx * ABILITIES.dash.speed;
      this.vy = this.dashDy * ABILITIES.dash.speed;
      this.thrust = 1;
      this._afterTimer -= dt;
      if (this._afterTimer <= 0) {
        this._afterTimer = 0.018;
        this.afterimages.push({ x: this.x, y: this.y, facing: this.facing, bank: this.bank, life: 0.24, max: 0.24 });
      }
    } else {
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      // Frame-rate independent exponential smoothing towards the target velocity.
      const k = 1 - Math.exp(-PLAYER.responsiveness * this.sensitivity * dt);
      this.vx += (mx * PLAYER.maxSpeed * speedMul - this.vx) * k;
      this.vy += (my * PLAYER.maxSpeed * speedMul - this.vy) * k;
      const spd = Math.hypot(this.vx, this.vy);
      if (spd > 40) {
        const want = Math.atan2(this.vy, this.vx);
        this.facing += wrapAngle(want - this.facing) * (1 - Math.exp(-18 * dt));
      }
      const targetThrust = Math.min(1, Math.max(len * 0.9, spd / (PLAYER.maxSpeed * speedMul)));
      this.thrust += (targetThrust - this.thrust) * (1 - Math.exp(-14 * dt));
    }

    // bank smoothly into turns (adds tactile 3D ship roll)
    const turnRate = dt > 0 ? wrapAngle(this.facing - prevFacing) / dt : 0;
    const targetBank = Math.max(-1, Math.min(1, turnRate * 0.14));
    this.bank += (targetBank - this.bank) * (1 - Math.exp(-12 * dt));

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const pad = this.r + 4;
    if (this.x < pad) { this.x = pad; if (this.vx < 0) this.vx = 0; }
    else if (this.x > ARENA.width - pad) { this.x = ARENA.width - pad; if (this.vx > 0) this.vx = 0; }
    if (this.y < pad) { this.y = pad; if (this.vy < 0) this.vy = 0; }
    else if (this.y > ARENA.height - pad) { this.y = ARENA.height - pad; if (this.vy > 0) this.vy = 0; }
  }

  /** @returns {'ok'|'cooldown'|'active'} */
  tryDash(mx, my) {
    if (this.dashTime > 0) return 'active';
    if (this.dashCd > 0) return 'cooldown';
    let dx = mx;
    let dy = my;
    let len = Math.hypot(dx, dy);
    if (len < 0.2) {
      dx = this.vx; dy = this.vy; len = Math.hypot(dx, dy);
      if (len < 20) { dx = Math.cos(this.facing); dy = Math.sin(this.facing); len = 1; }
    }
    this.dashDx = dx / len;
    this.dashDy = dy / len;
    this.facing = Math.atan2(this.dashDy, this.dashDx);
    this.dashTime = ABILITIES.dash.duration;
    this.dashCd = ABILITIES.dash.cooldown;
    this.invuln = Math.max(this.invuln, ABILITIES.dash.duration + 0.08);
    return 'ok';
  }

  /** @returns {'ok'|'cooldown'|'energy'} */
  tryPulse() {
    if (this.pulseCd > 0) return 'cooldown';
    if (this.energy < ABILITIES.pulse.cost) return 'energy';
    this.energy -= ABILITIES.pulse.cost;
    this.pulseCd = ABILITIES.pulse.cooldown;
    return 'ok';
  }

  /** @returns {'ok'|'cooldown'|'energy'|'active'} */
  tryShield() {
    if (this.shieldTime > 0) return 'active';
    if (this.shieldCd > 0) return 'cooldown';
    if (this.energy < ABILITIES.shield.cost) return 'energy';
    this.energy -= ABILITIES.shield.cost;
    this.shieldTime = ABILITIES.shield.duration;
    this.shieldCd = ABILITIES.shield.cooldown;
    return 'ok';
  }

  /** Apply damage and start invulnerability frames. Returns true if the player died. */
  hurt(amount) {
    this.health = Math.max(0, this.health - amount);
    this.invuln = PLAYER.invulnTime;
    this.hitFlash = 0.35;
    return this.health <= 0;
  }

  heal(amount) { this.health = Math.min(this.maxHealth, this.health + amount); }
  addEnergy(amount) { this.energy = Math.min(this.maxEnergy, this.energy + amount); }

  /** UI-facing snapshot of an ability: remaining cooldown fraction, affordability and activity. */
  abilityStatus(id) {
    const def = ABILITIES[id];
    const cd = id === 'dash' ? this.dashCd : id === 'pulse' ? this.pulseCd : this.shieldCd;
    const active = id === 'dash' ? this.dashing : id === 'shield' ? this.shieldActive : false;
    const affordable = this.energy >= def.cost;
    return {
      cooldown: cd,
      cooldownFrac: def.cooldown > 0 ? cd / def.cooldown : 0,
      affordable,
      active,
      ready: cd <= 0 && affordable && !active,
    };
  }
}
