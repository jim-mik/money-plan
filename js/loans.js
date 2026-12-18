// Loan math. Amounts in 만원, rates in percent per year (3.5 = 3.5%).
// Types: 'annuity' (원리금균등, fixed payment), 'bullet' (일시상환, interest only),
// 'installment' (원금 분할: fixed principal per month plus interest; 0% for family loans).

export const LOAN_TYPES = { annuity: '원리금균등', bullet: '일시상환 (이자만)', installment: '원금 분할' };

export const mrate = (ratePct) => (ratePct || 0) / 100 / 12;

export function annuityPayment(bal, ratePct, n) {
  const r = mrate(ratePct);
  if (n <= 0) return bal;
  if (r === 0) return bal / n;
  return (bal * r) / (1 - Math.pow(1 + r, -n));
}

// Months until paid off with a fixed payment (Infinity if the payment does not cover interest).
export function monthsLeft(bal, ratePct, pay) {
  const r = mrate(ratePct);
  if (bal <= 0) return 0;
  if (r === 0) return pay > 0 ? Math.ceil(bal / pay) : Infinity;
  if (pay <= bal * r) return Infinity;
  return Math.ceil(-Math.log(1 - (r * bal) / pay) / Math.log(1 + r) - 1e-9); // tolerance for float error
}

// One month of a loan from balance `bal`.
export function step(loan, bal) {
  const r = mrate(loan.rate);
  const interest = bal * r;
  if (bal <= 0) return { interest: 0, principal: 0, pay: 0 };
  if (loan.type === 'bullet') return { interest, principal: 0, pay: interest };
  if (loan.type === 'installment') {
    const principal = Math.min(loan.payment || 0, bal);
    return { interest, principal, pay: principal + interest };
  }
  const pay = Math.min(loan.payment || 0, bal + interest);
  return { interest, principal: pay - interest, pay };
}

// Total interest from now to payoff with the loan's own schedule (bullet: until maturity month count).
export function totalInterest(loan, bal, monthsCap = 600) {
  let b = bal, total = 0;
  for (let i = 0; i < monthsCap && b > 0.001; i++) {
    const s = step(loan, b);
    if (loan.type === 'bullet') { total += s.interest; continue; }
    total += s.interest;
    b -= s.principal;
    if (s.principal <= 0) break;
  }
  return total;
}

// What a one-off prepayment does.
export function prepayEffect(loan, bal, amount) {
  const amt = Math.min(amount, bal);
  const fee = (amt * (loan.feeRate || 0)) / 100;
  const r = mrate(loan.rate);
  const res = { amount: amt, fee, interestPerMonth: amt * r, interestPerYear: amt * r * 12 };
  if (loan.type === 'annuity' && loan.payment) {
    const before = monthsLeft(bal, loan.rate, loan.payment);
    const after = monthsLeft(bal - amt, loan.rate, loan.payment);
    res.monthsSaved = Number.isFinite(before) && Number.isFinite(after) ? before - after : null;
    res.interestSaved = totalInterest(loan, bal) - totalInterest(loan, bal - amt);
  }
  return res;
}

// Extra payment per month needed to finish an annuity loan within `months`.
export function extraToFinish(loan, bal, months) {
  const need = annuityPayment(bal, loan.rate, months);
  return Math.max(0, need - (loan.payment || 0));
}

export function payoffMonth(loan, bal, fromYm, addMonths) {
  if (loan.type === 'bullet') return loan.maturity || null;
  const pay = loan.type === 'installment' ? null : loan.payment;
  const n = loan.type === 'installment' ? Math.ceil(bal / (loan.payment || Infinity)) : monthsLeft(bal, loan.rate, pay);
  return Number.isFinite(n) ? addMonths(fromYm, n - 1) : null;
}
