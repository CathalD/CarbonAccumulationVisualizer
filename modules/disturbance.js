// Module 2 — Disturbance regimes (single pool with disturbance overlays).
//   Pulse      : stock removed at events (auto interval and/or canvas clicks)
//   Press      : k permanently raised after onset -> lower new C*
//   Compound   : press running + pulses landing on the stressed system
//   Cumulative : compound PLUS input (living-community) dieback, slow recovery,
//                and an optional tipping point — the regime that can flip the
//                ecosystem into a net carbon SOURCE and lose its stored carbon.
//
// Two teaching aids run across the modes:
//   • a "net ecosystem carbon balance" line (input − loss): positive = sink,
//     negative = source;
//   • faint "pulse alone" / "press alone" ghost curves in the compound and
//     cumulative modes, so the interaction (each alone survivable, together not)
//     is visible.

import { slider, segmented, checkbox, metricCard, el } from '../components/controls.js';
import { createChart, buildLegend, dualAxisOptions } from '../components/chart-panel.js';
import { COLORS, lerpHex, clamp01 } from '../colors.js';

const NET_COLOR = '#e08a1e';    // amber — net balance
const GHOST_PULSE = '#6b8fb5';  // muted blue — pulse alone
const GHOST_PRESS = '#b58a6b';  // muted brown — press alone

