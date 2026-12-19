// 편한가계부 (the Korean household-ledger app) Excel export: one sheet with 날짜, 자산, 분류, 소분류, 내용, KRW,
// 수입/지출 (수입, 지출, 이체출금), 태그, 메모, 금액, 화폐, 자산. It is a family's own book, partly typed by hand, so it can
// miss or misdate rows: the app uses it for patterns across years (which months, about how much), not exact totals.
// Rows become the same shape as Banksalad rows, with src: 'ledger'.

import { readXlsx } from './xlsx.js';

const COLS = { 날짜: 'd', 자산: 'acct', 분류: 'c1', 소분류: 'c2', 내용: 'memo', KRW: 'krw', '수입/지출': 'kind', 금액: 'amt' };
const s = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

function headerIndex(row) {
  const idx = {};
  row.forEach((v, i) => {
    const k = COLS[s(v)];
    if (k && idx[k] == null) idx[k] = i; // the export has 자산 twice; the first is the account
  });
  return idx.d != null && idx.kind != null && idx.acct != null && (idx.krw != null || idx.amt != null) ? idx : null;
}

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const idx = headerIndex(rows[i] || []);
    if (idx) return { at: i, idx };
  }
  return null;
}

// The sheet holding a 편한가계부 export, or null.
export function ledgerSheet(wb) {
  return wb.sheets.find((sh) => findHeader(sh.rows)) || null;
}

// rows: one sheet as arrays. today ('YYYY-MM-DD'): rows dated later are typos in the book and are left out.
export function parseLedgerRows(rows, { today } = {}) {
  const h = findHeader(rows);
  if (!h) throw new Error('편한가계부 엑셀이 아니에요');
  const { idx } = h;
  const tx = [];
  let future = 0, skipped = 0;
  for (const r of rows.slice(h.at + 1)) {
    if (!r || !r.length) continue;
    const d = s(r[idx.d]).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { skipped++; continue; }
    if (today && d > today) { future++; continue; }
    const kind = s(r[idx.kind]);
    const raw = Number(r[idx.krw] ?? r[idx.amt]);
    if (!Number.isFinite(raw)) { skipped++; continue; }
    const won = Math.round(raw);
    const base = { d, t: '', c1: s(r[idx.c1]), c2: s(r[idx.c2]), memo: s(r[idx.memo]).slice(0, 60), pay: s(r[idx.acct]), src: 'ledger' };
    if (kind === '수입') tx.push({ ...base, type: '수입', amt: won });
    else if (kind === '지출') tx.push({ ...base, type: '지출', amt: -won }); // a negative 지출 is a refund
    else if (kind.startsWith('이체')) {
      // In a transfer, 분류 holds the other account.
      const into = kind === '이체입금';
      tx.push({ ...base, type: '이체', c1: '이체', c2: base.c1, memo: base.memo || base.c1, amt: into ? won : -won });
    } else skipped++;
  }
  tx.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  const range = tx.length ? [tx[tx.length - 1].d, tx[0].d] : null;
  return { tx, range, future, skipped };
}

export async function parseLedger(buf, { today } = {}) {
  const sheet = ledgerSheet(await readXlsx(buf));
  if (!sheet) throw new Error('편한가계부 엑셀이 아니에요');
  return parseLedgerRows(sheet.rows, { today });
}
