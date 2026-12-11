import { User } from '../models/User.js';
import { Game } from '../models/Game.js';
import { Friendship } from '../models/Social.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { escapeRegex, publicUserShape } from '../utils/ids.js';
import { createNotification } from '../services/notifications.service.js';
import { audit } from '../utils/audit.js';
import { getGameDetail } from '../services/game.service.js';
import { ThemePreference } from '../models/ThemePreference.js';
import { DEFAULT_AVATAR_CONFIG, type AvatarConfig } from '@bloxer/shared';
import { DEFAULT_EQUIPPED_EMOTES, type EmoteId } from '@bloxer/shared';
import { MarketplaceListing } from '../models/Economy.js';

export const getMyAvatar = asyncHandler(async (req, res) => {
  res.json(req.user!.avatarConfig ?? DEFAULT_AVATAR_CONFIG);
});

export const updateMyAvatar = asyncHandler(async (req, res) => {
  const { accessories: requested = [], ...base } = req.body as AvatarConfig & { accessories?: Array<{ listingId: string }> };
  const ids = [...new Set(requested.map((item) => item.listingId))];
  if (ids.length > 3) throw ApiError.badRequest('You can equip up to three accessories');
  const listings = ids.length ? await MarketplaceListing.find({ _id: { $in: ids }, status: 'active' }).populate('assetId', 'storageUrl').lean() : [];
  if (listings.length !== ids.length || listings.some((listing) => !req.user!.ownedCosmetics.some((id) => String(id) === String(listing._id)))) {
    throw ApiError.forbidden('You can only equip marketplace items you own');
  }
  const accessories = listings.map((listing) => ({ listingId: String(listing._id), slot: listing.slot, assetUrl: (listing.assetId as unknown as { storageUrl: string }).storageUrl }));
  const avatarConfig = { ...base, accessories } as AvatarConfig;
  req.user!.avatarConfig = avatarConfig;
  await req.user!.save();
  await audit(req, 'user.avatar.update', 'User', String(req.user!._id), { characterAssetId: avatarConfig.characterAssetId });
  res.json({ avatarConfig: req.user!.avatarConfig });
});

export const getMyEmotes = asyncHandler(async (req, res) => {
  res.json({ equippedEmotes: req.user!.equippedEmotes ?? DEFAULT_EQUIPPED_EMOTES });
});

export const updateMyEmotes = asyncHandler(async (req, res) => {
  const equippedEmotes = Array.from(new Set((req.body.equippedEmotes as EmoteId[]))).slice(0, 8);
  req.user!.equippedEmotes = equippedEmotes;
  await req.user!.save();
  await audit(req, 'user.emotes.update', 'User', String(req.user!._id), { equippedEmotes });
  res.json({ equippedEmotes: req.user!.equippedEmotes });
});

export const getThemePreference = asyncHandler(async (req, res) => {
  const preference = await ThemePreference.findOne({ userId: req.user!._id }).lean();
  if (!preference) throw ApiError.notFound('No saved appearance preference');
  res.json({ selectedTheme: preference.selectedTheme, accentColor: preference.accentColor ?? null, appearanceMode: preference.appearanceMode });
});

export const updateThemePreference = asyncHandler(async (req, res) => {
  const { selectedTheme, accentColor } = req.body as { selectedTheme: string; accentColor: string | null };
  const preference = await ThemePreference.findOneAndUpdate(
    { userId: req.user!._id },
    { $set: { selectedTheme, accentColor, appearanceMode: selectedTheme === 'system' ? 'system' : 'manual' } },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
  );
  res.json({ selectedTheme: preference.selectedTheme, accentColor: preference.accentColor ?? null, appearanceMode: preference.appearanceMode });
});

async function findUser(idOrUsername: string) {
  const isId = /^[a-f0-9]{24}$/i.test(idOrUsername);
  const user = await User.findOne(isId ? { _id: idOrUsername } : { usernameLower: idOrUsername.toLowerCase() }).lean();
  if (!user) throw ApiError.notFound('User not found');
  return user;
}

