// Plain judgments about the plan, worked out from the projection and the history, for the 1년 계획 tab:
// does the year add up (without the money the plan leaves out, such as a bonus), when cash runs short, what waiting to repay a
// bullet loan costs, and whether the plan's spending matches what was really spent.

import { yearlyAmount } from './plan.js';
import { uncounted } from './windfall.js';
import { groupTotal } from './tx.js';
import { fmt, monthLabel, josa } from './util.js';

const won = (x) => `${fmt(Math.abs(x), { dec: 0 })}만`;

// plan, proj: the projection; actual: { bm, months, yearlyPerMonth } of the plan's person (or null without
// history). yearlyPerMonth: what comes back every year (yearly and now-and-then categories), per month; one-offs
// such as a birth or a move are not in it.
export function planJudgment(plan, proj, actual) {
  const out = [];
  const rows = proj.rows;
  const first12 = rows.slice(0, 12);
  const year = rows[0].ym.slice(0, 4);
  const net = first12.reduce((a, r) => a + r.regular, 0);

  // the year, the lumps it counts on and the ones it leaves out (a bonus the family will not lean on)
  const lumps = (plan.items || []).filter((i) => i.group === 'income' && !i.off && (i.when ?? 'monthly') !== 'monthly')
    .map((i) => ({ name: i.name, amount: yearlyAmount(i, Number(year)) })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
  const left = uncounted(plan, Number(year));
  const leftOut = left.map((x) => x.name).join(', ');
  const big = lumps[0];
  if (net < 0) {
    out.push({ tone: 'warn', text: `${year}년 한 해로 보면 약 ${won(net)}이 모자라요${big ? ` (${big.name} ${won(big.amount)} 포함)` : ''}.` });
    if (left.length) out.push({ tone: 'info', text: `계획에 넣지 않은 돈 (${leftOut}) 없이 맞추려면 한 달에 약 ${won(net / 12)}씩 줄여야 해요.` });
    else if (big && big.amount * 2 >= -net) out.push({ tone: 'info', text: `${josa(big.name, '이', '가')} 약 ${won(big.amount - net)} 이상이면 한 해가 맞아요. 아니면 한 달에 약 ${won(net / 12)}씩 줄이면 돼요.` });
    else out.push({ tone: 'info', text: `한 달에 약 ${won(net / 12)}씩 줄이면 한 해가 맞아요.` });
    // living within the pay vs saving: loan principal and savings are what runs short
    const principal = first12.reduce((a, r) => a + r.lines.filter((l) => l.group === 'loan').reduce((b, l) => b + (l.principal || 0), 0), 0);
    const saved = first12.reduce((a, r) => a + r.saving, 0);
    const life = net + principal + saved;
    if (life >= 0 && principal + saved > 0) out.push({ tone: 'info', text: `생활비, 고정지출, 이자는 매달 수입으로 맞아요 (1년 약 ${won(life)} 남음). 모자란 돈은 대출 원금 ${won(principal)}과 저축 ${won(saved)}을 하느라 생겨요.` });
  } else {
    out.push({ tone: 'good', text: `${year}년 한 해로 보면 약 ${won(net)}이 남아요${left.length ? `. 계획에 넣지 않은 돈 (${leftOut})은 빼고 본 금액이에요` : ''}.` });
  }

  const short = rows.filter((r) => r.cashEnd < 0);
  if (short.length) {
    const cash = (plan.pools || []).find((p) => p.kind === 'cash')?.name || '여유 자금';
    out.push({ tone: 'warn', text: `${short.slice(0, 4).map((r) => monthLabel(r.ym)).join(', ')}${short.length > 4 ? ' 등' : ''}에 ${josa(cash, '이', '가')} 모자라요. 그때는 비상금에서 잠깐 꺼내 쓰고, 다음 목돈이 들어오면 채워 두세요.` });
  }

  // bullet loans: what waiting costs
  for (const l of (plan.loans || []).filter((x) => !x.off && x.type === 'bullet' && Number(x.balance) > 0 && x.rate)) {
    const perYear = (Number(l.balance) * l.rate) / 100;
    out.push({ tone: 'info', text: `${l.name} ${won(l.balance)}의 이자는 1년에 약 ${won(perYear)} (한 달 약 ${won(perYear / 12)})이에요. 갚을 돈을 주식으로 두고 기다리면, 그 주식이 1년에 ${l.rate}%보다 더 올라야 기다린 쪽이 이득이에요.` });
  }

  // plan vs what was really spent
  if (actual && actual.months.length >= 6) {
    const ms = actual.months.slice(-12);
    const real = ms.reduce((a, m) => a + groupTotal(actual.bm.get(m), 'fixed') + groupTotal(actual.bm.get(m), 'living'), 0) / ms.length + (actual.yearlyPerMonth || 0);
    const planned = first12.reduce((a, r) => a + r.fixed + r.living, 0) / first12.length;
    const d = planned - real;
    if (Math.abs(d) >= 10) {
      out.push({ tone: d > 0 ? 'good' : 'warn', text: d > 0
        ? `계획한 지출 (한 달 약 ${won(planned)})이 최근 1년 실제로 반복된 지출 (약 ${won(real)})보다 ${won(d)} 넉넉해요. 실제처럼 쓰면 한 해에 약 ${won(d * 12)}이 더 남아요.`
        : `최근 1년 실제로 반복된 지출 (한 달 약 ${won(real)})이 계획 (약 ${won(planned)})보다 ${won(d)} 많아요. 계획이 빠듯하게 잡혀 있어요.` });
    }
  }
  return out;
}
