import { Router } from 'express';
import { z } from 'zod';
import * as ai from '../controllers/ai.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { paymentLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

const router = Router();
router.get('/tokens', requireAuth, ai.getTokens);
router.post('/tokens/purchase', requireAuth, paymentLimiter, validate(z.object({ packageId: z.string().min(1).max(40), returnTo: z.string().max(100).optional() })), ai.initializeTokenPurchase);
router.post('/tokens/verify', requireAuth, paymentLimiter, validate(z.object({ reference: z.string().min(10).max(100) })), ai.verifyTokenPurchase);
export default router;
