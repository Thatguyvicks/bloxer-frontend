import mongoose, { type ClientSession, type Types } from 'mongoose';
import { User } from '../models/User.js';
import { Game } from '../models/Game.js';
import {
  CreatorEarning,
  GamePurchase,
  MarketplaceListing,
  MarketplacePurchase,
  Payment,
  PayoutRequest,
  WalletTransaction,
} from '../models/Economy.js';
import { getSettings } from '../models/Social.js';
import { ApiError } from '../utils/http.js';
import { shortId } from '../utils/ids.js';
import { initializeTransaction, verifyTransaction, initiateTransfer } from '../payments/paystack.service.js';
import { createNotification } from './notifications.service.js';
import { getEnv, paystackConfigured } from '../config/env.js';

let txSupport: boolean | null = null;

export async function supportsTransactions(): Promise<boolean> {
  if (txSupport !== null) return txSupport;
  try {
    const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
    txSupport = Boolean(hello?.setName);
  } catch {
    txSupport = false;
  }
  return txSupport;
}

async function withTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
  if (await supportsTransactions()) {
    const session = await mongoose.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
  return fn(undefined);
}

interface LedgerInput {
  userId: string;
  amount: number;
  type: 'topup' | 'purchase' | 'creator_earning' | 'payout' | 'refund' | 'adjustment';
  reference: string;
  description: string;
  metadata?: Record<string, unknown>;
  session?: ClientSession;
}

async function applyLedger(input: LedgerInput): Promise<{ duplicate: boolean; balance: number; transactionId?: string }> {
  const existing = await WalletTransaction.findOne({ reference: input.reference }).session(input.session ?? null);
  if (existing && existing.status === 'completed') {
    return { duplicate: true, balance: existing.balanceAfter, transactionId: String(existing._id) };
  }

  let txDoc = existing;
  if (!txDoc) {
    try {
      const created = await WalletTransaction.create(
        [
          {
            userId: input.userId,
            type: input.type,
            amount: input.amount,
            balanceAfter: 0,
            reference: input.reference,
            status: 'pending',
            description: input.description,
            metadata: input.metadata,
          },
        ],
        { session: input.session },
      );
      txDoc = created[0];
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        txDoc = await WalletTransaction.findOne({ reference: input.reference }).session(input.session ?? null);
      } else {
        throw err;
      }
    }
  }
  if (!txDoc) throw new Error('Could not create ledger entry');
  if (txDoc.status === 'completed') {
    return { duplicate: true, balance: txDoc.balanceAfter, transactionId: String(txDoc._id) };
  }

  let updated;
  if (input.amount < 0) {
    const debit = Math.abs(input.amount);
    updated = await User.findOneAndUpdate(
      { _id: input.userId, walletBalance: { $gte: debit } },
      { $inc: { walletBalance: -debit } },
      { new: true, session: input.session },
    );
    if (!updated) {
      await WalletTransaction.updateOne(
        { _id: txDoc._id },
        { $set: { status: 'failed', description: `${input.description} (insufficient balance)` } },
        { session: input.session },
      );
      throw ApiError.badRequest('Insufficient Blox balance');
    }
  } else {
    updated = await User.findOneAndUpdate(
      { _id: input.userId },
      { $inc: { walletBalance: input.amount } },
      { new: true, session: input.session },
    );
    if (!updated) throw ApiError.notFound('User not found');
  }

  await WalletTransaction.updateOne(
    { _id: txDoc._id },
    { $set: { status: 'completed', balanceAfter: updated.walletBalance } },
    { session: input.session },
  );
  return { duplicate: false, balance: updated.walletBalance, transactionId: String(txDoc._id) };
}

export async function creditWallet(input: Omit<LedgerInput, 'amount'> & { amount: number }) {
  if (input.amount <= 0) throw ApiError.badRequest('Credit amount must be positive');
  return withTransaction((session) => applyLedger({ ...input, session: session ?? input.session }));
}

export async function debitWallet(input: Omit<LedgerInput, 'amount'> & { amount: number }) {
  if (input.amount <= 0) throw ApiError.badRequest('Debit amount must be positive');
  return withTransaction((session) =>
    applyLedger({ ...input, amount: -Math.abs(input.amount), session: session ?? input.session }),
  );
}

