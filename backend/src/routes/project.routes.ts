import { Router } from 'express';
import { z } from 'zod';
import * as projects from '../controllers/project.controller.js';
import { requireAuth, requireCreator } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createProjectSchema, createVersionSchema, publishSchema, updateProjectSchema } from '../validators/schemas.js';
import { writeLimiter } from '../middleware/rateLimit.js';
import { aiGenerationLimiter } from '../middleware/rateLimit.js';
import * as ai from '../controllers/ai.controller.js';

const router = Router();

router.get('/', requireAuth, projects.listProjects);
router.post('/', requireAuth, writeLimiter, validate(createProjectSchema), projects.createProject);
router.get('/:id', requireAuth, projects.getProject);
router.patch('/:id', requireAuth, writeLimiter, validate(updateProjectSchema), projects.updateProject);
router.delete('/:id', requireAuth, writeLimiter, projects.deleteProject);
router.post('/:id/versions', requireAuth, writeLimiter, validate(createVersionSchema), projects.createVersion);
router.get('/:id/versions', requireAuth, projects.listVersions);
router.post(
  '/:id/restore',
  requireAuth,
  writeLimiter,
  validate(z.object({ versionNumber: z.number().int().min(1) })),
  projects.restoreVersion,
);
router.post('/:id/publish', requireCreator, writeLimiter, validate(publishSchema), projects.publishProject);
router.post('/:id/ai', requireAuth, aiGenerationLimiter, validate(z.object({
  prompt: z.string().trim().min(8).max(3000),
  operation: z.enum(['generate', 'edit']).default('generate'),
  confirmed: z.literal(true),
  requestId: z.string().uuid(),
})), (req, res, next) => {
  req.params.projectId = req.params.id;
  return ai.enqueueProjectGeneration(req, res, next);
});
router.get('/:id/ai/jobs/:jobId', requireAuth, ai.getProjectAIJob);
router.get('/:id/ai/history', requireAuth, (req, res, next) => {
  req.params.projectId = req.params.id;
  return ai.listMyGenerations(req, res, next);
});

export default router;
