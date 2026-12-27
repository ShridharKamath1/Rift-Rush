import { SIM_STEP, MAX_STEPS_PER_FRAME } from '../config.js';

/**
 * Fixed-timestep game loop (accumulator pattern).
 *
 * Simulation always advances in constant SIM_STEP slices, so gameplay is identical on 60 Hz,
 * 144 Hz or throttled displays. Rendering runs once per animation frame.
 * When `simulating` is false (menus, pause) the accumulator is discarded so no time is "banked".
 */
export class GameEngine {
  /**
   * @param {{update:(dt:number)=>void, render:(frameDt:number)=>void, step?:number, maxSteps?:number}} opts
   */
  constructor({ update, render, step = SIM_STEP, maxSteps = MAX_STEPS_PER_FRAME }) {
    this.update = update;
    this.render = render;
    this.step = step;
    this.maxSteps = maxSteps;
    this.simulating = false;
    this.running = false;
    this.fps = 0;
    this._acc = 0;
    this._last = 0;
    this._raf = 0;
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._frame = this._frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    this._acc = 0;
    this._raf = requestAnimationFrame(this._frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
  }

  setSimulating(value) {
    this.simulating = value;
    this._acc = 0;
    this._last = performance.now();
  }

  _frame(now) {
    if (!this.running) return;
    // Clamp: a backgrounded tab must not trigger a huge catch-up burst.
    const frameDt = Math.min((now - this._last) / 1000, 0.25);
    this._last = now;

    if (this.simulating) {
      this._acc += frameDt;
      let steps = 0;
      while (this._acc >= this.step && steps < this.maxSteps) {
        this.update(this.step);
        this._acc -= this.step;
        steps++;
      }
      if (steps === this.maxSteps) this._acc = 0; // drop the backlog instead of spiralling
    } else {
      this._acc = 0;
    }

    this.render(frameDt);

    this._fpsFrames++;
    this._fpsTime += frameDt;
    if (this._fpsTime >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsTime);
      this._fpsFrames = 0;
      this._fpsTime = 0;
    }
    this._raf = requestAnimationFrame(this._frame);
  }
}
