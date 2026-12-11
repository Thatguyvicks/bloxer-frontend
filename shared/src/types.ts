/**
 * Types shared between the Bloxer API, game server, studio and player.
 */
import type { AvatarConfig, EmoteId } from './avatar.js';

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

/** High-level gameplay identity used to pick controllers, HUD and objectives. */
export type GameGenre =
  | 'obby'
  | 'fps'
  | 'racing'
  | 'survival'
  | 'simulator'
  | 'tycoon'
  | 'adventure'
  | 'rpg'
  | 'exploration'
  | 'sandbox'
  | 'horror';

export type ObjectiveKind = 'collect' | 'finish' | 'kills' | 'race' | 'survive' | 'build' | 'tasks';

export interface GameplayConfig {
  genre: GameGenre;
  objective: {
    kind: ObjectiveKind;
    label: string;
    target: number;
    /** Optional per-round time limit in seconds. */
    timeLimit?: number;
    /** Race lap count, when relevant. */
    laps?: number;
  };
  startHealth?: number;
  startAmmo?: number;
  weapons?: Array<{
    name: string;
    damage: number;
    fireRate: number;
    ammo: number;
    auto: boolean;
  }>;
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
  /** Optional image URL/path used by the genuine 2D sprite renderer. */
  sprite?: string;
  /** Optional 2D body and collider settings. Width/height use scale.x/scale.y. */
  body2d?: {
    bodyType: 'static' | 'dynamic' | 'kinematic';
    collider: 'box' | 'circle' | 'polygon' | 'none';
    gravityScale: number;
    friction: number;
    restitution: number;
    layer: number;
    mask: number;
    polygon?: Array<{ x: number; y: number }>;
  };
  renderLayer?: number;
  renderOrder?: number;
  flipX?: boolean;
  flipY?: boolean;
  animation2d?: { frames: string[]; fps: number; loop: boolean; state?: string };
  motion2d?: { axis: 'x' | 'y'; distance: number; speed: number; phase: number };
  spriteSheet2d?: { frameWidth: number; frameHeight: number; columns: number; rows: number; frameCount: number; fps: number; loop: boolean };

  /* ---------- Optional 3D gameplay behaviour (backwards compatible) ---------- */
  /** Sinusoidal movement for elevators, moving platforms and patrol props. */
  motion3d?: { axis: 'x' | 'y' | 'z'; distance: number; speed: number; phase: number };
  /** Constant spin for rotating obstacles and decorative props. */
  spin3d?: { axis: 'x' | 'y' | 'z'; speed: number };
  /** Platforms that phase in and out. */
  disappear3d?: { period: number; phase: number; duty: number };
  /** Enemy behaviour. When present the object is simulated by the gameplay layer. */
  enemy?: {
    speed?: number;
    damage?: number;
    health?: number;
    aggro?: number;
    attackRange?: number;
    respawnSeconds?: number;
    kind?: 'melee' | 'ranged' | 'wander';
  };
  /** Player-triggered world interaction. */
  interact?: {
    type: 'resource' | 'shop' | 'upgrade' | 'door' | 'button' | 'craft' | 'build';
    label?: string;
    resource?: string;
    amount?: number;
    cost?: number;
    cooldown?: number;
    dialogue?: string;
  };
  /** Marks the final objective object. */
  finish?: boolean;
  /** Marks a surface that damages the player on contact. */
  damage?: number;
  /** Marks a drivable AI vehicle for racing. */
  aiVehicle?: { speed: number; radius: number; phase: number; lapDirection?: 1 | -1 };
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
  | 'emit'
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
    name?: string;
    payload?: string;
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
  /** Optional genre and objective metadata. Older scenes omit it and fall back to heuristics. */
  gameplay?: GameplayConfig;
  /** Optional environment controls; absent values preserve existing saved scenes. */
  weather?: 'clear' | 'rain' | 'snow' | 'storm';
  timeOfDay?: number;
  dayNightCycle?: boolean;
  gameMode?: '2d' | '3d';
  gameplayMode2d?: 'platformer' | 'topdown';
  sceneWidth2d?: number;
  sceneHeight2d?: number;
  pixelGrid2d?: number;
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
  /** Studio-only design data travels with the scene so AI edits and project copies stay coherent. */
  studio?: {
    templateId?: string;
    templateName?: string;
    characters: Array<{
      id: string;
      catalogId: string;
      name: string;
      genre: string;
      style: string;
      appearance: { color: string; accent: string; scale: number; outfit: string };
      animations: string[];
      abilities: string[];
      stats: Record<string, number>;
      progression: Array<{ level: number; xp: number; upgrades: Record<string, number> }>;
    }>;
    assetFavorites: string[];
    tilemapEditMode?: boolean;
  };
  tilemaps?: Array<{
    id: string; name: string; origin: { x: number; y: number }; width: number; height: number; tileSize: number;
    selectedTileId: string;
    tiles: Array<{ id: string; name: string; color: string; sprite?: string; collidable: boolean }>;
    cells: Array<{ x: number; y: number; tileId: string }>;
  }>;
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

/** Optional, backwards-compatible project memory for the AI editor. */
export interface ProjectAIMemory {
  version: 1;
  updatedAt: string;
  architectureSummary: string;
  implementedFeatures: string[];
  assetIds: string[];
  previousChanges: string[];
  lastPrompt: string;
  currentPlan: string[];
}

export interface PlayerNetState {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;
  avatarConfig?: AvatarConfig;
  emoteId?: EmoteId;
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
  id?: string;
  path: string;
  name?: string;
  category?: string;
  url?: string;
  size: number;
  sha256: string;
  mime: string;
  pack: string;
  optional?: boolean;
  version?: string;
  source?: string;
  license?: string;
  dependencies?: string[];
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
