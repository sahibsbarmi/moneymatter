import { type RecordId, SUBSCRIPTION_FREQUENCIES, TRANSACTION_TYPES } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';
import * as helpers from '@tests/helpers';
import { format, startOfMonth, subDays, subMonths } from 'date-fns';

const addTransaction = ({
  accountId,
  amount,
  transactionType,
  monthsAgo,
}: {
  accountId: RecordId;
  amount: number;
  transactionType: TRANSACTION_TYPES;
  monthsAgo: number;
}) =>
  helpers.createTransaction({
    payload: helpers.buildTransactionPayload({
      accountId,
      amount,
      transactionType,
      time: subDays(startOfMonth(subMonths(new Date(), monthsAgo - 1)), 10).toISOString(),
    }),
    raw: true,
  });

const patch = (debtPlan: object) =>
  helpers.makeRequest<{ debtPlan: object }, true>({
    method: 'patch',
    url: '/user/settings',
    payload: { debtPlan },
    raw: true,
  });

describe('GET /debt-plan', () => {
  it('collects debts and the expected cash flow', async () => {
    expect(await helpers.getDebtPlanInputs({ raw: true })).toMatchObject({
      debts: [],
      incomplete: [],
      cashFlow: { monthlyIncome: 0, incomeSource: 'average', monthlyBills: 0, everydaySpending: 0, monthsAveraged: 0 },
    });

    const cash = await helpers.createAccount({ raw: true });
    const card = await helpers.createCreditCardAccount({ initialBalance: -1000 });
    const bareCard = await helpers.createCreditCardAccount({ name: 'No terms', initialBalance: -300 });
    // Nothing owed, so it is no debt.
    await helpers.createCreditCardAccount({ name: 'Paid', initialBalance: 0 });
    await helpers.upsertCreditCard({
      accountId: card.id,
      payload: helpers.buildCreditCardTerms({ statementMinimum: 45 }),
      raw: true,
    });
    const loan = await helpers.createLoan({
      payload: helpers.buildCreateLoanPayload({
        currencyCode: global.BASE_CURRENCY.code,
        minPayment: 200,
        plannedPayment: 250,
      }),
      raw: true,
    });

    // Two months of history: the averages divide by two, not by the whole lookback.
    for (const monthsAgo of [1, 2]) {
      await addTransaction({
        accountId: cash.id,
        amount: 3000,
        transactionType: TRANSACTION_TYPES.income,
        monthsAgo,
      });
      await addTransaction({
        accountId: cash.id,
        amount: 1500,
        transactionType: TRANSACTION_TYPES.expense,
        monthsAgo,
      });
    }
    await helpers.createSubscription({
      name: 'Rent',
      expectedAmount: 900,
      expectedCurrencyCode: global.BASE_CURRENCY.code,
      frequency: SUBSCRIPTION_FREQUENCIES.monthly,
      startDate: format(new Date(), 'yyyy-MM-dd'),
      raw: true,
    });

    const inputs = await helpers.getDebtPlanInputs({ raw: true });

    expect(inputs.debts).toHaveLength(2);
    expect(inputs.debts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountId: card.id,
          kind: 'card',
          balance: 1000,
          apr: 20,
          creditLimit: 5000,
          minimum: { type: 'card', percent: 3, floor: 10, includesInterest: false, firstMonth: 45 },
        }),
        expect.objectContaining({
          accountId: loan.id,
          kind: 'loan',
          minimum: { type: 'fixed', amount: 200 },
          plannedPayment: 250,
        }),
      ]),
    );
    expect(inputs.incomplete).toEqual([{ accountId: bareCard.id, kind: 'card', balance: 300 }]);
    expect(inputs.cashFlow).toEqual({
      monthlyIncome: 3000,
      incomeSource: 'average',
      monthlyBills: 900,
      everydaySpending: 600,
      monthsAveraged: 2,
    });
  });

  it('stores the plan settings without losing the ones already saved', async () => {
    await patch({ strategy: 'snowball', everydaySpending: 700 });
    expect((await patch({ extraPayment: 120 })).debtPlan).toEqual({
      strategy: 'snowball',
      everydaySpending: 700,
      extraPayment: 120,
    });
    expect((await patch({ everydaySpending: null })).debtPlan).toMatchObject({ everydaySpending: null });
  });
});
