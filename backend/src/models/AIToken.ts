import { Schema, model, type Types } from 'mongoose';

export interface IAITokenWallet {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  freeBalance: number;
  purchasedBalance: number;
  promotionalBalance: number;
  initializedAt: Date;
  updatedAt: Date;
}
const walletSchema = new Schema<IAITokenWallet>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  freeBalance: { type: Number, default: 20, min: 0 },
  purchasedBalance: { type: Number, default: 0, min: 0 },
  promotionalBalance: { type: Number, default: 0, min: 0 },
  initializedAt: { type: Date, default: Date.now },
}, { timestamps: true });
export const AITokenWallet = model<IAITokenWallet>('AITokenWallet', walletSchema);

export type AITokenTransactionType = 'free_allocation' | 'purchase' | 'generation' | 'editing' | 'refund' | 'promotional_credit' | 'admin_adjustment';
export interface IAITokenTransaction {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  transactionType: AITokenTransactionType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  reference: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  metadata?: Record<string, unknown>;
  createdAt: Date;
}
const transactionSchema = new Schema<IAITokenTransaction>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  transactionType: { type: String, enum: ['free_allocation', 'purchase', 'generation', 'editing', 'refund', 'promotional_credit', 'admin_adjustment'], required: true },
  amount: { type: Number, required: true },
  balanceBefore: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  reference: { type: String, required: true, unique: true, index: true },
  status: { type: String, enum: ['pending', 'processing', 'completed', 'failed'], default: 'pending', index: true },
  metadata: { type: Schema.Types.Mixed },
}, { timestamps: { createdAt: true, updatedAt: false } });
transactionSchema.index({ userId: 1, createdAt: -1 });
export const AITokenTransaction = model<IAITokenTransaction>('AITokenTransaction', transactionSchema);

export interface IAITokenPackage {
  _id: Types.ObjectId;
  packageId: string;
  name: string;
  description: string;
  tokenQuantity: number;
  bonusTokens: number;
  priceNGN: number;
  active: boolean;
  displayOrder: number;
}
const packageSchema = new Schema<IAITokenPackage>({
  packageId: { type: String, required: true, unique: true },
  name: { type: String, required: true, maxlength: 50 },
  description: { type: String, default: '', maxlength: 200 },
  tokenQuantity: { type: Number, required: true, min: 1 },
  bonusTokens: { type: Number, default: 0, min: 0 },
  priceNGN: { type: Number, required: true, min: 1 },
  active: { type: Boolean, default: true },
  displayOrder: { type: Number, default: 0 },
});
export const AITokenPackage = model<IAITokenPackage>('AITokenPackage', packageSchema);

export interface IAITokenPricing {
  _id: Types.ObjectId;
  operationType: 'generate' | 'edit';
  tokenCost: number;
  enabled: boolean;
  updatedAt: Date;
}
const pricingSchema = new Schema<IAITokenPricing>({
  operationType: { type: String, enum: ['generate', 'edit'], required: true, unique: true },
  tokenCost: { type: Number, required: true, min: 0 },
  enabled: { type: Boolean, default: true },
}, { timestamps: true });
export const AITokenPricing = model<IAITokenPricing>('AITokenPricing', pricingSchema);

export interface IAITokenPayment {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  reference: string;
  packageId: string;
  amountNGN: number;
  amountKobo: number;
  tokenQuantity: number;
  status: 'initialized' | 'pending' | 'success' | 'failed';
  authorizationUrl?: string;
  failureReason?: string;
  verifiedAt?: Date;
  createdAt: Date;
}
const paymentSchema = new Schema<IAITokenPayment>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  reference: { type: String, required: true, unique: true, index: true },
  packageId: { type: String, required: true },
  amountNGN: { type: Number, required: true },
  amountKobo: { type: Number, required: true },
  tokenQuantity: { type: Number, required: true },
  status: { type: String, enum: ['initialized', 'pending', 'success', 'failed'], default: 'initialized', index: true },
  authorizationUrl: String,
  failureReason: String,
  verifiedAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false } });
paymentSchema.index({ userId: 1, createdAt: -1 });
export const AITokenPayment = model<IAITokenPayment>('AITokenPayment', paymentSchema);
