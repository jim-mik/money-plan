// A first plan made from a Banksalad export alone: typical salary, fixed bills, living spend, loans.
// The family then corrects it in 설정.

import { addMonths, ymOf, won2man, median, uid } from './util.js';
import { byMonth, fullMonths, labelStats, groupTotal } from './tx.js';
import { annuityPayment } from './loans.js';

function loanFromSnapshot(l, i) {
  const bal = won2man(l.balance || 0);
  const bullet = /일시/.test(l.name);
  const loan = { id: 'loan' + (i + 1), name: l.name.replace(/^가계일반자금대출/, '').replace(/^[-(]/, '').slice(0, 30) || `대출 ${i + 1}`, type: bullet ? 'bullet' : 'annuity', balance: Math.round(bal * 10) / 10, rate: l.rate || 0, maturity: (l.end || '').slice(0, 7), feeRate: 0, account: '대출 통장', auto: true };
  if (!bullet && l.end) {
    const now = ymOf();
    const end = l.end.slice(0, 7);
    const n = (Number(end.slice(0, 4)) - Number(now.slice(0, 4))) * 12 + (Number(end.slice(5)) - Number(now.slice(5)));
    loan.payment = Math.round(annuityPayment(bal, loan.rate, Math.max(1, n)) * 10) / 10;
  }
  return loan;
}

export function starterPlan(tx, snapshot, range) {
  const bm = byMonth(tx, []);
  const months = fullMonths(tx, range);
  const start = addMonths(ymOf(), 1);
  const items = [];
  const inc = labelStats(bm, months, 'income');
  for (const s of inc) if (s.median >= 10) items.push({ id: uid('i'), group: 'income', name: s.label, amount: Math.round(s.median), when: 'monthly' });
  for (const s of inc) if (s.median < 10 && s.max >= 100) {
    const m = months[s.vals.indexOf(s.max)];
    items.push({ id: uid('i'), group: 'income', name: s.label, amount: 0, when: { [Number(m.slice(5))]: Math.round(s.max) }, note: '작년 한 번 들어온 돈, 올해도 오는지 확인' });
  }
  for (const s of labelStats(bm, months, 'fixed')) if (s.median >= 1) items.push({ id: uid('f'), group: 'fixed', name: s.label, amount: Math.round(s.median), when: 'monthly', account: '고정지출 통장' });
  const liv = median(months.map((m) => groupTotal(bm.get(m), 'living')));
  items.push({ id: uid('l'), group: 'living', name: '생활비', amount: Math.round(liv / 10) * 10, when: 'monthly', account: '생활비 통장' });

  const cash = snapshot ? won2man(snapshot.assets.filter((a) => /입출금/.test(a.group)).reduce((a, x) => a + x.amount, 0)) : 0;
  const loans = (snapshot?.loans || []).map(loanFromSnapshot);
  const monthlyOut = Math.round((items.filter((i) => i.group !== 'income').reduce((a, i) => a + i.amount, 0) + loans.reduce((a, l) => a + (l.payment || l.balance * l.rate / 1200), 0)) / 10) * 10;
  const budget = {};
  for (const s of labelStats(bm, months, 'living')) if (s.median >= 1) budget[s.label] = Math.round(s.median);
  const expensive = loans.filter((l) => l.type === 'bullet').sort((a, b) => b.rate - a.rate)[0];
  return {
    kind: 'money-plan', schema: 1, name: '우리집 돈 계획', start, horizon: 24, payday: 25,
    pools: [
      { id: 'cash', kind: 'cash', name: '여유 자금', balance: Math.round(cash) },
      { id: 'emergency', kind: 'emergency', name: '비상금', balance: 0, target: monthlyOut * 3 },
      { id: 'invest', kind: 'invest', name: '장기 투자', balance: 0 },
    ],
    loans, items, events: [],
    sweep: { on: true, floor: 100, min: 50, unit: 10, lookahead: 12, targets: [{ pool: 'emergency', upTo: monthlyOut * 3 }, ...(expensive ? [{ loan: expensive.id }] : []), { pool: 'invest' }] },
    goals: [{ id: uid('g'), name: '비상금 (3개월 지출)', pool: 'emergency', target: monthlyOut * 3 }],
    budget, rules: [], manualAssets: [], pages: [],
  };
}
