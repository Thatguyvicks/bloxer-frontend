import { randomUUID } from 'node:crypto';
import type { SceneData } from '@bloxer/shared';
import { GameProject, GameVersion } from '../models/Project.js';
import { AIGeneration, type IAIGeneration } from '../models/AIGeneration.js';
import { getEnv } from '../config/env.js';
import { ApiError } from '../utils/http.js';
import { refundAITokens } from './aiToken.service.js';
import { generateBloxerGame } from './geminiGameBuilder.js';
import { buildProjectAIMemory, buildProjectAIEditContext } from './projectMemory.service.js';

const LEASE_MS = 30 * 60_000;
const MAX_ATTEMPTS = 3;

type WorkerJob = IAIGeneration & { output?: NonNullable<IAIGeneration['output']> };

async function reportProgress(jobId: string, workerId: string, stage: NonNullable<IAIGeneration['progressStage']>, message: string, percent: number) {
  const result = await AIGeneration.updateOne(
    { _id: jobId, status: 'processing', leaseOwner: workerId },
    { $set: { progressStage: stage, progressMessage: message, progressPercent: percent, leaseUntil: new Date(Date.now() + LEASE_MS) } },
  );
  if (result.modifiedCount !== 1) throw new Error('AI generation worker lease was lost');
}

async function finishFailure(job: WorkerJob, workerId: string, error: unknown) {
  const failure = error as Error;
  const message = (failure?.message ?? 'AI generation failed').slice(0, 300);
  const result = await AIGeneration.updateOne(
    { _id: job._id, status: 'processing', leaseOwner: workerId },
    { $set: {
      status: 'failed', progressStage: 'failed', progressMessage: message, progressPercent: 100,
      errorCode: error instanceof ApiError ? error.code : 'generation_failed', finishedAt: new Date(), durationMs: Date.now() - (job.startedAt?.getTime() ?? Date.now()),
    }, $unset: { leaseOwner: 1, leaseUntil: 1, output: 1 } },
  );
  if (result.modifiedCount !== 1) {
    console.warn(JSON.stringify({ level: 'warn', event: 'ai_project_job_failure_ignored_after_lease_loss', jobId: String(job._id), workerId }));
    return;
  }
  if (job.tokenReference) {
    await refundAITokens({
      userId: String(job.userId),
      amount: job.tokenCost,
      reference: job.tokenReference,
      metadata: { projectId: String(job.projectId), jobId: String(job._id), reason: message },
    });
  }
  console.error(JSON.stringify({ level: 'error', event: 'ai_project_job_failed', jobId: String(job._id), projectId: String(job.projectId), error: { name: failure?.name ?? 'Error', message, stack: failure?.stack } }));
}

