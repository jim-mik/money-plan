// Made-up example family for trying the app. None of these numbers belong to anyone.

import { addMonths, ymOf } from './util.js';

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoPlan(now = new Date()) {
  const start = addMonths(ymOf(now), 1);
  return {
    kind: 'money-plan', schema: 1, name: '예시 가족 돈 계획', start, horizon: 24, payday: 25,
    note: '예시 데이터예요. 더보기 > 가져오기에서 내 계획 파일이나 엑셀을 불러오면 바뀌어요.',
    pools: [
      { id: 'cash', kind: 'cash', name: '여유 자금', balance: 300, note: '급여 통장에 남겨 두는 돈' },
      { id: 'emergency', kind: 'emergency', name: '비상금', balance: 400, target: 1200 },
      { id: 'kid1', kind: 'kids', name: '아이 교육 계좌', balance: 150 },
      { id: 'invest', kind: 'invest', name: '장기 투자', balance: 0 },
    ],
    loans: [
      { id: 'home', name: '주택담보대출', type: 'annuity', balance: 28000, rate: 3.9, payment: 132, maturity: '2054-03', feeRate: 0, account: '대출 통장', auto: true },
      { id: 'credit', name: '신용대출', type: 'bullet', balance: 2500, rate: 5.3, maturity: addMonths(start, 9), feeRate: 0.05, account: '대출 통장', auto: true },
    ],
    items: [
      { id: 'pay', group: 'income', name: '급여 (실수령)', amount: 410, when: 'monthly' },
      { id: 'bonus', group: 'income', name: '상여', amount: 300, when: [1, 7] },
      { id: 'child', group: 'income', name: '아동수당', amount: 10, when: 'monthly' },
      { id: 'mgmt', group: 'fixed', name: '관리비', amount: 25, when: 'monthly', account: '고정지출 통장' },
      { id: 'ins', group: 'fixed', name: '보험료', amount: 18, when: 'monthly', account: '고정지출 통장' },
      { id: 'tel', group: 'fixed', name: '통신, 공과금', amount: 12, when: 'monthly', account: '고정지출 통장' },
      { id: 'car', group: 'fixed', name: '자동차보험', amount: 0, when: { 3: 75 }, account: '고정지출 통장' },
      { id: 'tax', group: 'fixed', name: '재산세', amount: 0, when: { 7: 35, 9: 35 }, account: '고정지출 통장' },
      { id: 'live', group: 'living', name: '생활비', amount: 170, when: 'monthly', account: '생활비 통장' },
      { id: 'kid1s', group: 'saving', name: '아이 교육 적립', amount: 20, when: 'monthly', pool: 'kid1', account: '아이 계좌' },
    ],
    events: [
      { id: 'e1', month: addMonths(start, 1), kind: 'note', name: '연말정산 서류 확인' },
      { id: 'e2', month: addMonths(start, 2), kind: 'out', name: '가전 교체', amount: 120, on: true },
    ],
    sweep: { on: true, floor: 100, min: 50, unit: 10, lookahead: 12, targets: [{ pool: 'emergency', upTo: 1200 }, { loan: 'credit' }, { pool: 'invest' }] },
    goals: [
      { id: 'g1', name: '비상금 1,200만', pool: 'emergency', target: 1200, due: addMonths(start, 6) },
      { id: 'g2', name: '신용대출 다 갚기', loan: 'credit', due: addMonths(start, 18) },
    ],
    budget: { 식비: 55, '카페/간식': 12, 생활: 30, 교통: 20, 온라인쇼핑: 30, '의료/건강': 10, '자녀/육아': 8 },
    manualAssets: [{ name: '집 (시세)', group: '부동산', amount: 52000 }],
    rules: [],
    pages: [{ id: 'about', title: '이 앱 사용법', group: '안내', md: DEMO_GUIDE }],
  };
}

