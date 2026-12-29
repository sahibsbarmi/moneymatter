import { createController } from '@controllers/helpers/controller-factory';
import { requestTimezone } from '@controllers/helpers/request-timezone';
import { getDebtPlanInputs } from '@services/debt-plan/get-debt-plan-inputs.service';
import { z } from 'zod';

export default createController(z.object({}), async ({ user, req }) => ({
  data: await getDebtPlanInputs({ userId: user.id, timezone: await requestTimezone({ req }) }),
}));
