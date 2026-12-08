import { Router } from 'express';
import * as assets from '../controllers/asset.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { upload } from '../controllers/asset.controller.js';

const router = Router();

router.get('/', assets.listAssets);
router.get('/manifest', assets.getResourceManifest);
router.get('/packs', assets.listResourcePacks);
router.get('/file/*', assets.downloadResource);
router.get('/:id', assets.getAsset);
router.post('/upload', requireAuth, writeLimiter, upload.single('file'), assets.uploadAsset);

export default router;
