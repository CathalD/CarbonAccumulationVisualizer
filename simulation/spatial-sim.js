// SpatialSim — a grid of independent ecosystem patches, each running the
// same first-order carbon model as the chart. Supports three model types:
//
//   'single'  — one pool:   dC/dt = I - kC
//   'multi'   — N pools:     dCi/dt = Ii - ki*Ci   (summed to a total)
//   'twopool' — labile L + recalcitrant R with a humification transfer flux:
//                 dL/dt = I - (kL + h)L
//                 dR/dt = h*L - kR*R
//               The transfer term h*L is NOT an ecosystem loss — it moves
//               carbon from L to R and stays in the system. Only kL*L + kR*R
//               leave the ecosystem (to atmosphere / lateral export).
//
// Each cell carries a fixed per-pool random jitter on k (+/- kJitter) to give
// spatial heterogeneity. Input rate I is deterministic (no jitter).

const MAX_SUBSTEP = 0.1; // years — Euler stability ceiling

export class SpatialSim {
  constructor(rows, cols, params) {
    this.rows = rows;
    this.cols = cols;
    this.n = rows * cols;
    this._applyParams(params);
    this.reset();
  }

  // Update model parameters live, WITHOUT resetting stocks or re-jittering.
  updateModel(params) {
    this._applyParams(params);
  }

  _applyParams(params) {
    this.type = params.type || 'single';
    this.pools = params.pools;                 // [{ I, k }, ...]
    this.nPools = this.pools.length;
    this.transfer = params.transfer || 0;      // humification rate h (twopool)
    this.kJitter = params.kJitter ?? 0.15;
    this.colorFn = params.colorFn || (() => '#000000');
    this.norm = params.norm || {};             // normalisation refs for colouring
    this.pressFactor = 1;                       // press stressor multiplier on k
  }

  reset() {
    this.t = 0;
    this.pressFactor = 1;
    this.C = [];        // C[cell] = Float64Array(nPools) of stock
    this.jitter = [];   // jitter[cell] = Float64Array(nPools) of k multipliers
    for (let i = 0; i < this.n; i++) {
      const stocks = new Float64Array(this.nPools);
      const jr = new Float64Array(this.nPools);
      for (let p = 0; p < this.nPools; p++) {
        jr[p] = 1 + (Math.random() * 2 - 1) * this.kJitter;
      }
      this.C.push(stocks);
      this.jitter.push(jr);
    }
  }

  // Advance all cells by dt years, sub-stepping to keep each Euler step small.
  step(dt) {
    if (dt <= 0) return;
    const sub = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this._stepOnce(h);
    this.t += dt;
  }

  _stepOnce(dt) {
    const pf = this.pressFactor;
    if (this.type === 'twopool') {
      const I = this.pools[0].I;
      const kL0 = this.pools[0].k;
      const kR0 = this.pools[1].k;
      const hT = this.transfer;
      for (let i = 0; i < this.n; i++) {
        const c = this.C[i];
        const jr = this.jitter[i];
        const kL = kL0 * jr[0] * pf;
        const kR = kR0 * jr[1] * pf;
        const L = c[0];
        const R = c[1];
        c[0] = L + (I - (kL + hT) * L) * dt;
        c[1] = R + (hT * L - kR * R) * dt;
      }
    } else {
      for (let i = 0; i < this.n; i++) {
        const c = this.C[i];
        const jr = this.jitter[i];
        for (let p = 0; p < this.nPools; p++) {
          const k = this.pools[p].k * jr[p] * pf;
          c[p] += (this.pools[p].I - k * c[p]) * dt;
        }
      }
    }
  }

  // Remove a fraction of stock from the given cells.
  // `fraction` may be a single number or an array (one fraction per pool).
  applyDisturbance(cellIndices, fraction) {
    for (const i of cellIndices) {
      const c = this.C[i];
      for (let p = 0; p < this.nPools; p++) {
        const f = Array.isArray(fraction) ? fraction[p] : fraction;
        c[p] *= (1 - f);
      }
    }
  }

  // Permanently shift k in all cells by a fractional amount (e.g. 0.5 = +50%).
  applyPressStressor(deltaK) {
    this.pressFactor = 1 + deltaK;
  }

  getMeanStock() {
    let sum = 0;
    for (let i = 0; i < this.n; i++) {
      const c = this.C[i];
      for (let p = 0; p < this.nPools; p++) sum += c[p];
    }
    return sum / this.n;
  }

  // Mean stock of each pool individually.
  getMeanPoolStocks() {
    const means = new Array(this.nPools).fill(0);
    for (let i = 0; i < this.n; i++) {
      const c = this.C[i];
      for (let p = 0; p < this.nPools; p++) means[p] += c[p];
    }
    return means.map((m) => m / this.n);
  }

  // Input is deterministic; only the labile pool receives input in twopool.
  getMeanInputRate() {
    if (this.type === 'twopool') return this.pools[0].I;
    return this.pools.reduce((s, p) => s + p.I, 0);
  }

  // Ecosystem loss to atmosphere/export = sum of k*C (transfer flux excluded).
  getMeanLossRate() {
    const pf = this.pressFactor;
    let sum = 0;
    for (let i = 0; i < this.n; i++) {
      const c = this.C[i];
      const jr = this.jitter[i];
      for (let p = 0; p < this.nPools; p++) {
        sum += this.pools[p].k * jr[p] * pf * c[p];
      }
    }
    return sum / this.n;
  }

  getCellColor(row, col) {
    return this.colorFn(this.C[row * this.cols + col], this);
  }
}
