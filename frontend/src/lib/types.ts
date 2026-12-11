import type { AvatarConfig, GameCardDTO, SceneData, GameSettingsData, GameItem, ServerStatus, ProjectAIMemory } from '@bloxer/shared';

export interface HomeFeed {
  featured: GameCardDTO[];
  popular: GameCardDTO[];
  trending: GameCardDTO[];
  recommended: GameCardDTO[];
  categories: Array<{ name: string; slug: string; icon?: string; color?: string }>;
  stats: { games: number; players: number };
}

export interface ServerSummary {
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

export interface GameDetail extends GameCardDTO {
  scene: SceneData;
  settings: GameSettingsData;
  items: GameItem[];
  tags: string[];
  ageRating: 'all' | '13+' | '18+';
  allowPrivateServers: boolean;
  moderation: { status: string };
  liked: boolean;
  favorited: boolean;
  creator: GameCardDTO['creator'] & {
    bio: string;
    followers: number;
    games: number;
    totalVisits: number;
  };
  stats: { likes: number; favorites: number; visits: number; rating: number; ratingCount: number };
  related: GameCardDTO[];
  servers: ServerSummary[];
}

export interface Review {
  id: string;
  rating: number;
  text: string;
  createdAt: string;
  user: { _id?: string; username: string; displayName: string; avatar?: string };
}

export interface ProfileGame {
  id: string;
  title: string;
  slug: string;
  description: string;
  thumbnail?: string;
  category: string;
  activePlayers: number;
  totalVisits: number;
  likes: number;
  averageRating: number;
  ratingCount: number;
  maxPlayers: number;
  favorites?: number;
  featured?: boolean;
  creator?: { id?: string; username?: string; displayName?: string; avatar?: string };
  creatorUsername?: string;
  publishedAt?: string;
  createdAt: string;
}

export interface ProfileData {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatar?: string;
  avatarConfig: AvatarConfig;
  role: string;
  followers: number;
  following: number;
  createdAt: string;
  badges: string[];
  isFollowing: boolean;
  isFriend: boolean;
  isBlocked: boolean;
  isSelf: boolean;
  creatorStats: { games: number; totalVisits: number; totalLikes: number; followers: number };
  games: ProfileGame[];
  walletBalance?: number;
  email?: string;
}

export interface WalletTransaction {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  reference?: string;
  status: string;
  description: string;
  createdAt: string;
}

export interface WalletOverview {
  balance: number;
  currencyName: string;
  paymentsEnabled: boolean;
  packages: Array<{ id: string; name: string; currencyAmount: number; priceNgn: number; bonus?: number; popular?: boolean }>;
  transactions: WalletTransaction[];
  pendingPayments: Array<{ reference: string; amountNgn: number; currencyAmount: number; status: string; createdAt: string }>;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

export interface Friend {
  id: string;
  username: string;
  displayName: string;
  avatar?: string;
  online: boolean;
  gameTitle?: string;
  gameSlug?: string;
  instanceId?: string;
  lastSeenAt?: string;
}

export interface FriendRequest {
  id: string;
  user: { _id?: string; username: string; displayName: string; avatar?: string };
  createdAt: string;
}

export interface DirectMessageDTO {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export interface ConversationDTO {
  friend: { id: string; username: string; displayName: string; avatar?: string };
  latest: { body: string; mine: boolean; createdAt: string; read: boolean } | null;
}

export interface ProjectSummary {
  id: string;
  title: string;
  description: string;
  thumbnail?: string;
  version: number;
  publishedGameId?: string | null;
  lastSavedAt?: string;
  updatedAt: string;
  category?: string;
}

export interface ProjectDetail {
  id: string;
  title: string;
  description: string;
  thumbnail?: string;
  sceneData: SceneData;
  settings: GameSettingsData;
  version: number;
  publishedGameId?: string | null;
  lastSavedAt?: string;
  autosave: boolean;
  aiMemory?: ProjectAIMemory;
  updatedAt: string;
}

export interface CreatorEarnings {
  currencyName: string;
  commissionRate: number;
  bloxNgnRate: number;
  payoutMinNgn: number;
  totals: {
    grossNgn: number;
    pendingNgn: number;
    availableNgn: number;
    paidNgn: number;
    sales: number;
  };
  earnings: Array<{
    id: string;
    gameId: string | null;
    grossAmount: number;
    grossNgn: number;
    platformCommission: number;
    netAmount: number;
    status: string;
    createdAt: string;
  }>;
  purchases: Array<{
    id: string;
    itemName: string;
    amount: number;
    ngnValue: number;
    game?: { title: string; slug: string };
    listing?: { title: string };
    sourceType?: 'game_purchase' | 'marketplace_purchase';
    createdAt: string;
  }>;
  payouts: Array<{
    id: string;
    amountNgn: number;
    status: string;
    method: string;
    createdAt: string;
  }>;
}

export interface CreatorAnalytics {
  totals: {
    games: number;
    published: number;
    visits: number;
    activePlayers: number;
    likes: number;
    sessionsLast30: number;
    uniquePlayersLast30: number;
    purchasesLast30: number;
    revenueLast30Ngn: number;
    pendingEarningsNgn: number;
    availableEarningsNgn: number;
    paidEarningsNgn: number;
  };
  games: Array<{
    id: string;
    title: string;
    slug: string;
    thumbnail?: string;
    status: string;
    totalVisits: number;
    activePlayers: number;
    likes: number;
    rating: number;
    items: number;
    sessionsLast30: number;
    uniquePlayersLast30: number;
    salesLast30: number;
    revenueLast30Ngn: number;
  }>;
  daily: Array<{ date: string; sessions: number }>;
  dailyRevenue: Array<{ date: string; revenueNgn: number }>;
}

export interface AdminOverview {
  users: { total: number; active24h: number; newThisWeek: number };
  games: { total: number; published: number; totalVisits: number };
  sessions: { activeServers: number; activePlayers: number };
  revenue: { topupsNgn: number; bloxSold: number; grossCreatorSalesNgn: number; commissionNgn: number };
  pendingPayouts: number;
  openReports: number;
}

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  avatar?: string;
  role: string;
  walletBalance: number;
  status: string;
  stats?: Record<string, number>;
  createdAt: string;
  lastSeenAt?: string;
  badges: string[];
}

export interface AdminGame {
  id: string;
  title: string;
  slug: string;
  thumbnail?: string;
  status: string;
  visibility?: string;
  featured: boolean;
  category: string;
  creator?: { username?: string; email?: string } | string;
  totalVisits: number;
  activePlayers: number;
  likes: number;
  reportCount?: number;
  moderation?: { status: string; note?: string };
  createdAt: string;
  publishedAt?: string;
}

export interface AdminServer {
  _id: string;
  instanceId: string;
  gameId?: { title?: string; slug?: string } | string;
  name?: string;
  region: string;
  currentPlayers: number;
  maxPlayers: number;
  status: string;
  isPrivate: boolean;
  serverUrl: string;
  lastHeartbeat: string;
  createdAt: string;
}

export interface AdminReport {
  _id: string;
  reason: string;
  description: string;
  status: string;
  createdAt: string;
  reporterId?: { username: string; displayName: string };
  reportedUserId?: { username: string; displayName: string };
  gameId?: { title: string; slug: string; thumbnail?: string; status: string };
}

export interface AdminPayout {
  _id: string;
  amountNgn: number;
  status: string;
  method: string;
  createdAt: string;
  creatorId?: { username: string; displayName: string; email: string };
  payoutDetails?: { bankName?: string; accountNumber?: string; accountName?: string };
  note?: string;
}

export interface PlatformSettings {
  _id?: string;
  currencyName: string;
  commissionRate: number;
  bloxNgnRate: number;
  packages: WalletOverview['packages'];
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maxPlayersDefault: number;
  serverCapacity: number;
  payoutMinNgn: number;
  earningHoldDays: number;
}

export interface JoinResult {
  server: ServerSummary;
  socketUrl: string;
  token: string;
  instanceId: string;
}

export interface AssetEntry {
  id: string;
  name: string;
  category: string;
  type: string;
  kind: string;
  description: string;
  tags: string[];
  url?: string;
  thumbnail?: string;
  fileSize?: number;
  source: 'stock' | 'upload' | 'kenney';
  pack?: string;
  essential?: boolean;
  parts?: Array<{
    kind: string;
    position: { x: number; y: number; z: number };
    rotation?: { x: number; y: number; z: number };
    scale: { x: number; y: number; z: number };
    color: string;
    material: string;
  }>;
  color?: string;
  material?: string;
  scale?: { x: number; y: number; z: number };
}

export interface AuthConfig {
  googleEnabled: boolean;
  clientId?: string;
  nativeRedirect?: string;
  webUrl?: string;
}
