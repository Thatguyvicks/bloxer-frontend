import { AITokenPackage, AITokenPayment, AITokenPricing, AITokenTransaction, AITokenWallet } from '../models/AIToken.js';
import { getEnv, paystackConfigured } from '../config/env.js';
import { initializeTransaction, verifyTransaction } from '../payments/paystack.service.js';
import { ApiError } from '../utils/http.js';
import { shortId } from '../utils/ids.js';

const DEFAULT_PRICING = [
  { operationType: 'generate' as const, tokenCost: 30 },
  { operationType: 'edit' as const, tokenCost: 10 },
];
const DEFAULT_PACKAGES = [
  { packageId: 'ai-starter', name: 'Starter', description: 'For your first AI creations', tokenQuantity: 100, bonusTokens: 0, priceNGN: 1500, active: true, displayOrder: 1 },
  { packageId: 'ai-creator', name: 'Creator', description: 'A bundle for regular building', tokenQuantity: 300, bonusTokens: 25, priceNGN: 4000, active: true, displayOrder: 2 },
  { packageId: 'ai-pro', name: 'Pro Creator', description: 'More room to experiment', tokenQuantity: 750, bonusTokens: 100, priceNGN: 9000, active: true, displayOrder: 3 },
  { packageId: 'ai-ultimate', name: 'Ultimate', description: 'For ambitious projects', tokenQuantity: 2000, bonusTokens: 400, priceNGN: 20000, active: true, displayOrder: 4 },
];

async function ensureWallet(userId: string) {
  let wallet = await AITokenWallet.findOne({ userId });
  if (wallet) return wallet;
  try {
    wallet = await AITokenWallet.create({ userId, freeBalance: 50, purchasedBalance: 0, promotionalBalance: 0 });
    await AITokenTransaction.create({
      userId, transactionType: 'free_allocation', amount: 50, balanceBefore: 0, balanceAfter: 50,
      reference: `ai-free:${userId}`, status: 'completed', metadata: { reason: 'initial allocation' },
    });
    return wallet;
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const existing = await AITokenWallet.findOne({ userId });
    if (!existing) throw ApiError.notFound('Could not create AI token wallet.');
    return existing;
  }
}

export async function ensureAIEconomyConfig() {
  await Promise.all([
    ...DEFAULT_PRICING.map((entry) => AITokenPricing.updateOne({ operationType: entry.operationType }, { $setOnInsert: { ...entry, enabled: true } }, { upsert: true })),
    ...DEFAULT_PACKAGES.map((entry) => AITokenPackage.updateOne({ packageId: entry.packageId }, { $setOnInsert: entry }, { upsert: true })),
  ]);
}

