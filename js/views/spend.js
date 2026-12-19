// 지출: the joined history (Banksalad + 편한가계부, see unify.js) by year, month and category, split by person when
// the plan names people. Yearly items can go straight into the plan.

import { state, history, monthly, planPerson } from '../store.js';
import { esc, fmt, monthLabel, uid, won2man, median, toast } from '../util.js';
import { labelStats, bigRows, groupTotal, GROUP_NAMES, classify, yearlyPattern, yearAverages } from '../tx.js';
import { flowBars, heat } from '../charts.js';

const view = { person: null };
const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);
const round1 = (x) => Math.round(x * 10) / 10;

function chips(key, opts, cur) {
  return `<div class="chips">${opts.map(([v, l]) => `<button class="chip${v === cur ? ' on' : ''}" data-${key}="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
}

function ymText(d) {
  return d ? `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월` : '';
}

export function render() {
  const plan = state.plan;
  const { rows } = history();
  if (!rows.length) {
    return `<h1>지출</h1><div class="box">뱅크샐러드나 편한가계부 엑셀을 가져오면 여기서 달마다 어디에 얼마 썼는지 볼 수 있어요.<br><br>
      뱅크샐러드: 가계부 > 설정 > 파일로 받기 (한 번에 1년씩)<br>
      편한가계부: 설정 > 백업 > 엑셀 파일로 내보내기<br><br>
      <a class="btn" href="#/settings">가져오러 가기</a></div>`;
  }
  const people = plan.people || [];
  const ids = ['all', 'other', ...people.map((p) => p.id)];
  if (!ids.includes(view.person)) view.person = planPerson();
  const mine = view.person === planPerson();
  const { tx, bm, months } = monthly(view.person);
  const first = tx.length ? tx[tx.length - 1].d : '';
  let h = `<h1>지출 <small>${ymText(first)}부터 ${tx.length.toLocaleString()}건</small></h1>`;
  if (people.length) h += chips('person', [['all', '전체'], ...people.map((p) => [p.id, p.name]), ['other', '기타']], view.person);
  if (!months.length) return h + '<div class="box">아직 한 달을 다 채운 기록이 없어요.</div>';
  if (state.ledger.length) h += '<div class="info">편한가계부는 손으로 적은 기록이라 빠진 게 있을 수 있어요. 정확한 합계보다 어느 달에 얼마쯤 나가는지 보는 데 써 주세요.</div>';

  // per year
  const avgs = yearAverages(bm, months);
  if (avgs.length > 1) {
    h += '<h2>해마다 한 달 평균 <small>만원</small></h2><div class="tw"><table><thead><tr><th></th><th>수입</th><th>대출</th><th>고정</th><th>생활비</th><th>연간</th><th>지출 합계</th></tr></thead><tbody>';
    for (const r of avgs.slice(-6)) h += `<tr><td>${r.year}${r.n < 12 ? ` <small>${r.n}개월</small>` : ''}</td><td class="n">${fmt(r.income)}</td><td class="n">${fmt(r.loan)}</td><td class="n">${fmt(r.fixed)}</td><td class="n">${fmt(r.living)}</td><td class="n">${fmt(r.yearly)}</td><td class="n b">${fmt(r.loan + r.fixed + r.living + r.yearly)}</td></tr>`;
    h += '</tbody></table></div>';
  }

  // yearly items
  const pat = yearlyPattern(bm, months, 'yearly', { minMonths: 11 });
  const years = pat.years.slice(-4);
  if (years.length > 1) {
    const yname = (y) => (pat.short[y] ? `${y} (${pat.short[y]}개월)` : y);
    const medRow = MONTHS.map((_, i) => median(years.map((y) => pat.grid[y][i])));
    h += '<h2>해마다 돌아오는 지출 <small>달별, 만원</small></h2>';
    h += heat(MONTHS, [...years.map((y) => ({ label: yname(y), vals: pat.grid[y] })), { label: '보통', vals: medRow }]);
    h += `<h2>항목별로 보기 <small>한 해 합계, 만원</small></h2><div class="info">"계획에 넣기"를 누르면 보통 한 해 금액을 자주 나간 달에 나눠 계획에 넣어요. 정해진 달이 없으면 매달 조금씩 넣어요.${people.length ? ' 위에서 사람을 고르면 그 사람이 낸 몫만 넣어요.' : ''}</div>`;
    h += '<div class="tw"><table><thead><tr><th></th>' + years.map((y) => `<th>${y}${pat.short[y] ? '<small>*</small>' : ''}</th>`).join('') + '<th>보통</th><th>자주 나간 달</th><th></th></tr></thead><tbody>';
    for (const l of pat.labels.filter((x) => x.median >= 1 || years.some((y) => (x.perYear[y] || 0) >= 30)).slice(0, 25)) {
      h += `<tr><td>${esc(l.label)}</td>${years.map((y) => `<td class="n">${fmt(l.perYear[y] || 0, { dec: 0 })}</td>`).join('')}<td class="n b">${fmt(l.median, { dec: 0 })}</td><td>${l.usual.map((m) => `${m}월`).join(', ')}</td>`;
      h += `<td>${l.median >= 1 ? `<button class="mini" data-addyearly="${esc(l.label)}|${round1(l.median)}|${l.usual.join(',')}">계획에 넣기</button>` : ''}</td></tr>`;
    }
    h += '</tbody></table></div>';
    if (Object.keys(pat.short).length) h += '<div class="info">* 아직 끝나지 않은 해예요.</div>';
  }

  // recent months
  const recent = months.slice(-24);
  const labels = recent.map((m) => monthLabel(m, true));
  const groups = ['loan', 'fixed', 'living', 'yearly', 'saving'].filter((g) => recent.some((m) => groupTotal(bm.get(m), g)));
  h += `<h2>달별 수입과 지출 <small>최근 ${recent.length}개월, 만원</small></h2>`;
  h += flowBars(labels, [{ name: '수입', stack: 'in', values: recent.map((m) => groupTotal(bm.get(m), 'income')) }, ...groups.map((g) => ({ name: GROUP_NAMES[g], stack: 'out', values: recent.map((m) => groupTotal(bm.get(m), g)) }))]);

  const last12 = months.slice(-12);
  const l12 = last12.map((m) => monthLabel(m, true));
  const avg = (g) => last12.reduce((a, m) => a + groupTotal(bm.get(m), g), 0) / (last12.length || 1);
  const med = (g) => median(last12.map((m) => groupTotal(bm.get(m), g)));
  const planLiving = (plan.items || []).filter((i) => i.group === 'living' && (i.when ?? 'monthly') === 'monthly' && !i.off).reduce((a, i) => a + Number(i.amount || 0), 0);
  h += `<div class="cards">
    <div class="card"><div class="cl">생활비, 최근 1년</div><div class="cv">${fmt(avg('living'))}</div><div class="cn">보통 달 ${fmt(med('living'))}${mine ? `, 계획 ${fmt(planLiving)}` : ''}</div></div>
    <div class="card"><div class="cl">고정지출</div><div class="cv">${fmt(avg('fixed'))}</div><div class="cn">보통 달 ${fmt(med('fixed'))}</div></div>
    <div class="card"><div class="cl">수입</div><div class="cv">${fmt(avg('income'))}</div><div class="cn">보통 달 ${fmt(med('income'))}</div></div>
  </div>`;

  const ls = labelStats(bm, last12, 'living');
  if (ls.length) {
    const budget = mine ? plan.budget || {} : null;
    h += '<h2>생활비, 최근 1년 <small>만원, 진할수록 많이 쓴 달</small></h2>' + heat(l12, ls.map((s) => ({ label: s.label, vals: s.vals })));
    h += '<div class="tw"><table><thead><tr><th></th><th>평균</th><th>보통 달</th><th>가장 많은 달</th>' + (budget ? '<th>예산</th>' : '') + '</tr></thead><tbody>';
    for (const s of ls) h += `<tr><td>${esc(s.label)}${s.lumpy ? ' <span class="tag">들쭉날쭉</span>' : ''}</td><td class="n">${fmt(s.mean)}</td><td class="n">${fmt(s.median)}</td><td class="n">${fmt(s.max)}</td>${budget ? `<td class="n">${budget[s.label] != null ? fmt(budget[s.label]) : ''}</td>` : ''}</tr>`;
    h += '</tbody></table></div>';
    if (budget) h += '<button class="btn ghost" data-act="budget">보통 달 금액으로 예산 정하기</button>';
  }
  const fx = labelStats(bm, last12, 'fixed');
  if (fx.length) h += '<h2>고정지출, 최근 1년 <small>만원</small></h2>' + heat(l12, fx.map((s) => ({ label: s.label, vals: s.vals })));

  // big single spends: candidates for yearly items (a text seen in 4 or more months is a monthly bill)
  const rules = plan.rules || [];
  const memoMonths = new Map();
  for (const x of tx) (memoMonths.get(x.memo) || memoMonths.set(x.memo, new Set()).get(x.memo)).add(x.d.slice(0, 7));
  const big = bigRows(tx, rules, { min: 30, groups: ['living', 'fixed', 'yearly'] }).filter((x) => recent.includes(x.d.slice(0, 7)) && memoMonths.get(x.memo).size < 4);
  if (big.length) {
    h += '<h2>큰 지출 <small>한 번에 30만 이상</small></h2><div class="info">해마다 나가는 돈이면 "매년"을 눌러 계획에 넣어 두세요.</div><div class="list">';
    for (const x of big.slice(0, 40)) h += `<div class="row"><span><small>${x.d.slice(2)}</small> ${esc(x.memo)} <small>${esc(x.label)}</small></span><span><b>${fmt(-won2man(x.amt))}</b> <button class="mini" data-yearly="${esc(x.d)}|${esc(x.memo)}|${-x.amt}">매년</button></span></div>`;
    h += '</div>';
  }

  // transfers out that may be loans or savings
  const tr = new Map();
  for (const x of tx) {
    if (x.amt >= 0 || x.d < `${recent[0]}-01` || classify(x, rules).group !== 'transfer') continue;
    const k = x.src === 'ledger' && x.type === '이체' ? x.c2 || x.memo : x.memo;
    tr.set(k, (tr.get(k) || 0) - won2man(x.amt));
  }
  const top = [...tr.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (top.length) {
    h += '<h2>계좌 이동 <small>최근 2년 합계</small></h2><div class="info">이 중에 대출 상환이나 저축이 있으면 더보기 > 분류 규칙에서 바꿀 수 있어요.</div><div class="list">';
    for (const [k, v] of top) h += `<div class="row"><span>${esc(k)}</span><b>${fmt(v)}</b></div>`;
    h += '</div>';
  }
  return h;
}

export function bind(root, ctx) {
  root.querySelectorAll('[data-person]').forEach((el) => el.addEventListener('click', () => { view.person = el.dataset.person; ctx.rerender(); }));
  root.querySelector('[data-act="budget"]')?.addEventListener('click', async () => {
    const { bm, months } = monthly(view.person);
    const ls = labelStats(bm, months.slice(-12), 'living');
    const b = {};
    for (const s of ls) if (s.median >= 1) b[s.label] = Math.round(s.median);
    state.plan.budget = b;
    await ctx.save(['plan']);
    toast('보통 달 금액으로 예산을 정했어요');
  });
  root.querySelectorAll('[data-yearly]').forEach((el) => el.addEventListener('click', async () => {
    const [d, memo, amt] = el.dataset.yearly.split('|');
    const m = Number(d.slice(5, 7));
    state.plan.items.push({ id: uid('y'), group: 'fixed', name: memo, amount: 0, when: { [m]: round1(Number(amt) / 10000) }, note: `${d} 실제 지출` });
    await ctx.save(['plan']);
    toast(`매년 ${m}월에 나가는 돈으로 넣었어요`);
  }));
  root.querySelectorAll('[data-addyearly]').forEach((el) => el.addEventListener('click', async () => {
    const [label, med, usual] = el.dataset.addyearly.split('|');
    const months = usual ? usual.split(',').map(Number) : [];
    const who = (state.plan.people || []).find((p) => p.id === view.person)?.name;
    const item = { id: uid('y'), group: 'fixed', name: label, amount: 0, when: 'monthly', note: `기록에서 본 보통 한 해 ${med}만${who ? ` (${who})` : ''}` };
    if (months.length) item.when = Object.fromEntries(months.map((m) => [m, round1(Number(med) / months.length)]));
    else item.amount = round1(Number(med) / 12);
    state.plan.items.push(item);
    await ctx.save(['plan']);
    toast(months.length ? `${label}, 매년 ${months.join(', ')}월에 넣었어요` : `${label}, 매달 ${item.amount}만씩 넣었어요`);
  }));
}
