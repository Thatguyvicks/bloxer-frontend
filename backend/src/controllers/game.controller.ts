import mongoose from 'mongoose';
import vm from 'node:vm';
import { Game, Review, Category } from '../models/Game.js';
import { GameProject } from '../models/Project.js';
import { GamePurchase, CreatorEarning } from '../models/Economy.js';
import { User } from '../models/User.js';
import { getSettings, Notification } from '../models/Social.js';
import { GameSession } from '../models/Server.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { discoverGames, getGameDetail, getPopularGames, getRecommendedGames, getTrendingGames, serializeGameCard } from '../services/game.service.js';
import { createNotification } from '../services/notifications.service.js';
import { audit } from '../utils/audit.js';
import { slugify } from '../utils/ids.js';
import { INITIAL_SCENE, DEFAULT_GAME_SETTINGS, KENNEY_ASSETS, normalizeKenneyScene } from '@bloxer/shared';
import type { SceneData } from '@bloxer/shared';
import { createNotification as notify } from '../services/notifications.service.js';

export const listGames = asyncHandler(async (req, res) => {
  const q = req.query as Record<string, string>;
  const result = await discoverGames({
    q: q.q,
    category: q.category,
    creator: q.creator,
    sort: q.sort,
    players: q.players,
    page: Number(q.page) || 1,
    pageSize: Number(q.pageSize) || 24,
    viewerId: req.authUserId,
  });
  res.json(result);
});

export const homeFeed = asyncHandler(async (req, res) => {
  const [settings, popular, trending, recommended] = await Promise.all([
    getSettings(),
    getPopularGames(12, req.authUserId),
    getTrendingGames(8, req.authUserId),
    req.authUserId ? getRecommendedGames(req.authUserId, 8) : Promise.resolve([]),
  ]);
  let featured = await Game.find({
    _id: { $in: settings?.featuredGames ?? [] },
    status: 'published',
    visibility: 'public',
  })
    .select('title slug description thumbnail category creatorId creatorUsername activePlayers totalVisits likes favorites averageRating ratingCount maxPlayers publishedAt createdAt featured')
    .populate('creatorId', 'username displayName avatar')
    .limit(6)
    .lean();
  if (featured.length === 0) {
    featured = await Game.find({ status: 'published', visibility: 'public', 'moderation.status': { $ne: 'removed' } })
      .select('title slug description thumbnail category creatorId creatorUsername activePlayers totalVisits likes favorites averageRating ratingCount maxPlayers publishedAt createdAt featured')
      .populate('creatorId', 'username displayName avatar')
      .sort({ featured: -1, totalVisits: -1 })
      .limit(5)
      .lean();
  }
  const categories = await Category.find({ active: true }).sort({ order: 1 }).lean();
  res.json({
    featured: featured.map((g) => serializeGameCard(g as never, req.authUserId)),
    popular,
    trending,
    recommended,
    categories: categories.map((c) => ({ name: c.name, slug: c.slug, icon: c.icon, color: c.color })),
    stats: {
      games: await Game.countDocuments({ status: 'published' }),
      players: await Game.aggregate([{ $match: { status: 'published' } }, { $group: { _id: null, total: { $sum: '$activePlayers' } } }]).then((r) => r[0]?.total ?? 0),
    },
  });
});

export const getGame = asyncHandler(async (req, res) => {
  const detail = await getGameDetail(req.params.id, req.authUserId);
  const servers = await (await import('../services/matchmaking.service.js')).listServers(detail.id, req.authUserId);
  res.json({ ...detail, scene: normalizeKenneyScene(detail.scene), servers });
});

