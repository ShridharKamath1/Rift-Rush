/**
 * Central game configuration. Pure data: no DOM access, safe to import from tests.
 * Tuning the game feel should only require editing this file.
 */

export const GAME_VERSION = '1.2.0';

/** Fixed simulation step (120 Hz) – gameplay is frame-rate independent. */
export const SIM_STEP = 1 / 120;
/** Upper bound on simulation steps per rendered frame (prevents the "spiral of death"). */
export const MAX_STEPS_PER_FRAME = 12;

/** Logical arena size. The canvas is scaled to fit the window while keeping this 16:9 ratio. */
export const ARENA = Object.freeze({ width: 1280, height: 720 });

export const SAVE_KEY = 'riftrush.save';
export const SAVE_BACKUP_KEY = 'riftrush.save.backup';
export const SAVE_VERSION = 2;
export const LEADERBOARD_LIMIT = 10;

export const PLAYER = Object.freeze({
  radius: 13,
  hitRadius: 10.5, // slightly forgiving hit-box
  maxHealth: 100,
  maxEnergy: 100,
  startEnergy: 60,
  maxSpeed: 360,
  responsiveness: 11, // higher = snappier velocity smoothing
  invulnTime: 1.2,
  energyRegen: 2, // per second
  knockback: 240,
});

export const GRAZE = Object.freeze({
  radius: 34, // outer detection margin around enemy edge
  cooldown: 0.9, // seconds before the same enemy can trigger another graze
  energy: 5, // energy gained per close call
  score: 15, // base score per graze (scaled by combo)
});

export const FEEL = Object.freeze({
  hitStopHit: 0.065,
  hitStopPulse: 0.045,
  hitStopHeavyKill: 0.025,
  hitStopDashKill: 0.014,
});

export const ABILITIES = Object.freeze({
  dash: Object.freeze({
    id: 'dash', name: 'Phase Dash', cooldown: 2.5, cost: 0, duration: 0.2, speed: 1350,
    desc: 'Burst forward. You are invulnerable and shatter every enemy in your path.',
  }),
  pulse: Object.freeze({
    id: 'pulse', name: 'Rift Pulse', cooldown: 4, cost: 50, radius: 240,
    desc: 'A shockwave that destroys all nearby enemies. Costs 50 energy.',
  }),
  shield: Object.freeze({
    id: 'shield', name: 'Aegis Field', cooldown: 14, cost: 25, duration: 4,
    desc: 'Four seconds of immunity. Enemies that touch you are destroyed. Costs 25 energy.',
  }),
});
export const ABILITY_ORDER = Object.freeze(['dash', 'pulse', 'shield']);

export const ENEMIES = Object.freeze({
  drifter: Object.freeze({ id: 'drifter', radius: 16, speed: 135, damage: 20, score: 10, color: '#ff4d6d', unlock: 0, weight: 5 }),
  weaver: Object.freeze({ id: 'weaver', radius: 14, speed: 140, damage: 20, score: 15, color: '#ffb703', unlock: 20, weight: 3, amp: 85, freq: 2.2 }),
  chaser: Object.freeze({ id: 'chaser', radius: 15, speed: 135, damage: 25, score: 20, color: '#b388ff', unlock: 45, weight: 3, turn: 1.7, life: 11 }),
  dasher: Object.freeze({ id: 'dasher', radius: 15, speed: 200, damage: 30, score: 25, color: '#ff7a1a', unlock: 75, weight: 2.5, aimTime: 1.05, lockTime: 0.65, dashSpeed: 640, dashTime: 0.8 }),
  splitter: Object.freeze({ id: 'splitter', radius: 24, speed: 95, damage: 25, score: 30, color: '#2ee6a6', unlock: 110, weight: 1.5 }),
  shard: Object.freeze({ id: 'shard', radius: 9, speed: 210, damage: 10, score: 5, color: '#7ff5d0', unlock: Infinity, weight: 0 }),
});
/** Types that can be picked by the random spawner (shards only come from splitters). */
export const SPAWNABLE_ENEMIES = Object.freeze(['drifter', 'weaver', 'chaser', 'dasher', 'splitter']);

