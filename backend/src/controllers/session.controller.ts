import { GameServer } from '../models/Server.js';
import { Game } from '../models/Game.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { createGameInstance, joinGame, leaveGame, listServers } from '../services/matchmaking.service.js';

export const joinGameHandler = asyncHandler(async (req, res) => {
  const user = req.user!;
  const result = await joinGame({
    gameId: req.params.id,
    userId: String(user._id),
    username: user.username,
    role: user.role,
    inviteCode: (req.body.inviteCode as string | undefined)?.trim().toUpperCase(),
    instanceId: (req.body.instanceId as string | undefined) || undefined,
    isPrivate: Boolean(req.body.private),
  });
  res.json(result);
});

export const leaveGameHandler = asyncHandler(async (req, res) => {
  const { instanceId } = req.body as { instanceId?: string };
  if (!instanceId) throw ApiError.badRequest('instanceId is required');
  await leaveGame({ userId: String(req.user!._id), instanceId });
  res.json({ ok: true });
});

export const getServers = asyncHandler(async (req, res) => {
  const game = await Game.findById(req.params.id).select('_id');
  if (!game) throw ApiError.notFound('Game not found');
  const servers = await listServers(req.params.id, req.authUserId);
  res.json({ items: servers });
});

export const createPrivateServer = asyncHandler(async (req, res) => {
  const game = await Game.findOne({ _id: req.params.id, status: 'published' });
  if (!game) throw ApiError.notFound('Published game not found');
  const server = await createGameInstance({
    gameId: req.params.id,
    createdBy: String(req.user!._id),
    isPrivate: true,
    maxPlayers: game.maxPlayers,
    region: game.region,
  });
  res.status(201).json({ server });
});

export const joinByCode = asyncHandler(async (req, res) => {
  const code = String(req.body.code ?? '').trim().toUpperCase();
  if (!code) throw ApiError.badRequest('Invite code is required');
  const server = await GameServer.findOne({ inviteCode: code, status: 'online' });
  if (!server) throw ApiError.notFound('Invite code is invalid or the server has closed');
  const result = await joinGame({
    gameId: String(server.gameId),
    userId: String(req.user!._id),
    username: req.user!.username,
    role: req.user!.role,
    inviteCode: code,
  });
  res.json(result);
});
