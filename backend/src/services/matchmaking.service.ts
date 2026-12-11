import mongoose from 'mongoose';
import { Game } from '../models/Game.js';
import { GameServer, type GameServerDocument } from '../models/Server.js';
import { GameSession } from '../models/Server.js';
import { ApiError } from '../utils/http.js';
import { normalizeKenneyScene } from '@bloxer/shared';
import { signInstanceToken } from '../utils/jwt.js';
import { inviteCode as makeInviteCode } from '../utils/ids.js';
import { gameServerPool, getEnv } from '../config/env.js';
import { createInstance as createEmbeddedInstance, removePlayer as removeEmbeddedPlayer } from '../game-servers/runtime.js';
import type { JoinResult, ServerInfo, Role } from '@bloxer/shared';

interface InternalInstance {
  instanceId: string;
  gameId: string;
  serverUrl: string;
  maxPlayers: number;
  currentPlayers?: number;
  inviteCode?: string | null;
  startedAt?: string;
}

function logJoin(stage: string, fields: Record<string, unknown>) {
  console.info(JSON.stringify({ level: 'info', event: 'game_join', stage, ...fields }));
}

function logJoinError(stage: string, fields: Record<string, unknown>, error: unknown) {
  const e = error as Error;
  console.error(JSON.stringify({
    level: 'error', event: 'game_join', stage, ...fields,
    error: { name: e?.name ?? 'Error', message: e?.message ?? String(error), stack: e?.stack },
  }));
}

