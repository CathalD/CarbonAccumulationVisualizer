// Shared colour palette + interpolation helpers used by the canvas and charts.

export const COLORS = {
  input: '#2d8a4e',        // green  — carbon input rate
  loss: '#c0392b',         // red    — loss rate
  stock: '#1a1a2e',        // near-black — total stock
  accent: '#7F77DD',       // purple — new equilibrium / recalcitrant
  aboveground: '#3B8BD4',  // blue
  belowground: '#2d8a4e',  // green
  soil: '#854F0B',         // amber
  beige: '#f5f0e8',        // C = 0 canvas colour
  forest: '#1a4a2e',       // C = C* canvas colour (green ramp)
  brownDeep: '#4a3420',    // recalcitrant-dominated canvas colour
  labile: '#3B8BD4',       // blue  — labile fraction
  recalcitrant: '#854F0B', // amber — recalcitrant fraction
};

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return {
    r: parseInt(h.substring(0, 2), 16),
    g: parseInt(h.substring(2, 4), 16),
    b: parseInt(h.substring(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

// Linear interpolation between two {r,g,b} colours.
export function lerpRgb(a, b, t) {
  t = clamp01(t);
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

// Linear interpolation between two hex colours -> hex string.
export function lerpHex(aHex, bHex, t) {
  return rgbToHex(lerpRgb(hexToRgb(aHex), hexToRgb(bHex), t));
}
