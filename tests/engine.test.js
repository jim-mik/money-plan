import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, amountIn, parseWhen, formatWhen, goalStatus } from '../js/plan.js';
import { annuityPayment, monthsLeft, prepayEffect, step } from '../js/loans.js';
import { addMonths, monthDiff, fmt } from '../js/util.js';
import { demoPlan } from '../js/demo.js';
import { classify, byMonth, fullMonths, sparseMonths } from '../js/tx.js';
import { encryptJSON, decryptJSON } from '../js/crypt.js';
import { render } from '../js/md.js';

test('months', () => {
  assert.equal(addMonths('2027-11', 3), '2028-02');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(monthDiff('2027-01', '2049-12'), 275);
});

test('when parsing round-trips', () => {
  assert.equal(parseWhen('매월'), 'monthly');
  assert.deepEqual(parseWhen('4,8'), [4, 8]);
  assert.deepEqual(parseWhen('6:15, 9:36'), { 6: 15, 9: 36 });
  assert.equal(parseWhen('2027-04'), '2027-04');
  assert.equal(formatWhen({ 6: 15, 9: 36 }), '6:15, 9:36');
  assert.equal(amountIn({ amount: 10, when: [4, 8] }, '2027-08'), 10);
  assert.equal(amountIn({ amount: 0, when: { 6: 15 } }, '2027-06'), 15);
  assert.equal(amountIn({ amount: 10, when: 'monthly', to: '2027-02' }, '2027-03'), 0);
  assert.equal(amountIn({ amount: 10, when: '2027-04' }, '2027-04'), 10);
});

test('annuity math matches a known mortgage', () => {
  // 3억, 4%, 30 years -> about 143.2만 a month (textbook value 1,432,246원)
  const p = annuityPayment(30000, 4, 360);
  assert.ok(Math.abs(p - 143.2246) < 0.001, String(p));
  assert.equal(monthsLeft(30000, 4, p), 360);
  const s = step({ type: 'annuity', rate: 4, payment: p }, 30000);
  assert.ok(Math.abs(s.interest - 100) < 1e-9);
  const bullet = step({ type: 'bullet', rate: 6 }, 5000);
  assert.ok(Math.abs(bullet.pay - 25) < 1e-9);
  const e = prepayEffect({ type: 'bullet', rate: 6, feeRate: 0.04 }, 5000, 1000);
  assert.ok(Math.abs(e.fee - 0.4) < 1e-9);
  assert.ok(Math.abs(e.interestPerYear - 60) < 1e-9);
});

test('projection keeps enough cash and never goes negative on the demo', () => {
  const plan = demoPlan(new Date(2027, 0, 15));
  const p = project(plan);
  assert.equal(p.rows.length, 24);
  for (const r of p.rows) assert.ok(r.cashEnd >= -0.01, `${r.ym} ${r.cashEnd}`);
  // money is conserved: cash change = net - sweep
  for (const r of p.rows) assert.ok(Math.abs(r.cashEnd - r.cashStart - (r.net - r.sweep)) < 1e-6, r.ym);
  // the emergency fund fills before the credit loan gets extra payments
  const firstLoanSweep = p.rows.find((r) => r.lines.some((l) => l.group === 'sweep' && l.loanId));
  if (firstLoanSweep) assert.ok(firstLoanSweep.pools.emergency >= 1200 - 1e-6);
  const g = goalStatus(plan, p);
  assert.equal(g.length, 2);
});

test('sweep off leaves cash alone', () => {
  const plan = demoPlan(new Date(2027, 0, 15));
  const p = project(plan, { sweep: false });
  assert.ok(p.rows.every((r) => r.sweep === 0));
});