const thumbnailSvg = (title: string) => {
  const colors = ['#7c5cff', '#22d3ee', '#f472b6', '#f59e0b', '#34d399'];
  const color = colors[title.length % colors.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#12121c"/><stop offset="1" stop-color="${color}" stop-opacity="0.65"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="520" cy="80" r="140" fill="${color}" opacity="0.25"/><text x="32" y="310" fill="white" font-family="sans-serif" font-size="34" font-weight="700">${title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .slice(0, 30)}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
};

export const createGame = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { projectId, title, description, category } = req.body as {
    projectId?: string;
    title?: string;
    description?: string;
    category?: string;
  };
  let project = null;
  if (projectId) {
    project = await GameProject.findOne({ _id: projectId, ownerId: user._id });
    if (!project) throw ApiError.notFound('Project not found');
  }
  const gameTitle = title ?? project?.title;
  if (!gameTitle) throw ApiError.badRequest('A title or project is required');
  const baseSlug = slugify(gameTitle);
  let slug = baseSlug;
  let attempt = 0;
  while (await Game.exists({ slug })) {
    attempt += 1;
    slug = `${baseSlug}-${attempt + 1}`;
  }
  const scene = normalizeKenneyScene((project?.sceneData ?? structuredClone(INITIAL_SCENE)) as SceneData);
  const settings = project?.settings ?? DEFAULT_GAME_SETTINGS;
  const game = await Game.create({
    title: gameTitle,
    slug,
    description: description ?? project?.description ?? '',
    creatorId: user._id,
    creatorUsername: user.username,
    thumbnail: project?.thumbnail ?? thumbnailSvg(gameTitle),
    category: category ?? settings.category,
    status: 'draft',
    visibility: settings.visibility,
    maxPlayers: settings.maxPlayers,
    scene,
    settings,
    projectId: project?._id,
    projectVersion: project?.version ?? 1,
  });
  if (project && !project.publishedGameId) {
    project.publishedGameId = game._id;
    await project.save();
  }
  await User.updateOne({ _id: user._id }, { $inc: { 'stats.games': 1 } });
  res.status(201).json({ id: String(game._id), slug: game.slug, status: game.status });
});

export const getMyGames = asyncHandler(async (req, res) => {
  const games = await Game.find({ creatorId: req.user!._id })
    .select('title slug description thumbnail category status visibility activePlayers totalVisits likes favorites averageRating ratingCount maxPlayers publishedAt createdAt updatedAt items')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({
    items: games.map((g) => ({
      ...g,
      id: String(g._id),
      likes: g.likes.length,
      favorites: g.favorites.length,
      _id: undefined,
    })),
  });
});

export const updateGame = asyncHandler(async (req, res) => {
  const user = req.user!;
  const game = await Game.findOne({ _id: req.params.id, creatorId: user._id });
  if (!game) throw ApiError.notFound('Game not found or not yours');
  const body = req.body as Record<string, unknown>;
  const editable = [
    'title', 'description', 'thumbnail', 'category', 'visibility', 'maxPlayers',
    'ageRating', 'contentDeclarations', 'allowPrivateServers', 'tags', 'items',
  ];
  for (const key of editable) {
    if (body[key] !== undefined) {
      (game as unknown as Record<string, unknown>)[key] = body[key];
    }
  }
  if (typeof body.title === 'string' && body.title !== game.title) {
    const baseSlug = slugify(body.title);
    let slug = baseSlug;
    let i = 0;
    while (await Game.exists({ slug, _id: { $ne: game._id } })) {
      i += 1;
      slug = `${baseSlug}-${i + 1}`;
    }
    game.slug = slug;
  }
  if (body.maxPlayers !== undefined) {
    game.maxPlayers = Number(body.maxPlayers);
    if (game.scene?.world) game.scene.world.maxPlayers = game.maxPlayers;
  }
  game.settings = {
    ...game.settings,
    category: game.category,
    maxPlayers: game.maxPlayers,
    visibility: game.visibility,
    ageRating: game.ageRating,
    contentDeclarations: game.contentDeclarations,
    allowPrivateServers: game.allowPrivateServers,
    thumbnail: game.thumbnail,
  };
  await game.save();
  await audit(req, 'game.update', 'Game', String(game._id));
  res.json({ ok: true, game: { id: String(game._id), slug: game.slug } });
});

export const updateGameFromProject = asyncHandler(async (req, res) => {
  const user = req.user!;
  const game = await Game.findOne({ _id: req.params.id, creatorId: user._id });
  if (!game) throw ApiError.notFound('Game not found or not yours');
  const project = game.projectId ? await GameProject.findOne({ _id: game.projectId, ownerId: user._id }) : null;
  if (!project) throw ApiError.notFound('Linked project not found');
  const scene = normalizeKenneyScene(project.sceneData);
  validateSceneForPublish(scene);
  game.scene = scene;
  game.title = project.title;
  game.maxPlayers = project.settings.maxPlayers;
  game.category = project.settings.category;
  game.thumbnail = project.thumbnail || game.thumbnail;
  game.projectVersion = project.version;
  if (game.status === 'published') game.publishedAt = new Date();
  await game.save();
  await audit(req, 'game.update_from_project', 'Game', String(game._id), { version: project.version });
  res.json({ ok: true, version: project.version });
});

