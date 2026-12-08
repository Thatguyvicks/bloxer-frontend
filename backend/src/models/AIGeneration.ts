import { Schema, model, type Types } from 'mongoose';

export interface IAIGeneration {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  operationType: 'generate' | 'edit';
  prompt: string;
  assistantMessage?: string;
  tokenCost: number;
  status: 'succeeded' | 'failed';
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
  prompt: { type: String, required: true, maxlength: 3000 },
  assistantMessage: { type: String, maxlength: 1200 },
  tokenCost: { type: Number, required: true, default: 0 },
  status: { type: String, enum: ['succeeded', 'failed'], required: true },
  geminiUsage: { type: Schema.Types.Mixed, default: {} },
  durationMs: { type: Number, required: true },
  model: { type: String, required: true },
  errorCode: String,
}, { timestamps: { createdAt: true, updatedAt: false } });
aiGenerationSchema.index({ userId: 1, createdAt: -1 });
aiGenerationSchema.index({ projectId: 1, createdAt: -1 });
export const AIGeneration = model<IAIGeneration>('AIGeneration', aiGenerationSchema);
