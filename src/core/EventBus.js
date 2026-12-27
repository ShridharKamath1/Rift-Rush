/** Minimal publish/subscribe bus used to decouple gameplay from audio, VFX and UI. */
export class EventBus {
  constructor() {
    this._handlers = new Map();
  }

  /** Subscribe. Returns an unsubscribe function. */
  on(event, handler) {
    let list = this._handlers.get(event);
    if (!list) {
      list = [];
      this._handlers.set(event, list);
    }
    list.push(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const list = this._handlers.get(event);
    if (!list) return;
    const i = list.indexOf(handler);
    if (i >= 0) list.splice(i, 1);
  }

  emit(event, payload) {
    const list = this._handlers.get(event);
    if (!list || list.length === 0) return;
    // Copy so handlers may unsubscribe while being dispatched.
    for (const handler of list.slice()) handler(payload);
  }

  clear() {
    this._handlers.clear();
  }
}
