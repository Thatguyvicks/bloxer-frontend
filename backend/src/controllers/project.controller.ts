import vm from 'node:vm';
import { GameProject, GameVersion } from '../models/Project.js';
import { Game } from '../models/Game.js';
import { User } from '../models/User.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { audit } from '../utils/audit.js';
import { slugify } from '../utils/ids.js';
import { createNotification } from '../services/notifications.service.js';
import { normalizeKenneyScene } from '@bloxer/shared';
import type { SceneData, GameSettingsData } from '@bloxer/shared';

async function ownedProject(id: string, userId: string) {
  const project = await GameProject.findOne({ _id: id, ownerId: userId });
  if (!project) throw ApiError.notFound('Project not found');
  return project;
}

export const listProjects = asyncHandler(async (req, res) => {
  const projects = await GameProject.find({ ownerId: req.user!._id })
    .select('title description thumbnail version publishedGameId lastSavedAt updatedAt settings')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({
    items: projects.map((p) => ({
      id: String(p._id),
      title: p.title,
      description: p.description,
      thumbnail: p.thumbnail,
      version: p.version,
      publishedGameId: p.publishedGameId,
      lastSavedAt: p.lastSavedAt,
      updatedAt: p.updatedAt,
      category: p.settings?.category,
    })),
  });
});

export const createProject = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { title, description, sceneData, settings } = req.body as { title: string; description?: string; sceneData?: SceneData; settings?: GameSettingsData };
  if (user.role === 'player') {
    user.role = 'creator';
    user.creatorSince = user.creatorSince ?? new Date();
    await user.save();
  }
  const project = await GameProject.create({
    ownerId: user._id,
    title,
    description: description ?? '',
    ...(sceneData ? { sceneData: normalizeKenneyScene(sceneData) } : {}),
    ...(settings ? { settings } : {}),
  });
  const version = await GameVersion.create({
    projectId: project._id,
    versionNumber: project.version,
    label: 'Initial version',
    sceneSnapshot: project.sceneData,
    settingsSnapshot: project.settings,
    createdBy: user._id,
  });
  res.status(201).json({
    id: String(project._id),
    title: project.title,
    version: project.version,
    versionId: String(version._id),
  });
});

export const getProject = asyncHandler(async (req, res) => {
  const project = await ownedProject(req.params.id, String(req.user!._id));
  res.json({
    id: String(project._id),
    title: project.title,
    description: project.description,
    thumbnail: project.thumbnail,
    sceneData: normalizeKenneyScene(project.sceneData),
    settings: project.settings,
    version: project.version,
    publishedGameId: project.publishedGameId,
    lastSavedAt: project.lastSavedAt,
    autosave: project.autosave,
    aiMemory: project.aiMemory,
    updatedAt: project.updatedAt,
  });
});

function assertSceneBudget(scene: SceneData) {
  if (scene.objects.length > 3000) throw ApiError.badRequest('Maximum 3000 objects per scene');
  if (scene.rules.length > 200) throw ApiError.badRequest('Maximum 200 logic rules');
  if (scene.scripts.length > 25) throw ApiError.badRequest('Maximum 25 scripts');
  for (const script of scene.scripts) {
    if (script.code.length > 20000) throw ApiError.badRequest(`Script ${script.name} is too large`);
    try {
      new vm.Script(script.code, { filename: script.name });
    } catch (err) {
      throw ApiError.badRequest(`Script ${script.name} has a syntax error: ${(err as Error).message}`);
    }
  }
}

