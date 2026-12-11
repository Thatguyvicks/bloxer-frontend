import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IPromoEvent {
  _id: Types.ObjectId;
  title: string;
  description: string;
  task: 'invite';
  goal: number;
  rewardBlox: number;
  active: boolean;
  startsAt: Date;
  endsAt?: Date;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const promoEventSchema = new Schema<IPromoEvent>({
  title: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, default: '', maxlength: 300 },
  task: { type: String, enum: ['invite'], default: 'invite' },
  goal: { type: Number, min: 1, max: 1000, required: true },
  rewardBlox: { type: Number, min: 1, max: 1000000, required: true },
  active: { type: Boolean, default: true, index: true },
  startsAt: { type: Date, default: Date.now },
  endsAt: Date,
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

export type PromoEventDocument = HydratedDocument<IPromoEvent>;
export const PromoEvent = model<IPromoEvent>('PromoEvent', promoEventSchema);

interface IPromoInvite {
  _id: Types.ObjectId;
  eventId: Types.ObjectId;
  userId: Types.ObjectId;
  code: string;
  referredUserIds: Types.ObjectId[];
  rewarded: boolean;
}

const promoInviteSchema = new Schema<IPromoInvite>({
  eventId: { type: Schema.Types.ObjectId, ref: 'PromoEvent', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  code: { type: String, required: true, unique: true, index: true },
  referredUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  rewarded: { type: Boolean, default: false },
}, { timestamps: true });
promoInviteSchema.index({ eventId: 1, userId: 1 }, { unique: true });
export const PromoInvite = model<IPromoInvite>('PromoInvite', promoInviteSchema);
