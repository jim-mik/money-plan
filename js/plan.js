// The plan engine: month by month, money in (income), money out (loans, fixed bills, living budget,
// savings), one-off events, and where the leftover goes. Amounts in 만원.
//
// Leftover rule ("sweep"): at the end of each month, keep enough spare cash (여유 자금) to cover the
// shortfalls of the next 12 months (months without a bonus usually run short), plus a floor. Anything
// above that goes to the targets in order: e.g. 비상금 up to its target, then the most expensive loan,
// then long-term investing.

import { addMonths, monthNo, round1 } from './util.js';
import { step } from './loans.js';

export const ITEM_GROUPS = { income: '수입', fixed: '고정지출', living: '생활비', saving: '저축' };

export const EVENT_KINDS = {
  prepay: '대출 상환', move: '돈 옮기기', in: '한 번 들어오는 돈', out: '한 번 나가는 돈', note: '할 일',
};

// when: 'monthly' | 'YYYY-MM' (once) | [month numbers] | { month: amount }
export function amountIn(item, ym) {
  if (item.off) return 0;
  if (item.from && ym < item.from) return 0;
  if (item.to && ym > item.to) return 0;
  const w = item.when ?? 'monthly';
  const mn = monthNo(ym);
  if (w === 'monthly') return Number(item.amount) || 0;
  if (typeof w === 'string') return w === ym ? Number(item.amount) || 0 : 0;
  if (Array.isArray(w)) return w.includes(mn) ? Number(item.amount) || 0 : 0;
  if (typeof w === 'object') return Number(w[mn]) || 0;
  return 0;
}

export function yearlyAmount(item, year = 2027) {
  let s = 0;
  for (let m = 1; m <= 12; m++) s += amountIn(item, `${year}-${String(m).padStart(2, '0')}`);
  return s;
}

// Editor text <-> when. "매월" | "2027-04" | "4,8" | "6:15, 9:36"
export function parseWhen(text) {
  const t = String(text || '').trim();
  if (!t || /^(매월|monthly)$/i.test(t)) return 'monthly';
  if (/^\d{4}-\d{2}$/.test(t)) return t;
  if (t.includes(':')) {
    const o = {};
    for (const part of t.split(/[,\s]+/).filter(Boolean)) {
      const [m, v] = part.split(':');
      if (Number(m) >= 1 && Number(m) <= 12) o[Number(m)] = Number(v.replace(/,/g, '')) || 0;
    }
    return o;
  }
  const ms = t.split(/[,\s]+/).map(Number).filter((m) => m >= 1 && m <= 12);
  return ms.length ? ms : 'monthly';
}
export function formatWhen(w) {
  if (!w || w === 'monthly') return '매월';
  if (typeof w === 'string') return w;
  if (Array.isArray(w)) return w.join(',');
  return Object.entries(w).map(([m, v]) => `${m}:${v}`).join(', ');
}
export function describeWhen(w) {
  if (!w || w === 'monthly') return '매월';
  if (typeof w === 'string') return `${Number(w.slice(0, 4))}년 ${Number(w.slice(5))}월 한 번`;
  if (Array.isArray(w)) return `매년 ${w.join(', ')}월`;
  return '매년 ' + Object.keys(w).map((m) => `${m}월`).join(', ');
}

function poolName(plan, id) {
  if (id === 'cash') return (plan.pools || []).find((p) => p.kind === 'cash')?.name || '여유 자금';
  if (id === 'outside') return '계획 밖 (투자 매도 등)';
  return (plan.pools || []).find((p) => p.id === id)?.name || id;
}

