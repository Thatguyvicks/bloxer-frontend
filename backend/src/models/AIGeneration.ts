import { Schema, model, type Types } from 'mongoose';

export interface IAIGeneration {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  operationType: 'generate' | 'edit';
  clientRequestId?: string;
  tokenReference?: string;
  expectedVersion?: number;
  progressStage?: 'queued' | 'preparing' | 'generating' | 'validating' | 'saving' | 'complete' | 'failed';
  progressMessage?: string;
  progressPercent?: number;
  attempts?: number;
  leaseOwner?: string;
  leaseUntil?: Date;
  nextAttemptAt?: Date;
  startedAt?: Date;
  finishedAt?: Date;
  output?: {
    title: string;
    description: string;
    sceneData: unknown;
    settings: unknown;
    assistantMessage: string;
    developmentPlan: string[];
    usage: { promptTokens?: number; outputTokens?: number; totalTokens?: number };
  };
  prompt: string;
  assistantMessage?: string;
  developmentPlan?: string[];
  tokenCost: number;
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  geminiUsage: { promptTokens?: number; outputTokens?: number; totalTokens?: number };
  durationMs: number;
  model: string;
  errorCode?: string;
  createdAt: Date;
}

const aiGenerationSchema = new Schema<IAIGeneration>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  projectId: { type: Schema.Types.ObjectId, ref: 'GameProject', required: true, index: true },
  operationType: { type: String, enum: ['generate', 'edit'], required: true },
  clientRequestId: { type: String, maxlength: 100 },
  tokenReference: String,
  expectedVersion: Number,
  progressStage: { type: String, enum: ['queued', 'preparing', 'generating', 'validating', 'saving', 'complete', 'failed'] },
  progressMessage: { type: String, maxlength: 300 },
  progressPercent: { type: Number, min: 0, max: 100 },
  attempts: { type: Number, default: 0 },
  leaseOwner: String,
  leaseUntil: Date,
  nextAttemptAt: Date,
  startedAt: Date,
  finishedAt: Date,
  output: { type: Schema.Types.Mixed, select: false },
  prompt: { type: String, required: true, maxlength: 3000 },
  assistantMessage: { type: String, maxlength: 1200 },
  developmentPlan: { type: [String], default: undefined },
  tokenCost: { type: Number, required: true, default: 0 },
  status: { type: String, enum: ['queued', 'processing', 'succeeded', 'failed'], required: true },
  geminiUsage: { type: Schema.Types.Mixed, default: {} },
  durationMs: { type: Number, required: true },
  model: { type: String, required: true },
  errorCode: String,
}, { timestamps: { createdAt: true, updatedAt: false } });
aiGenerationSchema.index({ userId: 1, createdAt: -1 });
aiGenerationSchema.index({ projectId: 1, createdAt: -1 });
aiGenerationSchema.index({ userId: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } });
aiGenerationSchema.index({ status: 1, createdAt: 1, leaseUntil: 1 });
aiGenerationSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });
export const AIGeneration = model<IAIGeneration>('AIGeneration', aiGenerationSchema);
