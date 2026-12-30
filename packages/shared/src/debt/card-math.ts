import { type ACCOUNT_TYPES, CREDIT_BALANCE_STYLE } from '../types/accounts';

const MONTHS_PER_YEAR = 12;
const DAYS_PER_YEAR = 365;

/** One month of interest, in the same integer minor units as the balance. */
export const monthlyInterest = ({ balance, apr }: { balance: number; apr: number }): number =>
  Math.round((balance * apr) / 100 / MONTHS_PER_YEAR);

/** Interest on what was owed at the end of each day, in the same integer minor units. */
export const dailyInterest = ({ dailyOwed, apr }: { dailyOwed: number[]; apr: number }): number =>
  Math.round((dailyOwed.reduce((sum, owed) => sum + owed, 0) * apr) / 100 / DAYS_PER_YEAR);

/**
 * The minimum payment on a card balance: `floor` plus the interest with `includesInterest`,
 * otherwise the larger of `floor` and `percent` of the balance. In integer minor units, and
 * never more than the balance and its interest.
 */
export const cardMinimum = ({
  balance,
  interest,
  percent,
  floor,
  includesInterest,
}: {
  balance: number;
  interest: number;
  percent: number;
  floor: number;
  includesInterest: boolean;
}): number => {
  if (balance <= 0) return 0;
  const minimum = includesInterest ? floor + interest : Math.max(Math.round((balance * percent) / 100), floor);
  return Math.min(minimum, balance + interest);
};

/**
 * What is owed on a card, zero or more, read from its stored balance per `CREDIT_BALANCE_STYLE`.
 * Works at any scale, as long as the balance and the limit share it.
 */
export const cardOwed = ({
  balance,
  creditLimit,
  accountType,
  includeCreditLimitInStats,
}: {
  balance: number;
  creditLimit: number;
  accountType: ACCOUNT_TYPES;
  includeCreditLimitInStats: boolean;
}): number => {
  const style = CREDIT_BALANCE_STYLE[accountType];
  if (style === 'limit-inclusive') return Math.max(creditLimit - balance, 0);
  if (balance < 0) return -balance;
  return style === 'user-setting' && includeCreditLimitInStats ? Math.max(creditLimit - balance, 0) : 0;
};

const pad = (value: number) => String(value).padStart(2, '0');

/** `yyyy-MM-dd` of `day` in a month; `month` is zero-based and may run past December. */
const dayInMonth = ({ year, month, day }: { year: number; month: number; day: number }): string => {
  const first = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-${pad(Math.min(day, lastDay))}`;
};

/** The last statement closed before `today` and the day its payment is due. All days are `yyyy-MM-dd`. */
export const statementDates = ({
  statementDay,
  dueDay,
  today,
}: {
  statementDay: number;
  dueDay: number;
  today: string;
}): { closingDate: string; dueDate: string } => {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const thisMonth = dayInMonth({ year, month: month - 1, day: statementDay });
  // A statement that closes today still takes today's purchases.
  const closingMonth = thisMonth < today ? month - 1 : month - 2;
  const closingDate = dayInMonth({ year, month: closingMonth, day: statementDay });
  const sameMonthDue = dayInMonth({ year, month: closingMonth, day: dueDay });
  return {
    closingDate,
    dueDate: sameMonthDue > closingDate ? sameMonthDue : dayInMonth({ year, month: closingMonth + 1, day: dueDay }),
  };
};
