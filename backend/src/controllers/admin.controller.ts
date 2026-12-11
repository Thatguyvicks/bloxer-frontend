import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Game, Category } from '../models/Game.js';
import { GameServer } from '../models/Server.js';
import { Payment, PayoutRequest, CreatorEarning } from '../models/Economy.js';
import { Report, PlatformSettings, getSettings, AuditLog, Notification } from '../models/Social.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { escapeRegex } from '../utils/ids.js';
import { approvePayout, rejectPayout, getAdminPaymentOverview, creditWallet } from '../services/wallet.service.js';
import { audit } from '../utils/audit.js';
import { createNotification } from '../services/notifications.service.js';
import { slugify } from '../utils/ids.js';
import { AIGeneration } from '../models/AIGeneration.js';
import { AITokenPackage, AITokenPayment, AITokenPricing, AITokenTransaction, AITokenWallet } from '../models/AIToken.js';
import { ensureAIEconomyConfig, getAITokenOverview } from '../services/aiToken.service.js';
import { createInvitePromo, listInvitePromos } from '../services/promo.service.js';
import { getEnv } from '../config/env.js';

export const overview = asyncHandler(async (_req, res) => {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [
    totalUsers, activeUsers, newUsers, totalGames, publishedGames,
    servers, totalVisits, payments, pendingPayouts, reports, revenue,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ lastSeenAt: { $gte: dayAgo } }),
    User.countDocuments({ createdAt: { $gte: weekAgo } }),
    Game.countDocuments(),
    Game.countDocuments({ status: 'published' }),
    GameServer.find({ status: 'online', lastHeartbeat: { $gte: new Date(Date.now() - 45_000) } }).select('currentPlayers').lean(),
    Game.aggregate([{ $group: { _id: null, total: { $sum: '$totalVisits' } } }]),
    Payment.find({ status: 'success' }).select('amount currencyAmount').lean(),
    PayoutRequest.countDocuments({ status: 'pending' }),
    Report.countDocuments({ status: { $in: ['open', 'reviewing'] } }),
    CreatorEarning.aggregate([{ $group: { _id: null, gross: { $sum: '$grossNgn' }, commission: { $sum: '$platformCommission' } } }]),
  ]);
  res.json({
    users: { total: totalUsers, active24h: activeUsers, newThisWeek: newUsers },
    games: { total: totalGames, published: publishedGames, totalVisits: totalVisits[0]?.total ?? 0 },
    sessions: {
      activeServers: servers.length,
      activePlayers: servers.reduce((a, s) => a + s.currentPlayers, 0),
    },
    revenue: {
      topupsNgn: Math.round(payments.reduce((a, p) => a + p.amount, 0) * 100) / 100,
      bloxSold: payments.reduce((a, p) => a + p.currencyAmount, 0),
      grossCreatorSalesNgn: Math.round((revenue[0]?.gross ?? 0) * 100) / 100,
      commissionNgn: Math.round((revenue[0]?.commission ?? 0) * 100) / 100,
    },
    pendingPayouts,
    openReports: reports,
  });
});

