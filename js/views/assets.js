// 자산과 목표: goals with progress, net worth from the latest Banksalad snapshot plus hand-entered items,
// investments and insurance as listed in the export.

import { state, projection } from '../store.js';
import { esc, fmt, money, monthLabel, won2man } from '../util.js';
import { goalStatus } from '../plan.js';
import { meter } from '../charts.js';

export function render() {
  const plan = state.plan;
  const proj = projection();
  let h = '<h1>자산과 목표</h1>';

  const gs = goalStatus(plan, proj);
  if (gs.length) {
    h += '<h2>목표</h2><div class="list">';
    for (const g of gs) {
      let now, target, label;
      if (g.loan) {
        const start = g.startValue || 0;
        now = start - (g.endValue ?? start);
        target = start;
        label = `지금 ${fmt(start)}만, ${monthLabel(g.lastYm, true)} 예상 잔액 ${fmt(g.endValue ?? start)}만`;
      } else {
        now = g.startValue || 0; target = g.target || 0;
        label = `지금 ${fmt(now)}만, ${monthLabel(g.lastYm, true)} 예상 ${fmt(g.endValue)}만 / 목표 ${fmt(target)}만`;
      }
      h += `<div class="box"><div class="row"><b>${esc(g.name)}</b><span>${g.due ? `목표 ${monthLabel(g.due, true)}` : ''}</span></div>${meter(now, target)}
        <div class="row"><small>${label}</small><small class="${g.onTime === false ? 'neg' : g.reached ? 'pos' : ''}">${g.reached ? `계획대로면 ${monthLabel(g.reached, true)} 달성` : g.beyond ? '계획 기간 뒤 목표' : '계획 기간 안에 못 함'}</small></div>${g.note ? `<div class="info">${esc(g.note)}</div>` : ''}</div>`;
    }
    h += '</div>';
  }

  const snap = state.snapshot;
  const manual = plan.manualAssets || [];
  const assets = [];
  if (snap) for (const a of snap.assets) if (a.amount) assets.push({ group: a.group, name: a.name, amount: won2man(a.amount) });
  for (const a of manual) assets.push({ group: a.group || '직접 입력', name: a.name, amount: Number(a.amount) || 0, note: a.note });
  const debts = (plan.loans || []).filter((l) => !l.off).map((l) => ({ name: l.name, amount: Number(l.balance) || 0 }));
  const ta = assets.reduce((a, x) => a + x.amount, 0), td = debts.reduce((a, x) => a + x.amount, 0);

  h += `<h2>순자산 <small>${snap?.asof ? `뱅크샐러드 ${snap.asof} 기준 + 직접 입력` : '직접 입력 기준'}</small></h2>`;
  h += `<div class="cards"><div class="card"><div class="cl">자산</div><div class="cv">${money(ta)}</div></div><div class="card"><div class="cl">부채</div><div class="cv">${money(td)}</div></div><div class="card"><div class="cl">순자산</div><div class="cv">${money(ta - td)}</div></div></div>`;

  const groups = new Map();
  for (const a of assets) groups.set(a.group, (groups.get(a.group) || 0) + a.amount);
  h += '<div class="tw"><table><thead><tr><th>구분</th><th>금액 (만원)</th><th>비중</th></tr></thead><tbody>';
  for (const [g, v] of [...groups.entries()].sort((a, b) => b[1] - a[1])) h += `<tr><td>${esc(g)}</td><td class="n">${fmt(v, { dec: 0 })}</td><td class="n">${ta ? Math.round((100 * v) / ta) : 0}%</td></tr>`;
  h += '</tbody></table></div>';
  if (manual.length) h += `<div class="info">직접 입력: ${manual.map((a) => `${esc(a.name)} ${money(Number(a.amount) || 0)}`).join(', ')}. 바꾸려면 더보기 > 직접 입력 자산으로 가세요.</div>`;

  if (snap?.invest?.length) {
    const inv = [...snap.invest].sort((a, b) => b.value - a.value);
    const tv = inv.reduce((a, x) => a + x.value, 0), tc = inv.reduce((a, x) => a + x.cost, 0);
    h += `<h2>투자 <small>평가 ${money(won2man(tv))}, 손익 ${money(won2man(tv - tc), { sign: true })}</small></h2><div class="tw"><table><thead><tr><th>종목</th><th>평가 (만원)</th><th>수익률</th><th>회사</th></tr></thead><tbody>`;
    for (const x of inv) h += `<tr><td>${esc(x.name.length > 16 ? x.name.slice(0, 15) + '..' : x.name)}</td><td class="n">${fmt(won2man(x.value), { dec: 0 })}</td><td class="n ${x.ret < 0 ? 'neg' : 'pos'}">${x.ret ? x.ret.toFixed(1) + '%' : ''}</td><td>${esc(x.org)}</td></tr>`;
    h += '</tbody></table></div>';
  }
  if (snap?.insurance?.length) {
    h += '<h2>보험 <small>뱅크샐러드에 보이는 계약</small></h2><div class="list">';
    for (const x of snap.insurance) h += `<div class="row"><span>${esc(x.name)}<br><small>${esc(x.org)}, ${esc(x.status)}, ${esc(String(x.start).slice(0, 10))} ~ ${esc(String(x.end).slice(0, 10))}</small></span></div>`;
    h += '</div>';
  }
  if (!snap) h += '<div class="info">뱅크샐러드 엑셀을 가져오면 계좌, 투자, 보험이 여기에 나와요.</div>';
  return h;
}
