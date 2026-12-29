import { type DebtPlanInputs, LOAN_TYPE, type PlanDebt, type RecordId } from '@bt/shared/types';
import { describe, expect, it } from 'vitest';

import { resolvePlan } from './resolve-plan';

const debt = (overrides: Partial<PlanDebt> & { id: string }): PlanDebt => {
  const { id, ...rest } = overrides;
  return {
    accountId: id as RecordId,
    kind: 'loan',
    loanType: LOAN_TYPE.personal,
    balance: 1000,
    apr: 10,
    creditLimit: 0,
    minimum: { type: 'fixed', amount: 50 },
    plannedPayment: null,
    ...rest,
  };
};

const inputs: DebtPlanInputs = {
  currencyCode: 'CAD',
  decimals: 2,
  debts: [
    debt({ id: 'mortgage', loanType: LOAN_TYPE.mortgage, balance: 200_000, apr: 4, plannedPayment: 80 }),
    debt({ id: 'pricey', balance: 3000, apr: 22 }),
    debt({ id: 'small', balance: 400, apr: 5 }),
  ],
  incomplete: [],
  cashFlow: {
    monthlyIncome: 4000,
    incomeSource: 'recurring',
    monthlyBills: 1500,
    everydaySpending: 2000,
    monthsAveraged: 6,
  },
};

const payments = (plan: ReturnType<typeof resolvePlan>) =>
  plan.rows.map(({ debt: { accountId }, minimum, extra }) => [accountId, minimum, extra]);

describe('resolvePlan', () => {
  it('sends what is left after bills, spending and minimums to one debt', () => {
    const plan = resolvePlan({ inputs, settings: {} });

    // 4000 - 1500 - 2000 - (50 + 50 + 80 for the mortgage, at its planned payment)
    expect(plan).toMatchObject({ strategy: 'avalanche', minimums: 180, leftover: 320, extraPayment: 320 });
    expect(payments(plan)).toEqual([
      ['pricey', 50, 320],
      ['small', 50, 0],
      ['mortgage', 80, 0],
    ]);
    expect(plan.plan.totalInterest).toBeLessThan(plan.minimumsOnly.totalInterest);
  });

  it('snowball pays the smallest first and spills over', () => {
    expect(payments(resolvePlan({ inputs, settings: { strategy: 'snowball', extraPayment: 500 } }))).toEqual([
      ['small', 50, 351.67],
      ['pricey', 50, 148.33],
      ['mortgage', 80, 0],
    ]);
  });

  it('never plans a negative extra payment', () => {
    expect(resolvePlan({ inputs, settings: { everydaySpending: 3000 } })).toMatchObject({
      leftover: -680,
      extraPayment: 0,
    });
  });

  it('an empty exclusion list brings the mortgage in at its required payment', () => {
    const plan = resolvePlan({ inputs, settings: { excludedAccountIds: [] } });

    expect(plan.rows.every(({ isIncluded }) => isIncluded)).toBe(true);
    expect(plan.minimums).toBe(150);
  });
});
