// Small SVG charts. Colors are matplotlib's default cycle at 0.6 opacity.

import { esc, fmt } from './util.js';

export const COLORS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];
const ALPHA = 0.6;

function niceStep(range, count) {
  const raw = range / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

function axis(min, max, count = 4) {
  if (min === max) { max = min + 1; }
  const st = niceStep(max - min, count);
  const lo = Math.floor(min / st) * st, hi = Math.ceil(max / st) * st;
  const ticks = [];
  for (let v = lo; v <= hi + st / 2; v += st) ticks.push(Math.round(v * 1000) / 1000);
  return { lo, hi, ticks };
}

const W = 640, H = 240, L = 46, R = 8, T = 10, B = 26;

function frame(labels, ax, every) {
  const y = (v) => T + (H - T - B) * (1 - (v - ax.lo) / (ax.hi - ax.lo || 1));
  let g = '';
  for (const t of ax.ticks) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid${t === 0 ? ' zero' : ''}"/><text x="${L - 4}" y="${y(t) + 4}" class="yl">${fmt(t, { dec: 0 })}</text>`;
  const bw = (W - L - R) / labels.length;
  labels.forEach((lab, i) => {
    if (i % every === 0) g += `<text x="${L + bw * (i + 0.5)}" y="${H - 8}" class="xl">${esc(lab)}</text>`;
  });
  return { g, y, bw };
}

export function legend(series) {
  return `<div class="legend">${series.map((s, i) => `<span><i style="background:${s.color || COLORS[i % 10]};opacity:${ALPHA}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

// Two stacks per month: 'in' (left) and 'out' (right). series: [{ name, values, stack, color }]
export function flowBars(labels, series) {
  let max = 0, min = 0;
  labels.forEach((_, i) => {
    for (const st of ['in', 'out']) {
      const v = series.filter((s) => s.stack === st).reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0);
      max = Math.max(max, v);
    }
    for (const s of series) min = Math.min(min, s.values[i] || 0);
  });
  const ax = axis(min, max);
  const every = labels.length > 14 ? 3 : labels.length > 8 ? 2 : 1;
  const f = frame(labels, ax, every);
  let bars = '';
  labels.forEach((_, i) => {
    ['in', 'out'].forEach((st, k) => {
      let acc = 0;
      series.forEach((s, si) => {
        if (s.stack !== st) return;
        const v = Math.max(0, s.values[i] || 0);
        if (!v) return;
        const x = L + f.bw * i + f.bw * (0.12 + k * 0.4);
        const y1 = f.y(acc + v), y0 = f.y(acc);
        bars += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${(f.bw * 0.36).toFixed(1)}" height="${Math.max(0.5, y0 - y1).toFixed(1)}" fill="${s.color || COLORS[si % 10]}" fill-opacity="${ALPHA}"><title>${esc(labels[i])} ${esc(s.name)} ${fmt(v)}만</title></rect>`;
        acc += v;
      });
    });
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${f.g}${bars}</svg>${legend(series)}`;
}

// series: [{ name, values (null = gap), color, dash }]
export function lines(labels, series, { min0 = true, every: ev, dots = true } = {}) {
  const all = series.flatMap((s) => s.values.filter((v) => v != null));
  const ax = axis(min0 ? Math.min(0, ...all) : Math.min(...all), Math.max(...all, 1));
  const every = ev || (labels.length > 14 ? 3 : labels.length > 8 ? 2 : 1);
  const f = frame(labels, ax, every);
  let p = '';
  series.forEach((s, si) => {
    const c = s.color || COLORS[si % 10];
    let d = '';
    s.values.forEach((v, i) => {
      if (v == null) return;
      d += `${d ? 'L' : 'M'}${(L + f.bw * (i + 0.5)).toFixed(1)},${f.y(v).toFixed(1)}`;
    });
    p += `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${ALPHA + 0.2}" stroke-width="2.2"${s.dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    if (dots) s.values.forEach((v, i) => {
      if (v == null) return;
      p += `<circle cx="${(L + f.bw * (i + 0.5)).toFixed(1)}" cy="${f.y(v).toFixed(1)}" r="2.4" fill="${c}" fill-opacity="${ALPHA}"><title>${esc(labels[i])} ${esc(s.name)} ${fmt(v)}만</title></circle>`;
    });
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${f.g}${p}</svg>${legend(series)}`;
}

// Heat table: rows [{ label, vals }], cols labels. Cell shade by value relative to the row's max.
export function heat(cols, rows, { total = true } = {}) {
  let h = '<div class="tw"><table class="heat"><thead><tr><th></th>' + cols.map((c) => `<th>${esc(c)}</th>`).join('') + (total ? '<th>평균</th>' : '') + '</tr></thead><tbody>';
  for (const r of rows) {
    const mx = Math.max(...r.vals, 1);
    const avg = r.vals.reduce((a, b) => a + b, 0) / (r.vals.length || 1);
    h += `<tr><th>${esc(r.label)}</th>` + r.vals.map((v) => {
      const a = v > 0 ? (0.08 + 0.55 * (v / mx)).toFixed(2) : 0;
      return `<td class="n" style="background:rgba(31,119,180,${a})">${v ? fmt(v, { dec: 0 }) : ''}</td>`;
    }).join('') + (total ? `<td class="n b">${fmt(avg, { dec: 0 })}</td>` : '') + '</tr>';
  }
  return h + '</tbody></table></div>';
}

export function meter(value, target) {
  const p = Math.max(0, Math.min(100, (100 * value) / (target || 1)));
  return `<div class="meter"><div style="width:${p.toFixed(1)}%"></div></div>`;
}

// One bar per month from zero: up (green) when money is left, down (red) when short.
export function netBars(labels, values, { name = '남는 돈' } = {}) {
  const ax = axis(Math.min(0, ...values), Math.max(0, ...values, 1));
  const every = labels.length > 14 ? 3 : labels.length > 8 ? 2 : 1;
  const f = frame(labels, ax, every);
  let bars = '';
  values.forEach((v, i) => {
    if (!v) return;
    const y1 = f.y(Math.max(0, v)), y0 = f.y(Math.min(0, v));
    const c = v >= 0 ? COLORS[2] : COLORS[3];
    bars += `<rect x="${(L + f.bw * (i + 0.18)).toFixed(1)}" y="${y1.toFixed(1)}" width="${(f.bw * 0.64).toFixed(1)}" height="${Math.max(0.5, y0 - y1).toFixed(1)}" fill="${c}" fill-opacity="${ALPHA}"><title>${esc(labels[i])} ${esc(name)} ${fmt(v, { sign: true })}만</title></rect>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">${f.g}${bars}</svg>${legend([{ name: `${name} (남음)`, color: COLORS[2] }, { name: `${name} (모자람)`, color: COLORS[3] }])}`;
}
