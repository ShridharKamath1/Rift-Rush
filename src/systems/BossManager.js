import { ARENA, BOSS, POWERUPS } from '../config.js';
import { ObjectPool } from '../core/ObjectPool.js';

function makeProjectile() {
  return { x: 0, y: 0, vx: 0, vy: 0, r: 7, damage: 15, color: '#ff3d6e', age: 0, life: 6, grazeCd: 0 };
}

function makeBolt() {
  return { x: 0, y: 0, vx: 0, vy: 0, r: 5, damage: 10, color: '#38e8ff', age: 0, life: 1.8, homing: false };
}

/**
 * Manages periodic boss encounters (every ~90s scaled time), boss plasma projectiles,
 * and automatic player weapon bolts (fired during weapon power-ups or while fighting a boss).
 * Pure simulation: zero DOM/audio access.
 */
export class BossManager {
  /** @param {import('../core/Random.js').Random} rng */
  constructor(rng) {
    this.rng = rng;
    this.projectiles = new ObjectPool(makeProjectile, null, { max: 96 });
    this.bolts = new ObjectPool(makeBolt, null, { max: 80 });
    this.onWarning = null;
    this.onSpawn = null;
    this.onDefeated = null;
    this.onBoltFire = null;
    this.reset(rng);
  }

  reset(rng = this.rng) {
    this.rng = rng;
    this.projectiles.clear();
    this.bolts.clear();
    this.boss = null;
    this.warning = null; // { name, color, timer, duration }
    this.nextBossAt = BOSS.firstAt;
    this.tier = 0;
    this.defeated = 0;
    this.fireTimer = 0;
    this._spiralAngle = 0;
  }

  get active() { return this.boss !== null && this.boss.alive; }

  spawnBoss(scaledT) {
    const def = BOSS.types[this.tier % BOSS.types.length];
    const maxHp = BOSS.baseHp + this.tier * BOSS.hpPerTier;
    this.tier++;
    this.boss = {
      id: def.id,
      name: def.name,
      def,
      x: ARENA.width / 2,
      y: -90,
      targetY: 148,
      vx: 0,
      vy: 0,
      r: def.radius,
      hp: maxHp,
      maxHp,
      ghostHp: maxHp,
      tier: this.tier,
      state: 'enter', // 'enter' | 'combat'
      age: 0,
      attackTimer: 1.4,
      attackIndex: 0,
      telegraph: 0, // 0..1 glow before firing
      hitFlash: 0,
      alive: true,
      spin: 0,
      grazeCd: 0,
    };
    this.warning = null;
    this.nextBossAt = Math.max(this.nextBossAt, scaledT) + BOSS.interval;
    if (this.onSpawn) this.onSpawn(this.boss);
    return this.boss;
  }

  /** Apply damage to the active boss. Returns { hit, killed, boss }. */
  damageBoss(amount, source = 'bolt') {
    const b = this.boss;
    if (!b || !b.alive || amount <= 0) return { hit: false, killed: false, boss: null };
    b.hp = Math.max(0, b.hp - amount);
    b.hitFlash = Math.min(1, b.hitFlash + (source === 'pulse' ? 0.9 : 0.4));
    if (b.hp <= 0) {
      b.alive = false;
      this.defeated++;
      const deadBoss = b;
      // Clear enemy bullets on boss kill for an awesome triumphant payoff
      this.projectiles.clear();
      this.boss = null;
      if (this.onDefeated) this.onDefeated(deadBoss);
      return { hit: true, killed: true, boss: deadBoss };
    }
    return { hit: true, killed: false, boss: b };
  }

