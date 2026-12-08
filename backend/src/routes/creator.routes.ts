import { Router } from 'express';
import * as creator from '../controllers/creator.controller.js';
import { requireAuth, requireCreator } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { payoutRequestSchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.use(requireAuth);
router.get('/earnings', creator.getEarnings);
router.get('/analytics', creator.getAnalytics);
router.get('/banks', creator.getBanks);
router.post('/payout-request', requireCreator, writeLimiter, validate(payoutRequestSchema), creator.createPayoutRequest);

export default router;
