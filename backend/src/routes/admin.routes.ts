import { Router } from 'express';
import { z } from 'zod';
import * as admin from '../controllers/admin.controller.js';
import { requireAdmin, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { adminSettingsSchema, adminUserActionSchema, categorySchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import * as marketplace from '../controllers/marketplace.controller.js';

const router = Router();
router.use(requireRole('moderator', 'administrator'));

router.get('/overview', requireAdmin, admin.overview);
router.get('/ai', requireAdmin, admin.aiEconomyOverview);
router.patch('/ai/pricing', requireAdmin, writeLimiter, validate(z.object({ operationType: z.enum(['generate', 'edit']), tokenCost: z.number().int().min(0).max(100000), enabled: z.boolean() })), admin.updateAITokenPricing);
router.put('/ai/packages/:packageId', requireAdmin, writeLimiter, validate(z.object({
  name: z.string().trim().min(2).max(50), description: z.string().max(200).default(''),
  tokenQuantity: z.number().int().min(1).max(1000000), bonusTokens: z.number().int().min(0).max(1000000),
  priceNGN: z.number().min(1).max(100000000), active: z.boolean(), displayOrder: z.number().int().min(0).max(1000),
})), (req, res, next) => {
  req.body.packageId = req.params.packageId;
  return admin.upsertAITokenPackage(req, res, next);
});
router.post('/ai/users/:id/grant', requireAdmin, writeLimiter, validate(z.object({ amount: z.number().int().min(1).max(1000000), note: z.string().trim().min(3).max(300) })), admin.grantAITokens);
router.get('/users', requireAdmin, admin.listUsers);
router.patch('/users/:id', requireAdmin, writeLimiter, validate(adminUserActionSchema), admin.userAction);
router.post('/users/:id/coins', requireAdmin, writeLimiter, validate(z.object({ amount: z.number().int().min(1).max(1000000), note: z.string().trim().min(3).max(300) })), admin.grantUserCoins);
router.get('/promos', requireAdmin, admin.listPromos);
router.post('/promos', requireAdmin, writeLimiter, validate(z.object({
  title: z.string().trim().min(3).max(80), description: z.string().trim().max(300).optional(),
  goal: z.number().int().min(1).max(1000), rewardBlox: z.number().int().min(1).max(1000000),
})), admin.createPromo);

router.get('/games', admin.listGames);
router.patch('/games/:id', writeLimiter, admin.gameAction);
router.get('/reports', admin.listReports);
router.patch(
  '/reports/:id',
  writeLimiter,
  validate(
    z.object({
      status: z.enum(['reviewing', 'resolved', 'dismissed']),
      resolutionNote: z.string().max(500).optional(),
    }),
  ),
  admin.resolveReport,
);

router.get('/payments', requireAdmin, admin.getPayments);
router.get('/payouts', requireAdmin, admin.listPayouts);
router.get('/marketplace/pending', requireAdmin, marketplace.listPending);
router.get('/marketplace/:id/model', requireAdmin, marketplace.serveReviewModel);
router.patch('/marketplace/:id', requireAdmin, writeLimiter, validate(z.object({ status: z.enum(['active', 'rejected']), reviewNote: z.string().max(500).optional() })), marketplace.review);
router.post('/payouts/:id/approve', requireAdmin, writeLimiter, admin.approvePayoutHandler);
router.post('/payouts/:id/reject', requireAdmin, writeLimiter, admin.rejectPayoutHandler);

router.get('/settings', requireAdmin, admin.getSettingsHandler);
router.patch('/settings', requireAdmin, writeLimiter, validate(adminSettingsSchema), admin.updateSettingsHandler);

router.get('/categories', admin.listCategories);
router.post('/categories', requireAdmin, writeLimiter, validate(categorySchema), admin.createCategory);
router.patch('/categories/:id', requireAdmin, writeLimiter, admin.updateCategory);
router.delete('/categories/:id', requireAdmin, writeLimiter, admin.deleteCategory);

router.get('/audit-logs', requireAdmin, admin.listAuditLogs);
router.get('/servers', admin.listActiveServers);

export default router;