async function commitOutput(job: WorkerJob, workerId: string) {
  if (!job.output) throw new Error('AI job output is missing');
  const project = await GameProject.findOne({ _id: job.projectId, ownerId: job.userId });
  if (!project) throw ApiError.notFound('Project not found');
  const expectedVersion = job.expectedVersion ?? 0;
  const alreadyCommitted = project.version === expectedVersion + 1 && String(project.lastAIGenerationId ?? '') === String(job._id);

  if (!alreadyCommitted) {
    if (project.version !== expectedVersion) {
      throw ApiError.conflict('This project changed while AI was working. Your latest edits were kept; run the AI edit again.');
    }
    const aiMemory = buildProjectAIMemory({
      scene: job.output.sceneData as SceneData,
      prompt: job.prompt,
      assistantMessage: job.output.assistantMessage,
      plan: job.output.developmentPlan,
      previous: project.aiMemory,
    });
    const saved = await GameProject.findOneAndUpdate(
      { _id: job.projectId, ownerId: job.userId, version: expectedVersion },
      { $set: {
        title: job.output.title,
        description: job.output.description,
        sceneData: job.output.sceneData,
        settings: job.output.settings,
        aiMemory,
        lastAIGenerationId: job._id,
        lastSavedAt: new Date(),
      }, $inc: { version: 1 } },
      { new: true },
    );
    if (!saved) throw ApiError.conflict('This project changed while AI was working. Your latest edits were kept; run the AI edit again.');
  }

  const versionNumber = expectedVersion + 1;
  await GameVersion.findOneAndUpdate(
    { projectId: job.projectId, versionNumber },
    { $setOnInsert: {
      projectId: job.projectId,
      versionNumber,
      label: job.operationType === 'generate' ? 'AI generation' : 'AI edit',
      sceneSnapshot: job.output.sceneData,
      settingsSnapshot: job.output.settings,
      createdBy: job.userId,
    } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  await reportProgress(String(job._id), workerId, 'saving', 'Finalizing the project version', 96);
  await AIGeneration.updateOne(
    { _id: job._id, status: 'processing', leaseOwner: workerId },
    { $set: {
      status: 'succeeded', progressStage: 'complete', progressMessage: 'Game saved to your project', progressPercent: 100,
      assistantMessage: job.output.assistantMessage, developmentPlan: job.output.developmentPlan,
      geminiUsage: job.output.usage, durationMs: Date.now() - (job.startedAt?.getTime() ?? Date.now()),
      model: getEnv().GEMINI_MODEL, finishedAt: new Date(),
    }, $unset: { leaseOwner: 1, leaseUntil: 1, output: 1 } },
  );
}

async function executeClaimedJob(job: WorkerJob, workerId: string) {
  const heartbeat = setInterval(() => {
    void AIGeneration.updateOne(
      { _id: job._id, status: 'processing', leaseOwner: workerId },
      { $set: { leaseUntil: new Date(Date.now() + LEASE_MS) } },
    ).catch((error) => console.error('[bloxer] AI job lease refresh failed', error instanceof Error ? error.message : 'unknown error'));
  }, 60_000);
  heartbeat.unref();

  try {
    if (!job.output) {
      const project = await GameProject.findOne({ _id: job.projectId, ownerId: job.userId });
      if (!project) throw ApiError.notFound('Project not found');
      if (project.version !== (job.expectedVersion ?? 0)) {
        throw ApiError.conflict('This project changed while AI was queued. Your latest edits were kept; start the AI edit again.');
      }
      await reportProgress(String(job._id), workerId, 'preparing', 'Loading project, assets, and previous decisions', 12);
      const priorMessages = job.operationType === 'edit'
        ? await AIGeneration.find({ projectId: project._id, userId: job.userId, status: 'succeeded' })
            .select('prompt assistantMessage').sort({ createdAt: -1 }).limit(5).lean()
        : [];
      let generationPercent = 30;
      const progressMessages = [
        'Gemini is laying out the playable scene',
        'Gemini is selecting Kenney assets and level pieces',
        'Gemini is shaping the game rules and world settings',
      ];
      const generationProgress = setInterval(() => {
        generationPercent = Math.min(68, generationPercent + 2);
        void reportProgress(
          String(job._id), workerId, 'generating',
          progressMessages[Math.floor((generationPercent - 30) / 14) % progressMessages.length]!,
          generationPercent,
        ).catch((error) => console.error('[bloxer] AI generation progress update failed', error instanceof Error ? error.message : 'unknown error'));
      }, 4_000);
      generationProgress.unref();
      let generated: Awaited<ReturnType<typeof generateBloxerGame>>;
      try {
        generated = await generateBloxerGame({
        prompt: job.prompt,
        ...(job.operationType === 'edit' && project.aiMemory ? { memory: project.aiMemory } : {}),
        history: priorMessages.reverse().flatMap((item) => [
          { role: 'user' as const, text: item.prompt },
          ...(item.assistantMessage ? [{ role: 'model' as const, text: item.assistantMessage }] : []),
        ]),
        ...(job.operationType === 'edit' ? {
          current: {
            title: project.title,
            description: project.description,
            sceneData: project.sceneData as SceneData,
            settings: project.settings,
            editContext: buildProjectAIEditContext({
              title: project.title,
              description: project.description,
              scene: project.sceneData as SceneData,
              settings: project.settings,
              prompt: job.prompt,
            }).context,
          },
        } : {}),
        onProgress: (stage) => stage === 'generating'
          ? reportProgress(String(job._id), workerId, 'generating', 'Planning and generating the playable scene', 30)
          : reportProgress(String(job._id), workerId, 'validating', 'Checking scene rules, assets, and engine compatibility', 72),
        });
      } finally {
        clearInterval(generationProgress);
      }
      const output = {
        title: generated.title,
        description: generated.description,
        sceneData: generated.sceneData,
        settings: generated.settings,
        assistantMessage: generated.assistantMessage,
        developmentPlan: generated.developmentPlan,
        usage: generated.usage,
      };
      const savedOutput = await AIGeneration.updateOne(
        { _id: job._id, status: 'processing', leaseOwner: workerId },
        { $set: { output, geminiUsage: generated.usage, progressStage: 'saving', progressMessage: 'Saving the validated game and version', progressPercent: 86 } },
      );
      if (savedOutput.modifiedCount !== 1) throw new Error('AI generation worker lease was lost before the output could be saved');
      job.output = output;
    }
    await commitOutput(job, workerId);
  } catch (error) {
    const current = await AIGeneration.findById(job._id).select('+output').lean();
    const outputExists = Boolean(current?.output);
    const attempts = current?.attempts ?? job.attempts ?? 1;
    if (outputExists && attempts < MAX_ATTEMPTS) {
      await AIGeneration.updateOne(
        { _id: job._id, status: 'processing', leaseOwner: workerId },
        { $set: { status: 'queued', progressStage: 'queued', progressMessage: 'Saving paused; retrying safely', progressPercent: 86 }, $unset: { leaseOwner: 1, leaseUntil: 1, nextAttemptAt: 1 } },
      );
      console.warn(JSON.stringify({ level: 'warn', event: 'ai_project_job_retry_queued', jobId: String(job._id), attempts, reason: (error as Error)?.message ?? String(error) }));
    } else {
      const project = outputExists ? await GameProject.findOne({ _id: job.projectId, lastAIGenerationId: job._id }).select('_id').lean() : null;
      if (project) {
        await AIGeneration.updateOne(
          { _id: job._id, status: 'processing', leaseOwner: workerId },
          { $set: { status: 'queued', progressStage: 'saving', progressMessage: 'Project saved; retrying version history finalization', progressPercent: 90, nextAttemptAt: new Date(Date.now() + 30_000) }, $unset: { leaseOwner: 1, leaseUntil: 1 } },
        );
        console.error(JSON.stringify({ level: 'error', event: 'ai_project_version_finalization_retry_scheduled', jobId: String(job._id), projectId: String(job.projectId), reason: (error as Error)?.message ?? String(error) }));
      } else {
        await finishFailure(job, workerId, error);
      }
    }
  } finally {
    clearInterval(heartbeat);
  }
}

async function recoverExpiredJobs() {
  const now = new Date();
  const exhausted = await AIGeneration.find({ status: 'processing', leaseUntil: { $lt: now }, attempts: { $gte: MAX_ATTEMPTS } }).select('_id').limit(20).lean();
  for (const item of exhausted) {
    const committedProject = await GameProject.findOne({ lastAIGenerationId: item._id }).select('_id').lean();
    if (committedProject) {
      await AIGeneration.updateOne(
        { _id: item._id, status: 'processing', leaseUntil: { $lt: now } },
        { $set: { status: 'queued', progressStage: 'saving', progressMessage: 'Project saved; resuming version history finalization', progressPercent: 90, nextAttemptAt: new Date(now.getTime() + 30_000) }, $unset: { leaseOwner: 1, leaseUntil: 1 } },
      );
      continue;
    }
    const job = await AIGeneration.findOneAndUpdate(
      { _id: item._id, status: 'processing', leaseUntil: { $lt: now } },
      { $set: { status: 'failed', progressStage: 'failed', progressMessage: 'The generation stopped after repeated worker interruptions', progressPercent: 100, errorCode: 'worker_interrupted', finishedAt: now } },
      { new: true },
    ).lean();
    if (job?.tokenReference) await refundAITokens({ userId: String(job.userId), amount: job.tokenCost, reference: job.tokenReference, metadata: { projectId: String(job.projectId), jobId: String(job._id), reason: 'Worker interrupted repeatedly' } }).catch((error) => console.error('[bloxer] AI job recovery refund failed', error instanceof Error ? error.message : 'unknown error'));
  }
  await AIGeneration.updateMany(
    { status: 'processing', leaseUntil: { $lt: now }, attempts: { $lt: MAX_ATTEMPTS } },
    { $set: { status: 'queued', progressStage: 'queued', progressMessage: 'Resuming after an interrupted worker' }, $unset: { leaseOwner: 1, leaseUntil: 1 } },
  );
}

export async function processNextAIJob(): Promise<boolean> {
  await recoverExpiredJobs();
  const workerId = randomUUID();
  const now = new Date();
  const job = await AIGeneration.findOneAndUpdate(
    { status: 'queued', $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }] },
    { $set: {
      status: 'processing', progressStage: 'preparing', progressMessage: 'Preparing the project context',
      progressPercent: 8, leaseOwner: workerId, leaseUntil: new Date(now.getTime() + LEASE_MS), startedAt: now,
    }, $unset: { nextAttemptAt: 1 }, $inc: { attempts: 1 } },
    { sort: { createdAt: 1 }, new: true },
  ).select('+output');
  if (!job) return false;
  await executeClaimedJob(job as WorkerJob, workerId);
  return true;
}

let workerTimer: NodeJS.Timeout | null = null;
let workerStopping = false;
const activeTasks = new Set<Promise<void>>();
const WORKER_CONCURRENCY = 2;

export function startAIGenerationWorker() {
  if (workerTimer) return;
  workerStopping = false;
  const pump = () => {
    while (!workerStopping && activeTasks.size < WORKER_CONCURRENCY) {
      let task: Promise<void>;
      task = processNextAIJob()
        .then(() => undefined)
        .catch((error) => console.error('[bloxer] AI job worker poll failed', error instanceof Error ? error.message : 'unknown error'))
        .finally(() => { activeTasks.delete(task); });
      activeTasks.add(task);
    }
  };
  pump();
  workerTimer = setInterval(pump, 1500);
  workerTimer.unref();
}

export async function stopAIGenerationWorker() {
  workerStopping = true;
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = null;
  await Promise.allSettled([...activeTasks]);
}
