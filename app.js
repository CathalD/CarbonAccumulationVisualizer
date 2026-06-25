// Controller: owns the shared spatial simulation, the real-time loop, the 2D
// canvas, and tab navigation. Each module supplies its own controls, charts,
// readouts and model parameters through a common contract (see null-model.js).

import { SpatialSim } from './simulation/spatial-sim.js';
import { create as createNull } from './modules/null-model.js';
import { create as createDisturbance } from './modules/disturbance.js';
import { create as createPools } from './modules/pools.js';
import { create as createRecalcitrant } from './modules/recalcitrant.js';

const ROWS = 40;
const COLS = 40;

class Controller {
  constructor() {
    this.modules = {
      null: createNull(),
      disturbance: createDisturbance(),
      pools: createPools(),
      recalcitrant: createRecalcitrant(),
    };
    this.order = ['null', 'disturbance', 'pools', 'recalcitrant'];
    this.playing = false;
    this.lastTime = 0;

    this.dom = {
      tabs: document.getElementById('tabs'),
      controls: document.getElementById('controls'),
      readouts: document.getElementById('readouts'),
      charts: document.getElementById('charts'),
      canvas: document.getElementById('sim-canvas'),
      time: document.getElementById('sim-time'),
      play: document.getElementById('btn-play'),
      reset: document.getElementById('btn-reset'),
      speed: document.getElementById('sim-speed'),
      speedVal: document.getElementById('speed-val'),
      footer: document.getElementById('footer-eq'),
      callout: document.getElementById('callout'),
    };

    this.ctx = this.dom.canvas.getContext('2d');
    this._buildTabs();
    this._wireControls();
    this._wireCanvas();
    this._sizeCanvas();
    window.addEventListener('resize', () => { this._sizeCanvas(); this.draw(); });

    this.activate('null');
    requestAnimationFrame((t) => this._loop(t));
  }

  _buildTabs() {
    this.order.forEach((id) => {
      const b = document.createElement('button');
      b.className = 'tab';
      b.textContent = this.modules[id].title;
      b.dataset.id = id;
      b.addEventListener('click', () => this.activate(id));
      this.dom.tabs.appendChild(b);
    });
  }

  _wireControls() {
    this.dom.play.addEventListener('click', () => this.togglePlay());
    this.dom.reset.addEventListener('click', () => this.reset());
    this.dom.speed.addEventListener('input', () => {
      this.dom.speedVal.textContent = this.dom.speed.value;
    });
  }

  _wireCanvas() {
    const c = this.dom.canvas;
    let dragging = false;
    const burn = (e) => {
      const frac = this.module.disturbanceFraction();
      if (frac == null) return;
      const rect = c.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * COLS;
      const cy = ((e.clientY - rect.top) / rect.height) * ROWS;
      const col = Math.floor(cx);
      const row = Math.floor(cy);
      const R = 2;
      const cells = [];
      for (let dr = -R; dr <= R; dr++) {
        for (let dc = -R; dc <= R; dc++) {
          const r = row + dr, cc = col + dc;
          if (r < 0 || r >= ROWS || cc < 0 || cc >= COLS) continue;
          if (dr * dr + dc * dc > R * R) continue;
          cells.push(r * COLS + cc);
        }
      }
      this.sim.applyDisturbance(cells, frac);
      this.draw();
    };
    c.addEventListener('pointerdown', (e) => { dragging = true; burn(e); });
    c.addEventListener('pointermove', (e) => { if (dragging) burn(e); });
    window.addEventListener('pointerup', () => { dragging = false; });
    c.style.cursor = 'crosshair';
  }

  _sizeCanvas() {
    // Fit the grid to the available column width, capped for crispness.
    const wrap = this.dom.canvas.parentElement;
    const avail = Math.min(wrap.clientWidth || 360, 420);
    const cell = Math.max(4, Math.floor(avail / COLS));
    this.cell = cell;
    this.dom.canvas.width = COLS * cell;
    this.dom.canvas.height = ROWS * cell;
  }

  activate(id) {
    const mod = this.modules[id];
    this.module = mod;

    Array.from(this.dom.tabs.children).forEach((b) =>
      b.classList.toggle('active', b.dataset.id === id));

    // Tear down previous charts to avoid leaking Chart.js instances.
    this.dom.charts.querySelectorAll('canvas').forEach((cv) => {
      const ex = window.Chart && window.Chart.getChart(cv);
      if (ex) ex.destroy();
    });
    this.dom.controls.innerHTML = '';
    this.dom.readouts.innerHTML = '';
    this.dom.charts.innerHTML = '';

    mod.mountReadouts(this.dom.readouts);
    mod.mountCharts(this.dom.charts);
    mod.mountControls(this.dom.controls, this);

    this.dom.footer.innerHTML = mod.equation;
    this.dom.callout.textContent = mod.callout;

    this.sim = new SpatialSim(ROWS, COLS, mod.simParams());
    if (mod.onParams) mod.onParams(this);

    this.pause();
    this.reset();
  }

  refreshSimParams() {
    if (this.sim && this.module) this.sim.updateModel(this.module.simParams());
  }

  reset() {
    this.sim.reset();
    this.module.resetHistory();
    this.module.tick(this.sim, 0, this); // seed the t = 0 sample
    this._updateTime();
    this.draw();
  }

  togglePlay() { this.playing ? this.pause() : this.play(); }
  play() { this.playing = true; this.dom.play.textContent = '⏸ Pause'; }
  pause() { this.playing = false; this.dom.play.textContent = '▶ Play'; }

  _loop(now) {
    if (this.playing) {
      const realDt = Math.min(0.05, (now - this.lastTime) / 1000 || 0);
      const speed = parseFloat(this.dom.speed.value);
      let dt = speed * realDt;
      const maxYears = this.module.maxYears();
      if (this.sim.t + dt >= maxYears) {
        dt = Math.max(0, maxYears - this.sim.t);
        this.sim.step(dt);
        this.module.tick(this.sim, dt, this);
        this.pause();
      } else if (dt > 0) {
        this.sim.step(dt);
        this.module.tick(this.sim, dt, this);
      }
      this._updateTime();
      this.draw();
    }
    this.lastTime = now;
    requestAnimationFrame((t) => this._loop(t));
  }

  _updateTime() {
    this.dom.time.textContent = `t = ${this.sim.t.toFixed(0)} yr`;
  }

  draw() {
    const cell = this.cell;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        this.ctx.fillStyle = this.sim.getCellColor(r, c);
        this.ctx.fillRect(c * cell, r * cell, cell, cell);
      }
    }
  }
}

window.addEventListener('DOMContentLoaded', () => new Controller());
