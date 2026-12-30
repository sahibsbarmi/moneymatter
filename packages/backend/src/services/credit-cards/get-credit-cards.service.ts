import { cardMinimum, cardOwed, dailyInterest, monthlyInterest, statementDates } from '@bt/shared/debt/card-math';
import {
  ACCOUNT_CATEGORIES,
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  type CardInterestMethod,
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

/** The last statement's figures, in minor units at the card's currency decimals. */
const readStatement = async ({
  account,
  apr,
  interestMethod,
  closingDate,
  previousClosingDate,
  today,
  timezone,
  decimals,
  owedAt,
}: {
  account: Accounts;
  apr: number;
  interestMethod: CardInterestMethod;
  closingDate: string;
  previousClosingDate: string;
  today: string;
  timezone: string;
  decimals: number;
  owedAt: (balance: number) => number;
}): Promise<{ balance: number; interest: number; paidSince: number }> => {
  const firstDay = addUtcDays({ date: previousClosingDate, days: 1 });
  const fromFirstDay = { [Op.gte]: zonedDayStart({ day: firstDay, timezone }) };
  const [[inputs], credits, corrections] = await Promise.all([
    loadForecastInputs({ userId: account.userId, accounts: [account], from: firstDay, to: today, today, timezone }),
    findTransactions({
      planned: 'exclude',
      access: { accountOwner: account.userId },
      balanceAdjustments: 'exclude',
      transfers: 'include',
      completeness: 'all',
      where: {
        accountId: account.id,
        transactionType: TRANSACTION_TYPES.income,
        time: fromFirstDay,
      },
      attributes: ['amount', 'time'],
    }),
    // A bank account's corrections don't move its balance.
    account.type === ACCOUNT_TYPES.system
      ? findTransactions({
          planned: 'exclude',
          access: { accountOwner: account.userId },
          balanceAdjustments: 'include',
          transfers: 'include',
          completeness: 'all',
          where: {
            accountId: account.id,
            externalData: { [Op.contains]: { balanceAdjustment: true } },
            time: fromFirstDay,
          },
          attributes: ['amount', 'time', 'transactionType'],
        })
      : [],
  ]);
  const { anchor, posted } = inputs!;

  // A corrected balance is what the card should have shown all along, so it counts for earlier days too.
  const moves = [
    ...posted,
    ...corrections.map(({ amount, time, transactionType }) => {
      const minor: number = amount.toMinorUnits({ decimals });
      return {
        day: toZonedDateString({ date: time, timezone }),
        minor: transactionType === TRANSACTION_TYPES.income ? -minor : minor,
      };
    }),
  ];
  const owedOn = (day: string) =>
    owedAt(moves.reduce((balance, item) => (item.day > day ? balance - item.minor : balance), anchor));
  const isAfterClose = ({ time }: { time: Date }) => toZonedDateString({ date: time, timezone }) > closingDate;
  const sumCredits = (rows: typeof credits): number =>
    Money.sum(rows.map(({ amount }) => amount)).toMinorUnits({ decimals });

  const balance = owedOn(closingDate);
  // Paying the previous statement in full leaves the new one free of interest.
  const isCarried = owedOn(previousClosingDate) > sumCredits(credits.filter((row) => !isAfterClose(row)));

  let interest = 0;
  if (isCarried && interestMethod === 'monthly') {
    interest = monthlyInterest({ balance, apr });
  } else if (isCarried) {
    const dailyOwed: number[] = [];
    for (let day = firstDay; day <= closingDate; day = addUtcDays({ date: day, days: 1 })) dailyOwed.push(owedOn(day));
    interest = dailyInterest({ dailyOwed, apr });
  }

  return {
    balance,
    interest,
    paidSince: sumCredits(credits.filter(isAfterClose)),
  };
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
    const { statementDay, dueDay, apr, interestMethod } = details;
    const { closingDate, dueDate } = statementDates({ statementDay, dueDay, today });
    const { closingDate: previousClosingDate } = statementDates({ statementDay, dueDay, today: closingDate });
    const { balance, interest, paidSince } = await readStatement({
      account,
      apr,
      interestMethod,
      closingDate,
      previousClosingDate,
      today,
      timezone,
      decimals,
      owedAt,
    });
    const isMinimumManual = details.statementMinimum !== null && details.statementMinimumFor === closingDate;
    const minimum = isMinimumManual
      ? details.statementMinimum!.toMinorUnits({ decimals })
      : // The statement balance already holds its interest, so the minimum is capped at the balance.
        Math.min(
          balance,
          cardMinimum({
            balance,
            interest,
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
          interestMethod: details.interestMethod,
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
