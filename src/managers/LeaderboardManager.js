import { LEADERBOARD_LIMIT, MODE_ORDER, SHIPS } from '../config.js';

const VALID_MODES = new Set(MODE_ORDER);
const VALID_SHIPS = new Set(SHIPS.map((s) => s.id));
const REFRESH_COOLDOWN_MS = 5000;
const SUBMIT_COOLDOWN_MS = 15000;
const MIN_SUBMIT_SECONDS = 3;

function clampInt(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export function sanitizePilotName(raw) {
  const cleaned = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, '')
    .trim()
    .slice(0, 14);
  return cleaned || 'PILOT';
}

export function isPlausibleScore(score, timeSeconds, bosses = 0) {
  if (!Number.isFinite(score) || !Number.isFinite(timeSeconds) || !Number.isFinite(bosses)) return false;
  if (score <= 0 || score > 1_000_000 || timeSeconds < MIN_SUBMIT_SECONDS || timeSeconds > 86_400) return false;
  return score <= Math.max(500, timeSeconds * 250 + bosses * 1500);
}

export function sanitizeLeaderboardEntry(raw, fallbackMode = 'endless') {
  const e = raw && typeof raw === 'object' ? raw : {};
  const mode = VALID_MODES.has(e.mode) ? e.mode : (VALID_MODES.has(fallbackMode) ? fallbackMode : 'endless');
  const ship = typeof e.ship === 'string' && VALID_SHIPS.has(e.ship) ? e.ship : SHIPS[0].id;
  const atNum = Number(e.at);
  return {
    id: typeof e.id === 'string' || typeof e.id === 'number' ? String(e.id).slice(0, 64) : '',
    name: sanitizePilotName(e.name),
    mode,
    ship,
    score: clampInt(e.score, 0, 1_000_000, 0),
    time: clampInt(e.time, 0, 86_400, 0),
    kills: clampInt(e.kills, 0, 100_000, 0),
    bosses: clampInt(e.bosses, 0, 200, 0),
    maxCombo: clampInt(e.maxCombo, 0, 5_000, 0),
    at: Number.isFinite(atNum) && atNum >= 0 && atNum <= 1e15 ? atNum : 0,
  };
}

/** Compute an arcade rank grade (S+, S, A, B, C) from a run snapshot. */
export function computeRank(run) {
  const s = run.score || 0;
  const b = run.bossKills || 0;
  if (s >= 6000 || b >= 2) return { grade: 'S+', color: '#ffd84d', title: 'APEX LEGEND' };
  if (s >= 3500 || b >= 1) return { grade: 'S', color: '#00e5ff', title: 'RIFT MASTER' };
  if (s >= 1800) return { grade: 'A', color: '#ff52f6', title: 'ACE PILOT' };
  if (s >= 750) return { grade: 'B', color: '#43ff9a', title: 'STRIKER' };
  return { grade: 'C', color: '#9fb0d0', title: 'ROOKIE' };
}

/**
 * Local Top-10 Leaderboard per mode with optional pluggable `remoteAdapter` hook
 * for adding a global backend leaderboard later (e.g. Supabase / Firebase).
 *
 * Adapter contract (optional):
 *   { submit(entry): Promise<void>, fetchTop(mode): Promise<Array<entry>> }
 */
export class LeaderboardManager {
  /** @param {import('./SaveManager.js').SaveManager} save */
  constructor(save, remoteAdapter = null) {
    this.save = save;
    this.remote = remoteAdapter;
    this.remoteEntries = Object.fromEntries(MODE_ORDER.map((mode) => [mode, []]));
    this.remoteLoaded = Object.fromEntries(MODE_ORDER.map((mode) => [mode, false]));
    this._lastFetchAt = Object.fromEntries(MODE_ORDER.map((mode) => [mode, 0]));
    this._refreshInFlight = new Map();
    this._lastSubmitAt = 0;
    this.onChange = null;
    this.onSubmitError = null;
  }

