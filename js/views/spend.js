// 지출: the joined history (Banksalad + 편한가계부, see unify.js) for one person or everyone. Spending that comes
// back on a schedule is sorted into monthly, yearly and now-and-then categories (recurring.js); every category
// opens to show its payees and real transactions. Yearly items can go straight into the plan.

import { state, history, monthly, planPerson } from '../store.js';
import { esc, fmt, monthLabel, uid, won2man, median, toast } from '../util.js';
import { compareToSurvey, sizeName, SURVEY_SOURCE } from '../benchmark.js';
import { labelStats, bigRows, groupTotal, GROUP_NAMES, classify, yearAverages } from '../tx.js';
import { recurring, categoryDetail } from '../recurring.js';
import { lines } from '../charts.js';

const view = { person: null };
const round1 = (x) => Math.round(x * 10) / 10;

function chips(key, opts, cur) {
  return `<div class="chips">${opts.map(([v, l]) => `<button class="chip${v === cur ? ' on' : ''}" data-${key}="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
}

function ymText(d) {
  return d ? `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월` : '';
}

const monthsText = (ms) => ms.map((m) => `${m}월`).join(', ');

// one tap-to-open row: title (with a small line under it), amount on the right, body inside
function drow(title, sub, amount, amountSub, body) {
  return `<details class="drow"><summary><span>${title}${sub ? `<span class="sub">${sub}</span>` : ''}</span><span class="amt"><b>${amount}</b>${amountSub ? `<span class="sub">${amountSub}</span>` : ''}</span></summary><div class="dbody">${body}</div></details>`;
}

function examplesHtml(list, title = '최근 거래') {
  if (!list?.length) return '';
  return `<h4>${title}</h4>` + list.map((e) => `<div class="ex"><span><small>${esc(e.d.slice(2))}</small> ${esc(e.memo)}</span><b>${fmt(e.amount)}</b></div>`).join('');
}

function inPlan(plan, label) {
  return (plan.items || []).some((i) => !i.off && i.name && (i.name.includes(label) || label.includes(i.name)));
}

