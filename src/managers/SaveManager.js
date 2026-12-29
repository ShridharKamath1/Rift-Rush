import {
  SAVE_KEY, SAVE_BACKUP_KEY, SAVE_VERSION, DEFAULT_BINDINGS, BINDING_ORDER, QUALITY, SHIPS, TRAILS, MODE_ORDER, LEADERBOARD_LIMIT,
} from '../config.js';
import { defaultStats } from './StatsModel.js';

/** In-memory Storage stand-in, used when localStorage is unavailable (private mode, blocked, tests). */
export class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

/** Resolve localStorage if it is genuinely usable, else fall back to memory. */
function resolveStorage() {
  try {
    const s = globalThis.localStorage;
    if (!s) throw new Error('no storage');
    s.setItem('__rr_probe', '1');
    s.removeItem('__rr_probe');
    return s;
  } catch {
    return new MemoryStorage();
  }
}

// ---------- defaults & sanitisers ----------

export function defaultSettings() {
  return {
    masterVolume: 0.8,
    musicVolume: 0.6,
    sfxVolume: 0.8,
    muted: false,
    quality: 'high',
    particles: true,
    screenShake: true,
    sensitivity: 1,
    touchControls: 'auto',
    showFps: false,
    bindings: { ...DEFAULT_BINDINGS },
  };
}

export function defaultDaily() {
  return {
    date: '', completed: [], bonusClaimed: false, checkInDate: '',
    bestScore: 0, streak: 0, lastFullDate: '',
  };
}

export function createDefaultSave(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    createdAt: now,
    updatedAt: now,
    pilotName: 'PILOT',
    settings: defaultSettings(),
    stats: defaultStats(),
    highScores: Object.fromEntries(MODE_ORDER.map((m) => [m, 0])),
    leaderboards: Object.fromEntries(MODE_ORDER.map((m) => [m, []])),
    progression: { xp: 0, ship: SHIPS[0].id, trail: TRAILS[0].id },
    achievements: {},
    daily: defaultDaily(),
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const bool = (v, def) => (typeof v === 'boolean' ? v : def);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEY_RE = /^[A-Za-z][A-Za-z0-9]{0,19}$/;

function sanitizeBindings(raw) {
  const out = {};
  const used = new Set();
  let clash = false;
  for (const action of BINDING_ORDER) {
    const v = isObj(raw) ? raw[action] : undefined;
    const code = typeof v === 'string' && KEY_RE.test(v) ? v : DEFAULT_BINDINGS[action];
    if (used.has(code)) clash = true;
    used.add(code);
    out[action] = code;
  }
  return clash ? { ...DEFAULT_BINDINGS } : out;
}

export function sanitizeSettings(raw) {
  const d = defaultSettings();
  const r = isObj(raw) ? raw : {};
  return {
    masterVolume: num(r.masterVolume, 0, 1, d.masterVolume),
    musicVolume: num(r.musicVolume, 0, 1, d.musicVolume),
    sfxVolume: num(r.sfxVolume, 0, 1, d.sfxVolume),
    muted: bool(r.muted, d.muted),
    quality: oneOf(r.quality, Object.keys(QUALITY), d.quality),
    particles: bool(r.particles, d.particles),
    screenShake: bool(r.screenShake, d.screenShake),
    sensitivity: num(r.sensitivity, 0.5, 1.5, d.sensitivity),
    touchControls: oneOf(r.touchControls, ['auto', 'on', 'off'], d.touchControls),
    showFps: bool(r.showFps, d.showFps),
    bindings: sanitizeBindings(r.bindings),
  };
}

function sanitizeStats(raw) {
  const d = defaultStats();
  const r = isObj(raw) ? raw : {};
  const out = {};
  for (const key of Object.keys(d)) out[key] = num(r[key], 0, 1e12, d[key]);
  return out;
}

function sanitizeDaily(raw) {
  const d = defaultDaily();
  const r = isObj(raw) ? raw : {};
  return {
    date: typeof r.date === 'string' && DATE_RE.test(r.date) ? r.date : d.date,
    completed: Array.isArray(r.completed)
      ? r.completed.filter((x) => typeof x === 'string' && x.length < 40).slice(0, 10)
      : [],
    bonusClaimed: bool(r.bonusClaimed, false),
    checkInDate: typeof r.checkInDate === 'string' && DATE_RE.test(r.checkInDate) ? r.checkInDate : '',
    bestScore: num(r.bestScore, 0, 1e12, 0),
    streak: Math.floor(num(r.streak, 0, 10000, 0)),
    lastFullDate: typeof r.lastFullDate === 'string' && DATE_RE.test(r.lastFullDate) ? r.lastFullDate : '',
  };
}

function sanitizeLeaderboards(raw) {
  const out = {};
  const src = isObj(raw) ? raw : {};
  for (const m of MODE_ORDER) {
    const arr = Array.isArray(src[m]) ? src[m] : [];
    out[m] = arr
      .filter((e) => isObj(e) && typeof e.score === 'number' && Number.isFinite(e.score))
      .map((e, i) => ({
        id: typeof e.id === 'string' ? e.id.slice(0, 32) : `legacy-${m}-${i}`,
        name: typeof e.name === 'string' ? e.name.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 14) || 'PILOT' : 'PILOT',
        ship: typeof e.ship === 'string' && SHIPS.some((s) => s.id === e.ship) ? e.ship : SHIPS[0].id,
        score: Math.floor(num(e.score, 0, 1e12, 0)),
        time: Math.floor(num(e.time, 0, 1e8, 0)),
        kills: Math.floor(num(e.kills, 0, 1e9, 0)),
        bosses: Math.floor(num(e.bosses, 0, 1e6, 0)),
        maxCombo: Math.floor(num(e.maxCombo, 0, 1e6, 0)),
        at: num(e.at, 0, 1e15, Date.now()),
      }))
      .sort((a, b) => (b.score - a.score) || (b.bosses - a.bosses) || (b.time - a.time))
      .slice(0, LEADERBOARD_LIMIT);
  }
  return out;
}

