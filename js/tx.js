// Transactions: sort each row into a plan group (income, loan, fixed, living, saving, transfer, ignore)
// with a label, then add them up by month. Rules from the plan come first, then the defaults below.

import { won2man, groupBy, median } from './util.js';

export const GROUP_NAMES = {
  income: '수입', loan: '대출 상환', fixed: '고정지출', living: '생활비', saving: '저축', transfer: '내 계좌 이동', ignore: '계산 제외',
};

// Generic defaults that hold for any Banksalad export. Personal rules (loan account numbers, names) live in
// the plan file on the phone, never in this code.
export const DEFAULT_RULES = [
  { type: '수입', c1: '급여', group: 'income', label: '급여' },
  { type: '수입', group: 'income' },
  { type: '지출', c2: '이자/대출', group: 'loan', label: '대출 상환' },
  { type: '지출', c2: '증권/투자', group: 'transfer', label: '증권, 투자 이체' },
  { type: '지출', c2: '보험', group: 'fixed', label: '보험료' },
  { c1: '카드대금', group: 'transfer', label: '카드대금' },
  { c1: '내계좌이체', group: 'transfer', label: '내 계좌 이동' },
  { match: '관리비', group: 'fixed', label: '관리비' },
  { c2: '관리비', group: 'fixed', label: '관리비' },
  { match: '보험', type: '지출|이체', group: 'fixed', label: '보험료' },
  { c1: '주거/통신', group: 'fixed', label: '통신, 공과금' },
  { c2: '세금/과태료', group: 'fixed', label: '세금' },
  { type: '이체', group: 'transfer' },
  { type: '지출', group: 'living' },
];

function hit(pattern, value) {
  if (!pattern) return true;
  try { return new RegExp(pattern).test(value || ''); } catch { return (value || '').includes(pattern); }
}

export function ruleMatches(r, x) {
  if (r.off) return false;
  if (r.match && !hit(r.match, x.memo)) return false;
  if (r.pay && !hit(r.pay, x.pay)) return false;
  if (r.type && !new RegExp(`^(${r.type})$`).test(x.type)) return false;
  if (r.c1 && !hit(`^(${r.c1})$`, x.c1)) return false;
  if (r.c2 && !hit(`^(${r.c2})$`, x.c2)) return false;
  if (r.sign === '+' && x.amt < 0) return false;
  if (r.sign === '-' && x.amt > 0) return false;
  return true;
}

export function classify(x, rules = []) {
  for (const r of rules.concat(DEFAULT_RULES)) {
    if (!ruleMatches(r, x)) continue;
    const group = r.group;
    let label = r.label;
    if (!label) label = group === 'living' ? x.c1 || '기타' : group === 'income' ? x.c1 || x.memo : x.c1 || x.memo || '기타';
    return { group, label, ruleId: r.id || null };
  }
  return { group: 'ignore', label: '기타' };
}

export function monthOf(x) { return x.d.slice(0, 7); }

// month -> { group -> { label -> 만원 } }. Outflow groups are positive numbers (refunds lower them).
export function byMonth(tx, rules = []) {
  const out = new Map();
  for (const x of tx) {
    const { group, label } = classify(x, rules);
    const m = monthOf(x);
    if (!out.has(m)) out.set(m, {});
    const g = (out.get(m)[group] ||= {});
    const v = group === 'income' ? won2man(x.amt) : -won2man(x.amt);
    g[label] = (g[label] || 0) + v;
  }
  return out;
}

export function groupTotal(monthEntry, group) {
  return Object.values((monthEntry || {})[group] || {}).reduce((a, b) => a + b, 0);
}

// Number of months a Banksalad file spans when it has too few rows to be a household's full record (under 20 a
// month on average, e.g. a year exported from before most accounts were linked), else 0.
export function sparseMonths(tx) {
  if (!tx.length) return 0;
  const ms = tx.map((t) => t.d.slice(0, 7)).sort();
  const span = (Number(ms.at(-1).slice(0, 4)) - Number(ms[0].slice(0, 4))) * 12 + Number(ms.at(-1).slice(5)) - Number(ms[0].slice(5)) + 1;
  return tx.length / span < 20 ? span : 0;
}

// Full months covered by the data (drops a partial first and last month).
export function fullMonths(tx, range) {
  const months = [...new Set(tx.map(monthOf))].sort();
  if (!months.length) return [];
  let first = months[0], last = months[months.length - 1];
  const txFrom = tx.reduce((a, x) => (x.d < a ? x.d : a), '9999');
  const txTo = tx.reduce((a, x) => (x.d > a ? x.d : a), '0000');
  // An export range that starts (or ends) in another month than the data, e.g. a whole year asked for before the
  // accounts were linked, says nothing about the edge month: use the first (last) transaction day then.
  let from = range?.[0] || txFrom;
  if (from.slice(0, 7) < txFrom.slice(0, 7)) from = txFrom;
  let to = range?.[1] || txTo;
  if (to.slice(0, 7) > txTo.slice(0, 7)) to = txTo;
  if (from.slice(8) > '01') first = months[1] || first;
  const lastDay = new Date(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0).getDate();
  if (Number(to.slice(8)) < lastDay) last = months[months.length - 2] || last;
  return months.filter((m) => m >= first && m <= last);
}

// Per label: mean, median, max per month over the given months, and which months were large.
export function labelStats(bm, months, group) {
  const labels = new Set();
  for (const m of months) for (const l of Object.keys((bm.get(m) || {})[group] || {})) labels.add(l);
  const out = [];
  for (const l of labels) {
    const vals = months.map((m) => ((bm.get(m) || {})[group] || {})[l] || 0);
    const mean = vals.reduce((a, b) => a + b, 0) / (months.length || 1);
    const med = median(vals);
    const max = Math.max(...vals);
    out.push({ label: l, vals, mean, median: med, max, lumpy: max >= 30 && max > 2.5 * Math.max(med, 1) });
  }
  return out.sort((a, b) => b.mean - a.mean);
}

// Single rows at or above `min` 만원 in the given groups: candidates for yearly items.
export function bigRows(tx, rules, { min = 30, groups = ['living', 'fixed'] } = {}) {
  return tx
    .map((x) => ({ ...x, ...classify(x, rules) }))
    .filter((x) => groups.includes(x.group) && -won2man(x.amt) >= min)
    .sort((a, b) => (a.d < b.d ? 1 : -1));
}

// Same calendar month across years: { 1: [..values], ... } for one group total.
export function byCalendarMonth(bm, months, group) {
  const g = groupBy(months, (m) => Number(m.slice(5, 7)));
  const out = {};
  for (const [k, ms] of g) out[k] = ms.map((m) => groupTotal(bm.get(m), group));
  return out;
}
