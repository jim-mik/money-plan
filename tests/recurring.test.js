import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recurring, categoryDetail, payeeKey } from '../js/recurring.js';
import { fullMonths } from '../js/tx.js';

// Made-up rows: two full years plus, a steady bill, a groceries store with swinging amounts, a tax in July
// each year, a yearly category spread over random months, and a one-off.
const row = (d, memo, amt, c1 = '식비', c2 = '', type = '지출') => ({ d, t: '', type, c1, c2, memo, amt, pay: '카드', src: 'ledger', from: 'ledger', who: 'a' });
const tx = [];
for (const y of [2030, 2031]) {
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    tx.push(row(`${y}-${mm}-05`, '아파트 관리비', -300000, '주거', '관리비'));
    tx.push(row(`${y}-${mm}-10`, '동네마트', -(50000 + ((m * 37) % 9) * 40000)));
  }
  tx.push(row(`${y}-07-15`, '지방세', -360000, '비정기지출(연간)', '세금'));
  tx.push(row(`${y}-0${y === 2030 ? 3 : 8}-20`, '가전가게', -900000, '비정기지출(연간)', '가전'));
}
tx.push(row('2030-05-01', '산후조리원', -2000000, '비정기지출(연간)', '출산'));

test('sort recurring spending into monthly, yearly and now and then', () => {
  const months = fullMonths(tx, ['2030-01-01', '2031-12-31']);
  const r = recurring(tx, [], months);
  const m = r.monthly.find((g) => g.label === '관리비');
  assert.ok(m && Math.abs(m.perMonth - 30) < 0.01);
  assert.equal(r.monthly.some((g) => g.label === '식비'), false); // the swinging store is not a bill
  const tax = r.yearly.find((g) => g.label === '세금');
  assert.deepEqual([tax.perYear, tax.usual], [36, [7]]);
  const tv = r.occasional.find((g) => g.label === '가전');
  assert.equal(tv.perYear, 90);
  assert.equal([...r.yearly, ...r.occasional].some((g) => g.label === '출산'), false); // one year only
  assert.ok(tax.examples.length >= 2);
});

test('category detail lists payees and recent rows', () => {
  const months = ['2031-01', '2031-02'];
  const d = categoryDetail(tx, [], months, 'living');
  assert.equal(d['식비'].payees[0].name, '동네마트');
  assert.equal(d['식비'].payees[0].n, 2);
  assert.equal(d['식비'].examples[0].d, '2031-02-10');
  assert.equal(payeeKey('(주)비바리퍼블리카 0123'), payeeKey('비바리퍼블리카'));
});