/** Validate an already-current-version object, filling in safe defaults for anything invalid. */
export function validateSave(raw, now = Date.now()) {
  const r = isObj(raw) ? raw : {};
  const d = createDefaultSave(now);
  const prog = isObj(r.progression) ? r.progression : {};
  const achievements = {};
  if (isObj(r.achievements)) {
    for (const [id, at] of Object.entries(r.achievements)) {
      if (
        /^[a-z_]{1,40}$/.test(id)
        && id !== '__proto__' && id !== 'constructor' && id !== 'prototype'
        && typeof at === 'number' && Number.isFinite(at) && at >= 0 && at <= 1e15
      ) {
        achievements[id] = at;
      }
    }
  }
  const hs = isObj(r.highScores) ? r.highScores : {};
  const pilotName = typeof r.pilotName === 'string'
    ? r.pilotName.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 14) || 'PILOT'
    : 'PILOT';
  return {
    version: SAVE_VERSION,
    createdAt: num(r.createdAt, 0, 1e15, now),
    updatedAt: num(r.updatedAt, 0, 1e15, now),
    pilotName,
    settings: sanitizeSettings(r.settings),
    stats: sanitizeStats(r.stats),
    highScores: Object.fromEntries(MODE_ORDER.map((m) => [m, num(hs[m], 0, 1e12, 0)])),
    leaderboards: sanitizeLeaderboards(r.leaderboards),
    progression: {
      xp: Math.floor(num(prog.xp, 0, 1e9, 0)),
      ship: typeof prog.ship === 'string' ? prog.ship : d.progression.ship,
      trail: typeof prog.trail === 'string' ? prog.trail : d.progression.trail,
    },
    achievements,
    daily: sanitizeDaily(r.daily),
  };
}

// ---------- migrations ----------

/**
 * One function per historical version: MIGRATIONS[n] upgrades a version-n save to version n+1.
 */
