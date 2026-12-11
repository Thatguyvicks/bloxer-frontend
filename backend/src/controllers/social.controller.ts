import mongoose from 'mongoose';
import { Notification, Friendship, Report, DirectMessage } from '../models/Social.js';
import { User } from '../models/User.js';
import { Game } from '../models/Game.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { createNotification } from '../services/notifications.service.js';
import { audit } from '../utils/audit.js';
import { GameSession } from '../models/Server.js';

async function requireMessagingFriend(viewerId: string, friendId: string) {
  if (!mongoose.Types.ObjectId.isValid(friendId)) throw ApiError.badRequest('Invalid player id');
  if (viewerId === friendId) throw ApiError.badRequest('You cannot message yourself');
  const viewer = await User.findById(viewerId).select('friends blockedUsers').lean();
  if (!viewer || !viewer.friends.some((id) => String(id) === friendId)) throw ApiError.forbidden('Direct messages are available between friends');
  const friend = await User.findById(friendId).select('_id username displayName avatar blockedUsers status').lean();
  if (!friend || friend.status !== 'active') throw ApiError.notFound('Player not found');
  if (viewer.blockedUsers.some((id) => String(id) === friendId) || friend.blockedUsers.some((id) => String(id) === viewerId)) {
    throw ApiError.forbidden('Messaging is unavailable for this player');
  }
  return friend;
}

export const listConversations = asyncHandler(async (req, res) => {
  const viewerId = new mongoose.Types.ObjectId(String(req.user!._id));
  const friendIds = req.user!.friends.map((id) => new mongoose.Types.ObjectId(String(id)));
  if (!friendIds.length) return res.json({ items: [] });
  const [latestMessages, friends] = await Promise.all([
    DirectMessage.aggregate([
      { $match: { $or: [{ senderId: viewerId, recipientId: { $in: friendIds } }, { recipientId: viewerId, senderId: { $in: friendIds } }] } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: { $cond: [{ $eq: ['$senderId', viewerId] }, '$recipientId', '$senderId'] }, latest: { $first: '$$ROOT' } } },
      { $sort: { 'latest.createdAt': -1 } },
    ]),
    User.find({ _id: { $in: friendIds } }).select('username displayName avatar').lean(),
  ]);
  const byId = new Map(friends.map((friend) => [String(friend._id), friend]));
  const latestByFriend = new Map(latestMessages.map((item) => [String(item._id), item.latest as { body: string; senderId: mongoose.Types.ObjectId; createdAt: Date; readAt?: Date }]));
  const items = friends.map((friend) => {
    const latest = latestByFriend.get(String(friend._id));
    return { friend: { id: String(friend._id), username: friend.username, displayName: friend.displayName, avatar: friend.avatar }, latest: latest ? { body: latest.body, mine: String(latest.senderId) === String(viewerId), createdAt: latest.createdAt, read: Boolean(latest.readAt) } : null };
  }).sort((a, b) => (b.latest?.createdAt.getTime() ?? 0) - (a.latest?.createdAt.getTime() ?? 0));
  res.json({ items });
});

export const listDirectMessages = asyncHandler(async (req, res) => {
  const friend = await requireMessagingFriend(String(req.user!._id), req.params.friendId);
  const viewerId = req.user!._id;
  const friendId = new mongoose.Types.ObjectId(req.params.friendId);
  const messages = await DirectMessage.find({ $or: [{ senderId: viewerId, recipientId: friendId }, { senderId: friendId, recipientId: viewerId }] })
    .sort({ createdAt: -1 }).limit(100).lean();
  const unreadIds = messages.filter((message) => String(message.recipientId) === String(viewerId) && !message.readAt).map((message) => message._id);
  if (unreadIds.length) await DirectMessage.updateMany({ _id: { $in: unreadIds } }, { $set: { readAt: new Date() } });
  res.json({ friend: { id: String(friend._id), username: friend.username, displayName: friend.displayName, avatar: friend.avatar }, items: messages.reverse().map((message) => ({ id: String(message._id), senderId: String(message.senderId), body: message.body, createdAt: message.createdAt, read: Boolean(message.readAt) })) });
});

export const sendDirectMessage = asyncHandler(async (req, res) => {
  const friend = await requireMessagingFriend(String(req.user!._id), req.params.friendId);
  const message = await DirectMessage.create({ senderId: req.user!._id, recipientId: friend._id, body: String(req.body.body).trim() });
  await createNotification({ userId: String(friend._id), type: 'direct_message', title: `Message from ${req.user!.displayName}`, message: message.body.slice(0, 140), link: `/messages/${String(req.user!._id)}` });
  res.status(201).json({ id: String(message._id), senderId: String(message.senderId), body: message.body, createdAt: message.createdAt, read: false });
});

