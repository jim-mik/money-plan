// Banksalad (뱅크샐러드) Excel export -> transactions + a snapshot of assets, loans, investments, insurance.
// The export's first section (고객정보: name, age, credit score, e-mail) is never read.

import { readXlsx } from './xlsx.js';

const TX_COLS = { 날짜: 'd', 시간: 't', 타입: 'type', 대분류: 'c1', 소분류: 'c2', 내용: 'memo', 금액: 'amt', 화폐: 'cur', 결제수단: 'pay', 메모: 'note' };

const clean = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const num = (v) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, '')) || 0);

function parseTx(rows) {
  const hi = rows.findIndex((r) => r.includes('날짜') && r.includes('금액'));
  if (hi < 0) return [];
  const idx = {};
  rows[hi].forEach((h, i) => { if (TX_COLS[clean(h)]) idx[TX_COLS[clean(h)]] = i; });
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const d = clean(r[idx.d]);
    if (!/^\d{4}-\d{2}-\d{2}/.test(d)) continue;
    out.push({
      d: d.slice(0, 10),
      t: clean(r[idx.t]).slice(0, 8),
      type: clean(r[idx.type]),
      c1: clean(r[idx.c1]),
      c2: clean(r[idx.c2]),
      memo: clean(r[idx.memo]),
      amt: Math.round(num(r[idx.amt])),
      pay: clean(r[idx.pay]),
      note: clean(r[idx.note]),
    });
  }
  return out;
}

// Find "N.제목" section starts in the summary sheet.
function sections(rows) {
  const s = [];
  rows.forEach((r, i) => {
    const first = r.find((v) => v != null && v !== '');
    if (typeof first === 'string' && /^\d+\.\S/.test(first.trim())) s.push({ title: first.trim().replace(/^\d+\./, ''), row: i });
  });
  return s;
}

function headerMap(row) {
  const m = {};
  row.forEach((h, i) => { if (h != null && h !== '') m[clean(h)] = i; });
  return m;
}

function table(rows, start, end, need) {
  let hi = -1;
  for (let i = start; i < end; i++) if (need.every((n) => rows[i].some((v) => clean(v) === n))) { hi = i; break; }
  if (hi < 0) return { head: {}, body: [] };
  const body = [];
  for (let i = hi + 1; i < end; i++) {
    const r = rows[i];
    if (!r.some((v) => v != null && v !== '')) continue;
    if (r.some((v) => /^총계$|^총자산$/.test(clean(v)))) break;
    body.push(r);
  }
  return { head: headerMap(rows[hi]), body };
}

function parseSummary(rows) {
  const secs = sections(rows);
  const range = (name) => {
    const k = secs.findIndex((s) => s.title.includes(name));
    if (k < 0) return null;
    return [secs[k].row, k + 1 < secs.length ? secs[k + 1].row : rows.length];
  };
  const snap = { assets: [], debts: [], invest: [], loans: [], insurance: [] };

  const fr = range('재무현황');
  if (fr) {
    // Two side-by-side blocks: 자산 (항목, 상품명, 금액) and 부채 (항목, 상품명, 금액).
    let hi = -1;
    for (let i = fr[0]; i < fr[1]; i++) if (rows[i].filter((v) => clean(v) === '항목').length >= 2) { hi = i; break; }
    if (hi >= 0) {
      const h = rows[hi].map(clean);
      const a = { g: h.indexOf('항목'), n: h.indexOf('상품명'), v: h.indexOf('금액') };
      const b = { g: h.indexOf('항목', a.g + 1), n: h.indexOf('상품명', a.n + 1), v: h.indexOf('금액', a.v + 1) };
      let ga = '', gb = '';
      for (let i = hi + 1; i < fr[1]; i++) {
        const r = rows[i];
        if (clean(r[a.g]) === '총자산' || clean(r[a.g]) === '순자산') break;
        if (clean(r[a.g])) ga = clean(r[a.g]);
        if (clean(r[b.g])) gb = clean(r[b.g]);
        if (clean(r[a.n])) snap.assets.push({ group: ga, name: clean(r[a.n]), amount: num(r[a.v]) });
        if (b.g >= 0 && clean(r[b.n])) snap.debts.push({ group: gb, name: clean(r[b.n]), amount: num(r[b.v]) });
      }
    }
  }
  const ir = range('투자현황');
  if (ir) {
    const t = table(rows, ir[0], ir[1], ['상품명', '평가금액']);
    for (const r of t.body) {
      const name = clean(r[t.head['상품명']]);
      if (!name) continue;
      snap.invest.push({
        kind: clean(r[t.head['투자상품종류']]), org: clean(r[t.head['금융사']]), name,
        cost: num(r[t.head['투자원금']]), value: num(r[t.head['평가금액']]), ret: num(r[t.head['수익률']]),
      });
    }
  }
  const lr = range('대출현황');
  if (lr) {
    const t = table(rows, lr[0], lr[1], ['상품명', '대출잔액']);
    for (const r of t.body) {
      const name = clean(r[t.head['상품명']]);
      if (!name) continue;
      snap.loans.push({
        kind: clean(r[t.head['대출종류']]), org: clean(r[t.head['금융사']]), name,
        principal: num(r[t.head['대출원금']]), balance: num(r[t.head['대출잔액']]), rate: num(r[t.head['대출금리']]),
        start: clean(r[t.head['대출신규일']]), end: clean(r[t.head['대출만기일']]),
      });
    }
  }
  const pr = range('보험현황');
  if (pr) {
    const t = table(rows, pr[0], pr[1], ['보험명', '계약상태']);
    for (const r of t.body) {
      const name = clean(r[t.head['보험명']]);
      if (!name) continue;
      snap.insurance.push({
        org: clean(r[t.head['금융사']]), name, status: clean(r[t.head['계약상태']]),
        paid: num(r[t.head['총납입금']]), start: clean(r[t.head['계약일자']]), end: clean(r[t.head['만기일자']]),
      });
    }
  }
  return snap;
}

// "2024-03-10~2025-03-10.xlsx" -> ['2024-03-10', '2025-03-10']
export function rangeFromName(name) {
  const m = String(name || '').match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/);
  return m ? [m[1], m[2]] : null;
}

export async function parseBanksalad(buf, fileName = '') {
  const { sheets } = await readXlsx(buf);
  const txSheet = sheets.find((s) => s.name.includes('가계부')) || sheets.find((s) => s.rows.some((r) => r.includes('날짜') && r.includes('금액')));
  const sumSheet = sheets.find((s) => s.name.includes('현황'));
  if (!txSheet && !sumSheet) throw new Error('뱅크샐러드 내보내기 파일이 아닙니다 (가계부 내역 시트 없음)');
  const tx = txSheet ? parseTx(txSheet.rows) : [];
  const dates = tx.map((x) => x.d).sort();
  const range = rangeFromName(fileName) || (dates.length ? [dates[0], dates[dates.length - 1]] : null);
  const snapshot = sumSheet ? parseSummary(sumSheet.rows) : null;
  if (snapshot) snapshot.asof = range ? range[1] : '';
  return { tx, range, snapshot };
}

// New export replaces everything it covers: drop old rows inside [from, to], add the new ones.
export function mergeTx(old, incoming, range) {
  const [from, to] = range;
  const kept = (old || []).filter((x) => x.d < from || x.d > to);
  return kept.concat(incoming).sort((a, b) => (a.d + a.t < b.d + b.t ? 1 : -1));
}