function serverInfo(doc: {
  _id: mongoose.Types.ObjectId;
  instanceId: string;
  gameId: mongoose.Types.ObjectId;
  gameTitle: string;
  region: string;
  currentPlayers: number;
  maxPlayers: number;
  status: string;
  isPrivate: boolean;
  inviteCode?: string | null;
  createdAt: Date;
}): ServerInfo {
  return {
    id: String(doc._id),
    gameId: String(doc.gameId),
    instanceId: doc.instanceId,
    name: `${doc.gameTitle} · ${doc.instanceId.slice(-5)}`,
    region: doc.region,
    currentPlayers: doc.currentPlayers,
    maxPlayers: doc.maxPlayers,
    status: doc.status as ServerInfo['status'],
    isPrivate: doc.isPrivate,
    inviteCode: doc.isPrivate ? doc.inviteCode ?? null : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function createGameInstance(input: {
  gameId: string;
  createdBy?: string;
  isPrivate?: boolean;
  maxPlayers?: number;
  region?: string;
}): Promise<ServerInfo> {
  logJoin('instance_lookup_started', { gameId: input.gameId });
  let game;
  try {
    game = await Game.findOne({ _id: input.gameId, status: 'published', 'moderation.status': { $ne: 'removed' } });
  } catch (error) {
    logJoinError('instance_lookup_failed', { gameId: input.gameId }, error);
    throw error;
  }
  if (!game) throw ApiError.notFound('Published game not found');
  if (input.isPrivate && !game.allowPrivateServers) throw ApiError.forbidden('Private servers are disabled for this game');

  const maxPlayers = Math.max(
    1,
    Math.min(100, input.maxPlayers ?? game.maxPlayers ?? 20),
  );
  const invite = input.isPrivate ? makeInviteCode() : null;
  const embedded = getEnv().GAME_SERVER_EMBEDDED;
  const pool = embedded ? [] : gameServerPool();
  const target = embedded ? 'embedded' : pool[Math.floor(Math.random() * pool.length)];
  logJoin('instance_allocation_started', {
    gameId: String(game._id),
    target,
    poolSize: pool.length,
    embedded,
    region: input.region || getEnv().GAME_SERVER_REGION,
  });

  const payload = {
    gameId: String(game._id),
    gameTitle: game.title,
    maxPlayers,
    isPrivate: Boolean(input.isPrivate),
    inviteCode: invite,
    region: input.region && input.region !== 'auto' ? input.region : getEnv().GAME_SERVER_REGION,
    scene: normalizeKenneyScene(game.scene),
    createdBy: input.createdBy,
  };

  let data: InternalInstance;
  if (embedded) {
    // Single-service mode: the API process hosts the game server, so create the
    // instance in-process instead of calling an internal HTTP endpoint.
    try {
      data = await createEmbeddedInstance(payload);
    } catch (error) {
      logJoinError('instance_allocation_embedded_failed', { gameId: String(game._id) }, error);
      throw ApiError.unavailable('Could not start an embedded game server instance.');
    }
  } else {
    if (!target) {
      throw ApiError.unavailable('No game server is configured. Set GAME_SERVER_POOL or enable GAME_SERVER_EMBEDDED.');
    }
    let response: Response;
    try {
      response = await fetch(`${target.replace(/\/$/, '')}/internal/instances`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-game-server-secret': getEnv().GAME_SERVER_SECRET },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      logJoinError('instance_allocation_request_failed', { gameId: String(game._id), target, timeoutMs: 8000 }, error);
      throw ApiError.unavailable(
        'No game server is reachable. Start the game server process (npm run dev:game) or configure GAME_SERVER_POOL.',
      );
    }
    if (!response.ok) {
      let responseBody = '';
      try { responseBody = (await response.text()).slice(0, 2000); } catch { /* body unavailable */ }
      logJoin('instance_allocation_rejected', { gameId: String(game._id), target, status: response.status, statusText: response.statusText, responseBody });
      throw ApiError.unavailable(`Game server refused to create an instance (${response.status})`);
    }
    try {
      data = (await response.json()) as InternalInstance;
      if (!data?.instanceId || !data?.serverUrl) throw new Error('Game server response is missing instanceId or serverUrl');
    } catch (error) {
      logJoinError('instance_response_invalid', { gameId: String(game._id), target, status: response.status }, error);
      throw ApiError.unavailable('Game server returned invalid instance information');
    }
  }
  logJoin('instance_started', { gameId: String(game._id), target, instanceId: data.instanceId, serverUrl: data.serverUrl });
  let doc;
  try {
    doc = await GameServer.findOneAndUpdate(
    { instanceId: data.instanceId },
    {
      $set: {
        gameId: game._id,
        instanceId: data.instanceId,
        gameTitle: game.title,
        serverUrl: data.serverUrl,
        region: input.region && input.region !== 'auto' ? input.region : getEnv().GAME_SERVER_REGION,
        maxPlayers: data.maxPlayers ?? maxPlayers,
        currentPlayers: data.currentPlayers ?? 0,
        status: 'online',
        isPrivate: Boolean(input.isPrivate),
        inviteCode: data.inviteCode ?? invite ?? undefined,
        createdBy: input.createdBy,
        lastHeartbeat: new Date(),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    logJoinError('instance_registration_failed', { gameId: String(game._id), target, instanceId: data.instanceId }, error);
    throw error;
  }
  if (!doc) throw ApiError.unavailable('Game server instance could not be registered');
  logJoin('instance_registered', { gameId: String(game._id), instanceId: data.instanceId, serverUrl: doc.serverUrl });
  game.trendScore += 1;
  await game.save();
  return serverInfo(doc);
}

export async function listServers(gameId: string, includePrivateFor?: string): Promise<ServerInfo[]> {
  const threshold = new Date(Date.now() - 45_000);
  const docs = await GameServer.find({
    gameId,
    status: { $in: ['online', 'starting'] },
    lastHeartbeat: { $gte: threshold },
    $or: [{ isPrivate: false }, ...(includePrivateFor ? [{ createdBy: includePrivateFor }] : [])],
  })
    .sort({ currentPlayers: -1, createdAt: 1 })
    .limit(50)
    .lean();
  return docs.map((d) => serverInfo(d as never));
}

async function findAvailableServer(gameId: string) {
  const threshold = new Date(Date.now() - 45_000);
  return GameServer.findOne({
    gameId,
    status: 'online',
    isPrivate: false,
    lastHeartbeat: { $gte: threshold },
    $expr: { $lt: ['$currentPlayers', '$maxPlayers'] },
  }).sort({ currentPlayers: -1 });
}

export async function joinGame(input: {
  gameId: string;
  userId: string;
  username: string;
  role: Role;
  inviteCode?: string;
  instanceId?: string;
  isPrivate?: boolean;
}): Promise<JoinResult> {
  logJoin('join_started', { gameId: input.gameId, userId: input.userId, requestedInstanceId: input.instanceId, hasInviteCode: Boolean(input.inviteCode) });
  let game;
  try {
    game = await Game.findOne({ _id: input.gameId, status: 'published', 'moderation.status': { $ne: 'removed' } });
  } catch (error) {
    logJoinError('join_game_lookup_failed', { gameId: input.gameId, userId: input.userId }, error);
    throw error;
  }
  if (!game) throw ApiError.notFound('Game is not published');
  if (game.visibility !== 'public' && game.creatorUsername !== input.username) {
    throw ApiError.forbidden('This game is not publicly playable');
  }

  let target: Awaited<ReturnType<typeof findAvailableServer>> = null;
  let targetDoc: GameServerDocument | null = null;

  if (input.inviteCode) {
    targetDoc = await GameServer.findOne({
      gameId: game._id,
      inviteCode: input.inviteCode.toUpperCase(),
      isPrivate: true,
      status: 'online',
      lastHeartbeat: { $gte: new Date(Date.now() - 45_000) },
    });
    if (!targetDoc) throw ApiError.notFound('Invite code is invalid or the server has closed');
    if (targetDoc.currentPlayers >= targetDoc.maxPlayers) throw ApiError.conflict('That server is full');
  } else if (input.instanceId) {
    targetDoc = await GameServer.findOne({ gameId: game._id, instanceId: input.instanceId, status: 'online', isPrivate: false, lastHeartbeat: { $gte: new Date(Date.now() - 45_000) } });
    if (!targetDoc) throw ApiError.notFound('That server is no longer available');
    if (targetDoc.currentPlayers >= targetDoc.maxPlayers) throw ApiError.conflict('That server is full');
  } else {
    target = await findAvailableServer(String(game._id));
  }

  let server: ServerInfo;
  if (targetDoc) {
    server = serverInfo(targetDoc as never);
  } else if (target) {
    server = serverInfo(target as never);
  } else {
    server = await createGameInstance({
      gameId: String(game._id),
      createdBy: input.userId,
      isPrivate: Boolean(input.isPrivate),
      maxPlayers: game.maxPlayers,
      region: game.region,
    });
  }

  const serverDoc = await GameServer.findOne({ instanceId: server.instanceId });
  if (!serverDoc) throw ApiError.unavailable('Game server instance disappeared');
  logJoin('join_server_selected', { gameId: String(game._id), userId: input.userId, instanceId: server.instanceId, serverUrl: serverDoc.serverUrl });

  const existing = await GameSession.findOne({
    userId: input.userId,
    instanceId: server.instanceId,
    status: 'active',
  });
  if (!existing) {
    try {
      await GameSession.create({
      gameId: game._id,
      serverId: serverDoc._id,
      instanceId: server.instanceId,
      userId: input.userId,
      username: input.username,
      status: 'active',
      });
      await Game.updateOne({ _id: game._id }, { $inc: { totalVisits: 1, trendScore: 0.25 } });
    } catch (error) {
      logJoinError('join_session_registration_failed', { gameId: String(game._id), userId: input.userId, instanceId: server.instanceId }, error);
      throw error;
    }
  }

  const token = signInstanceToken({
    sub: input.userId,
    gameId: String(game._id),
    instanceId: server.instanceId,
    username: input.username,
    role: input.role,
  });
  logJoin('join_succeeded', { gameId: String(game._id), userId: input.userId, instanceId: server.instanceId, socketUrl: serverDoc.serverUrl });

  return {
    server,
    socketUrl: serverDoc.serverUrl,
    token,
    instanceId: server.instanceId,
  };
}

export async function leaveGame(input: { userId: string; instanceId: string }): Promise<void> {
  const session = await GameSession.findOne({ userId: input.userId, instanceId: input.instanceId, status: 'active' });
  if (!session) return;
  session.status = 'left';
  session.leftAt = new Date();
  session.durationSeconds = Math.max(0, Math.round((Date.now() - session.joinedAt.getTime()) / 1000));
  await session.save();
  if (getEnv().GAME_SERVER_EMBEDDED) {
    await removeEmbeddedPlayer(input.instanceId, input.userId).catch(() => undefined);
    return;
  }
  const server = await GameServer.findOne({ instanceId: input.instanceId }).select('serverUrl');
  if (server) {
    void fetch(`${server.serverUrl.replace(/\/$/, '')}/internal/instances/${input.instanceId}/leave`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-game-server-secret': getEnv().GAME_SERVER_SECRET },
      body: JSON.stringify({ userId: input.userId }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => undefined);
  }
}

/** Close stale server records and recompute active player counts. Runs periodically. */
export async function reconcileServers(): Promise<void> {
  const threshold = new Date(Date.now() - 45_000);
  const stale = await GameServer.find({ status: { $in: ['online', 'starting'] }, lastHeartbeat: { $lt: threshold } })
    .select('_id gameId instanceId')
    .limit(200)
    .lean();
  if (!stale.length) return;
  await GameServer.updateMany(
    { _id: { $in: stale.map((s) => s._id) } },
    { $set: { status: 'closed', currentPlayers: 0, closedAt: new Date() } },
  );
  await GameSession.updateMany(
    { instanceId: { $in: stale.map((s) => s.instanceId) }, status: 'active' },
    { $set: { status: 'left', leftAt: new Date() } },
  );
  const gameIds = Array.from(new Set(stale.map((s) => String(s.gameId))));
  for (const gameId of gameIds) {
    const aggregate = await GameServer.aggregate([
      { $match: { gameId: new mongoose.Types.ObjectId(gameId), status: { $in: ['online', 'starting'] } } },
      { $group: { _id: null, total: { $sum: '$currentPlayers' } } },
    ]);
    await Game.updateOne({ _id: gameId }, { $set: { activePlayers: aggregate[0]?.total ?? 0 } });
  }
}