export function project(plan, opts = {}) {
  const start = opts.start || plan.start;
  const months = opts.months || plan.horizon || 24;
  const sw = plan.sweep || {};
  const useSweep = opts.sweep ?? sw.on !== false;
  const look = sw.lookahead || 12;
  const base = run(start, months + look, null);
  if (!useSweep) return { ...base, rows: base.rows.slice(0, months) };
  // reserve[i]: cash to keep at the end of month i to cover the worst running shortfall over the next `look` months
  const nets = base.rows.map((r) => r.net);
  const reserve = nets.map((_, i) => {
    let run = 0, worst = 0;
    for (let k = i + 1; k <= Math.min(i + look, nets.length - 1); k++) { run += nets[k]; worst = Math.min(worst, run); }
    return -worst;
  });
  const res = run(start, months, reserve);
  return res;

  function run(from, n, reserve) {
    const items = plan.items || [];
    const loans = (plan.loans || []).filter((l) => !l.off);
    const events = plan.events || [];
    const pools = {};
    for (const p of plan.pools || []) pools[p.kind === 'cash' ? 'cash' : p.id] = Number(p.balance) || 0;
    if (pools.cash == null) pools.cash = 0;
    const lb = {};
    for (const l of loans) lb[l.id] = Number(l.balance) || 0;
    const rows = [];
    const floor = Number(sw.floor ?? 100);
    const stepMin = Number(sw.min ?? 50);
    const unit = Number(sw.unit ?? 10);

    for (let i = 0; i < n; i++) {
      const ym = addMonths(from, i);
      const lines = [];
      const cashStart = pools.cash;
      let income = 0, loanOut = 0, fixed = 0, living = 0, saving = 0, evNet = 0, fees = 0, feesCash = 0;

      for (const it of items) {
        const a = amountIn(it, ym);
        if (!a) continue;
        const ln = { key: `${it.group}:${it.id}`, group: it.group, name: it.name, amount: a, account: it.account || '', pool: it.pool || '', payroll: !!it.payroll, note: it.note || '' };
        lines.push(ln);
        if (it.group === 'income') income += a;
        else if (it.group === 'fixed') fixed += a;
        else if (it.group === 'living') living += a;
        else if (it.group === 'saving') {
          if (it.pool) pools[it.pool] = (pools[it.pool] || 0) + a;
          if (!it.payroll) saving += a;
        }
      }

      const interest = {};
      for (const l of loans) {
        if (l.from && ym < l.from) continue;
        const s = step(l, lb[l.id]);
        if (s.pay <= 0) continue;
        lb[l.id] -= s.principal;
        interest[l.id] = s.interest;
        loanOut += s.pay;
        lines.push({ key: `loan:${l.id}`, group: 'loan', name: l.name, amount: s.pay, interest: s.interest, principal: s.principal, account: l.account || '', loanId: l.id, auto: !!l.auto });
      }

      for (const e of events) {
        if (e.month !== ym) continue;
        const amt = Number(e.amount) || 0;
        const ln = { key: `event:${e.id}`, group: 'event', kind: e.kind, name: e.name, amount: amt, note: e.note || '', proposal: !!e.proposal, on: e.on !== false };
        lines.push(ln);
        if (e.on === false || e.kind === 'note') continue;
        const take = (src, a) => {
          if (src === 'outside') return;
          if (src === 'cash' || !src) { pools.cash -= a; evNet -= a; } else pools[src] = (pools[src] || 0) - a;
        };
        const give = (dst, a) => {
          if (dst === 'cash' || !dst) { pools.cash += a; evNet += a; } else pools[dst] = (pools[dst] || 0) + a;
        };
        if (e.kind === 'in') give('cash', amt);
        else if (e.kind === 'out') take('cash', amt);
        else if (e.kind === 'move') { take(e.from || 'cash', amt); give(e.to || 'cash', amt); ln.from = poolName(plan, e.from || 'cash'); ln.to = poolName(plan, e.to || 'cash'); }
        else if (e.kind === 'prepay') {
          const l = loans.find((x) => x.id === e.loan);
          if (!l) continue;
          const a = Math.min(amt, lb[l.id]);
          const fee = (a * (l.feeRate || 0)) / 100;
          lb[l.id] -= a;
          take(e.from || 'cash', a);
          fees += fee;
          if ((e.from || 'cash') === 'cash') { pools.cash -= fee; feesCash += fee; }
          ln.amount = a; ln.fee = fee; ln.loanName = l.name; ln.from = poolName(plan, e.from || 'cash');
        }
      }

      // cash changes from regular flows (event cash moves were applied above)
      const regular = income - loanOut - fixed - living - saving;
      pools.cash += regular;
      const net = regular + evNet - feesCash; // change in cash before the sweep

      // sweep
      const sweeps = [];
      if (reserve) {
        let spare = pools.cash - reserve[i] - floor;
        if (spare >= stepMin) {
          spare = Math.floor(spare / unit) * unit;
          for (const t of sw.targets || []) {
            if (spare <= 0) break;
            if (t.loan) {
              const l = loans.find((x) => x.id === t.loan);
              if (!l || lb[l.id] <= 0) continue;
              const feeR = (l.feeRate || 0) / 100;
              let a = Math.floor(spare / (1 + feeR) / unit) * unit;
              if (lb[l.id] <= spare / (1 + feeR)) a = lb[l.id];
              a = Math.min(a, lb[l.id]);
              if (a <= 0) continue;
              const fee = a * feeR;
              lb[l.id] -= a; pools.cash -= a + fee; spare -= a + fee; fees += fee;
              sweeps.push({ key: `sweep:${t.loan}`, group: 'sweep', name: `${l.name} 추가 상환`, amount: a, fee, loanId: l.id });
              if (lb[l.id] > 0.5) break; // the loan takes everything until it is gone; small change stays in cash
            } else if (t.pool) {
              const room = t.upTo != null ? Math.max(0, t.upTo - (pools[t.pool] || 0)) : Infinity;
              const a = Math.min(spare, room);
              if (a <= 0) continue;
              pools[t.pool] = (pools[t.pool] || 0) + a; pools.cash -= a; spare -= a;
              sweeps.push({ key: `sweep:${t.pool}`, group: 'sweep', name: `${poolName(plan, t.pool)}${t.upTo != null ? ' 채우기' : ''}`, amount: a, pool: t.pool });
            }
          }
        }
      }
      lines.push(...sweeps);

      const warn = [];
      if (pools.cash < 0) warn.push(`${poolName(plan, 'cash')}이 ${round1(-pools.cash)}만 모자라요`);

      rows.push({
        ym, lines, income, loan: loanOut, fixed, living, saving, events: evNet, fees,
        net, regular,
        sweep: sweeps.reduce((a, s) => a + s.amount + (s.fee || 0), 0),
        cashStart, cashEnd: pools.cash, reserve: reserve ? reserve[i] : null,
        pools: { ...pools }, loans: { ...lb }, interest, warn,
      });
    }
    return { start: from, rows };
  }
}

// Months when goals are reached, from a projection.
export function goalStatus(plan, proj) {
  return (plan.goals || []).map((g) => {
    let reached = null;
    for (const r of proj.rows) {
      const v = g.loan ? r.loans[g.loan] : g.pool ? r.pools[g.pool] : null;
      if (v == null) break;
      if (g.loan ? v <= 0.5 : v >= g.target) { reached = r.ym; break; }
    }
    const last = proj.rows[proj.rows.length - 1];
    const now = g.loan ? last?.loans[g.loan] : g.pool ? last?.pools[g.pool] : null;
    const first = proj.rows[0];
    const startV = g.loan ? (plan.loans || []).find((l) => l.id === g.loan)?.balance : g.pool ? (plan.pools || []).find((p) => p.id === g.pool)?.balance : null;
    const lastYm = last?.ym;
    return { ...g, reached, endValue: now, startValue: startV, onTime: reached && g.due ? reached <= g.due : null, firstYm: first?.ym, lastYm, beyond: !reached && !!g.due && g.due > lastYm };
  });
}