export const COLLECTIBLES = Object.freeze({
  orb: Object.freeze({ id: 'orb', radius: 10, life: 9, energy: 12, score: 25, color: '#7dff6b' }),
  repair: Object.freeze({ id: 'repair', radius: 12, life: 10, heal: 25, score: 10, color: '#ff8fd0' }),
  shard: Object.freeze({ id: 'shard', radius: 11, life: 8, time: 3, score: 50, color: '#ffd23f' }),
  rapid: Object.freeze({ id: 'rapid', radius: 13, life: 11, duration: 8, score: 35, color: '#38e8ff', name: 'TWIN PLASMA' }),
  nova: Object.freeze({ id: 'nova', radius: 13, life: 11, duration: 8, score: 40, color: '#ff52f6', name: 'TRI-SPREAD' }),
  overdrive: Object.freeze({ id: 'overdrive', radius: 14, life: 10, duration: 7, score: 75, color: '#ffd84d', name: 'OVERDRIVE' }),
});

export const POWERUPS = Object.freeze({
  rapid: Object.freeze({ id: 'rapid', name: 'TWIN PLASMA', duration: 8, fireRate: 0.14, damage: 12, speed: 840, color: '#38e8ff', speedMul: 1, scoreMul: 1 }),
  nova: Object.freeze({ id: 'nova', name: 'TRI-SPREAD', duration: 8, fireRate: 0.21, damage: 10, speed: 780, color: '#ff52f6', speedMul: 1, scoreMul: 1 }),
  overdrive: Object.freeze({ id: 'overdrive', name: 'OVERDRIVE', duration: 7, fireRate: 0.1, damage: 15, speed: 940, color: '#ffd84d', speedMul: 1.28, scoreMul: 2, cdMul: 1.6 }),
});

export const BOSS = Object.freeze({
  firstAt: 90, // scaled seconds before the first boss warning
  interval: 90, // scaled seconds between subsequent bosses
  warningTime: 2.8, // real seconds of warning before boss enters
  baseHp: 220,
  hpPerTier: 120,
  score: 600,
  dashDamage: 45,
  pulseDamage: 70,
  shieldDamage: 30,
  types: Object.freeze([
    Object.freeze({ id: 'dreadnought', name: 'RIFT DREADNOUGHT', color: '#ff3d6e', accent: '#ffd0de', radius: 48 }),
    Object.freeze({ id: 'seraph', name: 'CHRONO SERAPH', color: '#b478ff', accent: '#ffe66d', radius: 46 }),
  ]),
});

export const STREAK_REWARDS = Object.freeze([
  Object.freeze({ day: 1, xp: 40, label: 'Pilot Signal' }),
  Object.freeze({ day: 2, xp: 75, label: 'Rift Runner' }),
  Object.freeze({ day: 3, xp: 115, label: 'Pulse Ace' }),
  Object.freeze({ day: 4, xp: 155, label: 'Void Striker' }),
  Object.freeze({ day: 5, xp: 200, label: 'Nova Vanguard' }),
  Object.freeze({ day: 6, xp: 260, label: 'Starbreaker' }),
  Object.freeze({ day: 7, xp: 400, label: 'Apex Legend' }),
]);

export const SCORING = Object.freeze({
  survivalPerSecond: 5,
  comboWindow: 3, // seconds to keep a combo alive
  comboCap: 32, // combo count at which the multiplier maxes out (x5)
  timeAttackHealthBonus: 5, // points per remaining HP when the clock runs out
  dailyClearBonus: 250,
});

