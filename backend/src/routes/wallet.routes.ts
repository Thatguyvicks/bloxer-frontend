import { Router } from 'express';
import * as wallet from '../controllers/wallet.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { verifyPaymentSchema } from '../validators/schemas.js';
import { paymentLimiter } from '../middleware/rateLimit.js';
import { z } from 'zod';

const router = Router();

router.get('/', requireAuth, wallet.getWallet);
router.get('/transactions', requireAuth, wallet.getTransactions);
router.get('/packages', wallet.getPackages);
router.get('/payments/:reference', requireAuth, wallet.getPaymentStatus);
router.post(
  '/initialize-payment',
  requireAuth,
  paymentLimiter,
  validate(z.object({ packageId: z.string().min(1).max(40) })),
  wallet.initializePayment,
);
router.post('/verify-payment', requireAuth, paymentLimiter, validate(verifyPaymentSchema), wallet.verifyPayment);

export default router;
