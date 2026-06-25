// Chart.js helpers: custom plugins (reference lines + crosshair), chart
// creation, and a custom HTML legend builder. Chart is loaded as a UMD global.

let registered = false;

// Draws dashed horizontal reference lines (e.g. C*) on a named scale.
// Reads from chart.options.plugins.referenceLines.lines:
//   [{ scaleID, value, color, label, dash }]
const referenceLinePlugin = {
  id: 'referenceLines',
  afterDatasetsDraw(chart, _args, opts) {
    const lines = (opts && opts.lines) || [];
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    lines.forEach((line) => {
      const scale = chart.scales[line.scaleID];
      if (!scale) return;
      const y = scale.getPixelForValue(line.value);
      if (y < chartArea.top || y > chartArea.bottom) return;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash(line.dash || [6, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = line.color || '#888';
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      if (line.label) {
        ctx.setLineDash([]);
        ctx.fillStyle = line.color || '#888';
        ctx.font = '11px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(line.label, chartArea.right - 4, y - 2);
      }
      ctx.restore();
    });
  },
};

// Vertical crosshair following the active tooltip point.
const crosshairPlugin = {
  id: 'crosshair',
  afterDraw(chart) {
    const active = chart.tooltip && chart.tooltip.getActiveElements
      ? chart.tooltip.getActiveElements()
      : [];
    if (!active.length) return;
    const { ctx, chartArea } = chart;
    const x = active[0].element.x;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(26,26,46,0.4)';
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

function ensurePlugins() {
  if (registered) return;
  // eslint-disable-next-line no-undef
  Chart.register(referenceLinePlugin, crosshairPlugin);
  registered = true;
}

export function createChart(canvas, config) {
  ensurePlugins();
  // eslint-disable-next-line no-undef
  return new Chart(canvas.getContext('2d'), config);
}

// Build a custom HTML legend. items: [{ label, color, dash }]
export function buildLegend(container, items) {
  container.innerHTML = '';
  items.forEach((it) => {
    const swatch = document.createElement('span');
    swatch.className = 'legend-swatch';
    swatch.style.background = it.dash ? 'transparent' : it.color;
    if (it.dash) {
      swatch.style.borderTop = `2px dashed ${it.color}`;
      swatch.style.height = '0';
    }
    const lbl = document.createElement('span');
    lbl.textContent = it.label;
    const item = document.createElement('span');
    item.className = 'legend-item';
    item.appendChild(swatch);
    item.appendChild(lbl);
    container.appendChild(item);
  });
}

// Shared options factory for the dual-axis (flux + stock) charts.
// The two axes are scaled so flux lines sit low and the stock line sits high,
// keeping them visually separated (an intentional presentation choice).
export function dualAxisOptions({ rateMax, stockMax }) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => `t = ${parseFloat(items[0].label).toFixed(1)} yr`,
        },
      },
      referenceLines: { lines: [] },
    },
    scales: {
      x: {
        type: 'linear',
        title: { display: true, text: 'time (years)' },
        ticks: { maxTicksLimit: 8 },
      },
      yRate: {
        type: 'linear',
        position: 'left',
        min: 0,
        max: rateMax,
        title: { display: true, text: 'flux (kg m⁻² yr⁻¹)' },
        grid: { drawOnChartArea: false },
      },
      yStock: {
        type: 'linear',
        position: 'right',
        min: 0,
        max: stockMax,
        title: { display: true, text: 'stock (kg m⁻²)' },
      },
    },
  };
}
