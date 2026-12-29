import getDebtPlanInputs from '@controllers/debt-plan/get-debt-plan-inputs';
import { authenticateSession } from '@middlewares/better-auth';
import { Router } from 'express';

const router = Router({});

router.get('/', authenticateSession, getDebtPlanInputs);

export default router;