  update(dt, player, enemies, scaledT, powerup) {
    // 1. Schedule boss warning & spawn (only one boss at a time)
    if (!this.boss) {
      if (!this.warning && scaledT >= this.nextBossAt - BOSS.warningTime) {
        const nextDef = BOSS.types[this.tier % BOSS.types.length];
        this.warning = { name: nextDef.name, color: nextDef.color, timer: BOSS.warningTime, duration: BOSS.warningTime };
        if (this.onWarning) this.onWarning(this.warning);
      }
      if (this.warning) {
        this.warning.timer -= dt;
        if (this.warning.timer <= 0) this.spawnBoss(scaledT);
      }
    }

    // 2. Update active boss
    const b = this.boss;
    if (b && b.alive) {
      b.age += dt;
      b.spin += dt * (b.id === 'dreadnought' ? 0.55 : 0.9);
      b.hitFlash = Math.max(0, b.hitFlash - dt * 4.5);
      b.grazeCd = Math.max(0, b.grazeCd - dt);
      if (b.ghostHp > b.hp) b.ghostHp = Math.max(b.hp, b.ghostHp - dt * b.maxHp * 0.45);

      if (b.state === 'enter') {
        b.y += (b.targetY - b.y) * (1 - Math.exp(-2.8 * dt));
        if (Math.abs(b.y - b.targetY) < 4) b.state = 'combat';
      } else {
        // Sweeping figure-8 arena patrol
        const swayX = Math.sin(b.age * 0.62) * (ARENA.width * 0.31);
        const swayY = Math.sin(b.age * 1.24) * 34;
        const tx = ARENA.width / 2 + swayX;
        const ty = b.targetY + swayY;
        b.vx = (tx - b.x) * 3.2;
        b.vy = (ty - b.y) * 3.2;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Telegraphed attack cadence
        b.attackTimer -= dt;
        if (b.attackTimer < 0.7 && b.attackTimer > 0) {
          b.telegraph = Math.max(0, Math.min(1, 1 - b.attackTimer / 0.7));
        } else {
          b.telegraph = 0;
        }
        if (b.attackTimer <= 0) {
          this._bossFire(b, player);
          const enraged = b.hp / b.maxHp < 0.45;
          b.attackTimer = enraged ? 1.55 : 2.15;
          b.attackIndex++;
          b.telegraph = 0;
        }
      }
    }

    // 3. Auto-fire player weapons (active during any weapon power-up OR whenever a boss is present)
    this._updateAutoFire(dt, player, enemies, powerup);

    // 4. Advance boss projectiles
    const ps = this.projectiles.active;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.age += dt;
      if (p.grazeCd > 0) p.grazeCd = Math.max(0, p.grazeCd - dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.age >= p.life || p.x < -60 || p.x > ARENA.width + 60 || p.y < -60 || p.y > ARENA.height + 60) {
        this.projectiles.releaseAt(i);
      }
    }

