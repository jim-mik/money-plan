// 대출: each loan's balance, cost and payoff; the long run (when each loan ends, interest still to pay) under a
// chosen repayment month for a bullet loan and an extra amount each month; prepayment and target-date calculators.

import { state, projection } from '../store.js';
import { esc, fmt, money, monthLabel, addMonths, monthDiff, josa } from '../util.js';
import { LOAN_TYPES, prepayEffect, extraToFinish, payoffMonth, mrate } from '../loans.js';
import { lines } from '../charts.js';
import { longTerm } from '../longterm.js';

// Debt by year under three ways of paying, a table of when each loan ends and the interest still to pay.
function longView(plan, ls, bullet, month, extra) {
  const start = plan.start;
  const runs = [];
  if (bullet) {
    const at = month ? monthLabel(month) : '정한 달';
    runs.push({ name: `${at}에 ${bullet.name} 한 번에`, r: longTerm(ls, { start, lump: month ? { loan: bullet.id, month } : null }) });
    if (extra > 0) runs.push({ name: `그리고 매달 ${fmt(extra)}만 더`, r: longTerm(ls, { start, lump: month ? { loan: bullet.id, month } : null, extra }) });
    runs.push({ name: `지금 바로 ${bullet.name} 한 번에`, r: longTerm(ls, { start, lump: { loan: bullet.id, month: start } }), ref: true });
    // never repaid: counted over the same years as the others, so the interest compares
    const end = Math.max(...runs.map((x) => Number((x.r.debtFree || start).slice(0, 4))));
    runs.unshift({ name: `${bullet.name} 안 갚고 계속 연장`, r: longTerm(ls, { start, years: end - Number(start.slice(0, 4)) + 1 }), never: true });
  } else {
    runs.push({ name: '지금대로', r: longTerm(ls, { start }) });
    if (extra > 0) runs.push({ name: `매달 ${fmt(extra)}만 더`, r: longTerm(ls, { start, extra }) });
  }
  const y0 = Number(start.slice(0, 4));
  const y1 = Math.max(...runs.map((x) => (x.r.yearly.length ? x.r.yearly[x.r.yearly.length - 1].year : y0)));
  const years = [];
  for (let y = y0; y <= y1; y++) years.push(y);
  const series = runs.filter((x) => !x.ref).map((x) => ({ name: x.name, values: years.map((y) => x.r.yearly.find((e) => e.year === y)?.total ?? 0) }));
  let h = lines(years.map((y) => (y % 5 === 0 || y === y0 ? String(y) : '')), series, { every: 1, dots: false });
  h += '<div class="tw"><table><thead><tr><th></th><th>빚이 다 끝나는 때</th><th>앞으로 낼 이자</th></tr></thead><tbody>';
  for (const x of runs) h += `<tr><td>${esc(x.name)}</td><td>${x.r.debtFree ? monthLabel(x.r.debtFree) : x.never ? `${esc(bullet.name)}만 계속 남아요` : '50년 안에 안 끝나요'}</td><td class="n">${money(x.r.interest)}</td></tr>`;
  h += '</tbody></table></div>';
  if (bullet) {
    const now = runs.find((x) => x.ref).r.interest;
    const later = runs.find((x) => !x.never && !x.ref).r.interest;
    h += `<div class="info">${esc(josa(bullet.name, '을', '를'))} 지금 갚는 것보다 ${month ? monthLabel(month) : '그때'}에 갚으면 이자가 약 ${money(later - now)} 더 들어요. 그동안 갚을 돈이 주식으로 그만큼 넘게 불어나면 기다린 쪽이 이득이에요. 주택담보대출과 가족 차입은 지금 상환액 그대로 갚는다고 봤어요.</div>`;
  }
  return h;
}

