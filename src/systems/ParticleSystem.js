import { ObjectPool } from '../core/ObjectPool.js';

/**
 * Pooled particles (velocity-stretched sparks, vapor smoke, glowing orbs), physical tumbling
 * metallic debris shards, electric lightning arcs, shockwave rings and popping score text.
 * All objects are recycled, so steady-state gameplay allocates nothing here.
 */
export class ParticleSystem {
  constructor() {
    this.enabled = true;
    this.particles = new ObjectPool(
      () => ({
        x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2,
        color: '#fff', drag: 0, grow: 0, kind: 'spark',
      }),
      null,
      { max: 900 },
    );
    this.debris = new ObjectPool(
      () => ({
        x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 5,
        rot: 0, vrot: 0, drag: 1.6, color: '#8fa0c8', edge: '#00e5ff', sides: 3,
      }),
      null,
      { max: 180 },
    );
    this.arcs = new ObjectPool(
      () => ({ x1: 0, y1: 0, x2: 0, y2: 0, life: 0, max: 0.2, color: '#00e5ff', width: 2, seed: 0 }),
      null,
      { max: 24 },
    );
    this.rings = new ObjectPool(
      () => ({ x: 0, y: 0, r: 0, maxR: 1, life: 0, max: 1, color: '#fff', width: 3 }),
      null,
      { max: 28 },
    );
    this.texts = new ObjectPool(
      () => ({ x: 0, y: 0, text: '', life: 0, max: 1, color: '#fff', size: 16, bold: true }),
      null,
      { max: 28 },
    );
  }

  setCap(cap) {
    this.particles.max = cap;
    this.debris.max = Math.max(30, Math.floor(cap / 5));
    this.rings.max = Math.max(8, Math.floor(cap / 20));
  }

  /**
   * Emit a radial or directional particle burst.
   * @param {number} x @param {number} y
   * @param {{count?:number,color?:string,speed?:number,life?:number,size?:number,drag?:number,angle?:number,arc?:number,grow?:number,kind?:'spark'|'smoke'|'glow'}} o
   */
  burst(x, y, o) {
    if (!this.enabled) return;
    const count = o.count ?? 12;
    const speed = o.speed ?? 180;
    const life = o.life ?? 0.5;
    const angle = o.angle ?? 0;
    const arc = o.arc ?? Math.PI * 2;
    const kind = o.kind ?? 'spark';
    for (let i = 0; i < count; i++) {
      const p = this.particles.acquire();
      if (!p) return;
      const a = angle + (Math.random() - 0.5) * arc;
      const s = speed * (0.28 + Math.random() * 0.72);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.max = life * (0.55 + Math.random() * 0.65);
      p.life = p.max;
      p.size = (o.size ?? 3) * (0.6 + Math.random() * 0.8);
      p.color = o.color ?? '#fff';
      p.drag = o.drag ?? (kind === 'smoke' ? 3.2 : 2.2);
      p.grow = o.grow ?? (kind === 'smoke' ? 28 : 0);
      p.kind = kind;
    }
  }

  /** Emit tumbling metallic hull debris shards after a destruction. */
  shatter(x, y, { count = 7, color = '#20263b', edge = '#ff4d6d', speed = 260, size = 6, life = 0.9 } = {}) {
    if (!this.enabled) return;
    for (let i = 0; i < count; i++) {
      const d = this.debris.acquire();
      if (!d) return;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.75);
      d.x = x + Math.cos(a) * 4;
      d.y = y + Math.sin(a) * 4;
      d.vx = Math.cos(a) * s;
      d.vy = Math.sin(a) * s;
      d.rot = Math.random() * Math.PI * 2;
      d.vrot = (Math.random() - 0.5) * 14;
      d.drag = 1.4 + Math.random() * 1.2;
      d.size = size * (0.65 + Math.random() * 0.75);
      d.max = life * (0.6 + Math.random() * 0.6);
      d.life = d.max;
      d.color = color;
      d.edge = edge;
      d.sides = Math.random() < 0.55 ? 3 : 4;
    }
  }

  /** Emit a crackling electric arc between two points (grazes, shield zaps). */
  arc(x1, y1, x2, y2, color = '#00e5ff', life = 0.2, width = 2) {
    if (!this.enabled) return;
    const a = this.arcs.acquire();
    if (!a) return;
    a.x1 = x1; a.y1 = y1; a.x2 = x2; a.y2 = y2;
    a.life = life; a.max = life;
    a.color = color; a.width = width;
    a.seed = Math.random() * 1000;
  }

  /** Emit an expanding shockwave ring. */
  ring(x, y, maxR, color, life = 0.45, width = 3) {
    if (!this.enabled) return;
    const r = this.rings.acquire();
    if (!r) return;
    r.x = x; r.y = y; r.r = 4; r.maxR = maxR; r.max = life; r.life = life; r.color = color; r.width = width;
  }

  /** Floating text (score & combat callouts). Shown even with particles disabled. */
  text(x, y, text, color = '#fff', size = 16, life = 0.85) {
    const t = this.texts.acquire();
    if (!t) return;
    t.x = x; t.y = y; t.text = text; t.color = color; t.size = size; t.max = life; t.life = life; t.bold = true;
  }

  update(dt) {
    const ps = this.particles.active;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.releaseAt(i); continue; }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.5, p.size + p.grow * dt);
    }

    const ds = this.debris.active;
    for (let i = ds.length - 1; i >= 0; i--) {
      const d = ds[i];
      d.life -= dt;
      if (d.life <= 0) { this.debris.releaseAt(i); continue; }
      const damp = Math.max(0, 1 - d.drag * dt);
      d.vx *= damp;
      d.vy *= damp;
      d.vrot *= Math.max(0, 1 - 0.8 * dt);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.vrot * dt;
    }

    const as = this.arcs.active;
    for (let i = as.length - 1; i >= 0; i--) {
      const a = as[i];
      a.life -= dt;
      if (a.life <= 0) this.arcs.releaseAt(i);
    }

    const rs = this.rings.active;
    for (let i = rs.length - 1; i >= 0; i--) {
      const r = rs[i];
      r.life -= dt;
      if (r.life <= 0) { this.rings.releaseAt(i); continue; }
      const k = 1 - r.life / r.max;
      r.r = 4 + (r.maxR - 4) * (1 - (1 - k) * (1 - k) * (1 - k)); // crisp cubic ease-out
    }

    const ts = this.texts.active;
    for (let i = ts.length - 1; i >= 0; i--) {
      const t = ts[i];
      t.life -= dt;
      if (t.life <= 0) { this.texts.releaseAt(i); continue; }
      const k = 1 - t.life / t.max;
      t.y -= (46 - k * 24) * dt;
    }
  }

  clear() {
    this.particles.clear();
    this.debris.clear();
    this.arcs.clear();
    this.rings.clear();
    this.texts.clear();
  }
}