export const getUser = asyncHandler(async (req, res) => {
  const target = await findUser(req.params.id);
  const viewer = req.user;
  const isSelf = viewer && String(viewer._id) === String(target._id);
  if (!isSelf && target.status !== 'active') throw ApiError.notFound('User not found');
  const games = await Game.find({ creatorId: target._id, status: 'published', visibility: 'public' })
    .select('title slug description thumbnail category activePlayers totalVisits likes favorites averageRating ratingCount maxPlayers publishedAt createdAt creatorUsername')
    .sort({ activePlayers: -1 })
    .limit(24)
    .lean();

  let isFollowing = false;
  let isFriend = false;
  let isBlocked = false;
  if (viewer) {
    isFollowing = viewer.following.some((id) => String(id) === String(target._id));
    isFriend = viewer.friends.some((id) => String(id) === String(target._id));
    isBlocked = viewer.blockedUsers.some((id) => String(id) === String(target._id));
  }

  res.json({
    ...publicUserShape(target),
    isFollowing,
    isFriend,
    isBlocked,
    isSelf: Boolean(isSelf),
    creatorStats: {
      games: target.stats?.games ?? games.length,
      totalVisits: target.stats?.totalVisits ?? 0,
      totalLikes: target.stats?.totalLikes ?? 0,
      followers: target.followers.length,
    },
    games: games.map((g) => ({
      id: String(g._id),
      title: g.title,
      slug: g.slug,
      description: g.description,
      thumbnail: g.thumbnail,
      category: g.category,
      activePlayers: g.activePlayers,
      totalVisits: g.totalVisits,
      likes: g.likes.length,
      averageRating: g.averageRating,
      ratingCount: g.ratingCount,
      maxPlayers: g.maxPlayers,
      favorites: g.favorites?.length ?? 0,
      publishedAt: g.publishedAt,
      createdAt: g.createdAt,
      creatorUsername: g.creatorUsername,
      creator: {
        id: String(target._id),
        username: target.username,
        displayName: target.displayName || target.username,
        ...(target.avatar ? { avatar: target.avatar } : {}),
      },
    })),
    ...(isSelf ? { walletBalance: target.walletBalance, email: target.email } : {}),
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { username, displayName, bio, avatar } = req.body as {
    username?: string;
    displayName?: string;
    bio?: string;
    avatar?: string;
  };
  if (username && username.toLowerCase() !== user.usernameLower) {
    const exists = await User.exists({ usernameLower: username.toLowerCase(), _id: { $ne: user._id } });
    if (exists) throw ApiError.conflict('That username is already taken');
    const oldUsername = user.username;
    user.username = username;
    user.usernameLower = username.toLowerCase();
    await Game.updateMany({ creatorId: user._id }, { $set: { creatorUsername: username } });
    await audit(req, 'user.rename', 'User', String(user._id), { oldUsername, username });
  }
  if (displayName !== undefined) user.displayName = displayName;
  if (bio !== undefined) user.bio = bio;
  if (avatar !== undefined) user.avatar = avatar;
  user.onboarded = true;
  await user.save();
  res.json({
    id: String(user._id),
    username: user.username,
    displayName: user.displayName,
    bio: user.bio,
    avatar: user.avatar,
    onboarded: user.onboarded,
    role: user.role,
  });
});

export const followUser = asyncHandler(async (req, res) => {
  const viewer = req.user!;
  const targetId = req.params.id;
  if (targetId === String(viewer._id)) throw ApiError.badRequest('You cannot follow yourself');
  const target = await User.findById(targetId).select('username displayName status blockedUsers followers');
  if (!target || target.status !== 'active') throw ApiError.notFound('User not found');
  if (target.blockedUsers.some((id) => String(id) === String(viewer._id))) {
    throw ApiError.forbidden('You cannot follow this user');
  }
  const already = viewer.following.some((id) => String(id) === targetId);
  if (!already) {
    await User.updateOne({ _id: viewer._id }, { $addToSet: { following: target._id } });
    await User.updateOne({ _id: target._id }, { $addToSet: { followers: viewer._id } });
    await createNotification({
      userId: String(target._id),
      type: 'follower',
      title: 'New follower',
      message: `${viewer.username} started following you.`,
      link: `/profile/${viewer.username}`,
    });
  }
  const updated = await User.findById(target._id).select('followers').lean();
  res.json({ following: true, followers: updated?.followers.length ?? 0 });
});

export const unfollowUser = asyncHandler(async (req, res) => {
  const viewer = req.user!;
  const targetId = req.params.id;
  await User.updateOne({ _id: viewer._id }, { $pull: { following: targetId } });
  await User.updateOne({ _id: targetId }, { $pull: { followers: viewer._id } });
  const updated = await User.findById(targetId).select('followers').lean();
  res.json({ following: false, followers: updated?.followers.length ?? 0 });
});

export const blockUser = asyncHandler(async (req, res) => {
  const viewer = req.user!;
  const targetId = req.params.id;
  if (targetId === String(viewer._id)) throw ApiError.badRequest('You cannot block yourself');
  const target = await User.findById(targetId).select('_id');
  if (!target) throw ApiError.notFound('User not found');
  await User.updateOne({ _id: viewer._id }, { $addToSet: { blockedUsers: target._id }, $pull: { friends: target._id, following: target._id } });
  await User.updateOne({ _id: target._id }, { $pull: { followers: viewer._id, friends: viewer._id } });
  await Friendship.updateMany(
    { $or: [{ requesterId: viewer._id, recipientId: target._id }, { requesterId: target._id, recipientId: viewer._id }] },
    { $set: { status: 'removed' } },
  );
  await audit(req, 'user.block', 'User', targetId);
  res.json({ blocked: true });
});

export const unblockUser = asyncHandler(async (req, res) => {
  const viewer = req.user!;
  await User.updateOne({ _id: viewer._id }, { $pull: { blockedUsers: req.params.id } });
  res.json({ blocked: false });
});

export const getFavorites = asyncHandler(async (req, res) => {
  const target = req.user?.id === req.params.id ? req.user : await User.findById(req.params.id);
  if (!target) throw ApiError.notFound('User not found');
  const viewer = req.user;
  if (!viewer || String(viewer._id) !== String(target._id)) {
    // Favorites are private to the owner.
    throw ApiError.forbidden('Favorites are private');
  }
  const games = await Game.find({ _id: { $in: target.favorites }, status: 'published' })
    .select('title slug description thumbnail category activePlayers totalVisits likes averageRating ratingCount maxPlayers publishedAt createdAt creatorUsername creatorId')
    .populate('creatorId', 'username displayName avatar')
    .lean();
  res.json({
    items: games.map((g) => ({
      id: String(g._id),
      title: g.title,
      slug: g.slug,
      description: g.description,
      thumbnail: g.thumbnail,
      category: g.category,
      activePlayers: g.activePlayers,
      totalVisits: g.totalVisits,
      likes: g.likes.length,
      averageRating: g.averageRating,
      ratingCount: g.ratingCount,
      maxPlayers: g.maxPlayers,
      creator: g.creatorId,
      createdAt: g.createdAt,
    })),
  });
});

export const searchUsers = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) {
    res.json({ items: [] });
    return;
  }
  const users = await User.find({
    status: 'active',
    $or: [
      { usernameLower: { $regex: escapeRegex(q.toLowerCase()) } },
      { displayName: { $regex: escapeRegex(q), $options: 'i' } },
    ],
  })
    .select('username displayName avatar bio followers role stats createdAt badges')
    .limit(20)
    .lean();
  res.json({
    items: users.map((u) => ({
      ...publicUserShape(u as unknown as Record<string, unknown>),
      followers: u.followers.length,
    })),
  });
});