export const updateProject = asyncHandler(async (req, res) => {
  let project = await ownedProject(req.params.id, String(req.user!._id));
  const body = req.body as {
    title?: string;
    description?: string;
    thumbnail?: string;
    sceneData?: SceneData;
    settings?: GameSettingsData;
    autosave?: boolean;
    expectedVersion?: number;
  };
  if (body.title !== undefined) project.title = body.title;
  if (body.description !== undefined) project.description = body.description;
  if (body.thumbnail !== undefined) project.thumbnail = body.thumbnail;
  if (body.autosave !== undefined) project.autosave = body.autosave;
  if (body.sceneData) {
    assertSceneBudget(body.sceneData);
    project.sceneData = normalizeKenneyScene(body.sceneData);
  }
  if (body.settings) project.settings = body.settings;
  const savedAt = new Date();
  if (body.expectedVersion !== undefined) {
    const saved = await GameProject.findOneAndUpdate(
      { _id: project._id, ownerId: req.user!._id, version: body.expectedVersion },
      { $set: {
        title: project.title,
        description: project.description,
        thumbnail: project.thumbnail,
        sceneData: project.sceneData,
        settings: project.settings,
        autosave: project.autosave,
        lastSavedAt: savedAt,
      }, $inc: { version: 1 } },
      { new: true, runValidators: true },
    );
    if (!saved) throw ApiError.conflict('This project changed on the server. Reload the latest version or explicitly save your local draft over it.');
    project = saved;
  } else {
    project.version += 1;
    project.lastSavedAt = savedAt;
    await project.save();
  }

  if (body.sceneData) {
    await GameVersion.create({
      projectId: project._id,
      versionNumber: project.version,
      label: 'Autosave',
      sceneSnapshot: project.sceneData,
      settingsSnapshot: project.settings,
      createdBy: req.user!._id,
    });
    const count = await GameVersion.countDocuments({ projectId: project._id });
    if (count > 30) {
      const oldest = await GameVersion.find({ projectId: project._id }).sort({ versionNumber: 1 }).limit(count - 30).select('_id').lean();
      await GameVersion.deleteMany({ _id: { $in: oldest.map((v) => v._id) } });
    }
  }
  res.json({ version: project.version, lastSavedAt: project.lastSavedAt });
});

export const createVersion = asyncHandler(async (req, res) => {
  const project = await ownedProject(req.params.id, String(req.user!._id));
  const { label } = req.body as { label?: string };
  project.version += 1;
  project.lastSavedAt = new Date();
  await project.save();
  const version = await GameVersion.create({
    projectId: project._id,
    versionNumber: project.version,
    label: label || `Version ${project.version}`,
    sceneSnapshot: project.sceneData,
    settingsSnapshot: project.settings,
    createdBy: req.user!._id,
  });
  res.status(201).json({ id: String(version._id), versionNumber: version.versionNumber });
});

export const listVersions = asyncHandler(async (req, res) => {
  const project = await ownedProject(req.params.id, String(req.user!._id));
  const versions = await GameVersion.find({ projectId: project._id })
    .select('versionNumber label createdAt')
    .sort({ versionNumber: -1 })
    .limit(50)
    .lean();
  res.json({
    current: project.version,
    items: versions.map((v) => ({
      id: String(v._id),
      versionNumber: v.versionNumber,
      label: v.label,
      createdAt: v.createdAt,
    })),
  });
});

export const restoreVersion = asyncHandler(async (req, res) => {
  const project = await ownedProject(req.params.id, String(req.user!._id));
  const { versionNumber } = req.body as { versionNumber: number };
  const version = await GameVersion.findOne({ projectId: project._id, versionNumber });
  if (!version) throw ApiError.notFound('Version not found');
  project.sceneData = version.sceneSnapshot;
  project.settings = version.settingsSnapshot;
  project.version += 1;
  project.lastSavedAt = new Date();
  await project.save();
  await GameVersion.create({
    projectId: project._id,
    versionNumber: project.version,
    label: `Restored from v${versionNumber}`,
    sceneSnapshot: version.sceneSnapshot,
    settingsSnapshot: version.settingsSnapshot,
    createdBy: req.user!._id,
  });
  await audit(req, 'project.restore', 'GameProject', String(project._id), { versionNumber });
  res.json({ version: project.version, sceneData: project.sceneData, settings: project.settings });
});

