import { Router } from 'express';
import { z } from 'zod';
import * as marketplace from '../controllers/marketplace.controller.js';
import { requireAuth, requireCreator } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { writeLimiter } from '../middleware/rateLimit.js';

const router = Router();
router.get('/models/:assetId', marketplace.serveApprovedModel);
router.use(requireAuth);
router.get('/', marketplace.listCatalog);
router.get('/mine', marketplace.listMine);
router.post('/', requireCreator, writeLimiter, validate(z.object({
  assetId: z.string().regex(/^[a-f\d]{24}$/i), title: z.string().trim().min(2).max(60),
  description: z.string().max(300).optional(), slot: z.enum(['eyewear', 'face', 'back']), priceBlox: z.number().int().min(1).max(100000),
  rightsConfirmed: z.literal(true),
})), marketplace.createListing);
router.post('/:id/purchase', writeLimiter, marketplace.buy);
export default router;
