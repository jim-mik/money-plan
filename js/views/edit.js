// Plan editor: one generic form per section. Changes save at once; amounts in 만원.

import { state } from '../store.js';
import { esc, uid, toast } from '../util.js';
import { parseWhen, formatWhen, describeWhen, EVENT_KINDS } from '../plan.js';
import { LOAN_TYPES } from '../loans.js';
import { GROUP_NAMES } from '../tx.js';
import { WINDFALL_KINDS } from '../windfall.js';

const poolOpts = (blank = true) => (p) => [...(blank ? [['', '-']] : []), ...(p.pools || []).filter((x) => x.kind !== 'cash').map((x) => [x.id, x.name])];
const loanOpts = (p) => [['', '-'], ...(p.loans || []).map((x) => [x.id, x.name])];
const srcOpts = (p) => [['cash', '여유 자금'], ['outside', '계획 밖 (투자 매도 등)'], ...(p.pools || []).filter((x) => x.kind !== 'cash').map((x) => [x.id, x.name])];
const dstOpts = (p) => [['cash', '여유 자금'], ...(p.pools || []).filter((x) => x.kind !== 'cash').map((x) => [x.id, x.name])];

const ITEM_FIELDS = (extra = []) => [
  { f: 'name', label: '이름' }, { f: 'amount', label: '금액 (만원)', t: 'num' },
  { f: 'when', label: '언제', t: 'when' }, ...extra,
  { f: 'from', label: '시작 달', t: 'month' }, { f: 'to', label: '끝 달', t: 'month' },
  { f: 'note', label: '메모' }, { f: 'off', label: '끄기 (계획에 넣지 않음)', t: 'bool' },
];

