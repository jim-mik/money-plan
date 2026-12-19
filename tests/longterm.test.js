import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longTerm } from '../js/longterm.js';
import { compareToSurvey } from '../js/benchmark.js';
import { planJudgment } from '../js/judge.js';
import { project } from '../js/plan.js';
import { demoPlan } from '../js/demo.js';
import { josa } from '../js/util.js';

// Textbook loans: an annuity, a bullet line and an interest-free installment loan.
const loans = [
  { id: 'h', name: '집', type: 'annuity', balance: 30000, rate: 4, payment: 143.2246 },
  { id: 'c', name: '신용', type: 'bullet', balance: 1200, rate: 6 },
  { id: 'f', name: '가족', type: 'installment', balance: 600, rate: 0, payment: 50 },
];

test('long-run debt: a bullet line never ends unless paid; paying it later costs its interest', () => {
  const never = longTerm(loans, { start: '2030-01' });
  assert.equal(never.debtFree, null);
  assert.equal(never.payoff.f, '2030-12');
  const now = longTerm(loans, { start: '2030-01', lump: { loan: 'c', month: '2030-01' } });
  const later = longTerm(loans, { start: '2030-01', lump: { loan: 'c', month: '2031-01' } });
  assert.equal(now.payoff.h, '2059-12');
  assert.ok(Math.abs(later.interest - now.interest - 1200 * 0.06) < 0.01); // one more year of 6% on 1,200
  const extra = longTerm(loans, { start: '2030-01', lump: { loan: 'c', month: '2030-01' }, extra: 50 });
  assert.ok(extra.debtFree < now.debtFree && extra.interest < now.interest);
});

test('compare with the 4-person average by category name; gifts and insurance are left out', () => {
  const row = (d, c1, amt) => ({ d, t: '', type: '지출', c1, c2: '', memo: '', amt, pay: '', src: 'ledger' });
  const tx = [row('2030-01-03', '식비', -1000000), row('2030-01-04', '생활용품', -600000), row('2030-01-05', '보험료', -300000), row('2030-01-06', '축하선물', -100000)];
  const c = compareToSurvey(tx, [], ['2030-01']);
  const by = Object.fromEntries(c.rows.map((r) => [r.id, r]));
  assert.equal(by.food.ours, 100);
  assert.equal(by.goods.ours, 60);
  assert.equal(by.goods.verdict, 'more');
  assert.equal(by.food.verdict, 'less');
  assert.equal(Math.round(c.leftOut.total), 40);
});

test('plan judgments speak about the year, the bonus and a bullet loan', () => {
  const plan = demoPlan(new Date(2030, 0, 15));
  const v = planJudgment(plan, project(plan), null);
  assert.ok(v.length >= 1);
  assert.ok(v.every((x) => /요\.$/.test(x.text)));
  assert.equal(josa('성과급', '이', '가'), '성과급이');
  assert.equal(josa('보너스', '이', '가'), '보너스가');
});
