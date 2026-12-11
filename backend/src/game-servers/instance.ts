import { randomUUID } from 'node:crypto';
import type { Server as SocketServer, Socket } from 'socket.io';
import type {
  PlayerNetState,
  SceneData,
  SceneObject,
  ScriptModule,
  Vec3,
} from '@bloxer/shared';
import { SOCKET_EVENTS } from '@bloxer/shared';
import { DEFAULT_AVATAR_CONFIG, type AvatarConfig } from '@bloxer/shared';
import { DEFAULT_EQUIPPED_EMOTES, EMOTE_IDS, type EmoteId } from '@bloxer/shared';
import { GameServer } from '../models/Server.js';
import { GameSession } from '../models/Server.js';
import { Game } from '../models/Game.js';
import { User } from '../models/User.js';
import type { InstanceClaims } from '../utils/jwt.js';
import { ScriptSandbox, type ScriptAction, type ScriptEvent } from './logic-sandbox.js';
import { publish } from '../config/redis.js';

interface Player {
  socketId: string;
  userId: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarConfig: AvatarConfig;
  blockedUserIds: string[];
  equippedEmotes: EmoteId[];
  emoteId?: EmoteId;
  emoteEndsAt?: number;
  lastEmoteAt: number;
  position: Vec3;
  checkpoint: Vec3;
  rotationY: number;
  animation: PlayerNetState['animation'];
  score: number;
  coins: number;
  items: string[];
  lastMoveAt: number;
  joinedAt: number;
}

export interface InstanceConfig {
  instanceId: string;
  gameId: string;
  gameTitle: string;
  maxPlayers: number;
  isPrivate: boolean;
  inviteCode?: string | null;
  region: string;
  serverUrl: string;
  scene: SceneData;
  createdBy?: string;
}

const TICK_MS = 66;
const EMPTY_CLOSE_MS = 60_000;

export function sanitizeGameChatMessage(message: unknown): string {
  return String(message ?? '').normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<[^>]*>/g, '').replace(/\s{2,}/g, ' ').trim().slice(0, 200);
}

export class GameInstance {
  readonly config: InstanceConfig;
  private io: SocketServer;
  private players = new Map<string, Player>();
  private userToSocket = new Map<string, string>();
  private collected = new Set<string>();
  private opened = new Set<string>();
  private hidden = new Set<string>();
  private ruleCooldowns = new Map<string, number>();
  private interactionCooldowns = new Map<string, number>();
  private tickTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private roundStartedAt = Date.now();
  private roundEnded = false;
  private emptySince: number | null = Date.now();
  private closed = false;
  private sandbox = new ScriptSandbox();
  private objectMap = new Map<string, SceneObject>();
  private onClose: (instanceId: string) => void;

  constructor(io: SocketServer, config: InstanceConfig, onClose: (instanceId: string) => void) {
    this.io = io;
    this.config = config;
    this.onClose = onClose;
    for (const obj of config.scene.objects ?? []) this.objectMap.set(obj.id, obj);
  }

  async init(): Promise<void> {
    await GameServer.updateOne(
      { instanceId: this.config.instanceId },
      {
        $setOnInsert: {
          gameId: this.config.gameId,
          instanceId: this.config.instanceId,
          gameTitle: this.config.gameTitle,
          serverUrl: this.config.serverUrl,
          region: this.config.region,
          maxPlayers: this.config.maxPlayers,
          isPrivate: this.config.isPrivate,
          inviteCode: this.config.inviteCode ?? undefined,
          createdBy: this.config.createdBy,
          startedAt: new Date(),
        },
        $set: { status: 'online', lastHeartbeat: new Date(), currentPlayers: 0 },
      },
      { upsert: true },
    );
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    this.heartbeatTimer = setInterval(() => void this.heartbeat(), 10_000);
    void publish('bloxer:instances', {
      event: 'created',
      instanceId: this.config.instanceId,
      gameId: this.config.gameId,
      serverUrl: this.config.serverUrl,
    });
    console.log(`[game-server] instance ${this.config.instanceId} started for game ${this.config.gameTitle}`);
  }

  private room(): string {
    return `instance:${this.config.instanceId}`;
  }

