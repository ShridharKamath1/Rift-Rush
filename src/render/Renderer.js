import { ARENA, QUALITY, ABILITIES, SHIPS } from '../config.js';
import { drawHud } from './Hud.js';
import { drawShipCraft, drawEnemyCraft, drawCollectible, drawBossCraft } from './SpriteArt.js';

const TAU = Math.PI * 2;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * High-craft Canvas 2D renderer with atmospheric nebula depth, animated collapsing rift
 * accretion vortex, industrial bulkhead arena frame, dynamic lighting pools, shaded craft,
 * velocity-stretched sparks, metallic debris, electric arcs, hazard beacons, low-hull
 * vignette, speedlines, and a live menu attract mode.
 */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.q = QUALITY.high;
    this.scale = 1;
    this.time = 0;
    this.shake = 0;
    this.damage = 0;
    this.empFlash = 0;
    this.gridScroll = 0;
    this.bg = null;
    this.vignette = null;
    this.ambientVig = null;
    this.stars = [];
    this.embers = [];
    this.nebulas = [
      { x: 0.22, y: 0.26, r: 390, color: '#0068ff', a: 0.13, speed: 0.11 },
      { x: 0.78, y: 0.68, r: 420, color: '#c41eff', a: 0.12, speed: -0.09 },
      { x: 0.54, y: 0.44, r: 330, color: '#00c8ff', a: 0.11, speed: 0.15 },
      { x: 0.18, y: 0.78, r: 300, color: '#ff2b8a', a: 0.08, speed: 0.07 },
    ];
    this._seedStars(160);
    this._seedEmbers(38);
    // Lightweight autonomous attract-mode actors shown behind the menu
    this._demoDrones = Array.from({ length: 6 }, (_, i) => ({
      phase: (i / 6) * TAU,
      radiusX: 290 + (i % 3) * 115,
      radiusY: 165 + (i % 2) * 85,
      speed: (i % 2 ? -1 : 1) * (0.28 + i * 0.04),
      type: ['drifter', 'weaver', 'chaser', 'dasher', 'splitter', 'weaver'][i],
      spin: i * 1.2,
      id: 900 + i,
      def: {
        drifter: { color: '#ff4d6d' }, weaver: { color: '#ffb703' },
        chaser: { color: '#b388ff' }, dasher: { color: '#ff7a1a' }, splitter: { color: '#2ee6a6' },
      }[['drifter', 'weaver', 'chaser', 'dasher', 'splitter', 'weaver'][i]],
      r: i === 4 ? 22 : 14,
      ang: 0, vx: 1, vy: 0, state: 'drift', heat: 0.2,
    }));
  }

  _seedStars(n) {
    this.stars.length = 0;
    for (let i = 0; i < n; i++) {
      const layer = i % 3;
      this.stars.push({
        x: Math.random() * ARENA.width,
        y: Math.random() * ARENA.height,
        z: 0.25 + layer * 0.42,
        s: 0.7 + layer * 0.55 + Math.random() * 0.6,
        a: 0.22 + layer * 0.18 + Math.random() * 0.35,
        tint: i % 9 === 0 ? '#9be7ff' : i % 13 === 0 ? '#ffc7f9' : '#e6f0ff',
      });
    }
  }

  _seedEmbers(n) {
    this.embers.length = 0;
    for (let i = 0; i < n; i++) {
      this.embers.push({
        x: Math.random() * ARENA.width,
        y: Math.random() * ARENA.height,
        vx: (Math.random() - 0.5) * 26,
        vy: -14 - Math.random() * 24,
        r: 1 + Math.random() * 2.1,
        a: 0.18 + Math.random() * 0.42,
        c: i % 3 === 0 ? '#ff3df2' : '#00e5ff',
        p: Math.random() * TAU,
      });
    }
  }

  setQuality(name) {
    this.q = QUALITY[name] || QUALITY.high;
    this._buildStatic();
  }

  addShake(amount) { this.shake = Math.max(this.shake, amount); }
  flashDamage() { this.damage = 1; }
  flashEmp(amount = 0.85) { this.empFlash = Math.max(this.empFlash, amount); }

  resize(cssW, cssH, dpr) {
    const ratio = Math.min(dpr || 1, this.q.dprCap);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.max(1, Math.round(cssW * ratio));
    this.canvas.height = Math.max(1, Math.round(cssH * ratio));
    this.scale = this.canvas.width / ARENA.width;
    this._buildStatic();
  }

  _buildStatic() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    };
    const s = this.scale;

    // 1. Deep space backdrop + subtle ambient industrial frame
    const bg = mk();
    const b = bg.getContext('2d');
    b.scale(s, s);
    const grad = b.createRadialGradient(
      ARENA.width * 0.5, ARENA.height * 0.48, 40,
      ARENA.width * 0.5, ARENA.height * 0.5, ARENA.width * 0.68,
    );
    grad.addColorStop(0, '#0f0e29');
    grad.addColorStop(0.45, '#07081a');
    grad.addColorStop(1, '#020309');
    b.fillStyle = grad;
    b.fillRect(0, 0, ARENA.width, ARENA.height);

    // Subtle hexagonal micro-mesh texture for deck depth (low-cost cached pattern)
    b.strokeStyle = 'rgba(0, 229, 255, 0.025)';
    b.lineWidth = 1;
    const step = 64;
    for (let x = 0; x < ARENA.width; x += step) {
      b.beginPath(); b.moveTo(x, 0); b.lineTo(x, ARENA.height); b.stroke();
    }
    for (let y = 0; y < ARENA.height; y += step) {
      b.beginPath(); b.moveTo(0, y); b.lineTo(ARENA.width, y); b.stroke();
    }
    this.bg = bg;

    // 2. Red damage vignette
    const vg = mk();
    const v = vg.getContext('2d');
    v.scale(s, s);
    const rg = v.createRadialGradient(
      ARENA.width / 2, ARENA.height / 2, ARENA.height * 0.28,
      ARENA.width / 2, ARENA.height / 2, ARENA.width * 0.62,
    );
    rg.addColorStop(0, 'rgba(255, 22, 68, 0)');
    rg.addColorStop(0.7, 'rgba(255, 22, 68, 0.22)');
    rg.addColorStop(1, 'rgba(255, 22, 68, 0.92)');
    v.fillStyle = rg;
    v.fillRect(0, 0, ARENA.width, ARENA.height);
    this.vignette = vg;

    // 3. Soft cinematic outer vignette
    const av = mk();
    const a = av.getContext('2d');
    a.scale(s, s);
    const ag = a.createRadialGradient(
      ARENA.width / 2, ARENA.height / 2, ARENA.height * 0.42,
      ARENA.width / 2, ARENA.height / 2, ARENA.width * 0.66,
    );
    ag.addColorStop(0, 'rgba(0, 0, 0, 0)');
    ag.addColorStop(1, 'rgba(0, 0, 8, 0.56)');
    a.fillStyle = ag;
    a.fillRect(0, 0, ARENA.width, ARENA.height);
    this.ambientVig = av;

    this._seedStars(this.q.stars);
  }

  render(f) {
    const ctx = this.ctx;
    const dt = f.dt;
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 30);
    this.damage = Math.max(0, this.damage - dt * 2.2);
    this.empFlash = Math.max(0, this.empFlash - dt * 3.2);
    const s = this.scale;
    const session = f.session;
    const intensity = session ? session.difficulty.params.intensity : 0.35;
    const dashing = !!(session && session.player.dashing);

    // 1. Static deep-space backdrop
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.bg, 0, 0);

    // Apply camera shake + subtle micro-parallax towards player position
    const camX = session ? (ARENA.width / 2 - session.player.x) * 0.025 : 0;
    const camY = session ? (ARENA.height / 2 - session.player.y) * 0.025 : 0;
    const sx = f.shakeEnabled && this.shake > 0.1 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = f.shakeEnabled && this.shake > 0.1 ? (Math.random() - 0.5) * this.shake : 0;
    ctx.setTransform(s, 0, 0, s, sx * s, sy * s);

    // 2. Volumetric nebula & animated receding orbital deck grid
    this._drawNebula(ctx, camX, camY, intensity);
    this._drawPerspectiveGrid(ctx, dt, intensity, camX);
    this._drawStars(ctx, dt, session, dashing);
    this._drawRiftCore(ctx, intensity, camX * 0.8, camY * 0.8);
    this._drawEmbers(ctx, dt);

    // 3. World entities
    if (session) {
      if (session.enemies.surgeWarning) this._drawSurgeWarning(ctx, session.enemies.surgeWarning);
      this._drawCollectibles(ctx, session);
      this._drawEnemies(ctx, session);
      if (session.bosses && session.bosses.active) this._drawBoss(ctx, session.bosses.boss);
      if (session.bosses) {
        this._drawBolts(ctx, session.bosses.bolts.active);
        this._drawProjectiles(ctx, session.bosses.projectiles.active);
      }
      if (!(session.over && session.endReason === 'dead')) {
        this._drawPlayer(ctx, session.player, f.ship, session.powerup);
      }
      this._drawRepairWaypoint(ctx, session);
    } else {
      // Live animated attract-mode battle behind menu screens!
      this._drawAttractMode(ctx, dt, f.ship || SHIPS[0]);
    }

    this._drawParticles(ctx, f.particles);
    this._drawBulkheadFrame(ctx, intensity, session ? session.enemies.surgeWarning : null);

    if (dashing) this._drawSpeedlines(ctx, session.player);

    // 4. Screen-space filmic post-processing & vignettes
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.ambientVig, 0, 0);

    // EMP / Rift Pulse subtle cyan bloom flash
    if (this.empFlash > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(0, 229, 255, ${this.empFlash * 0.16})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalCompositeOperation = 'source-over';
    }

    // Damage flash + low-hull rhythmic heartbeat vignette + boss warning pulse
    const lowHull = session && !session.over && session.player.health / session.player.maxHealth < 0.35;
    const bossWarn = session && session.bosses && session.bosses.warning;
    const lowPulse = lowHull ? 0.18 + 0.18 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 6.5), 3) : 0;
    const warnPulse = bossWarn ? 0.14 + 0.22 * (0.5 + 0.5 * Math.sin(this.time * 12)) : 0;
    const vigAlpha = Math.max(this.damage * 0.65, lowPulse, warnPulse);
    if (vigAlpha > 0.01) {
      ctx.globalAlpha = clamp(vigAlpha, 0, 0.8);
      ctx.drawImage(this.vignette, 0, 0);
      ctx.globalAlpha = 1;
    }

    // 5. Crisp un-shaken HUD
    if (session) {
      ctx.setTransform(s, 0, 0, s, 0, 0);
      drawHud(ctx, {
        session, labels: f.labels, dailyProgress: f.dailyProgress,
        fps: f.fps, hideAbilities: f.hideAbilities, time: this.time,
      });
    } else if (f.fps) {
      ctx.setTransform(s, 0, 0, s, 0, 0);
      ctx.font = '600 11px sans-serif';
      ctx.fillStyle = '#6b7aa0';
      ctx.fillText(`${f.fps} FPS`, 24, ARENA.height - 10);
    }
  }

  _drawNebula(ctx, camX, camY, intensity) {
    if (this.q.glow === 0) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const nb of this.nebulas) {
      const ox = Math.sin(this.time * nb.speed + nb.y * 5) * 38;
      const oy = Math.cos(this.time * nb.speed * 0.8 + nb.x * 4) * 24;
      const x = nb.x * ARENA.width + ox + camX * 1.4;
      const y = nb.y * ARENA.height + oy + camY * 1.4;
      const r = nb.r * (0.94 + intensity * 0.16);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hexToRgba(nb.color, nb.a * (0.85 + intensity * 0.45)));
      g.addColorStop(0.5, hexToRgba(nb.color, nb.a * 0.35));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  _drawPerspectiveGrid(ctx, dt, intensity, camX) {
    this.gridScroll = (this.gridScroll + dt * (0.18 + intensity * 0.36)) % 1;
    const hz = ARENA.height * 0.42;
    const cx = ARENA.width / 2 + camX * 2.2;
    ctx.save();
    ctx.lineWidth = 1;
    // Perspective vertical converging rails
    for (let i = -14; i <= 14; i++) {
      const alpha = 0.035 + (1 - Math.abs(i) / 15) * 0.055;
      ctx.strokeStyle = i % 4 === 0
        ? `rgba(255, 61, 242, ${alpha * (0.7 + intensity * 0.6)})`
        : `rgba(0, 229, 255, ${alpha * (0.8 + intensity * 0.5)})`;
      ctx.beginPath();
      ctx.moveTo(cx + i * 24, hz);
      ctx.lineTo(cx + i * 165, ARENA.height);
      ctx.stroke();
    }
    // Scrolling horizontal depth bands
    const rows = 13;
    for (let i = 0; i < rows; i++) {
      const frac = (i + this.gridScroll) / rows;
      const y = hz + Math.pow(frac, 2.35) * (ARENA.height - hz);
      ctx.strokeStyle = `rgba(0, 229, 255, ${0.02 + frac * (0.075 + intensity * 0.045)})`;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(ARENA.width, y); ctx.stroke();
    }
    // Subtle horizon glow strip
    const hg = ctx.createLinearGradient(0, hz - 14, 0, hz + 22);
    hg.addColorStop(0, 'rgba(0,229,255,0)');
    hg.addColorStop(0.5, `rgba(120, 90, 255, ${0.08 + intensity * 0.08})`);
    hg.addColorStop(1, 'rgba(0,229,255,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, hz - 14, ARENA.width, 36);
    ctx.restore();
  }

  _drawStars(ctx, dt, session, dashing) {
    const pvX = session ? -session.player.vx * 0.08 : 0;
    const pvY = session ? -session.player.vy * 0.08 : 18;
    const speedBoost = dashing ? 3.2 : 1;
    for (const st of this.stars) {
      st.x += pvX * st.z * dt;
      st.y += (16 + Math.abs(pvY) * 0.25) * st.z * speedBoost * dt;
      if (st.y > ARENA.height) { st.y = 0; st.x = Math.random() * ARENA.width; }
      if (st.x < 0) st.x += ARENA.width;
      else if (st.x > ARENA.width) st.x -= ARENA.width;
      const twinkle = 0.65 + 0.35 * Math.sin(this.time * 2.8 + st.x * 0.07);
      ctx.globalAlpha = st.a * twinkle;
      ctx.fillStyle = st.tint;
      if (dashing && st.z > 0.5) {
        // Motion-streak stars while phase dashing
        ctx.strokeStyle = st.tint;
        ctx.lineWidth = st.s * 0.7;
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(st.x - session.player.dashDx * st.z * 26, st.y - session.player.dashDy * st.z * 26);
        ctx.stroke();
      } else {
        ctx.fillRect(st.x, st.y, st.s, st.s);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Living collapsing rift accretion vortex at the arena core. */
  _drawRiftCore(ctx, intensity, ox, oy) {
    const cx = ARENA.width / 2 + ox;
    const cy = ARENA.height * 0.48 + oy;
    const spinMul = 1 + intensity * 1.4;
    const pulse = 1 + 0.04 * Math.sin(this.time * 2.1);

    ctx.save();
    ctx.translate(cx, cy);

    // Outer event-horizon ambient bloom
    ctx.globalCompositeOperation = 'lighter';
    const outer = ctx.createRadialGradient(0, 0, 26, 0, 0, 285 * pulse);
    outer.addColorStop(0, `rgba(255, 61, 242, ${0.14 + intensity * 0.1})`);
    outer.addColorStop(0.35, `rgba(0, 229, 255, ${0.09 + intensity * 0.06})`);
    outer.addColorStop(0.7, 'rgba(60, 20, 140, 0.04)');
    outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath(); ctx.arc(0, 0, 285 * pulse, 0, TAU); ctx.fill();

    // Swirling elliptical accretion arcs
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(this.time * (0.09 + i * 0.055) * spinMul * (i % 2 ? -1 : 1) + i * 0.7);
      ctx.strokeStyle = i % 2 === 0
        ? `rgba(0, 229, 255, ${0.12 + intensity * 0.09})`
        : `rgba(255, 61, 242, ${0.11 + intensity * 0.08})`;
      ctx.lineWidth = i === 0 ? 2.5 : 1.6;
      ctx.setLineDash([42 + i * 18, 26 + i * 12]);
      ctx.beginPath();
      ctx.ellipse(0, 0, (118 + i * 52) * pulse, (108 + i * 48) * pulse, 0.25 * i, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.setLineDash([]);

    // Inner dark gravitational void core with photon ring
    ctx.globalCompositeOperation = 'source-over';
    const core = ctx.createRadialGradient(0, 0, 8, 0, 0, 56 * pulse);
    core.addColorStop(0, 'rgba(2, 2, 10, 0.9)');
    core.addColorStop(0.72, 'rgba(10, 6, 30, 0.6)');
    core.addColorStop(1, 'rgba(0, 229, 255, 0)');
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(0, 0, 56 * pulse, 0, TAU); ctx.fill();

    ctx.strokeStyle = `rgba(0, 229, 255, ${0.18 + intensity * 0.16})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 44 * pulse, 0, TAU); ctx.stroke();

    ctx.restore();
  }

  _drawEmbers(ctx, dt) {
    if (this.q.glow === 0) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.embers) {
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.y < -10) { e.y = ARENA.height + 10; e.x = Math.random() * ARENA.width; }
      if (e.x < -10) e.x = ARENA.width + 10;
      else if (e.x > ARENA.width + 10) e.x = -10;
      const flicker = 0.5 + 0.5 * Math.sin(this.time * 3.5 + e.p);
      ctx.globalAlpha = e.a * flicker;
      ctx.fillStyle = e.c;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /** Pulsing red laser hazard edge + emerald safe corridor marker before a Rift Surge launches. */
  _drawSurgeWarning(ctx, w) {
    const { side, n, span, gap, progress } = w;
    const blink = 0.5 + 0.5 * Math.sin(this.time * (18 + progress * 24));
    const slotW = span / n;
    const depth = 46 + progress * 28;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const safe = i === gap || i === gap + 1;
      const start = i * slotW;
      const color = safe ? 'rgba(67, 255, 154,' : 'rgba(255, 45, 85,';
      const alpha = safe ? 0.24 + blink * 0.16 : 0.2 + blink * 0.34;
      let g;
      if (side === 0) {
        g = ctx.createLinearGradient(0, 0, 0, depth);
        g.addColorStop(0, `${color}${alpha})`); g.addColorStop(1, `${color}0)`);
        ctx.fillStyle = g;
        ctx.fillRect(start + 2, 6, slotW - 4, depth);
        ctx.fillStyle = `${color}${safe ? 0.85 : 0.9})`;
        ctx.fillRect(start + 3, 6, slotW - 6, 4);
      } else if (side === 2) {
        g = ctx.createLinearGradient(0, ARENA.height, 0, ARENA.height - depth);
        g.addColorStop(0, `${color}${alpha})`); g.addColorStop(1, `${color}0)`);
        ctx.fillStyle = g;
        ctx.fillRect(start + 2, ARENA.height - depth - 6, slotW - 4, depth);
        ctx.fillStyle = `${color}${safe ? 0.85 : 0.9})`;
        ctx.fillRect(start + 3, ARENA.height - 10, slotW - 6, 4);
      } else if (side === 1) {
        g = ctx.createLinearGradient(ARENA.width, 0, ARENA.width - depth, 0);
        g.addColorStop(0, `${color}${alpha})`); g.addColorStop(1, `${color}0)`);
        ctx.fillStyle = g;
        ctx.fillRect(ARENA.width - depth - 6, start + 2, depth, slotW - 4);
        ctx.fillStyle = `${color}${safe ? 0.85 : 0.9})`;
        ctx.fillRect(ARENA.width - 10, start + 3, 4, slotW - 6);
      } else {
        g = ctx.createLinearGradient(0, 0, depth, 0);
        g.addColorStop(0, `${color}${alpha})`); g.addColorStop(1, `${color}0)`);
        ctx.fillStyle = g;
        ctx.fillRect(6, start + 2, depth, slotW - 4);
        ctx.fillStyle = `${color}${safe ? 0.85 : 0.9})`;
        ctx.fillRect(6, start + 3, 4, slotW - 6);
      }
    }
    ctx.restore();
  }

  /** Industrial metallic arena perimeter frame with corner emitter pylons. */
  _drawBulkheadFrame(ctx, intensity, surgeWarn) {
    const W = ARENA.width;
    const H = ARENA.height;
    const borderCol = surgeWarn
      ? `rgba(255, 65, 95, ${0.45 + 0.3 * Math.sin(this.time * 22)})`
      : `rgba(0, 229, 255, ${0.28 + intensity * 0.16})`;

    ctx.save();
    // Outer beveled dark armor rim
    ctx.strokeStyle = 'rgba(10, 14, 28, 0.92)';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, W - 10, H - 10);

    // Crisp glowing inner energy rail
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(6, 6, W - 12, H - 12);

    // Reinforced corner power pylons (angled sci-fi brackets)
    const c = 36;
    const corners = [
      [6, 6, 1, 1], [W - 6, 6, -1, 1],
      [6, H - 6, 1, -1], [W - 6, H - 6, -1, -1],
    ];
    ctx.strokeStyle = surgeWarn ? '#ff4d6d' : '#ff3df2';
    ctx.lineWidth = 3.2;
    for (const [x, y, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x, y + dy * c);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * c, y);
      ctx.stroke();
      // Pulsing corner status node
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.time * 4 + x);
      ctx.beginPath(); ctx.arc(x + dx * 6, y + dy * 6, 2.2, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  _drawCollectibles(ctx, session) {
    const glow = this.q.glow;
    for (const c of session.collectibles.active) {
      const remaining = c.life - c.age;
      if (remaining < 2 && Math.floor(this.time * 12) % 2 === 0) continue;
      const bob = Math.sin(this.time * 4.5 + c.bob) * 2.5;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      drawCollectible(ctx, c, this.time, glow);
      ctx.restore();
    }
  }

  _drawEnemies(ctx, session) {
    const glow = this.q.glow;
    for (const e of session.enemies.active) {
      ctx.save();
      ctx.translate(e.x, e.y);

      // Dasher telegraph: precision rail-laser lock line + shrinking reticle ring
      if (e.type === 'dasher' && e.state === 'aim') {
        const locked = e.timer >= e.def.lockTime;
        const frac = clamp(e.timer / e.def.aimTime, 0, 1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Beam glow
        ctx.strokeStyle = locked ? '#fff2cc' : e.def.color;
        ctx.globalAlpha = locked ? 0.65 + 0.3 * Math.sin(this.time * 36) : 0.28;
        ctx.lineWidth = locked ? 3.2 : 1.5;
        ctx.setLineDash(locked ? [] : [12, 8]);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(e.lockX * 820, e.lockY * 820);
        ctx.stroke();
        ctx.setLineDash([]);
        // Charge reticle shrinking onto the drone
        const retR = e.r + (1 - frac) * 32;
        ctx.strokeStyle = locked ? '#ff4d6d' : '#ffb703';
        ctx.globalAlpha = 0.5 + frac * 0.45;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, retR, 0, TAU); ctx.stroke();
        ctx.restore();
      }

      drawEnemyCraft(ctx, e, this.time, glow);
      ctx.restore();
    }
  }

  _drawBoss(ctx, boss) {
    ctx.save();
    ctx.translate(boss.x, boss.y);
    drawBossCraft(ctx, boss, this.time, this.q.glow);
    ctx.restore();
  }

  _drawBolts(ctx, bolts) {
    if (!bolts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of bolts) {
      const spd = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / spd;
      const ny = b.vy / spd;
      const len = b.homing ? 26 : 19;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.homing ? 5.5 : 4;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - nx * len, b.y - ny * len);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - nx * (len * 0.65), b.y - ny * (len * 0.65));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawProjectiles(ctx, projs) {
    if (!projs.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pr of projs) {
      ctx.fillStyle = pr.color;
      ctx.globalAlpha = 0.35;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r * 1.9, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r * 0.45, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  _drawPlayer(ctx, p, ship, powerup = null) {
    // 1. Dash afterimage hologram ghosts
    if (p.afterimages && p.afterimages.length > 0) {
      ctx.save();
      for (const a of p.afterimages) {
        const frac = clamp(a.life / a.max, 0, 1);
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(a.facing);
        ctx.globalAlpha = frac * 0.32;
        drawShipCraft(ctx, ship, { thrust: 0.4, bank: a.bank, time: this.time, glow: 0, dashing: true });
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    const blink = p.invuln > 0 && !p.dashing && Math.floor(this.time * 20) % 2 === 0;
    ctx.globalAlpha = blink ? 0.32 : 1;

    // Speed plasma streak behind dashing ship
    if (p.dashing) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createLinearGradient(0, 0, -p.dashDx * 95, -p.dashDy * 95);
      sg.addColorStop(0, hexToRgba(ship.color, 0.72));
      sg.addColorStop(1, hexToRgba(ship.color, 0));
      ctx.strokeStyle = sg;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-p.dashDx * 95, -p.dashDy * 95);
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(p.facing);
    drawShipCraft(ctx, ship, {
      thrust: p.thrust, bank: p.bank, time: this.time,
      hitFlash: p.hitFlash, dashing: p.dashing, grazeFlash: p.grazeFlash, glow: this.q.glow,
    });
    ctx.rotate(-p.facing);

    // Overdrive golden radiant aura
    if (powerup && powerup.id === 'overdrive') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffd84d';
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(this.time * 16);
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 18 + Math.sin(this.time * 12) * 2, this.time * 3, this.time * 3 + TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Diegetic subtle graze flash halo
    if (p.grazeFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = (p.grazeFlash / 0.28) * 0.65;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, p.r + 14 + (0.28 - p.grazeFlash) * 45, 0, TAU); ctx.stroke();
      ctx.restore();
    }

    // Hexagonal Aegis energy shield dome
    if (p.shieldActive) {
      const frac = p.shieldTime / ABILITIES.shield.duration;
      const pulse = 0.62 + 0.22 * Math.sin(this.time * 12);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const shg = ctx.createRadialGradient(0, 0, p.r * 0.5, 0, 0, p.r + 16);
      shg.addColorStop(0, 'rgba(0, 229, 255, 0.05)');
      shg.addColorStop(0.7, 'rgba(0, 229, 255, 0.22)');
      shg.addColorStop(1, 'rgba(0, 229, 255, 0.55)');
      ctx.fillStyle = shg;
      ctx.beginPath(); ctx.arc(0, 0, p.r + 16, 0, TAU); ctx.fill();

      // Rotating hexagonal barrier ring
      ctx.save();
      ctx.rotate(this.time * 1.4);
      ctx.strokeStyle = `rgba(180, 248, 255, ${pulse})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const px = Math.cos(a) * (p.r + 14);
        const py = Math.sin(a) * (p.r + 14);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Outer countdown arc
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 21, -Math.PI / 2, -Math.PI / 2 + frac * TAU);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  /** Subtle waypoint indicator pointing to an active repair core when HP < 60%. */
  _drawRepairWaypoint(ctx, session) {
    if (session.player.health > 60) return;
    const p = session.player;
    let repair = null;
    for (const c of session.collectibles.active) {
      if (c.type === 'repair') { repair = c; break; }
    }
    if (!repair) return;
    const dx = repair.x - p.x;
    const dy = repair.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 140) return;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(p.x + Math.cos(ang) * 44, p.y + Math.sin(ang) * 44);
    ctx.rotate(ang);
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(this.time * 8);
    ctx.fillStyle = '#ff8fd0';
    ctx.beginPath();
    ctx.moveTo(8, 0); ctx.lineTo(-4, -5); ctx.lineTo(-2, 0); ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** Radial speedlines radiating from screen edges during Phase Dash. */
  _drawSpeedlines(ctx, p) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.25)';
    ctx.lineWidth = 1.6;
    const cx = ARENA.width / 2;
    const cy = ARENA.height / 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + Math.sin(this.time * 12 + i) * 0.08;
      const r0 = 260 + ((i * 53 + this.time * 420) % 240);
      const r1 = r0 + 90;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Live autonomous sci-fi patrol & rift battle behind the main menu. */
  _drawAttractMode(ctx, dt, ship) {
    const cx = ARENA.width / 2;
    const cy = ARENA.height * 0.5;
    const glow = this.q.glow;

    // Orbiting enemy drones patrolling the outer rift
    for (const d of this._demoDrones) {
      d.phase += d.speed * dt;
      d.spin += dt * 1.4;
      const x = cx + Math.cos(d.phase) * d.radiusX;
      const y = cy + Math.sin(d.phase * 1.2) * d.radiusY;
      const vx = -Math.sin(d.phase) * d.radiusX * d.speed;
      const vy = Math.cos(d.phase * 1.2) * d.radiusY * d.speed * 1.2;
      d.vx = vx; d.vy = vy;
      d.ang = Math.atan2(vy, vx);
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = 0.72;
      drawEnemyCraft(ctx, d, this.time, glow);
      ctx.restore();
    }

    // Two graceful hero fighters carving figure-8 paths across the rift
    const heroShips = [ship, SHIPS[1]];
    for (let i = 0; i < 2; i++) {
      const t = this.time * (i === 0 ? 0.52 : 0.44) + i * Math.PI;
      const x = cx + Math.sin(t) * (390 - i * 80);
      const y = cy + Math.sin(t * 2) * (170 + i * 25);
      const vx = Math.cos(t) * (390 - i * 80) * 0.52;
      const vy = Math.cos(t * 2) * (170 + i * 25) * 1.04;
      const ang = Math.atan2(vy, vx);
      const bank = Math.sin(t * 2) * 0.65;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalAlpha = i === 0 ? 0.92 : 0.68;
      drawShipCraft(ctx, heroShips[i], { thrust: 0.85, bank, time: this.time, glow });
      ctx.restore();
    }
  }

  _drawParticles(ctx, ps) {
    // 1. Tumbling physical hull debris shards (source-over for dark metallic silhouette)
    if (ps.debris) {
      for (const d of ps.debris.active) {
        const alpha = clamp(d.life / d.max, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rot);
        ctx.beginPath();
        for (let i = 0; i < d.sides; i++) {
          const a = (i / d.sides) * TAU;
          const rr = d.size * (i === 0 ? 1.25 : 0.82);
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fillStyle = d.color;
        ctx.fill();
        ctx.strokeStyle = d.edge;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Additive glowing sparks, vapor smoke & shockwave rings
    ctx.globalCompositeOperation = 'lighter';
    for (const p of ps.particles.active) {
      const alpha = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = p.kind === 'smoke' ? alpha * 0.24 : alpha;
      if (p.kind === 'spark') {
        const spd = Math.hypot(p.vx, p.vy);
        if (spd > 50) {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.size * 0.72);
          ctx.lineCap = 'round';
          const tail = Math.min(26, spd * 0.048);
          const nx = p.vx / spd;
          const ny = p.vy / spd;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - nx * tail, p.y - ny * tail);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
        }
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
    }

    // 3. Expanding shockwave rings
    for (const r of ps.rings.active) {
      const alpha = clamp(r.life / r.max, 0, 1);
      ctx.globalAlpha = alpha * 0.3;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * 3.2;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke();
      ctx.globalAlpha = alpha * 0.95;
      ctx.lineWidth = r.width;
      ctx.stroke();
    }

    // 4. Crackling electric arcs (near-miss grazes & shield hits)
    if (ps.arcs) {
      for (const a of ps.arcs.active) {
        const alpha = clamp(a.life / a.max, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = a.color;
        ctx.lineWidth = a.width;
        ctx.beginPath();
        ctx.moveTo(a.x1, a.y1);
        const segs = 5;
        for (let i = 1; i < segs; i++) {
          const t = i / segs;
          const jitter = Math.sin(this.time * 80 + a.seed + i * 3.7) * 14 * (1 - Math.abs(t - 0.5));
          const mx = a.x1 + (a.x2 - a.x1) * t + jitter;
          const my = a.y1 + (a.y2 - a.y1) * t - jitter * 0.7;
          ctx.lineTo(mx, my);
        }
        ctx.lineTo(a.x2, a.y2);
        ctx.stroke();
      }
    }

    // 5. Pop-scale floating combat & score callouts
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    for (const t of ps.texts.active) {
      const k = 1 - t.life / t.max;
      const pop = k < 0.14 ? 0.7 + (k / 0.14) * 0.45 : 1.15 - (k - 0.14) * 0.2;
      ctx.save();
      ctx.globalAlpha = clamp((t.life / t.max) * 1.6, 0, 1);
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      ctx.font = `900 ${t.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4, 6, 15, 0.85)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
