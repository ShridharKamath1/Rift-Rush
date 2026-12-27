const STICK_RADIUS = 56;

/**
 * Floating virtual joystick (left half of the screen) plus three ability buttons.
 * Writes into InputManager.touch / press(); the DOM is only touched on pointer events and
 * when a cooldown fill actually changes.
 */
export class TouchControls {
  /**
   * @param {HTMLElement} root  #touch overlay
   * @param {import('./InputManager.js').InputManager} input
   */
  constructor(root, input) {
    this.root = root;
    this.input = input;
    this.zone = root.querySelector('.touch-zone');
    this.base = root.querySelector('.stick-base');
    this.knob = root.querySelector('.stick-knob');
    this.buttons = Array.from(root.querySelectorAll('[data-touch-action]'));
    this.pointerId = null;
    this.origin = { x: 0, y: 0 };
    this._fills = new Map();

    this._down = (e) => {
      if (this.pointerId !== null) return;
      this.pointerId = e.pointerId;
      this.zone.setPointerCapture(e.pointerId);
      this.origin.x = e.clientX;
      this.origin.y = e.clientY;
      this.base.style.transform = `translate(${e.clientX - STICK_RADIUS}px, ${e.clientY - STICK_RADIUS}px)`;
      this.knob.style.transform = 'translate(0px, 0px)';
      this.base.classList.add('on');
      this.input.touch.active = true;
      this._set(0, 0);
    };
    this._move = (e) => {
      if (e.pointerId !== this.pointerId) return;
      let dx = e.clientX - this.origin.x;
      let dy = e.clientY - this.origin.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) { dx = (dx / len) * STICK_RADIUS; dy = (dy / len) * STICK_RADIUS; }
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      // Sensitivity scales stick gain so small thumb movements can reach full speed.
      const gain = this.input.sensitivity / STICK_RADIUS;
      this._set(Math.max(-1, Math.min(1, dx * gain)), Math.max(-1, Math.min(1, dy * gain)));
    };
    this._up = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
      this.base.classList.remove('on');
      this.input.touch.active = false;
      this._set(0, 0);
    };
    this.zone.addEventListener('pointerdown', this._down);
    this.zone.addEventListener('pointermove', this._move);
    this.zone.addEventListener('pointerup', this._up);
    this.zone.addEventListener('pointercancel', this._up);

    this._btnHandlers = this.buttons.map((btn) => {
      const handler = (e) => {
        e.preventDefault();
        this.input.press(btn.dataset.touchAction);
      };
      btn.addEventListener('pointerdown', handler);
      return handler;
    });
  }

  _set(x, y) {
    this.input.touch.x = x;
    this.input.touch.y = y;
  }

  /** Update the cooldown fill on each ability button (only writes the DOM when the value changes). */
  updateCooldowns(session) {
    for (const btn of this.buttons) {
      const status = session.player.abilityStatus(btn.dataset.touchAction);
      const fill = Math.round(status.cooldownFrac * 50) / 50;
      const ready = status.ready ? 1 : 0;
      const key = `${fill}|${ready}|${status.active ? 1 : 0}`;
      if (this._fills.get(btn) === key) continue;
      this._fills.set(btn, key);
      btn.style.setProperty('--cd', String(fill));
      btn.classList.toggle('ready', status.ready);
      btn.classList.toggle('active', status.active);
      btn.classList.toggle('no-energy', !status.affordable && fill === 0);
    }
  }

  /** Release the stick (e.g. when pausing) so it cannot stay stuck. */
  release() {
    this.pointerId = null;
    this.base.classList.remove('on');
    this.input.touch.active = false;
    this._set(0, 0);
  }

  dispose() {
    this.zone.removeEventListener('pointerdown', this._down);
    this.zone.removeEventListener('pointermove', this._move);
    this.zone.removeEventListener('pointerup', this._up);
    this.zone.removeEventListener('pointercancel', this._up);
    this.buttons.forEach((btn, i) => btn.removeEventListener('pointerdown', this._btnHandlers[i]));
  }
}