  private serializePlayer(p: Player): PlayerNetState {
    return {
      id: p.userId,
      userId: p.userId,
      username: p.username,
      displayName: p.displayName,
      avatar: p.avatar,
      avatarConfig: p.avatarConfig,
      emoteId: p.emoteEndsAt && p.emoteEndsAt > Date.now() ? p.emoteId : undefined,
      position: p.position,
      rotationY: p.rotationY,
      animation: p.animation,
      score: p.score,
      coins: p.coins,
      items: p.items,
    };
  }

  get summary() {
    return {
      instanceId: this.config.instanceId,
      gameId: this.config.gameId,
      gameTitle: this.config.gameTitle,
      currentPlayers: this.players.size,
      maxPlayers: this.config.maxPlayers,
      isPrivate: this.config.isPrivate,
      inviteCode: this.config.inviteCode,
      region: this.config.region,
      status: this.closed ? 'closed' : 'online',
    };
  }

  get playerCount() {
    return this.players.size;
  }

  async addPlayer(socket: Socket, claims: InstanceClaims): Promise<void> {
    if (this.players.size >= this.config.maxPlayers) {
      socket.emit(SOCKET_EVENTS.ERROR, { code: 'full', message: 'This server is full' });
      socket.disconnect(true);
      return;
    }
    const user = await User.findById(claims.sub).select('username displayName avatar avatarConfig equippedEmotes blockedUsers status gameInventory');
    if (!user || user.status !== 'active') {
      socket.emit(SOCKET_EVENTS.ERROR, { code: 'forbidden', message: 'Account cannot join games' });
      socket.disconnect(true);
      return;
    }
    const existingSocket = this.userToSocket.get(claims.sub);
    if (existingSocket && existingSocket !== socket.id) {
      const old = this.io.sockets.sockets.get(existingSocket);
      old?.emit(SOCKET_EVENTS.KICK, { reason: 'Signed in from another device' });
      old?.disconnect(true);
      this.players.delete(existingSocket);
    }

    const spawn = this.config.scene.spawn?.position ?? { x: 0, y: 3, z: 0 };
    const offset = this.players.size * 2;
    const inventory = user.gameInventory?.find((e) => String(e.gameId) === this.config.gameId);
    const player: Player = {
      socketId: socket.id,
      userId: claims.sub,
      username: user.username,
      displayName: user.displayName,
      avatar: user.avatar,
      avatarConfig: {
        rig: user.avatarConfig?.rig ?? DEFAULT_AVATAR_CONFIG.rig,
        characterAssetId: user.avatarConfig?.characterAssetId ?? DEFAULT_AVATAR_CONFIG.characterAssetId,
        skinColor: user.avatarConfig?.skinColor ?? DEFAULT_AVATAR_CONFIG.skinColor,
        outfitColor: user.avatarConfig?.outfitColor ?? DEFAULT_AVATAR_CONFIG.outfitColor,
        accessories: user.avatarConfig?.accessories ?? [],
      },
      blockedUserIds: (user.blockedUsers ?? []).map(String),
      equippedEmotes: (user.equippedEmotes ?? DEFAULT_EQUIPPED_EMOTES) as EmoteId[],
      lastEmoteAt: 0,
      position: { x: spawn.x + offset, y: spawn.y + 1, z: spawn.z + offset },
      checkpoint: { x: spawn.x + offset, y: spawn.y + 1, z: spawn.z + offset },
      rotationY: this.config.scene.spawn?.rotationY ?? 0,
      animation: 'idle',
      score: 0,
      coins: inventory?.coins ?? 0,
      items: inventory?.items ?? [],
      lastMoveAt: Date.now(),
      joinedAt: Date.now(),
    };
    this.players.set(socket.id, player);
    this.userToSocket.set(player.userId, socket.id);
    this.emptySince = null;
    await socket.join(this.room());

    await GameSession.updateOne(
      { userId: player.userId, instanceId: this.config.instanceId, status: 'active' },
      {
        $setOnInsert: {
          gameId: this.config.gameId,
          serverId: (await GameServer.findOne({ instanceId: this.config.instanceId }).select('_id').lean())?._id,
          instanceId: this.config.instanceId,
          userId: player.userId,
          username: player.username,
          joinedAt: new Date(),
          status: 'active',
        },
      },
      { upsert: true },
    ).catch(() => undefined);

    socket.emit(SOCKET_EVENTS.JOIN, {
      instanceId: this.config.instanceId,
      gameId: this.config.gameId,
      title: this.config.gameTitle,
      playerId: player.userId,
      player: this.serializePlayer(player),
      world: this.config.scene.world,
      serverTime: Date.now(),
    });
    this.broadcastPlayers();
    await this.updateCounters();
    void this.handleEvent({ type: 'player_join', playerId: player.userId, username: player.username }, player);
  }