test('prepay event from outside lowers the loan but not cash', () => {
  const plan = demoPlan(new Date(2027, 0, 15));
  plan.sweep.on = false;
  const before = project(plan).rows[0];
  plan.events.push({ id: 'x', month: plan.start, kind: 'prepay', loan: 'credit', amount: 1000, from: 'outside', on: true });
  const rows = project(plan).rows;
  const after = rows[0];
  assert.ok(Math.abs(after.loans.credit - (before.loans.credit - 1000)) < 1e-9);
  assert.ok(Math.abs(after.cashEnd - before.cashEnd) < 1e-9); // the fee is paid from the sale money
  assert.ok(Math.abs(after.fees - 0.5) < 1e-9);
  const before2 = (() => { plan.events.pop(); return project(plan).rows[1]; })();
  assert.ok(Math.abs(rows[1].cashEnd - before2.cashEnd - (1000 * 5.3 / 1200)) < 1e-9); // next month's interest is lower
});

test('classify uses plan rules first, then defaults', () => {
  const x = { d: '2026-05-30', type: '지출', c1: '금융', c2: '증권/투자', memo: '12345-00001', amt: -1234567, pay: '통장' };
  assert.equal(classify(x, []).group, 'transfer');
  assert.equal(classify(x, [{ match: '12345', group: 'loan', label: '주택담보대출' }]).label, '주택담보대출');
  assert.equal(classify({ ...x, c1: '식비', c2: '한식', memo: '식당' }).group, 'living');
  const shop = { d: '2027-01-10', type: '지출', c1: '쇼핑', c2: '', memo: '쇼핑몰', amt: -500000, pay: '카드' };
  const rule = [{ match: '쇼핑몰', amt: 500000, group: 'ignore', label: '돌려받은 물건' }];
  assert.equal(classify(shop, rule).group, 'ignore');
  assert.equal(classify({ ...shop, amt: -30000 }, rule).group, 'living');
  const bm = byMonth([x, { ...x, d: '2026-06-01' }], [{ match: '12345', group: 'loan', label: 'L' }]);
  assert.ok(Math.abs(bm.get('2026-05').loan.L - 123.4567) < 1e-9);
  assert.deepEqual(fullMonths([{ d: '2024-03-10' }, { d: '2024-04-05' }, { d: '2025-03-10' }], ['2024-03-10', '2025-03-10']), ['2024-04']);
});

test('encryption round-trips and rejects a wrong passphrase', async () => {
  const enc = JSON.parse(await encryptJSON({ a: 1, s: '한글' }, 'correct horse'));
  assert.equal(enc.kind, 'money-plan-enc');
  assert.deepEqual(await decryptJSON(enc, 'correct horse'), { a: 1, s: '한글' });
  await assert.rejects(() => decryptJSON(enc, 'wrong'));
});

test('markdown subset', () => {
  const h = render('# T\n\n| a | b |\n|---|---|\n| x | 1,234 |\n\n- [x] done\n  - sub\n\n[[tax|세금]] and **b**');
  assert.match(h, /<h2>T<\/h2>/);
  assert.match(h, /<td class="n">1,234<\/td>/);
  assert.match(h, /cb done/);
  assert.match(h, /href="#\/guide\/tax"/);
  assert.equal(fmt(28.68), '28.7');
  assert.equal(fmt(1234.4), '1,234');
});

test('export ranges wider than the data, and nearly empty files', () => {
  // A whole year asked for, but the accounts were linked on the 5th of its last month: that month is partial.
  const tx = [{ d: '2024-06-05' }, { d: '2024-07-10' }, { d: '2024-08-31' }];
  assert.deepEqual(fullMonths(tx, ['2024-01-01', '2024-08-31']), ['2024-07', '2024-08']);
  // Data from the first day of the range keeps the first month.
  assert.deepEqual(fullMonths([{ d: '2024-06-02' }, { d: '2024-07-10' }], ['2024-06-01', '2024-07-31']), ['2024-06', '2024-07']);
  const few = Array.from({ length: 26 }, (_, i) => ({ d: `2022-${String(1 + (i % 12)).padStart(2, '0')}-10` }));
  assert.equal(sparseMonths(few), 12);
  const many = Array.from({ length: 300 }, (_, i) => ({ d: `2024-0${1 + (i % 6)}-10` }));
  assert.equal(sparseMonths(many), 0);
});