const MIGRATIONS = {
  0: (old) => {
    const hs = typeof old.highScore === 'number' ? old.highScore : 0;
    return {
      ...old,
      version: 1,
      stats: { ...(isObj(old.stats) ? old.stats : {}), gamesPlayed: old.gamesPlayed, highScore: hs },
      highScores: { endless: hs },
      settings: { ...(isObj(old.settings) ? old.settings : {}), muted: old.muted },
    };
  },
  1: (old) => {
    const hs = isObj(old.highScores) ? old.highScores : {};
    const leaderboards = {};
    for (const m of MODE_ORDER) {
      leaderboards[m] = typeof hs[m] === 'number' && hs[m] > 0
        ? [{ id: `seed-${m}`, name: 'PILOT', ship: old.progression?.ship || 'vanguard', score: hs[m], time: 0, kills: 0, bosses: 0, maxCombo: 0, at: Date.now() }]
        : [];
    }
    return {
      ...old,
      version: 2,
      pilotName: 'PILOT',
      leaderboards,
      daily: { ...(isObj(old.daily) ? old.daily : {}), checkInDate: '' },
    };
  },
};

export function migrate(raw) {
  let version = Number.isInteger(raw.version) && raw.version >= 0 ? raw.version : 0;
  let data = raw;
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) break;
    data = step(data);
    version++;
  }
  return data;
}

// ---------- manager ----------

/**
 * Owns the persistent save object. Load order: read -> parse -> (backup + migrate) -> validate.
 * Loading never throws; `loadStatus` reports what happened:
 *   'new' | 'ok' | 'migrated' | 'corrupt' | 'newer' | 'unavailable'
 */
export class SaveManager {
  constructor(storage = resolveStorage(), now = () => Date.now()) {
    this.storage = storage;
    this.now = now;
    this.persistent = !(storage instanceof MemoryStorage);
    this.loadStatus = 'new';
    this.onError = null;
    this.data = createDefaultSave(now());
  }

  load() {
    let text = null;
    try {
      text = this.storage.getItem(SAVE_KEY);
    } catch {
      this.persistent = false;
      this.loadStatus = 'unavailable';
      this.data = createDefaultSave(this.now());
      return this.data;
    }
    if (text === null || text === undefined) {
      this.loadStatus = 'new';
      this.data = createDefaultSave(this.now());
      return this.data;
    }

    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = null;
    }
    if (!isObj(raw)) {
      this._backup(text);
      this.loadStatus = 'corrupt';
      this.data = createDefaultSave(this.now());
      this.save();
      return this.data;
    }

    const version = Number.isInteger(raw.version) ? raw.version : 0;
    if (version > SAVE_VERSION) {
      this._backup(text);
      this.loadStatus = 'newer';
    } else if (version < SAVE_VERSION) {
      this._backup(text); // keep the pre-migration copy so nothing is ever lost
      raw = migrate(raw);
      this.loadStatus = 'migrated';
    } else {
      this.loadStatus = 'ok';
    }
    this.data = validateSave(raw, this.now());
    if (this.loadStatus !== 'ok') this.save();
    return this.data;
  }

  _backup(text) {
    try { this.storage.setItem(SAVE_BACKUP_KEY, text); } catch { /* best effort */ }
  }

  /** Persist the current data. Returns false (and notifies once) if storage rejects the write. */
  save() {
    this.data.updatedAt = this.now();
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
      this.persistent = !(this.storage instanceof MemoryStorage);
      return true;
    } catch (err) {
      if (this.persistent || this.persistent === undefined) {
        this.persistent = false;
        if (this.onError) this.onError(err);
      }
      return false;
    }
  }

  /** Mutate the data inside `fn`, then save. */
  update(fn) {
    fn(this.data);
    return this.save();
  }

  /** Wipe all progress. A backup of the old save is kept. */
  reset() {
    try {
      const old = this.storage.getItem(SAVE_KEY);
      if (old) this._backup(old);
    } catch { /* ignore */ }
    this.data = createDefaultSave(this.now());
    this.save();
    return this.data;
  }
}
