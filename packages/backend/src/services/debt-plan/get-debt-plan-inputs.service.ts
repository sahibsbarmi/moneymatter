import {
  ACCOUNT_STATUSES,
  type DebtMinimumRule,
  type DebtPlanInputs,
  DEFAULT_INCOME_LOOKBACK_MONTHS,
  type PlanDebt,
  TRANSACTION_TRANSFER_NATURE,
  TRANSACTION_TYPES,
} from '@bt/shared/types';
import { getBaseCurrencyPrecision } from '@common/lib/currency-precision';
import { Money, moneyToApiDecimal } from '@common/types/money';
import { toZonedDateString } from '@common/utils/date';
import { calculateRefAmount } from '@services/calculate-ref-amount.service';
import { getCreditCards } from '@services/credit-cards/get-credit-cards.service';
import { getLoans } from '@services/loans/get-loans.service';
import { statsTransactions } from '@services/stats/stats-transactions';
import { getSubscriptionsSummary } from '@services/subscriptions/get-subscriptions-summary';
import { Op } from 'sequelize';

const MONTHS_PER_YEAR = 12;

const monthIndex = ({ day }: { day: string }) => {
  const [year, month] = day.split('-').map(Number) as [number, number];
  return year * MONTHS_PER_YEAR + month - 1;
};

const monthStart = ({ index }: { index: number }) =>
  `${Math.floor(index / MONTHS_PER_YEAR)}-${String((index % MONTHS_PER_YEAR) + 1).padStart(2, '0')}-01`;

/**
 * Average income and spending over the last full months, linked refunds netted off. The average
 * starts at the first month with a transaction, so a short history doesn't dilute it.
 */
const getMonthlyAverages = async ({ userId, timezone }: { userId: number; timezone: string }) => {
  const currentMonth = monthIndex({ day: toZonedDateString({ date: new Date(), timezone }) });
  const { rows } = await statsTransactions({
    access: { creator: userId },
    planned: 'exclude',
    refunds: 'ignore',
    loanPrincipal: 'gross',
    window: {
      from: monthStart({ index: currentMonth - DEFAULT_INCOME_LOOKBACK_MONTHS }),
      to: monthStart({ index: currentMonth }),
      timezone,
    },
    // Loan payments are counted as minimum payments instead.
    where: { transferNature: { [Op.ne]: TRANSACTION_TRANSFER_NATURE.transfer_to_loan } },
    attributes: ['refAmount', 'transactionType', 'refundLinked', 'time'],
  });

  let income = Money.zero();
  let spending = Money.zero();
  let firstMonth = currentMonth;
  for (const { refAmount, transactionType, refundLinked, time } of rows) {
    const month = monthIndex({ day: toZonedDateString({ date: time, timezone }) });
    // The window's last day belongs to the running month.
    if (month >= currentMonth) continue;
    firstMonth = Math.min(firstMonth, month);
    const isIncome = transactionType === TRANSACTION_TYPES.income;
    if (!isIncome) spending = spending.add(refAmount);
    else if (refundLinked) spending = spending.subtract(refAmount);
    else income = income.add(refAmount);
  }

  const months = currentMonth - firstMonth;
  if (months === 0) return { income, spending, months };
  return { income: income.divide(months), spending: spending.divide(months), months };
};

const atLeastZero = (money: Money) => (money.isNegative() ? Money.zero() : money);

/** The user's debts and expected monthly cash flow, in the base currency, for the payoff plan. */
export const getDebtPlanInputs = async ({
  userId,
  timezone,
}: {
  userId: number;
  timezone: string;
}): Promise<DebtPlanInputs> => {
  const [{ code, decimals }, cards, loans, summary, averages] = await Promise.all([
    getBaseCurrencyPrecision({ userId }),
    getCreditCards({ userId, timezone }),
    getLoans({ userId }),
    getSubscriptionsSummary({ userId, timezone }),
    getMonthlyAverages({ userId, timezone }),
  ]);

  const toBase = async ({ amount, currencyCode }: { amount: Money; currencyCode: string }) =>
    amount.isZero()
      ? 0
      : moneyToApiDecimal(
          await calculateRefAmount({
            amount,
            userId,
            definitionOwnerUserId: userId,
            date: new Date(),
            baseCode: currencyCode,
          }),
        );

  const debts: PlanDebt[] = [];
  const incomplete: DebtPlanInputs['incomplete'] = [];

  for (const { accountId, currencyCode, terms, statement, ref } of cards) {
    if (ref.owed === 0) continue;
    if (!terms || !statement) {
      incomplete.push({ accountId, kind: 'card', balance: ref.owed });
      continue;
    }
    debts.push({
      accountId,
      kind: 'card',
      loanType: null,
      balance: ref.owed,
      apr: terms.apr,
      creditLimit: ref.creditLimit,
      minimum: {
        type: 'card',
        percent: terms.minPaymentPercent,
        floor: await toBase({ amount: Money.fromDecimal(terms.minPaymentFloor), currencyCode }),
        includesInterest: terms.minPaymentIncludesInterest,
        firstMonth: statement.isMinimumManual
          ? await toBase({ amount: Money.fromDecimal(statement.minimum), currencyCode })
          : null,
      },
      plannedPayment: null,
    });
  }

  for (const { account, accountId, minPayment, plannedPayment, fixedPrincipal, interestRate, loanType } of loans) {
    const owed = account.currentBalance.negate();
    if (account.status !== ACCOUNT_STATUSES.active || !owed.isPositive()) continue;
    const { currencyCode } = account;
    const balance = await toBase({ amount: owed, currencyCode });
    const planned = plannedPayment?.isPositive() ? await toBase({ amount: plannedPayment, currencyCode }) : null;

    let minimum: DebtMinimumRule | null = null;
    if (fixedPrincipal?.isPositive()) {
      minimum = { type: 'fixedPrincipal', principal: await toBase({ amount: fixedPrincipal, currencyCode }) };
    } else if (minPayment?.isPositive()) {
      minimum = { type: 'fixed', amount: await toBase({ amount: minPayment, currencyCode }) };
    } else if (planned !== null) {
      minimum = { type: 'fixed', amount: planned };
    }

    if (!minimum) {
      incomplete.push({ accountId, kind: 'loan', balance });
      continue;
    }
    debts.push({
      accountId,
      kind: 'loan',
      loanType,
      balance,
      apr: interestRate,
      creditLimit: 0,
      minimum,
      plannedPayment: planned,
    });
  }

  const bills = Money.fromDecimal(summary.estimatedMonthlyCost);
  const hasRecurringIncome = summary.expectedMonthlyIncome > 0;

  return {
    currencyCode: code,
    decimals,
    debts,
    incomplete,
    cashFlow: {
      monthlyIncome: hasRecurringIncome
        ? summary.expectedMonthlyIncome
        : moneyToApiDecimal(averages.income.round(decimals)),
      incomeSource: hasRecurringIncome ? 'recurring' : 'average',
      monthlyBills: summary.estimatedMonthlyCost,
      // Past bills are in the average too, so what's left of it is everything else.
      everydaySpending: moneyToApiDecimal(atLeastZero(averages.spending.subtract(bills)).round(decimals)),
      monthsAveraged: averages.months,
    },
  };
};
