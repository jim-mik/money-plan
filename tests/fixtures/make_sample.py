# Synthetic workbook in the Banksalad export layout (made-up values) for the parser test.
import openpyxl, datetime as dt, sys
wb = openpyxl.Workbook()
s = wb.active; s.title = '뱅샐현황'
s['B3'] = '1.고객정보'; s['B5'] = '이름'; s['B6'] = '홍길동'
s['B9'] = '2.현금흐름현황'
s['B39'] = '3.재무현황'
for c, v in zip('BCEFGI', ['항목', '상품명', '금액', '항목', '상품명', '금액']): s[f'{c}42'] = v
s['B43'] = '자유입출금 자산'; s['C43'] = '월급통장'; s['E43'] = 1234567; s['F43'] = '장기대출'; s['G43'] = '아파트론(분할상환)'; s['I43'] = 300000000
s['C44'] = '파킹통장'; s['E44'] = 500000; s['G44'] = '신용대출(일시상환)'; s['I44'] = 20000000
s['B45'] = '투자성 자산'; s['C45'] = 'S&P500 ETF'; s['E45'] = 7000000
s['B46'] = '총자산'; s['E46'] = 0
s['B103'] = '4.보험현황'
for c, v in zip('BCEFGH', ['금융사', '보험명', '계약상태', '총납입금', '계약일자', '만기일자']): s[f'{c}105'] = v
s['B106'] = '어느생명'; s['C106'] = '건강보험'; s['E106'] = '정상'; s['F106'] = 1000000; s['G106'] = dt.datetime(2022, 2, 25); s['H106'] = dt.datetime(2090, 2, 25)
s['G106'].number_format = 'yyyy-mm-dd'; s['H106'].number_format = 'yyyy-mm-dd'
s['B108'] = '총계'
s['B111'] = '5.투자현황'
for c, v in zip('BCDFGH', ['투자상품종류', '금융사', '상품명', '투자원금', '평가금액', '수익률']): s[f'{c}113'] = v
s['B114'] = '주식'; s['C114'] = '어느증권'; s['D114'] = 'S&P500 ETF'; s['F114'] = 6000000; s['G114'] = 7000000; s['H114'] = 16.67
s['B115'] = '총계'
s['B138'] = '6.대출현황'
for c, v in zip('BCDFGHIJ', ['대출종류', '금융사', '상품명', '대출원금', '대출잔액', '대출금리', '대출신규일', '대출만기일']): s[f'{c}140'] = v
s['B141'] = '은행 대출'; s['C141'] = '어느은행'; s['D141'] = '아파트론(분할상환)'; s['F141'] = 320000000; s['G141'] = 300000000; s['H141'] = 3.9
s['I141'] = dt.datetime(2024, 3, 1); s['J141'] = dt.datetime(2054, 3, 1)
for c in ('I141', 'J141'): s[c].number_format = 'yyyy-mm-dd'
t = wb.create_sheet('가계부 내역')
t.append(['날짜', '시간', '타입', '대분류', '소분류', '내용', '금액', '화폐', '결제수단', '메모'])
rows = [
  (dt.datetime(2026, 3, 2), dt.time(12, 30, 5), '지출', '식비', '한식', '김밥 & 라면 <분식>', -8500, 'KRW', '카드', None),
  (dt.datetime(2026, 3, 25), dt.time(9, 0, 0), '수입', '급여', '급여', '급여', 4100000, 'KRW', '급여통장', '3월'),
  (dt.datetime(2026, 2, 28), dt.time(10, 0, 0), '이체', '이체', '이체', '주택담보대출', -1320000, 'KRW', '대출통장', None),
]
for r in rows: t.append(list(r))
for r in range(2, 5):
  t.cell(r, 1).number_format = 'yyyy-mm-dd'; t.cell(r, 2).number_format = 'hh:mm'
wb.save(sys.argv[1])
