import type { RecordId } from './record-id';

export const CREDIT_CARD_LIMITS = {
  /** APR as percent. */
  apr: { min: 0, max: 99.9999 },
  minPaymentPercent: { min: 0, max: 100 },
} as const;

/** Prefills the card form; every issuer sets its own. The usual one in Canada is $10 plus interest. */
export const DEFAULT_CARD_MIN_PAYMENT = { percent: 3, floor: 10 } as const;

/**
 * How the issuer charges interest. `daily`: on the balance of each day.
 * `monthly`: a twelfth of the APR on the statement balance.
 */
export const CARD_INTEREST_METHODS = ['daily', 'monthly'] as const;
export type CardInterestMethod = (typeof CARD_INTEREST_METHODS)[number];
export const DEFAULT_CARD_INTEREST_METHOD: CardInterestMethod = 'daily';

/** Terms of a credit card. Amounts are decimals in the card's currency. */
export interface CreditCardTerms {
  /** Day the statement closes, 1-31; a day past a month's end falls on its last day. */
  statementDay: number;
  /** Day the payment is due: the first one after the statement closes. */
  dueDay: number;
  /** Percent, e.g. 19.99. */
  apr: number;
  interestMethod: CardInterestMethod;
  /** The minimum is the larger of this percent of the balance and `minPaymentFloor`, unless interest is included. */
  minPaymentPercent: number;
  minPaymentFloor: number;
  /** The minimum is `minPaymentFloor` plus the statement's interest, and `minPaymentPercent` is unused. */
  minPaymentIncludesInterest: boolean;
}

export type CreditCardStatementStatus = 'due' | 'minimum-paid' | 'paid' | 'overdue';

/** The last closed statement. Amounts are decimals in the card's currency. */
export interface CreditCardStatement {
  /** `yyyy-MM-dd` */
  closingDate: string;
  /** `yyyy-MM-dd` */
  dueDate: string;
  balance: number;
  /** Payments and other credits since the statement closed. */
  paidSince: number;
  remaining: number;
  minimum: number;
  minimumRemaining: number;
  /** The minimum was typed in from the statement instead of calculated. */
  isMinimumManual: boolean;
  status: CreditCardStatementStatus;
}

export interface CreditCardApiResponse {
  accountId: RecordId;
  currencyCode: string;
  /** What is owed now, zero or more. */
  owed: number;
  creditLimit: number;
  /** Percent of the limit in use; null without a limit. */
  utilization: number | null;
  /** Null until the user adds the card's terms. */
  terms: CreditCardTerms | null;
  statement: CreditCardStatement | null;
  /** Base-currency counterparts, for totals. */
  ref: { owed: number; creditLimit: number; statementRemaining: number; minimumRemaining: number };
}

export interface UpsertCreditCardPayload extends CreditCardTerms {
  /** The minimum printed on the current statement; null goes back to the calculated one. Omit to keep. */
  statementMinimum?: number | null;
}
