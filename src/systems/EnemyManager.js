import { ARENA, ENEMIES, SPAWNABLE_ENEMIES } from '../config.js';
import { ObjectPool } from '../core/ObjectPool.js';

const SPAWN_MARGIN = 40;
const DESPAWN_MARGIN = 90;
const MIN_SPAWN_DISTANCE = 320; // never spawn closer than this to the player
const SURGE_FIRST = 30;
const SURGE_WARNING = 1.5;

function makeEnemy() {
  return {
    id: 0, type: 'drifter', def: ENEMIES.drifter, x: 0, y: 0, vx: 0, vy: 0, r: 10, age: 0,
    state: 'move', timer: 0, phase: 0, ang: 0, dirX: 0, dirY: 0, lockX: 0, lockY: 1,
    speed: 0, inside: false, spin: 0, spinRate: 0, grazeCd: 0, heat: 0,
  };
}

/**
 * Spawns and steers every enemy. Each type has its own movement pattern:
 *  drifter  – straight line         weaver – sine-wave lateral sway
 *  chaser   – turn-rate-limited homing (outrunnable)
 *  dasher   – enter, telegraph (aim), dash, drift
 *  splitter – slow brute that bursts into two shards
 * Additionally a "Rift Surge" – a wall of drifters with a safe gap – arrives every ~30 s.
 */
export class EnemyManager {
  /** @param {import('../core/Random.js').Random} rng */
  constructor(rng) {
    this.rng = rng;
    this.pool = new ObjectPool(makeEnemy, null, { max: 90 });
    this.nextId = 1;
    this.reset(rng);
    this.onSurgeWarning = null;
    this.onSurge = null;
    this.onDasherLock = null;
    this.onDasherDash = null;
  }

  reset(rng = this.rng) {
    this.rng = rng;
    this.pool.clear();
    this.spawnTimer = 1.6; // grace period at the start of a run
    this.nextSurgeAt = SURGE_FIRST;
    this.surgeWarned = false;
    this.surgePlan = null;
    this.surgeWarning = null;
  }

  get active() { return this.pool.active; }
  get count() { return this.pool.size; }

  remove(enemy) { this.pool.release(enemy); }

  /** Low-level spawn. Direction (dx, dy) need not be normalised. */
  spawn(type, x, y, dx, dy, speedMul = 1) {
    const e = this.pool.acquire();
    if (!e) return null;
    const def = ENEMIES[type];
    const len = Math.hypot(dx, dy) || 1;
    e.id = this.nextId++;
    e.type = type;
    e.def = def;
    e.r = def.radius;
    e.x = x; e.y = y;
    e.dirX = dx / len; e.dirY = dy / len;
    e.speed = def.speed;
    e.vx = e.dirX * def.speed * speedMul;
    e.vy = e.dirY * def.speed * speedMul;
    e.ang = Math.atan2(e.dirY, e.dirX);
    e.age = 0;
    e.state = type === 'dasher' ? 'enter' : 'move';
    e.timer = 0;
    e.phase = this.rng.range(0, Math.PI * 2);
    e.lockX = e.dirX; e.lockY = e.dirY;
    e.inside = false;
    e.spin = this.rng.range(0, Math.PI * 2);
    e.spinRate = this.rng.range(-1.5, 1.5);
    e.grazeCd = 0;
    e.heat = 0;
    return e;
  }

  /** Burst a splitter into two shards flying out perpendicular-ish to its travel direction. */
  spawnShards(parent) {
    const base = Math.atan2(parent.vy, parent.vx);
    for (let i = 0; i < 2; i++) {
      const a = base + (i === 0 ? 1 : -1) * (Math.PI / 3);
      this.spawn('shard', parent.x, parent.y, Math.cos(a), Math.sin(a));
    }
  }

  _edgePoint(player) {
    const { width: W, height: H } = ARENA;
    let x = 0;
    let y = 0;
    for (let attempt = 0; attempt < 8; attempt++) {
      const side = this.rng.int(0, 3);
      const along = this.rng.next();
      if (side === 0) { x = along * W; y = -SPAWN_MARGIN; }
      else if (side === 1) { x = W + SPAWN_MARGIN; y = along * H; }
      else if (side === 2) { x = along * W; y = H + SPAWN_MARGIN; }
      else { x = -SPAWN_MARGIN; y = along * H; }
      if (Math.hypot(x - player.x, y - player.y) >= MIN_SPAWN_DISTANCE) break;
    }
    return { x, y };
  }

  _spawnRandom(player, params) {
    const type = this.rng.weighted(SPAWNABLE_ENEMIES, params.weights);
    if (!type) return;
    const { x, y } = this._edgePoint(player);
    // Aim at a random point in the inner arena so the first pass is a fair, readable threat.
    const tx = ARENA.width * this.rng.range(0.2, 0.8);
    const ty = ARENA.height * this.rng.range(0.2, 0.8);
    this.spawn(type, x, y, tx - x, ty - y, params.speedMul);
  }

  _planSurge() {
    const side = this.rng.int(0, 3);
    const horizontal = side === 0 || side === 2; // spawning along top/bottom edge
    const n = horizontal ? 9 : 5;
    const span = horizontal ? ARENA.width : ARENA.height;
    const gap = this.rng.int(1, n - 3);
    return { side, horizontal, n, span, gap };
  }

