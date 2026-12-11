import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import type { EarningStatus, PaymentStatus, PayoutStatus, TransactionStatus, TransactionType } from '@bloxer/shared';

export interface IWalletTransaction {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  type: TransactionType;
  amount: number;
  balanceAfter: number;
  reference: string;
  status: TransactionStatus;
  description: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const walletTransactionSchema = new Schema<IWalletTransaction>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['topup', 'purchase', 'creator_earning', 'payout', 'refund', 'adjustment'],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
    reference: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['pending', 'completed', 'failed', 'reversed'], default: 'completed', index: true },
    description: { type: String, default: '' },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
walletTransactionSchema.index({ userId: 1, createdAt: -1 });
walletTransactionSchema.index({ reference: 1, status: 1 });
export type WalletTransactionDocument = HydratedDocument<IWalletTransaction>;
export const WalletTransaction = model<IWalletTransaction>('WalletTransaction', walletTransactionSchema);

export interface IPayment {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  reference: string;
  provider: 'paystack';
  amount: number;
  amountKobo: number;
  currency: string;
  currencyAmount: number;
  packageId: string;
  status: PaymentStatus;
  accessCode?: string;
  authorizationUrl?: string;
  verifiedAt?: Date;
  providerData?: Record<string, unknown>;
  failureReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reference: { type: String, required: true, unique: true, index: true },
    provider: { type: String, enum: ['paystack'], default: 'paystack' },
    amount: { type: Number, required: true },
    amountKobo: { type: Number, required: true },
    currency: { type: String, default: 'NGN' },
    currencyAmount: { type: Number, required: true },
    packageId: { type: String, required: true },
    status: {
      type: String,
      enum: ['initialized', 'pending', 'success', 'failed', 'abandoned'],
      default: 'initialized',
      index: true,
    },
    accessCode: String,
    authorizationUrl: String,
    verifiedAt: Date,
    providerData: { type: Schema.Types.Mixed },
    failureReason: String,
  },
  { timestamps: true },
);
paymentSchema.index({ status: 1, createdAt: -1 });
export type PaymentDocument = HydratedDocument<IPayment>;
export const Payment = model<IPayment>('Payment', paymentSchema);

