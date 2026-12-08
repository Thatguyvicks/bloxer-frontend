import mongoose from 'mongoose';
import { Game } from '../models/Game.js';
import { GameSession } from '../models/Server.js';
import { CreatorEarning, GamePurchase } from '../models/Economy.js';
import { asyncHandler } from '../utils/http.js';
import { getCreatorEarnings, requestPayout } from '../services/wallet.service.js';
import { listBanks } from '../payments/paystack.service.js';
import { paystackConfigured } from '../config/env.js';
import { audit } from '../utils/audit.js';

export const getEarnings = asyncHandler(async (req, res) => {
  const data = await getCreatorEarnings(String(req.user!._id));
  res.json(data);
});

export const getAnalytics = asyncHandler(async (req, res) => {
  const creatorId = req.user!._id;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const games = await Game.find({ creatorId }).select('title slug thumbnail status totalVisits activePlayers likes averageRating items').lean();
  const gameIds = games.map((g) => g._id);
  const [sessions, purchases, earnings, daily, dailyRevenue] = await Promise.all([
    GameSession.aggregate([
      { $match: { gameId: { $in: gameIds }, joinedAt: { $gte: since } } },
      {
        $group: {
          _id: '$gameId',
          sessions: { $sum: 1 },
          players: { $addToSet: '$userId' },
        },
      },
    ]),
    GamePurchase.aggregate([
      { $match: { creatorId: new mongoose.Types.ObjectId(String(creatorId)), createdAt: { $gte: since } } },
      { $group: { _id: '$gameId', sales: { $sum: 1 }, revenueNgn: { $sum: '$ngnValue' } } },
    ]),
    CreatorEarning.aggregate([
      { $match: { creatorId: new mongoose.Types.ObjectId(String(creatorId)) } },
      { $group: { _id: '$status', total: { $sum: '$netAmount' } } },
    ]),
    GameSession.aggregate([
      { $match: { gameId: { $in: gameIds }, joinedAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$joinedAt' } }, sessions: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    GamePurchase.aggregate([
      { $match: { creatorId: new mongoose.Types.ObjectId(String(creatorId)), createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, revenueNgn: { $sum: '$ngnValue' } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const sessionMap = new Map(sessions.map((s) => [String(s._id), s]));
  const purchaseMap = new Map(purchases.map((p) => [String(p._id), p]));
  res.json({
    totals: {
      games: games.length,
      published: games.filter((g) => g.status === 'published').length,
      visits: games.reduce((a, g) => a + g.totalVisits, 0),
      activePlayers: games.reduce((a, g) => a + g.activePlayers, 0),
      likes: games.reduce((a, g) => a + g.likes.length, 0),
      sessionsLast30: sessions.reduce((a, s) => a + s.sessions, 0),
      uniquePlayersLast30: new Set(sessions.flatMap((s) => s.players.map(String))).size,
      purchasesLast30: purchases.reduce((a, p) => a + p.sales, 0),
      revenueLast30Ngn: Math.round(purchases.reduce((a, p) => a + p.revenueNgn, 0) * 100) / 100,
      pendingEarningsNgn: earnings.find((e) => e._id === 'pending')?.total ?? 0,
      availableEarningsNgn: earnings.find((e) => e._id === 'available')?.total ?? 0,
      paidEarningsNgn: earnings.find((e) => e._id === 'paid')?.total ?? 0,
    },
    games: games.map((g) => {
      const s = sessionMap.get(String(g._id));
      const p = purchaseMap.get(String(g._id));
      return {
        id: String(g._id),
        title: g.title,
        slug: g.slug,
        thumbnail: g.thumbnail,
        status: g.status,
        totalVisits: g.totalVisits,
        activePlayers: g.activePlayers,
        likes: g.likes.length,
        rating: g.averageRating,
        items: g.items.length,
        sessionsLast30: s?.sessions ?? 0,
        uniquePlayersLast30: s?.players.length ?? 0,
        salesLast30: p?.sales ?? 0,
        revenueLast30Ngn: Math.round((p?.revenueNgn ?? 0) * 100) / 100,
      };
    }),
    daily: daily.map((d) => ({ date: d._id, sessions: d.sessions })),
    dailyRevenue: dailyRevenue.map((d) => ({ date: d._id, revenueNgn: Math.round(d.revenueNgn * 100) / 100 })),
  });
});

export const createPayoutRequest = asyncHandler(async (req, res) => {
  const { amountNgn, method, bankName, accountNumber, accountName } = req.body as {
    amountNgn: number;
    method: 'paystack' | 'manual';
    bankName?: string;
    accountNumber?: string;
    accountName?: string;
  };
  const payout = await requestPayout({
    creatorId: String(req.user!._id),
    amountNgn,
    method,
    bankName,
    accountNumber,
    accountName,
  });
  await audit(req, 'creator.payout_request', 'PayoutRequest', String(payout._id), { amountNgn });
  res.status(201).json({ id: String(payout._id), status: payout.status, amountNgn: payout.amountNgn });
});

export const getBanks = asyncHandler(async (_req, res) => {
  if (!paystackConfigured()) {
    res.json({ items: [], paystackEnabled: false });
    return;
  }
  const banks = await listBanks();
  res.json({ items: banks.map((b) => ({ name: b.name, code: b.code })), paystackEnabled: true });
});
