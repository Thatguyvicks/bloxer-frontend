import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import type { ServerStatus, SessionStatus } from '@bloxer/shared';

export interface IGameServer {
  _id: Types.ObjectId;
  gameId: Types.ObjectId;
  instanceId: string;
  gameTitle: string;
  serverUrl: string;
  region: string;
  maxPlayers: number;
  currentPlayers: number;
  status: ServerStatus;
  isPrivate: boolean;
  inviteCode?: string;
  createdBy?: Types.ObjectId;
  lastHeartbeat: Date;
  startedAt: Date;
  closedAt?: Date;
  createdAt: Date;
}

const gameServerSchema = new Schema<IGameServer>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    instanceId: { type: String, required: true, unique: true, index: true },
    gameTitle: { type: String, required: true },
    serverUrl: { type: String, required: true },
    region: { type: String, default: 'local' },
    maxPlayers: { type: Number, required: true, min: 1, max: 100 },
    currentPlayers: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['starting', 'online', 'draining', 'closed'], default: 'starting', index: true },
    isPrivate: { type: Boolean, default: false },
    inviteCode: { type: String, sparse: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    lastHeartbeat: { type: Date, default: Date.now, index: true },
    startedAt: { type: Date, default: Date.now },
    closedAt: Date,
  },
  { timestamps: true },
);
gameServerSchema.index({ gameId: 1, status: 1, currentPlayers: 1 });
export type GameServerDocument = HydratedDocument<IGameServer>;
export const GameServer = model<IGameServer>('GameServer', gameServerSchema);

export interface IGameSession {
  _id: Types.ObjectId;
  gameId: Types.ObjectId;
  serverId: Types.ObjectId;
  instanceId: string;
  userId: Types.ObjectId;
  username: string;
  joinedAt: Date;
  leftAt?: Date;
  status: SessionStatus;
  durationSeconds: number;
}
const gameSessionSchema = new Schema<IGameSession>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    serverId: { type: Schema.Types.ObjectId, ref: 'GameServer', required: true },
    instanceId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    username: { type: String, required: true },
    joinedAt: { type: Date, default: Date.now },
    leftAt: Date,
    status: { type: String, enum: ['active', 'left', 'kicked'], default: 'active', index: true },
    durationSeconds: { type: Number, default: 0 },
  },
  { timestamps: false },
);
gameSessionSchema.index({ userId: 1, joinedAt: -1 });
gameSessionSchema.index({ gameId: 1, joinedAt: -1 });
export type GameSessionDocument = HydratedDocument<IGameSession>;
export const GameSession = model<IGameSession>('GameSession', gameSessionSchema);
