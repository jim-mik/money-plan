import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLedgerRows } from '../js/ledger.js';
import { classify, byMonth, fullMonths, filterPerson, yearlyPattern, yearAverages } from '../js/tx.js';

// Made-up rows in the 편한가계부 export layout.
const HEAD = ['날짜', '자산', '분류', '소분류', '내용', 'KRW', '수입/지출', '태그', '메모', '금액', '화폐', '자산'];
const row = (d, acct, c1, c2, memo, krw, kind) => [d, acct, c1, c2, memo, krw, kind, '', '', String(krw), 'KRW', krw];

test('parse a 편한가계부 sheet', () => {
  const rows = [HEAD,
    row('2030-01-05', '[A] 카드', '식비', '', '마트', 52000, '지출'),
    row('2030-01-06', '[A] 통장', '[A] 대출', '', '', 300000, '이체출금'),
    row('2030-01-25', '[B] 통장', '[B] 회사', '', '급여', 3000000, '수입'),
    row('2030-01-26', '[A] 카드', '식비', '', '환불', -12000, '지출'),
    row('2031-09-09', '[A] 카드', '식비', '', '날짜 오타', 1000, '지출'),
    ['합계', '', '', '', '', '', '', '', '', '', '', '']];
  const r = parseLedgerRows(rows, { today: '2030-12-31' });
  assert.equal(r.tx.length, 4);
  assert.equal(r.future, 1);
  assert.deepEqual(r.range, ['2030-01-05', '2030-01-26']);
  const tr = r.tx.find((t) => t.type === '이체');
  assert.equal(tr.amt, -300000);
  assert.equal(tr.c2, '[A] 대출'); // the other account
  assert.equal(r.tx.find((t) => t.memo === '환불').amt, 12000); // a negative 지출 is a refund
  assert.equal(r.tx.find((t) => t.type === '수입').amt, 3000000);
  assert.throws(() => parseLedgerRows([['날짜', '시간', '타입', '금액']]));
});

test('ledger rows use their own default rules, people split rows by account', () => {
  const L = (c1, c2, type = '지출', pay = '[A] 카드') => ({ d: '2030-01-01', t: '', c1, c2, memo: '', pay, type, amt: -10000, src: 'ledger' });
  assert.equal(classify(L('잔액수정', '')).group, 'ignore');
  assert.equal(classify({ ...L('증여', ''), type: '수입', amt: 10000000 }).group, 'ignore');
  assert.deepEqual([classify(L('주거', '대출이자')).group, classify(L('주거', '대출이자')).label], ['loan', '대출 이자']);
  assert.deepEqual([classify(L('비정기지출(연간)', '여행')).group, classify(L('비정기지출(연간)', '여행')).label], ['yearly', '여행']);
  assert.deepEqual([classify(L('고정지출', '보험료')).group, classify(L('고정지출', '보험료')).label], ['fixed', '보험료']);
  assert.deepEqual([classify(L('식비', '')).group, classify(L('식비', '')).label], ['living', '식비']);
  assert.equal(classify(L('이체', '[A] 대출', '이체')).group, 'transfer');
  // a plan rule limited to one source does not touch the other
  const rules = [{ c2: '여행', group: 'living', label: '여행', src: 'banksalad' }];
  assert.equal(classify(L('비정기지출(연간)', '여행'), rules).group, 'yearly');
  const people = [{ id: 'a', name: '가', match: '^\\[A\\]' }, { id: 'b', name: '나', match: '^\\[B\\]' }];
  const tx = [L('식비', ''), L('식비', '', '지출', '[B] 통장'), L('식비', '', '지출', '상품권')];
  assert.equal(filterPerson(tx, people, 'a').length, 1);
  assert.equal(filterPerson(tx, people, 'other').length, 1);
  assert.equal(filterPerson(tx, people, 'all').length, 3);
});

test('yearly pattern over full years', () => {
  const tx = [];
  for (const y of ['2030', '2031']) {
    for (let m = 1; m <= 12; m++) tx.push({ d: `${y}-${String(m).padStart(2, '0')}-01`, t: '', c1: '식비', c2: '', memo: '', pay: '', type: '지출', amt: -1000000, src: 'ledger' });
    tx.push({ d: `${y}-09-10`, t: '', c1: '비정기지출(연간)', c2: '명절', memo: '', pay: '', type: '지출', amt: -400000, src: 'ledger' });
  }
  tx.push({ d: '2031-03-03', t: '', c1: '비정기지출(연간)', c2: '가전', memo: '', pay: '', type: '지출', amt: -900000, src: 'ledger' });
  const bm = byMonth(tx);
  const months = fullMonths(tx, ['2030-01-01', '2031-12-31']);
  const p = yearlyPattern(bm, months);
  assert.deepEqual(p.years, ['2030', '2031']);
  assert.equal(p.grid['2031'][8], 40);
  const holiday = p.labels.find((l) => l.label === '명절');
  assert.deepEqual([holiday.median, holiday.usual], [40, [9]]);
  const tv = p.labels.find((l) => l.label === '가전');
  assert.deepEqual([tv.median, tv.usual], [45, [3]]); // one year of two: median of 0 and 90, month counted at half the years
  const a = yearAverages(bm, months);
  assert.equal(Math.round(a[0].living), 100);
  assert.equal(Math.round(a[1].yearly * 12), 130);
});

test('the year in progress counts once it has eleven months', () => {
  const tx = [];
  for (let m = 1; m <= 11; m++) tx.push({ d: `2032-${String(m).padStart(2, '0')}-01`, t: '', c1: '비정기지출(연간)', c2: '명절', memo: '', pay: '', type: '지출', amt: -100000, src: 'ledger' });
  tx.push({ d: '2032-11-30', t: '', c1: '식비', c2: '', memo: '', pay: '', type: '지출', amt: -1000, src: 'ledger' });
  const bm = byMonth(tx);
  const months = fullMonths(tx, ['2032-01-01', '2032-12-19']);
  assert.equal(yearlyPattern(bm, months).years.length, 0);
  const p = yearlyPattern(bm, months, 'yearly', { minMonths: 11 });
  assert.deepEqual([p.years, p.short], [['2032'], { 2032: 11 }]);
});