export async function getAITokenOverview(userId: string) {
  await ensureAIEconomyConfig();
  const [wallet, pricing, packages, transactions] = await Promise.all([
    ensureWallet(userId),
    AITokenPricing.find({ enabled: true }).sort({ operationType: 1 }).lean(),
    AITokenPackage.find({ active: true }).sort({ displayOrder: 1 }).lean(),
    AITokenTransaction.find({ userId, status: 'completed' }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);
  return {
    balances: { free: wallet.freeBalance, purchased: wallet.purchasedBalance, promotional: wallet.promotionalBalance,
      total: wallet.freeBalance + wallet.purchasedBalance + wallet.promotionalBalance },
    pricing: Object.fromEntries(pricing.map((price) => [price.operationType, price.tokenCost])),
    packages: packages.map(({ packageId, name, description, tokenQuantity, bonusTokens, priceNGN }) => ({ packageId, name, description, tokenQuantity, bonusTokens, priceNGN })),
    paymentsEnabled: paystackConfigured(),
    transactions: transactions.map(({ _id, transactionType, amount, balanceBefore, balanceAfter, reference, metadata, createdAt }) => ({
      id: String(_id), type: transactionType, amount, balanceBefore, balanceAfter, reference, metadata, createdAt,
    })),
  };
}

export async function reserveAITokens(input: { userId: string; amount: number; reference: string; type: 'generation' | 'editing'; metadata?: Record<string, unknown> }) {
  if (!Number.isInteger(input.amount) || input.amount < 0) throw ApiError.badRequest('Invalid AI token cost');
  const wallet = await ensureWallet(input.userId);
  const before = wallet.freeBalance + wallet.purchasedBalance + wallet.promotionalBalance;
  let transaction;
  try {
    [transaction] = await AITokenTransaction.create([{
      userId: input.userId, transactionType: input.type, amount: -input.amount, balanceBefore: before, balanceAfter: before,
      reference: input.reference, status: 'pending', metadata: input.metadata,
    }]);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw ApiError.conflict('This AI operation was already processed.');
    throw error;
  }
  if (input.amount === 0) {
    transaction.status = 'completed';
    await transaction.save();
    return { balance: before, transactionId: String(transaction._id) };
  }
  const updated = await AITokenWallet.findOneAndUpdate(
    { userId: input.userId, $expr: { $gte: [{ $add: ['$freeBalance', '$promotionalBalance', '$purchasedBalance'] }, input.amount] } },
    [{ $set: {
      freeBalance: { $subtract: ['$freeBalance', { $min: ['$freeBalance', input.amount] }] },
      promotionalBalance: { $subtract: ['$promotionalBalance', { $min: ['$promotionalBalance', { $max: [0, { $subtract: [input.amount, '$freeBalance'] }] }] }] },
      purchasedBalance: { $subtract: ['$purchasedBalance', { $max: [0, { $subtract: [input.amount, { $add: ['$freeBalance', '$promotionalBalance'] }] }] }] },
    } }],
    { new: true },
  );
  if (!updated) {
    await AITokenTransaction.updateOne({ _id: transaction._id }, { $set: { status: 'failed', metadata: { ...input.metadata, failure: 'insufficient balance' } } });
    const available = await getAITokenOverview(input.userId);
    throw ApiError.badRequest(`Not enough Bloxer AI Tokens. ${available.balances.total} available; ${input.amount} required.`);
  }
  const after = updated.freeBalance + updated.promotionalBalance + updated.purchasedBalance;
  await AITokenTransaction.updateOne({ _id: transaction._id }, { $set: { status: 'completed', balanceAfter: after } });
  return { balance: after, transactionId: String(transaction._id) };
}

export async function refundAITokens(input: { userId: string; amount: number; reference: string; metadata?: Record<string, unknown> }) {
  const original = await AITokenTransaction.findOne({ reference: input.reference, userId: input.userId, status: 'completed' });
  if (!original || original.amount >= 0) return false;
  const refundReference = `refund:${input.reference}`;
  try {
    await AITokenTransaction.create({ userId: input.userId, transactionType: 'refund', amount: input.amount,
      balanceBefore: 0, balanceAfter: 0, reference: refundReference, status: 'pending', metadata: input.metadata });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
  const wallet = await ensureWallet(input.userId);
  const before = wallet.freeBalance + wallet.purchasedBalance + wallet.promotionalBalance;
  const updated = await AITokenWallet.findOneAndUpdate({ userId: input.userId }, { $inc: { freeBalance: input.amount } }, { new: true });
  if (!updated) throw ApiError.notFound('AI token wallet not found');
  const after = updated.freeBalance + updated.purchasedBalance + updated.promotionalBalance;
  await AITokenTransaction.updateOne({ reference: refundReference }, { $set: { balanceBefore: before, balanceAfter: after, status: 'completed' } });
  return true;
}

export async function initializeAITokenPurchase(input: { userId: string; email: string; packageId: string; returnTo?: string }) {
  if (!paystackConfigured()) throw ApiError.unavailable('Paystack is not configured for token purchases.');
  await ensureAIEconomyConfig();
  const pkg = await AITokenPackage.findOne({ packageId: input.packageId, active: true }).lean();
  if (!pkg) throw ApiError.badRequest('Unknown or inactive AI token package.');
  const returnTo = input.returnTo && /^\/studio\/[a-f0-9]{24}(?:\?ai=1)?$/i.test(input.returnTo) ? input.returnTo : '/wallet/ai';
  const reference = `ait_${Date.now()}_${shortId()}`;
  const payment = await AITokenPayment.create({
    userId: input.userId, reference, packageId: pkg.packageId, amountNGN: pkg.priceNGN,
    amountKobo: Math.round(pkg.priceNGN * 100), tokenQuantity: pkg.tokenQuantity + pkg.bonusTokens, status: 'initialized',
  });
  try {
    const result = await initializeTransaction({ email: input.email, amountKobo: payment.amountKobo, reference,
      callbackUrl: `${getEnv().CLIENT_URL.replace(/\/$/, '')}${returnTo}${returnTo.includes('?') ? '&' : '?'}ai_payment=${encodeURIComponent(reference)}`,
      metadata: { userId: input.userId, packageId: pkg.packageId, product: 'bloxer_ai_tokens' },
    });
    payment.authorizationUrl = result.authorization_url;
    payment.status = 'pending';
    await payment.save();
    return { reference, authorizationUrl: payment.authorizationUrl, amountNGN: payment.amountNGN, tokenQuantity: payment.tokenQuantity };
  } catch (error) {
    payment.status = 'failed';
    payment.failureReason = 'Paystack initialization failed';
    await payment.save();
    throw error;
  }
}

export async function verifyAITokenPurchase(userId: string, reference: string) {
  if (!paystackConfigured()) throw ApiError.unavailable('Payments are not configured on this server.');
  const payment = await AITokenPayment.findOne({ reference, userId });
  if (!payment) throw ApiError.notFound('AI token payment not found.');
  if (payment.status === 'success') return { duplicate: true, ...(await getAITokenOverview(userId)).balances };
  const result = await verifyTransaction(reference);
  if (result.status !== 'success') throw ApiError.badRequest('Payment has not been completed.');
  if (result.amount !== payment.amountKobo || result.currency.toUpperCase() !== 'NGN' || result.reference !== reference) {
    payment.status = 'failed';
    payment.failureReason = 'Paystack verification details did not match';
    await payment.save();
    throw ApiError.badRequest('Payment amount or currency mismatch.');
  }
  const txRef = `paystack:${reference}`;
  const prior = await AITokenTransaction.findOne({ reference: txRef, status: 'completed' });
  if (!prior) {
    const wallet = await ensureWallet(userId);
    const before = wallet.freeBalance + wallet.purchasedBalance + wallet.promotionalBalance;
    const existing = await AITokenTransaction.findOne({ reference: txRef });
    if (!existing) {
      try {
        await AITokenTransaction.create({ userId, transactionType: 'purchase', amount: payment.tokenQuantity,
          balanceBefore: before, balanceAfter: before, reference: txRef, status: 'pending', metadata: { packageId: payment.packageId, paymentId: String(payment._id) } });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
    const claimed = await AITokenTransaction.findOneAndUpdate({ reference: txRef, status: 'pending' }, { $set: { status: 'processing' } }, { new: true });
    if (claimed) {
      try {
        const updated = await AITokenWallet.findOneAndUpdate({ userId }, { $inc: { purchasedBalance: payment.tokenQuantity } }, { new: true });
        if (!updated) throw ApiError.notFound('AI token wallet not found.');
        const after = updated.freeBalance + updated.purchasedBalance + updated.promotionalBalance;
        await AITokenTransaction.updateOne({ _id: claimed._id }, { $set: { status: 'completed', balanceAfter: after } });
      } catch (error) {
        await AITokenTransaction.updateOne({ _id: claimed._id, status: 'processing' }, { $set: { status: 'pending' } });
        throw error;
      }
    }
  }
  payment.status = 'success';
  payment.verifiedAt = new Date();
  await payment.save();
  return { duplicate: false, ...(await getAITokenOverview(userId)).balances };
}

export async function verifyAITokenWebhook(reference: string) {
  const payment = await AITokenPayment.findOne({ reference }).select('userId');
  if (!payment) return false;
  await verifyAITokenPurchase(String(payment.userId), reference);
  return true;
}
