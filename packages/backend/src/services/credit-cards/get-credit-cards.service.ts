import { cardMinimum, cardOwed, monthlyInterest, statementDates } from '@bt/shared/debt/card-math';
import {
  ACCOUNT_CATEGORIES,
  ACCOUNT_STATUSES,
  type CreditCardApiResponse,
  type CreditCardStatement,
  type CreditCardStatementStatus,
  TRANSACTION_TYPES,
} from '@bt/shared/types';
import { getCurrencyDecimals } from '@common/lib/currency-precision';
import { Money, minorUnitsToApiDecimal, moneyToApiDecimal } from '@common/types/money';
import { toZonedDateString, zonedDayStart } from '@common/utils/date';
import Accounts from '@models/accounts.model';
import CreditCardDetails from '@models/credit-card-details.model';
import { findTransactions } from '@models/transactions-query';
import { addUtcDays } from '@services/budget-plans/date-ranges';
import { calculateRefAmount } from '@services/calculate-ref-amount.service';
import { loadForecastInputs } from '@services/calendar/forecast-inputs';
import { getUserSettings } from '@services/user-settings/get-user-settings';
import { Op } from 'sequelize';

const PERCENT = 100;

const statementStatus = ({
  remaining,
  minimumRemaining,
  isPastDue,
}: {
  remaining: number;
  minimumRemaining: number;
  isPastDue: boolean;
}): CreditCardStatementStatus => {
  if (remaining === 0) return 'paid';
  if (minimumRemaining === 0) return 'minimum-paid';
  return isPastDue ? 'overdue' : 'due';
};

/** The card's balance when the statement closed, in minor units at its currency's decimals. */
const balanceAtClose = async ({
  account,
  dayAfterClose,
  today,
  timezone,
}: {
  account: Accounts;
  dayAfterClose: string;
  today: string;
  timezone: string;
}): Promise<number> => {
  const [inputs] = await loadForecastInputs({
    userId: account.userId,
    accounts: [account],
    from: dayAfterClose,
    to: today,
    today,
    timezone,
  });
  return inputs!.posted.reduce((balance, { minor }) => balance - minor, inputs!.anchor);
};

const creditsSince = async ({
  account,
  day,
  timezone,
}: {
  account: Accounts;
  day: string;
  timezone: string;
}): Promise<Money> => {
  const credits = await findTransactions({
    planned: 'exclude',
    access: { accountOwner: account.userId },
    balanceAdjustments: 'exclude',
    transfers: 'include',
    completeness: 'all',
    where: {
      accountId: account.id,
      transactionType: TRANSACTION_TYPES.income,
      time: { [Op.gte]: zonedDayStart({ day, timezone }) },
    },
    attributes: ['amount'],
  });
  return Money.sum(credits.map(({ amount }) => amount));
};

