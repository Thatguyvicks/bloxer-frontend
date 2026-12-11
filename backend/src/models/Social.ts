import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import type { ReportStatus, WalletPackageDTO } from '@bloxer/shared';
import { DEFAULT_WALLET_PACKAGES, DEFAULT_COMMISSION_RATE, DEFAULT_CURRENCY_NAME } from '@bloxer/shared';

export interface INotification {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  type:
    | 'follower'
    | 'game_like'
    | 'game_comment'
    | 'publication'
    | 'earnings'
    | 'purchase'
    | 'friend_request'
    | 'friend_accept'
    | 'game_invite'
    | 'direct_message'
    | 'announcement'
    | 'moderation';
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: Date;
}
const notificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: [
        'follower',
        'game_like',
        'game_comment',
        'publication',
        'earnings',
        'purchase',
        'friend_request',
        'friend_accept',
        'game_invite',
        'direct_message',
        'announcement',
        'moderation',
      ],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, default: '' },
    link: String,
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, read: 1 });
export const Notification = model<INotification>('Notification', notificationSchema);

export interface IFriendship {
  _id: Types.ObjectId;
  requesterId: Types.ObjectId;
  recipientId: Types.ObjectId;
  pairKey: string;
  status: 'pending' | 'accepted' | 'declined' | 'removed';
  createdAt: Date;
  updatedAt: Date;
}
const friendshipSchema = new Schema<IFriendship>(
  {
    requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    pairKey: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['pending', 'accepted', 'declined', 'removed'], default: 'pending', index: true },
  },
  { timestamps: true },
);
export const Friendship = model<IFriendship>('Friendship', friendshipSchema);

export interface IDirectMessage {
  _id: Types.ObjectId;
  senderId: Types.ObjectId;
  recipientId: Types.ObjectId;
  body: string;
  readAt?: Date;
  createdAt: Date;
}
const directMessageSchema = new Schema<IDirectMessage>({
  senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, maxlength: 1000 },
  readAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });
directMessageSchema.index({ senderId: 1, recipientId: 1, createdAt: -1 });
directMessageSchema.index({ recipientId: 1, readAt: 1, createdAt: -1 });
export const DirectMessage = model<IDirectMessage>('DirectMessage', directMessageSchema);

export interface IReport {
  _id: Types.ObjectId;
  reporterId: Types.ObjectId;
  reportedUserId?: Types.ObjectId;
  gameId?: Types.ObjectId;
  reason: 'inappropriate' | 'copyright' | 'scam' | 'harassment' | 'broken' | 'other';
  description: string;
  status: ReportStatus;
  resolutionNote?: string;
  reviewedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const reportSchema = new Schema<IReport>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reportedUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', index: true },
    reason: {
      type: String,
      enum: ['inappropriate', 'copyright', 'scam', 'harassment', 'broken', 'other'],
      required: true,
    },
    description: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['open', 'reviewing', 'resolved', 'dismissed'], default: 'open', index: true },
    resolutionNote: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
reportSchema.index({ status: 1, createdAt: -1 });
export const Report = model<IReport>('Report', reportSchema);

export interface IAuditLog {
  _id: Types.ObjectId;
  actorId?: Types.ObjectId;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}
const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    action: { type: String, required: true, index: true },
    targetType: { type: String, required: true },
    targetId: String,
    metadata: { type: Schema.Types.Mixed },
    ip: String,
    userAgent: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ createdAt: -1 });
export const AuditLog = model<IAuditLog>('AuditLog', auditLogSchema);

export interface IPlatformSettings {
  _id: Types.ObjectId;
  key: string;
  currencyName: string;
  commissionRate: number;
  bloxNgnRate: number;
  packages: WalletPackageDTO[];
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maxPlayersDefault: number;
  serverCapacity: number;
  featuredGames: Types.ObjectId[];
  payoutMinNgn: number;
  earningHoldDays: number;
  updatedBy?: Types.ObjectId;
  updatedAt: Date;
}
const platformSettingsSchema = new Schema<IPlatformSettings>(
  {
    key: { type: String, default: 'platform', unique: true },
    currencyName: { type: String, default: DEFAULT_CURRENCY_NAME },
    commissionRate: { type: Number, default: DEFAULT_COMMISSION_RATE, min: 0, max: 0.9 },
    bloxNgnRate: { type: Number, default: 2, min: 0.01 },
    packages: { type: Schema.Types.Mixed, default: () => structuredClone(DEFAULT_WALLET_PACKAGES) },
    maintenanceMode: { type: Boolean, default: false },
    maintenanceMessage: { type: String, default: 'Bloxer is undergoing scheduled maintenance.' },
    maxPlayersDefault: { type: Number, default: 20, min: 1, max: 100 },
    serverCapacity: { type: Number, default: 100, min: 1 },
    featuredGames: [{ type: Schema.Types.ObjectId, ref: 'Game' }],
    payoutMinNgn: { type: Number, default: 5000 },
    earningHoldDays: { type: Number, default: 3, min: 0 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
export const PlatformSettings = model<IPlatformSettings>('PlatformSettings', platformSettingsSchema);

export async function getSettings() {
  return PlatformSettings.findOneAndUpdate(
    { key: 'platform' },
    { $setOnInsert: {} },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}