export const SECTIONS = {
  basic: { title: '기본', hint: '이름, 시작 달, 기간, 월급날', obj: (p) => p, fields: [
    { f: 'name', label: '이름' }, { f: 'start', label: '계획 시작 달', t: 'month' }, { f: 'horizon', label: '보여 줄 개월 수', t: 'num' }, { f: 'payday', label: '월급날 (일)', t: 'num' }, { f: 'note', label: '메모' }] },
  pools: { title: '통장 잔액과 목표', hint: '여유 자금, 비상금, 아이 계좌, 투자', list: 'pools', fields: [
    { f: 'name', label: '이름' }, { f: 'kind', label: '종류', t: 'sel', opts: () => [['cash', '여유 자금 (남는 돈이 쌓이는 곳, 하나만)'], ['emergency', '비상금'], ['kids', '아이'], ['invest', '투자'], ['other', '기타']] },
    { f: 'balance', label: '시작 잔액 (만원)', t: 'num' }, { f: 'target', label: '목표 (만원)', t: 'num' }, { f: 'note', label: '메모' }], add: () => ({ id: uid('p'), kind: 'other', name: '새 통장', balance: 0 }) },
  income: { title: '수입', hint: '급여, 성과급, 수당', list: 'items', group: 'income', fields: ITEM_FIELDS() },
  fixed: { title: '고정지출', hint: '관리비, 보험, 통신, 해마다 내는 돈', list: 'items', group: 'fixed', fields: ITEM_FIELDS([{ f: 'account', label: '내는 통장' }]) },
  living: { title: '생활비', hint: '한 달 생활비 예산', list: 'items', group: 'living', fields: ITEM_FIELDS([{ f: 'account', label: '통장' }]) },
  saving: { title: '저축', hint: '아이 계좌, 적금, 우리사주', list: 'items', group: 'saving', fields: ITEM_FIELDS([{ f: 'pool', label: '모이는 곳', t: 'sel', opts: poolOpts() }, { f: 'account', label: '보내는 통장' }, { f: 'payroll', label: '급여에서 공제 (실수령에서 이미 빠짐)', t: 'bool' }]) },
  loans: { title: '대출', hint: '잔액, 금리, 상환 방식', list: 'loans', fields: [
    { f: 'name', label: '이름' }, { f: 'type', label: '방식', t: 'sel', opts: () => Object.entries(LOAN_TYPES) },
    { f: 'balance', label: '시작 잔액 (만원)', t: 'num' }, { f: 'rate', label: '금리 (%)', t: 'num' },
    { f: 'payment', label: '월 상환액 (원리금균등) 또는 월 원금 (원금 분할)', t: 'num' }, { f: 'maturity', label: '만기', t: 'month' },
    { f: 'feeRate', label: '중도상환해약금 (%)', t: 'num' }, { f: 'account', label: '나가는 통장' }, { f: 'auto', label: '자동이체', t: 'bool' },
    { f: 'from', label: '시작 달', t: 'month' }, { f: 'note', label: '메모' }, { f: 'off', label: '끄기', t: 'bool' }],
  add: () => ({ id: uid('L'), name: '새 대출', type: 'annuity', balance: 0, rate: 0, payment: 0 }) },
  events: { title: '일정', hint: '미리 갚기, 돈 옮기기, 한 번만 들어오거나 나가는 돈, 할 일', list: 'events', fields: [
    { f: 'month', label: '달', t: 'month' }, { f: 'kind', label: '종류', t: 'sel', opts: () => Object.entries(EVENT_KINDS) },
    { f: 'name', label: '이름' }, { f: 'amount', label: '금액 (만원)', t: 'num' },
    { f: 'loan', label: '갚을 대출', t: 'sel', opts: loanOpts, show: (r) => r.kind === 'prepay' },
    { f: 'from', label: '어디서', t: 'sel', opts: srcOpts, show: (r) => r.kind === 'prepay' || r.kind === 'move' },
    { f: 'to', label: '어디로', t: 'sel', opts: dstOpts, show: (r) => r.kind === 'move' },
    { f: 'on', label: '계산에 넣기', t: 'bool' }, { f: 'proposal', label: '제안 (아직 안 정함)', t: 'bool' }, { f: 'note', label: '메모' }],
  add: (p) => ({ id: uid('e'), month: p.start, kind: 'note', name: '새 일정', amount: 0, on: true }), sort: (a, b) => (a.month < b.month ? -1 : 1) },
  sweep: { title: '남는 돈 규칙', hint: '여유 자금을 얼마 남기고 어디로 보낼지', obj: (p) => (p.sweep ||= { on: true, targets: [] }), fields: [
    { f: 'on', label: '남는 돈 자동 배분', t: 'bool' }, { f: 'floor', label: '항상 남길 최소 여유 자금 (만원)', t: 'num' },
    { f: 'min', label: '이보다 적으면 옮기지 않음 (만원)', t: 'num' }, { f: 'unit', label: '옮기는 단위 (만원)', t: 'num' }, { f: 'lookahead', label: '앞으로 몇 개월을 버틸지', t: 'num' }],
  sub: { title: '보내는 순서', list: (p) => (p.sweep.targets ||= []), fields: [
    { f: 'pool', label: '통장', t: 'sel', opts: poolOpts() }, { f: 'loan', label: '또는 대출', t: 'sel', opts: loanOpts }, { f: 'upTo', label: '통장은 이 금액까지 (비우면 제한 없음)', t: 'num' }],
  add: () => ({ pool: '', loan: '' }), order: true } },
  windfall: { title: '목돈 쓰는 순서', hint: '성과급처럼 계획에 넣지 않은 돈 (수입에서 끈 것)이 들어오면 쓰는 순서', list: 'windfall', fields: [
    { f: 'name', label: '이름' }, { f: 'kind', label: '얼마나', t: 'sel', opts: () => Object.entries(WINDFALL_KINDS) },
    { f: 'amount', label: '금액 (만원)', t: 'num', show: (r) => r.kind === 'amount' }, { f: 'note', label: '메모' }],
  add: () => ({ id: uid('w'), name: '새 순서', kind: 'amount', amount: 0 }), order: true },
  goals: { title: '목표', hint: '비상금, 대출 다 갚기', list: 'goals', fields: [
    { f: 'name', label: '이름' }, { f: 'pool', label: '통장 잔액 목표', t: 'sel', opts: poolOpts() }, { f: 'loan', label: '또는 대출 0 목표', t: 'sel', opts: loanOpts },
    { f: 'target', label: '목표 금액 (만원)', t: 'num' }, { f: 'due', label: '언제까지', t: 'month' }, { f: 'note', label: '메모' }],
  add: () => ({ id: uid('g'), name: '새 목표' }) },
  budget: { title: '분류별 생활비 예산', hint: '뱅크샐러드 대분류별로 이번 달 실제와 비교', map: 'budget' },
  rules: { title: '분류 규칙', hint: '거래 내용으로 대출, 저축, 제외 등 정하기', list: 'rules', fields: [
    { f: 'match', label: '내용에 들어 있는 글자 (정규식 가능)' }, { f: 'pay', label: '결제수단에 들어 있는 글자' },
    { f: 'type', label: '타입 (지출, 수입, 이체)' }, { f: 'c1', label: '대분류' }, { f: 'c2', label: '소분류' },
    { f: 'amt', label: '금액 (원, 이 금액만)', t: 'num' },
    { f: 'src', label: '어느 자료', t: 'sel', opts: () => [['', '모두'], ['banksalad', '뱅크샐러드'], ['ledger', '편한가계부']] },
    { f: 'group', label: '어디로', t: 'sel', opts: () => Object.entries(GROUP_NAMES) }, { f: 'label', label: '보여 줄 이름' }, { f: 'off', label: '끄기', t: 'bool' }],
  add: () => ({ id: uid('r'), match: '', group: 'ignore' }), order: true },
  people: { title: '사람 구분', hint: '편한가계부 자산 이름으로 누가 낸 돈인지 나누기', list: 'people', fields: [
    { f: 'name', label: '이름' }, { f: 'match', label: '자산 이름에 들어 있는 글자 (정규식 가능)' }],
  add: () => ({ id: uid('p'), name: '새 사람', match: '' }) },
  household: { title: '식구 수', hint: '가구 평균과 비교할 때 써요. 아이가 태어나면 그달부터 한 줄 더해요', list: 'household', fields: [
    { f: 'from', label: '언제부터', t: 'month' }, { f: 'size', label: '몇 명', t: 'num' }],
  add: (p) => ({ from: p.start, size: 4 }) },
  manualAssets: { title: '직접 입력 자산', hint: '집 시세, 우리사주처럼 뱅크샐러드에 안 잡히는 것', list: 'manualAssets', fields: [
    { f: 'name', label: '이름' }, { f: 'group', label: '구분' }, { f: 'amount', label: '금액 (만원)', t: 'num' }, { f: 'note', label: '메모' }],
  add: () => ({ name: '새 자산', group: '기타', amount: 0 }) },
};

