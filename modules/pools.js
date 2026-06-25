// Module 3 — Carbon pool disaggregation. Three independent pools, each a
// first-order model; the canvas colours each cell as a proportional mix of the
// pool colours weighted by each pool's share of that cell's stock.

import { slider, metricCard, accordion, checkbox } from '../components/controls.js';
import { createChart, buildLegend, dualAxisOptions } from '../components/chart-panel.js';
import { COLORS, hexToRgb, rgbToHex, lerpRgb, clamp01 } from '../colors.js';

export function create() {
  const POOL_DEFS = [
    { name: 'Aboveground biomass', color: COLORS.aboveground, dist: 0.8 },
    { name: 'Belowground biomass', color: COLORS.belowground, dist: 0.4 },
    { name: 'Soil / sediment C', color: COLORS.soil, dist: 0.05 },
  ];
  const state = {
    pools: [
      { I: 0.08, k: 0.15 },
      { I: 0.05, k: 0.06 },
      { I: 0.04, k: 0.01 },
    ],
    disturbOn: false,
  };
  const distFracs = POOL_DEFS.map((p) => p.dist);
  const poolRgb = POOL_DEFS.map((p) => hexToRgb(p.color));
  const beigeRgb = hexToRgb(COLORS.beige);

  const poolCStar = (i) => state.pools[i].I / state.pools[i].k;
  const totalCStar = () => state.pools.reduce((s, _, i) => s + poolCStar(i), 0);
  const totalInput = () => state.pools.reduce((s, p) => s + p.I, 0);

  // Proportional colour mix: blend pool colours by share, then desaturate
  // toward beige by overall stock saturation.
  const colorFn = (c, sim) => {
    const total = c[0] + c[1] + c[2];
    if (total <= 1e-9) return COLORS.beige;
    let r = 0, g = 0, b = 0;
    for (let p = 0; p < 3; p++) {
      const w = c[p] / total;
      r += w * poolRgb[p].r;
      g += w * poolRgb[p].g;
      b += w * poolRgb[p].b;
    }
    const sat = clamp01(total / (sim.norm.totalCStar || 1));
    return rgbToHex(lerpRgb(beigeRgb, { r, g, b }, sat));
  };

  const mod = {
    id: 'pools',
    title: 'Carbon pools',
    chartLayout: 'dual',
    equation: 'dCᵢ/dt = Iᵢ − kᵢ·Cᵢ &nbsp;·&nbsp; C_total = Σ Cᵢ',
    callout:
      'Disturbance hits fast pools hardest: aboveground biomass can lose most ' +
      'of its stock while slow soil carbon is barely touched. The total recovers ' +
      'only as fast as its slowest accumulating pool.',
    state,

    simParams() {
      return {
        type: 'multi',
        pools: state.pools.map((p) => ({ I: p.I, k: p.k })),
        colorFn,
        norm: { totalCStar: totalCStar() },
      };
    },

    maxYears() {
      const slowest = Math.max(...state.pools.map((_, i) => 3 / state.pools[i].k));
      return Math.min(600, Math.max(150, 2 * slowest));
    },

    disturbanceFraction() {
      return state.disturbOn ? distFracs : null;
    },

    mountControls(container, ctrl) {
      mod._ctrl = ctrl;
      const update = () => mod.onParams(ctrl);

      POOL_DEFS.forEach((def, i) => {
        const sI = slider({
          label: 'Input Iᵢ', min: 0.01, max: 0.2, step: 0.005, value: state.pools[i].I,
          unit: 'kg m⁻² yr⁻¹', format: (v) => v.toFixed(3),
          onInput: (v) => { state.pools[i].I = v; update(); },
        });
        const sK = slider({
          label: 'Loss kᵢ', min: 0.005, max: 0.3, step: 0.005, value: state.pools[i].k,
          unit: 'yr⁻¹', format: (v) => v.toFixed(3),
          onInput: (v) => { state.pools[i].k = v; update(); },
        });
        const body = document.createElement('div');
        body.appendChild(sI.root);
        body.appendChild(sK.root);
        const acc = accordion(def.name, body, i === 0);
        acc.querySelector('.acc-head').style.borderLeft = `4px solid ${def.color}`;
        container.appendChild(acc);
      });

      container.appendChild(checkbox({
        label: 'Enable differential pulse disturbance',
        checked: state.disturbOn,
        onChange: (v) => { state.disturbOn = v; },
      }));
      const btn = document.createElement('button');
      btn.className = 'action-btn';
      btn.textContent = 'Apply pulse to whole landscape';
      btn.addEventListener('click', () => {
        const all = Array.from({ length: ctrl.sim.n }, (_, i) => i);
        ctrl.sim.applyDisturbance(all, distFracs);
      });
      container.appendChild(btn);
      container.appendChild(Object.assign(document.createElement('p'), {
        className: 'hint-text',
        textContent: 'Aboveground −80%, belowground −40%, soil −5%. Click the grid to burn a region.',
      }));
    },

    mountReadouts(container) {
      mod._cards = {};
      POOL_DEFS.forEach((def, i) => {
        const card = metricCard(def.name.split(' ')[0], 'share · C*');
        card.root.style.borderTop = `3px solid ${def.color}`;
        mod._cards[i] = card;
        container.appendChild(card.root);
      });
      mod._cards.total = metricCard('Total stock', 'kg m⁻²');
      container.appendChild(mod._cards.total.root);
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
        { label: 'Aboveground', color: COLORS.aboveground },
        { label: 'Belowground', color: COLORS.belowground },
        { label: 'Soil', color: COLORS.soil },
        { label: 'Total (Σ)', color: COLORS.stock, dash: true },
        { label: 'Aggregate input / loss', color: COLORS.loss },
      ]);

      const poolDs = POOL_DEFS.map((def) => ({
        label: def.name, data: [], borderColor: def.color, yAxisID: 'yStock', borderWidth: 2, pointRadius: 0,
      }));
      mod._chart = createChart(canvas, {
        type: 'line',
        data: {
          datasets: [
            { label: 'Input', data: [], borderColor: COLORS.input, yAxisID: 'yRate', borderWidth: 1.5, pointRadius: 0 },
            { label: 'Loss', data: [], borderColor: COLORS.loss, yAxisID: 'yRate', borderWidth: 1.5, pointRadius: 0 },
            ...poolDs,
            { label: 'Total', data: [], borderColor: COLORS.stock, yAxisID: 'yStock', borderWidth: 2.5, borderDash: [6, 4], pointRadius: 0 },
          ],
        },
        options: dualAxisOptions({ rateMax: totalInput() * 5.5, stockMax: totalCStar() * 1.28 }),
      });
      mod._applyAxes();
    },

    _applyAxes() {
      const ch = mod._chart;
      ch.options.scales.yRate.max = totalInput() * 5.5;
      ch.options.scales.yStock.max = totalCStar() * 1.28;
      ch.options.plugins.referenceLines.lines = [
        { scaleID: 'yStock', value: totalCStar(), color: '#888', label: `C* = ${totalCStar().toFixed(2)}` },
      ];
    },

    onParams(ctrl) {
      ctrl.refreshSimParams();
      mod._applyAxes();
      mod._chart.update('none');
    },

    resetHistory() {
      mod._chart.data.datasets.forEach((d) => (d.data = []));
      mod._chart.update('none');
    },

    tick(sim, dt) {
      const t = sim.t;
      const pools = sim.getMeanPoolStocks();
      const total = pools.reduce((s, v) => s + v, 0);
      const input = sim.getMeanInputRate();
      const loss = sim.getMeanLossRate();
      const ds = mod._chart.data.datasets;
      ds[0].data.push({ x: t, y: input });
      ds[1].data.push({ x: t, y: loss });
      for (let i = 0; i < 3; i++) ds[2 + i].data.push({ x: t, y: pools[i] });
      ds[5].data.push({ x: t, y: total });
      mod._chart.update('none');

      for (let i = 0; i < 3; i++) {
        const share = total > 0 ? (100 * pools[i] / total) : 0;
        mod._cards[i].set(`${share.toFixed(0)}% · ${poolCStar(i).toFixed(2)}`);
      }
      mod._cards.total.set(total.toFixed(2));
    },
  };

  return mod;
}
