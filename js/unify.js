// One history from two records: Banksalad exports (exact and complete for the accounts they link, but only from
// when they were linked) and a 편한가계부 book (years, the family's own categories, also cash and vouchers, but
// typed partly by hand). Rules:
// - A book row and a Banksalad row with the same amount within 3 days (same person when known) are one
//   transaction: Banksalad's date, time, text and account, the book's type and category.
// - Where Banksalad covers a book account (half or more of its rows match), a book row without a match is a
//   typo, a monthly total or a double entry, and is dropped. Book rows from accounts Banksalad cannot see
//   (cash, local vouchers, someone else's card) stay.
// - A Banksalad row without a match keeps its own data; its category comes from what matched pairs taught
//   (same 내용 first, then the same Banksalad category), else from a book category with a like name (교통 ->
//   교통비, 의료/건강 -> 건강, 여행/숙박 -> the book's 여행), so the history reads in the book's categories.
// - Outside the Banksalad dates, the book alone.

import { personOf } from './tx.js';

const DAY = 864e5;
const dayNum = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;
const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

// Banksalad dates per owner ('' = unknown owner): [first, last] over the import ranges.
function coverage(bank, imports) {
  const cov = {};
  for (const i of imports || []) {
    if (!i.from || !i.to) continue;
    const k = i.who || '';
    const c = cov[k] || (cov[k] = [i.from, i.to]);
    if (i.from < c[0]) c[0] = i.from;
    if (i.to > c[1]) c[1] = i.to;
  }
  for (const t of bank) {
    const k = t.who || '';
    const c = cov[k] || (cov[k] = [t.d, t.d]);
    if (t.d < c[0]) c[0] = t.d;
    if (t.d > c[1]) c[1] = t.d;
  }
  return cov;
}

function covers(cov, who, d) {
  const keys = who && cov[who] ? [who] : Object.keys(cov);
  return keys.some((k) => d >= cov[k][0] && d <= cov[k][1]);
}

function majority(counts, { min = 1, share = 0 } = {}) {
  let best = null, n = 0, total = 0;
  for (const [k, v] of Object.entries(counts)) { total += v; if (v > n) { best = k; n = v; } }
  return best && n >= min && n / total >= share ? best : null;
}