export const MODES = Object.freeze({
  endless: Object.freeze({
    id: 'endless', name: 'Endless Survival', short: 'Endless',
    tagline: 'Hold the line until the rift consumes you.',
    objective: 'Survive as long as possible. The run ends when your health reaches zero.',
    rules: ['No time limit', 'Difficulty rises continuously', 'Score = survival + kills + orbs'],
    timeLimit: null, difficultyScale: 1, seeded: false,
  }),
  timeattack: Object.freeze({
    id: 'timeattack', name: 'Time Attack', short: 'Time Attack',
    tagline: '90 seconds. Every shard buys you more.',
    objective: 'Score as much as possible before the clock hits zero. Golden shards add +3 seconds.',
    rules: ['90 second countdown', 'Accelerated difficulty', 'Bonus points for health left at the buzzer'],
    timeLimit: 90, difficultyScale: 1.6, seeded: false, shardBonus: 3,
  }),
  daily: Object.freeze({
    id: 'daily', name: 'Daily Challenge', short: 'Daily',
    tagline: 'Same rift for everyone, new every day.',
    objective: 'Complete the day\'s three objectives within 120 seconds. Rewards can be claimed once per day.',
    rules: ['Date-seeded, identical spawns for the whole day', '120 second limit', 'Objectives grant bonus XP'],
    timeLimit: 120, difficultyScale: 1.2, seeded: true,
  }),
});
export const MODE_ORDER = Object.freeze(['endless', 'timeattack', 'daily']);

export const QUALITY = Object.freeze({
  low: Object.freeze({ particleCap: 150, glow: 0, dprCap: 1, stars: 40 }),
  medium: Object.freeze({ particleCap: 400, glow: 1, dprCap: 1.5, stars: 90 }),
  high: Object.freeze({ particleCap: 900, glow: 2, dprCap: 2, stars: 160 }),
});

export const MAX_LEVEL = 50;

export const SHIPS = Object.freeze([
  Object.freeze({ id: 'vanguard', name: 'Cyan Vanguard', level: 1, color: '#00e5ff', accent: '#e0fbff', hull: '#1a2740', role: 'Balanced Interceptor' }),
  Object.freeze({ id: 'phantom', name: 'Magenta Phantom', level: 3, color: '#ff3df2', accent: '#ffd6fb', hull: '#26183b', role: 'Stealth Delta-Wing' }),
  Object.freeze({ id: 'viper', name: 'Lime Viper', level: 5, color: '#9dff3d', accent: '#f1ffd6', hull: '#182c25', role: 'Twin-Prong Striker' }),
  Object.freeze({ id: 'comet', name: 'Amber Comet', level: 8, color: '#ffb020', accent: '#fff0cf', hull: '#2f2017', role: 'Swept-Wing Racer' }),
  Object.freeze({ id: 'wraith', name: 'Violet Wraith', level: 12, color: '#9b6bff', accent: '#ece3ff', hull: '#211938', role: 'Crescent Gunship' }),
  Object.freeze({ id: 'solar', name: 'Solar Gold', level: 16, color: '#ffe66d', accent: '#ffffff', hull: '#2e2614', role: 'Aegis Corvette' }),
]);

export const TRAILS = Object.freeze([
  Object.freeze({ id: 'plasma', name: 'Plasma', level: 1, color: null, size: 3, life: 0.35, drift: 0 }),
  Object.freeze({ id: 'ember', name: 'Ember', level: 6, color: '#ff7a1a', size: 3.5, life: 0.5, drift: -40 }),
  Object.freeze({ id: 'stardust', name: 'Stardust', level: 10, color: '#ffffff', size: 2.2, life: 0.85, drift: 0 }),
  Object.freeze({ id: 'void', name: 'Void', level: 14, color: '#6a3dff', size: 5, life: 0.65, drift: 0 }),
]);

export const DEFAULT_BINDINGS = Object.freeze({
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD',
  dash: 'Space', pulse: 'KeyE', shield: 'KeyQ', pause: 'KeyP',
});
export const BINDING_ORDER = Object.freeze(['up', 'down', 'left', 'right', 'dash', 'pulse', 'shield', 'pause']);
export const BINDING_LABELS = Object.freeze({
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right',
  dash: 'Phase Dash', pulse: 'Rift Pulse', shield: 'Aegis Field', pause: 'Pause',
});
