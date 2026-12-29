import { api } from '@/api/_api';
import type { CreditCardApiResponse, DebtPlanInputs, UpsertCreditCardPayload } from '@bt/shared/types';

export const getCreditCards = async (): Promise<CreditCardApiResponse[]> => api.get('/credit-cards');

export const upsertCreditCard = async ({
  accountId,
  ...payload
}: UpsertCreditCardPayload & { accountId: string }): Promise<CreditCardApiResponse> =>
  api.put(`/credit-cards/${accountId}`, payload);

export const getDebtPlanInputs = async (): Promise<DebtPlanInputs> => api.get('/debt-plan');