export function unify(bank = [], ledger = [], { people = [], imports = [] } = {}) {
  const stats = { matched: 0, bankOnly: 0, ledgerKept: 0, dropped: 0, droppedRows: [], accounts: {} };
  if (!ledger.length) return { rows: bank.map((t) => ({ ...t, from: 'bank' })), stats: { ...stats, bankOnly: bank.length } };
  if (!bank.length) return { rows: ledger.map((t) => ({ ...t, from: 'ledger', who: personOf(t, people) })), stats: { ...stats, ledgerKept: ledger.length } };

  const cov = coverage(bank, imports);
  const B = bank.map((t, i) => ({ t, i, dn: dayNum(t.d), used: null }));
  const byAmt = new Map();
  for (const b of B) (byAmt.get(b.t.amt) || byAmt.set(b.t.amt, []).get(b.t.amt)).push(b);

  // 1. pair book rows with Banksalad rows
  const inWindow = [];
  const outside = [];
  for (const l of ledger) {
    const who = personOf(l, people);
    (covers(cov, who, l.d) ? inWindow : outside).push({ l, who });
  }
  inWindow.sort((a, b) => (a.l.d < b.l.d ? -1 : a.l.d > b.l.d ? 1 : 0));
  for (const x of inWindow) {
    const dn = dayNum(x.l.d);
    let best = null, bestCost = Infinity;
    for (const b of byAmt.get(x.l.amt) || []) {
      if (b.used) continue;
      const gap = Math.abs(b.dn - dn);
      if (gap > 3) continue;
      if (x.who && b.t.who && b.t.who !== x.who) continue;
      const cost = gap * 2 + (b.t.type === x.l.type ? 0 : 1);
      if (cost < bestCost) { best = b; bestCost = cost; }
    }
    if (best) { best.used = x; x.match = best; }
    const a = stats.accounts[x.l.pay] || (stats.accounts[x.l.pay] = { rows: 0, matched: 0 });
    a.rows++;
    if (best) a.matched++;
  }
  const covered = (acct) => { const a = stats.accounts[acct]; return a && a.rows >= 5 && a.matched / a.rows >= 0.5; };

  // 2. learn book categories for Banksalad rows from the pairs
  const byMemo = {}, byCat = {}, byCatAny = {}, byC1 = {}, byC1Any = {};
  for (const x of inWindow) {
    if (!x.match || (x.l.type !== '지출' && x.l.type !== '수입')) continue;
    const b = x.match.t;
    const v = `${x.l.c1}\u0001${x.l.c2}`;
    const add = (map, k) => { const m = map[k] || (map[k] = {}); m[v] = (m[v] || 0) + 1; };
    add(byMemo, `${b.who || ''}|${b.type}|${norm(b.memo)}`);
    add(byCat, `${b.who || ''}|${b.type}|${b.c1}|${b.c2}`);
    add(byCatAny, `${b.type}|${b.c1}|${b.c2}`);
    add(byC1, `${b.who || ''}|${b.type}|${b.c1}`);
    add(byC1Any, `${b.type}|${b.c1}`);
  }
  // book categories in use, for the like-name fallback: c1 counts and (c1, c2) pairs by c2
  const bookC1 = {}, bookC2 = {};
  for (const l of ledger) {
    if (l.type !== '지출' && l.type !== '수입') continue;
    const k = `${l.type}|${l.c1}`;
    bookC1[k] = (bookC1[k] || 0) + 1;
    if (l.c2) { const m = bookC2[`${l.type}|${l.c2}`] || (bookC2[`${l.type}|${l.c2}`] = {}); m[`${l.c1}\u0001${l.c2}`] = (m[`${l.c1}\u0001${l.c2}`] || 0) + 1; }
  }
  const likeName = (b) => {
    const parts = String(b.c1 || '').split('/').map((x) => x.trim()).filter((x) => x.length >= 2);
    for (const part of parts) {
      const viaC2 = majority(bookC2[`${b.type}|${part}`] || {});
      if (viaC2) return viaC2;
    }
    let best = null, n = 0;
    for (const [k, v] of Object.entries(bookC1)) {
      const [type, c1] = k.split('|');
      if (type !== b.type || v <= n) continue;
      if (parts.some((part) => c1 === part || c1.startsWith(part) || c1.endsWith(part))) { best = `${c1}\u0001`; n = v; }
    }
    return best;
  };
  const learned = (b) => {
    if (b.type !== '지출' && b.type !== '수입') return null;
    const v = majority(byMemo[`${b.who || ''}|${b.type}|${norm(b.memo)}`] || {}, { share: 0.5 })
      || majority(byCat[`${b.who || ''}|${b.type}|${b.c1}|${b.c2}`] || {}, { min: 3, share: 0.5 })
      || majority(byCatAny[`${b.type}|${b.c1}|${b.c2}`] || {}, { min: 3, share: 0.5 })
      || majority(byC1[`${b.who || ''}|${b.type}|${b.c1}`] || {}, { min: 5, share: 0.5 })
      || majority(byC1Any[`${b.type}|${b.c1}`] || {}, { min: 5, share: 0.5 })
      || likeName(b);
    return v ? v.split('\u0001') : null;
  };

  // 3. one list
  const rows = [];
  for (const x of outside) rows.push({ ...x.l, from: 'ledger', who: x.who });
  for (const x of inWindow) {
    if (x.match) {
      const b = x.match.t;
      rows.push({ d: b.d, t: b.t, type: x.l.type, amt: b.amt, memo: b.memo || x.l.memo, pay: b.pay, c1: x.l.c1, c2: x.l.c2, src: 'ledger', from: 'both', who: x.who || b.who || '', bc1: b.c1, bc2: b.c2, book: x.l.pay });
      stats.matched++;
    } else if (covered(x.l.pay)) {
      stats.dropped++;
      stats.droppedRows.push(x.l);
    } else {
      rows.push({ ...x.l, from: 'ledger', who: x.who });
      stats.ledgerKept++;
    }
  }
  stats.ledgerKept += outside.length;
  for (const b of B) {
    if (b.used) continue;
    const cat = learned(b.t);
    rows.push(cat ? { ...b.t, c1: cat[0], c2: cat[1], src: 'ledger', from: 'bank', bc1: b.t.c1, bc2: b.t.c2 } : { ...b.t, from: 'bank' });
    stats.bankOnly++;
  }
  rows.sort((a, b) => (a.d + a.t < b.d + b.t ? 1 : a.d + a.t > b.d + b.t ? -1 : 0));
  return { rows, stats };
}
