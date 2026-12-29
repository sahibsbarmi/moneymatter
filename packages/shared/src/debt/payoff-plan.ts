import type { DebtMinimumRule, DebtStrategy, PlanDebt } from '../types/debt-plan';
import type { RecordId } from '../types/record-id';
import { cardMinimum, monthlyInterest } from './card-math';

/** A debt that isn't gone in 50 years counts as never paid off. */
export const MAX_PLAN_MONTHS = 600;

export interface PlanPayment {
  accountId: RecordId;
  /** The required payment. */
  minimum: number;
  /** Paid on top of it. */
  extra: number;
  interest: number;
  /** Left after the payment. */
  balance: number;
}

export interface PayoffPlan {
  /** One entry a month, the current month first; each lists the debts still open in it, in the order given. */
  months: PlanPayment[][];
  /** Months until every debt is gone; null when that takes more than `MAX_PLAN_MONTHS`. */
  monthsToPayoff: number | null;
  /** Interest over `months`; only meaningful when `monthsToPayoff` is set. */
  totalInterest: number;
  /** The month each debt is gone, 1 for the current one; a debt that never is has no entry. */
  payoffMonth: Record<RecordId, number>;
}

/** The debts in the order extra money goes to them. The order is fixed for the whole plan. */
export const orderDebts = ({
  debts,
  strategy,
  customOrder = [],
}: {
  debts: PlanDebt[];
  strategy: DebtStrategy;
  customOrder?: string[];
}): PlanDebt[] => {
  const byRate = (a: PlanDebt, b: PlanDebt) => b.apr - a.apr || a.balance - b.balance;
  const usage = ({ balance, creditLimit }: PlanDebt) => (creditLimit > 0 ? balance / creditLimit : 0);
  const position = ({ accountId }: PlanDebt) => {
    const index = customOrder.indexOf(accountId);
    return index === -1 ? customOrder.length : index;
  };
  const compare: Record<DebtStrategy, (a: PlanDebt, b: PlanDebt) => number> = {
    avalanche: byRate,
    snowball: (a, b) => a.balance - b.balance || b.apr - a.apr,
    utilization: (a, b) => usage(b) - usage(a) || byRate(a, b),
    custom: (a, b) => position(a) - position(b) || byRate(a, b),
  };
  return [...debts].sort(compare[strategy]);
};

/** In minor units. */
const minimumPayment = ({
  rule,
  balance,
  interest,
  isFirstMonth,
  toMinor,
}: {
  rule: DebtMinimumRule;
  balance: number;
  interest: number;
  isFirstMonth: boolean;
  toMinor: (amount: number) => number;
}): number => {
  switch (rule.type) {
    case 'card':
      if (isFirstMonth && rule.firstMonth !== null) return Math.min(toMinor(rule.firstMonth), balance + interest);
      return cardMinimum({
        balance,
        interest,
        percent: rule.percent,
        floor: toMinor(rule.floor),
        includesInterest: rule.includesInterest,
      });
    case 'fixed':
      return Math.min(toMinor(rule.amount), balance + interest);
    case 'fixedPrincipal':
      return Math.min(toMinor(rule.principal), balance) + interest;
  }
};

/**
 * Month-by-month payoff. Every debt gets its minimum; `extraPayment` goes to the first debt in
 * `debts` that is still open. The monthly total stays level: as minimums shrink and debts close,
 * what they no longer take goes to the next debt too.
 *
 * Without `rollOver` only the minimums are paid. New card purchases are assumed to be paid in full.
 */
export const buildPayoffPlan = ({
  debts,
  extraPayment,
  rollOver = true,
  decimals,
}: {
  /** In paying order, from `orderDebts`. */
  debts: PlanDebt[];
  /** Decimal, a month. */
  extraPayment: number;
  rollOver?: boolean;
  decimals: number;
}): PayoffPlan => {
  const scale = 10 ** decimals;
  const toMinor = (amount: number) => Math.round(amount * scale);
  const fromMinor = (minor: number) => minor / scale;

  const open = debts
    .map(({ accountId, apr, minimum: rule, balance }) => ({ accountId, apr, rule, balance: toMinor(balance) }))
    .filter(({ balance }) => balance > 0);

  const months: PlanPayment[][] = [];
  const payoffMonth: Record<RecordId, number> = {};
  let totalInterest = 0;
  let levelTotal = 0;

  while (open.some(({ balance }) => balance > 0) && months.length < MAX_PLAN_MONTHS) {
    const isFirstMonth = months.length === 0;
    const rows = open
      .filter(({ balance }) => balance > 0)
      .map((debt) => {
        const interest = monthlyInterest({ balance: debt.balance, apr: debt.apr });
        const minimum = minimumPayment({ rule: debt.rule, balance: debt.balance, interest, isFirstMonth, toMinor });
        return { debt, interest, minimum, extra: 0 };
      });

    if (rollOver) {
      const minimums = rows.reduce((sum, { minimum }) => sum + minimum, 0);
      if (isFirstMonth) levelTotal = minimums + Math.max(0, toMinor(extraPayment));
      let left = Math.max(0, levelTotal - minimums);
      for (const row of rows) {
        row.extra = Math.min(left, row.debt.balance + row.interest - row.minimum);
        left -= row.extra;
      }
    }

    months.push(
      rows.map(({ debt, interest, minimum, extra }) => {
        debt.balance += interest - minimum - extra;
        totalInterest += interest;
        if (debt.balance <= 0) payoffMonth[debt.accountId] = months.length + 1;
        return {
          accountId: debt.accountId,
          minimum: fromMinor(minimum),
          extra: fromMinor(extra),
          interest: fromMinor(interest),
          balance: fromMinor(debt.balance),
        };
      }),
    );
  }

  return {
    months,
    monthsToPayoff: open.some(({ balance }) => balance > 0) ? null : months.length,
    totalInterest: fromMinor(totalInterest),
    payoffMonth,
  };
};
