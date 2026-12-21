import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longTerm } from '../js/longterm.js';
import { compareToSurvey, sizeIn } from '../js/benchmark.js';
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

test('compare with the survey average by category name; gifts and insurance are left out', () => {
  const row = (d, c1, amt) => ({ d, t: '', type: '지출', c1, c2: '', memo: '', amt, pay: '', src: 'ledger' });
  const tx = [row('2030-01-03', '식비', -1000000), row('2030-01-04', '생활용품', -600000), row('2030-01-05', '보험료', -300000), row('2030-01-06', '축하선물', -100000)];
  const c = compareToSurvey(tx, [], ['2030-01']);
  const by = Object.fromEntries(c.rows.map((r) => [r.id, r]));
  assert.equal(by.food.ours, 100);
  assert.equal(by.goods.ours, 60);
  assert.equal(by.goods.verdict, 'more');
  assert.equal(by.food.verdict, 'less');
  assert.equal(Math.round(c.leftOut.total), 40);
  assert.equal(c.avg, 496.1); // no family size set: 4 people
});

test('family size per month mixes the survey averages', () => {
  const household = [{ from: '2028-01', size: 2 }, { from: '2029-05', size: 3 }, { from: '2030-02', size: 4 }];
  assert.equal(sizeIn(household, '2027-06'), 2);
  assert.equal(sizeIn(household, '2030-01'), 3);
  assert.equal(sizeIn(household, '2030-02'), 4);
  assert.equal(sizeIn([], '2030-02'), 4);
  assert.equal(sizeIn([{ from: '2030-01', size: 7 }], '2030-02'), 5);
  const months = ['2030-01', '2030-02', '2030-03', '2030-04'];
  const c = compareToSurvey([], [], months, household);
  assert.deepEqual(c.sizes, [[4, 3], [3, 1]]);
  assert.ok(Math.abs(c.avg - (396.0 + 3 * 496.1) / 4) < 1e-9);
  assert.ok(Math.abs(c.rows.find((r) => r.id === 'edu').avg - (25.7 + 3 * 65.2) / 4) < 1e-9);
});

test('plan judgments speak about the year, the bonus and a bullet loan', () => {
  const plan = demoPlan(new Date(2030, 0, 15));
  const v = planJudgment(plan, project(plan), null);
  assert.ok(v.length >= 1);
  assert.ok(v.every((x) => /요\.$/.test(x.text)));
  assert.equal(josa('성과급', '이', '가'), '성과급이');
  assert.equal(josa('보너스', '이', '가'), '보너스가');
});

test('money the plan leaves out: listed, split in order, and the judgment does not lean on it', async () => {
  const { uncounted, splitWindfall } = await import('../js/windfall.js');
  const plan = demoPlan(new Date(2030, 0, 15));
  const year = Number(plan.start.slice(0, 4));
  plan.items.push({ id: 'b', group: 'income', name: '보너스', amount: 0, when: { 4: 1000 }, off: true });
  assert.deepEqual(uncounted(plan, year).map((x) => [x.name, x.amount]), [['보너스', 1000]]);
  const sp = splitWindfall([{ name: 'a', kind: 'gap' }, { name: 'b', kind: 'amount', amount: 300 }, { name: 'c', kind: 'rest' }], 1000, 600);
  assert.deepEqual(sp.steps.map((s) => s.use), [600, 300, 100]);
  assert.equal(sp.left, 0);
  assert.deepEqual(splitWindfall([{ name: 'a', kind: 'gap' }], 200, 600).steps[0].use, 200);
  const v = planJudgment(plan, project(plan), null).map((x) => x.text).join(' ');
  assert.ok(v.includes('보너스'), v);
  assert.ok(!v.includes('보너스가 약'), v);
});

test('a short year that only saves too much says so', () => {
  const plan = demoPlan(new Date(2030, 0, 15));
  plan.items.push({ id: 'big', group: 'saving', name: '저축 크게', amount: 200, when: 'monthly' });
  const proj = project(plan);
  const net = proj.rows.slice(0, 12).reduce((a, r) => a + r.regular, 0);
  const v = planJudgment(plan, proj, null).map((x) => x.text);
  if (net < 0) assert.ok(v.some((t) => t.startsWith('생활비, 고정지출, 이자는 매달 수입으로 맞아요')), v.join('\n'));
  assert.ok(net < 0, String(net));
});
