import getCreditCards from '@controllers/credit-cards/get-credit-cards';
import upsertCreditCard from '@controllers/credit-cards/upsert-credit-card';
import { authenticateSession } from '@middlewares/better-auth';
import { checkBaseCurrencyLock } from '@middlewares/check-base-currency-lock';
import { Router } from 'express';

const router = Router({});

router.use(authenticateSession);

router.get('/', getCreditCards);
router.put('/:accountId', checkBaseCurrencyLock, upsertCreditCard);

export default router;