export const aiEconomyOverview = asyncHandler(async (_req, res) => {
  await ensureAIEconomyConfig();
  const [pricing, packages, generationCounts, generationUsage, revenue, transactions] = await Promise.all([
    AITokenPricing.find().sort({ operationType: 1 }).lean(),
    AITokenPackage.find().sort({ displayOrder: 1 }).lean(),
    AIGeneration.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    AIGeneration.aggregate([{ $group: { _id: null, promptTokens: { $sum: '$geminiUsage.promptTokens' }, outputTokens: { $sum: '$geminiUsage.outputTokens' }, tokenCost: { $sum: '$tokenCost' } } }]),
    AITokenPayment.aggregate([{ $match: { status: 'success' } }, { $group: { _id: null, revenueNGN: { $sum: '$amountNGN' }, packages: { $sum: 1 }, tokensSold: { $sum: '$tokenQuantity' } } }]),
    AITokenTransaction.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: '$transactionType', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
  ]);
  const usage = generationUsage[0] ?? { promptTokens: 0, outputTokens: 0, tokenCost: 0 };
  const byStatus = Object.fromEntries(generationCounts.map((item) => [item._id, item.count]));
  const byType = Object.fromEntries(transactions.map((item) => [item._id, { amount: item.amount, count: item.count }]));
  res.json({
    pricing: pricing.map(({ operationType, tokenCost, enabled }) => ({ operationType, tokenCost, enabled })),
    packages: packages.map(({ packageId, name, description, tokenQuantity, bonusTokens, priceNGN, active, displayOrder }) => ({ packageId, name, description, tokenQuantity, bonusTokens, priceNGN, active, displayOrder })),
    analytics: {
      generations: { total: Object.values(byStatus).reduce((sum: number, value) => sum + Number(value), 0), succeeded: byStatus.succeeded ?? 0, failed: byStatus.failed ?? 0 },
      tokens: { prompt: usage.promptTokens ?? 0, output: usage.outputTokens ?? 0, consumed: Math.abs(byType.generation?.amount ?? 0) + Math.abs(byType.editing?.amount ?? 0), freeDistributed: byType.free_allocation?.amount ?? 0 },
      revenue: { ngn: revenue[0]?.revenueNGN ?? 0, packages: revenue[0]?.packages ?? 0, tokensSold: revenue[0]?.tokensSold ?? 0, estimatedGeminiCostNGN: null },
    },
  });
});

export const updateAITokenPricing = asyncHandler(async (req, res) => {
  const { operationType, tokenCost, enabled } = req.body as { operationType: 'generate' | 'edit'; tokenCost: number; enabled: boolean };
  const item = await AITokenPricing.findOneAndUpdate({ operationType }, { $set: { tokenCost, enabled } }, { upsert: true, new: true, runValidators: true });
  await audit(req, 'admin.ai.pricing', 'AITokenPricing', operationType, { tokenCost, enabled });
  res.json({ operationType: item.operationType, tokenCost: item.tokenCost, enabled: item.enabled });
});

export const upsertAITokenPackage = asyncHandler(async (req, res) => {
  const data = req.body as { packageId: string; name: string; description: string; tokenQuantity: number; bonusTokens: number; priceNGN: number; active: boolean; displayOrder: number };
  const item = await AITokenPackage.findOneAndUpdate({ packageId: data.packageId }, { $set: data }, { upsert: true, new: true, runValidators: true });
  await audit(req, 'admin.ai.package', 'AITokenPackage', item.packageId, { name: item.name, tokenQuantity: item.tokenQuantity, priceNGN: item.priceNGN, active: item.active });
  res.json({ ok: true, packageId: item.packageId });
});

export const grantAITokens = asyncHandler(async (req, res) => {
  const amount = req.body.amount as number;
  const target = await User.findById(req.params.id).select('_id');
  if (!target) throw ApiError.notFound('User not found');
  await getAITokenOverview(String(target._id));
  const wallet = await AITokenWallet.findOne({ userId: target._id });
  if (!wallet) throw ApiError.notFound('AI token wallet not found');
  const before = wallet.freeBalance + wallet.purchasedBalance + wallet.promotionalBalance;
  const updated = await AITokenWallet.findOneAndUpdate({ userId: target._id }, { $inc: { promotionalBalance: amount } }, { new: true });
  if (!updated) throw ApiError.notFound('AI token wallet not found');
  const after = updated.freeBalance + updated.purchasedBalance + updated.promotionalBalance;
  await AITokenTransaction.create({ userId: target._id, transactionType: 'admin_adjustment', amount, balanceBefore: before, balanceAfter: after,
    reference: `admin-ai:${String(req.user!._id)}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`, status: 'completed', metadata: { actorId: String(req.user!._id), note: req.body.note },
  });
  await audit(req, 'admin.ai.token_grant', 'AITokenWallet', String(target._id), { amount, note: req.body.note });
  res.json({ ok: true, total: after });
});