export interface IGamePurchase {
  _id: Types.ObjectId;
  buyerId: Types.ObjectId;
  creatorId: Types.ObjectId;
  gameId: Types.ObjectId;
  itemId: string;
  itemName: string;
  amount: number;
  ngnValue: number;
  transactionId: Types.ObjectId;
  createdAt: Date;
}
const gamePurchaseSchema = new Schema<IGamePurchase>(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    itemId: { type: String, required: true },
    itemName: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    ngnValue: { type: Number, required: true, min: 0 },
    transactionId: { type: Schema.Types.ObjectId, ref: 'WalletTransaction', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
gamePurchaseSchema.index({ gameId: 1, createdAt: -1 });
gamePurchaseSchema.index({ creatorId: 1, createdAt: -1 });
export const GamePurchase = model<IGamePurchase>('GamePurchase', gamePurchaseSchema);

export interface IMarketplaceListing {
  _id: Types.ObjectId;
  creatorId: Types.ObjectId;
  assetId: Types.ObjectId;
  title: string;
  description: string;
  slot: 'eyewear' | 'face' | 'back';
  priceBlox: number;
  status: 'pending' | 'active' | 'rejected' | 'suspended';
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  reviewNote?: string;
  sales: number;
  createdAt: Date;
  updatedAt: Date;
}
const marketplaceListingSchema = new Schema<IMarketplaceListing>({
  creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  assetId: { type: Schema.Types.ObjectId, ref: 'Asset', required: true, unique: true },
  title: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, default: '', maxlength: 300 },
  slot: { type: String, enum: ['eyewear', 'face', 'back'], required: true },
  priceBlox: { type: Number, required: true, min: 1, max: 100000 },
  status: { type: String, enum: ['pending', 'active', 'rejected', 'suspended'], default: 'pending', index: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reviewNote: { type: String, maxlength: 500 },
  sales: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
marketplaceListingSchema.index({ status: 1, createdAt: -1 });
marketplaceListingSchema.index({ creatorId: 1, createdAt: -1 });
export const MarketplaceListing = model<IMarketplaceListing>('MarketplaceListing', marketplaceListingSchema);

export interface IMarketplacePurchase {
  _id: Types.ObjectId;
  buyerId: Types.ObjectId;
  creatorId: Types.ObjectId;
  listingId: Types.ObjectId;
  itemName: string;
  amount: number;
  ngnValue: number;
  transactionId: Types.ObjectId;
  createdAt: Date;
}
const marketplacePurchaseSchema = new Schema<IMarketplacePurchase>({
  buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  listingId: { type: Schema.Types.ObjectId, ref: 'MarketplaceListing', required: true },
  itemName: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 },
  ngnValue: { type: Number, required: true, min: 0 },
  transactionId: { type: Schema.Types.ObjectId, ref: 'WalletTransaction', required: true, unique: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
marketplacePurchaseSchema.index({ creatorId: 1, createdAt: -1 });
marketplacePurchaseSchema.index({ buyerId: 1, listingId: 1 }, { unique: true });
export const MarketplacePurchase = model<IMarketplacePurchase>('MarketplacePurchase', marketplacePurchaseSchema);

export interface ICreatorEarning {
  _id: Types.ObjectId;
  creatorId: Types.ObjectId;
  gameId?: Types.ObjectId;
  sourceType: 'game_purchase' | 'marketplace_purchase';
  sourceTransaction: Types.ObjectId;
  purchaseId: Types.ObjectId;
  grossAmount: number;
  grossNgn: number;
  platformCommission: number;
  netAmount: number;
  status: EarningStatus;
  availableAt: Date;
  payoutId?: Types.ObjectId;
  createdAt: Date;
}
const creatorEarningSchema = new Schema<ICreatorEarning>(
  {
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', index: true },
    sourceType: { type: String, enum: ['game_purchase', 'marketplace_purchase'], default: 'game_purchase', index: true },
    sourceTransaction: { type: Schema.Types.ObjectId, ref: 'WalletTransaction', required: true },
    purchaseId: { type: Schema.Types.ObjectId, required: true, unique: true },
    grossAmount: { type: Number, required: true },
    grossNgn: { type: Number, required: true },
    platformCommission: { type: Number, required: true },
    netAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['pending', 'available', 'paid', 'reversed'], default: 'pending', index: true },
    availableAt: { type: Date, required: true, index: true },
    payoutId: { type: Schema.Types.ObjectId, ref: 'PayoutRequest' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
creatorEarningSchema.index({ creatorId: 1, status: 1 });
export const CreatorEarning = model<ICreatorEarning>('CreatorEarning', creatorEarningSchema);

export interface IPayoutRequest {
  _id: Types.ObjectId;
  creatorId: Types.ObjectId;
  amountNgn: number;
  status: PayoutStatus;
  method: 'paystack' | 'manual';
  payoutDetails: { bankName?: string; accountNumber?: string; accountName?: string; recipientCode?: string };
  transferReference?: string;
  adminNote?: string;
  reviewedBy?: Types.ObjectId;
  processedAt?: Date;
  createdAt: Date;
}
const payoutSchema = new Schema<IPayoutRequest>(
  {
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountNgn: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'paid', 'failed'],
      default: 'pending',
      index: true,
    },
    method: { type: String, enum: ['paystack', 'manual'], default: 'paystack' },
    payoutDetails: {
      bankName: String,
      accountNumber: String,
      accountName: String,
      recipientCode: String,
    },
    transferReference: String,
    adminNote: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    processedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const PayoutRequest = model<IPayoutRequest>('PayoutRequest', payoutSchema);
