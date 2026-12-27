import { ARENA, PLAYER, ABILITIES, COLLECTIBLES, MODES, SCORING, GRAZE, FEEL, POWERUPS, BOSS } from '../config.js';
import { Random, hashSeed } from '../core/Random.js';
import { PlayerController } from '../entities/PlayerController.js';
import { EnemyManager } from '../systems/EnemyManager.js';
import { BossManager } from '../systems/BossManager.js';
import { CollectibleManager } from '../systems/CollectibleManager.js';
import { DifficultyManager } from '../systems/DifficultyManager.js';
import { ScoreManager } from '../systems/ScoreManager.js';
import { SpatialHash, circlesOverlap } from '../systems/CollisionSystem.js';

const PROGRESS_INTERVAL = 0.5;
const DASH_LENIENCY = 7;

/**
 * One run of one game mode. Owns all gameplay state and rules; knows nothing about the DOM,
 * audio or rendering. Side effects are announced on the event bus:
 *
 *   enemy:killed, player:hit, collect, ability, ability:denied, surge:warning, surge,
 *   timer:tick, progress, session:end
 */
export class Session {
  /**
   * @param {{modeId:string, bus:import('../core/EventBus.js').EventBus, dateKey?:string,
   *          sensitivity?:number, seed?:number}} opts
   */
  constructor({ modeId, bus, dateKey = '', sensitivity = 1, seed = null }) {
    this.mode = MODES[modeId];
    if (!this.mode) throw new Error(`Unknown mode: ${modeId}`);
    this.bus = bus;
    this.dateKey = dateKey;
    this.rng = new Random(this.mode.seeded ? hashSeed(`riftrush:${dateKey}`) : (seed ?? undefined));

    this.player = new PlayerController();
    this.player.sensitivity = sensitivity;
    this.score = new ScoreManager();
    this.difficulty = new DifficultyManager(this.mode.difficultyScale);
    this.enemies = new EnemyManager(this.rng);
    this.bosses = new BossManager(this.rng);
    this.collectibles = new CollectibleManager(this.rng, { shards: modeId === 'timeattack' });
    this.hash = new SpatialHash(ARENA.width, ARENA.height);
    this._hits = [];

    this.enemies.onSurgeWarning = (plan) => {
      this.banner('RIFT SURGE INCOMING', '#ff4d6d', 1.8);
      this.bus.emit('surge:warning', plan);
    };
    this.enemies.onSurge = (plan) => this.bus.emit('surge', plan);
    this.enemies.onDasherLock = (e) => this.bus.emit('dasher:lock', { x: e.x, y: e.y });
    this.enemies.onDasherDash = (e) => this.bus.emit('dasher:dash', { x: e.x, y: e.y, dx: e.lockX, dy: e.lockY });

    this.bosses.onWarning = (w) => {
      this.banner(`WARNING: ${w.name}`, w.color, 2.4);
      this.bus.emit('boss:warning', w);
    };
    this.bosses.onSpawn = (b) => {
      this.banner(`${b.name} DETECTED`, b.def.color, 2.0);
      this.collectibles.spawnPowerup(this.player, this.enemies.active);
      this.bus.emit('boss:spawn', b);
    };
    this.bosses.onDefeated = (b) => this._onBossDefeated(b);
    this.bosses.onBoltFire = (info) => this.bus.emit('bolt:fire', info);

    this.elapsed = 0;
    this.timeLeft = this.mode.timeLimit;
    this.over = false;
    this.endReason = null;
    this.completed = false;
    this.bannerState = { text: '', color: '#fff', timer: 0 };
    this.hitStop = 0;
    this.powerup = null; // { id, name, timer, duration, color }
    this._bossContactCd = 0;

    this.kills = 0;
    this.bossKills = 0;
    this.powerups = 0;
    this.orbs = 0;
    this.repairs = 0;
    this.shards = 0;
    this.grazes = 0;
    this.dashKillStreak = 0;
    this.damageTaken = 0;
    this.dashes = 0;
    this.pulses = 0;
    this.shields = 0;
    this.noDamage = 0;
    this.longestNoDamage = 0;
    this.bestPulseKills = 0;
    this._progressTimer = PROGRESS_INTERVAL;
    this._lastTick = Infinity;
  }

