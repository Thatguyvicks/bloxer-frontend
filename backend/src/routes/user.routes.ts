import { Router } from 'express';
import * as users from '../controllers/user.controller.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { z } from 'zod';

const router = Router();

router.get('/search', optionalAuth, users.searchUsers);
router.get('/me/recently-played', requireAuth, users.getRecentlyPlayed);
router.get('/me/theme', requireAuth, users.getThemePreference);
router.put('/me/theme', requireAuth, writeLimiter, validate(z.object({
  selectedTheme: z.enum(['system', 'midnight', 'graphite', 'light', 'amoled', 'ocean', 'purple-haze', 'emerald', 'sunset', 'rose']),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
})), users.updateThemePreference);
router.patch('/profile', requireAuth, writeLimiter, validate(updateProfileSchema), users.updateProfile);
router.get('/:id/favorites', optionalAuth, users.getFavorites);
router.get('/:id/games', optionalAuth, users.listUserGames);
router.post('/:id/follow', requireAuth, writeLimiter, users.followUser);
router.delete('/:id/follow', requireAuth, writeLimiter, users.unfollowUser);
router.post('/:id/block', requireAuth, writeLimiter, users.blockUser);
router.delete('/:id/block', requireAuth, writeLimiter, users.unblockUser);
router.get('/:id', optionalAuth, users.getUser);

export default router;
