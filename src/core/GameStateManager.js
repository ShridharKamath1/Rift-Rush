/**
 * Finite state machine for the application lifecycle.
 *
 *   boot -> menu -> playing <-> paused
 *                     |           |
 *                  gameover <-----+ (via quit/restart handled by the Game)
 */
export const STATES = Object.freeze({
  BOOT: 'boot',
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'gameover',
});

const TRANSITIONS = {
  [STATES.BOOT]: [STATES.MENU],
  [STATES.MENU]: [STATES.PLAYING],
  [STATES.PLAYING]: [STATES.PAUSED, STATES.GAME_OVER, STATES.MENU],
  [STATES.PAUSED]: [STATES.PLAYING, STATES.MENU],
  [STATES.GAME_OVER]: [STATES.PLAYING, STATES.MENU],
};

export class GameStateManager {
  /** @param {import('./EventBus.js').EventBus} [bus] */
  constructor(bus = null) {
    this.bus = bus;
    this.current = STATES.BOOT;
    this.previous = null;
  }

  is(state) {
    return this.current === state;
  }

  canTransition(to) {
    return (TRANSITIONS[this.current] || []).includes(to);
  }

  /** Move to a new state. Invalid transitions (e.g. a double click) are ignored and return false. */
  transition(to) {
    if (!this.canTransition(to)) return false;
    this.previous = this.current;
    this.current = to;
    if (this.bus) this.bus.emit('state:change', { from: this.previous, to });
    return true;
  }
}
