// Module 4 — Labile vs. recalcitrant carbon, as a mechanistic TWO-POOL model
// with an explicit humification transfer flux (labile -> recalcitrant):
//
//   dL/dt = I − (k_L + h)·L          fresh input enters the labile pool
//   dR/dt = h·L − k_R·R              h·L is humified into recalcitrant C
//
// The effective loss rate k_eff(t) = (k_L·L + k_R·R) / (L + R) DECLINES over
// time as the slow recalcitrant pool fills — an emergent property of the
// dynamics, not an imposed function of time. This is why old-growth forests
// and deep peatlands store far more carbon than their current NPP predicts.

import { slider, metricCard } from '../components/controls.js';
import { createChart, buildLegend } from '../components/chart-panel.js';
import { COLORS, lerpHex, clamp01 } from '../colors.js';

export function create() {
  const state = { I: 0.15, kL: 0.18, kR: 0.005, h: 0.04 };

  // Two-pool equilibrium.
  const Lstar = () => state.I / (state.kL + state.h);
  const Rstar = () => (state.h * Lstar()) / state.kR;
  const totalCStar = () => Lstar() + Rstar();
  const fRstar = () => state.h / (state.kR + state.h);
  const nullCStar = () => state.I / state.kL;
  const nullStock = (t) => nullCStar() * (1 - Math.exp(-state.kL * t));

  // Deterministic mean-field integration to a horizon (for projection readout).
  const project = (tEnd) => {
    let L = 0, R = 0;
    const dt = 0.1;
    for (let t = 0; t < tEnd; t += dt) {
      const dL = (state.I - (state.kL + state.h) * L) * dt;
      const dR = (state.h * L - state.kR * R) * dt;
      L += dL; R += dR;
    }
    return { L, R, total: L + R };
  };

  const colorFn = (c, sim) => {
    const total = c[0] + c[1];
    if (total <= 1e-9) return COLORS.beige;
    const fR = c[1] / total;
    const hue = lerpHex(COLORS.belowground, COLORS.brownDeep, fR); // green -> deep brown
    return lerpHex(COLORS.beige, hue, clamp01(total / (sim.norm.totalCStar || 1)));
  };

  const stockOptions = (stockMax, stacked) => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { title: (it) => `t = ${parseFloat(it[0].label).toFixed(0)} yr` } },
      referenceLines: { lines: [] },
    },
    scales: {
      x: { type: 'linear', title: { display: true, text: 'time (years)' }, ticks: { maxTicksLimit: 8 } },
      y: {
        type: 'linear', min: 0, max: stockMax, stacked: !!stacked,
        title: { display: true, text: 'stock (kg m⁻²)' },
      },
    },
  });

  const mod = {
    id: 'recalcitrant',
    title: 'Recalcitrant C',
    chartLayout: 'stacked',
    equation:
      'dL/dt = I − (k_L + h)·L &nbsp;·&nbsp; dR/dt = h·L − k_R·R &nbsp;·&nbsp; ' +
      'k_eff = (k_L·L + k_R·R)/(L+R)',
    callout:
      'Old-growth forests and deep peatlands store far more carbon than their ' +
      'current NPP alone would predict: their effective loss rate has been ' +
      'declining for centuries as recalcitrant compounds accumulate.',
    state,

    simParams() {
      return {
        type: 'twopool',
        pools: [{ I: state.I, k: state.kL }, { I: 0, k: state.kR }],
        transfer: state.h,
        colorFn,
        norm: { totalCStar: totalCStar() },
      };
    },

    maxYears() {
      return Math.min(600, Math.max(200, 3 / state.kR));
    },

    disturbanceFraction() {
      return null;
    },

    mountControls(container, ctrl) {
      const update = () => mod.onParams(ctrl);
      const defs = [
        ['Input rate I', 'I', 0.05, 0.4, 0.005, 'kg m⁻² yr⁻¹', (v) => v.toFixed(3)],
        ['Labile loss k_L', 'kL', 0.1, 0.4, 0.005, 'yr⁻¹', (v) => v.toFixed(3)],
        ['Recalcitrant loss k_R', 'kR', 0.001, 0.02, 0.001, 'yr⁻¹', (v) => v.toFixed(3)],
        ['Humification rate h', 'h', 0.005, 0.1, 0.005, 'yr⁻¹ (L→R)', (v) => v.toFixed(3)],
      ];
      defs.forEach(([label, key, min, max, step, unit, format]) => {
        const s = slider({
          label, min, max, step, value: state[key], unit, format,
          onInput: (v) => { state[key] = v; update(); },
        });
        container.appendChild(s.root);
      });
      container.appendChild(Object.assign(document.createElement('p'), {
        className: 'hint-text',
        textContent: 'h sets the labile→recalcitrant transfer flux; the recalcitrant ' +
          'fraction and the centuries-long timescale emerge from k_R and h.',
      }));
    },

    mountReadouts(container) {
      mod._cards = {
        keff: metricCard('Current k_eff', 'yr⁻¹ (live)'),
        split: metricCard('Labile / recalc', '% of stock'),
        proj: metricCard('Stock at t=200', 'two-pool vs null'),
        fr: metricCard('Equilibrium f_R', 'recalcitrant share'),
      };
      Object.values(mod._cards).forEach((c) => container.appendChild(c.root));
    },

    mountCharts(container) {
      // Top panel: stock comparison (null vs two-pool total).
      const legA = document.createElement('div');
      legA.className = 'chart-legend';
      buildLegend(legA, [
        { label: 'Null model (constant k_L)', color: COLORS.stock, dash: true },
        { label: 'Two-pool total', color: COLORS.accent },
      ]);
      const wrapA = document.createElement('div');
      wrapA.className = 'chart-wrap chart-wrap-stacked';
      const cA = document.createElement('canvas');
      wrapA.appendChild(cA);

      // Bottom panel: stacked labile + recalcitrant composition.
      const legB = document.createElement('div');
      legB.className = 'chart-legend';
      buildLegend(legB, [
        { label: 'Labile L', color: COLORS.labile },
        { label: 'Recalcitrant R', color: COLORS.recalcitrant },
      ]);
      const wrapB = document.createElement('div');
      wrapB.className = 'chart-wrap chart-wrap-stacked';
      const cB = document.createElement('canvas');
      wrapB.appendChild(cB);

      container.appendChild(legA);
      container.appendChild(wrapA);
      container.appendChild(legB);
      container.appendChild(wrapB);

      const max = totalCStar() * 1.15;
      mod._chartTop = createChart(cA, {
        type: 'line',
        data: {
          datasets: [
            { label: 'Null', data: [], borderColor: COLORS.stock, borderDash: [6, 4], borderWidth: 2, pointRadius: 0 },
            { label: 'Two-pool', data: [], borderColor: COLORS.accent, borderWidth: 2.5, pointRadius: 0 },
          ],
        },
        options: stockOptions(max, false),
      });
      mod._chartBot = createChart(cB, {
        type: 'line',
        data: {
          datasets: [
            { label: 'Labile L', data: [], borderColor: COLORS.labile, backgroundColor: 'rgba(59,139,212,0.45)', fill: 'origin', borderWidth: 1.5, pointRadius: 0 },
            { label: 'Recalcitrant R', data: [], borderColor: COLORS.recalcitrant, backgroundColor: 'rgba(133,79,11,0.45)', fill: '-1', borderWidth: 1.5, pointRadius: 0 },
          ],
        },
        options: stockOptions(max, true),
      });
    },

    _applyAxes() {
      const max = totalCStar() * 1.15;
      mod._chartTop.options.scales.y.max = max;
      mod._chartBot.options.scales.y.max = max;
    },

    onParams(ctrl) {
      ctrl.refreshSimParams();
      mod._applyAxes();
      mod._chartTop.update('none');
      mod._chartBot.update('none');
      mod._cards.fr.set(`${(100 * fRstar()).toFixed(0)}%`);
      const p = project(200);
      mod._cards.proj.set(`${p.total.toFixed(2)} vs ${nullStock(200).toFixed(2)}`);
    },

    resetHistory() {
      [mod._chartTop, mod._chartBot].forEach((ch) => {
        ch.data.datasets.forEach((d) => (d.data = []));
        ch.update('none');
      });
    },

    tick(sim, dt) {
      const t = sim.t;
      const pools = sim.getMeanPoolStocks();
      const L = pools[0], R = pools[1];
      const total = L + R;

      mod._chartTop.data.datasets[0].data.push({ x: t, y: nullStock(t) });
      mod._chartTop.data.datasets[1].data.push({ x: t, y: total });
      mod._chartBot.data.datasets[0].data.push({ x: t, y: L });
      mod._chartBot.data.datasets[1].data.push({ x: t, y: R });
      mod._chartTop.update('none');
      mod._chartBot.update('none');

      const keff = total > 1e-9 ? sim.getMeanLossRate() / total : state.kL;
      mod._cards.keff.set(keff.toFixed(4));
      const fR = total > 0 ? 100 * R / total : 0;
      mod._cards.split.set(`${(100 - fR).toFixed(0)}% / ${fR.toFixed(0)}%`);
      mod._cards.fr.set(`${(100 * fRstar()).toFixed(0)}%`);
      const p = project(200);
      mod._cards.proj.set(`${p.total.toFixed(2)} vs ${nullStock(200).toFixed(2)}`);
    },
  };

  return mod;
}
