import type { LOAN_TYPE } from './loans';
import type { RecordId } from './record-id';

/**
 * Order in which extra money goes to debts.
 * `avalanche`: highest APR first. `snowball`: smallest balance first.
 * `utilization`: the card closest to its limit first. `custom`: the user's own order.
 */
export const DEBT_STRATEGIES = ['avalanche', 'snowball', 'utilization', 'custom'] as const;
export type DebtStrategy = (typeof DEBT_STRATEGIES)[number];
export const DEFAULT_DEBT_STRATEGY: DebtStrategy = 'avalanche';

export const DEBT_PLAN_MAX_DEBTS = 200;

/** Stored in user settings. Amounts are decimals in the base currency. */
export interface DebtPlanSettings {
  strategy?: DebtStrategy;
  /** Account ids, first paid first. Debts missing from it come last. */
  customOrder?: string[];
  /** Debts that only get their regular payment. Unset leaves out mortgages. */
  excludedAccountIds?: string[];
  /** Monthly spending besides bills. Null or unset uses the average of past months. */
  everydaySpending?: number | null;
  /** Monthly extra payment. Null or unset uses the expected leftover cash. */
  extraPayment?: number | null;
}

/** How a debt's required monthly payment is worked out. */
export type DebtMinimumRule =
  | {
      type: 'card';
      percent: number;
      floor: number;
      includesInterest: boolean;
      /** What the current statement still asks for; null calculates it from the balance. */
      firstMonth: number | null;
    }
  | { type: 'fixed'; amount: number }
  | { type: 'fixedPrincipal'; principal: number };

/** A debt as the payoff plan reads it. Amounts are decimals in the base currency. */
export interface PlanDebt {
  accountId: RecordId;
  kind: 'card' | 'loan';
  loanType: LOAN_TYPE | null;
  balance: number;
  apr: number;
  /** Zero for a loan. */
  creditLimit: number;
  minimum: DebtMinimumRule;
  /** The loan's planned payment. A debt left out of the plan keeps being paid this much. */
  plannedPayment: number | null;
}

export interface DebtPlanInputs {
  currencyCode: string;
  /** Decimals of `currencyCode`: the plan rounds to them. */
  decimals: number;
  debts: PlanDebt[];
  /** Debts the plan can't count yet: a card without terms or a loan without a payment. */
  incomplete: { accountId: RecordId; kind: PlanDebt['kind']; balance: number }[];
  cashFlow: {
    monthlyIncome: number;
    /** `recurring`: the active recurring income. `average`: what past months brought in. */
    incomeSource: 'recurring' | 'average';
    /** Active recurring expenses, without loans. */
    monthlyBills: number;
    /** Average monthly spending besides bills and loan payments. */
    everydaySpending: number;
    /** Full months the averages cover; zero when there is no history. */
    monthsAveraged: number;
  };
}
