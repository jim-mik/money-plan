// 지출: imported transactions by month and category, big one-off rows (candidates for yearly items),
// and how the plan's living budget compares with what was really spent.

import { state, monthly } from '../store.js';
import { esc, fmt, money, monthLabel, uid, won2man, median } from '../util.js';
import { labelStats, bigRows, groupTotal, GROUP_NAMES, classify } from '../tx.js';
import { flowBars, heat } from '../charts.js';
import { toast } from '../util.js';

export function render() {
  const plan = state.plan;
  if (!state.tx.length) {
    return `<h1>지출</h1><div class="box">뱅크샐러드 엑셀을 가져오면 달별, 분류별 지출이 나온다.<br><br>
      뱅크샐러드 앱: 가계부 -> 오른쪽 위 설정 -> 파일로 받기 (한 번에 최대 1년, 기간을 바꿔 여러 번 받을 수 있다)<br><br>
      <a class="btn" href="#/settings">가져오기로 가기</a></div>`;
  }
  const { bm, months } = monthly();
  const rules = plan.rules || [];
  const labels = months.map((m) => monthLabel(m, true));
  let h = `<h1>지출 <small>${months.length ? `${monthLabel(months[0], true)} ~ ${monthLabel(months[months.length - 1], true)}, ${months.length}개월` : ''}</small></h1>`;
  if (months.length < 24) h += `<div class="info">${months.length}개월 자료라 같은 달이 한 번씩만 있다. 이전 기간 엑셀을 더 가져오면 해마다 반복되는 달 (성과급, 명절, 세금)이 더 분명해진다.</div>`;

  const series = ['loan', 'fixed', 'living', 'saving'].map((g) => ({ name: GROUP_NAMES[g], stack: 'out', values: months.map((m) => groupTotal(bm.get(m), g)) }));
  h += '<h2>달별 수입과 지출 <small>만원</small></h2>' + flowBars(labels, [{ name: '수입', stack: 'in', values: months.map((m) => groupTotal(bm.get(m), 'income')) }, ...series]);

  // averages vs plan
  const avg = (g) => months.reduce((a, m) => a + groupTotal(bm.get(m), g), 0) / (months.length || 1);
  const med = (g) => median(months.map((m) => groupTotal(bm.get(m), g)));
  const planLiving = (plan.items || []).filter((i) => i.group === 'living' && (i.when ?? 'monthly') === 'monthly' && !i.off).reduce((a, i) => a + Number(i.amount || 0), 0);
  h += `<div class="cards">
    <div class="card"><div class="cl">생활비 월 평균</div><div class="cv">${fmt(avg('living'))}</div><div class="cn">중간값 ${fmt(med('living'))}, 계획 ${fmt(planLiving)}</div></div>
    <div class="card"><div class="cl">고정지출 월 평균</div><div class="cv">${fmt(avg('fixed'))}</div><div class="cn">중간값 ${fmt(med('fixed'))}</div></div>
    <div class="card"><div class="cl">수입 월 평균</div><div class="cv">${fmt(avg('income'))}</div><div class="cn">중간값 ${fmt(med('income'))}</div></div>
  </div>`;

  // living by category
  const ls = labelStats(bm, months, 'living');
  const budget = plan.budget || {};
  h += '<h2>생활비 분류별 <small>만원, 진할수록 큰 달</small></h2>';
  h += heat(labels, ls.map((s) => ({ label: s.label, vals: s.vals })));
  h += '<div class="tw"><table><thead><tr><th>분류</th><th>평균</th><th>중간값</th><th>가장 큰 달</th><th>예산</th></tr></thead><tbody>';
  for (const s of ls) h += `<tr><td>${esc(s.label)}${s.lumpy ? ' <span class="tag">들쭉날쭉</span>' : ''}</td><td class="n">${fmt(s.mean)}</td><td class="n">${fmt(s.median)}</td><td class="n">${fmt(s.max)}</td><td class="n">${budget[s.label] != null ? fmt(budget[s.label]) : ''}</td></tr>`;
  h += '</tbody></table></div>';
  h += '<button class="btn ghost" data-act="budget">중간값으로 분류별 예산 채우기</button>';

  const fx = labelStats(bm, months, 'fixed');
  if (fx.length) h += '<h2>고정지출 <small>만원</small></h2>' + heat(labels, fx.map((s) => ({ label: s.label, vals: s.vals })));

  // big rows
  // rows whose 내용 shows up in 4 or more months are monthly bills, not yearly ones
  const memoMonths = new Map();
  for (const x of state.tx) (memoMonths.get(x.memo) || memoMonths.set(x.memo, new Set()).get(x.memo)).add(x.d.slice(0, 7));
  const big = bigRows(state.tx, rules, { min: 30 }).filter((x) => months.includes(x.d.slice(0, 7)) && memoMonths.get(x.memo).size < 4);
  if (big.length) {
    h += '<h2>큰 지출 <small>한 건 30만 이상</small></h2><div class="info">해마다 오는 지출이면 "매년"을 눌러 계획의 고정지출에 넣는다.</div><div class="list">';
    for (const x of big.slice(0, 40)) {
      h += `<div class="row"><span><small>${x.d.slice(2)}</small> ${esc(x.memo)} <small>${esc(x.label)}</small></span><span><b>${fmt(-won2man(x.amt))}</b> <button class="mini" data-yearly="${esc(x.d)}|${esc(x.memo)}|${-x.amt}">매년</button></span></div>`;
    }
    h += '</div>';
  }

  // transfers that may be loans or savings
  const tr = new Map();
  for (const x of state.tx) {
    const c = classify(x, rules);
    if (c.group !== 'transfer' || x.amt >= 0) continue;
    const k = x.memo;
    tr.set(k, (tr.get(k) || 0) - won2man(x.amt));
  }
  const top = [...tr.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (top.length) {
    h += '<h2>계좌 이동으로 본 출금 <small>합계 상위</small></h2><div class="info">대출 상환이나 저축이 여기 있으면 설정 -> 분류 규칙에 내용 일부를 넣어 대출 또는 저축으로 바꾼다.</div><div class="list">';
    for (const [k, v] of top) h += `<div class="row"><span>${esc(k)}</span><b>${fmt(v)}</b></div>`;
    h += '</div>';
  }
  return h;
}

export function bind(root, ctx) {
  root.querySelector('[data-act="budget"]')?.addEventListener('click', async () => {
    const { bm, months } = monthly();
    const ls = labelStats(bm, months, 'living');
    const b = {};
    for (const s of ls) if (s.median >= 1) b[s.label] = Math.round(s.median);
    state.plan.budget = b;
    await ctx.save(['plan']);
    toast('분류별 예산을 중간값으로 채웠다');
  });
  root.querySelectorAll('[data-yearly]').forEach((el) => el.addEventListener('click', async () => {
    const [d, memo, amt] = el.dataset.yearly.split('|');
    const m = Number(d.slice(5, 7));
    state.plan.items.push({ id: uid('y'), group: 'fixed', name: memo, amount: 0, when: { [m]: Math.round(Number(amt) / 1000) / 10 }, note: `${d} 실제 지출에서` });
    await ctx.save(['plan']);
    toast(`매년 ${m}월 고정지출로 넣었다`);
  }));
}
