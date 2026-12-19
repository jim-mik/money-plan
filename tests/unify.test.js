import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unify } from '../js/unify.js';
import { classify, filterPerson } from '../js/tx.js';

// Made-up rows. Book accounts carry [A] / [B]; Banksalad rows carry their owner in who.
const people = [{ id: 'a', name: '가', match: '^\\[A\\]' }, { id: 'b', name: '나', match: '^\\[B\\]' }];
const L = (d, pay, c1, c2, amt, type = '지출', memo = '') => ({ d, t: '', type, c1, c2, memo, amt, pay, src: 'ledger' });
const K = (d, who, memo, amt, c1 = '식사', c2 = '', type = '지출', pay = '카드1') => ({ d, t: '12:00:00', type, c1, c2, memo, amt, pay, who });

test('join a book and Banksalad into one history', () => {
  const ledger = [
    L('2030-01-01', '[A] 카드', '식비', '', -12000),                 // same day as Banksalad
    L('2030-01-03', '[A] 카드', '생활용품', '', -8000),              // Banksalad two days later
    L('2030-01-04', '[A] 카드', '식비', '', -5000),                  // no Banksalad row: typo in a covered account
    L('2030-01-05', '[A] 현금', '식비', '', -7000),                  // cash: Banksalad cannot see it
    L('2029-12-01', '[A] 카드', '식비', '', -9000),                  // before Banksalad starts
    L('2030-01-06', '[A] 카드', '식비', '', -3000),
    L('2030-01-07', '[A] 카드', '식비', '', -4000),
    L('2030-01-08', '[A] 카드', '식비', '', -6000),
    L('2030-01-09', '[B] 카드', '식비', '', -2000),                  // B's book row, only A's Banksalad has 2000
  ];
  const bank = [
    K('2030-01-01', 'a', '분식집', -12000), K('2030-01-05', 'a', '마트', -8000, '생활'),
    K('2030-01-06', 'a', '분식집', -3000), K('2030-01-07', 'a', '분식집', -4000), K('2030-01-08', 'a', '분식집', -6000),
    K('2030-01-09', 'a', '편의점', -2000, '식사'),
    K('2030-01-10', 'a', '분식집', -11000),                          // not in the book: category learned from 분식집
    K('2030-01-12', 'a', '지하철', -1500, '교통'),                    // not in the book, nothing to learn from
  ];
  const imports = [{ who: 'a', from: '2030-01-01', to: '2030-01-31' }, { who: 'b', from: '2030-01-01', to: '2030-01-31' }];
  const { rows, stats } = unify(bank, ledger, { people, imports });
  const at = (d, amt) => rows.filter((r) => r.d === d && r.amt === amt);
  assert.equal(at('2030-01-01', -12000).length, 1);
  assert.deepEqual([at('2030-01-01', -12000)[0].c1, at('2030-01-01', -12000)[0].memo, at('2030-01-01', -12000)[0].from], ['식비', '분식집', 'both']);
  assert.equal(at('2030-01-05', -8000)[0].c1, '생활용품'); // matched across two days, book category kept
  assert.equal(at('2030-01-04', -5000).length, 0);        // dropped
  assert.equal(at('2030-01-05', -7000)[0].from, 'ledger'); // cash kept
  assert.equal(at('2029-12-01', -9000)[0].from, 'ledger'); // before Banksalad
  assert.equal(at('2030-01-10', -11000)[0].c1, '식비');    // learned
  assert.equal(at('2030-01-12', -1500)[0].src, undefined); // left in Banksalad's categories
  // B's book row must not pair with A's Banksalad row; both stay (B's account has no Banksalad cover)
  assert.equal(at('2030-01-09', -2000).length, 2);
  assert.equal(stats.dropped, 1);
  assert.equal(filterPerson(rows, people, 'b').length, 1);
  // the Banksalad-side rule still reaches a Banksalad row that took a book category, not a book-only row
  const rule = [{ match: '분식집', group: 'fixed', label: '단골', src: 'banksalad' }];
  assert.equal(classify(at('2030-01-10', -11000)[0], rule).label, '단골');
  assert.equal(classify(at('2030-01-05', -7000)[0], rule).group, 'living');
});

test('one record alone passes through', () => {
  const b = [K('2030-01-01', 'a', 'x', -1000)];
  assert.equal(unify(b, []).rows[0].from, 'bank');
  const l = [L('2030-01-01', '[A] 카드', '식비', '', -1000)];
  assert.equal(unify([], l, { people }).rows[0].who, 'a');
});