  banner(text, color = '#00e5ff', duration = 2) {
    this.bannerState.text = text;
    this.bannerState.color = color;
    this.bannerState.timer = duration;
  }

  /** @param {number} dt fixed step @param {{moveX:number,moveY:number,consume:(a:string)=>boolean}} input */
  update(dt, input) {
    if (this.over) return;
    if (this.bannerState.timer > 0) this.bannerState.timer -= dt;
    // Brief impact freeze-frame (hit-stop) for visceral weight on heavy impacts/kills.
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return;
    }
    const p = this.player;
    this.elapsed += dt;
    this.noDamage += dt;
    if (this.noDamage > this.longestNoDamage) this.longestNoDamage = this.noDamage;

    const wasDashing = p.dashing;
    if (this._bossContactCd > 0) this._bossContactCd = Math.max(0, this._bossContactCd - dt);

    // Tick active weapon / overdrive power-up
    let speedMul = 1;
    let cdMul = 1;
    if (this.powerup) {
      this.powerup.timer -= dt;
      const def = POWERUPS[this.powerup.id];
      if (def) {
        speedMul = def.speedMul || 1;
        cdMul = def.cdMul || 1;
      }
      if (this.powerup.timer <= 0) {
        const ended = this.powerup.id;
        this.powerup = null;
        this.bus.emit('powerup:end', { id: ended });
      }
    }

    // 1. abilities (processed before movement so a dash uses this tick's input)
    this._handleAbilities(input);

    // 2. world
    p.update(dt, input.moveX, input.moveY, speedMul, cdMul);
    if (wasDashing && !p.dashing) this.dashKillStreak = 0;
    const params = this.difficulty.update(dt, p.health / p.maxHealth);
    this.enemies.update(dt, p, params);
    this.bosses.update(dt, p, this.enemies.active, params.t, this.powerup);
    this.collectibles.update(dt, p, this.enemies.active, (c) => this._collect(c));

    // 3. collisions & near-miss grazes
    this._collideEnemies();
    if (!this.over) this._collideBolts();
    if (!this.over) this._collideBossAndProjectiles();

    // 4. scoring, timers
    this.score.tick(dt);
    if (this.timeLeft !== null) {
      this.timeLeft -= dt;
      const whole = Math.ceil(this.timeLeft);
      if (whole > 10) this._lastTick = Infinity; // re-arm after a time bonus
      if (whole <= 10 && whole < this._lastTick && whole > 0) this.bus.emit('timer:tick', whole);
      this._lastTick = Math.min(this._lastTick, whole);
      if (this.timeLeft <= 0) { this.timeLeft = 0; this._finish('timeup'); }
    }

