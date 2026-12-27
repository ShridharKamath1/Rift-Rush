/**
 * Generic object pool. Active objects live in a dense array so iteration is cheap and
 * removal is an O(1) swap-remove. Released objects are recycled instead of garbage collected.
 *
 * Iterate BACKWARDS when releasing during iteration:
 *   for (let i = pool.active.length - 1; i >= 0; i--) { ... pool.releaseAt(i) }
 */
export class ObjectPool {
  /**
   * @param {() => object} factory  creates a fresh object
   * @param {(o: object) => void} [reset]  restores an object to its initial state on acquire
   * @param {{max?: number}} [options]
   */
  constructor(factory, reset = null, { max = Infinity } = {}) {
    this.factory = factory;
    this.reset = reset;
    this.max = max;
    this.active = [];
    this.free = [];
  }

  /** Get an object, or null when the pool is at capacity. */
  acquire() {
    if (this.active.length >= this.max) return null;
    const obj = this.free.pop() || this.factory();
    if (this.reset) this.reset(obj);
    this.active.push(obj);
    return obj;
  }

  releaseAt(index) {
    const obj = this.active[index];
    const last = this.active.pop();
    if (index < this.active.length) this.active[index] = last;
    this.free.push(obj);
  }

  release(obj) {
    const index = this.active.indexOf(obj);
    if (index >= 0) this.releaseAt(index);
  }

  /** Return every active object to the free list. */
  clear() {
    while (this.active.length) this.free.push(this.active.pop());
  }

  get size() {
    return this.active.length;
  }
}
