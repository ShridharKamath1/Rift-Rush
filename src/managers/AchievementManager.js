/**
 * Declarative achievement catalogue. Each achievement reads a numeric metric from the
 * (lifetime + current run) stats and unlocks once metric >= target. Nothing is hard-coded
 * to "unlocked": progress comes from real gameplay data.
 */
export const ACHIEVEMENTS = Object.freeze([
  { id: 'first_survival', name: 'First Survival', icon: '★', desc: 'Survive for 30 seconds in a single run.', target: 30, xp: 50, metric: (c) => c.stats.longestSurvival, unit: 's' },
  { id: 'survival_expert', name: 'Survival Expert', icon: '◆', desc: 'Survive for 2 minutes in a single run.', target: 120, xp: 100, metric: (c) => c.stats.longestSurvival, unit: 's' },
  { id: 'rift_master', name: 'Master of the Rift', icon: '✦', desc: 'Survive 4 minutes in Endless Survival.', target: 240, xp: 250, metric: (c) => c.stats.longestEndless, unit: 's' },
  { id: 'orb_collector', name: 'Orb Collector', icon: '●', desc: 'Collect 200 energy orbs across all runs.', target: 200, xp: 100, metric: (c) => c.stats.orbs },
  { id: 'untouchable', name: 'Untouchable', icon: '◈', desc: 'Go 45 seconds without taking damage.', target: 45, xp: 120, metric: (c) => c.stats.longestNoDamage, unit: 's' },
  { id: 'speed_demon', name: 'Speed Demon', icon: '➤', desc: 'Use Phase Dash 15 times in a single run.', target: 15, xp: 100, metric: (c) => c.stats.mostDashesInRun },
  { id: 'rift_cleaner', name: 'Rift Cleaner', icon: '▲', desc: 'Destroy 150 enemies across all runs.', target: 150, xp: 100, metric: (c) => c.stats.enemiesDefeated },
  { id: 'shockwave', name: 'Shockwave', icon: '◉', desc: 'Destroy 5 enemies with a single Rift Pulse.', target: 5, xp: 100, metric: (c) => c.stats.bestPulseKills },
  { id: 'chain_reaction', name: 'Chain Reaction', icon: '✚', desc: 'Reach a 32-hit combo (x5 multiplier).', target: 32, xp: 150, metric: (c) => c.stats.maxCombo },
  { id: 'beat_the_clock', name: 'Beat the Clock', icon: '⬢', desc: 'Score 2,500 points in Time Attack.', target: 2500, xp: 150, metric: (c) => c.stats.timeAttackBest },
  { id: 'daily_devotee', name: 'Daily Devotee', icon: '❖', desc: 'Complete every objective of a Daily Challenge.', target: 1, xp: 150, metric: (c) => c.stats.dailiesCompleted },
  { id: 'rising_pilot', name: 'Rising Pilot', icon: '△', desc: 'Reach pilot level 5.', target: 5, xp: 100, metric: (c) => c.level },
  { id: 'veteran', name: 'Rift Veteran', icon: '⬡', desc: 'Play 25 games.', target: 25, xp: 150, metric: (c) => c.stats.gamesPlayed },
  { id: 'close_call', name: 'Razor Edge', icon: '⚡', desc: 'Perform 25 near-miss grazes across all runs.', target: 25, xp: 100, metric: (c) => c.stats.grazes || 0 },
  { id: 'daredevil', name: 'Void Daredevil', icon: '✧', desc: 'Perform 100 near-miss grazes across all runs.', target: 100, xp: 200, metric: (c) => c.stats.grazes || 0 },
  { id: 'boss_slayer', name: 'Boss Slayer', icon: '♛', desc: 'Defeat your first Rift Boss.', target: 1, xp: 200, metric: (c) => c.stats.bossesDefeated || 0 },
  { id: 'apex_hunter', name: 'Apex Hunter', icon: '☠', desc: 'Defeat 5 Rift Bosses across all runs.', target: 5, xp: 350, metric: (c) => c.stats.bossesDefeated || 0 },
  { id: 'overcharged', name: 'Overcharged', icon: '❖', desc: 'Collect 20 weapon power-ups across all runs.', target: 20, xp: 125, metric: (c) => c.stats.powerups || 0 },
]);

export class AchievementManager {
  /** @param {import('./SaveManager.js').SaveManager} save */
  constructor(save, now = () => Date.now()) {
    this.save = save;
    this.now = now;
  }

  isUnlocked(id) {
    return Object.prototype.hasOwnProperty.call(this.save.data.achievements, id);
  }

  get unlockedCount() {
    return ACHIEVEMENTS.filter((a) => this.isUnlocked(a.id)).length;
  }

  /**
   * Check every locked achievement against `ctx` ({stats, level}). Newly met ones are unlocked,
   * persisted and returned.
   */
  evaluate(ctx) {
    const unlocked = [];
    for (const a of ACHIEVEMENTS) {
      if (this.isUnlocked(a.id)) continue;
      if (a.metric(ctx) >= a.target) {
        this.save.data.achievements[a.id] = this.now();
        unlocked.push(a);
      }
    }
    if (unlocked.length) this.save.save();
    return unlocked;
  }

  /** Catalogue with unlock state and progress, for the Achievements screen. */
  list(ctx) {
    return ACHIEVEMENTS.map((a) => {
      const unlocked = this.isUnlocked(a.id);
      const value = Math.min(a.target, Math.floor(a.metric(ctx)));
      return {
        id: a.id, name: a.name, icon: a.icon, desc: a.desc, xp: a.xp, target: a.target, unit: a.unit || '',
        unlocked, at: unlocked ? this.save.data.achievements[a.id] : 0,
        value: unlocked ? a.target : value,
        progress: unlocked ? 1 : a.target > 0 ? value / a.target : 0,
      };
    });
  }
}