    // 5. periodic progress notification (live achievements / objectives)
    this._progressTimer -= dt;
    if (this._progressTimer <= 0) {
      this._progressTimer = PROGRESS_INTERVAL;
      this.bus.emit('progress', this);
    }
  }

  _handleAbilities(input) {
    const p = this.player;
    if (input.consume('dash')) {
      const r = p.tryDash(input.moveX, input.moveY);
      if (r === 'ok') { this.dashes++; this.bus.emit('ability', { id: 'dash', x: p.x, y: p.y }); }
      else this.bus.emit('ability:denied', { id: 'dash', reason: r });
    }
    if (input.consume('pulse')) {
      const r = p.tryPulse();
      if (r === 'ok') this._firePulse();
      else this.bus.emit('ability:denied', { id: 'pulse', reason: r });
    }
    if (input.consume('shield')) {
      const r = p.tryShield();
      if (r === 'ok') { this.shields++; this.bus.emit('ability', { id: 'shield', x: p.x, y: p.y }); }
      else this.bus.emit('ability:denied', { id: 'shield', reason: r });
    }
  }

  _firePulse() {
    const p = this.player;
    this.pulses++;
    const radius = ABILITIES.pulse.radius;
    let killed = 0;
    const list = this.enemies.active;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.r) {
        this._kill(e, 'pulse');
        killed++;
      }
    }
    if (killed > this.bestPulseKills) this.bestPulseKills = killed;
    // Rift Pulse also slams active boss & clears nearby enemy bullets!
    const b = this.bosses.boss;
    if (b && b.alive && Math.hypot(b.x - p.x, b.y - p.y) <= radius + b.r) {
      const res = this.bosses.damageBoss(BOSS.pulseDamage, 'pulse');
      if (res.hit) this.bus.emit('boss:hit', { x: b.x, y: b.y, amount: BOSS.pulseDamage, color: b.def.color, source: 'pulse' });
      killed++;
    }
    const projs = this.bosses.projectiles.active;
    for (let i = projs.length - 1; i >= 0; i--) {
      if (Math.hypot(projs[i].x - p.x, projs[i].y - p.y) <= radius + projs[i].r) {
        this.bosses.projectiles.releaseAt(i);
      }
    }
    if (killed >= 2) this.hitStop = Math.max(this.hitStop, FEEL.hitStopPulse);
    this.bus.emit('ability', { id: 'pulse', x: p.x, y: p.y, radius, killed });
  }

  _scoreMult() {
    return this.powerup && this.powerup.id === 'overdrive' ? 2 : 1;
  }

  _collideBolts() {
    const bolts = this.bosses.bolts.active;
    const boss = this.bosses.boss;
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bl = bolts[i];
      let spent = false;
      if (boss && boss.alive && circlesOverlap(bl.x, bl.y, bl.r, boss.x, boss.y, boss.r)) {
        const res = this.bosses.damageBoss(bl.damage, 'bolt');
        if (res.hit) this.bus.emit('boss:hit', { x: bl.x, y: bl.y, amount: bl.damage, color: bl.color, source: 'bolt' });
        spent = true;
      } else {
        const list = this.enemies.active;
        for (let j = list.length - 1; j >= 0; j--) {
          const e = list[j];
          if (circlesOverlap(bl.x, bl.y, bl.r, e.x, e.y, e.r)) {
            this._kill(e, 'bolt');
            spent = true;
            break;
          }
        }
      }
      if (spent) this.bosses.bolts.releaseAt(i);
    }
  }

  _collideBossAndProjectiles() {
    const p = this.player;
    const boss = this.bosses.boss;
    if (boss && boss.alive) {
      if (circlesOverlap(p.x, p.y, p.hitR + (p.dashing ? DASH_LENIENCY : 0), boss.x, boss.y, boss.r)) {
        if (p.dashing || p.shieldActive) {
          if (this._bossContactCd <= 0) {
            this._bossContactCd = 0.25;
            const dmg = p.dashing ? BOSS.dashDamage : BOSS.shieldDamage;
            const res = this.bosses.damageBoss(dmg, p.dashing ? 'dash' : 'shield');
            if (res.hit) this.bus.emit('boss:hit', { x: p.x, y: p.y, amount: dmg, color: boss.def.color, source: p.dashing ? 'dash' : 'shield' });
          }
        } else if (p.invuln <= 0) {
          this._damageRaw(25, boss.x, boss.y, boss.def.color);
          if (this.over) return;
        }
      }
    }

    const projs = this.bosses.projectiles.active;
    for (let i = projs.length - 1; i >= 0; i--) {
      const pr = projs[i];
      if (circlesOverlap(p.x, p.y, p.hitR, pr.x, pr.y, pr.r)) {
        if (p.dashing || p.shieldActive) {
          this.bosses.projectiles.releaseAt(i);
          continue;
        }
        if (p.invuln > 0) continue;
        this.bosses.projectiles.releaseAt(i);
        this._damageRaw(pr.damage, pr.x, pr.y, pr.color);
        if (this.over) return;
      } else if (!p.dashing && !p.shieldActive && p.invuln <= 0 && pr.grazeCd <= 0 && circlesOverlap(p.x, p.y, p.r + GRAZE.radius * 0.72, pr.x, pr.y, pr.r)) {
        pr.grazeCd = GRAZE.cooldown;
        this.grazes++;
        p.addEnergy(GRAZE.energy);
        p.grazeFlash = 0.25;
        const pts = this.score.addPickup(GRAZE.score * this._scoreMult());
        this.bus.emit('graze', { x: p.x, y: p.y, ex: pr.x, ey: pr.y, color: pr.color, points: pts, combo: this.score.combo });
      }
    }
  }

  _onBossDefeated(boss) {
    this.bossKills++;
    const bonus = BOSS.score * this._scoreMult();
    this.score.addBonus(bonus);
    this.player.heal(25);
    this.player.addEnergy(35);
    this.hitStop = Math.max(this.hitStop, 0.085);
    this.banner(`${boss.name} DESTROYED +${bonus}`, '#ffd84d', 2.6);
    this.collectibles.spawnPowerup(this.player, this.enemies.active, 'overdrive');
    this.bus.emit('boss:defeated', { x: boss.x, y: boss.y, name: boss.name, color: boss.def.color, bonus });
  }

  _damageRaw(dmg, ex, ey, color) {
    const p = this.player;
    this.damageTaken += dmg;
    this.noDamage = 0;
    this.score.breakCombo();
    this.difficulty.notifyDamage();
    const dx = p.x - ex;
    const dy = p.y - ey;
    const len = Math.hypot(dx, dy) || 1;
    p.vx += (dx / len) * PLAYER.knockback;
    p.vy += (dy / len) * PLAYER.knockback;
    const died = p.hurt(dmg);
    this.hitStop = Math.max(this.hitStop, died ? 0 : FEEL.hitStopHit);
    this.bus.emit('player:hit', { x: p.x, y: p.y, amount: dmg, ex, ey, color });
    if (died) this._finish('dead');
  }

  _collideEnemies() {
    const p = this.player;
    const list = this.enemies.active;
    this.hash.clear();
    for (let i = 0; i < list.length; i++) this.hash.insert(list[i]);

    const reach = p.hitR + (p.dashing ? DASH_LENIENCY : 0);
    const hits = this._hits;
    hits.length = 0;
    this.hash.queryCircle(p.x, p.y, reach, hits);

    for (let i = 0; i < hits.length; i++) {
      const e = hits[i];
      if (p.dashing) {
        this.dashKillStreak++;
        this._kill(e, 'dash', this.dashKillStreak);
        this.hitStop = Math.max(this.hitStop, FEEL.hitStopDashKill);
      } else if (p.shieldActive) {
        this._kill(e, 'shield');
      } else if (p.invuln > 0) continue; // i-frames: enemies pass through
      else {
        this._damagePlayer(e);
        if (this.over) return;
      }
    }

    // Near-miss / Graze detection: rewards daring dodges with energy, score & electric sparks.
    if (!p.dashing && !p.shieldActive && p.invuln <= 0) {
      hits.length = 0;
      this.hash.queryCircle(p.x, p.y, p.r + GRAZE.radius, hits);
      for (let i = 0; i < hits.length; i++) {
        const e = hits[i];
        if (e.grazeCd > 0) continue;
        e.grazeCd = GRAZE.cooldown;
        this.grazes++;
        p.addEnergy(GRAZE.energy);
        p.grazeFlash = 0.28;
        const pts = this.score.addPickup(GRAZE.score * this._scoreMult());
        this.bus.emit('graze', { x: p.x, y: p.y, ex: e.x, ey: e.y, color: e.def.color, points: pts, combo: this.score.combo });
      }
    }
  }

  _damagePlayer(enemy) {
    const p = this.player;
    const dmg = enemy.def.damage;
    this.damageTaken += dmg;
    this.noDamage = 0;
    this.score.breakCombo();
    this.difficulty.notifyDamage();
    // knock the player away from the impact point
    const dx = p.x - enemy.x;
    const dy = p.y - enemy.y;
    const len = Math.hypot(dx, dy) || 1;
    p.vx += (dx / len) * PLAYER.knockback;
    p.vy += (dy / len) * PLAYER.knockback;
    const died = p.hurt(dmg);
    this.hitStop = Math.max(this.hitStop, died ? 0 : FEEL.hitStopHit);
    this.bus.emit('player:hit', { x: p.x, y: p.y, amount: dmg, ex: enemy.x, ey: enemy.y, color: enemy.def.color });
    this.enemies.remove(enemy); // the attacker is spent on impact (no score)
    if (died) this._finish('dead');
  }

  _kill(enemy, cause, streak = 0) {
    const pts = this.score.addKill(enemy.def.score * this._scoreMult());
    this.kills++;
    if (enemy.type === 'splitter' && cause !== 'pulse') this.hitStop = Math.max(this.hitStop, FEEL.hitStopHeavyKill);
    this.bus.emit('enemy:killed', {
      x: enemy.x, y: enemy.y, r: enemy.r, type: enemy.type, color: enemy.def.color, cause, points: pts, streak, combo: this.score.combo,
    });
    if (enemy.type === 'splitter' && cause !== 'pulse') this.enemies.spawnShards(enemy);
    this.enemies.remove(enemy);
  }

  _collect(c) {
    const p = this.player;
    const def = c.def;
    let pts = 0;
    if (c.type === 'orb') {
      this.orbs++;
      p.addEnergy(def.energy);
      pts = this.score.addPickup(def.score * this._scoreMult());
    } else if (c.type === 'repair') {
      this.repairs++;
      p.heal(def.heal);
      this.score.addBonus(def.score);
      pts = def.score;
    } else if (c.type === 'shard') {
      this.shards++;
      if (this.timeLeft !== null) this.timeLeft += this.mode.shardBonus;
      pts = this.score.addPickup(def.score * this._scoreMult());
      this.banner(`+${this.mode.shardBonus} SECONDS`, COLLECTIBLES.shard.color, 1.2);
    } else if (POWERUPS[c.type]) {
      const pdef = POWERUPS[c.type];
      this.powerups++;
      this.powerup = { id: pdef.id, name: pdef.name, timer: pdef.duration, duration: pdef.duration, color: pdef.color };
      if (pdef.id === 'overdrive') p.addEnergy(25);
      pts = this.score.addPickup(def.score * this._scoreMult());
      this.banner(pdef.id === 'overdrive' ? 'OVERDRIVE 2× SCORE!' : `${pdef.name} ONLINE`, pdef.color, 1.6);
      this.bus.emit('powerup', { id: pdef.id, name: pdef.name, color: pdef.color, x: c.x, y: c.y });
    }
    this.bus.emit('collect', { type: c.type, x: c.x, y: c.y, color: def.color, points: pts });
  }

  _finish(reason) {
    if (this.over) return;
    this.over = true;
    this.endReason = reason;
    this.completed = reason === 'timeup';
    if (this.completed) {
      if (this.mode.id === 'timeattack') {
        this.score.addBonus(Math.round(this.player.health) * SCORING.timeAttackHealthBonus);
      } else if (this.mode.id === 'daily') {
        this.score.addBonus(SCORING.dailyClearBonus);
      }
    }
    this.bus.emit('progress', this);
    this.bus.emit('session:end', { reason, completed: this.completed });
  }

  /** End the run early (quit/restart from the pause menu). */
  abort() {
    this._finish('quit');
  }

  /** Snapshot of per-run statistics used by stats, achievements and daily objectives. */
  getRunStats() {
    return {
      mode: this.mode.id,
      time: this.elapsed,
      score: this.score.score,
      kills: this.kills,
      orbs: this.orbs,
      repairs: this.repairs,
      shards: this.shards,
      collectibles: this.orbs + this.repairs + this.shards,
      damageTaken: this.damageTaken,
      dashes: this.dashes,
      pulses: this.pulses,
      shields: this.shields,
      grazes: this.grazes,
      bossKills: this.bossKills,
      powerups: this.powerups,
      maxCombo: this.score.maxCombo,
      longestNoDamage: this.longestNoDamage,
      bestPulseKills: this.bestPulseKills,
      completed: this.completed,
      endReason: this.endReason,
    };
  }
}
