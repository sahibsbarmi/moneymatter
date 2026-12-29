import { type PayoffPlan, buildPayoffPlan, orderDebts } from '@bt/shared/debt/payoff-plan';
import {
  DEBT_STRATEGIES,
  DEFAULT_DEBT_STRATEGY,
  type DebtPlanInputs,
  type DebtPlanSettings,
  type DebtStrategy,
  LOAN_TYPE,
  type PlanDebt,
} from '@bt/shared/types';

export interface PlanRow {
  debt: PlanDebt;
  isIncluded: boolean;
  minimum: number;
  extra: number;
  /** Month the debt is gone, 1 for the current one; null when the plan doesn't cover or finish it. */
  payoffMonth: number | null;
}

/** A debt left out of the plan keeps its planned payment, which can be above the required one. */
const withRegularPayment = (debt: PlanDebt): PlanDebt =>
  debt.minimum.type === 'fixed' && debt.plannedPayment !== null
    ? { ...debt, minimum: { type: 'fixed', amount: Math.max(debt.minimum.amount, debt.plannedPayment) } }
    : debt;

const resolveExcludedIds = ({ debts, settings }: { debts: PlanDebt[]; settings: DebtPlanSettings }): string[] =>
  settings.excludedAccountIds ??
  debts.filter(({ loanType }) => loanType === LOAN_TYPE.mortgage).map(({ accountId }) => accountId);

/** The whole page's figures from the server's inputs and the user's choices. Decimals in the base currency. */
export const resolvePlan = ({ inputs, settings }: { inputs: DebtPlanInputs; settings: DebtPlanSettings }) => {
  const { debts, decimals, cashFlow } = inputs;
  const round = (amount: number) => Number(amount.toFixed(decimals));

  const strategy = settings.strategy ?? DEFAULT_DEBT_STRATEGY;
  const excludedIds = new Set(resolveExcludedIds({ debts, settings }));
  const included = debts.filter(({ accountId }) => !excludedIds.has(accountId));
  const excluded = debts.filter(({ accountId }) => excludedIds.has(accountId)).map(withRegularPayment);

  const minimumsOnly = buildPayoffPlan({ debts: included, extraPayment: 0, rollOver: false, decimals });
  const excludedPlan = buildPayoffPlan({ debts: excluded, extraPayment: 0, rollOver: false, decimals });
  const minimums = round(
    [...(minimumsOnly.months[0] ?? []), ...(excludedPlan.months[0] ?? [])].reduce(
      (sum, { minimum }) => sum + minimum,
      0,
    ),
  );

  const everydaySpending = settings.everydaySpending ?? cashFlow.everydaySpending;
  const leftover = round(cashFlow.monthlyIncome - cashFlow.monthlyBills - everydaySpending - minimums);
  const extraPayment = settings.extraPayment ?? Math.max(0, leftover);

  const plans = Object.fromEntries(
    DEBT_STRATEGIES.map((option) => [
      option,
      buildPayoffPlan({
        debts: orderDebts({ debts: included, strategy: option, customOrder: settings.customOrder }),
        extraPayment,
        decimals,
      }),
    ]),
  ) as Record<DebtStrategy, PayoffPlan>;
  const plan = plans[strategy];

  const rowsOf = ({ list, from, isIncluded }: { list: PlanDebt[]; from: PayoffPlan; isIncluded: boolean }) =>
    list.map((debt): PlanRow => {
      const payment = from.months[0]?.find(({ accountId }) => accountId === debt.accountId);
      return {
        debt,
        isIncluded,
        minimum: payment?.minimum ?? 0,
        extra: payment?.extra ?? 0,
        payoffMonth: from.payoffMonth[debt.accountId] ?? null,
      };
    });

  return {
    strategy,
    everydaySpending,
    minimums,
    leftover,
    extraPayment,
    plans,
    plan,
    minimumsOnly,
    rows: [
      ...rowsOf({
        list: orderDebts({ debts: included, strategy, customOrder: settings.customOrder }),
        from: plan,
        isIncluded: true,
      }),
      ...rowsOf({ list: excluded, from: excludedPlan, isIncluded: false }),
    ],
  };
};

export type ResolvedPlan = ReturnType<typeof resolvePlan>;