export function render() {
  const plan = state.plan;
  const proj = projection();
  const rows = proj.rows;
  const ls = (plan.loans || []).filter((l) => !l.off);
  const total = ls.reduce((a, l) => a + (Number(l.balance) || 0), 0);
  const monthInt = ls.reduce((a, l) => a + (Number(l.balance) || 0) * mrate(l.rate), 0);

  let h = `<h1>대출 <small>잔액 ${money(total)}, 이자 월 ${fmt(monthInt)}만</small></h1>`;
  h += '<div class="list">';
  for (const l of ls) {
    const first = rows[0].lines.find((x) => x.loanId === l.id && x.group === 'loan');
    const end = rows[rows.length - 1].loans[l.id];
    const paidIn = rows.find((r) => r.loans[l.id] <= 0.5);
    const payoff = paidIn ? paidIn.ym : payoffMonth(l, end, addMonths(rows[rows.length - 1].ym, 1), addMonths);
    h += `<div class="box loan">
      <div class="row"><b>${esc(l.name)}</b><span class="tag">${LOAN_TYPES[l.type] || l.type}</span></div>
      <div class="kv"><span>잔액</span><b>${fmt(l.balance)}만</b><span>금리</span><b>${l.rate ? l.rate + '%' : '무이자'}</b>
      <span>이번 달 상환</span><b>${first ? fmt(first.amount) + '만' : '-'}</b><span>그중 이자</span><b>${first ? fmt(first.interest) + '만' : '-'}</b>
      <span>${rows.length}개월 뒤 잔액</span><b>${fmt(end)}만</b><span>${l.type === 'bullet' ? '만기' : '다 갚는 달'}</span><b>${l.type === 'bullet' ? (l.maturity ? monthLabel(l.maturity, true) : '-') : payoff ? monthLabel(payoff, true) : '-'}</b></div>
      ${l.note ? `<div class="info">${esc(l.note)}</div>` : ''}
    </div>`;
  }
  h += '</div>';

  // the long run
  const bullet = ls.find((l) => l.type === 'bullet' && Number(l.balance) > 0);
  const defMonth = bullet ? addMonths(bullet.maturity || addMonths(plan.start, 11), 12) : '';
  h += `<h2>길게 보면 <small>빚이 언제 끝나는지</small></h2><div class="box"><div class="form">
    ${bullet ? `<label>${esc(bullet.name)} 갚는 달<input id="lt-month" type="month" value="${esc(defMonth)}"></label>` : ''}
    <label>매달 더 갚기 (만원)<input id="lt-extra" type="number" inputmode="decimal" value="0" min="0" step="10"></label></div>
    <div id="lt-out">${longView(plan, ls, bullet, defMonth, 0)}</div></div>`;

  if (!ls.length) return h + '<div class="box">계획에 대출이 없어요. 더보기 > 계획 고치기 > 대출에서 넣을 수 있어요.</div>';
  // calculators
  const opts = ls.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('');
  h += `<h2>미리 갚으면</h2><div class="box"><div class="form">
    <label>대출<select id="pp-loan">${opts}</select></label>
    <label>금액 (만원)<input id="pp-amt" type="number" inputmode="decimal" value="1000"></label></div>
    <div id="pp-out" class="calc"></div></div>`;
  const ann = ls.filter((l) => l.type === 'annuity');
  if (ann.length) {
    h += `<h2>정한 때까지 다 갚으려면</h2><div class="box"><div class="form">
      <label>대출<select id="tg-loan">${ann.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('')}</select></label>
      <label>다 갚을 달<input id="tg-ym" type="month" value="2049-12"></label></div>
      <div id="tg-out" class="calc"></div></div>`;
  }
  return h;
}

export function bind(root) {
  const plan = state.plan;
  const byId = (id) => plan.loans.find((l) => l.id === id);
  const pp = () => {
    const l = byId(root.querySelector('#pp-loan').value);
    if (!l) return;
    const amt = Number(root.querySelector('#pp-amt').value) || 0;
    const e = prepayEffect(l, Number(l.balance) || 0, amt);
    const feeTxt = l.feeRate == null ? '요율을 넣어 주세요 (은행 앱에서 확인)' : `${fmt(e.fee, { dec: 2 })}만`;
    let s = `<div class="row"><span>중도상환해약금</span><b>${feeTxt}</b></div><div class="row"><span>줄어드는 이자</span><b>월 ${fmt(e.interestPerMonth)}만, 연 ${fmt(e.interestPerYear)}만</b></div>`;
    if (e.monthsSaved != null) s += `<div class="row"><span>상환 기간</span><b>${e.monthsSaved}개월 단축</b></div><div class="row"><span>남은 기간 이자 합계</span><b>${fmt(e.interestSaved)}만 덜 냄</b></div>`;
    if (l.type === 'bullet') s += '<div class="info">일시상환 대출은 갚은 만큼 다음 달부터 이자가 줄어요.</div>';
    root.querySelector('#pp-out').innerHTML = s;
  };
  root.querySelector('#pp-loan')?.addEventListener('change', pp);
  root.querySelector('#pp-amt')?.addEventListener('input', pp);
  if (root.querySelector('#pp-loan')) pp();

  const lt = () => {
    const plan = state.plan;
    const ls = (plan.loans || []).filter((l) => !l.off);
    const bullet = ls.find((l) => l.type === 'bullet' && Number(l.balance) > 0);
    const month = root.querySelector('#lt-month')?.value || '';
    const extra = Math.max(0, Number(root.querySelector('#lt-extra')?.value) || 0);
    root.querySelector('#lt-out').innerHTML = longView(plan, ls, bullet, month, extra);
  };
  root.querySelector('#lt-month')?.addEventListener('change', lt);
  root.querySelector('#lt-extra')?.addEventListener('change', lt);

  const tg = () => {
    const l = byId(root.querySelector('#tg-loan').value);
    const ym = root.querySelector('#tg-ym').value;
    const from = state.plan.start;
    const n = monthDiff(from, ym) + 1;
    if (!(n > 0)) { root.querySelector('#tg-out').innerHTML = ''; return; }
    const extra = extraToFinish(l, Number(l.balance) || 0, n);
    root.querySelector('#tg-out').innerHTML = `<div class="row"><span>매달 더 갚을 돈</span><b>${fmt(extra)}만</b></div><div class="info">${monthLabel(from)}부터 ${n}개월 동안 지금 내는 ${fmt(l.payment)}만에 더 얹어 내는 금액이에요.</div>`;
  };
  root.querySelector('#tg-loan')?.addEventListener('change', tg);
  root.querySelector('#tg-ym')?.addEventListener('input', tg);
  if (root.querySelector('#tg-loan')) tg();
}