export const listUsers = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
  const q = String(req.query.q ?? '').trim();
  const filter: Record<string, unknown> = {};
  if (q) {
    filter.$or = [
      { usernameLower: { $regex: escapeRegex(q.toLowerCase()) } },
      { emailLower: { $regex: escapeRegex(q.toLowerCase()) } },
      { displayName: { $regex: escapeRegex(q), $options: 'i' } },
    ];
  }
  if (req.query.role) filter.role = String(req.query.role);
  if (req.query.status) filter.status = String(req.query.status);
  const [items, total] = await Promise.all([
    User.find(filter)
      .select('username displayName email avatar role walletBalance status stats createdAt lastSeenAt badges')
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    User.countDocuments(filter),
  ]);
  res.json({
    items: items.map((u) => ({
      id: String(u._id),
      username: u.username,
      displayName: u.displayName,
      email: u.email,
      avatar: u.avatar,
      role: u.role,
      walletBalance: u.walletBalance,
      status: u.status,
      stats: u.stats,
      createdAt: u.createdAt,
      lastSeenAt: u.lastSeenAt,
      badges: u.badges,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

export const userAction = asyncHandler(async (req, res) => {
  const { action, role, reason } = req.body as {
    action: 'suspend' | 'ban' | 'restore' | 'role';
    role?: 'player' | 'creator' | 'moderator' | 'administrator';
    reason?: string;
  };
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (String(user._id) === String(req.user!._id) && (action === 'ban' || action === 'suspend')) {
    throw ApiError.badRequest('You cannot suspend or ban yourself');
  }
  if (action === 'suspend') {
    user.status = 'suspended';
    user.moderationReason = reason;
    user.refreshSessions = [];
  } else if (action === 'ban') {
    user.status = 'banned';
    user.moderationReason = reason;
    user.refreshSessions = [];
    await Game.updateMany({ creatorId: user._id, status: 'published' }, { $set: { status: 'unpublished' } });
  } else if (action === 'restore') {
    user.status = 'active';
    user.moderationReason = undefined;
  } else if (action === 'role') {
    if (!role) throw ApiError.badRequest('Role is required');
    if (String(user._id) === String(req.user!._id)) throw ApiError.badRequest('You cannot change your own role');
    user.role = role;
  }
  await user.save();
  await audit(req, `admin.user.${action}`, 'User', String(user._id), { role, reason });
  res.json({ ok: true, status: user.status, role: user.role });
});

export const grantUserCoins = asyncHandler(async (req, res) => {
  const { amount, note } = req.body as { amount: number; note: string };
  const target = await User.findById(req.params.id).select('_id username');
  if (!target) throw ApiError.notFound('User not found');
  const result = await creditWallet({
    userId: String(target._id), amount, type: 'adjustment',
    reference: `admin-grant:${String(req.user!._id)}:${String(target._id)}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
    description: `Admin coin grant: ${note}`,
    metadata: { actorId: String(req.user!._id), note },
  });
  await audit(req, 'admin.user.coins_grant', 'User', String(target._id), { amount, note });
  res.json({ ok: true, balance: result.balance });
});

export const listPromos = asyncHandler(async (_req, res) => {
  res.json({ items: await listInvitePromos(getEnv().CLIENT_URL) });
});

export const createPromo = asyncHandler(async (req, res) => {
  const { title, description, goal, rewardBlox } = req.body as { title: string; description?: string; goal: number; rewardBlox: number };
  const result = await createInvitePromo({ title, description, goal, rewardBlox, createdBy: String(req.user!._id) });
  await audit(req, 'admin.promo.create', 'PromoEvent', String(result.event._id), { title, goal, rewardBlox, linksGenerated: result.linksGenerated });
  res.status(201).json({ ok: true, id: String(result.event._id), linksGenerated: result.linksGenerated });
});

export const listGames = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
  const q = String(req.query.q ?? '').trim();
  const filter: Record<string, unknown> = {};
  if (q) filter.$or = [{ title: { $regex: escapeRegex(q), $options: 'i' } }, { creatorUsername: { $regex: escapeRegex(q), $options: 'i' } }];
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.flagged === 'true') filter['moderation.status'] = 'flagged';
  const [items, total] = await Promise.all([
    Game.find(filter)
      .select('title slug thumbnail category status visibility creatorId creatorUsername activePlayers totalVisits likes reportCount moderation featured createdAt publishedAt')
      .populate('creatorId', 'username email')
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Game.countDocuments(filter),
  ]);
  res.json({
    items: items.map((g) => ({
      id: String(g._id),
      title: g.title,
      slug: g.slug,
      thumbnail: g.thumbnail,
      category: g.category,
      status: g.status,
      visibility: g.visibility,
      creator: g.creatorId,
      activePlayers: g.activePlayers,
      totalVisits: g.totalVisits,
      likes: g.likes.length,
      reportCount: g.reportCount,
      moderation: g.moderation,
      featured: g.featured,
      createdAt: g.createdAt,
      publishedAt: g.publishedAt,
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

export const gameAction = asyncHandler(async (req, res) => {
  const { action, note } = req.body as { action: 'unpublish' | 'remove' | 'restore' | 'feature' | 'unfeature'; note?: string };
  const game = await Game.findById(req.params.id);
  if (!game) throw ApiError.notFound('Game not found');
  if (action === 'unpublish') {
    game.status = 'unpublished';
    game.moderation = { status: 'flagged', note: note ?? 'Unpublished by moderator', reviewedBy: req.user!._id, reviewedAt: new Date() };
  } else if (action === 'remove') {
    game.status = 'removed';
    game.visibility = 'private';
    game.moderation = { status: 'removed', note: note ?? 'Removed by moderator', reviewedBy: req.user!._id, reviewedAt: new Date() };
  } else if (action === 'restore') {
    game.status = 'published';
    game.moderation = { status: 'clean', note: note, reviewedBy: req.user!._id, reviewedAt: new Date() };
  } else if (action === 'feature') {
    game.featured = true;
    const settings = await getSettings();
    if (settings && !settings.featuredGames.some((id) => String(id) === String(game._id))) {
      settings.featuredGames.push(game._id);
      await settings.save();
    }
  } else if (action === 'unfeature') {
    game.featured = false;
    const settings = await getSettings();
    if (settings) {
      settings.featuredGames = settings.featuredGames.filter((id) => String(id) !== String(game._id));
      await settings.save();
    }
  }
  await game.save();
  await createNotification({
    userId: String(game.creatorId),
    type: 'moderation',
    title: 'Game moderation update',
    message: `${game.title}: ${action}${note ? ` — ${note}` : ''}`,
    link: `/game/${game.slug}`,
  }).catch(() => undefined);
  await audit(req, `admin.game.${action}`, 'Game', String(game._id), { note });
  res.json({ ok: true, status: game.status, featured: game.featured, moderation: game.moderation });
});

export const listReports = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
  const filter: Record<string, unknown> = {};
  if (req.query.status) filter.status = req.query.status;
  const [items, total] = await Promise.all([
    Report.find(filter)
      .populate('reporterId', 'username displayName')
      .populate('reportedUserId', 'username displayName')
      .populate('gameId', 'title slug thumbnail status')
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Report.countDocuments(filter),
  ]);
  res.json({ items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
});

export const resolveReport = asyncHandler(async (req, res) => {
  const { status, resolutionNote } = req.body as { status: 'resolved' | 'dismissed' | 'reviewing'; resolutionNote?: string };
  const report = await Report.findById(req.params.id);
  if (!report) throw ApiError.notFound('Report not found');
  report.status = status;
  report.resolutionNote = resolutionNote;
  report.reviewedBy = req.user!._id;
  await report.save();
  await audit(req, 'admin.report.resolve', 'Report', String(report._id), { status });
  res.json({ ok: true });
});

export const getPayments = asyncHandler(async (_req, res) => {
  const data = await getAdminPaymentOverview();
  res.json(data);
});

export const approvePayoutHandler = asyncHandler(async (req, res) => {
  const { note } = req.body as { note?: string };
  const result = await approvePayout(req.params.id, String(req.user!._id), note);
  await audit(req, 'admin.payout.approve', 'PayoutRequest', req.params.id, { amountNgn: result.payout.amountNgn, errors: result.errors });
  res.json({ ok: true, payout: { id: String(result.payout._id), status: result.payout.status }, errors: result.errors });
});

export const rejectPayoutHandler = asyncHandler(async (req, res) => {
  const { note } = req.body as { note?: string };
  const payout = await rejectPayout(req.params.id, String(req.user!._id), note ?? 'Rejected by administrator');
  await audit(req, 'admin.payout.reject', 'PayoutRequest', req.params.id, { amountNgn: payout.amountNgn });
  res.json({ ok: true });
});

export const listPayouts = asyncHandler(async (_req, res) => {
  const payouts = await PayoutRequest.find()
    .populate('creatorId', 'username displayName email')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ items: payouts });
});

export const getSettingsHandler = asyncHandler(async (_req, res) => {
  const settings = await getSettings();
  res.json(settings);
});

export const updateSettingsHandler = asyncHandler(async (req, res) => {
  const settings = await getSettings();
  if (!settings) throw ApiError.unavailable('Settings unavailable');
  const allowed = [
    'currencyName', 'commissionRate', 'bloxNgnRate', 'packages', 'maintenanceMode',
    'maintenanceMessage', 'maxPlayersDefault', 'serverCapacity', 'payoutMinNgn', 'earningHoldDays',
  ];
  for (const key of allowed) {
    if (req.body[key] !== undefined) (settings as unknown as Record<string, unknown>)[key] = req.body[key];
  }
  settings.updatedBy = req.user!._id;
  await settings.save();
  await audit(req, 'admin.settings.update', 'PlatformSettings', String(settings._id), req.body);
  res.json(settings);
});

export const listCategories = asyncHandler(async (_req, res) => {
  const items = await Category.find().sort({ order: 1 }).lean();
  res.json({ items: items.map((c) => ({ ...c, id: String(c._id), _id: undefined })) });
});

export const createCategory = asyncHandler(async (req, res) => {
  const { name, description, icon, color, order, active } = req.body as Record<string, unknown>;
  const slug = slugify(String(name));
  const exists = await Category.exists({ $or: [{ name }, { slug }] });
  if (exists) throw ApiError.conflict('Category already exists');
  const category = await Category.create({ name, description, icon, color, order, active, slug });
  await audit(req, 'admin.category.create', 'Category', String(category._id), { name });
  res.status(201).json(category);
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) throw ApiError.notFound('Category not found');
  const allowed = ['name', 'description', 'icon', 'color', 'order', 'active'];
  for (const key of allowed) if (req.body[key] !== undefined) (category as unknown as Record<string, unknown>)[key] = req.body[key];
  if (req.body.name) category.slug = slugify(String(req.body.name));
  await category.save();
  await audit(req, 'admin.category.update', 'Category', String(category._id));
  res.json(category);
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) throw ApiError.notFound('Category not found');
  const inUse = await Game.exists({ category: category.name, status: 'published' });
  if (inUse) throw ApiError.conflict('Cannot delete a category that still has published games');
  await category.deleteOne();
  await audit(req, 'admin.category.delete', 'Category', req.params.id);
  res.json({ ok: true });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const logs = await AuditLog.find()
    .populate('actorId', 'username role')
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  res.json({ items: logs });
});

export const listActiveServers = asyncHandler(async (_req, res) => {
  const servers = await GameServer.find({ status: { $in: ['online', 'starting'] } })
    .populate('gameId', 'title slug')
    .sort({ lastHeartbeat: -1 })
    .limit(100)
    .lean();
  res.json({ items: servers });
});