  /** A wall of drifters across one edge with a two-slot safe gap. */
  _spawnSurge(params, plan = this._planSurge()) {
    const { side, n, span, gap } = plan;
    const speedMul = Math.min(params.speedMul, 1.3) * 1.1;
    for (let i = 0; i < n; i++) {
      if (i === gap || i === gap + 1) continue;
      const along = ((i + 0.5) / n) * span;
      if (side === 0) this.spawn('drifter', along, -SPAWN_MARGIN, 0, 1, speedMul);
      else if (side === 2) this.spawn('drifter', along, ARENA.height + SPAWN_MARGIN, 0, -1, speedMul);
      else if (side === 1) this.spawn('drifter', ARENA.width + SPAWN_MARGIN, along, -1, 0, speedMul);
      else this.spawn('drifter', -SPAWN_MARGIN, along, 1, 0, speedMul);
    }
  }

  /**
   * @param {number} dt
   * @param {object} player
   * @param {{t:number,speedMul:number,spawnInterval:number,maxEnemies:number}} params difficulty params
   *   (with `weights` attached by the Session).
   */
  update(dt, player, params) {
    // --- spawning ---
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (this.pool.size < params.maxEnemies) this._spawnRandom(player, params);
      this.spawnTimer = params.spawnInterval * this.rng.range(0.75, 1.25);
    }
    if (!this.surgeWarned && params.t >= this.nextSurgeAt - SURGE_WARNING) {
      this.surgeWarned = true;
      this.surgePlan = this._planSurge();
      if (this.onSurgeWarning) this.onSurgeWarning(this.surgePlan);
    }
    if (this.surgeWarned && this.surgePlan) {
      const progress = Math.max(0, Math.min(1, 1 - (this.nextSurgeAt - params.t) / SURGE_WARNING));
      this.surgeWarning = { ...this.surgePlan, progress };
    } else {
      this.surgeWarning = null;
    }
    if (params.t >= this.nextSurgeAt) {
      this._spawnSurge(params, this.surgePlan || this._planSurge());
      if (this.onSurge) this.onSurge(this.surgePlan);
      this.nextSurgeAt += this.rng.range(30, 40);
      this.surgeWarned = false;
      this.surgePlan = null;
      this.surgeWarning = null;
    }

    // --- movement ---
    const list = this.pool.active;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.grazeCd > 0) e.grazeCd = Math.max(0, e.grazeCd - dt);
      this._steer(e, dt, player, params.speedMul);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.spin += e.spinRate * dt;

      const out = e.x < -DESPAWN_MARGIN || e.x > ARENA.width + DESPAWN_MARGIN
        || e.y < -DESPAWN_MARGIN || e.y > ARENA.height + DESPAWN_MARGIN;
      if (!e.inside) { if (!out) e.inside = true; }
      else if (out) { this.pool.releaseAt(i); continue; }
      if (e.age > 45) this.pool.releaseAt(i);
    }
  }

  _steer(e, dt, player, mul) {
    e.age += dt;
    const def = e.def;
    switch (e.type) {
      case 'weaver': {
        const lat = Math.cos(e.age * def.freq + e.phase) * def.amp * def.freq;
        const s = e.speed * mul;
        e.vx = e.dirX * s - e.dirY * lat;
        e.vy = e.dirY * s + e.dirX * lat;
        break;
      }
      case 'chaser': {
        if (e.age < def.life) {
          let d = Math.atan2(player.y - e.y, player.x - e.x) - e.ang;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          const maxTurn = def.turn * dt;
          e.ang += d > maxTurn ? maxTurn : d < -maxTurn ? -maxTurn : d;
        }
        const s = e.speed * mul;
        e.vx = Math.cos(e.ang) * s;
        e.vy = Math.sin(e.ang) * s;
        break;
      }
      case 'dasher':
        this._steerDasher(e, dt, player, mul);
        break;
      default: { // drifter, splitter, shard: constant velocity
        const s = e.speed * mul;
        e.vx = e.dirX * s;
        e.vy = e.dirY * s;
      }
    }
  }

  _steerDasher(e, dt, player, mul) {
    const def = e.def;
    if (e.state === 'enter') {
      e.vx = e.dirX * def.speed;
      e.vy = e.dirY * def.speed;
      const m = 70;
      if (e.x > m && e.x < ARENA.width - m && e.y > m && e.y < ARENA.height - m) {
        e.state = 'aim';
        e.timer = 0;
      }
    } else if (e.state === 'aim') {
      const prevTimer = e.timer;
      e.timer += dt;
      e.heat = Math.min(1, e.timer / def.aimTime);
      e.vx *= 0.9; e.vy *= 0.9;
      if (e.timer < def.lockTime) {
        const dx = player.x - e.x;
        const dy = player.y - e.y;
        const len = Math.hypot(dx, dy) || 1;
        e.lockX = dx / len; e.lockY = dy / len;
      } else if (prevTimer < def.lockTime && this.onDasherLock) {
        this.onDasherLock(e);
      }
      e.ang = Math.atan2(e.lockY, e.lockX);
      if (e.timer >= def.aimTime) {
        e.state = 'dash';
        e.timer = 0;
        e.heat = 1;
        const s = def.dashSpeed * (1 + (mul - 1) * 0.5);
        e.vx = e.lockX * s; e.vy = e.lockY * s;
        if (this.onDasherDash) this.onDasherDash(e);
      }
    } else if (e.state === 'dash') {
      e.timer += dt;
      e.heat = 1;
      if (e.timer >= def.dashTime) {
        e.state = 'drift';
        e.vx = e.lockX * 140; e.vy = e.lockY * 140;
      }
    } else if (e.state === 'drift') {
      e.heat = Math.max(0, e.heat - dt * 1.4);
    }
    if (e.state !== 'aim') e.ang = Math.atan2(e.vy, e.vx);
  }
}
