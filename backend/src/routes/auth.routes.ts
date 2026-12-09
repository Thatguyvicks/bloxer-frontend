import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { exchangeSchema, googleAuthSchema, googleCodeSchema } from '../validators/schemas.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { getSettings } from '../models/Social.js';
import { getEnv, googleConfigured, paystackConfigured } from '../config/env.js';

const router = Router();

router.post('/google', authLimiter, validate(googleAuthSchema), auth.googleLogin);
router.post('/google/code', authLimiter, validate(googleCodeSchema), auth.googleCodeLogin);
router.post('/exchange', authLimiter, validate(exchangeSchema), auth.exchangeLogin);
router.post('/native-handoff', requireAuth, authLimiter, auth.nativeHandoff);
router.post('/refresh', authLimiter, auth.refresh);
router.post('/logout', optionalAuth, auth.logout);
router.get('/me', requireAuth, auth.me);
router.post('/become-creator', requireAuth, auth.becomeCreator);
router.get('/oauth/start', authLimiter, auth.oauthStart);
router.get('/oauth/callback', auth.oauthCallback);
router.get('/callback', auth.oauthCallback);
// Backwards-compatible alias for deployments/Google clients configured with /google/callback.
router.get('/google/callback', auth.oauthCallback);

router.get('/config', async (_req, res) => {
  const settings = await getSettings();
  res.json({
    googleEnabled: googleConfigured(),
    paystackEnabled: paystackConfigured(),
    maintenanceMode: settings?.maintenanceMode ?? false,
    maintenanceMessage: settings?.maintenanceMessage ?? '',
    currencyName: settings?.currencyName ?? 'Blox',
    webUrl: getEnv().CLIENT_URL,
  });
});

export default router;
