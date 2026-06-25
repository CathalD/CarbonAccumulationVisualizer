// Module 1 — Null model: dC/dt = I - kC, C* = I/k, C(t) = C*(1 - e^{-kt}).
//
// Module contract (shared by all modules, consumed by the controller):
//   id, title, equation, callout, chartLayout
//   state                      mutable parameter object
//   simParams()                -> SpatialSim params
//   maxYears()                 -> auto-pause horizon
//   disturbanceFraction()      -> fraction(s) for canvas-click, or null
//   mountControls(el, ctrl)
//   mountReadouts(el)
//   mountCharts(el)
//   onParams(ctrl)             recompute derived quantities after a slider move
//   resetHistory()             clear chart series
//   tick(sim, dt, ctrl)        record a sample + refresh charts/readouts

import { slider } from '../components/controls.js';
import { metricCard } from '../components/controls.js';
import { createChart, buildLegend, dualAxisOptions } from '../components/chart-panel.js';
import { COLORS, lerpHex, clamp01 } from '../colors.js';

export function create() {
  const state = { I: 0.15, k: 0.05 };

  const cStar = () => state.I / state.k;
  const t95 = () => 3 / state.k;

  const colorFn = (c, sim) =>
    lerpHex(COLORS.beige, COLORS.forest, clamp01(c[0] / (sim.norm.cStar || 1)));

  const mod = {
    id: 'null',
    title: 'Null model',
    chartLayout: 'dual',
    equation:
      'dC/dt = I − k·C &nbsp;·&nbsp; C* = I/k &nbsp;·&nbsp; C(t) = C*(1 − e<sup>−kt</sup>)',
    callout:
      'At equilibrium, input = loss. The ecosystem is not “static” — it is ' +
      'processing the same carbon flux, just not accumulating net stock.',
    state,

    simParams() {
      return {
        type: 'single',
        pools: [{ I: state.I, k: state.k }],
        colorFn,
        norm: { cStar: cStar() },
      };
    },

    maxYears() {
      return Math.min(600, Math.max(100, 5 * t95()));
    },

    disturbanceFraction() {
      return null;
    },

    mountControls(container, ctrl) {
      const update = () => mod.onParams(ctrl);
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
      container.appendChild(sI.root);
      container.appendChild(sK.root);
    },

    mountReadouts(container) {
      mod._cards = {
        cStar: metricCard('C* equilibrium', 'kg m⁻²'),
        t95: metricCard('Time to 95% C*', 'years'),
        stock: metricCard('Current mean stock', 'kg m⁻²'),
        flux: metricCard('Current net flux', 'kg m⁻² yr⁻¹'),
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
        { label: 'C* equilibrium', color: COLORS.accent, dash: true },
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
        options: dualAxisOptions({ rateMax: state.I * 5.5, stockMax: cStar() * 1.28 }),
      });
      mod._applyAxes();
    },

    _applyAxes() {
      const ch = mod._chart;
      ch.options.scales.yRate.max = state.I * 5.5;
      ch.options.scales.yStock.max = cStar() * 1.28;
      ch.options.plugins.referenceLines.lines = [
        { scaleID: 'yStock', value: cStar(), color: COLORS.accent, label: `C* = ${cStar().toFixed(2)}` },
      ];
    },

    onParams(ctrl) {
      ctrl.refreshSimParams();
      mod._applyAxes();
      mod._chart.update('none');
      mod._cards.cStar.set(cStar().toFixed(2));
      mod._cards.t95.set(t95().toFixed(0));
    },

    resetHistory() {
      mod._chart.data.datasets.forEach((d) => (d.data = []));
      mod._chart.update('none');
    },

    tick(sim, dt, ctrl) {
      const t = sim.t;
      const input = sim.getMeanInputRate();
      const loss = sim.getMeanLossRate();
      const stock = sim.getMeanStock();
      const ds = mod._chart.data.datasets;
      ds[0].data.push({ x: t, y: input });
      ds[1].data.push({ x: t, y: loss });
      ds[2].data.push({ x: t, y: stock });
      mod._chart.update('none');
      mod._cards.cStar.set(cStar().toFixed(2));
      mod._cards.t95.set(t95().toFixed(0));
      mod._cards.stock.set(stock.toFixed(2));
      mod._cards.flux.set((input - loss).toFixed(3));
    },
  };

  return mod;
}
