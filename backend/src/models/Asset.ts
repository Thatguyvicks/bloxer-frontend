import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IAsset {
  _id: Types.ObjectId;
  name: string;
  category: string;
  assetType: 'model' | 'character' | 'environment' | 'material' | 'audio' | 'decal' | 'thumbnail' | 'other';
  storageUrl: string;
  thumbnail: string;
  fileSize: number;
  version: number;
  permissions: 'platform' | 'public' | 'private';
  ownerId?: Types.ObjectId;
  privateStorageKey?: string;
  mimeType: string;
  essential: boolean;
  tags: string[];
  checksum?: string;
  createdAt: Date;
  updatedAt: Date;
}

const assetSchema = new Schema<IAsset>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, index: true },
    assetType: {
      type: String,
      enum: ['model', 'character', 'environment', 'material', 'audio', 'decal', 'thumbnail', 'other'],
      default: 'model',
      index: true,
    },
    storageUrl: { type: String, required: true },
    thumbnail: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    version: { type: Number, default: 1 },
    permissions: { type: String, enum: ['platform', 'public', 'private'], default: 'platform', index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    privateStorageKey: { type: String, select: false },
    mimeType: { type: String, default: 'application/octet-stream' },
    essential: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
    checksum: String,
  },
  { timestamps: true },
);
assetSchema.index({ category: 1, assetType: 1 });
export type AssetDocument = HydratedDocument<IAsset>;
export const Asset = model<IAsset>('Asset', assetSchema);
