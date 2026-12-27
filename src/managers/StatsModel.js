/**
 * Pure functions for lifetime statistics. Used both to commit a finished run and to evaluate
 * achievements live during a run (by merging the in-progress run into a copy of the stats).
 */

export function defaultStats() {
  return {
    gamesPlayed: 0,
    playtime: 0, // seconds
    highScore: 0,
    longestSurvival: 0,
    longestEndless: 0,
    enemiesDefeated: 0,
    orbs: 0,
    repairs: 0,
    shards: 0,
    collectibles: 0,
    damageTaken: 0,
    dashes: 0,
    pulses: 0,
    shields: 0,
    grazes: 0,
    bossesDefeated: 0,
    powerups: 0,
    maxCombo: 0,
    longestNoDamage: 0,
    mostDashesInRun: 0,
    bestPulseKills: 0,
    timeAttackBest: 0,
    dailiesCompleted: 0,
  };
}

/** Returns a NEW stats object with the run merged in. Never mutates its inputs. */
export function applyRunToStats(stats, run) {
  const s = { ...stats };
  s.gamesPlayed += 1;
  s.playtime += run.time;
  s.highScore = Math.max(s.highScore, run.score);
  s.longestSurvival = Math.max(s.longestSurvival, run.time);
  if (run.mode === 'endless') s.longestEndless = Math.max(s.longestEndless, run.time);
  if (run.mode === 'timeattack') s.timeAttackBest = Math.max(s.timeAttackBest, run.score);
  s.enemiesDefeated += run.kills;
  s.orbs += run.orbs;
  s.repairs += run.repairs;
  s.shards += run.shards;
  s.collectibles += run.collectibles;
  s.damageTaken += run.damageTaken;
  s.dashes += run.dashes;
  s.pulses += run.pulses;
  s.shields += run.shields;
  s.grazes = (s.grazes || 0) + (run.grazes || 0);
  s.bossesDefeated = (s.bossesDefeated || 0) + (run.bossKills || 0);
  s.powerups = (s.powerups || 0) + (run.powerups || 0);
  s.maxCombo = Math.max(s.maxCombo, run.maxCombo);
  s.longestNoDamage = Math.max(s.longestNoDamage, run.longestNoDamage);
  s.mostDashesInRun = Math.max(s.mostDashesInRun, run.dashes);
  s.bestPulseKills = Math.max(s.bestPulseKills, run.bestPulseKills);
  return s;
}

/** XP awarded for a finished run (before achievement / daily bonuses). */
export function xpForRun(run) {
  if (run.time < 10) return 0;
  return Math.floor(run.score / 30 + run.time / 2 + run.kills * 0.5);
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}
