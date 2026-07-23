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
    // Input (living-community) suppression — how disturbance knocks down NPP:
    this.inputRecovery = params.inputRecovery ?? 0; // yr^-1 recovery of input toward full
    this.tipping = !!params.tipping;                // enable one-way collapse latch
    this.tipThreshold = params.tipThreshold ?? 0;   // input factor below which a cell collapses
  }

  reset() {
    this.t = 0;
    this.pressFactor = 1;
    // inputFactor[cell] scales that cell's carbon input (1 = healthy, 0 = dead);
    // collapsed[cell] latches a cell that has crossed the tipping threshold.
    // inputCeiling is the level input recovers toward (< 1 while a press chronically
    // suppresses the living community); set per-frame by the disturbance module.
    this.inputFactor = new Float64Array(this.n).fill(1);
    this.collapsed = new Uint8Array(this.n);
    this.inputCeiling = 1;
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

  // Advance one cell's input factor: recover toward 1 at inputRecovery, with an
  // optional one-way collapse latch (regime shift) once it drops past a threshold.
  // With no disturbance the factor stays at 1, so undisturbed runs are unchanged.
  _inputStep(i, dt) {
    let f = this.inputFactor[i];
    if (this.tipping && !this.collapsed[i] && f <= this.tipThreshold) this.collapsed[i] = 1;
    if (this.collapsed[i]) { this.inputFactor[i] = 0; return 0; }
    // Relax toward the current ceiling (recovery when below it, chronic decline
    // when a press has pushed the ceiling beneath the current level).
    if (this.inputRecovery > 0) {
      f += (this.inputCeiling - f) * this.inputRecovery * dt;
      f = Math.max(0, Math.min(1, f));
    }
    this.inputFactor[i] = f;
    return f;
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
        const inF = this._inputStep(i, dt);
        const kL = kL0 * jr[0] * pf;
        const kR = kR0 * jr[1] * pf;
        const L = c[0];
        const R = c[1];
        c[0] = L + (I * inF - (kL + hT) * L) * dt;
        c[1] = R + (hT * L - kR * R) * dt;
      }
    } else {
      for (let i = 0; i < this.n; i++) {
        const c = this.C[i];
        const jr = this.jitter[i];
        const inF = this._inputStep(i, dt);
        for (let p = 0; p < this.nPools; p++) {
          const k = this.pools[p].k * jr[p] * pf;
          c[p] += (this.pools[p].I * inF - k * c[p]) * dt;
          if (c[p] < 0) c[p] = 0;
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

  // Knock down the living community's carbon input in the given cells (dieback).
  // `fraction` is the share of remaining input capacity lost (0.4 = -40%).
  applyInputHit(cellIndices, fraction) {
    for (const i of cellIndices) this.inputFactor[i] *= (1 - fraction);
  }

  // Share of the landscape that has crossed the tipping threshold (0..1).
  getCollapsedFraction() {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.collapsed[i];
    return s / this.n;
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

  // Realised input = nominal input scaled by the mean input factor (dieback).
  // With no suppression the mean factor is 1, so this is unchanged.
  getMeanInputRate() {
    let mif = 0;
    for (let i = 0; i < this.n; i++) mif += this.inputFactor[i];
    mif /= this.n;
    if (this.type === 'twopool') return this.pools[0].I * mif;
    return this.pools.reduce((s, p) => s + p.I, 0) * mif;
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
