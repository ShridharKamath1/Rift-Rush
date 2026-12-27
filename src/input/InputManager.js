import { DEFAULT_BINDINGS } from '../config.js';

const ARROWS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
const ACTION_KEYS = ['dash', 'pulse', 'shield'];

/** Pure helper (unit-tested): convert held keys into a movement vector in `out`. */
export function axisFromKeys(keys, bindings, out) {
  const left = keys.has(bindings.left) || keys.has(ARROWS.left);
  const right = keys.has(bindings.right) || keys.has(ARROWS.right);
  const up = keys.has(bindings.up) || keys.has(ARROWS.up);
  const down = keys.has(bindings.down) || keys.has(ARROWS.down);
  out.x = (right ? 1 : 0) - (left ? 1 : 0);
  out.y = (down ? 1 : 0) - (up ? 1 : 0);
  return out;
}

/** Human-readable label for a KeyboardEvent.code value. */
export function keyLabel(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc',
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', Enter: 'Enter', Tab: 'Tab', Backspace: 'Bksp',
    ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt',
  };
  return map[code] || code;
}

/**
 * Unified input: keyboard (rebindable) and touch (virtual joystick + ability buttons).
 * Gameplay reads `moveX/moveY` and drains one-shot actions with `consume()`.
 * All listeners are registered once in the constructor and removed in `dispose()`.
 */
export class InputManager {
  constructor(target = window) {
    this.target = target;
    this.keys = new Set();
    this.pressed = new Set();
    this.bindings = { ...DEFAULT_BINDINGS };
    this.sensitivity = 1;
    this.moveX = 0;
    this.moveY = 0;
    this.touch = { x: 0, y: 0, active: false };
    this.gameplayActive = false; // while true, Space/arrows are swallowed (no page scroll / button clicks)
    this.onPause = null;
    this.captureHandler = null; // set by the UI while rebinding a key
    this._axis = { x: 0, y: 0 };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = () => this.clear();
    target.addEventListener('keydown', this._onKeyDown, true);
    target.addEventListener('keyup', this._onKeyUp, true);
    target.addEventListener('blur', this._onBlur);
  }

  dispose() {
    this.target.removeEventListener('keydown', this._onKeyDown, true);
    this.target.removeEventListener('keyup', this._onKeyUp, true);
    this.target.removeEventListener('blur', this._onBlur);
  }

  setBindings(bindings) { this.bindings = { ...bindings }; }
  setSensitivity(value) { this.sensitivity = value; }

  _onKeyDown(e) {
    if (this.captureHandler) {
      e.preventDefault();
      e.stopPropagation();
      const handler = this.captureHandler;
      this.captureHandler = null;
      handler(e.code);
      return;
    }
    if (e.repeat) {
      if (this.gameplayActive) e.preventDefault();
      return;
    }
    this.keys.add(e.code);
    if (e.code === 'Escape' || e.code === this.bindings.pause) {
      if (this.onPause) this.onPause(e.code);
      return;
    }
    for (const action of ACTION_KEYS) {
      if (e.code === this.bindings[action]) this.pressed.add(action);
    }
    if (this.gameplayActive && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
  }

  _onKeyUp(e) {
    this.keys.delete(e.code);
  }

  /** Recompute movement for this tick. Touch overrides the keyboard while a stick is held. */
  poll() {
    if (this.touch.active) {
      this.moveX = this.touch.x;
      this.moveY = this.touch.y;
    } else {
      axisFromKeys(this.keys, this.bindings, this._axis);
      this.moveX = this._axis.x;
      this.moveY = this._axis.y;
    }
  }

  /** True once per press. */
  consume(action) { return this.pressed.delete(action); }
  press(action) { this.pressed.add(action); }

  clear() {
    this.keys.clear();
    this.pressed.clear();
    this.touch.active = false;
    this.touch.x = 0;
    this.touch.y = 0;
    this.moveX = 0;
    this.moveY = 0;
  }
}
