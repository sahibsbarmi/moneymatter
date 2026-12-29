import { statementDates } from '@bt/shared/debt/card-math';
import { ACCOUNT_CATEGORIES, ACCOUNT_STATUSES, type UpsertCreditCardPayload } from '@bt/shared/types';
import { roundMoneyValues } from '@common/lib/currency-precision';
import { Money } from '@common/types/money';
import { toZonedDateString } from '@common/utils/date';
import { findOrThrowNotFound } from '@common/utils/find-or-throw-not-found';
import { t } from '@i18n/index';
import Accounts from '@models/accounts.model';
import CreditCardDetails from '@models/credit-card-details.model';
import { withTransaction } from '@services/common/with-transaction';

interface UpsertCreditCardParams extends UpsertCreditCardPayload {
  userId: number;
  accountId: string;
  timezone: string;
}

const upsertCreditCardImpl = async ({
  userId,
  accountId,
  timezone,
  statementMinimum,
  minPaymentFloor,
  ...terms
}: UpsertCreditCardParams): Promise<void> => {
  // The lock serializes two first saves of the same card.
  const account = await findOrThrowNotFound({
    query: Accounts.findOne({
      where: {
        id: accountId,
        userId,
        accountCategory: ACCOUNT_CATEGORIES.creditCard,
        status: ACCOUNT_STATUSES.active,
      },
      lock: true,
    }),
    message: t({ key: 'accounts.accountNotFound' }),
  });

  const money = await roundMoneyValues({
    values: {
      minPaymentFloor: Money.fromDecimal(minPaymentFloor),
      statementMinimum: typeof statementMinimum === 'number' ? Money.fromDecimal(statementMinimum) : statementMinimum,
    },
    userId,
    currencyCode: account.currencyCode,
    mode: 'half-up',
  });

  const { closingDate } = statementDates({
    ...terms,
    today: toZonedDateString({ date: new Date(), timezone }),
  });
  const values = {
    ...terms,
    minPaymentFloor: money.minPaymentFloor,
    ...(money.statementMinimum !== undefined && {
      statementMinimum: money.statementMinimum,
      statementMinimumFor: money.statementMinimum === null ? null : closingDate,
    }),
  };

  const existing = await CreditCardDetails.findOne({ where: { accountId, userId } });
  if (existing) await existing.update(values);
  else await CreditCardDetails.create({ ...values, accountId, userId });
};

export const upsertCreditCard = withTransaction(upsertCreditCardImpl);
