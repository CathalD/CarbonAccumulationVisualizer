// Small DOM helpers for building parameter controls. No framework.

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== null && v !== undefined) {
      node.setAttribute(k, v);
    }
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

// A labelled range slider with a live value read-out.
// opts: { label, min, max, step, value, unit, format, onInput }
export function slider(opts) {
  const fmt = opts.format || ((v) => v);
  const valSpan = el('span', { class: 'ctrl-val' });
  const input = el('input', {
    type: 'range',
    min: opts.min,
    max: opts.max,
    step: opts.step,
    value: opts.value,
  });
  const render = () => {
    valSpan.textContent = `${fmt(parseFloat(input.value))}${opts.unit ? ' ' + opts.unit : ''}`;
  };
  input.addEventListener('input', () => {
    render();
    opts.onInput && opts.onInput(parseFloat(input.value));
  });
  render();
  const root = el('div', { class: 'ctrl' }, [
    el('div', { class: 'ctrl-head' }, [el('label', { text: opts.label }), valSpan]),
    input,
  ]);
  return { root, input, render, get: () => parseFloat(input.value) };
}

// A segmented toggle: opts { label, options:[{value,label}], value, onChange }
export function segmented(opts) {
  const buttons = [];
  const wrap = el('div', { class: 'segmented' });
  opts.options.forEach((o) => {
    const b = el('button', {
      class: 'seg-btn' + (o.value === opts.value ? ' active' : ''),
      type: 'button',
      text: o.label,
    });
    b.addEventListener('click', () => {
      buttons.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      opts.onChange && opts.onChange(o.value);
    });
    buttons.push(b);
    wrap.appendChild(b);
  });
  return el('div', { class: 'ctrl' }, [
    el('div', { class: 'ctrl-head' }, [el('label', { text: opts.label })]),
    wrap,
  ]);
}

export function checkbox(opts) {
  const input = el('input', { type: 'checkbox' });
  if (opts.checked) input.checked = true;
  input.addEventListener('change', () => opts.onChange && opts.onChange(input.checked));
  return el('label', { class: 'ctrl-check' }, [input, el('span', { text: opts.label })]);
}

// Collapsible accordion section.
export function accordion(title, contentEl, open = false) {
  const body = el('div', { class: 'acc-body' }, [contentEl]);
  const head = el('button', { class: 'acc-head', type: 'button' }, [
    el('span', { class: 'acc-caret', text: open ? '▾' : '▸' }),
    el('span', { text: title }),
  ]);
  if (!open) body.style.display = 'none';
  head.addEventListener('click', () => {
    const showing = body.style.display !== 'none';
    body.style.display = showing ? 'none' : '';
    head.querySelector('.acc-caret').textContent = showing ? '▸' : '▾';
  });
  return el('div', { class: 'accordion' }, [head, body]);
}

// A metric read-out card. Returns { root, set(value) }.
export function metricCard(label, hint) {
  const value = el('div', { class: 'metric-val', text: '—' });
  const root = el('div', { class: 'metric-card' }, [
    el('div', { class: 'metric-label', text: label }),
    value,
    hint ? el('div', { class: 'metric-hint', text: hint }) : null,
  ]);
  return { root, set: (v) => (value.textContent = v) };
}
