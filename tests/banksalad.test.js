import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseBanksalad, mergeTx, rangeFromName } from '../js/banksalad.js';
import { starterPlan } from '../js/starter.js';

const buf = await readFile(new URL('./fixtures/sample.xlsx', import.meta.url));

test('reads transactions with dates, times and escaped text', async () => {
  const r = await parseBanksalad(buf, '2026-02-01~2026-03-31.xlsx');
  assert.deepEqual(r.range, ['2026-02-01', '2026-03-31']);
  assert.equal(r.tx.length, 3);
  const food = r.tx.find((x) => x.c1 === '식비');
  assert.equal(food.d, '2026-03-02');
  assert.equal(food.t, '12:30:05');
  assert.equal(food.memo, '김밥 & 라면 <분식>');
  assert.equal(food.amt, -8500);
  assert.equal(r.tx.find((x) => x.type === '수입').note, '3월');
});

test('reads the summary sheet but never the customer section', async () => {
  const r = await parseBanksalad(buf, 'x.xlsx');
  const s = r.snapshot;
  assert.equal(s.assets.length, 3);
  assert.deepEqual(s.assets[1], { group: '자유입출금 자산', name: '파킹통장', amount: 500000 });
  assert.equal(s.debts.length, 2);
  assert.equal(s.invest[0].value, 7000000);
  assert.equal(s.loans[0].rate, 3.9);
  assert.equal(s.loans[0].end, '2054-03-01');
  assert.equal(s.insurance[0].start, '2022-02-25');
  assert.ok(!JSON.stringify(r).includes('홍길동'));
});

test('a new export replaces the days it covers', () => {
  const old = [{ d: '2026-01-10', t: '', amt: 1 }, { d: '2026-02-10', t: '', amt: 2 }];
  const neu = [{ d: '2026-02-11', t: '', amt: 3 }];
  const m = mergeTx(old, neu, ['2026-02-01', '2026-02-28']);
  assert.deepEqual(m.map((x) => x.amt).sort(), [1, 3]);
  assert.equal(rangeFromName('뱅샐 2024-03-10 ~ 2025-03-10.xlsx')[1], '2025-03-10');
});

test('starter plan from an export alone', async () => {
  const r = await parseBanksalad(buf, '2026-02-01~2026-03-31.xlsx');
  const p = starterPlan(r.tx, r.snapshot, r.range);
  assert.equal(p.loans.length, 1);
  assert.equal(p.loans[0].type, 'annuity');
  assert.ok(p.loans[0].payment > 100);
  assert.equal(p.pools[0].balance, 173);
});
