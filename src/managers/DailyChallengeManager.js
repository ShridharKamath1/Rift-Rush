import { Random, hashSeed } from '../core/Random.js';
import { STREAK_REWARDS } from '../config.js';
import { defaultDaily } from './SaveManager.js';

export const OBJECTIVE_XP = 50;
export const BONUS_XP = 100;
export const CHECKIN_XP = 25;

export function streakRewardFor(streakDays) {
  if (streakDays <= 0) return STREAK_REWARDS[0];
  const idx = Math.min(STREAK_REWARDS.length - 1, streakDays - 1);
  return STREAK_REWARDS[idx];
}

/** Objective templates. `range` is [min, max] for the target, rounded to `step`. */
const TEMPLATES = [
  { type: 'orbs', range: [12, 22], step: 1, label: (n) => `Collect ${n} energy orbs`, metric: (r) => r.orbs },
  { type: 'kills', range: [10, 20], step: 1, label: (n) => `Destroy ${n} enemies`, metric: (r) => r.kills },
  { type: 'score', range: [700, 1300], step: 100, label: (n) => `Reach a score of ${n}`, metric: (r) => r.score },
  { type: 'nodamage', range: [25, 45], step: 5, label: (n) => `Go ${n} seconds without taking damage`, metric: (r) => r.longestNoDamage },
  { type: 'pulse', range: [3, 6], step: 1, label: (n) => `Use Rift Pulse ${n} times`, metric: (r) => r.pulses },
  { type: 'dash', range: [8, 14], step: 1, label: (n) => `Use Phase Dash ${n} times`, metric: (r) => r.dashes },
  { type: 'combo', range: [10, 20], step: 1, label: (n) => `Reach a ${n}-hit combo`, metric: (r) => r.maxCombo },
  { type: 'survive', range: [90, 110], step: 10, label: (n) => `Survive ${n} seconds`, metric: (r) => r.time },
];

/** Local calendar date as YYYY-MM-DD. */
export function dateKeyFromDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function previousDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/** Deterministically derive the three objectives for a date. Same date => same objectives. */
export function generateObjectives(dateKey) {
  const rng = new Random(hashSeed(`riftrush-daily:${dateKey}`));
  const picks = rng.shuffle(TEMPLATES.slice()).slice(0, 3);
  return picks.map((t) => {
    const raw = rng.range(t.range[0], t.range[1]);
    const target = Math.max(t.range[0], Math.round(raw / t.step) * t.step);
    return { id: `${dateKey}:${t.type}`, type: t.type, target, xp: OBJECTIVE_XP, label: t.label(target), metric: t.metric };
  });
}

export class DailyChallengeManager {
  /**
   * @param {import('./SaveManager.js').SaveManager} save
   * @param {() => Date} clock injectable for tests
   */
  constructor(save, clock = () => new Date()) {
    this.save = save;
    this.clock = clock;
    this._cacheKey = '';
    this._cache = [];
  }

  todayKey() { return dateKeyFromDate(this.clock()); }

  objectives(dateKey = this.todayKey()) {
    if (this._cacheKey !== dateKey) {
      this._cache = generateObjectives(dateKey);
      this._cacheKey = dateKey;
    }
    return this._cache;
  }

  /** Reset per-day state when the date has rolled over (streak data is preserved). */
  _ensureToday() {
    const today = this.todayKey();
    const d = this.save.data.daily;
    if (d.date !== today) {
      const keep = { streak: d.streak, lastFullDate: d.lastFullDate, checkInDate: d.checkInDate || '' };
      Object.assign(d, defaultDaily(), keep, { date: today });
    }
    return d;
  }

  /** Streak shown to the player: zero once a whole day has been missed. */
  _visibleStreak(d, today) {
    if (d.lastFullDate === today || d.lastFullDate === previousDateKey(today)) return d.streak;
    return 0;
  }

  /** State for the Daily Challenge screen. */
  getState() {
    const d = this._ensureToday();
    const today = d.date;
    const objectives = this.objectives(today).map((o) => ({
      id: o.id, type: o.type, label: o.label, target: o.target, xp: o.xp, done: d.completed.includes(o.id),
    }));
    const streak = this._visibleStreak(d, today);
    const nextDay = d.lastFullDate === today ? Math.max(1, streak) : streak + 1;
    const track = STREAK_REWARDS.map((r) => ({
      ...r,
      claimed: streak >= r.day && d.lastFullDate === today ? true : streak >= r.day,
      current: r.day === Math.min(7, nextDay),
    }));
    return {
      date: today,
      objectives,
      allDone: objectives.every((o) => o.done),
      bonusClaimed: d.bonusClaimed,
      checkInClaimed: d.checkInDate === today,
      checkInXp: CHECKIN_XP,
      bonusXp: BONUS_XP,
      bestScore: d.bestScore,
      streak,
      streakTrack: track,
      nextReward: streakRewardFor(nextDay),
    };
  }

  /** Live objective progress for the HUD during a daily run. */
  liveProgress(run) {
    const d = this._ensureToday();
    return this.objectives(d.date).map((o) => {
      const value = o.metric(run);
      return {
        id: o.id, label: o.label, target: o.target,
        value: Math.min(o.target, Math.floor(value)),
        done: value >= o.target || d.completed.includes(o.id),
      };
    });
  }

  /**
   * Apply a finished run. Only Daily-mode runs count. Each objective and the all-clear bonus
   * can be claimed at most once per date, no matter how many times the daily is replayed.
   * @returns {{xp:number, newlyCompleted:object[], bonusAwarded:boolean}}
   */
  commitRun(run) {
    const result = { xp: 0, newlyCompleted: [], bonusAwarded: false, checkInAwarded: false, streakReward: null, streak: 0 };
    if (run.mode !== 'daily') return result;
    const d = this._ensureToday();
    // Daily check-in reward (once per day for attempting the daily challenge)
    if (d.checkInDate !== d.date && run.time >= 10) {
      d.checkInDate = d.date;
      result.checkInAwarded = true;
      result.xp += CHECKIN_XP;
    }
    const objs = this.objectives(d.date);
    for (const o of objs) {
      if (d.completed.includes(o.id)) continue;
      if (o.metric(run) >= o.target) {
        d.completed.push(o.id);
        result.xp += o.xp;
        result.newlyCompleted.push({ id: o.id, label: o.label, xp: o.xp });
      }
    }
    d.bestScore = Math.max(d.bestScore, run.score);
    const all = objs.every((o) => d.completed.includes(o.id));
    if (all && !d.bonusClaimed) {
      d.bonusClaimed = true;
      result.bonusAwarded = true;
      result.xp += BONUS_XP;
      d.streak = d.lastFullDate === previousDateKey(d.date) ? d.streak + 1 : 1;
      d.lastFullDate = d.date;
      const sr = streakRewardFor(d.streak);
      result.streakReward = { ...sr, day: d.streak };
      result.xp += sr.xp;
      this.save.data.stats.dailiesCompleted += 1;
    }
    result.streak = this._visibleStreak(d, d.date);
    this.save.save();
    return result;
  }
}
