import { GameProject } from '../models/Project.js';
import { AIGeneration, type IAIGeneration } from '../models/AIGeneration.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { getEnv } from '../config/env.js';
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

export const enqueueProjectGeneration = asyncHandler(async (req, res) => {
  const user = req.user!;
  const project = await GameProject.findOne({ _id: req.params.projectId, ownerId: user._id });
  if (!project) throw ApiError.notFound('Project not found');
  const { prompt, operation, confirmed, requestId } = req.body as { prompt: string; operation: 'generate' | 'edit'; confirmed: boolean; requestId: string };
  if (!confirmed) throw ApiError.badRequest('Confirm the AI token cost before running this operation.');
  if (operation === 'edit' && !project.sceneData?.objects?.length) {
    throw ApiError.badRequest('Create a game before asking AI to edit it.');
  }
  const existing = await AIGeneration.findOne({ userId: user._id, projectId: project._id, clientRequestId: requestId }).lean();
  if (existing) {
    if (existing.prompt !== prompt || existing.operationType !== operation) throw ApiError.conflict('This request id already belongs to a different AI operation.');
    res.status(202).json(serializeAIJob(existing));
    return;
  }
  await ensureAIEconomyConfig();
  const pricing = await AITokenPricing.findOne({ operationType: operation, enabled: true }).lean();
  if (!pricing) throw ApiError.unavailable('This AI operation is currently disabled.');
  const reference = `ai:${String(project._id)}:${String(user._id)}:${requestId}`;
  let reservation;
  try {
    reservation = await reserveAITokens({
      userId: String(user._id), amount: pricing.tokenCost, reference,
      type: operation === 'generate' ? 'generation' : 'editing', metadata: { projectId: String(project._id), operation },
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'conflict') {
      const raced = await AIGeneration.findOne({ userId: user._id, projectId: project._id, clientRequestId: requestId }).lean();
      if (raced && raced.prompt === prompt && raced.operationType === operation) { res.status(202).json(serializeAIJob(raced)); return; }
    }
    throw error;
  }
  let queued;
  try {
    queued = await AIGeneration.create({
      userId: user._id,
      projectId: project._id,
      operationType: operation,
      clientRequestId: requestId,
      tokenReference: reference,
      expectedVersion: project.version,
      prompt,
      status: 'queued',
      progressStage: 'queued',
      progressMessage: 'Waiting for an AI worker',
      progressPercent: 0,
      tokenCost: pricing.tokenCost,
      model: getEnv().GEMINI_MODEL,
      durationMs: 0,
    });
  } catch (error) {
    const isDuplicate = (error as { code?: number }).code === 11000;
    if (isDuplicate) {
      const raced = await AIGeneration.findOne({ userId: user._id, projectId: project._id, clientRequestId: requestId }).lean();
      if (raced) { res.status(202).json(serializeAIJob(raced)); return; }
    }
    await refundAITokens({ userId: String(user._id), amount: pricing.tokenCost, reference, metadata: { projectId: String(project._id), reason: 'Could not queue AI operation' } }).catch((refundError) => {
      console.error('[bloxer] AI queue token refund failed', refundError instanceof Error ? refundError.message : 'unknown error');
    });
    throw error;
  }
  res.status(202).json({
    ...serializeAIJob(queued.toObject()),
    tokenBalance: reservation.balance,
    tokenCost: pricing.tokenCost,
  });
});

function serializeAIJob(job: IAIGeneration) {
  return {
    jobId: String(job._id),
    status: job.status,
    stage: job.progressStage ?? 'queued',
    message: job.progressMessage ?? 'Waiting for an AI worker',
    progress: job.progressPercent ?? 0,
    tokenCost: job.tokenCost,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
    error: job.status === 'failed' ? job.progressMessage : undefined,
  };
}

export const getProjectAIJob = asyncHandler(async (req, res) => {
  const project = await GameProject.findOne({ _id: req.params.id, ownerId: req.user!._id }).select('_id');
  if (!project) throw ApiError.notFound('Project not found');
  const job = await AIGeneration.findOne({ _id: req.params.jobId, projectId: project._id, userId: req.user!._id }).lean();
  if (!job) throw ApiError.notFound('AI generation job not found');
  res.json(serializeAIJob(job as unknown as IAIGeneration));
});

export const listMyGenerations = asyncHandler(async (req, res) => {
  const project = await GameProject.findOne({ _id: req.params.projectId, ownerId: req.user!._id }).select('_id');
  if (!project) throw ApiError.notFound('Project not found');
  const items = await AIGeneration.find({ projectId: project._id, userId: req.user!._id })
    .select('operationType prompt assistantMessage developmentPlan status geminiUsage durationMs model tokenCost createdAt progressStage progressMessage progressPercent finishedAt')
    .sort({ createdAt: -1 }).limit(50).lean();
  res.json({ items: items.map((item) => ({ ...item, id: String(item._id), _id: undefined })) });
});