export function create() {
  const state = {
    I: 0.15, k: 0.05,
    type: 'pulse',
    pulseMag: 50,       // % stock removed
    pulseInterval: 40,  // years between pulses
    pulseStart: 40,     // year of the first pulse (timing vs press onset)
    pressIntensity: 80, // % increase in k
    pressOnset: 50,     // year press begins
    // cumulative-only:
    inputSensitivity: 40, // % of input capacity lost per pulse (dieback)
    vegRecovery: 40,      // years for input to recover (~95%)
    tipping: true,        // enable the one-way collapse latch
    tipThreshold: 20,     // input factor (%) below which a cell collapses
    showGhosts: true,     // draw the "each stressor alone" reference curves
  };

  const PRESETS = {
    healthy:     { type: 'pulse',      pulseMag: 20, pulseInterval: 80, pulseStart: 40 },
    chronicPress:{ type: 'press',      pressIntensity: 100, pressOnset: 30 },
    stormPulses: { type: 'pulse',      pulseMag: 45, pulseInterval: 30, pulseStart: 30 },
    cumulative:  { type: 'cumulative', pressIntensity: 120, pressOnset: 25,
                   pulseMag: 40, pulseInterval: 28, pulseStart: 45,
                   inputSensitivity: 50, vegRecovery: 40, tipping: true, tipThreshold: 20 },
  };

  const baseCStar = () => state.I / state.k;
  const pressFrac = () => state.pressIntensity / 100;
  const newCStar = () => state.I / (state.k * (1 + pressFrac()));
  const pulseFrac = () => state.pulseMag / 100;
  const inputSensFrac = () => state.inputSensitivity / 100;
  const vegRecoveryRate = () => (state.vegRecovery > 0 ? 3 / state.vegRecovery : 0);
  const tipThresholdFrac = () => state.tipThreshold / 100;
  // A chronic press also suppresses input (lowers the ceiling it recovers toward),
  // scaled with press intensity. This is what lets a press + pulses tip a system
  // that neither would tip alone. Cumulative mode only.
  const pressInputDrag = () => Math.min(0.7, pressFrac() * 0.5);

  const usesPulse = () => ['pulse', 'compound', 'cumulative'].includes(state.type);
  const usesPress = () => ['press', 'compound', 'cumulative'].includes(state.type);
  const isCumulative = () => state.type === 'cumulative';
  const ghostsActive = () => state.showGhosts && ['compound', 'cumulative'].includes(state.type);

  const colorFn = (c, sim) =>
    lerpHex(COLORS.beige, COLORS.forest, clamp01(c[0] / (sim.norm.cStar || 1)));

  // Mean-field (no-jitter) integration of the single-pool model, used for the
  // faint reference curves. Mirrors SpatialSim's dynamics for one patch.
  function meanField({ pulses, press, feedback }) {
    const years = mod.maxYears();
    const dt = 0.1;
    const I = state.I, k = state.k;
    const rho = feedback ? vegRecoveryRate() : 0;
    const tip = feedback && state.tipping;
    const thr = tipThresholdFrac();
    let C = 0, inF = 1, collapsed = false;
    let nextPulse = state.pulseStart;
    const pts = [{ x: 0, y: 0 }];
    const sampleEvery = Math.max(1, Math.round(years / dt / 240));
    let step = 0;
    for (let t = 0; t < years; t += dt) {
      if (pulses && state.pulseInterval > 0) {
        while (t >= nextPulse) {
          C *= (1 - pulseFrac());
          if (feedback) inF *= (1 - inputSensFrac());
          nextPulse += state.pulseInterval;
        }
      }
      const pressActive = press && t >= state.pressOnset;
      const pf = pressActive ? 1 + pressFrac() : 1;
      const ceil = (feedback && pressActive) ? 1 - pressInputDrag() : 1;
      if (tip && !collapsed && inF <= thr) collapsed = true;
      if (collapsed) inF = 0;
      else if (rho > 0) inF = Math.max(0, Math.min(1, inF + (ceil - inF) * rho * dt));
      C += (I * inF - k * pf * C) * dt;
      if (C < 0) C = 0;
      if (++step % sampleEvery === 0) pts.push({ x: t + dt, y: C });
    }
    return pts;
  }

  const mod = {
    id: 'disturbance',
    title: 'Disturbances',
    chartLayout: 'dual',
    equation:
      'Pulse: C → (1−f)·C &nbsp;·&nbsp; Press: k → k(1+p) &nbsp;·&nbsp; ' +
      'Cumulative: input → (1−d)·input, recovering slowly, until it tips',
    callout:
      'An ecosystem is “resilient” when its recovery time is shorter than its ' +
      'disturbance interval. When disturbances outpace recovery — or a pulse ' +
      'strikes an already-pressed system — carbon debt compounds, and cumulative ' +
      'stress can tip the meadow into a net carbon source.',
    state,

    simParams() {
      return {
        type: 'single',
        pools: [{ I: state.I, k: state.k }],
        colorFn,
        norm: { cStar: baseCStar() },
        inputRecovery: isCumulative() ? vegRecoveryRate() : 0,
        tipping: isCumulative() && state.tipping,
        tipThreshold: tipThresholdFrac(),
      };
    },

    maxYears() {
      return Math.min(600, Math.max(150, 6 / state.k));
    },

    // Manual canvas burns always apply a pulse of the current magnitude.
    disturbanceFraction() {
      return pulseFrac();
    },

    mountControls(container, ctrl) {
      mod._container = container;
      mod._ctrl = ctrl;
      const update = () => mod.onParams(ctrl);

      // --- Presets -----------------------------------------------------------
      const presetRow = el('div', { class: 'preset-row' });
      const presetDefs = [
        ['healthy', 'Healthy'],
        ['chronicPress', 'Chronic press'],
        ['stormPulses', 'Storm pulses'],
        ['cumulative', 'Cumulative collapse'],
      ];
      presetDefs.forEach(([key, label]) => {
        const b = el('button', { class: 'preset-btn', type: 'button', text: label });
        b.addEventListener('click', () => mod._applyPreset(key));
        presetRow.appendChild(b);
      });
      container.appendChild(el('div', { class: 'ctrl' }, [
        el('div', { class: 'ctrl-head' }, [el('label', { text: 'Scenario presets' })]),
        presetRow,
      ]));

      container.appendChild(segmented({
        label: 'Disturbance type',
        value: state.type,
        options: [
          { value: 'pulse', label: 'Pulse' },
          { value: 'press', label: 'Press' },
          { value: 'compound', label: 'Compound' },
          { value: 'cumulative', label: 'Cumulative' },
        ],
        onChange: (v) => { state.type = v; mod._updateVisibility(); update(); },
      }));

      const sI = slider({
        label: 'Input rate I', min: 0.05, max: 0.4, step: 0.005, value: state.I,
        unit: 'kg m⁻² yr⁻¹', format: (v) => v.toFixed(3),
        onInput: (v) => { state.I = v; update(); },
      });
      const sK = slider({
        label: 'Loss coefficient k', min: 0.01, max: 0.2, step: 0.005, value: state.k,
        unit: 'yr⁻¹', format: (v) => v.toFixed(3),
        onInput: (v) => { state.k = v; update(); },
      });
      const sMag = slider({
        label: 'Pulse magnitude', min: 10, max: 90, step: 5, value: state.pulseMag,
        unit: '% removed', format: (v) => v.toFixed(0),
        onInput: (v) => { state.pulseMag = v; update(); },
      });
      const sInt = slider({
        label: 'Pulse interval', min: 5, max: 100, step: 5, value: state.pulseInterval,
        unit: 'yr', format: (v) => v.toFixed(0),
        onInput: (v) => { state.pulseInterval = v; update(); },
      });
      const sStart = slider({
        label: 'First pulse (timing)', min: 0, max: 200, step: 5, value: state.pulseStart,
        unit: 'yr', format: (v) => v.toFixed(0),
        onInput: (v) => { state.pulseStart = v; update(); },
      });
      const sPI = slider({
        label: 'Press intensity', min: 10, max: 200, step: 10, value: state.pressIntensity,
        unit: '% ↑ k', format: (v) => v.toFixed(0),
        onInput: (v) => { state.pressIntensity = v; update(); },
      });
      const sPO = slider({
        label: 'Press onset', min: 0, max: 200, step: 5, value: state.pressOnset,
        unit: 'yr', format: (v) => v.toFixed(0),
        onInput: (v) => { state.pressOnset = v; update(); },
      });
      const sSens = slider({
        label: 'Input dieback / pulse', min: 0, max: 90, step: 5, value: state.inputSensitivity,
        unit: '% input', format: (v) => v.toFixed(0),
        onInput: (v) => { state.inputSensitivity = v; update(); },
      });
      const sVeg = slider({
        label: 'Vegetation recovery', min: 10, max: 120, step: 5, value: state.vegRecovery,
        unit: 'yr', format: (v) => v.toFixed(0),
        onInput: (v) => { state.vegRecovery = v; update(); },
      });
      const sTipThr = slider({
        label: 'Tipping threshold', min: 5, max: 60, step: 5, value: state.tipThreshold,
        unit: '% input', format: (v) => v.toFixed(0),
        onInput: (v) => { state.tipThreshold = v; update(); },
      });
      const cTip = checkbox({
        label: 'Tipping point (regime shift)', checked: state.tipping,
        onChange: (v) => { state.tipping = v; mod._updateVisibility(); update(); },
      });
      const cTipRow = el('div', { class: 'ctrl' }, [cTip]);
      const cGhost = checkbox({
        label: 'Show “each stressor alone”', checked: state.showGhosts,
        onChange: (v) => { state.showGhosts = v; update(); },
      });
      const cGhostRow = el('div', { class: 'ctrl' }, [cGhost]);

      [sI.root, sK.root, sMag.root, sInt.root, sStart.root, sPI.root, sPO.root,
       sSens.root, sVeg.root, cTipRow, sTipThr.root, cGhostRow].forEach((r) =>
        container.appendChild(r));

      mod._rows = {
        pulseMag: sMag.root, pulseInterval: sInt.root, pulseStart: sStart.root,
        pressIntensity: sPI.root, pressOnset: sPO.root,
        inputSensitivity: sSens.root, vegRecovery: sVeg.root,
        tipping: cTipRow, tipThreshold: sTipThr.root, ghost: cGhostRow,
      };
      container.appendChild(
        el('p', { class: 'hint-text',
          text: 'Tip: click or drag on the grid to burn a region manually.' }));
      mod._updateVisibility();
    },

    _applyPreset(key) {
      Object.assign(state, PRESETS[key]);
      // Rebuild the controls so slider positions and the active type reflect the preset.
      mod._container.innerHTML = '';
      mod.mountControls(mod._container, mod._ctrl);
      mod.onParams(mod._ctrl);
      mod._ctrl.reset();
    },

    _updateVisibility() {
      if (!mod._rows) return;
      const show = (el_, on) => (el_.style.display = on ? '' : 'none');
      show(mod._rows.pulseMag, usesPulse());
      show(mod._rows.pulseInterval, usesPulse());
      show(mod._rows.pulseStart, usesPulse());
      show(mod._rows.pressIntensity, usesPress());
      show(mod._rows.pressOnset, usesPress());
      show(mod._rows.inputSensitivity, isCumulative());
      show(mod._rows.vegRecovery, isCumulative());
      show(mod._rows.tipping, isCumulative());
      show(mod._rows.tipThreshold, isCumulative() && state.tipping);
      show(mod._rows.ghost, ['compound', 'cumulative'].includes(state.type));
    },

    mountReadouts(container) {
      mod._cards = {
        stock: metricCard('Current mean stock', 'kg m⁻²'),
        netBalance: metricCard('Net balance', 'kg m⁻² yr⁻¹ (+sink / −source)'),
        resilience: metricCard('Resilience', 'interval vs recovery'),
        debt: metricCard('Carbon debt', 'kg m⁻²·yr'),
        recovery: metricCard('Recovery to 95%', 'years (analytical)'),
        newCStar: metricCard('New C* (press)', 'kg m⁻²'),
        collapsed: metricCard('Collapsed area', '% of landscape'),
      };
      Object.values(mod._cards).forEach((c) => container.appendChild(c.root));
    },

    mountCharts(container) {
      const legend = document.createElement('div');
      legend.className = 'chart-legend';
      const wrap = document.createElement('div');
      wrap.className = 'chart-wrap';
      const canvas = document.createElement('canvas');
      wrap.appendChild(canvas);
      container.appendChild(legend);
      container.appendChild(wrap);

      buildLegend(legend, [
        { label: 'Input I', color: COLORS.input },
        { label: 'Loss k·C', color: COLORS.loss },
        { label: 'Net balance', color: NET_COLOR },
        { label: 'Total stock C', color: COLORS.stock },
        { label: 'Pulse alone', color: GHOST_PULSE, dash: true },
        { label: 'Press alone', color: GHOST_PRESS, dash: true },
        { label: 'C* / C*′', color: '#888', dash: true },
      ]);

      mod._chart = createChart(canvas, {
        type: 'line',
        data: {
          datasets: [
            { label: 'Input I', data: [], borderColor: COLORS.input, yAxisID: 'yRate', borderWidth: 2, pointRadius: 0 },
            { label: 'Loss k·C', data: [], borderColor: COLORS.loss, yAxisID: 'yRate', borderWidth: 2, pointRadius: 0 },
            { label: 'Net balance', data: [], borderColor: NET_COLOR, yAxisID: 'yRate', borderWidth: 2, pointRadius: 0 },
            { label: 'Total stock C', data: [], borderColor: COLORS.stock, yAxisID: 'yStock', borderWidth: 2.5, pointRadius: 0 },
            { label: 'Pulse alone', data: [], borderColor: GHOST_PULSE, yAxisID: 'yStock', borderWidth: 1, borderDash: [5, 4], pointRadius: 0 },
            { label: 'Press alone', data: [], borderColor: GHOST_PRESS, yAxisID: 'yStock', borderWidth: 1, borderDash: [5, 4], pointRadius: 0 },
          ],
        },
        options: dualAxisOptions({ rateMax: state.I * 5.5, stockMax: baseCStar() * 1.28 }),
      });
      mod._applyAxes();
    },

    _applyAxes() {
      const ch = mod._chart;
      ch.options.scales.yRate.max = state.I * 5.5;
      ch.options.scales.yRate.min = -state.I * 3;  // room for a negative net balance
      ch.options.scales.yStock.max = baseCStar() * 1.28;
      const lines = [
        { scaleID: 'yRate', value: 0, color: '#aaa', label: 'net = 0' },
        { scaleID: 'yStock', value: baseCStar(), color: '#888', label: `C* = ${baseCStar().toFixed(2)}` },
      ];
      if (usesPress()) {
        lines.push({ scaleID: 'yStock', value: newCStar(), color: COLORS.accent, label: `C*′ = ${newCStar().toFixed(2)}` });
      }
      ch.options.plugins.referenceLines.lines = lines;
    },

    _recomputeGhosts() {
      const ds = mod._chart.data.datasets;
      if (!ghostsActive()) {
        ds[4].data = [];
        ds[5].data = [];
        return;
      }
      const fb = isCumulative();
      ds[4].data = meanField({ pulses: true, press: false, feedback: fb });
      ds[5].data = meanField({ pulses: false, press: true, feedback: fb });
    },

    onParams(ctrl) {
      ctrl.refreshSimParams();
      mod._applyAxes();
      mod._recomputeGhosts();
      mod._chart.update('none');
      mod._updateStaticReadouts();
    },

    _updateStaticReadouts() {
      // Recovery to 95% of a pre-pulse equilibrium: t = ln(20f) / k.
      const f = pulseFrac();
      const tRec = f > 0.05 ? Math.log(20 * f) / state.k : 0;
      mod._cards.recovery.set(usesPulse() ? tRec.toFixed(0) : 'n/a');
      mod._cards.newCStar.set(usesPress() ? newCStar().toFixed(2) : 'n/a');

      if (usesPulse() && tRec > 0) {
        const verdict = state.pulseInterval >= tRec ? 'Resilient' : 'Overwhelmed';
        mod._cards.resilience.set(`${verdict} (${state.pulseInterval}/${tRec.toFixed(0)} yr)`);
      } else {
        mod._cards.resilience.set('n/a');
      }
    },

    resetHistory() {
      const ds = mod._chart.data.datasets;
      for (let i = 0; i <= 3; i++) ds[i].data = [];
      mod._recomputeGhosts();
      mod._chart.update('none');
      mod._debt = 0;
      mod._nextPulse = state.pulseStart;
    },

    tick(sim, dt, ctrl) {
      // Press stressor: raise k once onset is reached.
      sim.pressFactor = usesPress() && sim.t >= state.pressOnset ? 1 + pressFrac() : 1;

      // Cumulative mode: a chronic press also drags the input ceiling down.
      sim.inputCeiling = (isCumulative() && usesPress() && sim.t >= state.pressOnset)
        ? 1 - pressInputDrag() : 1;

      // Auto pulse events across the whole landscape.
      if (usesPulse() && state.pulseInterval > 0) {
        if (mod._nextPulse == null) mod._nextPulse = state.pulseStart;
        const all = Array.from({ length: sim.n }, (_, i) => i);
        while (sim.t >= mod._nextPulse) {
          sim.applyDisturbance(all, pulseFrac());
          if (isCumulative()) sim.applyInputHit(all, inputSensFrac()); // dieback
          mod._nextPulse += state.pulseInterval;
        }
      }

      const t = sim.t;
      const input = sim.getMeanInputRate();
      const loss = sim.getMeanLossRate();
      const stock = sim.getMeanStock();
      const net = input - loss;

      // Carbon debt = integral of (undisturbed reference − actual stock).
      const ref = baseCStar() * (1 - Math.exp(-state.k * t));
      mod._debt = (mod._debt || 0) + Math.max(0, ref - stock) * dt;

      const ds = mod._chart.data.datasets;
      ds[0].data.push({ x: t, y: input });
      ds[1].data.push({ x: t, y: loss });
      ds[2].data.push({ x: t, y: net });
      ds[3].data.push({ x: t, y: stock });
      mod._chart.update('none');

      mod._cards.debt.set(mod._debt.toFixed(2));
      mod._cards.stock.set(stock.toFixed(2));
      mod._cards.netBalance.set((net >= 0 ? '+' : '') + net.toFixed(3));
      mod._cards.collapsed.set(isCumulative() ? (sim.getCollapsedFraction() * 100).toFixed(0) + '%' : 'n/a');
      mod._updateStaticReadouts();
    },
  };

  return mod;
}
