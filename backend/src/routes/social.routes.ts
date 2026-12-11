import { Router } from 'express';
import * as social from '../controllers/social.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { friendRequestSchema, reportSchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { z } from 'zod';

const router = Router();
router.use(requireAuth);

router.get('/notifications', social.listNotifications);
router.post('/notifications/read-all', writeLimiter, social.markAllNotificationsRead);
router.patch('/notifications/:id/read', writeLimiter, social.markNotificationRead);

router.get('/friends', social.listFriends);
router.get('/friends/requests', social.listFriendRequests);
router.post('/friends/request', writeLimiter, validate(friendRequestSchema), social.sendFriendRequest);
router.post('/friends/:id/accept', writeLimiter, social.acceptFriendRequest);
router.post('/friends/:id/reject', writeLimiter, social.rejectFriendRequest);
router.delete('/friends/:id', writeLimiter, social.removeFriend);
router.post('/friends/invite', writeLimiter, social.inviteFriendToGame);

router.get('/messages', social.listConversations);
router.get('/messages/:friendId', social.listDirectMessages);
router.post('/messages/:friendId', writeLimiter, validate(z.object({ body: z.string().trim().min(1).max(1000) })), social.sendDirectMessage);

router.post('/reports', writeLimiter, validate(reportSchema), social.createReport);

export default router;
