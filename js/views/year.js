// 1년 계획: plain judgments, switches for proposed events, money left each month, balances, the month table.

import { state, projection, monthly, planPerson, history } from '../store.js';
import { esc, fmt, money, monthLabel, sum } from '../util.js';
import { netBars, lines } from '../charts.js';
import { planJudgment } from '../judge.js';
import { recurring } from '../recurring.js';
import { goalStatus } from '../plan.js';
import { uncounted, splitWindfall } from '../windfall.js';

export function render() {
  const plan = state.plan;
  const proj = projection();
  const rows = proj.rows;
  const labels = rows.map((r) => monthLabel(r.ym, true));
  const cashName = (plan.pools || []).find((p) => p.kind === 'cash')?.name || '여유 자금';

  const first12 = rows.slice(0, 12);
  const inc = sum(first12, (r) => r.income), out = sum(first12, (r) => r.loan + r.fixed + r.living + r.saving);
  const principal = sum(first12, (r) => sum(r.lines.filter((l) => l.group === 'loan'), (l) => l.principal || 0) + sum(r.lines.filter((l) => (l.group === 'sweep' && l.loanId) || (l.group === 'event' && l.kind === 'prepay' && l.on)), (l) => l.amount));
  const saved = sum(first12, (r) => sum(r.lines.filter((l) => l.group === 'saving'), (l) => l.amount) + sum(r.lines.filter((l) => l.group === 'sweep' && l.pool), (l) => l.amount));

  let h = `<h1>1년 계획 <small>${monthLabel(rows[0].ym)}부터 ${rows.length}개월</small></h1>`;
  h += `<div class="cards">
    <div class="card"><div class="cl">12개월 수입</div><div class="cv">${money(inc)}</div><div class="cn">월 평균 ${fmt(inc / 12)}만</div></div>
    <div class="card"><div class="cl">12개월 정기 지출</div><div class="cv">${money(out)}</div><div class="cn">월 평균 ${fmt(out / 12)}만</div></div>
    <div class="card"><div class="cl">빚 줄이기</div><div class="cv">${money(principal)}</div><div class="cn">원금 상환 + 미리 갚기</div></div>
    <div class="card"><div class="cl">모으기</div><div class="cv">${money(saved)}</div><div class="cn">저축 + 비상금 + 투자</div></div>
  </div>`;
  let actual = null;
  if (history().rows.length) {
    const mo = monthly(planPerson());
    const rec = recurring(mo.tx, plan.rules || [], mo.months);
    const yearlyPerMonth = [...rec.yearly, ...rec.occasional].filter((g) => !g.fromPayees).reduce((a, g) => a + g.perYear, 0) / 12;
    actual = { ...mo, yearlyPerMonth };
  }
  const verdicts = planJudgment(plan, proj, actual);
  if (verdicts.length) {
    h += '<h2>판단</h2><div class="box judge">';
    for (const v of verdicts) h += `<p class="${v.tone}">${esc(v.text)}</p>`;
    h += '</div>';
  }

  // proposals
  const props = (plan.events || []).filter((e) => e.proposal);
  if (props.length) {
    h += '<h2>제안 켜고 끄기 <small>결정 전 일정</small></h2><div class="list">';
    for (const e of props) h += `<label class="sw"><input type="checkbox" data-ev="${esc(e.id)}" ${e.on !== false ? 'checked' : ''}><span>${monthLabel(e.month, true)} ${esc(e.name)}${e.amount ? ` ${fmt(e.amount)}만` : ''}</span></label>`;
    h += '</div>';
  }

  // money the plan leaves out, and the order to use it when it comes
  const unc = uncounted(plan, Number(rows[0].ym.slice(0, 4)));
  const steps = plan.windfall || [];
  if (unc.length || steps.length) {
    const gap = Math.max(0, -sum(first12, (r) => r.regular));
    h += '<h2>목돈이 들어오면 <small>계획에 넣지 않은 돈</small></h2><div class="box">';
    if (unc.length) h += `<div class="info">계획에 넣지 않은 돈: ${unc.map((u) => `${esc(u.name)} (예상 ${fmt(u.amount)}만)`).join(', ')}. 없어도 살 수 있게 계획하고, 들어오면 아래 순서로 써요.</div>`;
    if (steps.length) {
      const ex = unc[0]?.amount || 0;
      const sp = splitWindfall(steps, ex, gap);
      h += '<div class="list">' + sp.steps.map((s, k) => {
        const sub = s.kind === 'gap' ? `올해 계획에서 모자란 돈 ${fmt(gap, { dec: 0 })}만` : s.kind === 'amount' ? `${fmt(s.need)}만까지` : '';
        return `<div class="row"><span>${k + 1}. ${esc(s.name)}${sub ? ` <small>${sub}</small>` : ''}${s.note ? `<br><small>${esc(s.note)}</small>` : ''}</span><b>${ex ? `${fmt(s.use, { dec: 0 })}만` : ''}</b></div>`;
      }).join('') + '</div>';
      if (ex) h += `<div class="info">오른쪽 금액은 ${esc(unc[0].name)} ${fmt(ex)}만이 들어올 때예요.${sp.left > 0 ? ` 다 나누고 ${fmt(sp.left, { dec: 0 })}만이 남아요.` : ''}</div>`;
    } else {
      h += '<div class="info">쓰는 순서는 더보기 > 목돈 쓰는 순서에서 정해요.</div>';
    }
    h += '</div>';
  }

  h += '<h2>달마다 남는 돈 <small>만원</small></h2>';
  h += netBars(labels, rows.map((r) => r.net));
  h += '<div class="info">초록은 그달에 남는 돈, 빨강은 모자란 돈이에요. 모자란 달은 여유 자금에서 꺼내 쓰고, 계획에 넣은 목돈이 들어오는 달에 다시 채워요.</div>';

  const loanSeries = (plan.loans || []).filter((l) => !l.off && l.type !== 'annuity').map((l) => ({ name: l.name, values: rows.map((r) => r.loans[l.id]) }));
  const poolSeries = (plan.pools || []).filter((p) => p.kind === 'cash' || p.kind === 'emergency').map((p) => ({ name: p.name, values: rows.map((r) => r.pools[p.kind === 'cash' ? 'cash' : p.id]) }));
  h += '<h2>잔액 <small>월말, 만원</small></h2>' + lines(labels, [...poolSeries, ...loanSeries]);

  // table
  h += `<h2>달별 표 <small>만원</small></h2><div class="tw"><table class="yt"><thead><tr><th>월</th><th>수입</th><th>대출</th><th>고정</th><th>생활</th><th>저축</th><th>한 번</th><th>남는 돈</th><th>보내기</th><th>${esc(cashName)}</th></tr></thead><tbody>`;
  for (const r of rows) {
    h += `<tr><th><a href="#/month/${r.ym}">${monthLabel(r.ym, true)}</a></th><td class="n">${fmt(r.income, { dec: 0 })}</td><td class="n">${fmt(r.loan, { dec: 0 })}</td><td class="n">${fmt(r.fixed, { dec: 0 })}</td><td class="n">${fmt(r.living, { dec: 0 })}</td><td class="n">${fmt(r.saving, { dec: 0 })}</td><td class="n">${r.events ? fmt(r.events, { sign: true, dec: 0 }) : ''}</td><td class="n ${r.net < 0 ? 'neg' : 'pos'}">${fmt(r.net, { sign: true, dec: 0 })}</td><td class="n">${r.sweep ? fmt(r.sweep, { dec: 0 }) : ''}</td><td class="n b ${r.cashEnd < 0 ? 'neg' : ''}">${fmt(r.cashEnd, { dec: 0 })}</td></tr>`;
  }
  h += '</tbody></table></div>';
  h += '<div class="info">남는 돈은 수입에서 대출, 고정지출, 생활비, 저축을 빼고 이번 달만 있는 돈을 더한 금액이에요. 보내기는 앞으로 12개월을 버틸 여유 자금을 남기고 비상금, 대출, 투자로 옮긴 돈이에요.</div>';

  // goals
  const gs = goalStatus(plan, proj);
  if (gs.length) {
    h += '<h2>목표</h2><div class="list">';
    for (const g of gs) h += `<div class="row"><span>${esc(g.name)}${g.due ? ` <small>목표 ${monthLabel(g.due, true)}</small>` : ''}</span><b class="${g.reached ? (g.onTime === false ? 'neg' : 'pos') : ''}">${g.reached ? monthLabel(g.reached, true) + ' 달성' : g.beyond ? '계획 기간 뒤 목표' : '계획 기간 안에 못 함'}</b></div>`;
    h += '</div>';
  }
  return h;
}

export function bind(root, ctx) {
  root.querySelectorAll('[data-ev]').forEach((el) => el.addEventListener('change', async () => {
    const e = state.plan.events.find((x) => x.id === el.dataset.ev);
    e.on = el.checked;
    await ctx.save(['plan']);
  }));
}