function validateSceneForPublish(scene: SceneData | undefined) {
  if (!scene || !Array.isArray(scene.objects) || scene.objects.length === 0) {
    throw ApiError.badRequest('Your game needs at least one object before it can be published');
  }
  if (!scene.spawn?.position) throw ApiError.badRequest('Set a spawn point before publishing');
  const hasSpawn = scene.objects.some((o) => o.tag === 'spawn' || o.kind === 'spawn');
  if (!hasSpawn) throw ApiError.badRequest('Add a spawn pad so players can join your game');
  if (scene.objects.length > 3000) throw ApiError.badRequest('Scene exceeds the 3000 object limit');
  const kenneyIds = new Set(KENNEY_ASSETS.map((asset) => asset.id));
  if (scene.world.gameMode !== '3d' || scene.objects.some((object) => object.visible && (!object.assetId || !kenneyIds.has(object.assetId)))) {
    throw ApiError.badRequest('Every visible game object must use a Kenney model in a 3D scene. Open the project in Studio and save the Kenney conversion before publishing.');
  }
  for (const script of scene.scripts ?? []) {
    try {
      new vm.Script(script.code, { filename: script.name });
    } catch (err) {
      throw ApiError.badRequest(`Script "${script.name}" has a syntax error: ${(err as Error).message}`);
    }
  }
}

export const publishGame = asyncHandler(async (req, res) => {
  const user = req.user!;
  const game = await Game.findOne({ _id: req.params.id, creatorId: user._id });
  if (!game) throw ApiError.notFound('Game not found or not yours');
  const project = game.projectId ? await GameProject.findOne({ _id: game.projectId, ownerId: user._id }) : null;
  const body = req.body as Record<string, unknown>;
  const scene = normalizeKenneyScene((project?.sceneData ?? game.scene) as SceneData);
  validateSceneForPublish(scene);
  game.scene = scene;
  if (project) {
    game.projectVersion = project.version;
    game.title = project.title || game.title;
  }
  game.title = String(body.title ?? game.title).slice(0, 80);
  game.description = String(body.description ?? game.description);
  if (!game.description || game.description.length < 10) {
    throw ApiError.badRequest('Add a description of at least 10 characters');
  }
  game.thumbnail = String(body.thumbnail ?? game.thumbnail ?? '');
  if (!game.thumbnail) throw ApiError.badRequest('A thumbnail is required');
  game.category = String(body.category ?? game.category);
  game.maxPlayers = Number(body.maxPlayers ?? game.maxPlayers);
  game.visibility = (body.visibility as typeof game.visibility) ?? game.visibility;
  game.ageRating = (body.ageRating as typeof game.ageRating) ?? game.ageRating;
  game.contentDeclarations = (body.contentDeclarations as string[]) ?? game.contentDeclarations;
  game.allowPrivateServers = body.allowPrivateServers !== undefined ? Boolean(body.allowPrivateServers) : game.allowPrivateServers;
  game.region = String(body.region ?? game.region ?? 'auto');
  game.status = 'published';
  game.moderation = { status: 'clean' };
  if (!game.publishedAt) game.publishedAt = new Date();
  game.tags = Array.from(new Set([game.category.toLowerCase(), ...(game.tags ?? [])])).slice(0, 10);
  if (game.maxPlayers < 1 || game.maxPlayers > 100) throw ApiError.badRequest('Max players must be between 1 and 100');
  await game.save();
  if (project) {
    project.publishedGameId = game._id;
    await project.save();
  }
  const followers = await User.find({ following: user._id }).select('_id').lean();
  await Promise.all(
    followers.slice(0, 200).map((f) =>
      createNotification({
        userId: String(f._id),
        type: 'publication',
        title: 'New game published',
        message: `${user.username} published ${game.title}.`,
        link: `/game/${game.slug}`,
      }),
    ),
  );
  await createNotification({
    userId: String(user._id),
    type: 'publication',
    title: 'Game published',
    message: `${game.title} is now live in the Bloxer directory.`,
    link: `/game/${game.slug}`,
  });
  await audit(req, 'game.publish', 'Game', String(game._id), { title: game.title });
  res.json({ ok: true, gameId: String(game._id), slug: game.slug, status: game.status });
});

