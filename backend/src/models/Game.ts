import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import type { GameSettingsData, GameStatus, SceneData, Visibility, GameItem } from '@bloxer/shared';

export interface IGame {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  description: string;
  creatorId: Types.ObjectId;
  creatorUsername: string;
  thumbnail: string;
  category: string;
  status: GameStatus;
  visibility: Visibility;
  maxPlayers: number;
  activePlayers: number;
  totalVisits: number;
  likes: Types.ObjectId[];
  favorites: Types.ObjectId[];
  ratingSum: number;
  ratingCount: number;
  averageRating: number;
  featured: boolean;
  featuredRank: number;
  trendScore: number;
  publishedAt?: Date;
  projectId?: Types.ObjectId;
  projectVersion: number;
  scene: SceneData;
  settings: GameSettingsData;
  items: GameItem[];
  tags: string[];
  ageRating: 'all' | '13+' | '18+';
  contentDeclarations: string[];
  allowPrivateServers: boolean;
  region: string;
  moderation: { status: 'clean' | 'flagged' | 'removed'; note?: string; reviewedBy?: Types.ObjectId; reviewedAt?: Date };
  reportCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<GameItem>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, maxlength: 60 },
    description: { type: String, default: '', maxlength: 200 },
    price: { type: Number, required: true, min: 1, max: 1_000_000 },
    type: { type: String, enum: ['pass', 'item', 'cosmetic', 'vip', 'access'], default: 'item' },
    image: String,
    active: { type: Boolean, default: true },
    grant: { type: String, default: '' },
  },
  { _id: false },
);

const gameSchema = new Schema<IGame>(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, index: true },
    description: { type: String, default: '', maxlength: 2000 },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    creatorUsername: { type: String, required: true, index: true },
    thumbnail: { type: String, default: '' },
    category: { type: String, required: true, index: true },
    status: { type: String, enum: ['draft', 'published', 'unpublished', 'removed'], default: 'draft', index: true },
    visibility: { type: String, enum: ['public', 'private', 'friends'], default: 'public', index: true },
    maxPlayers: { type: Number, default: 20, min: 1, max: 100 },
    activePlayers: { type: Number, default: 0, min: 0 },
    totalVisits: { type: Number, default: 0, min: 0 },
    likes: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    favorites: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    ratingSum: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    featured: { type: Boolean, default: false, index: true },
    featuredRank: { type: Number, default: 0 },
    trendScore: { type: Number, default: 0, index: true },
    publishedAt: { type: Date, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'GameProject' },
    projectVersion: { type: Number, default: 1 },
    scene: { type: Schema.Types.Mixed, required: true },
    settings: {
      thumbnail: String,
      category: String,
      maxPlayers: Number,
      visibility: String,
      ageRating: String,
      contentDeclarations: [String],
      allowPrivateServers: Boolean,
      region: String,
    },
    items: { type: [itemSchema], default: [] },
    tags: { type: [String], default: [] },
    ageRating: { type: String, enum: ['all', '13+', '18+'], default: 'all' },
    contentDeclarations: { type: [String], default: [] },
    allowPrivateServers: { type: Boolean, default: true },
    region: { type: String, default: 'auto' },
    moderation: {
      status: { type: String, enum: ['clean', 'flagged', 'removed'], default: 'clean', index: true },
      note: String,
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: Date,
    },
    reportCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

gameSchema.index({ status: 1, visibility: 1, category: 1, publishedAt: -1 });
gameSchema.index({ status: 1, activePlayers: -1 });
gameSchema.index({ status: 1, totalVisits: -1 });
gameSchema.index({ status: 1, averageRating: -1 });
gameSchema.index({ title: 'text', description: 'text', tags: 'text' });
gameSchema.index({ createdAt: -1 });

export type GameDocument = HydratedDocument<IGame>;
export const Game = model<IGame>('Game', gameSchema);

export interface ICategory {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  icon: string;
  color: string;
  order: number;
  active: boolean;
}
const categorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, unique: true },
    slug: { type: String, required: true, unique: true, index: true },
    description: { type: String, default: '' },
    icon: { type: String, default: 'Gamepad2' },
    color: { type: String, default: '#ffffff' },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const Category = model<ICategory>('Category', categorySchema);

export interface IReview {
  _id: Types.ObjectId;
  gameId: Types.ObjectId;
  userId: Types.ObjectId;
  rating: number;
  text: string;
  createdAt: Date;
}
const reviewSchema = new Schema<IReview>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true },
);
reviewSchema.index({ gameId: 1, userId: 1 }, { unique: true });
reviewSchema.index({ gameId: 1, createdAt: -1 });
export const Review = model<IReview>('Review', reviewSchema);
