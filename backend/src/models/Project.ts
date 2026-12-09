import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import type { GameSettingsData, ProjectAIMemory, SceneData } from '@bloxer/shared';
import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE } from '@bloxer/shared';

export interface IGameProject {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  title: string;
  description: string;
  thumbnail: string;
  sceneData: SceneData;
  settings: GameSettingsData;
  version: number;
  publishedGameId?: Types.ObjectId;
  lastSavedAt: Date;
  autosave: boolean;
  aiMemory?: ProjectAIMemory;
  lastAIGenerationId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IGameProject>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 2000 },
    thumbnail: { type: String, default: '' },
    sceneData: { type: Schema.Types.Mixed, default: () => structuredClone(INITIAL_SCENE) },
    settings: { type: Schema.Types.Mixed, default: () => structuredClone(DEFAULT_GAME_SETTINGS) },
    version: { type: Number, default: 1 },
    publishedGameId: { type: Schema.Types.ObjectId, ref: 'Game' },
    lastSavedAt: { type: Date, default: Date.now },
    autosave: { type: Boolean, default: true },
    // Optional Mixed data keeps older project documents readable without a migration.
    aiMemory: { type: Schema.Types.Mixed, default: undefined },
    lastAIGenerationId: { type: Schema.Types.ObjectId, ref: 'AIGeneration', default: undefined },
  },
  { timestamps: true },
);
projectSchema.index({ ownerId: 1, updatedAt: -1 });
export type ProjectDocument = HydratedDocument<IGameProject>;
export const GameProject = model<IGameProject>('GameProject', projectSchema);

export interface IGameVersion {
  _id: Types.ObjectId;
  projectId: Types.ObjectId;
  versionNumber: number;
  label: string;
  sceneSnapshot: SceneData;
  settingsSnapshot: GameSettingsData;
  createdBy: Types.ObjectId;
  createdAt: Date;
}
const versionSchema = new Schema<IGameVersion>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'GameProject', required: true, index: true },
    versionNumber: { type: Number, required: true },
    label: { type: String, default: '' },
    sceneSnapshot: { type: Schema.Types.Mixed, required: true },
    settingsSnapshot: { type: Schema.Types.Mixed, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
versionSchema.index({ projectId: 1, versionNumber: -1 }, { unique: true });
export const GameVersion = model<IGameVersion>('GameVersion', versionSchema);
