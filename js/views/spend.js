// 지출: imported transactions by month and category. Two sources: Banksalad exports (the last months, exact) and
// a 편한가계부 book (years, kept partly by hand: used for patterns that repeat every year). With people set in the
// plan, the book can be split by whose account paid.

import { state, monthly, monthlyOf } from '../store.js';
import { esc, fmt, monthLabel, uid, won2man, median, toast } from '../util.js';
import { labelStats, bigRows, groupTotal, GROUP_NAMES, classify, yearlyPattern, yearAverages } from '../tx.js';
import { flowBars, heat } from '../charts.js';

const view = { src: null, person: 'all' };
const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);
const round1 = (x) => Math.round(x * 10) / 10;

function chips(key, opts, cur) {
  return `<div class="chips">${opts.map(([v, l]) => `<button class="chip${v === cur ? ' on' : ''}" data-${key}="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
}

export function render() {
  const plan = state.plan;
  const hasBank = state.tx.length > 0;
  const hasLedger = state.ledger.length > 0;
  if (!hasBank && !hasLedger) {
    return `<h1>지출</h1><div class="box">뱅크샐러드 또는 편한가계부 엑셀을 가져오면 달별, 분류별 지출이 나온다.<br><br>
      뱅크샐러드 앱: 가계부 -> 오른쪽 위 설정 -> 파일로 받기 (한 번에 최대 1년, 기간을 바꿔 여러 번 받을 수 있다)<br>
      편한가계부 앱: 설정 -> 백업 -> 엑셀 파일 내보내기 (전체 기간)<br><br>
      <a class="btn" href="#/settings">가져오기로 가기</a></div>`;
  }
  if (!view.src || (view.src === 'ledger' && !hasLedger) || (view.src === 'bank' && !hasBank)) view.src = hasLedger ? 'ledger' : 'bank';
  const people = plan.people || [];
  if (!['all', 'other', ...people.map((p) => p.id)].includes(view.person)) view.person = 'all';
  let h = '<h1>지출</h1>';
  if (hasBank && hasLedger) h += chips('src', [['ledger', '편한가계부 (여러 해)'], ['bank', '뱅크샐러드 (최근)']], view.src);
  if (view.src === 'ledger' && people.length) h += chips('person', [['all', '전체'], ...people.map((p) => [p.id, p.name]), ['other', '그 밖']], view.person);
  return h + (view.src === 'ledger' ? ledgerView(plan) : bankView(plan));
}

function flowChart(bm, months) {
  const labels = months.map((m) => monthLabel(m, true));
  const groups = ['loan', 'fixed', 'living', 'yearly', 'saving'].filter((g) => months.some((m) => groupTotal(bm.get(m), g)));
  const series = groups.map((g) => ({ name: GROUP_NAMES[g], stack: 'out', values: months.map((m) => groupTotal(bm.get(m), g)) }));
  return flowBars(labels, [{ name: '수입', stack: 'in', values: months.map((m) => groupTotal(bm.get(m), 'income')) }, ...series]);
}

function categoryTables(bm, months, groups, { budget } = {}) {
  const labels = months.map((m) => monthLabel(m, true));
  let h = '';
  for (const g of groups) {
    const ls = labelStats(bm, months, g);
    if (!ls.length) continue;
    h += `<h2>${GROUP_NAMES[g]} 분류별 <small>만원, 진할수록 큰 달</small></h2>` + heat(labels, ls.map((s) => ({ label: s.label, vals: s.vals })));
    if (g !== 'living') continue;
    h += '<div class="tw"><table><thead><tr><th>분류</th><th>평균</th><th>중간값</th><th>가장 큰 달</th>' + (budget ? '<th>예산</th>' : '') + '</tr></thead><tbody>';
    for (const s of ls) h += `<tr><td>${esc(s.label)}${s.lumpy ? ' <span class="tag">들쭉날쭉</span>' : ''}</td><td class="n">${fmt(s.mean)}</td><td class="n">${fmt(s.median)}</td><td class="n">${fmt(s.max)}</td>${budget ? `<td class="n">${budget[s.label] != null ? fmt(budget[s.label]) : ''}</td>` : ''}</tr>`;
    h += '</tbody></table></div>';
  }
  return h;
}

function bigList(tx, rules, months, groups) {
  // rows whose 내용 shows up in 4 or more months are monthly bills, not yearly ones
  const memoMonths = new Map();
  for (const x of tx) (memoMonths.get(x.memo) || memoMonths.set(x.memo, new Set()).get(x.memo)).add(x.d.slice(0, 7));
  const big = bigRows(tx, rules, { min: 30, groups }).filter((x) => months.includes(x.d.slice(0, 7)) && memoMonths.get(x.memo).size < 4);
  if (!big.length) return '';
  let h = '<h2>큰 지출 <small>한 건 30만 이상</small></h2><div class="info">해마다 오는 지출이면 "매년"을 눌러 계획의 고정지출에 넣는다.</div><div class="list">';
  for (const x of big.slice(0, 40)) {
    h += `<div class="row"><span><small>${x.d.slice(2)}</small> ${esc(x.memo)} <small>${esc(x.label)}</small></span><span><b>${fmt(-won2man(x.amt))}</b> <button class="mini" data-yearly="${esc(x.d)}|${esc(x.memo)}|${-x.amt}">매년</button></span></div>`;
  }
  return h + '</div>';
}

