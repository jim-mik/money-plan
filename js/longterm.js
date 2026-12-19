// Debt over the long run, month by month from the plan's start until every loan is paid (or 50 years):
// each loan on its own schedule; a bullet loan (일시상환, e.g. a credit line) is renewed and stays until paid
// in one go (lump) or by extra payments. Extra money each month goes to the dearest loan first.
// Returns balances at each year end, the month each loan ends, and the interest still to pay.

import { step } from './loans.js';
import { addMonths } from './util.js';

// lump: { loan, month: 'YYYY-MM', amount (default: the whole balance) }; extra: 만원 a month
export function longTerm(loans, { start, lump = null, extra = 0, years = 50 } = {}) {
  const L = loans.filter((l) => !l.off).map((l) => ({ ...l, bal: Number(l.balance) || 0 }));
  const yearly = [];
  const payoff = {};
  let interest = 0;
  let ym = start;
  const snap = () => yearly.push({ year: Number(ym.slice(0, 4)), total: L.reduce((a, l) => a + l.bal, 0), by: Object.fromEntries(L.map((l) => [l.id, l.bal])) });
  for (let i = 0; i < years * 12; i++) {
    if (lump && lump.month === ym) {
      const l = L.find((x) => x.id === lump.loan);
      if (l) l.bal -= Math.min(lump.amount ?? l.bal, l.bal);
    }
    for (const l of L) {
      if (l.bal <= 0.001) continue;
      const s = step(l, l.bal);
      interest += s.interest;
      l.bal = Math.max(0, l.bal - s.principal);
    }
    let ex = extra;
    while (ex > 0.001) {
      const t = L.filter((l) => l.bal > 0.001).sort((a, b) => (b.rate || 0) - (a.rate || 0) || a.bal - b.bal)[0];
      if (!t) break;
      const a = Math.min(ex, t.bal);
      t.bal -= a;
      ex -= a;
    }
    for (const l of L) if (l.bal <= 0.001 && !payoff[l.id]) payoff[l.id] = ym;
    if (ym.endsWith('-12')) snap();
    if (L.every((l) => l.bal <= 0.001)) { if (!ym.endsWith('-12')) snap(); break; }
    ym = addMonths(ym, 1);
  }
  const last = L.every((l) => l.bal <= 0.001) ? ym : null;
  return { yearly, payoff, interest, debtFree: last };
}