export const unpublishGame = asyncHandler(async (req, res) => {
  const game = await Game.findOne({ _id: req.params.id, creatorId: req.user!._id });
  if (!game) throw ApiError.notFound('Game not found or not yours');
  game.status = 'unpublished';
  await game.save();
  await audit(req, 'game.unpublish', 'Game', String(game._id));
  res.json({ ok: true, status: game.status });
});

export const deleteGame = asyncHandler(async (req, res) => {
  const game = await Game.findOne({ _id: req.params.id, creatorId: req.user!._id });
  if (!game) throw ApiError.notFound('Game not found or not yours');
  game.status = 'removed';
  game.moderation = { status: 'removed', note: 'Deleted by creator' };
  await game.save();
  await User.updateOne({ _id: req.user!._id }, { $inc: { 'stats.games': -1 } });
  await audit(req, 'game.delete', 'Game', String(game._id));
  res.json({ ok: true });
});

export const likeGame = asyncHandler(async (req, res) => {
  const game = await Game.findById(req.params.id);
  if (!game) throw ApiError.notFound('Game not found');
  const user = req.user!;
  const already = game.likes.some((id) => String(id) === String(user._id));
  if (already) {
    res.json({ liked: true, likes: game.likes.length });
    return;
  }
  await Game.updateOne({ _id: game._id }, { $addToSet: { likes: user._id } });
  if (String(game.creatorId) !== String(user._id)) {
    await User.updateOne({ _id: game.creatorId }, { $inc: { 'stats.totalLikes': 1 } });
    await createNotification({
      userId: String(game.creatorId),
      type: 'game_like',
      title: 'Your game was liked',
      message: `${user.username} liked ${game.title}.`,
      link: `/game/${game.slug}`,
    });
  }
  const updated = await Game.findById(game._id).select('likes').lean();
  res.json({ liked: true, likes: updated?.likes.length ?? game.likes.length + 1 });
});

export const unlikeGame = asyncHandler(async (req, res) => {
  const game = await Game.findById(req.params.id);
  if (!game) throw ApiError.notFound('Game not found');
  const had = game.likes.some((id) => String(id) === String(req.user!._id));
  await Game.updateOne({ _id: game._id }, { $pull: { likes: req.user!._id } });
  if (had && String(game.creatorId) !== String(req.user!._id)) {
    await User.updateOne({ _id: game.creatorId }, { $inc: { 'stats.totalLikes': -1 } });
  }
  const updated = await Game.findById(game._id).select('likes').lean();
  res.json({ liked: false, likes: updated?.likes.length ?? 0 });
});

export const favoriteGame = asyncHandler(async (req, res) => {
  const game = await Game.findById(req.params.id).select('title slug favorites');
  if (!game) throw ApiError.notFound('Game not found');
  await Game.updateOne({ _id: game._id }, { $addToSet: { favorites: req.user!._id } });
  await User.updateOne({ _id: req.user!._id }, { $addToSet: { favorites: game._id } });
  const updated = await Game.findById(game._id).select('favorites').lean();
  res.json({ favorited: true, favorites: updated?.favorites.length ?? 0 });
});

export const unfavoriteGame = asyncHandler(async (req, res) => {
  const game = await Game.findById(req.params.id).select('favorites');
  if (!game) throw ApiError.notFound('Game not found');
  await Game.updateOne({ _id: game._id }, { $pull: { favorites: req.user!._id } });
  await User.updateOne({ _id: req.user!._id }, { $pull: { favorites: game._id } });
  const updated = await Game.findById(game._id).select('favorites').lean();
  res.json({ favorited: false, favorites: updated?.favorites.length ?? 0 });
});

