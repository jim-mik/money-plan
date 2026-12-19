# 우리집 돈 계획 (household money plan)

A Korean-language web app for planning a family's money month by month: what comes in, what goes out, what to move
on payday, which loans to pay down, and how much to save. It installs to the home screen from Chrome
("홈 화면에 추가") and works offline. Static files only, no build step, no server.

## Privacy

- This repository holds code only. A family's plan, loans, salary and transactions are stored in the browser's
  IndexedDB on each phone and are never sent anywhere.
- Moving data between phones is by file: 설정 -> 암호 걸어 내보내기 makes an AES-GCM file locked with a passphrase
  (PBKDF2-SHA256, 600,000 rounds). Send the file and tell the passphrase another way.
- The Banksalad importer skips the export's customer section (name, age, credit score, e-mail).
- The example family (예시로 둘러보기) is made up.

## Tabs

- **이번 달**: payday checklist grouped by account (loans, fixed bills, living budget, savings), this month's
  yearly bills and planned events, where the leftover goes, and actual spending against the budget.
- **1년 계획**: 12-36 months of income, loans, fixed, living, savings, one-off events, leftover and spare cash;
  switches for proposed events (decide later, see the effect now); goals.
- **대출**: balance, interest, payoff month; prepayment calculator (fee, interest saved, months saved); extra
  payment needed to finish an annuity loan by a chosen month.
- **지출**: imported transactions by month and category, lumpy categories, big single spends with a one-tap
  "매년" to add them as a yearly bill, transfers that may really be loans or savings. With a 편한가계부 book:
  monthly averages per year, yearly spending by calendar month across years, and per item the median year and
  the months it usually falls in, with "계획에 넣기" to add it to the plan. A person switch splits the book by
  whose account paid (patterns per person in 설정 -> 사람 구분).
- **더보기**: assets and goals (Banksalad snapshot plus hand-entered items), guide pages from the plan file,
  data import and export, and editors for every part of the plan.

## The plan engine (js/plan.js)

Amounts are in 만원. Items repeat `monthly`, in given months (`[4, 8]`), with different amounts per month
(`{6: 15, 9: 36}`), or once (`'2027-04'`), between optional start and end months. Loans are 원리금균등 (annuity),
일시상환 (interest only) or 원금 분할 (fixed principal; 0% for family loans). Events prepay a loan or move money
between pools, from spare cash or from outside the plan (for example a stock sale).

Leftover rule: at each month end the app keeps enough spare cash to cover the worst running shortfall of the next
12 months (months without a bonus usually run short) plus a floor, and sends the rest to the targets in order
(e.g. emergency fund up to its target, then the most expensive loan, then long-term investing).

## Data import

- Banksalad Excel export (가계부 -> 설정 -> 파일로 받기, up to one year per file). Importing several files
  builds a longer history; a new file replaces the days it covers. `js/xlsx.js` is a small xlsx reader built on
  `DecompressionStream`, so there are no third-party libraries.
- 편한가계부 Excel export (the whole book, one sheet: 날짜, 자산, 분류, 소분류, 내용, KRW, 수입/지출 ...), found by
  its columns (`js/ledger.js`). It replaces the stored book on each import and is kept apart from the Banksalad
  rows, so the two never double count. A household book is often typed by hand, so the app uses it for patterns
  that repeat each year rather than exact totals; rows dated after today are left out as typos. Its default
  rules (`LEDGER_RULES` in `js/tx.js`) cover the usual category names; plan rules can be limited to one source.
- A plan file (`.json`, plain or encrypted) made by 내보내기 on another phone.
- With only a Banksalad file, `js/starter.js` drafts a first plan (typical salary, fixed bills, living spend,
  loans from the snapshot) to correct in 설정.

## Development

```
python3 -m http.server 8765 --bind 127.0.0.1   # then open http://127.0.0.1:8765/
node --test tests/*.test.js                    # Node 22+
```

`tests/fixtures/sample.xlsx` is a made-up workbook in the Banksalad layout (`make_sample.py` rebuilds it).
