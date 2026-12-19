// How a household's spending compares with the national average for 4-person households:
// 국가데이터처 가계동향조사, 2025년 4/4분기, 표 1.8 전국가구 가구원수별 가계수지 (4인), 월평균, 만원.
// Our categories are the family's own, so they are matched to the survey's by name. Insurance, taxes,
// gifts to others and interest are not consumption in the survey (보험은 일부, 나머지는 비소비지출), and a
// birth is a one-off, so they are left out of the comparison and listed apart.

import { classify } from './tx.js';

export const SURVEY = { source: '국가데이터처 가계동향조사 2025년 4분기, 4인 가구', total: 496.1, income: 828.2 };

// Survey categories merged where family books usually merge them (groceries and eating out are one 식비).
export const SURVEY_CATS = [
  { id: 'edu', name: '교육, 아이', avg: 65.2, match: /교육|자녀|육아|아이|어린이집|보육|학원|자기계발|유치원/ },
  { id: 'food', name: '식비 (장보기, 외식, 카페)', avg: 154.3, match: /식|카페|간식|배달|음식|주류|술|마트|베이커리/ },
  { id: 'clothes', name: '옷, 미용', avg: 32.5, match: /의류|의복|옷|패션|신발|꾸밈|미용|뷰티|화장/ },
  { id: 'health', name: '병원, 약, 건강', avg: 31.3, match: /건강|의료|병원|약국|보건/ },
  { id: 'housing', name: '관리비, 공과금', avg: 42.0, match: /관리비|주거|공과금|가스|전기|수도|월세/ },
  { id: 'comm', name: '통신, 구독', avg: 28.1, match: /통신|클라우드|구독|인터넷|휴대폰/ },
  { id: 'transport', name: '교통, 차', avg: 55.9, match: /교통|차량|자동차|주유|택시|주차|대중/ },
  { id: 'fun', name: '여가, 여행', avg: 31.3, match: /여가|여행|문화|취미|레저|숙박|공연/ },
  { id: 'goods', name: '생활용품, 가전, 가구', avg: 19.0, match: /생활|가전|가구|용품|쇼핑|정수기|가사|인테리어/ },
  { id: 'other', name: '용돈, 기타', avg: 36.6, match: /./ },
];
const LEFT_OUT = /보험|세금|경조|축의|부의|선물|기부|이자|출산|생일계|헌금|부동산|대출|가족/;

// tx: rows of the whole household; months: the months to average over (usually the last 12 full months).
export function compareToSurvey(tx, rules, months) {
  const inMonths = new Set(months);
  const n = months.length || 1;
  const rows = SURVEY_CATS.map((c) => ({ ...c, ours: 0, labels: {} }));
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
  return { rows, ours, avg: SURVEY.total, leftOut: out };
}
