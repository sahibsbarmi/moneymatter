import { cardMinimum, cardOwed, dailyInterest, monthlyInterest, statementDates } from '@bt/shared/debt/card-math';
import { MAX_PLAN_MONTHS, buildPayoffPlan, orderDebts } from '@bt/shared/debt/payoff-plan';
import { ACCOUNT_TYPES, type DebtStrategy, type PlanDebt, type RecordId } from '@bt/shared/types';
import { describe, expect, it } from '@jest/globals';

const debt = ({ id, ...rest }: { id: string } & Partial<PlanDebt>): PlanDebt => ({
  accountId: id as RecordId,
  kind: 'card',
  loanType: null,
  balance: 1000,
  apr: 0,
  creditLimit: 0,
  minimum: { type: 'fixed', amount: 100 },
  plannedPayment: null,
  ...rest,
});

const ids = (debts: PlanDebt[]) => debts.map(({ accountId }) => accountId);

const total = ({ minimum, extra }: { minimum: number; extra: number }) => minimum + extra;

describe('orderDebts', () => {
  const debts = [
    debt({ id: 'big', balance: 5000, apr: 10, creditLimit: 6000 }),
    debt({ id: 'pricey', balance: 2000, apr: 25, creditLimit: 10_000 }),
    debt({ id: 'small', balance: 300, apr: 15, creditLimit: 1000 }),
  ];

  it.each<[DebtStrategy, string[]]>([
    ['avalanche', ['pricey', 'small', 'big']],
    ['snowball', ['small', 'pricey', 'big']],
    ['utilization', ['big', 'small', 'pricey']],
  ])('%s', (strategy, expected) => {
    expect(ids(orderDebts({ debts, strategy }))).toEqual(expected);
  });

  it('custom puts debts missing from the order last', () => {
    expect(ids(orderDebts({ debts, strategy: 'custom', customOrder: ['big'] }))).toEqual(['big', 'pricey', 'small']);
  });
});

describe('buildPayoffPlan', () => {
  it('rolls a paid-off debt into the next one and spills the rest over in the same month', () => {
    const plan = buildPayoffPlan({
      debts: [debt({ id: 'a', balance: 250 }), debt({ id: 'b', balance: 1000 })],
      extraPayment: 100,
      decimals: 2,
    });

    // 300 a month: 200 + 100, then 50 on `a` and 250 on `b`.
    expect(plan.months[0]!.map(({ minimum, extra }) => [minimum, extra])).toEqual([
      [100, 100],
      [100, 0],
    ]);
    expect(plan.months[1]!.map(({ minimum, extra }) => [minimum, extra])).toEqual([
      [50, 0],
      [100, 150],
    ]);
    expect(plan.payoffMonth).toEqual({ a: 2, b: 5 });
    expect(plan.monthsToPayoff).toBe(5);
    expect(plan.totalInterest).toBe(0);
  });

  it('charges interest monthly and pays exactly balance plus interest in total', () => {
    const plan = buildPayoffPlan({ debts: [debt({ id: 'a', apr: 12 })], extraPayment: 0, decimals: 2 });

    expect(plan.months[0]![0]).toMatchObject({ interest: 10, balance: 910 });
    const paid = plan.months.flat().reduce((sum, { minimum, extra }) => sum + minimum + extra, 0);
    expect(paid).toBeCloseTo(1000 + plan.totalInterest, 2);
    expect(plan.months.at(-1)![0]!.balance).toBe(0);
  });

  it('avalanche never costs more interest than snowball', () => {
    const debts = [debt({ id: 'a', balance: 4000, apr: 24 }), debt({ id: 'b', balance: 900, apr: 6 })];
    const interest = (strategy: 'avalanche' | 'snowball') =>
      buildPayoffPlan({ debts: orderDebts({ debts, strategy }), extraPayment: 200, decimals: 2 }).totalInterest;

    expect(interest('avalanche')).toBeLessThan(interest('snowball'));
  });

  it('keeps the monthly total level while a card minimum shrinks', () => {
    const card = debt({
      id: 'a',
      balance: 5000,
      apr: 20,
      minimum: { type: 'card', percent: 3, floor: 10, includesInterest: false, firstMonth: null },
    });
    const plan = buildPayoffPlan({ debts: [card], extraPayment: 50, decimals: 2 });
    const minimumsOnly = buildPayoffPlan({ debts: [card], extraPayment: 50, rollOver: false, decimals: 2 });

    expect(total(plan.months[0]![0]!)).toBe(200);
    expect(total(plan.months[10]![0]!)).toBeCloseTo(200, 2);
    expect(total(minimumsOnly.months[0]![0]!)).toBe(150);
    expect(total(minimumsOnly.months[10]![0]!)).toBeLessThan(150);
    expect(minimumsOnly.totalInterest).toBeGreaterThan(plan.totalInterest);
  });

  it('stops at the horizon when a payment never covers the interest', () => {
    const plan = buildPayoffPlan({
      debts: [debt({ id: 'a', balance: 10_000, apr: 24, minimum: { type: 'fixed', amount: 50 } })],
      extraPayment: 0,
      decimals: 2,
    });

    expect(plan.monthsToPayoff).toBeNull();
    expect(plan.months).toHaveLength(MAX_PLAN_MONTHS);
    expect(plan.payoffMonth).toEqual({});
  });

  it('uses the minimum typed from the statement for the first month only', () => {
    const plan = buildPayoffPlan({
      debts: [
        debt({
          id: 'a',
          minimum: { type: 'card', percent: 3, floor: 10, includesInterest: false, firstMonth: 45 },
        }),
      ],
      extraPayment: 0,
      rollOver: false,
      decimals: 2,
    });

    expect(plan.months[0]![0]!.minimum).toBe(45);
    expect(plan.months[1]![0]!.minimum).toBe(28.65);
  });

  it('has nothing to do without debts', () => {
    expect(buildPayoffPlan({ debts: [], extraPayment: 100, decimals: 2 })).toEqual({
      months: [],
      monthsToPayoff: 0,
      totalInterest: 0,
      payoffMonth: {},
    });
  });
});

