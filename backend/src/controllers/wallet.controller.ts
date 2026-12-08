import { Payment } from '../models/Economy.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { getWalletOverview, initializeTopup, verifyTopup, purchaseGameItem } from '../services/wallet.service.js';
import { verifyWebhookSignature } from '../payments/paystack.service.js';
import { getSettings } from '../models/Social.js';
import { paystackConfigured } from '../config/env.js';
import { audit } from '../utils/audit.js';
import { WalletTransaction } from '../models/Economy.js';
import { verifyAITokenWebhook } from '../services/aiToken.service.js';

export const getWallet = asyncHandler(async (req, res) => {
  const overview = await getWalletOverview(String(req.user!._id));
  res.json(overview);
});

export const getTransactions = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
  const [items, total] = await Promise.all([
    WalletTransaction.find({ userId: req.user!._id })
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    WalletTransaction.countDocuments({ userId: req.user!._id }),
  ]);
  res.json({
    items: items.map((t) => ({
      id: String(t._id),
      type: t.type,
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      reference: t.reference,
      status: t.status,
      description: t.description,
      createdAt: t.createdAt,
    })),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

export const getPackages = asyncHandler(async (_req, res) => {
  const settings = await getSettings();
  res.json({
    currencyName: settings?.currencyName ?? 'Blox',
    packages: settings?.packages ?? [],
    paymentsEnabled: paystackConfigured(),
    bloxNgnRate: settings?.bloxNgnRate ?? 2,
  });
});

export const initializePayment = asyncHandler(async (req, res) => {
  const { packageId } = req.body as { packageId: string };
  const result = await initializeTopup({ id: String(req.user!._id), email: req.user!.email }, packageId);
  await audit(req, 'wallet.initialize_payment', 'Payment', result.reference, { packageId });
  res.status(201).json(result);
});

export const verifyPayment = asyncHandler(async (req, res) => {
  const { reference } = req.body as { reference: string };
  const result = await verifyTopup(reference);
  res.json(result);
});

/** Paystack webhook. Mounted with express.raw() so the exact bytes can be verified. */
export const paystackWebhook = async (req: import('express').Request, res: import('express').Response) => {
  const signature = req.headers['x-paystack-signature'] as string | undefined;
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
  if (!verifyWebhookSignature(raw, signature)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }
  try {
    const event = JSON.parse(raw.toString('utf8')) as {
      event?: string;
      data?: { reference?: string; status?: string };
    };
    if (event.event === 'charge.success' && event.data?.reference) {
      const reference = event.data.reference;
      const payment = await Payment.findOne({ reference }).select('_id');
      if (payment) {
        await verifyTopup(reference);
      } else {
        await verifyAITokenWebhook(reference);
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('[bloxer] Webhook processing failed', (err as Error).message);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
};

export const getPaymentStatus = asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ reference: req.params.reference, userId: req.user!._id })
    .select('reference status amount currencyAmount packageId createdAt verifiedAt')
    .lean();
  if (!payment) throw ApiError.notFound('Payment not found');
  res.json(payment);
});

export const purchaseItem = asyncHandler(async (req, res) => {
  const { itemId } = req.body as { itemId: string };
  const result = await purchaseGameItem({ userId: String(req.user!._id), gameId: req.params.id, itemId });
  res.json({
    ok: true,
    balance: result.balance,
    item: { id: result.item.id, name: result.item.name, type: result.item.type },
    purchaseId: result.purchaseId,
  });
});