export const publishProject = asyncHandler(async (req, res) => {
  const user = req.user!;
  const project = await ownedProject(req.params.id, String(user._id));
  const body = req.body as {
    title: string;
    description: string;
    thumbnail: string;
    category: string;
    maxPlayers: number;
    visibility: 'public' | 'private' | 'friends';
    ageRating: 'all' | '13+' | '18+';
    contentDeclarations: string[];
    allowPrivateServers: boolean;
    region: string;
  };
  const scene = project.sceneData as SceneData;
  if (!scene?.objects?.length) throw ApiError.badRequest('Add at least one object before publishing');
  if (!scene.objects.some((o) => o.kind === 'spawn' || o.tag === 'spawn')) {
    throw ApiError.badRequest('Add a spawn pad before publishing');
  }
  assertSceneBudget(scene);

  project.title = body.title;
  project.description = body.description;
  project.thumbnail = body.thumbnail;
  project.settings = {
    ...project.settings,
    thumbnail: body.thumbnail,
    category: body.category,
    maxPlayers: body.maxPlayers,
    visibility: body.visibility,
    ageRating: body.ageRating,
    contentDeclarations: body.contentDeclarations ?? [],
    allowPrivateServers: body.allowPrivateServers ?? true,
    region: body.region ?? 'auto',
  };
  if (scene.world) scene.world.maxPlayers = body.maxPlayers;

  let game = project.publishedGameId ? await Game.findById(project.publishedGameId) : null;
  if (game && String(game.creatorId) !== String(user._id)) throw ApiError.forbidden('Game ownership mismatch');

  if (!game) {
    const baseSlug = slugify(body.title);
    let slug = baseSlug;
    let i = 0;
    while (await Game.exists({ slug })) {
      i += 1;
      slug = `${baseSlug}-${i + 1}`;
    }
    game = await Game.create({
      title: body.title,
      slug,
      description: body.description,
      creatorId: user._id,
      creatorUsername: user.username,
      thumbnail: body.thumbnail,
      category: body.category,
      status: 'published',
      visibility: body.visibility,
      maxPlayers: body.maxPlayers,
      scene,
      settings: project.settings,
      projectId: project._id,
      projectVersion: project.version,
      publishedAt: new Date(),
      ageRating: body.ageRating,
      contentDeclarations: body.contentDeclarations ?? [],
      allowPrivateServers: body.allowPrivateServers ?? true,
      region: body.region ?? 'auto',
      tags: [body.category.toLowerCase()],
    });
    project.publishedGameId = game._id;
    await User.updateOne({ _id: user._id }, { $inc: { 'stats.games': 1 } });
  } else {
    game.title = body.title;
    game.description = body.description;
    game.thumbnail = body.thumbnail;
    game.category = body.category;
    game.maxPlayers = body.maxPlayers;
    game.visibility = body.visibility;
    game.scene = scene;
    game.settings = project.settings;
    game.projectVersion = project.version;
    game.status = 'published';
    game.ageRating = body.ageRating;
    game.contentDeclarations = body.contentDeclarations ?? [];
    game.allowPrivateServers = body.allowPrivateServers ?? true;
    game.region = body.region ?? 'auto';
    game.publishedAt = game.publishedAt ?? new Date();
    game.moderation = { status: 'clean' };
  }
  await Promise.all([project.save(), game.save()]);

  const followers = await User.find({ following: user._id }).select('_id').limit(300).lean();
  await Promise.all([
    ...followers.map((f) =>
      createNotification({
        userId: String(f._id),
        type: 'publication',
        title: 'New game published',
        message: `${user.username} published ${game!.title}.`,
        link: `/game/${game!.slug}`,
      }),
    ),
    createNotification({
      userId: String(user._id),
      type: 'publication',
      title: 'Game is live',
      message: `${game.title} was published successfully.`,
      link: `/game/${game.slug}`,
    }),
  ]);
  await audit(req, 'project.publish', 'GameProject', String(project._id), { gameId: String(game._id) });
  res.json({ ok: true, gameId: String(game._id), slug: game.slug, version: project.version });
});

export const deleteProject = asyncHandler(async (req, res) => {
  const project = await ownedProject(req.params.id, String(req.user!._id));
  if (project.publishedGameId) {
    const game = await Game.findById(project.publishedGameId);
    if (game && game.status === 'published') {
      throw ApiError.conflict('Unpublish the linked game before deleting this project');
    }
  }
  await GameVersion.deleteMany({ projectId: project._id });
  await project.deleteOne();
  res.json({ ok: true });
});