  async removePlayer(socketId: string): Promise<void> {
    const player = this.players.get(socketId);
    if (!player) return;
    await this.persistPlayerProgress(player).catch((err) => console.warn('[game-server] player progress save failed:', (err as Error).message));
    this.players.delete(socketId);
    this.lastChatAt.delete(socketId);
    this.lastCombatAt.delete(socketId);
    if (this.userToSocket.get(player.userId) === socketId) this.userToSocket.delete(player.userId);
    await GameSession.updateOne(
      { userId: player.userId, instanceId: this.config.instanceId, status: 'active' },
      {
        $set: {
          status: 'left',
          leftAt: new Date(),
          durationSeconds: Math.round((Date.now() - player.joinedAt) / 1000),
        },
      },
    ).catch(() => undefined);
    this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, {
      type: 'player_left',
      username: player.username,
      userId: player.userId,
    });
    this.broadcastPlayers();
    await this.updateCounters();
    if (!this.players.size) this.emptySince = Date.now();
  }

  private async persistPlayerProgress(player: Player) {
    const gameId = this.config.gameId;
    const updated = await User.updateOne(
      { _id: player.userId, 'gameInventory.gameId': gameId },
      {
        $set: { 'gameInventory.$.coins': Math.max(0, player.coins), 'gameInventory.$.items': player.items },
        $max: { 'gameInventory.$.highScore': Math.max(0, player.score) },
      },
    );
    if (updated.matchedCount === 0) {
      await User.updateOne(
        { _id: player.userId, 'gameInventory.gameId': { $ne: gameId } },
        { $push: { gameInventory: { gameId, items: player.items, coins: Math.max(0, player.coins), highScore: Math.max(0, player.score) } } },
      );
    }
  }

  updateMovement(socketId: string, payload: { position?: Vec3; rotationY?: number; animation?: string }) {
    const player = this.players.get(socketId);
    if (!player || !payload) return;
    const now = Date.now();
    const dt = Math.max(0.02, Math.min(1, (now - player.lastMoveAt) / 1000));
    const walkSpeed = Math.min(60, Math.max(1, this.config.scene.world?.walkSpeed ?? 8));
    const racing = this.config.scene.world?.gameplay?.genre === 'racing';
    const p = payload.position;
    if (p && [p.x, p.y, p.z].every((n) => Number.isFinite(n))) {
      const dx = p.x - player.position.x;
      const dy = p.y - player.position.y;
      const dz = p.z - player.position.z;
      const dist = Math.hypot(dx, dy, dz);
      // Clients predict locally, but the server limits each position proposal
      // using elapsed server time and the configured genre speed.
      const maxDist = racing ? walkSpeed * 2.8 * dt + 0.3 : walkSpeed * 1.75 * dt + 0.35;
      if (dist <= maxDist && p.y > -50 && p.y < 1000 && Math.abs(p.x) < 5000 && Math.abs(p.z) < 5000) {
        player.position = { x: p.x, y: p.y, z: p.z };
      } else if (dist > maxDist) {
        // Client is too far ahead; reject and let the client reconcile.
        const factor = maxDist / dist;
        player.position = {
          x: player.position.x + dx * factor,
          y: player.position.y + dy * factor,
          z: player.position.z + dz * factor,
        };
      }
    }
    if (player.position.y < -25) {
      this.respawnPlayer(player);
      return;
    }
    for (const object of this.objectMap.values()) {
      if (object.tag !== 'hazard') continue;
      const within = Math.abs(player.position.x - object.position.x) <= Math.max(0.5, Math.abs(object.scale.x) / 2) + 0.6 &&
        Math.abs(player.position.y - object.position.y) <= Math.max(0.5, Math.abs(object.scale.y) / 2) + 1 &&
        Math.abs(player.position.z - object.position.z) <= Math.max(0.5, Math.abs(object.scale.z) / 2) + 0.6;
      if (within) {
        this.respawnPlayer(player);
        return;
      }
    }
    if (Number.isFinite(payload.rotationY)) player.rotationY = Number(payload.rotationY);
    if (['idle', 'walk', 'run', 'jump'].includes(payload.animation ?? '')) {
      player.animation = payload.animation as Player['animation'];
    }
    player.lastMoveAt = now;
  }

  async removePlayerByUserId(userId: string) {
    const socketId = this.userToSocket.get(userId);
    if (!socketId) return;
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit(SOCKET_EVENTS.KICK, { reason: 'Left the game' });
      socket.disconnect(true);
    }
    await this.removePlayer(socketId);
  }

  handleEmote(socketId: string, rawEmoteId: unknown) {
    const player = this.players.get(socketId);
    const emoteId = String(rawEmoteId ?? '') as EmoteId;
    const now = Date.now();
    if (!player || !EMOTE_IDS.includes(emoteId) || !player.equippedEmotes.includes(emoteId) || now - player.lastEmoteAt < 900) return;
    player.emoteId = emoteId;
    player.emoteEndsAt = now + 2600;
    player.lastEmoteAt = now;
    this.broadcastPlayers();
  }

  private lastChatAt = new Map<string, number>();

  handleChat(socketId: string, message: string) {
    const player = this.players.get(socketId);
    if (!player) return;
    const text = sanitizeGameChatMessage(message);
    if (!text) return;
    const now = Date.now();
    if (now - (this.lastChatAt.get(socketId) ?? 0) < 700) return;
    this.lastChatAt.set(socketId, now);
    const chat = {
      userId: player.userId,
      username: player.username,
      message: text,
      at: now,
    };
    for (const recipient of this.players.values()) {
      const blockedByRecipient = recipient.blockedUserIds.includes(player.userId);
      const blockedBySender = player.blockedUserIds.includes(recipient.userId);
      if (blockedByRecipient || blockedBySender) continue;
      this.io.to(recipient.socketId).emit(SOCKET_EVENTS.CHAT, chat);
    }
  }

  private lastCombatAt = new Map<string, number>();

  /** Client-simulated combat awards a small, rate-limited score so the shared leaderboard stays in sync. */
  handleCombat(socketId: string, kind: string) {
    const player = this.players.get(socketId);
    if (!player) return;
    const now = Date.now();
    if (now - (this.lastCombatAt.get(socketId) ?? 0) < 250) return;
    this.lastCombatAt.set(socketId, now);
    const points = kind === 'kill' ? 100 : 10;
    player.score = Math.max(0, player.score + points);
    this.io.to(this.room()).emit(SOCKET_EVENTS.SCORE, { userId: player.userId, score: player.score, coins: player.coins });
    this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, {
      type: 'combat',
      userId: player.userId,
      points,
      score: player.score,
    });
  }

  async handleCollect(socketId: string, objectId: string) {
    const player = this.players.get(socketId);
    if (!player || !objectId) return;
    const obj = this.objectMap.get(objectId);
    const personalQuestItem = obj?.tag === 'quest';
    const persistentKey = `asterfall:shard:${objectId}`;
    if (!obj || (personalQuestItem ? player.items.includes(persistentKey) : this.collected.has(objectId))) return;
    if (!(obj.tag === 'coin' || obj.kind === 'collectible' || obj.tag === 'checkpoint' || obj.kind === 'checkpoint')) return;
    const distance = Math.hypot(
      player.position.x - obj.position.x,
      player.position.y - obj.position.y,
      player.position.z - obj.position.z,
    );
    if (distance > 4.5) return;

    if (obj.kind === 'checkpoint' || obj.tag === 'checkpoint') {
      player.checkpoint = { ...obj.position };
      this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, {
        type: 'checkpoint',
        objectId,
        userId: player.userId,
        position: obj.position,
      });
      await this.handleEvent({ type: 'checkpoint', objectId, playerId: player.userId }, player);
      return;
    }

    if (personalQuestItem) player.items.push(persistentKey);
    else this.collected.add(objectId);
    player.score += obj.points ?? 10;
    if (obj.tag === 'coin' || personalQuestItem) player.coins += 1;
    const eventPayload = {
      type: 'collected',
      objectId,
      userId: player.userId,
      persistent: personalQuestItem,
      points: obj.points ?? 10,
      score: player.score,
    };
    if (personalQuestItem) this.io.sockets.sockets.get(player.socketId)?.emit(SOCKET_EVENTS.EVENT, eventPayload);
    else this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, eventPayload);
    this.io.to(this.room()).emit(SOCKET_EVENTS.SCORE, {
      userId: player.userId,
      score: player.score,
      coins: player.coins,
    });
    await this.handleEvent({ type: 'collect', objectId, playerId: player.userId }, player);
  }

  handleInteraction(socketId: string, objectId: string) {
    const player = this.players.get(socketId);
    const object = this.objectMap.get(objectId);
    const interaction = object?.interact;
    if (!player || !object || !interaction) return;
    const distance = Math.hypot(player.position.x - object.position.x, player.position.y - object.position.y, player.position.z - object.position.z);
    if (distance > 4.5) return this.sendInteractionResult(player, objectId, false, 'Move closer to interact');
    const key = `${player.userId}:${objectId}`;
    const now = Date.now();
    const cooldownMs = Math.max(500, Math.min(30_000, (interaction.cooldown ?? 1) * 1000));
    if (now - (this.interactionCooldowns.get(key) ?? 0) < cooldownMs) return this.sendInteractionResult(player, objectId, false, 'This is still cooling down');
    this.interactionCooldowns.set(key, now);

    let award = 0;
    if (interaction.type === 'shop' || interaction.type === 'upgrade') {
      const cost = Math.max(0, Math.min(100_000, Math.floor(interaction.cost ?? (interaction.type === 'shop' ? 10 : 25))));
      const inventoryKey = `upgrade:${objectId}`;
      if (interaction.type === 'upgrade' && player.items.includes(inventoryKey)) {
        return this.sendInteractionResult(player, objectId, false, 'You already own this upgrade');
      }
      if (player.coins < cost) return this.sendInteractionResult(player, objectId, false, `Need ${cost - player.coins} more game coins`);
      player.coins -= cost;
      if (interaction.type === 'upgrade') player.items.push(inventoryKey);
    } else if (interaction.type === 'button') {
      award = Math.max(1, Math.min(1000, Math.floor(interaction.amount ?? 5)));
      player.coins += award;
      player.score += 50;
    } else if (interaction.type === 'door') {
      this.opened.add(objectId);
      this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, { type: 'door_opened', objectId });
    }
    this.sendInteractionResult(player, objectId, true, undefined, award);
    this.io.to(this.room()).emit(SOCKET_EVENTS.SCORE, { userId: player.userId, score: player.score, coins: player.coins, items: player.items });
    void this.handleEvent({ type: 'interact', objectId, playerId: player.userId }, player);
  }

  private sendInteractionResult(player: Player, objectId: string, success: boolean, message?: string, award = 0) {
    this.io.sockets.sockets.get(player.socketId)?.emit(SOCKET_EVENTS.EVENT, {
      type: 'interaction_result', objectId, success, message, award,
      score: player.score, coins: player.coins, items: player.items,
    });
  }

  private respawnPlayer(player: Player) {
    player.position = { x: player.checkpoint.x, y: player.checkpoint.y + 1, z: player.checkpoint.z };
    const socket = this.io.sockets.sockets.get(player.socketId);
    socket?.emit(SOCKET_EVENTS.EVENT, { type: 'respawn', userId: player.userId, position: player.checkpoint });
  }

  private async handleEvent(event: ScriptEvent, player: Player) {
    const rules = (this.config.scene.rules ?? []).filter(
      (r) => r.enabled && r.trigger.type === event.type && (!r.trigger.objectId || r.trigger.objectId === event.objectId),
    );
    for (const rule of rules) {
      const key = `${rule.id}:${player.userId}:${event.objectId ?? ''}`;
      const last = this.ruleCooldowns.get(key) ?? 0;
      if (event.type === 'touch' || event.type === 'enter_area') {
        if (Date.now() - last < 1500) continue;
        this.ruleCooldowns.set(key, Date.now());
      }
      await this.applyActions(
        rule.actions.map((a) => ({
          type: a.type,
          objectId: a.objectId,
          value: a.value,
          position: a.position,
          name: a.name,
          payload: a.payload,
        })),
        player,
        { rule: rule.name, event },
      );
    }

    const scripts: ScriptModule[] = this.config.scene.scripts ?? [];
    if (scripts.length) {
      const state = {
        players: Array.from(this.players.values()).map((p) => ({ id: p.userId, username: p.username, score: p.score })),
        roundStartedAt: this.roundStartedAt,
        collected: Array.from(this.collected),
        instance: { instanceId: this.config.instanceId, gameId: this.config.gameId, playerCount: this.players.size, maxPlayers: this.config.maxPlayers },
      };
      const result = await this.sandbox.run(scripts, event, player as unknown as Record<string, unknown>, state);
      if (result.actions.length) await this.applyActions(result.actions, player, { script: true, event });
      if (result.errors.length) {
        console.warn(`[game-server] script errors in ${this.config.instanceId}:`, result.errors);
      }
    }
  }

  private async applyActions(actions: ScriptAction[], player: Player, meta: Record<string, unknown>) {
    for (const action of actions.slice(0, 24)) {
      switch (action.type) {
        case 'add_score':
          player.score += Math.max(-100000, Math.min(100000, Number(action.value) || 0));
          this.io.to(this.room()).emit(SOCKET_EVENTS.SCORE, { userId: player.userId, score: player.score, coins: player.coins });
          break;
        case 'give_coins':
          player.coins = Math.max(0, player.coins + Math.max(-10000, Math.min(10000, Number(action.value) || 0)));
          this.io.to(this.room()).emit(SOCKET_EVENTS.SCORE, { userId: player.userId, score: player.score, coins: player.coins });
          break;
        case 'open_door':
          if (action.objectId) {
            this.opened.add(action.objectId);
            this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, { type: 'door_opened', objectId: action.objectId });
          }
          break;
        case 'teleport':
          if (action.position) {
            player.position = {
              x: Math.max(-5000, Math.min(5000, action.position.x)),
              y: Math.max(-50, Math.min(1000, action.position.y)),
              z: Math.max(-5000, Math.min(5000, action.position.z)),
            };
            const socket = this.io.sockets.sockets.get(player.socketId);
            socket?.emit(SOCKET_EVENTS.EVENT, { type: 'teleport', position: player.position });
          }
          break;
        case 'play_sound':
          this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, { type: 'play_sound', sound: String(action.value ?? 'click'), userId: player.userId });
          break;
        case 'show_message':
          this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, { type: 'message', message: String(action.value ?? '').slice(0, 200), userId: player.userId });
          break;
        case 'set_visible':
          if (action.objectId) {
            if (Number(action.value)) this.hidden.delete(action.objectId);
            else this.hidden.add(action.objectId);
            this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, {
              type: 'visibility',
              objectId: action.objectId,
              visible: Boolean(Number(action.value)),
            });
          }
          break;
        case 'emit':
          if (action.name && /^[a-zA-Z0-9_.:-]{1,48}$/.test(action.name) && typeof action.payload === 'string' && action.payload.length <= 1200) {
            let payload: unknown;
            try { payload = JSON.parse(action.payload); } catch { payload = null; }
            this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, { type: 'script_event', name: action.name, payload, userId: player.userId });
          }
          break;
        case 'end_round':
          this.endRound('logic');
          break;
        default:
          break;
      }
    }
    void meta;
  }

  private endRound(reason: string) {
    if (this.roundEnded) return;
    this.roundEnded = true;
    const scores = Array.from(this.players.values())
      .map((p) => ({ userId: p.userId, username: p.username, score: p.score }))
      .sort((a, b) => b.score - a.score);
    this.io.to(this.room()).emit(SOCKET_EVENTS.ROUND, { type: 'end', reason, scores });
    setTimeout(() => {
      for (const p of this.players.values()) {
        p.score = 0;
        p.coins = 0;
        const spawn = this.config.scene.spawn?.position ?? { x: 0, y: 3, z: 0 };
        p.position = { ...spawn, y: spawn.y + 1 };
        const socket = this.io.sockets.sockets.get(p.socketId);
        socket?.emit(SOCKET_EVENTS.EVENT, { type: 'respawn', position: p.position });
      }
      this.collected.clear();
      this.opened.clear();
      this.roundEnded = false;
      this.roundStartedAt = Date.now();
      this.io.to(this.room()).emit(SOCKET_EVENTS.ROUND, { type: 'start', startedAt: this.roundStartedAt });
    }, 6000).unref?.();
  }

  private tick() {
    if (this.closed) return;
    const now = Date.now();
    const roundSeconds = this.config.scene.world?.roundSeconds ?? 0;
    if (roundSeconds > 0 && !this.roundEnded && now - this.roundStartedAt > roundSeconds * 1000) {
      this.endRound('timer');
    }

    for (const rule of this.config.scene.rules ?? []) {
      if (!rule.enabled) continue;
      if (rule.trigger.type === 'timer' && rule.trigger.seconds) {
        const key = `timer:${rule.id}`;
        const last = this.ruleCooldowns.get(key) ?? this.roundStartedAt;
        if (now - last >= rule.trigger.seconds * 1000) {
          this.ruleCooldowns.set(key, now);
          const first = this.players.values().next().value as Player | undefined;
          if (first) void this.applyActions(rule.actions as ScriptAction[], first, { rule: rule.name });
        }
      }
      if (rule.trigger.type === 'touch' || rule.trigger.type === 'enter_area') {
        const obj = rule.trigger.objectId ? this.objectMap.get(rule.trigger.objectId) : undefined;
        const radius = rule.trigger.radius ?? (rule.trigger.type === 'touch' ? 3 : 8);
        for (const p of this.players.values()) {
          const key = `${rule.id}:${p.userId}`;
          const last = this.ruleCooldowns.get(key) ?? 0;
          if (now - last < 1500) continue;
          const inZone = obj
            ? Math.hypot(p.position.x - obj.position.x, p.position.y - obj.position.y, p.position.z - obj.position.z) <= radius
            : false;
          if (inZone) {
            this.ruleCooldowns.set(key, now);
            void this.handleEvent({ type: rule.trigger.type, objectId: obj?.id, playerId: p.userId }, p);
          }
        }
      }
    }

    this.io.to(this.room()).emit(SOCKET_EVENTS.STATE, {
      players: Array.from(this.players.values()).map((p) => this.serializePlayer(p)),
      serverTime: now,
      collected: Array.from(this.collected),
      opened: Array.from(this.opened),
      hidden: Array.from(this.hidden),
      roundStartedAt: this.roundStartedAt,
      roundSeconds,
    });

    if (!this.players.size && this.emptySince && now - this.emptySince > EMPTY_CLOSE_MS) {
      void this.shutdown('empty');
    }
  }

  private broadcastPlayers() {
    this.io.to(this.room()).emit(
      SOCKET_EVENTS.PLAYERS,
      Array.from(this.players.values()).map((p) => this.serializePlayer(p)),
    );
  }

  private async updateCounters() {
    try {
      const current = this.players.size;
      await GameServer.updateOne(
        { instanceId: this.config.instanceId },
        { $set: { currentPlayers: current, lastHeartbeat: new Date(), status: this.closed ? 'closed' : 'online' } },
      );
      const active = await GameServer.aggregate([
        {
          $match: {
            gameId: (await import('mongoose')).default.Types.ObjectId.createFromHexString(this.config.gameId),
            status: { $in: ['online', 'starting'] },
          },
        },
        { $group: { _id: null, total: { $sum: '$currentPlayers' } } },
      ]);
      await Game.updateOne({ _id: this.config.gameId }, { $set: { activePlayers: active[0]?.total ?? current } });
    } catch (err) {
      console.warn('[game-server] counter update failed:', (err as Error).message);
    }
  }

  private async heartbeat() {
    if (this.closed) return;
    await this.updateCounters();
  }

  async shutdown(reason: string) {
    if (this.closed) return;
    this.closed = true;
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.io.to(this.room()).emit(SOCKET_EVENTS.EVENT, { type: 'server_shutdown', reason });
    this.io.in(this.room()).disconnectSockets(true);
    await GameServer.updateOne(
      { instanceId: this.config.instanceId },
      { $set: { status: 'closed', currentPlayers: 0, closedAt: new Date(), lastHeartbeat: new Date() } },
    ).catch(() => undefined);
    await GameSession.updateMany(
      { instanceId: this.config.instanceId, status: 'active' },
      { $set: { status: 'left', leftAt: new Date() } },
    ).catch(() => undefined);
    await this.sandbox.close();
    await this.updateCounters().catch(() => undefined);
    this.onClose(this.config.instanceId);
    void publish('bloxer:instances', { event: 'closed', instanceId: this.config.instanceId });
    console.log(`[game-server] instance ${this.config.instanceId} closed (${reason})`);
  }
}
