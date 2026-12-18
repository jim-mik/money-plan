// 이번 달: what to move on payday, this month's one-off bills and events, where the leftover goes,
// and (when imported) what was actually spent.

import { state, projection, monthly, toggleCheck } from '../store.js';
import { esc, fmt, money, monthLabel, addMonths, ymOf, sum } from '../util.js';
import { describeWhen } from '../plan.js';
import { meter } from '../charts.js';

function pickMonth(args, proj) {
  const want = args[0];
  const first = proj.rows[0].ym, last = proj.rows[proj.rows.length - 1].ym;
  const now = ymOf();
  let ym = want || (now >= first && now <= last ? now : first);
  if (ym < first) ym = first;
  if (ym > last) ym = last;
  return ym;
}

function check(ym, key, label, sub = '', extra = '') {
  const on = !!state.checks[ym]?.[key];
  return `<label class="chk${on ? ' done' : ''}"><input type="checkbox" data-check="${esc(key)}" ${on ? 'checked' : ''}><span class="ct"><span class="cl">${label}</span>${sub ? `<span class="cs">${sub}</span>` : ''}</span>${extra}</label>`;
}

export function render({ args }) {
  const plan = state.plan;
  const proj = projection();
  const ym = pickMonth(args, proj);
  const i = proj.rows.findIndex((r) => r.ym === ym);
  const row = proj.rows[i];
  const prev = i > 0 ? proj.rows[i - 1].ym : null, next = i < proj.rows.length - 1 ? proj.rows[i + 1].ym : null;
  const L = row.lines;
  const out = row.loan + row.fixed + row.living + row.saving;

  let h = `<header class="mh"><a class="nav ${prev ? '' : 'dis'}" href="${prev ? '#/month/' + prev : '#/month/' + ym}">&lt;</a><h1>${monthLabel(ym)}</h1><a class="nav ${next ? '' : 'dis'}" href="${next ? '#/month/' + next : '#/month/' + ym}">&gt;</a></header>`;

  h += `<div class="cards">
    <div class="card"><div class="cl">들어올 돈</div><div class="cv">${fmt(row.income)}</div><div class="cn">만원</div></div>
    <div class="card"><div class="cl">나갈 돈</div><div class="cv">${fmt(out)}</div><div class="cn">대출 ${fmt(row.loan)}, 저축 ${fmt(row.saving)}</div></div>
    <div class="card"><div class="cl">남는 돈</div><div class="cv ${row.net < 0 ? 'neg' : ''}">${fmt(row.net, { sign: true })}</div><div class="cn">한 번 들고 나는 돈 포함</div></div>
    <div class="card"><div class="cl">월말 여유 자금</div><div class="cv ${row.cashEnd < 0 ? 'neg' : ''}">${fmt(row.cashEnd)}</div><div class="cn">${row.reserve != null ? `앞으로 모자랄 돈 ${fmt(row.reserve)} 대비` : ''}</div></div>
  </div>`;
  for (const w of row.warn) h += `<div class="box warn">${esc(w)}. 1년 계획에서 생활비나 일정을 조정한다.</div>`;

  // payday transfers by account
  const byAcc = new Map();
  for (const l of L.filter((x) => ['fixed', 'living', 'saving'].includes(x.group) && !x.payroll)) {
    const acc = l.account || (l.group === 'living' ? '생활비 통장' : l.group === 'saving' ? '저축 계좌' : '고정지출 통장');
    if (!byAcc.has(acc)) byAcc.set(acc, []);
    byAcc.get(acc).push(l);
  }
  const loanLines = L.filter((x) => x.group === 'loan');
  h += `<h2>월급날 할 일 <small>${plan.payday ? `매월 ${plan.payday}일` : ''}</small></h2><div class="list">`;
  if (loanLines.length) {
    h += check(ym, 'loanpay', `대출 상환 ${fmt(sum(loanLines, (x) => x.amount))}만`, loanLines.map((l) => `${esc(l.name)} ${fmt(l.amount)}${l.auto ? ' (자동이체)' : ''}`).join(', '));
  }
  for (const [acc, ls] of byAcc) {
    h += check(ym, 'acc:' + acc, `${esc(acc)}으로 ${fmt(sum(ls, (x) => x.amount))}만`, ls.map((l) => `${esc(l.name)} ${fmt(l.amount)}`).join(', '));
  }
  const payroll = L.filter((x) => x.payroll);
  if (payroll.length) h += `<div class="info">급여에서 빠지는 저축: ${payroll.map((l) => `${esc(l.name)} ${fmt(l.amount)}만`).join(', ')}</div>`;
  h += '</div>';

  // one-offs this month
  const yearly = L.filter((x) => x.group === 'fixed' && (plan.items.find((it) => `fixed:${it.id}` === x.key)?.when ?? 'monthly') !== 'monthly');
  const yearlyIn = L.filter((x) => x.group === 'income' && (plan.items.find((it) => `income:${it.id}` === x.key)?.when ?? 'monthly') !== 'monthly');
  const evs = L.filter((x) => x.group === 'event');
  const sweeps = L.filter((x) => x.group === 'sweep');
  if (yearly.length || yearlyIn.length || evs.length) {
    h += '<h2>이번 달만 있는 일</h2><div class="list">';
    for (const l of yearlyIn) h += `<div class="row"><span>${esc(l.name)}</span><b class="pos">+${fmt(l.amount)}</b></div>`;
    for (const l of yearly) h += check(ym, l.key, `${esc(l.name)} ${fmt(l.amount)}만`, '연간 지출');
    for (const e of evs) {
      let sub = '';
      if (e.kind === 'prepay') sub = `${esc(e.from || '')}에서${e.fee ? `, 해약금 ${fmt(e.fee, { dec: 2 })}만` : ''}`;
      if (e.kind === 'move') sub = `${esc(e.from)} -> ${esc(e.to)}`;
      const tag = e.proposal ? '<span class="tag">제안</span>' : '';
      const off = e.on === false ? ' (꺼 둠)' : '';
      h += check(ym, e.key, `${esc(e.name)}${e.amount ? ` ${fmt(e.amount)}만` : ''}${off}`, [sub, e.note && esc(e.note)].filter(Boolean).join(' / '), tag);
    }
    h += '</div>';
  }

  // leftover
  h += '<h2>남는 돈 보내기</h2><div class="list">';
  if (sweeps.length) {
    for (const s of sweeps) h += check(ym, s.key, `${esc(s.name)} ${fmt(s.amount)}만`, s.fee ? `해약금 ${fmt(s.fee, { dec: 2 })}만` : s.pool ? '여유 자금에서 옮기기' : '');
    h += `<div class="info">여유 자금에는 ${fmt(row.cashEnd)}만을 남긴다. 앞으로 12개월 중 모자라는 달을 버틸 돈 ${fmt(row.reserve || 0)}만에 최소 ${fmt(plan.sweep?.floor ?? 100)}만을 더한 금액이다.</div>`;
  } else {
    h += `<div class="info">이번 달은 따로 보낼 돈이 없다. 남는 돈 ${fmt(row.net, { sign: true })}만은 여유 자금에 둔다${row.reserve ? ` (앞으로 모자랄 돈 ${fmt(row.reserve)}만 대비)` : ''}.</div>`;
  }
  h += '</div>';

  // actual spending this month
  const { bm } = monthly();
  const act = bm.get(ym);
  if (act) {
    const liv = act.living || {};
    const budget = plan.budget || {};
    const livTotal = Object.values(liv).reduce((a, b) => a + b, 0);
    h += `<h2>이번 달 실제 지출 <small>뱅크샐러드 기준</small></h2><div class="box">`;
    h += `<div class="row"><span>생활비</span><b>${fmt(livTotal)} / ${fmt(row.living)}만</b></div>${meter(livTotal, row.living)}`;
    const cats = [...new Set([...Object.keys(budget), ...Object.keys(liv)])].sort((a, b) => (liv[b] || 0) - (liv[a] || 0));
    h += '<div class="tw"><table><thead><tr><th>분류</th><th>실제</th><th>예산</th></tr></thead><tbody>';
    for (const c of cats) {
      const a = liv[c] || 0, b = budget[c];
      if (!a && !b) continue;
      h += `<tr><td>${esc(c)}</td><td class="n ${b != null && a > b ? 'neg' : ''}">${fmt(a)}</td><td class="n">${b != null ? fmt(b) : ''}</td></tr>`;
    }
    h += '</tbody></table></div></div>';
  }

  // upcoming
  const soon = [];
  for (let k = 1; k <= 3; k++) {
    const r = proj.rows[i + k];
    if (!r) break;
    for (const l of r.lines) {
      const it = plan.items.find((x) => `${x.group}:${x.id}` === l.key);
      if ((it && (it.when ?? 'monthly') !== 'monthly') || l.group === 'event') soon.push({ ym: r.ym, l, it });
    }
  }
  if (soon.length) {
    h += '<h2>다가오는 일</h2><div class="list">';
    for (const { ym: m, l, it } of soon) h += `<div class="row"><span><small>${monthLabel(m, true)}</small> ${esc(l.name)}${l.proposal ? ' <span class="tag">제안</span>' : ''}</span><b class="${l.group === 'income' ? 'pos' : ''}">${l.amount ? (l.group === 'income' ? '+' : '') + fmt(l.amount) + '만' : ''}</b></div>`;
    h += '</div>';
  }
  return h;
}

export function bind(root, ctx) {
  const ym = root.querySelector('h1') && pickMonth(ctx.args, projection());
  root.querySelectorAll('[data-check]').forEach((el) => el.addEventListener('change', async () => {
    await toggleCheck(ym, el.dataset.check);
    el.closest('.chk').classList.toggle('done', el.checked);
  }));
}