export const listNotifications = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
  const [items, total, unread] = await Promise.all([
    Notification.find({ userId: req.user!._id })
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    Notification.countDocuments({ userId: req.user!._id }),
    Notification.countDocuments({ userId: req.user!._id, read: false }),
  ]);
  res.json({
    items: items.map((n) => ({ ...n, id: String(n._id), _id: undefined, userId: undefined })),
    total,
    unread,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateOne(
    { _id: req.params.id, userId: req.user!._id },
    { $set: { read: true } },
  );
  if (!result.matchedCount) throw ApiError.notFound('Notification not found');
  res.json({ ok: true });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user!._id, read: false }, { $set: { read: true } });
  res.json({ ok: true });
});

function pairKey(a: string, b: string) {
  return [a, b].sort().join(':');
}

export const listFriends = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!._id).populate<{
    friends: Array<{ _id: mongoose.Types.ObjectId; username: string; displayName: string; avatar: string; lastSeenAt?: Date }>;
  }>('friends', 'username displayName avatar lastSeenAt');
  if (!user) throw ApiError.notFound('User not found');
  const now = Date.now();
  const friendIds = user.friends.map((friend) => friend._id);
  const activeSessions = await GameSession.find({ userId: { $in: friendIds }, status: 'active' })
    .sort({ joinedAt: -1 }).select('userId gameId serverId instanceId').populate('gameId', 'title slug').populate('serverId', 'status isPrivate currentPlayers maxPlayers instanceId').lean();
  const activity = new Map<string, { title: string; slug?: string; instanceId?: string }>();
  for (const session of activeSessions) {
    const id = String(session.userId);
    if (activity.has(id)) continue;
    const game = session.gameId as unknown as { title?: string; slug?: string } | null;
    const server = session.serverId as unknown as { status?: string; isPrivate?: boolean; currentPlayers?: number; maxPlayers?: number; instanceId?: string } | null;
    const hasRoom = server?.status === 'online' && !server.isPrivate && (server.currentPlayers ?? Infinity) < (server.maxPlayers ?? 0);
    activity.set(id, { title: game?.title ?? 'a game', slug: hasRoom ? game?.slug : undefined, instanceId: hasRoom ? (server?.instanceId ?? session.instanceId) : undefined });
  }
  res.json({
    items: user.friends.map((f) => ({
      id: String(f._id),
      username: f.username,
      displayName: f.displayName,
      avatar: f.avatar,
      online: f.lastSeenAt ? now - f.lastSeenAt.getTime() < 120_000 : false,
      gameTitle: activity.get(String(f._id))?.title,
      gameSlug: activity.get(String(f._id))?.slug,
      instanceId: activity.get(String(f._id))?.instanceId,
      lastSeenAt: f.lastSeenAt,
    })),
  });
});

export const listFriendRequests = asyncHandler(async (req, res) => {
  const incoming = await Friendship.find({ recipientId: req.user!._id, status: 'pending' })
    .populate('requesterId', 'username displayName avatar')
    .lean();
  const outgoing = await Friendship.find({ requesterId: req.user!._id, status: 'pending' })
    .populate('recipientId', 'username displayName avatar')
    .lean();
  res.json({
    incoming: incoming.map((f) => ({ id: String(f._id), user: f.requesterId, createdAt: f.createdAt })),
    outgoing: outgoing.map((f) => ({ id: String(f._id), user: f.recipientId, createdAt: f.createdAt })),
  });
});

export const sendFriendRequest = asyncHandler(async (req, res) => {
  const { userId } = req.body as { userId: string };
  if (userId === String(req.user!._id)) throw ApiError.badRequest('You cannot add yourself');
  const target = await User.findById(userId).select('username status blockedUsers friends');
  if (!target || target.status !== 'active') throw ApiError.notFound('User not found');
  if (target.blockedUsers.some((id) => String(id) === String(req.user!._id))) {
    throw ApiError.forbidden('You cannot add this user');
  }
  if (req.user!.friends.some((id) => String(id) === userId)) throw ApiError.conflict('You are already friends');
  const key = pairKey(String(req.user!._id), userId);
  const existing = await Friendship.findOne({ pairKey: key });
  if (existing && existing.status === 'pending') throw ApiError.conflict('A friend request is already pending');
  if (existing) {
    existing.requesterId = req.user!._id;
    existing.recipientId = new mongoose.Types.ObjectId(userId);
    existing.status = 'pending';
    await existing.save();
  } else {
    await Friendship.create({
      requesterId: req.user!._id,
      recipientId: target._id,
      pairKey: key,
      status: 'pending',
    });
  }
  await createNotification({
    userId,
    type: 'friend_request',
    title: 'Friend request',
    message: `${req.user!.username} sent you a friend request.`,
    link: '/friends',
  });
  res.status(201).json({ ok: true });
});