function bankView(plan) {
  const { bm, months } = monthly();
  const rules = plan.rules || [];
  let h = `<h2>뱅크샐러드 <small>${months.length ? `${monthLabel(months[0], true)} ~ ${monthLabel(months[months.length - 1], true)}, ${months.length}개월` : ''}</small></h2>`;
  if (months.length < 24 && !state.ledger.length) h += `<div class="info">${months.length}개월 자료라 같은 달이 한 번씩만 있다. 편한가계부처럼 여러 해 기록이 있으면 가져온다. 해마다 반복되는 달 (성과급, 명절, 세금)이 더 분명해진다.</div>`;
  h += '<h2>달별 수입과 지출 <small>만원</small></h2>' + flowChart(bm, months);

  const avg = (g) => months.reduce((a, m) => a + groupTotal(bm.get(m), g), 0) / (months.length || 1);
  const med = (g) => median(months.map((m) => groupTotal(bm.get(m), g)));
  const planLiving = (plan.items || []).filter((i) => i.group === 'living' && (i.when ?? 'monthly') === 'monthly' && !i.off).reduce((a, i) => a + Number(i.amount || 0), 0);
  h += `<div class="cards">
    <div class="card"><div class="cl">생활비 월 평균</div><div class="cv">${fmt(avg('living'))}</div><div class="cn">중간값 ${fmt(med('living'))}, 계획 ${fmt(planLiving)}</div></div>
    <div class="card"><div class="cl">고정지출 월 평균</div><div class="cv">${fmt(avg('fixed'))}</div><div class="cn">중간값 ${fmt(med('fixed'))}</div></div>
    <div class="card"><div class="cl">수입 월 평균</div><div class="cv">${fmt(avg('income'))}</div><div class="cn">중간값 ${fmt(med('income'))}</div></div>
  </div>`;
  h += categoryTables(bm, months, ['living'], { budget: plan.budget || {} });
  h += '<button class="btn ghost" data-act="budget">중간값으로 분류별 예산 채우기</button>';
  h += categoryTables(bm, months, ['fixed']);
  h += bigList(state.tx, rules, months, ['living', 'fixed']);

  // transfers that may be loans or savings
  const tr = new Map();
  for (const x of state.tx) {
    const c = classify(x, rules);
    if (c.group !== 'transfer' || x.amt >= 0) continue;
    tr.set(x.memo, (tr.get(x.memo) || 0) - won2man(x.amt));
  }
  const top = [...tr.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (top.length) {
    h += '<h2>계좌 이동으로 본 출금 <small>합계 상위</small></h2><div class="info">대출 상환이나 저축이 여기 있으면 설정 -> 분류 규칙에 내용 일부를 넣어 대출 또는 저축으로 바꾼다.</div><div class="list">';
    for (const [k, v] of top) h += `<div class="row"><span>${esc(k)}</span><b>${fmt(v)}</b></div>`;
    h += '</div>';
  }
  return h;
}

function ledgerView(plan) {
  const { tx, bm, months } = monthlyOf('ledger', view.person);
  const info = state.ledgerInfo || {};
  let h = `<div class="info">편한가계부 ${tx.length.toLocaleString()}건 (${esc(info.from || '')} ~ ${esc(info.to || '')}${info.future ? `, 날짜가 오늘 뒤인 ${info.future}건 제외` : ''}). 손으로 적은 기록이라 빠지거나 날짜가 틀린 거래가 있을 수 있어, 정확한 합계보다 해마다 반복되는 달과 대략의 크기를 보는 데 쓴다.</div>`;
  if (!months.length) return h + '<div class="box">한 달 전체가 들어 있는 달이 아직 없다.</div>';

  const avgs = yearAverages(bm, months);
  if (avgs.length) {
    h += '<h2>해마다 한 달 평균 <small>만원</small></h2><div class="tw"><table><thead><tr><th>해</th><th>수입</th><th>대출</th><th>고정지출</th><th>생활비</th><th>연간 지출</th><th>지출 합계</th></tr></thead><tbody>';
    for (const r of avgs.slice(-6)) h += `<tr><td>${r.year}${r.n < 12 ? ` <small>(${r.n}개월)</small>` : ''}</td><td class="n">${fmt(r.income)}</td><td class="n">${fmt(r.loan)}</td><td class="n">${fmt(r.fixed)}</td><td class="n">${fmt(r.living)}</td><td class="n">${fmt(r.yearly)}</td><td class="n b">${fmt(r.loan + r.fixed + r.living + r.yearly)}</td></tr>`;
    h += '</tbody></table></div><div class="info">대출은 이자에, 분류 규칙으로 대출로 정한 원금 이체를 더한 값이다. 규칙이 없으면 원금은 계좌 이동이라 빠진다.</div>';
  }

  const pat = yearlyPattern(bm, months, 'yearly', { minMonths: 11 });
  const years = pat.years.slice(-4);
  const yh = (y) => `${y}${pat.short[y] ? ` <small>(${pat.short[y]}개월)</small>` : ''}`;
  if (years.length) {
    const medRow = MONTHS.map((_, i) => median(years.map((y) => pat.grid[y][i])));
    h += `<h2>연간 지출, 달별 <small>${years[0]} ~ ${years[years.length - 1]}, 만원</small></h2>`;
    h += heat(MONTHS, [...years.map((y) => ({ label: pat.short[y] ? `${y} (${pat.short[y]}개월)` : y, vals: pat.grid[y] })), { label: '중간값', vals: medRow }]);
    h += `<h2>연간 지출 항목 <small>한 해 합계, 만원</small></h2><div class="info">"계획에 넣기"는 중간값을 자주 나온 달에 나눠 계획의 고정지출에 넣는다 (자주 나온 달이 없으면 매달 나눠 넣는다).${(plan.people || []).length ? ' 위에서 사람을 고르면 그 사람 몫만 넣는다.' : ''}</div>`;
    h += '<div class="tw"><table><thead><tr><th>항목</th>' + years.map((y) => `<th>${yh(y)}</th>`).join('') + '<th>중간값</th><th>자주 나온 달</th><th></th></tr></thead><tbody>';
    for (const l of pat.labels.filter((x) => x.median >= 1 || years.some((y) => (x.perYear[y] || 0) >= 30)).slice(0, 25)) {
      h += `<tr><td>${esc(l.label)}</td>${years.map((y) => `<td class="n">${fmt(l.perYear[y] || 0, { dec: 0 })}</td>`).join('')}<td class="n b">${fmt(l.median, { dec: 0 })}</td><td>${l.usual.map((m) => `${m}월`).join(', ')}</td>`;
      h += `<td>${l.median >= 1 ? `<button class="mini" data-addyearly="${esc(l.label)}|${round1(l.median)}|${l.usual.join(',')}">계획에 넣기</button>` : ''}</td></tr>`;
    }
    h += '</tbody></table></div>';
  } else {
    h += '<div class="info">열두 달이 모두 있는 해가 아직 없어 해마다의 모양은 나오지 않는다.</div>';
  }

  const recent = months.slice(-24);
  h += `<h2>달별 수입과 지출 <small>최근 ${recent.length}개월, 만원</small></h2>` + flowChart(bm, recent);
  const last12 = months.slice(-12);
  h += categoryTables(bm, last12, ['living', 'fixed']);
  h += bigList(tx, plan.rules || [], recent, ['living', 'fixed', 'yearly']);
  return h;
}

export function bind(root, ctx) {
  root.querySelectorAll('[data-src]').forEach((el) => el.addEventListener('click', () => { view.src = el.dataset.src; ctx.rerender(); }));
  root.querySelectorAll('[data-person]').forEach((el) => el.addEventListener('click', () => { view.person = el.dataset.person; ctx.rerender(); }));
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
    state.plan.items.push({ id: uid('y'), group: 'fixed', name: memo, amount: 0, when: { [m]: round1(Number(amt) / 10000) }, note: `${d} 실제 지출에서` });
    await ctx.save(['plan']);
    toast(`매년 ${m}월 고정지출로 넣었다`);
  }));
  root.querySelectorAll('[data-addyearly]').forEach((el) => el.addEventListener('click', async () => {
    const [label, med, usual] = el.dataset.addyearly.split('|');
    const months = usual ? usual.split(',').map(Number) : [];
    const who = (state.plan.people || []).find((p) => p.id === view.person)?.name;
    const item = { id: uid('y'), group: 'fixed', name: label, amount: 0, when: 'monthly', note: `편한가계부 연간 중간값 ${med}만${who ? ` (${who})` : ''}` };
    if (months.length) item.when = Object.fromEntries(months.map((m) => [m, round1(Number(med) / months.length)]));
    else item.amount = round1(Number(med) / 12);
    state.plan.items.push(item);
    await ctx.save(['plan']);
    toast(months.length ? `${label}: 매년 ${months.join(', ')}월에 넣었다` : `${label}: 매달 ${item.amount}만으로 넣었다`);
  }));
}
