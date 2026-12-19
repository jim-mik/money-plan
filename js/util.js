// Small shared helpers: money formatting (amounts are kept in 만원), months, HTML escaping.

export const WON_PER_MAN = 10000;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 만원 -> "1,234" (one decimal below 100 when it matters, e.g. 28.7).
export function fmt(man, { sign = false, dec } = {}) {
  if (man == null || Number.isNaN(man)) return '-';
  const a = Math.abs(man);
  const d = dec ?? (a < 100 && Math.round(a * 10) % 10 !== 0 ? 1 : 0);
  const s = a.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const neg = man < 0 && Number(s.replace(/,/g, '')) !== 0;
  return (neg ? '-' : sign && man > 0 ? '+' : '') + s;
}

// 만원 -> "1,234만" / "4.2억"
export function money(man, opts = {}) {
  if (man == null || Number.isNaN(man)) return '-';
  if (Math.abs(man) >= 10000 && !opts.full) {
    const eok = man / 10000;
    return (opts.sign && man > 0 ? '+' : '') + eok.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '억';
  }
  return fmt(man, opts) + '만';
}

export const won2man = (w) => w / WON_PER_MAN;

export function round1(x) { return Math.round(x * 10) / 10; }

// --- months as 'YYYY-MM' strings
export function ymOf(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
export function todayStr(date = new Date()) {
  return `${ymOf(date)}-${String(date.getDate()).padStart(2, '0')}`;
}
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
export function monthDiff(a, b) { // b - a in months
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
export function monthNo(ym) { return Number(ym.slice(5, 7)); }
export function monthLabel(ym, short = false) {
  const [y, m] = ym.split('-').map(Number);
  return short ? `${String(y).slice(2)}.${m}` : `${y}년 ${m}월`;
}
export function monthRange(from, n) {
  return Array.from({ length: n }, (_, i) => addMonths(from, i));
}

export function uid(prefix = 'x') {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

export function sum(arr, f = (x) => x) { return arr.reduce((a, x) => a + (f(x) || 0), 0); }

export function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return 0;
  const k = Math.floor(a.length / 2);
  return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2;
}

export function groupBy(arr, keyf) {
  const m = new Map();
  for (const x of arr) {
    const k = keyf(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

export function toast(msg, ms = 2600) {
  if (typeof document === 'undefined') return;
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._h);
  toast._h = setTimeout(() => t.classList.remove('show'), ms);
}

// A small bottom sheet with one button per option; resolves to the chosen value, or null when closed.
export function choose(title, options) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet"><div class="sheet-t">${esc(title)}</div>${options.map(([v, l], i) => `<button class="btn" data-i="${i}">${esc(l)}</button>`).join('')}<button class="btn ghost" data-i="-1">닫기</button></div>`;
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) done(Number(b.dataset.i) >= 0 ? options[Number(b.dataset.i)][0] : null);
      else if (e.target === wrap) done(null);
    });
    document.body.appendChild(wrap);
  });
}

// Korean particle after a word: josa('성과급', '이', '가') -> '성과급이', josa('보너스', '이', '가') -> '보너스가'.
export function josa(word, withFinal, withoutFinal) {
  const w = String(word || '');
  const c = w.charCodeAt(w.length - 1);
  const hasFinal = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false;
  return w + (hasFinal ? withFinal : withoutFinal);
}