describe('cardMinimum', () => {
  const rule = { percent: 3, floor: 1000, includesInterest: false };

  it.each([
    ['the percent above the floor', { balance: 100_000, interest: 1500, ...rule }, 3000],
    ['the floor on a small balance', { balance: 10_000, interest: 150, ...rule }, 1000],
    [
      'the floor plus interest',
      { balance: 100_000, interest: 1500, ...rule, percent: 0, includesInterest: true },
      2500,
    ],
    ['the percent plus interest', { balance: 100_000, interest: 1500, ...rule, includesInterest: true }, 4500],
    ['never more than what is owed', { balance: 500, interest: 0, ...rule }, 500],
    ['nothing on an empty card', { balance: 0, interest: 0, ...rule }, 0],
  ])('%s', (_name, input, expected) => {
    expect(cardMinimum(input)).toBe(expected);
  });
});

describe('dailyInterest', () => {
  it('charges a day of the yearly rate on each day', () => {
    expect(dailyInterest({ dailyOwed: Array.from({ length: 30 }, () => 410_493), apr: 20.95 })).toBe(7068);
    expect(dailyInterest({ dailyOwed: [], apr: 20.95 })).toBe(0);
  });
});

describe('monthlyInterest', () => {
  it('charges a twelfth of the yearly rate', () => {
    // From a real statement: 10,947.00 at 21.99% charged 200.60.
    expect(monthlyInterest({ balance: 1_094_700, apr: 21.99 })).toBe(20_060);
  });
});

describe('cardOwed', () => {
  const card = { creditLimit: 1000, includeCreditLimitInStats: false };

  it.each([
    ['manual, negative balance', { ...card, balance: -200, accountType: ACCOUNT_TYPES.system }, 200],
    ['manual, overpaid', { ...card, balance: 50, accountType: ACCOUNT_TYPES.system }, 0],
    [
      'manual, available credit',
      { ...card, balance: 800, accountType: ACCOUNT_TYPES.system, includeCreditLimitInStats: true },
      200,
    ],
    ['bank, debt style', { ...card, balance: -200, accountType: ACCOUNT_TYPES.simplefin }, 200],
    ['bank, limit included', { ...card, balance: 800, accountType: ACCOUNT_TYPES.plaid }, 200],
  ])('%s', (_name, input, expected) => {
    expect(cardOwed(input)).toBe(expected);
  });
});

describe('statementDates', () => {
  it.each([
    ['due in the same month', 5, 26, '2026-06-20', '2026-06-05', '2026-06-26'],
    ['due in the next month', 20, 15, '2026-06-25', '2026-06-20', '2026-07-15'],
    ['before this month closes', 20, 15, '2026-06-10', '2026-05-20', '2026-06-15'],
    ['closing day itself still belongs to the open statement', 20, 15, '2026-06-20', '2026-05-20', '2026-06-15'],
    ['short month', 31, 25, '2026-03-10', '2026-02-28', '2026-03-25'],
    ['across a year', 28, 20, '2026-01-10', '2025-12-28', '2026-01-20'],
    ['two months back across a year', 28, 20, '2026-01-28', '2025-12-28', '2026-01-20'],
  ])('%s', (_name, statementDay, dueDay, today, closingDate, dueDate) => {
    expect(statementDates({ statementDay, dueDay, today })).toEqual({ closingDate, dueDate });
  });
});
