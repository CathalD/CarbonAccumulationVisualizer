// Module 2 — Disturbance regimes (single pool with disturbance overlays).
//   Pulse    : stock removed at events (auto interval and/or canvas clicks)
//   Press    : k permanently raised after onset -> lower new C*
//   Compound : press running + pulses landing on the stressed system

import { slider, segmented, metricCard } from '../components/controls.js';
import { createChart, buildLegend, dualAxisOptions } from '../components/chart-panel.js';
import { COLORS, lerpHex, clamp01 } from '../colors.js';

export function create() {
  const state = {
    I: 0.15, k: 0.05,
    type: 'pulse',
    pulseMag: 50,      // % stock removed
    pulseInterval: 40, // years
    pressIntensity: 80, // % increase in k
    pressOnset: 50,     // year press begins
  };

  const baseCStar = () => state.I / state.k;
  const pressFrac = () => state.pressIntensity / 100;
  const newCStar = () => state.I / (state.k * (1 + pressFrac()));
  const pulseFrac = () => state.pulseMag / 100;
  const usesPulse = () => state.type === 'pulse' || state.type === 'compound';
  const usesPress = () => state.type === 'press' || state.type === 'compound';

  const colorFn = (c, sim) =>
    lerpHex(COLORS.beige, COLORS.forest, clamp01(c[0] / (sim.norm.cStar || 1)));

  const mod = {
    id: 'disturbance',
    title: 'Disturbances',
    chartLayout: 'dual',
    equation:
      'Pulse: C → (1−f)·C &nbsp;·&nbsp; Press: k → k(1+p) ⇒ C*′ = I / [k(1+p)]',
    callout:
      'An ecosystem is “resilient” when its recovery time is shorter than its ' +
      'disturbance interval. When disturbances outpace recovery, carbon debt compounds.',
    state,

    simParams() {
      return {
        type: 'single',
        pools: [{ I: state.I, k: state.k }],
        colorFn,
        norm: { cStar: baseCStar() },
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
      const update = () => mod.onParams(ctrl);

      container.appendChild(segmented({
        label: 'Disturbance type',
        value: state.type,
        options: [
          { value: 'pulse', label: 'Pulse' },
          { value: 'press', label: 'Press' },
          { value: 'compound', label: 'Compound' },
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

      [sI.root, sK.root, sMag.root, sInt.root, sPI.root, sPO.root].forEach((r) =>
        container.appendChild(r));
      mod._rows = {
        pulseMag: sMag.root, pulseInterval: sInt.root,
        pressIntensity: sPI.root, pressOnset: sPO.root,
      };
      container.appendChild(
        Object.assign(document.createElement('p'), {
          className: 'hint-text',
          textContent: 'Tip: click or drag on the grid to burn a region manually.',
        }));
      mod._updateVisibility();
    },

    _updateVisibility() {
      if (!mod._rows) return;
      const show = (el, on) => (el.style.display = on ? '' : 'none');
      show(mod._rows.pulseMag, usesPulse());
      show(mod._rows.pulseInterval, usesPulse());
      show(mod._rows.pressIntensity, usesPress());
      show(mod._rows.pressOnset, usesPress());
    },

    mountReadouts(container) {
      mod._cards = {
        recovery: metricCard('Recovery to 95%', 'years (analytical)'),
        debt: metricCard('Carbon debt', 'kg m⁻²·yr'),
        newCStar: metricCard('New C* (press)', 'kg m⁻²'),
        stock: metricCard('Current mean stock', 'kg m⁻²'),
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
        { label: 'Total stock C', color: COLORS.stock },
        { label: 'Baseline C*', color: '#888', dash: true },
        { label: 'New C* (press)', color: COLORS.accent, dash: true },
      ]);

      mod._chart = createChart(canvas, {
        type: 'line',
        data: {
          datasets: [
            { label: 'Input I', data: [], borderColor: COLORS.input, yAxisID: 'yRate', borderWidth: 2, pointRadius: 0 },
            { label: 'Loss k·C', data: [], borderColor: COLORS.loss, yAxisID: 'yRate', borderWidth: 2, pointRadius: 0 },
            { label: 'Total stock C', data: [], borderColor: COLORS.stock, yAxisID: 'yStock', borderWidth: 2.5, pointRadius: 0 },
          ],
        },
        options: dualAxisOptions({ rateMax: state.I * 5.5, stockMax: baseCStar() * 1.28 }),
      });
      mod._applyAxes();
    },

    _applyAxes() {
      const ch = mod._chart;
      ch.options.scales.yRate.max = state.I * 5.5;
      ch.options.scales.yStock.max = baseCStar() * 1.28;
      const lines = [
        { scaleID: 'yStock', value: baseCStar(), color: '#888', label: `C* = ${baseCStar().toFixed(2)}` },
      ];
      if (usesPress()) {
        lines.push({ scaleID: 'yStock', value: newCStar(), color: COLORS.accent, label: `C*′ = ${newCStar().toFixed(2)}` });
      }
      ch.options.plugins.referenceLines.lines = lines;
    },

    onParams(ctrl) {
      ctrl.refreshSimParams();
      mod._applyAxes();
      mod._chart.update('none');
      mod._updateStaticReadouts();
    },

    _updateStaticReadouts() {
      // Recovery to 95% of a pre-pulse equilibrium: t = ln(20f) / k.
      const f = pulseFrac();
      const tRec = f > 0.05 ? Math.log(20 * f) / state.k : 0;
      mod._cards.recovery.set(usesPulse() ? tRec.toFixed(0) : 'n/a');
      mod._cards.newCStar.set(usesPress() ? newCStar().toFixed(2) : 'n/a');
    },

    resetHistory() {
      mod._chart.data.datasets.forEach((d) => (d.data = []));
      mod._chart.update('none');
      mod._debt = 0;
      mod._nextPulse = state.pulseInterval;
    },

    tick(sim, dt, ctrl) {
      // Press stressor: raise k once onset is reached.
      sim.pressFactor = usesPress() && sim.t >= state.pressOnset ? 1 + pressFrac() : 1;

      // Auto pulse events across the whole landscape.
      if (usesPulse() && state.pulseInterval > 0) {
        if (mod._nextPulse == null) mod._nextPulse = state.pulseInterval;
        const all = Array.from({ length: sim.n }, (_, i) => i);
        while (sim.t >= mod._nextPulse) {
          sim.applyDisturbance(all, pulseFrac());
          mod._nextPulse += state.pulseInterval;
        }
      }

      const t = sim.t;
      const input = sim.getMeanInputRate();
      const loss = sim.getMeanLossRate();
      const stock = sim.getMeanStock();

      // Carbon debt = integral of (undisturbed reference − actual stock).
      const ref = baseCStar() * (1 - Math.exp(-state.k * t));
      mod._debt = (mod._debt || 0) + Math.max(0, ref - stock) * dt;

      const ds = mod._chart.data.datasets;
      ds[0].data.push({ x: t, y: input });
      ds[1].data.push({ x: t, y: loss });
      ds[2].data.push({ x: t, y: stock });
      mod._chart.update('none');

      mod._cards.debt.set(mod._debt.toFixed(2));
      mod._cards.stock.set(stock.toFixed(2));
      mod._updateStaticReadouts();
    },
  };

  return mod;
}
