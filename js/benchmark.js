// How a household's spending compares with the national average for households of its size:
// 국가데이터처 가계동향조사, 2025년 4/4분기, 표 1.8 전국가구 가구원수별 가계수지, 월평균, 천원 -> 만원.
// Each month is compared with the average for the family size of that month (plan.household), so a year
// with a birth in it mixes the 3-person and 4-person averages.
// Our categories are the family's own, so they are matched to the survey's by name. Insurance, taxes,
// gifts to others and interest are not consumption in the survey (보험은 일부, 나머지는 비소비지출), and a
// birth is a one-off, so they are left out of the comparison and listed apart.

import { classify } from './tx.js';

export const SURVEY_SOURCE = '국가데이터처 가계동향조사 2025년 4분기, 가구원수별';

// Per size (5 = 5명 이상): food = 식료품, 비주류음료 + 주류, 담배 + 음식, 숙박.
export const SURVEY_BY_SIZE = {
  1: { total: 179.9, income: 310.8, edu: 1.7, food: 60.9, clothes: 9.7, health: 14.0, housing: 31.9, comm: 10.3, transport: 19.9, fun: 10.5, goods: 5.8, other: 15.3 },
  2: { total: 276.8, income: 518.8, edu: 4.0, food: 95.3, clothes: 14.4, health: 25.0, housing: 32.4, comm: 14.6, transport: 36.1, fun: 16.8, goods: 12.3, other: 25.9 },
  3: { total: 396.0, income: 761.5, edu: 25.7, food: 128.9, clothes: 25.1, health: 31.4, housing: 37.7, comm: 22.0, transport: 46.8, fun: 23.5, goods: 18.2, other: 36.7 },
  4: { total: 496.1, income: 828.2, edu: 65.2, food: 154.3, clothes: 32.5, health: 31.3, housing: 42.0, comm: 28.1, transport: 55.9, fun: 31.3, goods: 19.0, other: 36.6 },
  5: { total: 521.7, income: 902.0, edu: 83.1, food: 153.2, clothes: 35.4, health: 32.9, housing: 42.0, comm: 32.2, transport: 59.0, fun: 29.1, goods: 16.6, other: 38.4 },
};

// Family size in a month from plan.household ([{ from: 'YYYY-MM', size }]): the last entry that has started;
// before the first entry, the first one's size; with no entries, 4.
export function sizeIn(household, month) {
  const list = (household || []).filter((h) => h && h.from && +h.size > 0).sort((a, b) => (a.from < b.from ? -1 : 1));
  if (!list.length) return 4;
  let size = +list[0].size;
  for (const h of list) if (h.from <= month) size = +h.size;
  return Math.min(5, Math.max(1, Math.round(size)));
}

// Survey categories merged where family books usually merge them (groceries and eating out are one 식비).
export const SURVEY_CATS = [
  { id: 'edu', name: '교육, 아이', match: /교육|자녀|육아|아이|어린이집|보육|학원|자기계발|유치원/ },
  { id: 'food', name: '식비 (장보기, 외식, 카페)', match: /식|카페|간식|배달|음식|주류|술|마트|베이커리/ },
  { id: 'clothes', name: '옷, 미용', match: /의류|의복|옷|패션|신발|꾸밈|미용|뷰티|화장/ },
  { id: 'health', name: '병원, 약, 건강', match: /건강|의료|병원|약국|보건/ },
  { id: 'housing', name: '관리비, 공과금', match: /관리비|주거|공과금|가스|전기|수도|월세/ },
  { id: 'comm', name: '통신, 구독', match: /통신|클라우드|구독|인터넷|휴대폰/ },
  { id: 'transport', name: '교통, 차', match: /교통|차량|자동차|주유|택시|주차|대중/ },
  { id: 'fun', name: '여가, 여행', match: /여가|여행|문화|취미|레저|숙박|공연/ },
  { id: 'goods', name: '생활용품, 가전, 가구', match: /생활|가전|가구|용품|쇼핑|정수기|가사|인테리어/ },
  { id: 'other', name: '용돈, 기타', match: /./ },
];
const LEFT_OUT = /보험|세금|경조|축의|부의|선물|기부|이자|출산|생일계|헌금|부동산|대출|가족/;

// tx: rows of the whole household; months: the months to average over (usually the last 12 full months);
// household: plan.household. avg per category = the mean over the months of that month's size average.
export function compareToSurvey(tx, rules, months, household = []) {
  const inMonths = new Set(months);
  const n = months.length || 1;
  const sizes = {};
  for (const m of months) { const k = sizeIn(household, m); sizes[k] = (sizes[k] || 0) + 1; }
  const avgOf = (id) => Object.entries(sizes).reduce((a, [k, c]) => a + SURVEY_BY_SIZE[k][id] * c, 0) / n;
  const rows = SURVEY_CATS.map((c) => ({ ...c, avg: avgOf(c.id), ours: 0, labels: {} }));
  const out = { total: 0, labels: {} };
  for (const x of tx) {
    if (!inMonths.has(x.d.slice(0, 7))) continue;
    const c = classify(x, rules);
    if (!['fixed', 'living', 'yearly'].includes(c.group)) continue;
    const v = -x.amt / 10000 / n;
    if (LEFT_OUT.test(c.label)) { out.total += v; out.labels[c.label] = (out.labels[c.label] || 0) + v; continue; }
    const r = rows.find((k) => k.match.test(c.label));
    r.ours += v;
    r.labels[c.label] = (r.labels[c.label] || 0) + v;
  }
  for (const r of rows) {
    r.diff = r.ours - r.avg;
    r.verdict = r.ours > r.avg * 1.3 && r.diff >= 10 ? 'more' : r.ours < r.avg * 0.7 && r.diff <= -10 ? 'less' : 'same';
    r.labels = Object.entries(r.labels).filter(([, v]) => Math.abs(v) >= 0.05).sort((a, b) => b[1] - a[1]);
    delete r.match;
  }
  const ours = rows.reduce((a, r) => a + r.ours, 0);
  out.labels = Object.entries(out.labels).filter(([, v]) => Math.abs(v) >= 0.05).sort((a, b) => b[1] - a[1]);
  // sizes: [[size, months], ...] largest share first, for the label ("3인 가구 11달, 4인 가구 1달")
  const sizeList = Object.entries(sizes).map(([k, c]) => [+k, c]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return { rows, ours, avg: avgOf('total'), sizes: sizeList, leftOut: out };
}

// "3인 가구", "5인 이상 가구"
export function sizeName(size) { return size >= 5 ? '5인 이상 가구' : `${size}인 가구`; }