export const listReviews = asyncHandler(async (req, res) => {
  const game = await Game.findOne(/^[a-f0-9]{24}$/i.test(req.params.id) ? { _id: req.params.id } : { slug: req.params.id }).select('_id');
  if (!game) throw ApiError.notFound('Game not found');
  const reviews = await Review.find({ gameId: game._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .populate('userId', 'username displayName avatar')
    .lean();
  res.json({
    items: reviews.map((r) => ({
      id: String(r._id),
      rating: r.rating,
      text: r.text,
      createdAt: r.createdAt,
      user: r.userId,
    })),
  });
});

export const reviewGame = asyncHandler(async (req, res) => {
  const game = await Game.findById(req.params.id);
  if (!game) throw ApiError.notFound('Game not found');
  if (String(game.creatorId) === String(req.user!._id)) throw ApiError.badRequest('You cannot review your own game');
  const { rating, text } = req.body as { rating: number; text?: string };
  await Review.findOneAndUpdate(
    { gameId: game._id, userId: req.user!._id },
    { $set: { rating, text: text ?? '' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const agg = await Review.aggregate([
    { $match: { gameId: game._id } },
    { $group: { _id: null, sum: { $sum: '$rating' }, count: { $sum: 1 } } },
  ]);
  const sum = agg[0]?.sum ?? 0;
  const count = agg[0]?.count ?? 0;
  await Game.updateOne(
    { _id: game._id },
    { $set: { ratingSum: sum, ratingCount: count, averageRating: count ? sum / count : 0 } },
  );
  await createNotification({
    userId: String(game.creatorId),
    type: 'game_comment',
    title: 'New review',
    message: `${req.user!.username} rated ${game.title} ${rating}/5.`,
    link: `/game/${game.slug}`,
  });
  res.json({ ok: true, rating: count ? sum / count : 0, ratingCount: count });
});

export const getGameAnalytics = asyncHandler(async (req, res) => {
  const game = await Game.findOne({ _id: req.params.id, creatorId: req.user!._id });
  if (!game) throw ApiError.notFound('Game not found or not yours');
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [sessions, purchases, earnings, daily] = await Promise.all([
    GameSession.countDocuments({ gameId: game._id, joinedAt: { $gte: since } }),
    GamePurchase.find({ gameId: game._id, createdAt: { $gte: since } }).lean(),
    CreatorEarning.find({ gameId: game._id }).lean(),
    GameSession.aggregate([
      { $match: { gameId: game._id, joinedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$joinedAt' } },
          sessions: { $sum: 1 },
          players: { $addToSet: '$userId' },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { date: '$_id', sessions: 1, players: { $size: '$players' } } },
    ]),
  ]);
  const unique = await GameSession.distinct('userId', { gameId: game._id, joinedAt: { $gte: since } });
  res.json({
    game: { id: String(game._id), title: game.title, slug: game.slug, status: game.status },
    totals: {
      visits: game.totalVisits,
      sessionsLast30: sessions,
      uniquePlayersLast30: unique.length,
      likes: game.likes.length,
      favorites: game.favorites.length,
      rating: game.averageRating,
      purchases: purchases.length,
      revenueNgn: Math.round(purchases.reduce((a, p) => a + p.ngnValue, 0) * 100) / 100,
      earningsNgn: Math.round(earnings.reduce((a, e) => a + e.netAmount, 0) * 100) / 100,
    },
    daily,
    recentPurchases: purchases.slice(-10).map((p) => ({ itemName: p.itemName, amount: p.amount, ngnValue: p.ngnValue, createdAt: p.createdAt })),
  });
});

export const reportGame = asyncHandler(async (req, res) => {
  const { Report } = await import('../models/Social.js');
  const { reason, description } = req.body as { reason: string; description: string };
  const game = await Game.findById(req.params.id).select('_id creatorId reportCount');
  if (!game) throw ApiError.notFound('Game not found');
  await Report.create({
    reporterId: req.user!._id,
    gameId: game._id,
    reason,
    description,
    status: 'open',
  });
  await Game.updateOne({ _id: game._id }, { $inc: { reportCount: 1 }, $set: { 'moderation.status': 'flagged' } });
  await audit(req, 'game.report', 'Game', String(game._id), { reason });
  res.status(201).json({ ok: true, message: 'Report submitted for moderator review' });
});

export const featuredGames = asyncHandler(async (req, res) => {
  const settings = await getSettings();
  const games = await Game.find({ _id: { $in: settings?.featuredGames ?? [] }, status: 'published' })
    .select('title slug description thumbnail category creatorId creatorUsername activePlayers totalVisits likes favorites averageRating ratingCount maxPlayers publishedAt createdAt featured')
    .populate('creatorId', 'username displayName avatar')
    .lean();
  res.json({ items: games.map((g) => serializeGameCard(g as never, req.authUserId)) });
});
