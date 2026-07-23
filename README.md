# Ecosystem Carbon Accumulation Tool

An interactive, browser-based educational tool for exploring how ecosystems
accumulate carbon, respond to disturbance, partition stock among pools, and
stabilise carbon over centuries. No build step, no framework — vanilla
HTML/CSS/JS plus [Chart.js](https://www.chartjs.org/) (loaded from a CDN).

## Scientific basis

The core is a first-order carbon balance:

```
dC/dt = I − k·C
```

- **I** — carbon input rate (kg m⁻² yr⁻¹): NPP allocation to stocks plus
  allochthonous inputs. Constant in the null model.
- **k** — loss coefficient (yr⁻¹): integrates heterotrophic decomposition and
  lateral dissolved/particulate export (DOC, DIC, POC, PIC).
- **C** — total ecosystem carbon stock (kg m⁻²).
- **C\*** — equilibrium stock = I / k, reached when gains equal losses.

From C(0) = 0 the analytical trajectory is `C(t) = C*(1 − e^{−kt})`, with 95% of
equilibrium reached at `t = 3/k`. Modules with a time-varying loss rate are
integrated numerically (explicit Euler, sub-stepped to ≤ 0.1 yr).

Each module also runs a 40×40 grid of independent ecosystem patches (with ±15%
heterogeneity in k); the chart plots the spatial mean as the simulation advances.

### Modules

1. **Null model** — the bare `I − kC` balance: input, loss, stock, and C*.
2. **Disturbances** — pulse (stock removed at events), press (k raised after an
   onset, lowering C*), compound, and a **cumulative** regime that adds
   living-community input dieback, slow recovery, and an optional **tipping
   point** (a one-way collapse latch) — the regime that can flip the ecosystem
   into a net carbon **source** and drain its stored carbon. A **net-balance**
   line (input − loss) makes sink-vs-source explicit, faint **"each stressor
   alone"** ghost curves show that pulse + press interact (each survivable, both
   together not), and one-click **scenario presets** set it all up. Plus a live
   carbon-debt integral and a resilience read-out (interval vs recovery time).
3. **Carbon pools** — three independent pools (aboveground, belowground, soil)
   summed to a total; the grid colours each cell as a proportional mix of the
   pool colours weighted by each pool's share of stock. Optional differential
   pulse disturbance (aboveground −80%, belowground −40%, soil −5%).
4. **Recalcitrant C** — a mechanistic **two-pool** model with an explicit
   humification transfer flux:

   ```
   dL/dt = I − (k_L + h)·L
   dR/dt = h·L − k_R·R
   ```

   The effective loss rate `k_eff = (k_L·L + k_R·R)/(L + R)` declines as the
   slow recalcitrant pool fills — an emergent property of the dynamics, not an
   imposed function of time. This is why old-growth forests and deep peatlands
   store far more carbon than their current NPP alone would predict.

## Running locally

Open `index.html` in any modern browser. Because the app uses ES modules, some
browsers block `file://` module loads — if so, serve the folder:

```bash
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Deploying to GitHub Pages

All paths are relative and a `.nojekyll` file is included, so the folder hosts
directly. Push to a repo, then in **Settings → Pages** select the branch and
root (`/`). The app will be available at
`https://<user>.github.io/<repo>/`.

## Licence

MIT.
