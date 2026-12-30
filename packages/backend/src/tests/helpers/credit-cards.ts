import {
  ACCOUNT_CATEGORIES,
  type CreditCardApiResponse,
  type DebtPlanInputs,
  type UpsertCreditCardPayload,
} from '@bt/shared/types';

import { buildAccountPayload, createAccount } from './account';
import { makeRequest } from './common';

export const buildCreditCardTerms = (overrides: Partial<UpsertCreditCardPayload> = {}): UpsertCreditCardPayload => ({
  statementDay: 5,
  dueDay: 26,
  apr: 20,
  interestMethod: 'daily',
  minPaymentPercent: 3,
  minPaymentFloor: 10,
  minPaymentIncludesInterest: false,
  ...overrides,
});

export const createCreditCardAccount = (overrides: Parameters<typeof buildAccountPayload>[0] = {}) =>
  createAccount({
    payload: buildAccountPayload({
      name: 'Card',
      accountCategory: ACCOUNT_CATEGORIES.creditCard,
      creditLimit: 5000,
      ...overrides,
    }),
    raw: true,
  });

export const getCreditCards = <R extends boolean | undefined = undefined>({ raw }: { raw?: R } = {}) =>
  makeRequest<CreditCardApiResponse[], R>({ method: 'get', url: '/credit-cards', raw });

export const upsertCreditCard = <R extends boolean | undefined = undefined>({
  accountId,
  payload,
  raw,
}: {
  accountId: string;
  payload: object;
  raw?: R;
}) => makeRequest<CreditCardApiResponse, R>({ method: 'put', url: `/credit-cards/${accountId}`, payload, raw });

export const getDebtPlanInputs = <R extends boolean | undefined = undefined>({ raw }: { raw?: R } = {}) =>
  makeRequest<DebtPlanInputs, R>({ method: 'get', url: '/debt-plan', raw });
