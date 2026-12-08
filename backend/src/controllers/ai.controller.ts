import type { SceneData } from '@bloxer/shared';
import { GameProject, GameVersion } from '../models/Project.js';
import { AIGeneration } from '../models/AIGeneration.js';
import { getEnv } from '../config/env.js';
import { generateBloxerGame } from '../services/geminiGameBuilder.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { AITokenPricing } from '../models/AIToken.js';
import { ensureAIEconomyConfig, getAITokenOverview, initializeAITokenPurchase, refundAITokens, reserveAITokens, verifyAITokenPurchase } from '../services/aiToken.service.js';

export const getTokens = asyncHandler(async (req, res) => {
  res.json(await getAITokenOverview(String(req.user!._id)));
});

export const initializeTokenPurchase = asyncHandler(async (req, res) => {
  const result = await initializeAITokenPurchase({ userId: String(req.user!._id), email: req.user!.email, packageId: req.body.packageId as string, returnTo: req.body.returnTo as string | undefined });
  res.status(201).json(result);
});

export const verifyTokenPurchase = asyncHandler(async (req, res) => {
  res.json(await verifyAITokenPurchase(String(req.user!._id), req.body.reference as string));
});

export const generateForProject = asyncHandler(async (req, res) => {
  const user = req.user!;
  const project = await GameProject.findOne({ _id: req.params.projectId, ownerId: user._id });
  if (!project) throw ApiError.notFound('Project not found');
  const { prompt, operation, confirmed } = req.body as { prompt: string; operation: 'generate' | 'edit'; confirmed: boolean };
  if (!confirmed) throw ApiError.badRequest('Confirm the AI token cost before running this operation.');
  if (operation === 'edit' && !project.sceneData?.objects?.length) {
    throw ApiError.badRequest('Create a game before asking AI to edit it.');
  }
  const startedAt = Date.now();
  const expectedVersion = project.version;
  await ensureAIEconomyConfig();
  const pricing = await AITokenPricing.findOne({ operationType: operation, enabled: true }).lean();
  if (!pricing) throw ApiError.unavailable('This AI operation is currently disabled.');
  const reference = `ai:${String(project._id)}:${String(user._id)}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const reservation = await reserveAITokens({
    userId: String(user._id), amount: pricing.tokenCost, reference,
    type: operation === 'generate' ? 'generation' : 'editing', metadata: { projectId: String(project._id), operation },
  });
  try {
    const priorMessages = operation === 'edit'
      ? await AIGeneration.find({ projectId: project._id, userId: user._id, status: 'succeeded' })
          .select('prompt assistantMessage').sort({ createdAt: -1 }).limit(5).lean()
      : [];
    const generated = await generateBloxerGame({
      prompt,
      history: priorMessages.reverse().flatMap((item) => [
        { role: 'user' as const, text: item.prompt },
        ...(item.assistantMessage ? [{ role: 'model' as const, text: item.assistantMessage }] : []),
      ]),
      ...(operation === 'edit' ? {
        current: {
          title: project.title,
          description: project.description,
          sceneData: project.sceneData as SceneData,
          settings: project.settings,
        },
      } : {}),
    });
    const nextVersion = expectedVersion + 1;
    const savedProject = await GameProject.findOneAndUpdate(
      { _id: project._id, ownerId: user._id, version: expectedVersion },
      { $set: { title: generated.title, description: generated.description, sceneData: generated.sceneData, settings: generated.settings, lastSavedAt: new Date() }, $inc: { version: 1 } },
      { new: true },
    );
    if (!savedProject) throw ApiError.conflict('This project changed while Gemini was working. Your latest edits were kept; run the AI edit again.');
    await GameVersion.create({
      projectId: project._id,
      versionNumber: nextVersion,
      label: operation === 'generate' ? 'AI generation' : 'AI edit',
      sceneSnapshot: generated.sceneData,
      settingsSnapshot: generated.settings,
      createdBy: user._id,
    });
    await AIGeneration.create({
      userId: user._id,
      projectId: project._id,
      operationType: operation,
      prompt,
      assistantMessage: generated.assistantMessage,
      status: 'succeeded',
      tokenCost: pricing.tokenCost,
      geminiUsage: generated.usage,
      durationMs: Date.now() - startedAt,
      model: getEnv().GEMINI_MODEL,
    });
    res.json({
      projectId: String(project._id),
      title: savedProject.title,
      description: savedProject.description,
      sceneData: generated.sceneData,
      settings: generated.settings,
      version: savedProject.version,
      assistantMessage: generated.assistantMessage,
      usage: generated.usage,
      tokenBalance: reservation.balance,
      tokenCost: pricing.tokenCost,
    });
  } catch (error) {
    await AIGeneration.create({
      userId: user._id,
      projectId: project._id,
      operationType: operation,
      prompt,
      status: 'failed',
      tokenCost: pricing.tokenCost,
      durationMs: Date.now() - startedAt,
      model: getEnv().GEMINI_MODEL,
      errorCode: error instanceof ApiError ? error.code : 'generation_failed',
    }).catch(() => undefined);
    await refundAITokens({ userId: String(user._id), amount: pricing.tokenCost, reference, metadata: { projectId: String(project._id), reason: 'AI operation failed' } }).catch((refundError) => {
      console.error('[bloxer] AI token refund failed', refundError instanceof Error ? refundError.message : 'unknown error');
    });
    throw error;
  }
});

export const listMyGenerations = asyncHandler(async (req, res) => {
  const project = await GameProject.findOne({ _id: req.params.projectId, ownerId: req.user!._id }).select('_id');
  if (!project) throw ApiError.notFound('Project not found');
  const items = await AIGeneration.find({ projectId: project._id, userId: req.user!._id })
    .select('operationType prompt assistantMessage status geminiUsage durationMs model tokenCost createdAt')
    .sort({ createdAt: -1 }).limit(50).lean();
  res.json({ items: items.map((item) => ({ ...item, id: String(item._id), _id: undefined })) });
});
