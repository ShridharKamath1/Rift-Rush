import { MAX_LEVEL, SHIPS, TRAILS } from '../config.js';

/** XP required to advance from `level` to `level + 1`. */
export function xpForLevel(level) {
  return 100 + 50 * (level - 1);
}

/** Derive level and progress within the level from total XP. */
export function levelFromXp(xp) {
  let level = 1;
  let rem = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL && rem >= xpForLevel(level)) {
    rem -= xpForLevel(level);
    level++;
  }
  const maxed = level >= MAX_LEVEL;
  const needed = maxed ? 0 : xpForLevel(level);
  return { level, into: maxed ? 0 : rem, needed, fraction: maxed ? 1 : rem / needed, maxed };
}

export class ProgressionManager {
  /** @param {import('./SaveManager.js').SaveManager} save */
  constructor(save) {
    this.save = save;
    this.sanitizeSelection();
  }

  get xp() { return this.save.data.progression.xp; }
  get level() { return levelFromXp(this.xp).level; }
  get levelInfo() { return levelFromXp(this.xp); }

  /** If a saved selection is unknown or still locked, fall back to the defaults. */
  sanitizeSelection() {
    const p = this.save.data.progression;
    const level = this.level;
    const ship = SHIPS.find((s) => s.id === p.ship);
    if (!ship || ship.level > level) p.ship = SHIPS[0].id;
    const trail = TRAILS.find((t) => t.id === p.trail);
    if (!trail || trail.level > level) p.trail = TRAILS[0].id;
  }

  /** Add XP. Returns level change and any cosmetics unlocked by it. Persists immediately. */
  addXp(amount) {
    const before = this.level;
    const gain = Math.max(0, Math.floor(amount));
    this.save.data.progression.xp += gain;
    const after = this.level;
    const unlocked = [...SHIPS, ...TRAILS].filter((c) => c.level > before && c.level <= after);
    this.save.save();
    return { gain, levelBefore: before, levelAfter: after, unlocked };
  }

  get selectedShip() { return SHIPS.find((s) => s.id === this.save.data.progression.ship) || SHIPS[0]; }
  get selectedTrail() { return TRAILS.find((t) => t.id === this.save.data.progression.trail) || TRAILS[0]; }

  /** Select an unlocked cosmetic. Returns false if unknown or locked. */
  select(kind, id) {
    const list = kind === 'ship' ? SHIPS : kind === 'trail' ? TRAILS : null;
    if (!list) return false;
    const item = list.find((c) => c.id === id);
    if (!item || item.level > this.level) return false;
    this.save.data.progression[kind] = id;
    this.save.save();
    return true;
  }

  /** Cosmetic catalogue with lock state, for the Hangar screen. */
  catalogue() {
    const level = this.level;
    const sel = this.save.data.progression;
    const decorate = (list, kind) => list.map((c) => ({
      ...c, kind, locked: c.level > level, selected: sel[kind] === c.id,
    }));
    return { ships: decorate(SHIPS, 'ship'), trails: decorate(TRAILS, 'trail') };
  }
}