    // 5. Advance player bolts (gentle homing during Overdrive)
    const bs = this.bolts.active;
    for (let i = bs.length - 1; i >= 0; i--) {
      const bl = bs[i];
      bl.age += dt;
      if (bl.homing) {
        const target = this._nearestTarget(bl.x, bl.y, enemies);
        if (target) {
          const dx = target.x - bl.x;
          const dy = target.y - bl.y;
          const dist = Math.hypot(dx, dy) || 1;
          const spd = Math.hypot(bl.vx, bl.vy) || 850;
          const tx = (dx / dist) * spd;
          const ty = (dy / dist) * spd;
          const k = 1 - Math.exp(-7 * dt);
          bl.vx += (tx - bl.vx) * k;
          bl.vy += (ty - bl.vy) * k;
        }
      }
      bl.x += bl.vx * dt;
      bl.y += bl.vy * dt;
      if (bl.age >= bl.life || bl.x < -50 || bl.x > ARENA.width + 50 || bl.y < -50 || bl.y > ARENA.height + 50) {
        this.bolts.releaseAt(i);
      }
    }
  }

  _bossFire(b, player) {
    const enraged = b.hp / b.maxHp < 0.45;
    const col = b.def.color;
    const dx = player.x - b.x;
    const dy = player.y - b.y;
    const aim = Math.atan2(dy, dx);

    if (b.id === 'dreadnought') {
      if (b.attackIndex % 2 === 0) {
        // Radial plasma ring with generous dodge gaps
        const count = enraged ? 14 : 10;
        const speed = enraged ? 235 : 195;
        const offset = this.rng.range(0, Math.PI * 2);
        for (let i = 0; i < count; i++) {
          const a = offset + (i / count) * Math.PI * 2;
          this._spawnProj(b.x, b.y, Math.cos(a) * speed, Math.sin(a) * speed, 7.5, 16, col);
        }
      } else {
        // Aimed 5-way fan burst
        const spread = enraged ? 5 : 3;
        const speed = enraged ? 310 : 265;
        for (let i = 0; i < spread; i++) {
          const a = aim + (i - (spread - 1) / 2) * 0.22;
          this._spawnProj(b.x, b.y, Math.cos(a) * speed, Math.sin(a) * speed, 8, 18, '#ff9aa8');
        }
      }
    } else {
      // Chrono Seraph: swirling twin star volleys + aimed golden spears
      if (b.attackIndex % 2 === 0) {
        const count = enraged ? 12 : 8;
        const speed = enraged ? 245 : 210;
        this._spiralAngle += 0.35;
        for (let i = 0; i < count; i++) {
          const a = this._spiralAngle + (i / count) * Math.PI * 2;
          this._spawnProj(b.x, b.y, Math.cos(a) * speed, Math.sin(a) * speed, 7, 16, '#c89cff');
        }
      } else {
        const lanes = enraged ? 6 : 4;
        const speed = enraged ? 330 : 285;
        for (let i = 0; i < lanes; i++) {
          const a = aim + (i - (lanes - 1) / 2) * 0.17;
          this._spawnProj(b.x, b.y, Math.cos(a) * speed, Math.sin(a) * speed, 7.5, 18, '#ffe66d');
        }
      }
    }
  }

  _spawnProj(x, y, vx, vy, r, damage, color) {
    const p = this.projectiles.acquire();
    if (!p) return;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.r = r; p.damage = damage; p.color = color;
    p.age = 0; p.life = 7; p.grazeCd = 0;
  }

  _nearestTarget(x, y, enemies) {
    let best = null;
    let bestD = Infinity;
    if (this.boss && this.boss.alive) {
      best = this.boss;
      bestD = Math.hypot(this.boss.x - x, this.boss.y - y) * 0.85; // slightly prioritize boss
    }
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  _updateAutoFire(dt, player, enemies, powerup) {
    const activePower = powerup ? POWERUPS[powerup.id] : null;
    const bossOn = this.boss && this.boss.alive;
    if (!activePower && !bossOn) {
      this.fireTimer = 0;
      return;
    }
    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;

    const target = this._nearestTarget(player.x, player.y, enemies);
    if (!target) { this.fireTimer = 0.08; return; }

    const ang = Math.atan2(target.y - player.y, target.x - player.x);
    const rate = activePower ? activePower.fireRate : 0.24;
    const dmg = activePower ? activePower.damage : 10;
    const spd = activePower ? activePower.speed : 760;
    const col = activePower ? activePower.color : '#00e5ff';
    this.fireTimer = rate;

    if (activePower && activePower.id === 'rapid') {
      // Twin parallel plasma bolts
      const nx = -Math.sin(ang) * 7;
      const ny = Math.cos(ang) * 7;
      this._spawnBolt(player.x + nx, player.y + ny, ang, spd, dmg, col, false);
      this._spawnBolt(player.x - nx, player.y - ny, ang, spd, dmg, col, false);
    } else if (activePower && activePower.id === 'nova') {
      // Wide 3-way tri-spread volley
      for (const off of [-0.18, 0, 0.18]) {
        this._spawnBolt(player.x, player.y, ang + off, spd, dmg, col, false);
      }
    } else if (activePower && activePower.id === 'overdrive') {
      // Golden homing twin-stream overdrive bolts!
      for (const off of [-0.12, 0.12]) {
        this._spawnBolt(player.x, player.y, ang + off, spd, dmg, col, true);
      }
    } else {
      // Standard onboard boss-lock pulse cannon
      this._spawnBolt(player.x, player.y, ang, spd, dmg, col, false);
    }

    if (this.onBoltFire) this.onBoltFire({ x: player.x, y: player.y, color: col, overdrive: activePower && activePower.id === 'overdrive' });
  }

  _spawnBolt(x, y, ang, spd, damage, color, homing) {
    const b = this.bolts.acquire();
    if (!b) return;
    b.x = x; b.y = y;
    b.vx = Math.cos(ang) * spd;
    b.vy = Math.sin(ang) * spd;
    b.r = homing ? 6 : 5;
    b.damage = damage;
    b.color = color;
    b.age = 0;
    b.life = homing ? 2.2 : 1.7;
    b.homing = homing;
  }
}