export function render() {
  const plan = state.plan;
  const { rows } = history();
  if (!rows.length) {
    return `<h1>지출</h1><div class="box">뱅크샐러드나 편한가계부 엑셀을 가져오면 여기서 어디에 얼마나 쓰는지 볼 수 있어요.<br><br>
      뱅크샐러드: 가계부 > 설정 > 파일로 받기 (한 번에 1년씩)<br>
      편한가계부: 설정 > 백업 > 엑셀 파일로 내보내기<br><br>
      <a class="btn" href="#/settings">가져오러 가기</a></div>`;
  }
  const people = plan.people || [];
  const ids = ['all', 'other', ...people.map((p) => p.id)];
  if (!ids.includes(view.person)) view.person = planPerson();
  const mine = view.person === planPerson();
  const rules = plan.rules || [];
  const { tx, bm, months } = monthly(view.person);
  const first = tx.length ? tx[tx.length - 1].d : '';
  let h = `<h1>지출 <small>${ymText(first)}부터 ${tx.length.toLocaleString()}건</small></h1>`;
  if (people.length) h += chips('person', [['all', '전체'], ...people.map((p) => [p.id, p.name]), ['other', '기타']], view.person);
  if (!months.length) return h + '<div class="box">아직 한 달을 다 채운 기록이 없어요.</div>';

  // the last year at a glance
  const last12 = months.slice(-12);
  const avg = (g) => last12.reduce((a, m) => a + groupTotal(bm.get(m), g), 0) / (last12.length || 1);
  const med = (g) => median(last12.map((m) => groupTotal(bm.get(m), g)));
  const planLiving = (plan.items || []).filter((i) => i.group === 'living' && (i.when ?? 'monthly') === 'monthly' && !i.off).reduce((a, i) => a + Number(i.amount || 0), 0);
  h += `<div class="cards">
    <div class="card"><div class="cl">생활비, 최근 1년</div><div class="cv">${fmt(avg('living'))}</div><div class="cn">보통 달 ${fmt(med('living'))}${mine ? `, 계획 ${fmt(planLiving)}` : ''}</div></div>
    <div class="card"><div class="cl">고정지출</div><div class="cv">${fmt(avg('fixed'))}</div><div class="cn">보통 달 ${fmt(med('fixed'))}</div></div>
    <div class="card"><div class="cl">수입</div><div class="cv">${fmt(avg('income'))}</div><div class="cn">보통 달 ${fmt(med('income'))}</div></div>
  </div>`;

  // spending that comes back
  const rec = recurring(tx, rules, months);
  const sum = (list, k) => list.reduce((a, g) => a + g[k], 0);
  h += '<h2>반복해서 나가는 돈</h2><div class="info">기록에서 다시 나오는 지출을 찾아 묶었어요. 누르면 어디에 냈는지와 실제 거래가 보여요.</div>';
  if (rec.monthly.length) {
    h += `<h3>매달 <small>한 달 약 ${fmt(sum(rec.monthly, 'perMonth'))}만</small></h3><div class="list">`;
    for (const g of rec.monthly) {
      let body = '<h4>내는 곳</h4>' + g.items.map((i) => `<div class="ex"><span>${esc(i.name)} <small>12개월 중 ${i.months}번</small></span><b>월 ${fmt(i.perMonth)}</b></div>`).join('');
      body += examplesHtml(g.items.flatMap((i) => i.examples).sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 5));
      const sub = g.items.length > 1 ? `${g.items.length}곳` : g.items[0].name !== g.label ? esc(g.items[0].name) : '';
      h += drow(esc(g.label), sub, `월 ${fmt(g.perMonth)}만`, inPlan(plan, g.label) && mine ? '계획에 있음' : '', body);
    }
    h += '</div>';
  }
  if (rec.yearly.length) {
    h += `<h3>해마다 정해진 달에 <small>1년 약 ${fmt(sum(rec.yearly, 'perYear'))}만</small></h3><div class="list">`;
    for (const g of rec.yearly) {
      let body = g.items.length ? '<h4>내는 곳</h4>' + g.items.map((i) => `<div class="ex"><span>${esc(i.name)} <small>${monthsText(i.usual)}</small></span><b>1년 ${fmt(i.perYear)}</b></div>`).join('') : '';
      body += examplesHtml(g.examples, '지난 거래');
      body += `<button class="mini" data-addyearly="${esc(g.label)}|${round1(g.perYear)}|${g.usual.join(',')}">계획에 넣기</button>`;
      h += drow(esc(g.label), monthsText(g.usual), `1년 ${fmt(g.perYear)}만`, inPlan(plan, g.label) && mine ? '계획에 있음' : `월 ${fmt(g.perYear / 12)}만 꼴`, body);
    }
    h += '</div>';
  }
  if (rec.occasional.length) {
    h += `<h3>가끔 <small>달은 정해져 있지 않지만 해마다 나가는 돈, 1년 약 ${fmt(sum(rec.occasional, 'perYear'))}만</small></h3><div class="list">`;
    for (const g of rec.occasional) {
      let body = examplesHtml(g.examples, '지난 거래');
      body += `<button class="mini" data-addyearly="${esc(g.label)}|${round1(g.perYear)}|">계획에 넣기 (매달 나눠서)</button>`;
      h += drow(esc(g.label), '', `1년 ${fmt(g.perYear)}만`, inPlan(plan, g.label) && mine ? '계획에 있음' : `월 ${fmt(g.perYear / 12)}만 꼴`, body);
    }
    h += '</div>';
  }
  if (!rec.monthly.length && !rec.yearly.length && !rec.occasional.length) h += '<div class="box">아직 반복되는 지출을 찾을 만큼 기록이 많지 않아요.</div>';

  // compared with the national average for the family size of each month (plan.household)
  if (view.person === 'all' || !people.length) {
    const cmp = compareToSurvey(tx, rules, last12, plan.household);
    const mixed = cmp.sizes.length > 1;
    const avgName = mixed ? '같은 식구 수 가구' : sizeName(cmp.sizes[0]?.[0] || 4);
    const sizeNote = !(plan.household || []).length ? ' 식구 수를 정하지 않아서 4인 가구로 봤어요. 더보기 > 식구 수에서 바꿀 수 있어요.'
      : mixed ? ` 식구 수에 맞춰 ${cmp.sizes.map(([k, c]) => `${sizeName(k)} ${c}달`).join(', ')} 평균을 썼어요.` : '';
    const tone = cmp.ours > cmp.avg * 1.1 ? '많아요' : cmp.ours < cmp.avg * 0.9 ? '적어요' : '비슷해요';
    h += `<h2>${avgName} 평균과 비교 <small>최근 1년, 한 달</small></h2><div class="info">우리 집 ${fmt(cmp.ours)}만, 평균 ${fmt(cmp.avg)}만으로 ${tone === '비슷해요' ? '평균과 비슷해요' : `평균보다 ${fmt(Math.abs(cmp.ours - cmp.avg))}만 ${tone}`}. 누르면 어떤 분류가 들어갔는지 보여요.${sizeNote}</div><div class="list">`;
    for (const r of cmp.rows) {
      const tag = r.verdict === 'more' ? `<span class="tag more">${fmt(r.diff)}만 많아요</span>` : r.verdict === 'less' ? `<span class="tag less">${fmt(-r.diff)}만 적어요</span>` : '';
      let body = `<div class="ex"><span>${avgName} 평균</span><b>${fmt(r.avg)}</b></div>`;
      body += r.labels.length ? '<h4>들어간 분류</h4>' + r.labels.map(([k, v]) => `<div class="ex"><span>${esc(k)}</span><b>${fmt(v)}</b></div>`).join('') : '<div class="info">이 분류에 들어간 지출이 없어요.</div>';
      if (r.verdict === 'more') body += `<div class="info">평균만큼 쓰면 한 달 약 ${fmt(r.diff)}만, 1년 약 ${fmt(r.diff * 12, { dec: 0 })}만을 아낄 수 있어요.</div>`;
      h += drow(`${esc(r.name)} ${tag}`, '', `${fmt(r.ours)}만`, `평균 ${fmt(r.avg)}`, body);
    }
    h += '</div>';
    if (cmp.leftOut.total >= 1) h += `<div class="info">보험, 세금, 선물, 경조사, 가족 행사, 출산처럼 조사에서 소비로 보지 않거나 한 번뿐인 돈 (한 달 약 ${fmt(cmp.leftOut.total)}만)은 뺐어요. 비교 기준: ${esc(SURVEY_SOURCE)}.</div>`;
  } else {
    h += '<div class="info">가구 평균과 비교하려면 위에서 "전체"를 골라 주세요.</div>';
  }

  // living costs by category
  const ls = labelStats(bm, last12, 'living');
  if (ls.length) {
    const budget = mine ? plan.budget || {} : null;
    const det = categoryDetail(tx, rules, last12, 'living');
    h += `<h2>생활비, 최근 1년 <small>한 달 평균</small></h2><div class="list">`;
    for (const s of ls) {
      const d = det[s.label] || {};
      let body = `<div class="ex"><span>보통 달</span><b>${fmt(s.median)}</b></div><div class="ex"><span>가장 많이 쓴 달</span><b>${fmt(s.max)}</b></div>`;
      if (d.payees?.length) body += '<h4>많이 쓴 곳 (1년 합계)</h4>' + d.payees.map((p) => `<div class="ex"><span>${esc(p.name)} <small>${p.n}번</small></span><b>${fmt(p.total)}</b></div>`).join('');
      body += examplesHtml(d.examples);
      const sub = [s.lumpy ? '들쭉날쭉' : '', budget && budget[s.label] != null ? `예산 ${fmt(budget[s.label])}` : ''].filter(Boolean).join(', ');
      h += drow(esc(s.label), sub, `${fmt(s.mean)}만`, '', body);
    }
    h += '</div>';
    if (budget) h += '<button class="btn ghost" data-act="budget">보통 달 금액으로 예산 정하기</button>';
  }

  // per year
  const avgs = yearAverages(bm, months);
  if (avgs.length > 1) {
    h += '<h2>해마다 한 달 평균 <small>만원</small></h2><div class="tw"><table><thead><tr><th></th><th>수입</th><th>대출</th><th>고정</th><th>생활비</th><th>연간</th><th>지출 합계</th></tr></thead><tbody>';
    for (const r of avgs.slice(-6)) h += `<tr><td>${r.year}${r.n < 12 ? ` <small>${r.n}개월</small>` : ''}</td><td class="n">${fmt(r.income)}</td><td class="n">${fmt(r.loan)}</td><td class="n">${fmt(r.fixed)}</td><td class="n">${fmt(r.living)}</td><td class="n">${fmt(r.yearly)}</td><td class="n b">${fmt(r.loan + r.fixed + r.living + r.yearly)}</td></tr>`;
    h += '</tbody></table></div>';
  }

  // the long run: 12-month averages, so seasons and one-off months do not hide the trend
  if (months.length >= 18) {
    const spend = months.map((m) => groupTotal(bm.get(m), 'fixed') + groupTotal(bm.get(m), 'living') + groupTotal(bm.get(m), 'yearly'));
    const inc = months.map((m) => groupTotal(bm.get(m), 'income'));
    const roll = (arr) => arr.map((_, i) => (i < 11 ? null : arr.slice(i - 11, i + 1).reduce((a, b) => a + b, 0) / 12));
    const labs = months.map((m) => (m.endsWith('-01') ? m.slice(0, 4) : ''));
    h += '<h2>길게 보면 <small>최근 12개월 평균, 한 달 만원</small></h2>';
    h += lines(labs, [{ name: '수입', values: roll(inc) }, { name: '지출 (대출 빼고)', values: roll(spend) }], { every: 1, dots: false });
    h += '<div class="info">달마다 오르내리는 것을 빼고 1년 평균으로 이어 그린 선이에요. 두 선 사이가 벌어지면 그만큼 남고, 좁혀지면 빠듯해져요.</div>';
  }

  const recent = months.slice(-24);

  // big single spends (a text seen in 4 or more months is a monthly bill)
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
  if (state.ledger.length) h += '<div class="info">편한가계부는 손으로 적은 기록이라 빠진 게 있을 수 있어요. 정확한 합계보다 어느 달에 얼마쯤 나가는지 보는 데 써 주세요.</div>';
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