const DEMO_GUIDE = `# 이 앱 사용법
<!-- group: 안내 -->

매달 들어오고 나가는 돈, 대출 상환, 저축을 한곳에서 계획하고 챙기는 앱이에요. 데이터는 이 휴대폰에만 저장돼요.

### 탭

- 이번 달: 월급날 옮길 돈과 이번 달 할 일 체크
- 1년 계획: 달마다 남는 돈, 여유 자금, 대출 잔액
- 대출: 대출별 상환 일정과 미리 갚기 계산
- 지출: 뱅크샐러드와 편한가계부 기록으로 본 달별, 분류별 지출
- 더보기: 자산, 목표, 안내, 설정

### 남는 돈 규칙

보너스가 없는 달은 보통 조금 모자라요. 앱은 앞으로 12개월 동안 모자랄 만큼을 여유 자금에 남기고 나머지는 정해 둔 순서대로 보내요. 예를 들면 비상금 채우기, 비싼 대출 갚기, 장기 투자 순이에요.
`;

// A year of made-up card and bank rows in the Banksalad shape.
export function demoTx(now = new Date()) {
  const r = rng(7);
  const out = [];
  const end = ymOf(now);
  const cats = [
    ['식비', '한식', ['동네식당', '분식집', '마트 식품']], ['카페/간식', '커피/음료', ['동네카페']], ['생활', '마트', ['대형마트', '생활용품점']],
    ['교통', '대중교통', ['지하철', '버스']], ['온라인쇼핑', '인터넷쇼핑', ['온라인몰']], ['의료/건강', '병원', ['소아과', '약국']], ['자녀/육아', '육아용품', ['육아용품점']],
  ];
  for (let k = 12; k >= 1; k--) {
    const ym = addMonths(end, -k);
    const d = (day) => `${ym}-${String(day).padStart(2, '0')}`;
    out.push({ d: d(25), t: '09:00:00', type: '수입', c1: '급여', c2: '급여', memo: '급여', amt: 4100000 + Math.round(r() * 60) * 1000, pay: '급여통장', note: '' });
    if ([1, 7].includes(Number(ym.slice(5)))) out.push({ d: d(10), t: '09:00:00', type: '수입', c1: '급여', c2: '상여', memo: '상여', amt: 3000000, pay: '급여통장', note: '' });
    out.push({ d: d(26), t: '10:00:00', type: '지출', c1: '주거/통신', c2: '관리비', memo: '아파트관리비', amt: -240000 - Math.round(r() * 40) * 1000, pay: '카드', note: '' });
    out.push({ d: d(27), t: '10:00:00', type: '지출', c1: '주거/통신', c2: '통신', memo: '통신요금', amt: -118000, pay: '카드', note: '' });
    out.push({ d: d(5), t: '10:00:00', type: '지출', c1: '금융', c2: '보험', memo: '어느보험', amt: -180000, pay: '고정지출통장', note: '' });
    out.push({ d: d(28), t: '10:00:00', type: '이체', c1: '이체', c2: '이체', memo: '주택담보대출', amt: -1320000, pay: '대출통장', note: '' });
    for (const [c1, c2, names] of cats) {
      const n = 2 + Math.floor(r() * 6);
      for (let j = 0; j < n; j++) {
        out.push({ d: d(1 + Math.floor(r() * 27)), t: '12:00:00', type: '지출', c1, c2, memo: names[Math.floor(r() * names.length)], amt: -Math.round((5 + r() * 60) * 1000) * (c1 === '온라인쇼핑' ? 2 : 1), pay: '카드', note: '' });
      }
    }
    if (Number(ym.slice(5)) === 8) out.push({ d: d(3), t: '12:00:00', type: '지출', c1: '여행/숙박', c2: '숙박비', memo: '여름 휴가 숙소', amt: -650000, pay: '카드', note: '' });
  }
  return out.sort((a, b) => (a.d < b.d ? 1 : -1));
}
