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
- **1년 계획**: plain judgments first (`js/judge.js`: does the year add up, the bonus it needs, months short of
  cash, what waiting to repay a bullet loan costs, plan vs recurring real spending); switches for proposed
  events (decide later, see the effect now); money left each month; balances; the month table; goals.
- **대출**: balance, interest and payoff month per loan; the long run (`js/longterm.js`): debt by year until it
  is all paid, for a chosen month to repay a bullet loan and an extra amount each month (dearest loan first),
  with the interest still to pay; prepayment calculator (fee, interest saved, months saved); extra payment
  needed to finish an annuity loan by a chosen month.
- **지출**: one history of every transaction (see below) for one person or everyone. Spending that comes back
  is sorted by kind (`js/recurring.js`): monthly (the same payee in 10 of the last 12 months with a steady
  amount), yearly in set months (the same payee or yearly category around the same month in most years), and
  now and then (yearly categories without set months). Every category opens to show its payees and real
  transactions, and yearly ones go into the plan with one tap. Below that: living costs by category (also
  tap-to-open), a comparison with the average 4-person household by category (`js/benchmark.js`, 국가데이터처
  가계동향조사 2025 Q4; insurance, taxes, gifts and one-offs left out), monthly averages per year, 12-month
  averages of income and spending over the years, big single spends, and transfers that may be loans or savings.
- **더보기**: assets and goals (Banksalad snapshot plus hand-entered items), guide pages from the plan file,
  data import and export with how the two records were joined, and editors for every part of the plan.

## The plan engine (js/plan.js)

Amounts are in 만원. Items repeat `monthly`, in given months (`[4, 8]`), with different amounts per month
(`{6: 15, 9: 36}`), or once (`'2027-04'`), between optional start and end months. Loans are 원리금균등 (annuity),
일시상환 (interest only) or 원금 분할 (fixed principal; 0% for family loans). Events prepay a loan or move money
between pools, from spare cash or from outside the plan (for example a stock sale).

Leftover rule: at each month end the app keeps enough spare cash to cover the worst running shortfall of the next
12 months (months without a bonus usually run short) plus a floor, and sends the rest to the targets in order
(e.g. emergency fund up to its target, then the most expensive loan, then long-term investing).

## Data import: one history

- Banksalad Excel export (가계부 -> 설정 -> 파일로 받기, up to one year per file). Each file belongs to one person
  (the app asks when the plan names people) and replaces that person's rows in the days it covers.
  `js/xlsx.js` is a small xlsx reader built on `DecompressionStream`, so there are no third-party libraries.
- 편한가계부 Excel export (the whole book, one sheet: 날짜, 자산, 분류, 소분류, 내용, KRW, 수입/지출 ...), found by its
  columns (`js/ledger.js`); each import replaces the stored book. Rows dated after today are left out as typos.
- The app shows one history made from both (`js/unify.js`). A book row and a Banksalad row with the same amount
  within three days (same person when known) are one transaction: Banksalad's date, text and account with the
  book's type and category. Where Banksalad covers a book account (half or more of its rows match), unmatched
  book rows are typos, totals or double entries and are dropped (listed in 더보기); book rows from accounts
  Banksalad cannot see (cash, local vouchers) stay. Unmatched Banksalad rows take a book category learned from
  the matched pairs (same text, then same Banksalad category, then a like name). Outside the Banksalad dates the
  book stands alone. A household book is often typed by hand, so it serves patterns, not exact totals.
- Plan rules can be limited to one source (`src`): Banksalad rules read Banksalad text and still apply to a
  Banksalad row that took a book category; book rules read the book's categories.
- A plan file (`.json`, plain or encrypted) made by 내보내기 on another phone.
- With only an export, `js/starter.js` drafts a first plan (typical salary, fixed bills, living spend, loans from
  the Banksalad snapshot) to correct in 더보기.

## Development

```
python3 -m http.server 8765 --bind 127.0.0.1   # then open http://127.0.0.1:8765/
node --test tests/*.test.js                    # Node 22+
```

`tests/fixtures/sample.xlsx` is a made-up workbook in the Banksalad layout (`make_sample.py` rebuilds it).
