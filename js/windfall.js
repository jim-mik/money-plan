// Money the plan does not count on (a bonus, a tax refund): income items switched off that come in set months,
// and the order to use it in when it does come (plan.windfall). Step kinds: gap (the shortfall of the plan's first
// year), amount (up to a set sum), rest (all that is left).

import { yearlyAmount } from './plan.js';

export const WINDFALL_KINDS = { gap: '올해 모자란 돈 채우기', amount: '정한 금액까지', rest: '남은 돈 전부' };

// income items left out of the plan, with what they would bring in that year, biggest first
export function uncounted(plan, year) {
  return (plan.items || [])
    .filter((i) => i.group === 'income' && i.off && (i.when ?? 'monthly') !== 'monthly')
    .map((i) => ({ id: i.id, name: i.name, amount: yearlyAmount({ ...i, off: false }, year) }))
    .filter((x) => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

// split amount along the steps in order; gap: the plan's shortfall for the year (0 if none)
export function splitWindfall(steps, amount, gap = 0) {
  let left = Math.max(0, Number(amount) || 0);
  const out = (steps || []).map((s) => {
    const need = s.kind === 'gap' ? Math.max(0, gap) : s.kind === 'rest' ? Infinity : Math.max(0, Number(s.amount) || 0);
    const use = Math.min(left, need);
    left -= use;
    return { name: s.name, kind: s.kind, need: Number.isFinite(need) ? need : null, use, note: s.note || '' };
  });
  return { steps: out, left };
}
