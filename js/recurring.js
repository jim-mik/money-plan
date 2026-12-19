// Spending that comes back on a schedule, sorted into kinds a person can plan with:
// - monthly: the same payee in 10 or more of the last 12 months with a steady amount (bills, insurance,
//   subscriptions, loan payments)
// - yearly: the same payee or the same yearly category in the same month (give or take one) in two or more
//   years (property tax, the US tax preparer, holidays, a birthday)
// - now and then: yearly categories that come back every year but not in set months (appliances, gifts)
// Each kind is grouped by category, with the payees inside and example transactions for each.

import { classify } from './tx.js';
import { median } from './util.js';

const man = (w) => w / 10000;
const OUT = new Set(['loan', 'fixed', 'living', 'yearly']);

// A payee name that survives small changes: no company marks, digits, spaces or punctuation.
export function payeeKey(memo) {
  return String(memo || '')
    .replace(/\(주\)|주식회사|\u3231/g, '')
    .replace(/[\d\s\-_.,:;()[\]/*~!#&+]+/g, '')
    .toLowerCase()
    .slice(0, 14);
}

// tx: rows of one person (or all); months: full months of data, sorted.
export function recurring(tx, rules = [], months = []) {
  const last12 = months.slice(-12);
  if (!last12.length) return { monthly: [], yearly: [], occasional: [] };
  const from12 = last12[0], to12 = last12[last12.length - 1];
  const fullYearsSet = new Set();
  const byYear = {};
  for (const m of months) (byYear[m.slice(0, 4)] ||= new Set()).add(m);
  for (const [y, s] of Object.entries(byYear)) if (s.size >= 11) fullYearsSet.add(y);
  const years = [...fullYearsSet].sort().slice(-4);
  const need = Math.max(2, Math.ceil(years.length * 0.75)); // came back in most years

  // spending rows with their category
  const rows = [];
  for (const x of tx) {
    if (x.amt >= 0) continue;
    const c = classify(x, rules);
    if (!OUT.has(c.group)) continue;
    rows.push({ ...x, group: c.group, label: c.label, key: payeeKey(x.memo) || payeeKey(c.label), won: -x.amt });
  }

  // payees
  const payees = new Map();
  for (const r of rows) {
    const p = payees.get(r.key) || payees.set(r.key, { key: r.key, rows: [] }).get(r.key);
    p.rows.push(r);
  }

  const monthly = [];
  const yearlyItems = [];
  const usedInYearly = new Set();
  for (const p of payees.values()) {
    const label = majorityLabel(p.rows);
    const group = p.rows[0].group;
    // monthly?
    const inLast = p.rows.filter((r) => r.d.slice(0, 7) >= from12 && r.d.slice(0, 7) <= to12);
    const perMonth = {};
    for (const r of inLast) perMonth[r.d.slice(0, 7)] = (perMonth[r.d.slice(0, 7)] || 0) + r.won;
    const vals = Object.values(perMonth);
    if (vals.length >= 10) {
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
      const steady = mean > 0 && sd / mean <= 0.4;
      if (steady || group === 'loan' || group === 'fixed') {
        monthly.push({ label, name: displayName(p.rows), perMonth: man(vals.reduce((a, b) => a + b, 0) / last12.length), months: vals.length, examples: recent(p.rows, 4) });
        continue;
      }
    }
    // yearly? only payees seen in one or two months a year, in most years, around the same month
    if (years.length < 2 || group === 'loan') continue;
    const yr = {};
    for (const r of p.rows) {
      const y = r.d.slice(0, 4);
      if (!fullYearsSet.has(y)) continue;
      (yr[y] ||= new Set()).add(Number(r.d.slice(5, 7)));
    }
    const active = Object.keys(yr);
    if (active.length < need) continue;
    const avgMonths = active.reduce((a, y) => a + yr[y].size, 0) / active.length;
    if (avgMonths > 2) continue;
    const usual = usualMonths(active.map((y) => yr[y]), need);
    if (!usual.length) continue;
    const perYear = median(years.map((y) => p.rows.filter((r) => r.d.startsWith(y)).reduce((a, r) => a + r.won, 0)));
    if (perYear < 100000) continue;
    yearlyItems.push({ label, name: displayName(p.rows), perYear: man(perYear), usual, examples: recent(p.rows, 6) });
    usedInYearly.add(p.key);
  }

  // yearly categories from a household book (group 'yearly'): set months or now and then
  const cats = new Map(); // yearly categories of a household book
  for (const r of rows) {
    if (r.group !== 'yearly' || !fullYearsSet.has(r.d.slice(0, 4))) continue;
    const c = cats.get(r.label) || cats.set(r.label, { label: r.label, rows: [] }).get(r.label);
    c.rows.push(r);
  }
  // yearly categories decide first (set months or now and then); payees found above join their category
  const yearly = [];
  const occasional = [];
  for (const c of cats.values()) {
    const totals = years.map((y) => c.rows.filter((r) => r.d.startsWith(y)).reduce((a, r) => a + r.won, 0));
    if (totals.filter((t) => t >= 50000).length < need) continue; // not most years: a one-off (a birth, a move)
    const perYear = median(totals);
    if (perYear < 100000) continue;
    const sets = years.map((y) => new Set(c.rows.filter((r) => r.d.startsWith(y) && r.won >= 50000).map((r) => Number(r.d.slice(5, 7)))));
    const usual = usualMonths(sets.filter((s) => s.size), need);
    // set months only when they hold most of the money; otherwise it comes now and then
    const near = (m, u) => Math.abs(m - u) <= 1 || Math.abs(m - u) === 11;
    const inUsual = c.rows.filter((r) => usual.some((u) => near(Number(r.d.slice(5, 7)), u))).reduce((a, r) => a + r.won, 0);
    const total = c.rows.reduce((a, r) => a + r.won, 0);
    const entry = { label: c.label, perYear: man(perYear), usual: [], items: [], examples: recent(c.rows.filter((r) => r.won >= 30000), 6) };
    if (usual.length && usual.length <= 3 && inUsual / total >= 0.6) { entry.usual = usual; yearly.push(entry); } else occasional.push(entry);
  }
  for (const it of yearlyItems) {
    const home = yearly.find((g) => g.label === it.label) || occasional.find((g) => g.label === it.label);
    if (home) { home.items.push(it); if (home.usual.length) home.usual = [...new Set([...home.usual, ...it.usual])].sort((a, b) => a - b); continue; }
    const g = yearly.find((x) => x.label === it.label && x.fromPayees);
    if (g) { g.perYear += it.perYear; g.items.push(it); g.usual = [...new Set([...g.usual, ...it.usual])].sort((a, b) => a - b); g.examples = g.examples.concat(it.examples).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 6); }
    else yearly.push({ label: it.label, perYear: it.perYear, usual: it.usual, items: [it], examples: it.examples, fromPayees: true });
  }
  return {
    monthly: groupByLabel(monthly, 'perMonth'),
    yearly: yearly.sort((a, b) => b.perYear - a.perYear),
    occasional: occasional.sort((a, b) => b.perYear - a.perYear),
    years,
  };
}

function majorityLabel(rows) {
  const n = {};
  for (const r of rows) n[r.label] = (n[r.label] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
}

function displayName(rows) {
  const n = {};
  for (const r of rows) { const k = readable(r.memo, r.label); n[k] = (n[k] || 0) + 1; }
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
}

// an account number or a code says nothing: show the category instead
const readable = (memo, label) => (memo && (memo.match(/\d/g) || []).length < 6 ? memo : label);

function recent(rows, k) {
  return rows.slice().sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, k).map((r) => ({ d: r.d, memo: readable(r.memo, r.label), amount: man(r.won), pay: r.pay }));
}

// Months (1-12) that show up in at least `need` of the given sets, counting a neighbor month as the same
// month. Of two neighbor months both found, the one seen more often stays.
function usualMonths(sets, need) {
  const exact = (m) => sets.filter((s) => s.has(m)).length;
  const wrap = (m) => ((m + 11) % 12) + 1;
  const found = [];
  for (let m = 1; m <= 12; m++) {
    if (!exact(m)) continue;
    const near = sets.filter((s) => s.has(m) || s.has(wrap(m - 1)) || s.has(wrap(m + 1))).length;
    if (near >= need) found.push(m);
  }
  return found.filter((m) => {
    const prev = wrap(m - 1), next = wrap(m + 1);
    if (found.includes(prev) && exact(prev) >= exact(m)) return false;
    if (found.includes(next) && exact(next) > exact(m)) return false;
    return true;
  });
}

function groupByLabel(items, key) {
  const g = new Map();
  for (const it of items) {
    const e = g.get(it.label) || g.set(it.label, { label: it.label, [key]: 0, items: [], usual: [] }).get(it.label);
    e[key] += it[key];
    e.items.push(it);
    if (it.usual) e.usual = [...new Set([...e.usual, ...it.usual])].sort((a, b) => a - b);
  }
  for (const e of g.values()) e.items.sort((a, b) => b[key] - a[key]);
  return [...g.values()].sort((a, b) => b[key] - a[key]);
}


// One group (living, fixed ...) over the given months, by category: top payees and the latest transactions,
// for a tap-to-open list.
export function categoryDetail(tx, rules, months, group = 'living', { payees = 5, examples = 4 } = {}) {
  const inMonths = new Set(months);
  const by = new Map();
  for (const x of tx) {
    if (x.amt >= 0 || !inMonths.has(x.d.slice(0, 7))) continue;
    const c = classify(x, rules);
    if (c.group !== group) continue;
    const e = by.get(c.label) || by.set(c.label, { payees: new Map(), rows: [] }).get(c.label);
    e.rows.push({ ...x, label: c.label, won: -x.amt });
    const k = payeeKey(x.memo) || payeeKey(c.label);
    const p = e.payees.get(k) || e.payees.set(k, { name: readable(x.memo, c.label), total: 0, n: 0 }).get(k);
    p.total += -x.amt;
    p.n++;
  }
  const out = {};
  for (const [label, e] of by) {
    out[label] = {
      payees: [...e.payees.values()].sort((a, b) => b.total - a.total).slice(0, payees).map((p) => ({ name: p.name, total: man(p.total), n: p.n })),
      examples: recent(e.rows, examples),
    };
  }
  return out;
}
