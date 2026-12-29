import { ACCOUNT_CATEGORIES, type RecordId, TRANSACTION_TYPES } from '@bt/shared/types';
import { generateRandomRecordId } from '@common/lib/record-id-helpers';
import { describe, expect, it } from '@jest/globals';
import { ERROR_CODES } from '@js/errors';
import * as helpers from '@tests/helpers';
import { subDays } from 'date-fns';

/** Terms whose last statement closed five days ago. */
const closedFiveDaysAgo = () => {
  const statementDay = subDays(new Date(), 5).getUTCDate();
  return helpers.buildCreditCardTerms({ statementDay, dueDay: subDays(new Date(), 6).getUTCDate() });
};

const addTransaction = ({
  accountId,
  amount,
  transactionType,
  daysAgo,
}: {
  accountId: RecordId;
  amount: number;
  transactionType: TRANSACTION_TYPES;
  daysAgo: number;
}) =>
  helpers.createTransaction({
    payload: helpers.buildTransactionPayload({
      accountId,
      amount,
      transactionType,
      time: subDays(new Date(), daysAgo).toISOString(),
    }),
    raw: true,
  });

describe('Credit cards', () => {
  it('lists cards, stores their terms and works out the statement', async () => {
    expect(await helpers.getCreditCards({ raw: true })).toEqual([]);

    const account = await helpers.createCreditCardAccount({ initialBalance: -1000 });
    await helpers.createAccount({ raw: true });

    const [withoutTerms, ...others] = await helpers.getCreditCards({ raw: true });
    expect(others).toEqual([]);
    expect(withoutTerms).toMatchObject({
      accountId: account.id,
      owed: 1000,
      creditLimit: 5000,
      utilization: 20,
      terms: null,
      statement: null,
    });

    await addTransaction({
      accountId: account.id,
      amount: 200,
      transactionType: TRANSACTION_TYPES.expense,
      daysAgo: 10,
    });
    await addTransaction({ accountId: account.id, amount: 80, transactionType: TRANSACTION_TYPES.expense, daysAgo: 2 });

    const payload = closedFiveDaysAgo();
    const saved = await helpers.upsertCreditCard({ accountId: account.id, payload, raw: true });
    // The purchase after the close is owed now but isn't on the statement.
    expect(saved).toMatchObject({
      owed: 1280,
      terms: payload,
      statement: {
        balance: 1200,
        paidSince: 0,
        remaining: 1200,
        minimum: 36,
        minimumRemaining: 36,
        isMinimumManual: false,
        status: 'due',
      },
      ref: { owed: 1280, statementRemaining: 1200, minimumRemaining: 36 },
    });

    await addTransaction({ accountId: account.id, amount: 40, transactionType: TRANSACTION_TYPES.income, daysAgo: 1 });
    const [minimumPaid] = await helpers.getCreditCards({ raw: true });
    expect(minimumPaid!.statement).toMatchObject({
      balance: 1200,
      paidSince: 40,
      remaining: 1160,
      minimumRemaining: 0,
      status: 'minimum-paid',
    });

    const typedIn = await helpers.upsertCreditCard({
      accountId: account.id,
      payload: { ...payload, statementMinimum: 55.5 },
      raw: true,
    });
    expect(typedIn.statement).toMatchObject({ minimum: 55.5, minimumRemaining: 15.5, isMinimumManual: true });

    // Leaving the field out keeps the typed minimum; null goes back to the calculated one.
    const kept = await helpers.upsertCreditCard({ accountId: account.id, payload: { ...payload, apr: 25 }, raw: true });
    expect(kept).toMatchObject({ terms: { apr: 25 }, statement: { isMinimumManual: true } });
    const cleared = await helpers.upsertCreditCard({
      accountId: account.id,
      payload: { ...payload, statementMinimum: null },
      raw: true,
    });
    expect(cleared.statement).toMatchObject({ minimum: 36, isMinimumManual: false });

    await addTransaction({
      accountId: account.id,
      amount: 1160,
      transactionType: TRANSACTION_TYPES.income,
      daysAgo: 0,
    });
    const [paid] = await helpers.getCreditCards({ raw: true });
    expect(paid).toMatchObject({ owed: 80, statement: { remaining: 0, status: 'paid' } });
  });

  it('rejects bad terms, other accounts and unknown ones', async () => {
    const card = await helpers.createCreditCardAccount();
    const cash = await helpers.createAccount({ raw: true });
    expect(cash.accountCategory).toBe(ACCOUNT_CATEGORIES.general);

    for (const override of [{ statementDay: 0 }, { dueDay: 32 }, { apr: -1 }, { apr: 100 }, { minPaymentFloor: -5 }]) {
      const res = await helpers.upsertCreditCard({
        accountId: card.id,
        payload: helpers.buildCreditCardTerms(override),
      });
      expect(res.statusCode).toBe(ERROR_CODES.ValidationError);
    }

    for (const accountId of [cash.id, generateRandomRecordId()]) {
      const res = await helpers.upsertCreditCard({ accountId, payload: helpers.buildCreditCardTerms() });
      expect(res.statusCode).toBe(ERROR_CODES.NotFoundError);
    }
  });
});
