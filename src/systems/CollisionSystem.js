/** Circle collision helpers and a uniform-grid spatial hash for broad-phase queries. */

export function circlesOverlap(ax, ay, ar, bx, by, br) {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Uniform grid. Each entity ({x, y, r}) is stored once, in the cell containing its centre.
 * A query therefore widens its search window by the largest entity radius, then runs an exact
 * circle test, so results contain no duplicates and no false positives.
 */
export class SpatialHash {
  constructor(width, height, cellSize = 96, maxEntityRadius = 32) {
    this.cell = cellSize;
    this.maxR = maxEntityRadius;
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }

  clear() {
    for (let i = 0; i < this.cells.length; i++) this.cells[i].length = 0;
  }

  _col(x) {
    const c = Math.floor(x / this.cell);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  _row(y) {
    const r = Math.floor(y / this.cell);
    return r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
  }

  insert(entity) {
    this.cells[this._row(entity.y) * this.cols + this._col(entity.x)].push(entity);
  }

  /** Append every entity overlapping circle (x, y, r) to `out`. Returns `out`. */
  queryCircle(x, y, r, out) {
    const reach = r + this.maxR;
    const c0 = this._col(x - reach);
    const c1 = this._col(x + reach);
    const r0 = this._row(y - reach);
    const r1 = this._row(y + reach);
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const cell = this.cells[row * this.cols + col];
        for (let i = 0; i < cell.length; i++) {
          const e = cell[i];
          if (circlesOverlap(x, y, r, e.x, e.y, e.r)) out.push(e);
        }
      }
    }
    return out;
  }
}
