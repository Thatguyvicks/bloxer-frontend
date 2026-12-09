import mongoose, { type FilterQuery, type Types } from 'mongoose';
import { Game, type IGame } from '../models/Game.js';
import { GameSession } from '../models/Server.js';
import { User } from '../models/User.js';
import { escapeRegex, parsePagination } from '../utils/ids.js';
import { ApiError } from '../utils/http.js';
import { cacheGet, cacheSet } from '../config/redis.js';
import { fallbackThumbnail } from '../utils/thumbnail.js';
import type { GameCardDTO, Paginated } from '@bloxer/shared';

type LeanGame = IGame & { _id: Types.ObjectId };

export function serializeGameCard(game: LeanGame, viewerId?: string): GameCardDTO {
  const creator = game.creatorId as unknown as {
    _id?: Types.ObjectId;
    username?: string;
    displayName?: string;
    avatar?: string;
  };
  return {
    id: String(game._id),
    slug: game.slug,
    title: game.title,
    description: game.description,
    thumbnail: game.thumbnail || fallbackThumbnail(game.title, game.category),
    category: game.category,
    creator: {
      id: String(creator?._id ?? game.creatorId),
      username: creator?.username ?? game.creatorUsername,
      displayName: creator?.displayName ?? game.creatorUsername,
      avatar: creator?.avatar ?? '',
    },
    activePlayers: game.activePlayers,
    totalVisits: game.totalVisits,
    likes: game.likes?.length ?? 0,
    favorites: game.favorites?.length ?? 0,
    averageRating: Math.round((game.averageRating ?? 0) * 10) / 10,
    ratingCount: game.ratingCount ?? 0,
    maxPlayers: game.maxPlayers,
    publishedAt: game.publishedAt?.toISOString(),
    createdAt: game.createdAt.toISOString(),
    featured: game.featured,
    ...(viewerId
      ? {
          liked: game.likes?.some((id) => String(id) === viewerId),
          favorited: game.favorites?.some((id) => String(id) === viewerId),
        }
      : {}),
  } as GameCardDTO;
}

const cardSelect =
  'title slug description thumbnail category creatorId creatorUsername activePlayers totalVisits likes favorites averageRating ratingCount maxPlayers publishedAt createdAt featured';

export interface DiscoveryOptions {
  q?: string;
  category?: string;
  creator?: string;
  sort?: string;
  players?: string;
  page?: number;
  pageSize?: number;
  viewerId?: string;
}

export async function discoverGames(opts: DiscoveryOptions): Promise<Paginated<GameCardDTO>> {
  const { page, pageSize, skip, limit } = parsePagination(opts as Record<string, unknown>);
  const filter: FilterQuery<IGame> = {
    status: 'published',
    visibility: 'public',
    'moderation.status': { $ne: 'removed' },
  };
  if (opts.category) filter.category = opts.category;
  if (opts.creator) {
    filter.$or = [
      { creatorUsername: { $regex: `^${escapeRegex(opts.creator)}`, $options: 'i' } },
    ];
  }
  if (opts.q) {
    const rx = new RegExp(escapeRegex(opts.q), 'i');
    const search = [{ title: rx }, { description: rx }, { creatorUsername: rx }, { tags: rx }];
    filter.$and = [{ $or: search }];
  }
  if (opts.players === 'single') filter.maxPlayers = 1;
  if (opts.players === 'multi') filter.maxPlayers = { $gt: 1 };

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    popular: { activePlayers: -1, totalVisits: -1 },
    newest: { publishedAt: -1 },
    rating: { averageRating: -1, ratingCount: -1 },
    visits: { totalVisits: -1 },
    trending: { trendScore: -1, totalVisits: -1 },
    likes: { 'likes_count': -1 },
  };
  const sort = sortMap[opts.sort ?? 'popular'] ?? sortMap.popular;

  const [docs, total] = await Promise.all([
    Game.find(filter)
      .select(cardSelect)
      .populate('creatorId', 'username displayName avatar')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Game.countDocuments(filter),
  ]);

  return {
    items: docs.map((d) => serializeGameCard(d as unknown as LeanGame, opts.viewerId)),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getPopularGames(limit = 12, viewerId?: string) {
  const docs = await Game.find({ status: 'published', visibility: 'public', 'moderation.status': { $ne: 'removed' } })
    .select(cardSelect)
    .populate('creatorId', 'username displayName avatar')
    .sort({ activePlayers: -1, totalVisits: -1 })
    .limit(limit)
    .lean();
  return docs.map((d) => serializeGameCard(d as unknown as LeanGame, viewerId));
}

export async function getTrendingGames(limit = 8, viewerId?: string) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const agg = await Game.aggregate([
    { $match: { status: 'published', visibility: 'public', 'moderation.status': { $ne: 'removed' } } },
    {
      $lookup: {
        from: 'gamesessions',
        let: { gameId: '$_id' },
        pipeline: [
          { $match: { $expr: { $eq: ['$gameId', '$$gameId'] }, joinedAt: { $gte: since } } },
          { $count: 'count' },
        ],
        as: 'recent',
      },
    },
    {
      $addFields: {
        recentSessions: { $ifNull: [{ $arrayElemAt: ['$recent.count', 0] }, 0] },
      },
    },
    {
      $addFields: {
        likesCount: {
          $cond: [
            { $isArray: '$likes' },
            { $size: '$likes' },
            { $convert: { input: '$likes', to: 'double', onError: 0, onNull: 0 } },
          ],
        },
        activePlayerCount: { $convert: { input: '$activePlayers', to: 'double', onError: 0, onNull: 0 } },
      },
    },
    {
      $addFields: {
        score: { $add: [{ $multiply: ['$recentSessions', 3] }, '$activePlayerCount', { $multiply: ['$likesCount', 0.5] }] },
      },
    },
    { $sort: { score: -1, totalVisits: -1 } },
    { $limit: limit },
    {
      $project: {
        title: 1, slug: 1, description: 1, thumbnail: 1, category: 1, creatorId: 1, creatorUsername: 1,
        activePlayers: 1, totalVisits: 1, likes: 1, favorites: 1, averageRating: 1, ratingCount: 1,
        maxPlayers: 1, publishedAt: 1, createdAt: 1, featured: 1,
      },
    },
  ]);
  return agg.map((d) => serializeGameCard(d as LeanGame, viewerId));
}