export const acceptFriendRequest = asyncHandler(async (req, res) => {
  const friendship = await Friendship.findOne({
    _id: req.params.id,
    recipientId: req.user!._id,
    status: 'pending',
  });
  if (!friendship) throw ApiError.notFound('Friend request not found');
  friendship.status = 'accepted';
  await friendship.save();
  await User.updateOne({ _id: friendship.requesterId }, { $addToSet: { friends: friendship.recipientId } });
  await User.updateOne({ _id: friendship.recipientId }, { $addToSet: { friends: friendship.requesterId } });
  await createNotification({
    userId: String(friendship.requesterId),
    type: 'friend_accept',
    title: 'Friend request accepted',
    message: `${req.user!.username} accepted your friend request.`,
    link: `/profile/${req.user!.username}`,
  });
  res.json({ ok: true });
});

export const removeFriend = asyncHandler(async (req, res) => {
  const otherId = req.params.id;
  await User.updateOne({ _id: req.user!._id }, { $pull: { friends: otherId } });
  await User.updateOne({ _id: otherId }, { $pull: { friends: req.user!._id } });
  const key = pairKey(String(req.user!._id), otherId);
  await Friendship.findOneAndUpdate({ pairKey: key }, { $set: { status: 'removed' } });
  res.json({ ok: true });
});

export const rejectFriendRequest = asyncHandler(async (req, res) => {
  const friendship = await Friendship.findOne({
    _id: req.params.id,
    recipientId: req.user!._id,
    status: 'pending',
  });
  if (!friendship) throw ApiError.notFound('Friend request not found');
  friendship.status = 'declined';
  await friendship.save();
  res.json({ ok: true });
});

export const inviteFriendToGame = asyncHandler(async (req, res) => {
  const { friendId, gameId, inviteCode } = req.body as { friendId: string; gameId: string; inviteCode?: string };
  if (!req.user!.friends.some((id) => String(id) === friendId)) {
    throw ApiError.forbidden('You can only invite friends');
  }
  const game = await Game.findOne({ _id: gameId, status: 'published' }).select('title slug');
  if (!game) throw ApiError.notFound('Game not found');
  const link = inviteCode ? `/game/${game.slug}?invite=${inviteCode}` : `/game/${game.slug}`;
  await createNotification({
    userId: friendId,
    type: 'game_invite',
    title: 'Game invite',
    message: `${req.user!.username} invited you to play ${game.title}.`,
    link,
  });
  res.status(201).json({ ok: true });
});

export const createReport = asyncHandler(async (req, res) => {
  const { gameId, reportedUserId, reason, description } = req.body as {
    gameId?: string;
    reportedUserId?: string;
    reason: string;
    description?: string;
  };
  if (gameId && reportedUserId) throw ApiError.badRequest('Choose a game or a user, not both');
  if (gameId) {
    const game = await Game.findById(gameId).select('_id creatorId');
    if (!game) throw ApiError.notFound('Game not found');
    if (String(game.creatorId) === String(req.user!._id)) throw ApiError.badRequest('You cannot report your own game');
    await Game.updateOne({ _id: game._id }, { $inc: { reportCount: 1 } });
  }
  if (reportedUserId) {
    if (reportedUserId === String(req.user!._id)) throw ApiError.badRequest('You cannot report yourself');
    const user = await User.findById(reportedUserId).select('_id');
    if (!user) throw ApiError.notFound('User not found');
  }
  const report = await Report.create({
    reporterId: req.user!._id,
    gameId: gameId ?? undefined,
    reportedUserId: reportedUserId ?? undefined,
    reason,
    description: description ?? '',
    status: 'open',
  });
  await audit(req, 'report.create', 'Report', String(report._id), { gameId, reportedUserId, reason });
  res.status(201).json({ ok: true, id: String(report._id) });
});
