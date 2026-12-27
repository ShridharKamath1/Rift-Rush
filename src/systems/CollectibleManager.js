import { ARENA, COLLECTIBLES } from '../config.js';
import { ObjectPool } from '../core/ObjectPool.js';
import { circlesOverlap } from './CollisionSystem.js';

const MAGNET_RADIUS = 115;
const ORB_CAP = 6;
const POWERUP_TYPES = ['rapid', 'nova', 'overdrive'];

function makeCollectible() {
  return { type: 'orb', def: COLLECTIBLES.orb, x: 0, y: 0, r: 10, age: 0, life: 9, bob: 0 };
}

/**
 * Spawns and updates pickups.
 *  orb       – energy + score, always spawned (risk/reward placement)
 *  repair    – heals; only appears when the player is hurt
 *  shard     – +time; Time Attack only
 *  rapid/nova/overdrive – temporary weapon & overdrive power-up drops
 */
export class CollectibleManager {
  constructor(rng, { shards = false } = {}) {
    this.pool = new ObjectPool(makeCollectible, null, { max: 28 });
    this.useShards = shards;
    this.reset(rng);
  }

  reset(rng = this.rng) {
    this.rng = rng;
    this.pool.clear();
    this.orbTimer = 1.0;
    this.repairTimer = 16;
    this.shardTimer = 5;
    this.powerupTimer = 14;
  }

  get active() { return this.pool.active; }

  _count(type) {
    let n = 0;
    for (const c of this.pool.active) if (c.type === type) n++;
    return n;
  }

  _countPowerups() {
    let n = 0;
    for (const c of this.pool.active) if (POWERUP_TYPES.includes(c.type)) n++;
    return n;
  }

  /** Force a weapon power-up drop near the player (e.g. when a boss arrives or dies). */
  spawnPowerup(player, enemies, preferred = null) {
    const type = preferred || this.rng.weighted(POWERUP_TYPES, [4, 3.5, 2.2]);
    const p = this._pickOrbPosition(player, enemies);
    return this._spawn(type, p.x, p.y);
  }

  _spawn(type, x, y) {
    const c = this.pool.acquire();
    if (!c) return null;
    c.type = type;
    c.def = COLLECTIBLES[type];
    c.r = c.def.radius;
    c.life = c.def.life;
    c.age = 0;
    c.x = x; c.y = y;
    c.bob = this.rng.range(0, Math.PI * 2);
    return c;
  }

  /**
   * Meaningful placement: sample candidates and prefer ones that sit near (but not on top of)
   * an enemy, within a reachable distance of the player. Orbs are therefore a small gamble.
   */
  _pickOrbPosition(player, enemies) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 6; i++) {
      const x = this.rng.range(90, ARENA.width - 90);
      const y = this.rng.range(90, ARENA.height - 90);
      const dp = Math.hypot(x - player.x, y - player.y);
      if (dp < 160 || dp > 520) continue;
      let nearest = 400;
      for (const e of enemies) nearest = Math.min(nearest, Math.hypot(x - e.x, y - e.y) - e.r);
      if (nearest < 70) continue;
      const score = 400 - nearest + this.rng.range(0, 60);
      if (score > bestScore) { bestScore = score; best = { x, y }; }
    }
    if (!best) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(160, 360);
      best = {
        x: Math.min(ARENA.width - 90, Math.max(90, player.x + Math.cos(a) * d)),
        y: Math.min(ARENA.height - 90, Math.max(90, player.y + Math.sin(a) * d)),
      };
    }
    return best;
  }

  /**
   * @param {(c: object) => void} onCollect called for every pickup the player touches
   */
  update(dt, player, enemies, onCollect) {
    this.orbTimer -= dt;
    if (this.orbTimer <= 0) {
      if (this._count('orb') < ORB_CAP) {
        const p = this._pickOrbPosition(player, enemies);
        this._spawn('orb', p.x, p.y);
      }
      this.orbTimer = this.rng.range(1.6, 2.8);
    }

    this.repairTimer -= dt;
    if (this.repairTimer <= 0) {
      if (player.health <= 70 && this._count('repair') === 0) {
        const p = this._pickOrbPosition(player, enemies);
        this._spawn('repair', p.x, p.y);
        this.repairTimer = 16;
      } else {
        this.repairTimer = 4; // not needed yet – check again shortly
      }
    }

    if (this.useShards) {
      this.shardTimer -= dt;
      if (this.shardTimer <= 0) {
        if (this._count('shard') < 2) {
          const p = this._pickOrbPosition(player, enemies);
          this._spawn('shard', p.x, p.y);
        }
        this.shardTimer = this.rng.range(5.5, 8);
      }
    }

    // Periodic weapon / overdrive power-up drops
    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0) {
      if (this._countPowerups() < 1) {
        this.spawnPowerup(player, enemies);
      }
      this.powerupTimer = this.rng.range(18, 25);
    }

    const list = this.pool.active;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      c.age += dt;
      if (c.age >= c.life) { this.pool.releaseAt(i); continue; }
      const dx = player.x - c.x;
      const dy = player.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d < MAGNET_RADIUS && d > 0.001) {
        const pull = 260 * (1.3 - d / MAGNET_RADIUS);
        c.x += (dx / d) * pull * dt;
        c.y += (dy / d) * pull * dt;
      }
      if (circlesOverlap(player.x, player.y, player.r, c.x, c.y, c.r)) {
        this.pool.releaseAt(i);
        onCollect(c);
      }
    }
  }
}
