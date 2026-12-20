// Transactions: sort each row into a plan group (income, loan, fixed, living, yearly, saving, transfer, ignore)
// with a label, then add them up by month. Rules from the plan come first, then the defaults below (one set for
// Banksalad rows, one for 편한가계부 rows, which carry src: 'ledger').

import { won2man, groupBy, median } from './util.js';

export const GROUP_NAMES = {
  income: '수입', loan: '대출 상환', fixed: '고정지출', living: '생활비', yearly: '연간 지출', saving: '저축', transfer: '내 계좌 이동', ignore: '계산 제외',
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

// Defaults for a 편한가계부 book. Its categories are the family's own; these cover the usual names
// (잔액수정 is the app's balance fix, not spending).
export const LEDGER_RULES = [
  { c1: '잔액 ?수정|잔액 ?조정', group: 'ignore', label: '잔액 수정' },
  { type: '수입', c1: '증여', group: 'ignore', label: '받은 증여' }, // family support, not income
  { type: '이체', group: 'transfer' },
  { type: '수입', group: 'income' },
  { type: '지출', c2: '.*이자', group: 'loan', label: '대출 이자' },
  { type: '지출', c1: '비정기.*|연간.*|경조사.*', group: 'yearly' },
  { type: '지출', c1: '고정.*|주거.*|통신.*|보험.*', group: 'fixed' },
  { type: '지출', group: 'living' },
];

function hit(pattern, value) {
  if (!pattern) return true;
  try { return new RegExp(pattern).test(value || ''); } catch { return (value || '').includes(pattern); }
}

export function ruleMatches(r, x) {
  if (r.off) return false;
  if (r.src) {
    // 'ledger' rules read the book's categories; 'banksalad' rules read Banksalad's text and accounts, which a row
    // of the joined history keeps whenever Banksalad saw it (x.from 'bank' or 'both').
    const ok = r.src === 'ledger' ? x.src === 'ledger' : x.from ? x.from !== 'ledger' : x.src !== 'ledger';
    if (!ok) return false;
  }
  if (r.match && !hit(r.match, x.memo)) return false;
  if (r.pay && !hit(r.pay, x.pay)) return false;
  if (r.type && !new RegExp(`^(${r.type})$`).test(x.type)) return false;
  if (r.c1 && !hit(`^(${r.c1})$`, x.c1)) return false;
  if (r.c2 && !hit(`^(${r.c2})$`, x.c2)) return false;
  // amt: one exact amount in won (either sign), for a single purchase that has no text of its own
  if (r.amt != null && r.amt !== '' && Math.abs(x.amt) !== Math.abs(Number(r.amt))) return false;
  if (r.sign === '+' && x.amt < 0) return false;
  if (r.sign === '-' && x.amt > 0) return false;
  return true;
}

export function classify(x, rules = []) {
  const ledger = x.src === 'ledger';
  for (const r of rules.concat(ledger ? LEDGER_RULES : DEFAULT_RULES)) {
    if (!ruleMatches(r, x)) continue;
    const group = r.group;
    let label = r.label;
    if (!label && ledger) label = group === 'living' || group === 'income' ? x.c1 || x.memo || '기타' : x.c2 || x.c1 || x.memo || '기타';
    if (!label) label = group === 'living' ? x.c1 || '기타' : group === 'income' ? x.c1 || x.memo : x.c1 || x.memo || '기타';
    return { group, label, ruleId: r.id || null };
  }
  return { group: 'ignore', label: '기타' };
}

// Who a row belongs to: its owner when known (x.who), else the first person in the plan whose pattern matches the
// account (결제수단 / 자산), else ''.
export function personOf(x, people = []) {
  if (x.who != null) return x.who || '';
  for (const p of people) if (p.match && hit(p.match, x.pay)) return p.id;
  return '';
}

// id 'all' keeps every row; 'other' keeps rows that match nobody.
export function filterPerson(tx, people, id) {
  if (!id || id === 'all' || !people?.length) return tx;
  return tx.filter((x) => personOf(x, people) === (id === 'other' ? '' : id));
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

// Years with at least `min` of their twelve months among `months` (full months of data).
export function fullYears(months, min = 12) {
  const g = groupBy(months, (m) => m.slice(0, 4));
  return [...g.entries()].filter(([, ms]) => new Set(ms).size >= min).map(([y]) => y).sort();
}

// For one group across years: totals per calendar month per year, and per label the total each year, the
// median year and the months it usually falls in (months with at least 1만 in half the years or more). A year
// counts with `minMonths` of its months (11 lets the year in progress in before December ends); short[y] says
// how many months such a year has.
export function yearlyPattern(bm, months, group = 'yearly', { minMonths = 12 } = {}) {
  const years = fullYears(months, minMonths);
  const short = {};
  for (const y of years) { const n = months.filter((m) => m.startsWith(y)).length; if (n < 12) short[y] = n; }
  const grid = {};
  const per = new Map();
  for (const y of years) {
    grid[y] = Array(12).fill(0);
    for (let i = 0; i < 12; i++) {
      const m = `${y}-${String(i + 1).padStart(2, '0')}`;
      for (const [label, v] of Object.entries((bm.get(m) || {})[group] || {})) {
        grid[y][i] += v;
        const e = per.get(label) || per.set(label, { label, perYear: {}, monthHits: Array(12).fill(0) }).get(label);
        e.perYear[y] = (e.perYear[y] || 0) + v;
        if (v >= 1) e.monthHits[i]++;
      }
    }
  }
  const need = Math.max(1, Math.ceil(years.length / 2));
  const labels = [...per.values()].map((e) => ({
    label: e.label, perYear: e.perYear,
    median: median(years.map((y) => e.perYear[y] || 0)),
    usual: e.monthHits.map((n, i) => (n >= need ? i + 1 : 0)).filter(Boolean),
  })).sort((a, b) => b.median - a.median);
  return { years, grid, labels, short };
}

// Monthly average of each group, per year with at least `minMonths` full months (n: how many).
export function yearAverages(bm, months, groups = ['income', 'loan', 'fixed', 'living', 'yearly'], { minMonths = 6 } = {}) {
  const out = [];
  for (const y of [...new Set(months.map((m) => m.slice(0, 4)))].sort()) {
    const ms = months.filter((m) => m.startsWith(y));
    if (ms.length < minMonths) continue;
    const row = { year: y, n: ms.length };
    for (const g of groups) row[g] = ms.reduce((a, m) => a + groupTotal(bm.get(m), g), 0) / ms.length;
    out.push(row);
  }
  return out;
}
