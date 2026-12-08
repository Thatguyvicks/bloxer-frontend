/**
 * Types shared between the Bloxer API, game server, studio and player.
 */

export type Role = 'player' | 'creator' | 'moderator' | 'administrator';
export type GameStatus = 'draft' | 'published' | 'unpublished' | 'removed';
export type Visibility = 'public' | 'private' | 'friends';
export type ServerStatus = 'starting' | 'online' | 'draining' | 'closed';
export type SessionStatus = 'active' | 'left' | 'kicked';
export type TransactionType =
  | 'topup'
  | 'purchase'
  | 'creator_earning'
  | 'payout'
  | 'refund'
  | 'adjustment';
export type TransactionStatus = 'pending' | 'completed' | 'failed' | 'reversed';
export type PaymentStatus = 'initialized' | 'pending' | 'success' | 'failed' | 'abandoned';
export type EarningStatus = 'pending' | 'available' | 'paid' | 'reversed';
export type PayoutStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'failed';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PrimitiveKind =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'plane'
  | 'torus'
  | 'spawn'
  | 'collectible'
  | 'door'
  | 'light'
  | 'water'
  | 'terrain'
  | 'model'
  | 'npc'
  | 'checkpoint';

export interface SceneObject {
  id: string;
  name: string;
  kind: PrimitiveKind;
  assetId?: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  color: string;
  material: MaterialKind;
  transparency: number;
  metalness?: number;
  roughness?: number;
  visible: boolean;
  locked?: boolean;
  parentId?: string | null;
  physics: 'static' | 'dynamic' | 'none';
  collidable: boolean;
  /** Gameplay tag: e.g. spawn, checkpoint, finish, coin, door, hazard */
  tag?: string;
  points?: number;
  intensity?: number;
}

export type MaterialKind =
  | 'plastic'
  | 'wood'
  | 'metal'
  | 'glass'
  | 'stone'
  | 'concrete'
  | 'grass'
  | 'fabric'
  | 'neon';

export type LogicTriggerType =
  | 'touch'
  | 'enter_area'
  | 'collect'
  | 'checkpoint'
  | 'timer'
  | 'player_join'
  | 'round_start';

export type LogicActionType =
  | 'add_score'
  | 'give_coins'
  | 'open_door'
  | 'teleport'
  | 'play_sound'
  | 'show_message'
  | 'set_visible'
  | 'end_round';

export interface LogicRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: {
    type: LogicTriggerType;
    objectId?: string;
    radius?: number;
    seconds?: number;
  };
  actions: Array<{
    type: LogicActionType;
    objectId?: string;
    value?: number | string;
    position?: Vec3;
  }>;
}

export interface WorldSettings {
  gravity: number;
  jumpVelocity: number;
  walkSpeed: number;
  ambientLight: number;
  sunLight: number;
  sunPosition: Vec3;
  skyColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  showGrid: boolean;
  mobileControls: boolean;
  maxPlayers: number;
  roundSeconds: number;
}

export interface SpawnPoint {
  position: Vec3;
  rotationY: number;
}

export interface ScriptModule {
  id: string;
  name: string;
  /** Sandboxed JS. Receives a frozen `ctx` and may only call allowed ctx APIs. */
  code: string;
  enabled: boolean;
}

export interface SceneData {
  version: number;
  objects: SceneObject[];
  spawn: SpawnPoint;
  world: WorldSettings;
  rules: LogicRule[];
  scripts: ScriptModule[];
}

export interface GameItem {
  id: string;
  name: string;
  description: string;
  price: number;
  type: 'pass' | 'item' | 'cosmetic' | 'vip' | 'access';
  image?: string;
  active: boolean;
  /** Stat name persisted on the player's game profile when owned. */
  grant: string;
}

export interface GameSettingsData {
  thumbnail?: string;
  category: string;
  maxPlayers: number;
  visibility: Visibility;
  ageRating: 'all' | '13+' | '18+';
  contentDeclarations: string[];
  allowPrivateServers: boolean;
  region: string;
}

export interface PlayerNetState {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;
  position: Vec3;
  rotationY: number;
  animation: 'idle' | 'walk' | 'run' | 'jump';
  score: number;
  coins: number;
  items: string[];
}

export interface ServerInfo {
  id: string;
  gameId: string;
  instanceId: string;
  name: string;
  region: string;
  currentPlayers: number;
  maxPlayers: number;
  status: ServerStatus;
  isPrivate: boolean;
  inviteCode?: string | null;
  createdAt: string;
}

export interface JoinResult {
  server: ServerInfo;
  socketUrl: string;
  token: string;
  instanceId: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatar?: string;
  role: Role;
  followers: number;
  following: number;
  createdAt: string;
  isFollowing?: boolean;
  isFriend?: boolean;
  badges: string[];
  creatorStats?: {
    games: number;
    totalVisits: number;
    totalLikes: number;
  };
  walletBalance?: number;
}

export interface GameCardDTO {
  id: string;
  slug: string;
  title: string;
  description: string;
  thumbnail?: string;
  category: string;
  creator: { id: string; username: string; displayName: string; avatar?: string };
  activePlayers: number;
  totalVisits: number;
  likes: number;
  favorites: number;
  averageRating: number;
  ratingCount: number;
  maxPlayers: number;
  publishedAt?: string;
  createdAt: string;
  featured?: boolean;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface StockAsset {
  id: string;
  name: string;
  category: string;
  type: 'model' | 'character' | 'environment' | 'material' | 'audio' | 'decal';
  kind: PrimitiveKind;
  description: string;
  tags: string[];
  /** Procedural definition used by the renderer when no GLB is present. */
  geometry?: { kind: PrimitiveKind; args?: number[] };
  /** Original procedural model made of primitive parts. */
  parts?: Array<{
    kind: PrimitiveKind;
    position: Vec3;
    rotation?: Vec3;
    scale: Vec3;
    color: string;
    material: MaterialKind;
  }>;
  color?: string;
  material?: MaterialKind;
  scale?: Vec3;
  essential?: boolean;
  fileSize?: number;
  url?: string;
}

export interface ResourceManifestEntry {
  path: string;
  size: number;
  sha256: string;
  mime: string;
  pack: string;
  optional?: boolean;
}

export interface ResourceManifest {
  version: string;
  generatedAt: string;
  totalSize: number;
  packs: Array<{ id: string; name: string; description: string; size: number; essential: boolean }>;
  files: ResourceManifestEntry[];
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  avatar?: string;
  bio: string;
  role: Role;
  walletBalance: number;
  followers: number;
  following: number;
  createdAt: string;
  onboarded: boolean;
}

export interface WalletPackageDTO {
  id: string;
  name: string;
  currencyAmount: number;
  priceNgn: number;
  bonus?: number;
  popular?: boolean;
}
