import { recordId } from '@common/lib/zod/custom-types';
import { createController } from '@controllers/helpers/controller-factory';
import { requestTimezone } from '@controllers/helpers/request-timezone';
import { getCreditCards } from '@services/credit-cards/get-credit-cards.service';
import { upsertCreditCard } from '@services/credit-cards/upsert-credit-card.service';
import { upsertCreditCardBodySchema } from '@services/credit-cards/zod-schemas';
import { z } from 'zod';

const schema = z.object({
  params: z.object({ accountId: recordId() }),
  body: upsertCreditCardBodySchema,
});

export default createController(schema, async ({ user, params: { accountId }, body, req }) => {
  const timezone = await requestTimezone({ req });
  await upsertCreditCard({ userId: user.id, accountId, timezone, ...body });
  const [card] = await getCreditCards({ userId: user.id, timezone, accountId });

  return { data: card! };
});
