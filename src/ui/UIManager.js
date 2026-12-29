/**
 * DOM layer: screen router, event delegation, settings controls and toasts.
 * Views are registered as functions returning HTML (see views.js) and rendered lazily when a
 * screen is shown, so every screen always reflects current game data. One delegated listener
 * per event type is attached to the root, so re-rendering never duplicates listeners.
 */
export class UIManager {
  /**
   * @param {HTMLElement} root  element containing the <section class="screen"> elements
   * @param {HTMLElement} toastRoot
   * @param {{onAction:(action:string, dataset:DOMStringMap)=>void,
   *          onSetting:(key:string, value:any, commit:boolean)=>void}} handlers
   */
  constructor(root, toastRoot, handlers) {
    this.root = root;
    this.toastRoot = toastRoot;
    this.handlers = handlers;
    this.views = new Map();
    this.history = [];
    this.current = null;
    this.screens = new Map();
    for (const el of root.querySelectorAll('.screen')) {
      this.screens.set(el.dataset.screen, el);
      el.inert = true;
    }

    this._onClick = (e) => {
      const target = e.target.closest('[data-action]');
      if (!target || target.disabled) return;
      this.handlers.onAction(target.dataset.action, target.dataset);
    };
    this._onInput = (e) => this._setting(e, false);
    this._onChange = (e) => this._setting(e, true);
    root.addEventListener('click', this._onClick);
    root.addEventListener('input', this._onInput);
    root.addEventListener('change', this._onChange);
    this._toastTimers = new Set();
  }

  _setting(e, commit) {
    const el = e.target.closest('[data-setting]');
    if (!el) return;
    let value;
    if (el.type === 'checkbox') value = el.checked;
    else if (el.type === 'range') value = Number(el.value) / Number(el.dataset.scale || 1);
    else value = el.value;
    if (el.type === 'range') {
      const out = this.root.querySelector(`[data-out="${el.dataset.setting}"]`);
      if (out) out.textContent = `${el.value}%`;
    }
    this.handlers.onSetting(el.dataset.setting, value, commit);
  }

  registerView(name, fn) { this.views.set(name, fn); }

  /** Show a screen. `push` records the previous screen so Back can return to it. */
  show(name, { push = true } = {}) {
    if (!this.views.has(name) || !this.screens.has(name)) return;
    if (push && this.current && this.current !== name) this.history.push(this.current);
    this.current = name;
    this._activate(name);
  }

  /** Re-render the current screen in place (e.g. after changing a setting that alters labels). */
  refresh() {
    if (this.current) this._activate(this.current, false);
  }

  _activate(name, focus = true) {
    const view = this.views.get(name);
    for (const [id, el] of this.screens) {
      const on = id === name;
      if (on && view) el.innerHTML = view();
      el.classList.toggle('active', on);
      el.inert = !on;
    }
    if (focus) {
      const el = this.screens.get(name);
      const first = el && el.querySelector('button:not([disabled]), select, input');
      if (first) first.focus({ preventScroll: true });
    }
  }

  /** Go back to the previous screen. Returns false if there is none. */
  back() {
    const prev = this.history.pop();
    if (!prev) return false;
    this.show(prev, { push: false });
    return true;
  }

  /** Hide every screen (gameplay). */
  hide() {
    this.current = null;
    this.history.length = 0;
    for (const el of this.screens.values()) {
      el.classList.remove('active');
      el.inert = true;
    }
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  resetHistory() { this.history.length = 0; }

  toast({ title, body = '', icon = '★', kind = 'info' }) {
    while (this.toastRoot.children.length >= 4) this.toastRoot.firstChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.setAttribute('role', 'status');
    const i = document.createElement('span');
    i.className = 'toast-icon';
    i.textContent = icon;
    const text = document.createElement('div');
    const t = document.createElement('b');
    t.textContent = title;
    text.appendChild(t);
    if (body) {
      const p = document.createElement('p');
      p.textContent = body;
      text.appendChild(p);
    }
    el.append(i, text);
    this.toastRoot.appendChild(el);
    const timer = setTimeout(() => {
      el.classList.add('out');
      const rm = setTimeout(() => { el.remove(); this._toastTimers.delete(rm); }, 300);
      this._toastTimers.add(rm);
      this._toastTimers.delete(timer);
    }, 3600);
    this._toastTimers.add(timer);
  }

  dispose() {
    this.root.removeEventListener('click', this._onClick);
    this.root.removeEventListener('input', this._onInput);
    this.root.removeEventListener('change', this._onChange);
    for (const t of this._toastTimers) clearTimeout(t);
    this._toastTimers.clear();
  }
}
