import { Router } from 'express';
import { z } from 'zod';
import * as games from '../controllers/game.controller.js';
import * as sessions from '../controllers/session.controller.js';
import * as wallet from '../controllers/wallet.controller.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { gameFilterSchema, publishSchema, purchaseItemSchema, reviewSchema, updateGameSchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';

const router = Router();

const joinSchema = z.object({
  inviteCode: z.string().max(20).optional(),
  instanceId: z.string().max(120).optional(),
  private: z.boolean().optional(),
});
const reportSchema = z.object({
  reason: z.enum(['inappropriate', 'copyright', 'scam', 'harassment', 'broken', 'other']),
  description: z.string().max(1000).optional().default(''),
});
const createGameSchema = z.object({
  projectId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  title: z.string().trim().min(2).max(80).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().max(60).optional(),
});

router.get('/', optionalAuth, validate(gameFilterSchema, 'query'), games.listGames);
router.get('/home', optionalAuth, games.homeFeed);
router.get('/featured', optionalAuth, games.featuredGames);
router.get('/mine', requireAuth, games.getMyGames);
router.post('/join-by-code', requireAuth, writeLimiter, sessions.joinByCode);
router.post('/', requireAuth, writeLimiter, validate(createGameSchema), games.createGame);

router.get('/:id', optionalAuth, games.getGame);
router.patch('/:id', requireAuth, writeLimiter, validate(updateGameSchema), games.updateGame);
router.delete('/:id', requireAuth, writeLimiter, games.deleteGame);
router.post('/:id/publish', requireAuth, writeLimiter, validate(publishSchema), games.publishGame);
router.post('/:id/unpublish', requireAuth, writeLimiter, games.unpublishGame);
router.post('/:id/sync-project', requireAuth, writeLimiter, games.updateGameFromProject);
router.post('/:id/like', requireAuth, writeLimiter, games.likeGame);
router.delete('/:id/like', requireAuth, writeLimiter, games.unlikeGame);
router.post('/:id/favorite', requireAuth, writeLimiter, games.favoriteGame);
router.delete('/:id/favorite', requireAuth, writeLimiter, games.unfavoriteGame);
router.get('/:id/reviews', optionalAuth, games.listReviews);
router.post('/:id/reviews', requireAuth, writeLimiter, validate(reviewSchema), games.reviewGame);
router.post('/:id/report', requireAuth, writeLimiter, validate(reportSchema), games.reportGame);
router.get('/:id/analytics', requireAuth, games.getGameAnalytics);
router.post('/:id/purchase', requireAuth, writeLimiter, validate(purchaseItemSchema), wallet.purchaseItem);

router.post('/:id/join', requireAuth, writeLimiter, validate(joinSchema), sessions.joinGameHandler);
router.post('/:id/leave', requireAuth, writeLimiter, validate(z.object({ instanceId: z.string().min(1) })), sessions.leaveGameHandler);
router.get('/:id/servers', optionalAuth, sessions.getServers);
router.post('/:id/servers/private', requireAuth, writeLimiter, sessions.createPrivateServer);

export default router;
