import { createController } from '@controllers/helpers/controller-factory';
import { requestTimezone } from '@controllers/helpers/request-timezone';
import { getCreditCards } from '@services/credit-cards/get-credit-cards.service';
import { z } from 'zod';

export default createController(z.object({}), async ({ user, req }) => ({
  data: await getCreditCards({ userId: user.id, timezone: await requestTimezone({ req }) }),
}));
