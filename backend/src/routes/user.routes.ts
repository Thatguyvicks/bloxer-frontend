import { Router } from 'express';
import * as users from '../controllers/user.controller.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { updateProfileSchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { z } from 'zod';
import { DEFAULT_AVATAR_CONFIG, DEFAULT_EQUIPPED_EMOTES, EMOTE_IDS, KENNEY_ASSETS } from '@bloxer/shared';

const router = Router();

const avatarConfigSchema = z.object({
  rig: z.literal(DEFAULT_AVATAR_CONFIG.rig),
  characterAssetId: z.string().refine((id) => KENNEY_ASSETS.some((asset) => asset.type === 'character' && asset.id === id), 'Choose a supported Bloxer character'),
  skinColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  outfitColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accessories: z.array(z.object({ listingId: z.string().regex(/^[a-f\d]{24}$/i) })).max(3).optional(),
});

router.get('/search', optionalAuth, users.searchUsers);
router.get('/me/avatar', requireAuth, users.getMyAvatar);
router.put('/me/avatar', requireAuth, writeLimiter, validate(avatarConfigSchema), users.updateMyAvatar);
router.get('/me/emotes', requireAuth, users.getMyEmotes);
router.put('/me/emotes', requireAuth, writeLimiter, validate(z.object({ equippedEmotes: z.array(z.enum(EMOTE_IDS)).max(8).default(DEFAULT_EQUIPPED_EMOTES) })), users.updateMyEmotes);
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