export async function getWalletOverview(userId: string) {
  const [user, settings, transactions, pendingPayments] = await Promise.all([
    User.findById(userId).select('walletBalance').lean(),
    getSettings(),
    WalletTransaction.find({ userId }).sort({ createdAt: -1 }).limit(50).lean(),
    Payment.find({ userId, status: { $in: ['initialized', 'pending'] } }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  return {
    balance: user?.walletBalance ?? 0,
    paymentsEnabled: paystackConfigured(),
    currencyName: settings?.currencyName ?? 'Blox',
    packages: settings?.packages ?? [],
    transactions: transactions.map((t) => ({
      id: String(t._id),
      type: t.type,
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      reference: t.reference,
      status: t.status,
      description: t.description,
      createdAt: t.createdAt,
    })),
    pendingPayments: pendingPayments.map((p) => ({
      reference: p.reference,
      amountNgn: p.amount,
      currencyAmount: p.currencyAmount,
      status: p.status,
      createdAt: p.createdAt,
    })),
  };
}

export async function initializeTopup(user: { id: string; email: string }, packageId: string) {
  if (!paystackConfigured()) {
    throw ApiError.unavailable(
      'Top-ups are not configured yet. Add PAYSTACK_SECRET_KEY to the backend environment to enable payments.',
    );
  }
  const settings = await getSettings();
  const pkg = settings?.packages.find((p) => p.id === packageId);
  if (!pkg) throw ApiError.badRequest('Unknown currency package');
  const reference = `blx_${Date.now()}_${shortId()}`;
  const payment = await Payment.create({
    userId: user.id,
    reference,
    amount: pkg.priceNgn,
    amountKobo: Math.round(pkg.priceNgn * 100),
    currency: 'NGN',
    currencyAmount: pkg.currencyAmount + (pkg.bonus ?? 0),
    packageId: pkg.id,
    status: 'initialized',
  });
  try {
    const data = await initializeTransaction({
      email: user.email,
      amountKobo: payment.amountKobo,
      reference,
      callbackUrl: `${getEnv().CLIENT_URL.replace(/\/$/, '')}/wallet?reference=${reference}`,
      metadata: { userId: user.id, packageId: pkg.id, currencyAmount: payment.currencyAmount },
    });
    payment.accessCode = data.access_code;
    payment.authorizationUrl = data.authorization_url;
    payment.status = 'pending';
    await payment.save();
    return {
      reference,
      accessCode: data.access_code,
      authorizationUrl: data.authorization_url,
      amountNgn: pkg.priceNgn,
      currencyAmount: payment.currencyAmount,
    };
  } catch (err) {
    payment.status = 'failed';
    payment.failureReason = (err as Error).message;
    await payment.save();
    throw err;
  }
}

/**
 * Verifies with Paystack's server API (never trusts the client) and credits the
 * ledger exactly once. Used by both the client verify endpoint and webhook.
 */
export async function verifyTopup(reference: string) {
  if (!paystackConfigured()) {
    throw ApiError.unavailable('Payments are not configured on this server');
  }
  const payment = await Payment.findOne({ reference });
  if (!payment) throw ApiError.notFound('Payment reference not found');
  if (payment.status === 'success') {
    const user = await User.findById(payment.userId).select('walletBalance').lean();
    return { status: 'success', duplicate: true, balance: user?.walletBalance ?? 0 };
  }
  if (payment.status === 'failed') throw ApiError.badRequest('This payment failed');

  const verification = await verifyTransaction(reference);
  if (verification.status !== 'success') {
    payment.status = verification.status === 'abandoned' ? 'abandoned' : 'pending';
    await payment.save();
    throw ApiError.badRequest('Payment has not been completed');
  }
  if (verification.amount !== payment.amountKobo) {
    payment.status = 'failed';
    payment.failureReason = 'Amount mismatch during verification';
    await payment.save();
    throw ApiError.badRequest('Payment amount mismatch');
  }
  if ((verification.currency || 'NGN').toUpperCase() !== 'NGN') {
    payment.status = 'failed';
    payment.failureReason = 'Unexpected currency';
    await payment.save();
    throw ApiError.badRequest('Unexpected payment currency');
  }

  const credit = await creditWallet({
    userId: String(payment.userId),
    amount: payment.currencyAmount,
    type: 'topup',
    reference: `paystack:${reference}`,
    description: `Purchased ${payment.currencyAmount} Blox`,
    metadata: { paymentId: String(payment._id), packageId: payment.packageId },
  });

  payment.status = 'success';
  payment.verifiedAt = new Date();
  payment.providerData = verification as unknown as Record<string, unknown>;
  await payment.save();

  await createNotification({
    userId: String(payment.userId),
    type: 'purchase',
    title: 'Wallet topped up',
    message: `${payment.currencyAmount} Blox was added to your wallet.`,
    link: '/wallet',
  }).catch(() => undefined);

  return { status: 'success', duplicate: credit.duplicate, balance: credit.balance };
}

export async function purchaseGameItem(input: {
  userId: string;
  gameId: string;
  itemId: string;
}) {
  const [game, user, settings] = await Promise.all([
    Game.findOne({ _id: input.gameId, status: 'published' }),
    User.findById(input.userId),
    getSettings(),
  ]);
  if (!game) throw ApiError.notFound('Game not found');
  if (!user) throw ApiError.notFound('User not found');
  if (String(game.creatorId) === input.userId) throw ApiError.forbidden('You cannot buy your own item');
  const item = game.items.find((i) => i.id === input.itemId && i.active);
  if (!item) throw ApiError.notFound('Item is not available');
  const inventory = user.gameInventory.find((entry) => String(entry.gameId) === input.gameId);
  if (inventory?.items.includes(item.grant || item.id) && item.type !== 'item') {
    throw ApiError.conflict('You already own this item');
  }

  const settingsDoc = settings!;
  const ngnValue = Math.round(item.price * settingsDoc.bloxNgnRate * 100) / 100;
  const commission = Math.round(ngnValue * settingsDoc.commissionRate * 100) / 100;
  const netAmount = Math.round((ngnValue - commission) * 100) / 100;
  const reference = `buy_${Date.now()}_${shortId()}`;
  const availableAt = new Date(Date.now() + settingsDoc.earningHoldDays * 24 * 60 * 60 * 1000);

  const result = await withTransaction(async (session) => {
    const debit = await applyLedger({
      userId: input.userId,
      amount: -item.price,
      type: 'purchase',
      reference,
      description: `Purchased ${item.name} in ${game.title}`,
      metadata: { gameId: input.gameId, itemId: item.id },
      session,
    } as LedgerInput);

    const purchase = await GamePurchase.create(
      [
        {
          buyerId: user._id,
          creatorId: game.creatorId,
          gameId: game._id,
          itemId: item.id,
          itemName: item.name,
          amount: item.price,
          ngnValue,
          transactionId: new mongoose.Types.ObjectId(debit.transactionId),
        },
      ],
      { session },
    );

    await CreatorEarning.create(
      [
        {
          creatorId: game.creatorId,
          gameId: game._id,
          sourceTransaction: new mongoose.Types.ObjectId(debit.transactionId),
          purchaseId: purchase[0]._id,
          grossAmount: item.price,
          grossNgn: ngnValue,
          platformCommission: commission,
          netAmount,
          status: 'pending',
          availableAt,
        },
      ],
      { session },
    );

    const grant = item.grant || item.id;
    const hasEntry = user.gameInventory.some((e) => String(e.gameId) === input.gameId);
    if (hasEntry) {
      await User.updateOne(
        { _id: user._id, 'gameInventory.gameId': game._id },
        { $addToSet: { 'gameInventory.$.items': grant } },
        { session },
      );
    } else {
      await User.updateOne(
        { _id: user._id },
        { $push: { gameInventory: { gameId: game._id, items: [grant], coins: 0, highScore: 0 } } },
        { session },
      );
    }
    return { balance: debit.balance, purchaseId: String(purchase[0]._id) };
  });

  await Promise.all([
    createNotification({
      userId: input.userId,
      type: 'purchase',
      title: 'Purchase complete',
      message: `${item.name} is now available in ${game.title}.`,
      link: `/game/${game.slug}`,
    }),
    createNotification({
      userId: String(game.creatorId),
      type: 'earnings',
      title: 'New sale',
      message: `${user.username} bought ${item.name}. You earned ₦${netAmount.toLocaleString()}.`,
      link: '/creator',
    }),
  ]).catch(() => undefined);

  return { ...result, item, ngnValue, netAmount };
}

export async function purchaseMarketplaceItem(input: { userId: string; listingId: string }) {
  const [listing, buyer, settings] = await Promise.all([
    MarketplaceListing.findOne({ _id: input.listingId, status: 'active' }),
    User.findById(input.userId),
    getSettings(),
  ]);
  if (!listing) throw ApiError.notFound('Cosmetic is not available');
  if (!buyer) throw ApiError.notFound('User not found');
  if (String(listing.creatorId) === input.userId) throw ApiError.forbidden('You cannot buy your own cosmetic');
  if (buyer.ownedCosmetics.some((id) => String(id) === String(listing._id))) throw ApiError.conflict('You already own this cosmetic');
  if (!settings) throw ApiError.unavailable('Platform settings unavailable');
  const ngnValue = Math.round(listing.priceBlox * settings.bloxNgnRate * 100) / 100;
  const commission = Math.round(ngnValue * settings.commissionRate * 100) / 100;
  const netAmount = Math.round((ngnValue - commission) * 100) / 100;
  const reference = `market_${Date.now()}_${shortId()}`;
  const availableAt = new Date(Date.now() + settings.earningHoldDays * 86400000);
  const result = await withTransaction(async (session) => {
    const debit = await applyLedger({ userId: input.userId, amount: -listing.priceBlox, type: 'purchase', reference,
      description: `Purchased ${listing.title}`, metadata: { listingId: String(listing._id) }, session });
    const [purchase] = await MarketplacePurchase.create([{
      buyerId: buyer._id, creatorId: listing.creatorId, listingId: listing._id, itemName: listing.title,
      amount: listing.priceBlox, ngnValue, transactionId: new mongoose.Types.ObjectId(debit.transactionId),
    }], { session });
    await CreatorEarning.create([{
      creatorId: listing.creatorId, sourceType: 'marketplace_purchase', sourceTransaction: new mongoose.Types.ObjectId(debit.transactionId),
      purchaseId: purchase._id, grossAmount: listing.priceBlox, grossNgn: ngnValue, platformCommission: commission,
      netAmount, status: 'pending', availableAt,
    }], { session });
    await User.updateOne({ _id: buyer._id, ownedCosmetics: { $ne: listing._id } }, { $addToSet: { ownedCosmetics: listing._id } }, { session });
    await MarketplaceListing.updateOne({ _id: listing._id, status: 'active' }, { $inc: { sales: 1 } }, { session });
    return { balance: debit.balance, purchaseId: String(purchase._id) };
  });
  await Promise.all([
    createNotification({ userId: input.userId, type: 'purchase', title: 'Cosmetic purchased', message: `${listing.title} was added to your avatar inventory.`, link: '/avatar' }),
    createNotification({ userId: String(listing.creatorId), type: 'earnings', title: 'New marketplace sale', message: `${buyer.username} bought ${listing.title}. You earned ₦${netAmount.toLocaleString()}.`, link: '/creator' }),
  ]).catch(() => undefined);
  return { ...result, listing, ngnValue, netAmount };
}

export async function getCreatorEarnings(creatorId: string) {
  const [settings, earnings, purchases, marketplacePurchases, payouts] = await Promise.all([
    getSettings(),
    CreatorEarning.find({ creatorId }).sort({ createdAt: -1 }).limit(100).lean(),
    GamePurchase.find({ creatorId }).sort({ createdAt: -1 }).limit(20).populate('gameId', 'title slug').lean(),
    MarketplacePurchase.find({ creatorId }).sort({ createdAt: -1 }).limit(20).populate('listingId', 'title').lean(),
    PayoutRequest.find({ creatorId }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const sum = (status: string) =>
    earnings.filter((e) => e.status === status).reduce((acc, e) => acc + e.netAmount, 0);
  const pendingPayoutNgn = payouts.filter((p) => p.status === 'pending' || p.status === 'approved').reduce((a, p) => a + p.amountNgn, 0);
  return {
    currencyName: settings?.currencyName ?? 'Blox',
    commissionRate: settings?.commissionRate ?? 0.3,
    bloxNgnRate: settings?.bloxNgnRate ?? 2,
    payoutMinNgn: settings?.payoutMinNgn ?? 5000,
    totals: {
      grossNgn: Math.round(earnings.reduce((a, e) => a + e.grossNgn, 0) * 100) / 100,
      pendingNgn: Math.round(sum('pending') * 100) / 100,
      availableNgn: Math.max(0, Math.round((sum('available') - pendingPayoutNgn) * 100) / 100),
      paidNgn: Math.round(sum('paid') * 100) / 100,
      sales: earnings.length,
    },
    earnings: earnings.map((e) => ({
      id: String(e._id),
      gameId: e.gameId ? String(e.gameId) : null,
      sourceType: e.sourceType,
      grossAmount: e.grossAmount,
      grossNgn: e.grossNgn,
      platformCommission: e.platformCommission,
      netAmount: e.netAmount,
      status: e.status,
      createdAt: e.createdAt,
    })),
    purchases: [
      ...purchases.map((p) => ({
      id: String(p._id),
      itemName: p.itemName,
      amount: p.amount,
      ngnValue: p.ngnValue,
      game: p.gameId,
      createdAt: p.createdAt,
      sourceType: 'game_purchase',
      })),
      ...marketplacePurchases.map((p) => ({
        id: String(p._id), itemName: p.itemName, amount: p.amount, ngnValue: p.ngnValue, game: null,
        listing: p.listingId, sourceType: 'marketplace_purchase', createdAt: p.createdAt,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 20),
    payouts: payouts.map((p) => ({
      id: String(p._id),
      amountNgn: p.amountNgn,
      status: p.status,
      method: p.method,
      createdAt: p.createdAt,
    })),
  };
}

export async function requestPayout(input: {
  creatorId: string;
  amountNgn: number;
  method: 'paystack' | 'manual';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
}) {
  const settings = await getSettings();
  if (!settings) throw ApiError.unavailable('Platform settings unavailable');
  if (!Number.isInteger(input.amountNgn) || input.amountNgn < settings.payoutMinNgn) {
    throw ApiError.badRequest(`Minimum payout is ₦${settings.payoutMinNgn.toLocaleString()}`);
  }
  if (input.method === 'paystack' && (!input.bankName || !input.accountNumber || !input.accountName)) {
    throw ApiError.badRequest('Bank name, account number and account name are required for Paystack payouts');
  }
  const available = await CreatorEarning.aggregate([
    { $match: { creatorId: new mongoose.Types.ObjectId(input.creatorId), status: 'available' } },
    { $group: { _id: null, total: { $sum: '$netAmount' } } },
  ]);
  const pending = await PayoutRequest.aggregate([
    {
      $match: {
        creatorId: new mongoose.Types.ObjectId(input.creatorId),
        status: { $in: ['pending', 'approved'] },
      },
    },
    { $group: { _id: null, total: { $sum: '$amountNgn' } } },
  ]);
  const availableNgn = (available[0]?.total ?? 0) - (pending[0]?.total ?? 0);
  if (input.amountNgn > availableNgn) {
    throw ApiError.badRequest(`Only ₦${availableNgn.toFixed(2)} is available for payout`);
  }
  const payout = await PayoutRequest.create({
    creatorId: input.creatorId,
    amountNgn: input.amountNgn,
    method: input.method,
    status: 'pending',
    payoutDetails: {
      bankName: input.bankName,
      accountNumber: input.accountNumber,
      accountName: input.accountName,
    },
  });
  return payout;
}

export async function approvePayout(payoutId: string, adminId: string, note?: string) {
  const payout = await PayoutRequest.findById(payoutId);
  if (!payout) throw ApiError.notFound('Payout request not found');
  if (payout.status !== 'pending') throw ApiError.conflict('This payout has already been processed');
  const errors: string[] = [];

  let status: 'approved' | 'paid' = 'approved';
  let transferReference: string | undefined;
  if (payout.method === 'paystack' && paystackConfigured() && payout.payoutDetails.accountNumber) {
    try {
      const { createTransferRecipient } = await import('../payments/paystack.service.js');
      const banks = await (await import('../payments/paystack.service.js')).listBanks();
      const bank = banks.find(
        (b) => b.name.toLowerCase() === (payout.payoutDetails.bankName ?? '').toLowerCase(),
      );
      if (!bank) throw new Error('Bank code not found for the supplied bank name');
      const recipient = await createTransferRecipient({
        name: payout.payoutDetails.accountName ?? 'Bloxer Creator',
        accountNumber: payout.payoutDetails.accountNumber,
        bankCode: bank.code,
      });
      payout.payoutDetails.recipientCode = recipient.recipient_code;
      const transfer = await initiateTransfer({
        amountNgn: payout.amountNgn,
        recipientCode: recipient.recipient_code,
        reference: `payout_${payout._id}_${Date.now()}`,
        reason: 'Bloxer creator payout',
      });
      transferReference = transfer.transfer_code;
      status = transfer.status === 'success' || transfer.status === 'pending' ? 'paid' : 'approved';
    } catch (err) {
      errors.push((err as Error).message);
    }
  } else if (payout.method === 'paystack') {
    errors.push('Paystack is not configured; payout approved for manual processing');
  }

  payout.status = status;
  payout.reviewedBy = new mongoose.Types.ObjectId(adminId);
  payout.adminNote = [note, ...errors].filter(Boolean).join(' | ');
  payout.processedAt = new Date();
  payout.transferReference = transferReference;
  await payout.save();

  if (status === 'paid') {
    await CreatorEarning.updateMany({ creatorId: payout.creatorId, status: 'available' }, { $set: { status: 'paid', payoutId: payout._id } });
  }
  await createNotification({
    userId: String(payout.creatorId),
    type: 'earnings',
    title: status === 'paid' ? 'Payout sent' : 'Payout approved',
    message:
      status === 'paid'
        ? `₦${payout.amountNgn.toLocaleString()} is on its way to your bank account.`
        : `Your payout of ₦${payout.amountNgn.toLocaleString()} was approved${errors.length ? ' for manual processing' : ''}.`,
    link: '/creator',
  }).catch(() => undefined);
  return { payout, errors };
}

export async function rejectPayout(payoutId: string, adminId: string, note: string) {
  const payout = await PayoutRequest.findById(payoutId);
  if (!payout) throw ApiError.notFound('Payout request not found');
  if (payout.status !== 'pending') throw ApiError.conflict('This payout has already been processed');
  payout.status = 'rejected';
  payout.reviewedBy = new mongoose.Types.ObjectId(adminId);
  payout.adminNote = note;
  payout.processedAt = new Date();
  await payout.save();
  await createNotification({
    userId: String(payout.creatorId),
    type: 'earnings',
    title: 'Payout request rejected',
    message: note || 'Contact support for more information.',
    link: '/creator',
  }).catch(() => undefined);
  return payout;
}

export async function releaseMatureEarnings(): Promise<number> {
  const result = await CreatorEarning.updateMany(
    { status: 'pending', availableAt: { $lte: new Date() } },
    { $set: { status: 'available' } },
  );
  return result.modifiedCount;
}

export async function getAdminPaymentOverview() {
  const [payments, payouts, revenue] = await Promise.all([
    Payment.find().sort({ createdAt: -1 }).limit(100).populate('userId', 'username email').lean(),
    PayoutRequest.find().sort({ createdAt: -1 }).limit(100).populate('creatorId', 'username email').lean(),
    CreatorEarning.aggregate([{ $group: { _id: null, gross: { $sum: '$grossNgn' }, commission: { $sum: '$platformCommission' } } }]),
  ]);
  return {
    payments: payments.map((p) => ({
      id: String(p._id),
      reference: p.reference,
      user: p.userId,
      amountNgn: p.amount,
      currencyAmount: p.currencyAmount,
      status: p.status,
      provider: p.provider,
      verifiedAt: p.verifiedAt,
      createdAt: p.createdAt,
    })),
    payouts: payouts.map((p) => ({
      id: String(p._id),
      creator: p.creatorId,
      amountNgn: p.amountNgn,
      status: p.status,
      method: p.method,
      details: p.payoutDetails,
      createdAt: p.createdAt,
    })),
    totals: { grossNgn: revenue[0]?.gross ?? 0, commissionNgn: revenue[0]?.commission ?? 0 },
  };
}

export type { Types };