  get pilotName() {
    return sanitizePilotName(this.save.data.pilotName);
  }

  setPilotName(name) {
    const clean = sanitizePilotName(name);
    this.save.data.pilotName = clean;
    this.save.save();
    return clean;
  }

  _bucket(mode) {
    if (!this.save.data.leaderboards) {
      this.save.data.leaderboards = Object.fromEntries(MODE_ORDER.map((m) => [m, []]));
    }
    if (!Array.isArray(this.save.data.leaderboards[mode])) {
      this.save.data.leaderboards[mode] = [];
    }
    return this.save.data.leaderboards[mode];
  }

  list(mode) {
    if (!VALID_MODES.has(mode)) return [];
    if (this.remoteLoaded[mode]) {
      return this.remoteEntries[mode];
    }
    return this._bucket(mode).slice(0, LEADERBOARD_LIMIT);
  }

  async refresh(mode, { force = false } = {}) {
    if (!this.remote || !VALID_MODES.has(mode)) return;
    if (this._refreshInFlight.has(mode)) return;
    const now = Date.now();
    if (!force && now - this._lastFetchAt[mode] < REFRESH_COOLDOWN_MS) return;

    this._lastFetchAt[mode] = now;
    const task = (async () => {
      try {
        const entries = await this.remote.fetchTop(mode);
        const safe = (Array.isArray(entries) ? entries : [])
          .map((e) => sanitizeLeaderboardEntry(e, mode))
          .filter((e) => e.score > 0)
          .sort((a, b) => (b.score - a.score) || (a.at - b.at))
          .slice(0, LEADERBOARD_LIMIT);

        this.remoteEntries[mode] = safe;
        this.remoteLoaded[mode] = true;

        if (typeof this.onChange === 'function') {
          this.onChange();
        }
      } catch {
        // Avoid leaking internal backend/network error details to the console.
        console.warn('Global leaderboard is temporarily unavailable.');
      } finally {
        this._refreshInFlight.delete(mode);
      }
    })();

    this._refreshInFlight.set(mode, task);
    await task;
  }

  /**
   * Record a finished run into the local leaderboard.
   * @returns {{ rank: number|null, isTop1: boolean, entry: object|null }}
   */
  record(run, shipId = 'vanguard') {
    if (!run || !VALID_MODES.has(run.mode) || (run.score || 0) <= 0) {
      return { rank: null, isTop1: false, entry: null };
    }
    const list = this._bucket(run.mode);
    const entry = sanitizeLeaderboardEntry({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: this.pilotName,
      mode: run.mode,
      ship: shipId,
      score: run.score,
      time: run.time,
      kills: run.kills,
      bosses: run.bossKills,
      maxCombo: run.maxCombo,
      at: Date.now(),
    }, run.mode);
    list.push(entry);
    list.sort((a, b) => (b.score - a.score) || (b.bosses - a.bosses) || (b.time - a.time));
    if (list.length > LEADERBOARD_LIMIT) list.length = LEADERBOARD_LIMIT;

    const idx = list.findIndex((e) => e.id === entry.id);
    this.save.save();

    const now = Date.now();
    if (
      this.remote
      && typeof this.remote.submit === 'function'
      && now - this._lastSubmitAt >= SUBMIT_COOLDOWN_MS
      && isPlausibleScore(entry.score, entry.time, entry.bosses)
    ) {
      this._lastSubmitAt = now;
      try {
        Promise.resolve(this.remote.submit({ ...entry })).catch(() => {
          console.warn('Could not save score to global leaderboard.');
          if (typeof this.onSubmitError === 'function') this.onSubmitError();
        });
      } catch {
        console.warn('Could not save score to global leaderboard.');
        if (typeof this.onSubmitError === 'function') this.onSubmitError();
      }
    }
    return { rank: idx >= 0 ? idx + 1 : null, isTop1: idx === 0, entry: idx >= 0 ? entry : null };
  }
}