export async function getRecommendedGames(userId: string, limit = 8): Promise<GameCardDTO[]> {
  const cacheKey = `recs:${userId}`;
  const cached = await cacheGet<GameCardDTO[]>(cacheKey);
  if (cached) return cached;

  const [recent, favorites] = await Promise.all([
    GameSession.find({ userId: new mongoose.Types.ObjectId(userId) }).sort({ joinedAt: -1 }).limit(20).select('gameId').lean(),
    User.findById(userId).select('favorites').lean(),
  ]);
  const playedIds = recent.map((r) => r.gameId);
  const favIds = (favorites?.favorites ?? []).filter((id) => !playedIds.some((p) => String(p) === String(id)));
  const games = await Game.find({ _id: { $in: [...playedIds.slice(0, 5), ...favIds.slice(0, 5)] } }).select('category').lean();
  const categories = Array.from(new Set(games.map((g) => g.category)));

  const filter: FilterQuery<IGame> = {
    status: 'published',
    visibility: 'public',
    'moderation.status': { $ne: 'removed' },
  };
  if (categories.length) filter.category = { $in: categories };

  let docs = await Game.find(filter)
    .select(cardSelect)
    .populate('creatorId', 'username displayName avatar')
    .sort({ trendScore: -1, averageRating: -1, totalVisits: -1 })
    .limit(limit * 2)
    .lean();

  docs = docs.filter((d) => !playedIds.some((p) => String(p) === String(d._id))).slice(0, limit);
  if (docs.length < limit) {
    const fallback = await Game.find({
      status: 'published',
      visibility: 'public',
      _id: { $nin: [...playedIds, ...docs.map((d) => d._id)] },
    })
      .select(cardSelect)
      .populate('creatorId', 'username displayName avatar')
      .sort({ activePlayers: -1 })
      .limit(limit - docs.length)
      .lean();
    docs = [...docs, ...fallback];
  }
  const result = docs.map((d) => serializeGameCard(d as unknown as LeanGame, userId));
  await cacheSet(cacheKey, result, 60);
  return result;
}

export async function getGameDetail(idOrSlug: string, viewerId?: string) {
  const isId = /^[a-f0-9]{24}$/i.test(idOrSlug);
  const game = await Game.findOne(isId ? { _id: idOrSlug } : { slug: idOrSlug })
    .populate('creatorId', 'username displayName avatar bio followers stats badges role createdAt')
    .lean();
  if (!game) throw ApiError.notFound('Game not found');
  if (game.status !== 'published' || game.moderation?.status === 'removed') {
    if (!viewerId || String(game.creatorId?._id ?? game.creatorId) !== viewerId) {
      throw ApiError.notFound('Game not found');
    }
  }
  const creator = game.creatorId as unknown as Record<string, unknown>;
  const related = await Game.find({
    _id: { $ne: game._id },
    category: game.category,
    status: 'published',
    visibility: 'public',
  })
    .select(cardSelect)
    .populate('creatorId', 'username displayName avatar')
    .sort({ activePlayers: -1 })
    .limit(6)
    .lean();

  return {
    ...serializeGameCard(game as unknown as LeanGame, viewerId),
    scene: game.scene,
    settings: game.settings,
    items: game.items,
    tags: game.tags,
    ageRating: game.ageRating,
    allowPrivateServers: game.allowPrivateServers,
    moderation: { status: game.moderation?.status },
    liked: viewerId ? (game.likes ?? []).some((id) => String(id) === viewerId) : false,
    favorited: viewerId ? (game.favorites ?? []).some((id) => String(id) === viewerId) : false,
    creator: {
      id: String(creator?._id ?? game.creatorId),
      username: creator?.username ?? game.creatorUsername,
      displayName: creator?.displayName ?? game.creatorUsername,
      avatar: creator?.avatar ?? '',
      bio: creator?.bio ?? '',
      followers: Array.isArray(creator?.followers) ? creator.followers.length : 0,
      games: (creator?.stats as { games?: number } | undefined)?.games ?? 0,
      totalVisits: (creator?.stats as { totalVisits?: number } | undefined)?.totalVisits ?? 0,
    },
    stats: {
      likes: game.likes?.length ?? 0,
      favorites: game.favorites?.length ?? 0,
      visits: game.totalVisits,
      rating: Math.round(game.averageRating * 10) / 10,
      ratingCount: game.ratingCount,
    },
    related: related.map((d) => serializeGameCard(d as unknown as LeanGame, viewerId)),
  };
}
