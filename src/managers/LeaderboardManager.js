import { LEADERBOARD_LIMIT, MODE_ORDER } from '../config.js';

export function sanitizePilotName(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9 _-]/g, '')
    .trim()
    .slice(0, 14);
  return cleaned || 'PILOT';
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

  this.remoteEntries = Object.fromEntries(
    MODE_ORDER.map((mode) => [mode, []])
  );

  this.remoteLoaded = Object.fromEntries(
    MODE_ORDER.map((mode) => [mode, false])
  );

  this.onChange = null;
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
  if (this.remoteLoaded[mode]) {
    return this.remoteEntries[mode];
  }

  return this._bucket(mode).slice(0, LEADERBOARD_LIMIT);
}
async refresh(mode) {
  if (!this.remote || !MODE_ORDER.includes(mode)) return;

  try {
    const entries = await this.remote.fetchTop(mode);

    this.remoteEntries[mode] = entries.slice(0, LEADERBOARD_LIMIT);
    this.remoteLoaded[mode] = true;

    if (typeof this.onChange === 'function') {
      this.onChange();
    }
  } catch (error) {
    console.warn('Global leaderboard could not be loaded:', error);
  }
}
  /**
   * Record a finished run into the local leaderboard.
   * @returns {{ rank: number|null, isTop1: boolean, entry: object|null }}
   */
  record(run, shipId = 'vanguard') {
    if (!run || !MODE_ORDER.includes(run.mode) || (run.score || 0) <= 0) {
      return { rank: null, isTop1: false, entry: null };
    }
    const list = this._bucket(run.mode);
    const entry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: this.pilotName,
      ship: shipId,
      score: Math.floor(run.score || 0),
      time: Math.floor(run.time || 0),
      kills: Math.floor(run.kills || 0),
      bosses: Math.floor(run.bossKills || 0),
      maxCombo: Math.floor(run.maxCombo || 0),
      at: Date.now(),
    };
    list.push(entry);
    list.sort((a, b) => (b.score - a.score) || (b.bosses - a.bosses) || (b.time - a.time));
    if (list.length > LEADERBOARD_LIMIT) list.length = LEADERBOARD_LIMIT;

    const idx = list.findIndex((e) => e.id === entry.id);
    this.save.save();

    if (this.remote && typeof this.remote.submit === 'function') {
      try { Promise.resolve(this.remote.submit({ ...entry, mode: run.mode })).catch(() => {}); } catch { /* ignore */ }
    }
    return { rank: idx >= 0 ? idx + 1 : null, isTop1: idx === 0, entry: idx >= 0 ? entry : null };
  }
}
