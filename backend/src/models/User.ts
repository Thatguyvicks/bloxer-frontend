import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import type { Role } from '@bloxer/shared';

export interface RefreshSession {
  sid: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  rotatedAt?: Date;
  userAgent?: string;
  ip?: string;
}

export interface GameInventoryEntry {
  gameId: Types.ObjectId;
  items: string[];
  coins: number;
  highScore: number;
}

export interface IUser {
  _id: Types.ObjectId;
  googleId: string;
  username: string;
  usernameLower: string;
  displayName: string;
  email: string;
  emailLower: string;
  avatar: string;
  bio: string;
  role: Role;
  walletBalance: number;
  followers: Types.ObjectId[];
  following: Types.ObjectId[];
  friends: Types.ObjectId[];
  blockedUsers: Types.ObjectId[];
  favorites: Types.ObjectId[];
  refreshSessions: RefreshSession[];
  badges: string[];
  onboarded: boolean;
  creatorSince?: Date;
  stats: { games: number; totalVisits: number; totalLikes: number };
  gameInventory: GameInventoryEntry[];
  status: 'active' | 'suspended' | 'banned';
  moderationReason?: string;
  lastLoginAt?: Date;
  lastSeenAt?: Date;
  notificationPrefs: { followers: boolean; gameUpdates: boolean; earnings: boolean; marketing: boolean };
  createdAt: Date;
  updatedAt: Date;
}

const refreshSessionSchema = new Schema<RefreshSession>(
  {
    sid: { type: String, required: true },
    tokenHash: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    rotatedAt: Date,
    userAgent: String,
    ip: String,
  },
  { _id: false },
);

const inventorySchema = new Schema<GameInventoryEntry>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true },
    items: { type: [String], default: [] },
    coins: { type: Number, default: 0, min: 0 },
    highScore: { type: Number, default: 0 },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    username: { type: String, required: true, trim: true, maxlength: 20 },
    usernameLower: { type: String, required: true, unique: true, index: true },
    displayName: { type: String, required: true, trim: true, maxlength: 40 },
    email: { type: String, required: true },
    emailLower: { type: String, required: true, unique: true, index: true },
    avatar: { type: String, default: '' },
    bio: { type: String, default: '', maxlength: 400 },
    role: { type: String, enum: ['player', 'creator', 'moderator', 'administrator'], default: 'player', index: true },
    walletBalance: { type: Number, default: 0, min: 0 },
    followers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    following: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    friends: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    blockedUsers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    favorites: [{ type: Schema.Types.ObjectId, ref: 'Game' }],
    refreshSessions: { type: [refreshSessionSchema], default: [] },
    badges: { type: [String], default: [] },
    onboarded: { type: Boolean, default: false },
    creatorSince: Date,
    stats: {
      games: { type: Number, default: 0 },
      totalVisits: { type: Number, default: 0 },
      totalLikes: { type: Number, default: 0 },
    },
    gameInventory: { type: [inventorySchema], default: [] },
    status: { type: String, enum: ['active', 'suspended', 'banned'], default: 'active', index: true },
    moderationReason: String,
    lastLoginAt: Date,
    lastSeenAt: Date,
    notificationPrefs: {
      followers: { type: Boolean, default: true },
      gameUpdates: { type: Boolean, default: true },
      earnings: { type: Boolean, default: true },
      marketing: { type: Boolean, default: false },
    },
  },
  { timestamps: true },
);

userSchema.index({ createdAt: -1 });
userSchema.index({ 'stats.totalVisits': -1 });

export type UserDocument = HydratedDocument<IUser>;
export const User = model<IUser>('User', userSchema);