export const getRecentlyPlayed = asyncHandler(async (req, res) => {
  const { GameSession } = await import('../models/Server.js');
  const sessions = await GameSession.find({ userId: req.user!._id, status: { $ne: 'kicked' } })
    .sort({ joinedAt: -1 })
    .limit(30)
    .select('gameId joinedAt')
    .lean();
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const s of sessions) {
    const id = String(s.gameId);
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
    if (ids.length >= 8) break;
  }
  const games = await Game.find({ _id: { $in: ids }, status: 'published' })
    .select('title slug description thumbnail category activePlayers totalVisits likes averageRating ratingCount maxPlayers publishedAt createdAt creatorUsername creatorId')
    .populate('creatorId', 'username displayName avatar')
    .lean();
  const ordered = ids
    .map((id) => games.find((g) => String(g._id) === id))
    .filter(Boolean)
    .map((g) => ({
      id: String(g!._id),
      title: g!.title,
      slug: g!.slug,
      description: g!.description,
      thumbnail: g!.thumbnail,
      category: g!.category,
      activePlayers: g!.activePlayers,
      totalVisits: g!.totalVisits,
      likes: g!.likes.length,
      averageRating: g!.averageRating,
      ratingCount: g!.ratingCount,
      maxPlayers: g!.maxPlayers,
      creator: g!.creatorId,
      createdAt: g!.createdAt,
    }));
  res.json({ items: ordered });
});

export const listUserGames = asyncHandler(async (req, res) => {
  const games = await Game.find({ creatorId: req.params.id, status: { $in: ['published', 'unpublished'] } })
    .select('title slug thumbnail category activePlayers totalVisits likes averageRating status visibility publishedAt')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({
    items: games.map((g) => ({ ...g, id: String(g._id), _id: undefined })),
  });
});

export { findUser };