const buildCard = async ({
  account,
  details,
  today,
  timezone,
  includeCreditLimitInStats,
}: {
  account: Accounts;
  details: CreditCardDetails | undefined;
  today: string;
  timezone: string;
  includeCreditLimitInStats: boolean;
}): Promise<CreditCardApiResponse> => {
  const decimals = await getCurrencyDecimals({ userId: account.userId, code: account.currencyCode });
  const toDecimal = (value: number) => minorUnitsToApiDecimal({ value, decimals });
  const toRef = async (value: number) =>
    value === 0
      ? 0
      : moneyToApiDecimal(
          await calculateRefAmount({
            amount: Money.fromMinorUnits({ value, decimals }),
            userId: account.userId,
            definitionOwnerUserId: account.userId,
            date: new Date(),
            baseCode: account.currencyCode,
          }),
        );

  const creditLimit: number = account.creditLimit.toMinorUnits({ decimals });
  const owedAt = (balance: number) =>
    cardOwed({ balance, creditLimit, accountType: account.type, includeCreditLimitInStats });
  const owed = owedAt(account.currentBalance.toMinorUnits({ decimals }));

  let statement: CreditCardStatement | null = null;
  let remaining = 0;
  let minimumRemaining = 0;

  if (details) {
    const { closingDate, dueDate } = statementDates({
      statementDay: details.statementDay,
      dueDay: details.dueDay,
      today,
    });
    const dayAfterClose = addUtcDays({ date: closingDate, days: 1 });
    const [closingBalance, credits] = await Promise.all([
      balanceAtClose({ account, dayAfterClose, today, timezone }),
      creditsSince({ account, day: dayAfterClose, timezone }),
    ]);

    const balance = owedAt(closingBalance);
    const paidSince: number = credits.toMinorUnits({ decimals });
    const isMinimumManual = details.statementMinimum !== null && details.statementMinimumFor === closingDate;
    const minimum = isMinimumManual
      ? details.statementMinimum!.toMinorUnits({ decimals })
      : // The statement balance already holds its interest, so the minimum is capped at the balance.
        Math.min(
          balance,
          cardMinimum({
            balance,
            interest: monthlyInterest({ balance, apr: details.apr }),
            percent: details.minPaymentPercent,
            floor: details.minPaymentFloor.toMinorUnits({ decimals }),
            includesInterest: details.minPaymentIncludesInterest,
          }),
        );

    remaining = Math.max(0, balance - paidSince);
    minimumRemaining = Math.min(remaining, Math.max(0, minimum - paidSince));
    statement = {
      closingDate,
      dueDate,
      balance: toDecimal(balance),
      paidSince: toDecimal(paidSince),
      remaining: toDecimal(remaining),
      minimum: toDecimal(minimum),
      minimumRemaining: toDecimal(minimumRemaining),
      isMinimumManual,
      status: statementStatus({ remaining, minimumRemaining, isPastDue: dueDate < today }),
    };
  }

  const [refOwed, refCreditLimit, refStatementRemaining, refMinimumRemaining] = await Promise.all([
    toRef(owed),
    toRef(creditLimit),
    toRef(remaining),
    toRef(minimumRemaining),
  ]);

  return {
    accountId: account.id,
    currencyCode: account.currencyCode,
    owed: toDecimal(owed),
    creditLimit: toDecimal(creditLimit),
    utilization: creditLimit > 0 ? Math.round((owed / creditLimit) * PERCENT) : null,
    terms: details
      ? {
          statementDay: details.statementDay,
          dueDay: details.dueDay,
          apr: details.apr,
          minPaymentPercent: details.minPaymentPercent,
          minPaymentFloor: moneyToApiDecimal(details.minPaymentFloor),
          minPaymentIncludesInterest: details.minPaymentIncludesInterest,
        }
      : null,
    statement,
    ref: {
      owed: refOwed,
      creditLimit: refCreditLimit,
      statementRemaining: refStatementRemaining,
      minimumRemaining: refMinimumRemaining,
    },
  };
};

/** The user's own active credit-card accounts, with or without terms, by name. */
export const getCreditCards = async ({
  userId,
  timezone,
  accountId,
}: {
  userId: number;
  timezone: string;
  /** Only this card. */
  accountId?: string;
}): Promise<CreditCardApiResponse[]> => {
  const accounts = await Accounts.findAll({
    where: {
      userId,
      accountCategory: ACCOUNT_CATEGORIES.creditCard,
      status: ACCOUNT_STATUSES.active,
      ...(accountId && { id: accountId }),
    },
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  if (!accounts.length) return [];

  const [details, { includeCreditLimitInStats }] = await Promise.all([
    CreditCardDetails.findAll({ where: { userId, accountId: { [Op.in]: accounts.map(({ id }) => id) } } }),
    getUserSettings({ userId }),
  ]);
  const detailsByAccount = new Map(details.map((row) => [row.accountId, row]));
  const today = toZonedDateString({ date: new Date(), timezone });

  return Promise.all(
    accounts.map((account) =>
      buildCard({
        account,
        details: detailsByAccount.get(account.id),
        today,
        timezone,
        includeCreditLimitInStats: !!includeCreditLimitInStats,
      }),
    ),
  );
};
