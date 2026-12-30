import { CARD_INTEREST_METHODS, CREDIT_CARD_LIMITS } from '@bt/shared/types';
import { boundedDecimalAmount } from '@common/lib/zod/custom-types';
import { z } from 'zod';

const dayOfMonth = () => z.number().int().min(1).max(31);

export const upsertCreditCardBodySchema = z.object({
  statementDay: dayOfMonth(),
  dueDay: dayOfMonth(),
  apr: z.number().min(CREDIT_CARD_LIMITS.apr.min).max(CREDIT_CARD_LIMITS.apr.max),
  interestMethod: z.enum(CARD_INTEREST_METHODS),
  minPaymentPercent: z
    .number()
    .min(CREDIT_CARD_LIMITS.minPaymentPercent.min)
    .max(CREDIT_CARD_LIMITS.minPaymentPercent.max),
  minPaymentFloor: boundedDecimalAmount(),
  minPaymentIncludesInterest: z.boolean(),
  statementMinimum: boundedDecimalAmount().nullable().optional(),
});