function input(fd, row, plan) {
  const v = row[fd.f];
  const id = `f-${fd.f}`;
  if (fd.t === 'bool') return `<label class="sw"><input type="checkbox" data-f="${fd.f}" ${v ? 'checked' : ''}><span>${esc(fd.label)}</span></label>`;
  let ctl;
  if (fd.t === 'num') ctl = `<input type="number" step="any" inputmode="decimal" data-f="${fd.f}" value="${v ?? ''}">`;
  else if (fd.t === 'month') ctl = `<input type="month" data-f="${fd.f}" value="${esc(v || '')}">`;
  else if (fd.t === 'when') ctl = `<input type="text" data-f="${fd.f}" value="${esc(formatWhen(v))}" placeholder="매월 / 4,8 / 6:15, 9:36 / 2027-04"><small>${esc(describeWhen(v))}</small>`;
  else if (fd.t === 'sel') ctl = `<select data-f="${fd.f}">${fd.opts(plan).map(([k, l]) => `<option value="${esc(k)}" ${String(v ?? '') === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else ctl = `<input type="text" data-f="${fd.f}" value="${esc(v ?? '')}">`;
  return `<label class="${id}">${esc(fd.label)}${ctl}</label>`;
}

function rowsOf(sec, plan) {
  if (typeof sec.list === 'function') return sec.list(plan);
  const arr = (plan[sec.list] ||= []);
  return sec.group ? arr.filter((x) => x.group === sec.group) : arr;
}

function listHtml(sec, plan, path) {
  let rows = rowsOf(sec, plan);
  let h = '';
  rows.forEach((r, i) => {
    h += `<div class="erow${r.off ? ' off' : ''}" data-path="${path}" data-i="${i}"><div class="ef">${sec.fields.filter((fd) => !fd.show || fd.show(r)).map((fd) => input(fd, r, plan)).join('')}</div>
      <div class="eb">${sec.order ? `<button class="mini" data-up>위로</button>` : ''}<button class="mini danger" data-del>지우기</button></div></div>`;
  });
  return h + `<button class="btn ghost" data-add="${path}">추가</button>`;
}

export function render({ args }) {
  const plan = state.plan;
  const sec = SECTIONS[args[0]];
  if (!sec || !plan) return '<h1>계획 고치기</h1><div class="info">없는 항목이에요.</div>';
  let h = `<div id="ed"><div class="crumb"><a href="#/settings">더보기</a></div><h1>${esc(sec.title)}</h1>`;
  if (sec.hint) h += `<div class="info">${esc(sec.hint)}. 고치면 바로 저장돼요.</div>`;
  if (sec.obj) {
    const o = sec.obj(plan);
    h += `<div class="erow" data-path="obj"><div class="ef">${sec.fields.map((fd) => input(fd, o, plan)).join('')}</div></div>`;
    if (sec.sub) h += `<h2>${esc(sec.sub.title)}</h2>` + listHtml(sec.sub, plan, 'sub');
  } else if (sec.map) {
    const m = (plan[sec.map] ||= {});
    h += '<div class="erow" data-path="map"><div class="ef">' + Object.entries(m).map(([k, v]) => `<label>${esc(k)}<input type="number" step="any" inputmode="decimal" data-k="${esc(k)}" value="${v}"></label>`).join('') + '</div></div>';
    h += '<div class="form"><label>새 분류<input id="nk" type="text" placeholder="예: 식비"></label><button class="btn ghost" id="addk">추가</button></div>';
    h += '<div class="info">값을 비우면 그 분류는 지워져요. 지출 탭의 "보통 달 금액으로 예산 정하기"로 한 번에 채울 수도 있어요.</div>';
  } else {
    if (sec.group === 'income' || sec.group === 'fixed') h += '<div class="info">언제: 매월 / 4,8 (매년 4월과 8월) / 6:15, 9:36 (6월 15만, 9월 36만) / 2027-04 (그 달 한 번)</div>';
    h += listHtml(sec, plan, 'list');
  }
  return h + '</div>';
}

export function bind(main, ctx) {
  const plan = state.plan;
  const sec = SECTIONS[ctx.args[0]];
  const root = main.querySelector('#ed');
  if (!sec || !plan || !root) return;
  const secOf = (path) => (path === 'sub' ? sec.sub : sec);
  const target = (el) => {
    const box = el.closest('.erow');
    if (box.dataset.path === 'obj') return sec.obj(plan);
    return rowsOf(secOf(box.dataset.path), plan)[Number(box.dataset.i)];
  };
  root.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.dataset.k != null) {
      const v = el.value.trim();
      if (v === '') delete plan.budget[el.dataset.k]; else plan.budget[el.dataset.k] = Number(v);
      await ctx.save(['plan']);
      return;
    }
    if (!el.dataset.f) return;
    const box = el.closest('.erow');
    const s = secOf(box.dataset.path);
    const fd = (s.fields || []).find((x) => x.f === el.dataset.f);
    const row = target(el);
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (fd?.t === 'num') v = v === '' ? null : Number(v);
    if (fd?.t === 'when') v = parseWhen(v);
    if (fd?.t === 'month' && v === '') v = null;
    if (v === null || v === '') delete row[el.dataset.f]; else row[el.dataset.f] = v;
    if (el.dataset.f === 'kind' && row.kind === 'cash') row.id = 'cash';
    await ctx.save(['plan']);
    toast('저장했어요', 1200);
  });
  root.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', async () => {
    const s = secOf(b.dataset.add);
    const fresh = s.add ? s.add(plan) : { id: uid('i'), group: s.group, name: '새 항목', amount: 0, when: 'monthly' };
    if (typeof s.list === 'function') s.list(plan).push(fresh); else (plan[s.list] ||= []).push(fresh);
    await ctx.save(['plan']);
  }));
  root.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('이 항목을 지울까요?')) return;
    const box = b.closest('.erow');
    const s = secOf(box.dataset.path);
    const row = rowsOf(s, plan)[Number(box.dataset.i)];
    const arr = typeof s.list === 'function' ? s.list(plan) : plan[s.list];
    arr.splice(arr.indexOf(row), 1);
    await ctx.save(['plan']);
  }));
  root.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', async () => {
    const box = b.closest('.erow');
    const s = secOf(box.dataset.path);
    const arr = typeof s.list === 'function' ? s.list(plan) : plan[s.list];
    const i = Number(box.dataset.i);
    if (i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
    await ctx.save(['plan']);
  }));
  root.querySelector('#addk')?.addEventListener('click', async () => {
    const k = root.querySelector('#nk').value.trim();
    if (!k) return;
    (plan.budget ||= {})[k] = 0;
    await ctx.save(['plan']);
  });
}
