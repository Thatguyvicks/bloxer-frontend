import type { AvatarConfig, EmoteId, GameCardDTO, Paginated } from '@bloxer/shared';
import { api } from './api';
import { API_URL, getAccessToken } from './session';
import type {
  AdminGame,
  AdminOverview,
  AdminPayout,
  AdminReport,
  AdminServer,
  AdminUser,
  AssetEntry,
  AuthConfig,
  CreatorAnalytics,
  CreatorEarnings,
  ConversationDTO,
  DirectMessageDTO,
  Friend,
  FriendRequest,
  GameDetail,
  HomeFeed,
  JoinResult,
  NotificationItem,
  PlatformSettings,
  ProfileData,
  ProjectDetail,
  ProjectSummary,
  Review,
  ServerSummary,
  WalletOverview,
} from './types';

/* ----------------------------- discovery ----------------------------- */

export function fetchHome(): Promise<HomeFeed> {
  return api('/games/home');
}

export function fetchGames(params: {
  q?: string;
  category?: string;
  sort?: string;
  players?: string;
  page?: number;
  pageSize?: number;
}): Promise<Paginated<GameCardDTO>> {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  return api(`/games?${search.toString()}`);
}

export function fetchGame(slug: string): Promise<GameDetail> {
  return api(`/games/${encodeURIComponent(slug)}`);
}

export function fetchReviews(slug: string): Promise<{ items: Review[] }> {
  return api(`/games/${encodeURIComponent(slug)}/reviews`);
}

export function reviewGame(id: string, rating: number, text: string): Promise<{ ok: boolean; rating: number; ratingCount: number }> {
  return api(`/games/${id}/reviews`, { method: 'POST', body: { rating, text } });
}

export function likeGame(id: string): Promise<{ liked: boolean; likes: number }> {
  return api(`/games/${id}/like`, { method: 'POST' });
}

export function unlikeGame(id: string): Promise<{ liked: boolean; likes: number }> {
  return api(`/games/${id}/like`, { method: 'DELETE' });
}

export function favoriteGame(id: string): Promise<{ favorited: boolean; favorites: number }> {
  return api(`/games/${id}/favorite`, { method: 'POST' });
}

export function unfavoriteGame(id: string): Promise<{ favorited: boolean; favorites: number }> {
  return api(`/games/${id}/favorite`, { method: 'DELETE' });
}

export function reportGame(id: string, reason: string, description: string): Promise<{ ok: boolean }> {
  return api(`/games/${id}/report`, { method: 'POST', body: { reason, description } });
}

export function purchaseItem(gameId: string, itemId: string): Promise<{ ok: boolean; balance: number; item: { id: string; name: string } }> {
  return api(`/games/${gameId}/purchase`, { method: 'POST', body: { itemId } });
}

/* ----------------------------- sessions ----------------------------- */

export function joinGame(gameId: string, options: { inviteCode?: string; instanceId?: string; private?: boolean } = {}): Promise<JoinResult> {
  return api(`/games/${gameId}/join`, { method: 'POST', body: options });
}

export function leaveGame(gameId: string, instanceId: string): Promise<{ ok: boolean }> {
  return api(`/games/${gameId}/leave`, { method: 'POST', body: { instanceId } });
}

export function fetchServers(gameId: string): Promise<{ items: ServerSummary[] }> {
  return api(`/games/${gameId}/servers`);
}

export function createPrivateServer(gameId: string): Promise<{ server: ServerSummary }> {
  return api(`/games/${gameId}/servers/private`, { method: 'POST' });
}

export function joinByCode(code: string): Promise<JoinResult> {
  return api('/games/join-by-code', { method: 'POST', body: { code } });
}

/* ----------------------------- users ----------------------------- */

export function fetchProfile(username: string): Promise<ProfileData> {
  return api(`/users/${encodeURIComponent(username)}`);
}

export function fetchMyAvatar(): Promise<AvatarConfig> {
  return api('/users/me/avatar');
}

export function updateMyAvatar(avatarConfig: AvatarConfig): Promise<{ avatarConfig: AvatarConfig }> {
  return api('/users/me/avatar', { method: 'PUT', body: avatarConfig });
}

export interface MarketplaceItemDTO { id: string; title: string; description: string; slot: 'eyewear' | 'face' | 'back'; priceBlox: number; sales: number; owned?: boolean; asset: { storageUrl: string; thumbnail?: string } | null; creator: { username: string; displayName?: string } | null; }
export function fetchMarketplace(): Promise<{ items: MarketplaceItemDTO[] }> { return api('/marketplace'); }
export function buyMarketplaceItem(id: string): Promise<{ balance: number }> { return api(`/marketplace/${id}/purchase`, { method: 'POST' }); }
export function fetchMyMarketplaceListings(): Promise<{ items: Array<Record<string, unknown>> }> { return api('/marketplace/mine'); }
export function createMarketplaceListing(body: { assetId: string; title: string; description: string; slot: 'eyewear' | 'face' | 'back'; priceBlox: number; rightsConfirmed: true }): Promise<unknown> { return api('/marketplace', { method: 'POST', body }); }
export interface PendingMarketplaceListing { _id: string; title: string; description: string; slot: string; priceBlox: number; createdAt: string; creatorId?: { username: string }; assetId?: { name: string; storageUrl: string; fileSize: number }; }
export function fetchPendingMarketplaceListings(): Promise<{ items: PendingMarketplaceListing[] }> { return api('/admin/marketplace/pending'); }
export function reviewMarketplaceListing(id: string, status: 'active' | 'rejected', reviewNote: string): Promise<unknown> { return api(`/admin/marketplace/${id}`, { method: 'PATCH', body: { status, reviewNote } }); }
export async function fetchMarketplaceReviewModel(id: string): Promise<Blob> {
  const token = getAccessToken();
  const response = await fetch(`${API_URL}/api/admin/marketplace/${id}/model`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'include' });
  if (!response.ok) throw new Error(`Model preview request failed (${response.status})`);
  return response.blob();
}

export function updateMyEmotes(equippedEmotes: EmoteId[]): Promise<{ equippedEmotes: EmoteId[] }> {
  return api('/users/me/emotes', { method: 'PUT', body: { equippedEmotes } });
}

export function updateProfile(body: { username?: string; displayName?: string; bio?: string; avatar?: string }): Promise<Record<string, unknown>> {
  return api('/users/profile', { method: 'PATCH', body });
}

export function searchUsers(q: string): Promise<{ items: ProfileData[] }> {
  return api(`/users/search?q=${encodeURIComponent(q)}`);
}

export function followUser(id: string): Promise<{ following: boolean; followers: number }> {
  return api(`/users/${id}/follow`, { method: 'POST' });
}

export function unfollowUser(id: string): Promise<{ following: boolean; followers: number }> {
  return api(`/users/${id}/follow`, { method: 'DELETE' });
}

export function fetchRecentlyPlayed(): Promise<{ items: GameCardDTO[] }> {
  return api('/users/me/recently-played');
}

/* ----------------------------- social ----------------------------- */

export function fetchNotifications(page = 1): Promise<{
  items: NotificationItem[];
  total: number;
  unread: number;
  page: number;
  totalPages: number;
}> {
  return api(`/social/notifications?page=${page}`);
}

export function markNotificationRead(id: string): Promise<{ ok: boolean }> {
  return api(`/social/notifications/${id}/read`, { method: 'PATCH' });
}

export function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  return api('/social/notifications/read-all', { method: 'POST' });
}

export function fetchFriends(): Promise<{ items: Friend[] }> {
  return api('/social/friends');
}

export function fetchFriendRequests(): Promise<{ incoming: FriendRequest[]; outgoing: FriendRequest[] }> {
  return api('/social/friends/requests');
}

export function fetchConversations(): Promise<{ items: ConversationDTO[] }> {
  return api('/social/messages');
}

export function fetchDirectMessages(friendId: string): Promise<{ friend: ConversationDTO['friend']; items: DirectMessageDTO[] }> {
  return api(`/social/messages/${encodeURIComponent(friendId)}`);
}

export function sendDirectMessage(friendId: string, body: string): Promise<DirectMessageDTO> {
  return api(`/social/messages/${encodeURIComponent(friendId)}`, { method: 'POST', body: { body } });
}

export function sendFriendRequest(userId: string): Promise<{ ok: boolean }> {
  return api('/social/friends/request', { method: 'POST', body: { userId } });
}

export function acceptFriendRequest(id: string): Promise<{ ok: boolean }> {
  return api(`/social/friends/${id}/accept`, { method: 'POST' });
}

export function rejectFriendRequest(id: string): Promise<{ ok: boolean }> {
  return api(`/social/friends/${id}/reject`, { method: 'POST' });
}

export function removeFriend(id: string): Promise<{ ok: boolean }> {
  return api(`/social/friends/${id}`, { method: 'DELETE' });
}

export function reportUser(reportedUserId: string, reason: 'inappropriate' | 'copyright' | 'scam' | 'harassment' | 'broken' | 'other', description: string): Promise<{ ok: boolean }> {
  return api('/social/reports', { method: 'POST', body: { reportedUserId, reason, description } });
}

/* ----------------------------- wallet ----------------------------- */

export function fetchWallet(): Promise<WalletOverview> {
  return api('/wallet');
}

export function fetchWalletPackages(): Promise<{
  currencyName: string;
  packages: WalletOverview['packages'];
  paymentsEnabled: boolean;
  bloxNgnRate: number;
}> {
  return api('/wallet/packages');
}

export function initializePayment(packageId: string): Promise<{ reference: string; authorizationUrl?: string; accessCode?: string; amountNgn: number; currencyAmount: number }> {
  return api('/wallet/initialize-payment', { method: 'POST', body: { packageId } });
}

export function verifyPayment(reference: string): Promise<{ status: string; balance: number; duplicate?: boolean }> {
  return api('/wallet/verify-payment', { method: 'POST', body: { reference } });
}

export function fetchPaymentStatus(reference: string): Promise<{
  reference: string;
  status: string;
  amount: number;
  currencyAmount: number;
  packageId: string;
  createdAt: string;
  verifiedAt?: string;
}> {
  return api(`/wallet/payments/${encodeURIComponent(reference)}`);
}

/* ----------------------------- creator ----------------------------- */

export function fetchCreatorEarnings(): Promise<CreatorEarnings> {
  return api('/creator/earnings');
}

export function fetchCreatorAnalytics(): Promise<CreatorAnalytics> {
  return api('/creator/analytics');
}

export function fetchBanks(): Promise<{ items: Array<{ name: string; code: string }>; paystackEnabled: boolean }> {
  return api('/creator/banks');
}

export function requestPayout(body: {
  amountNgn: number;
  method: 'paystack' | 'manual';
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
}): Promise<{ id: string; status: string; amountNgn: number }> {
  return api('/creator/payout-request', { method: 'POST', body });
}

/* ----------------------------- studio ----------------------------- */

export function fetchProjects(): Promise<{ items: ProjectSummary[] }> {
  return api('/projects');
}

export function createProject(body: { title: string; description?: string; sceneData?: ProjectDetail['sceneData']; settings?: ProjectDetail['settings'] }): Promise<{ id: string; title: string; version: number }> {
  return api('/projects', { method: 'POST', body });
}

export function fetchProject(id: string): Promise<ProjectDetail> {
  return api(`/projects/${id}`);
}

export function saveProject(
  id: string,
  body: {
    title?: string;
    description?: string;
    thumbnail?: string;
    sceneData?: ProjectDetail['sceneData'];
    settings?: ProjectDetail['settings'];
    autosave?: boolean;
    expectedVersion?: number;
  },
): Promise<{ version: number; lastSavedAt: string }> {
  return api(`/projects/${id}`, { method: 'PATCH', body });
}

export function deleteProject(id: string): Promise<{ ok: boolean }> {
  return api(`/projects/${id}`, { method: 'DELETE' });
}

export function fetchVersions(id: string): Promise<{
  current: number;
  items: Array<{ id: string; versionNumber: number; label: string; createdAt: string }>;
}> {
  return api(`/projects/${id}/versions`);
}

export function createVersion(id: string, label?: string): Promise<{ id: string; versionNumber: number }> {
  return api(`/projects/${id}/versions`, { method: 'POST', body: { label } });
}

export function restoreVersion(id: string, versionNumber: number): Promise<{ version: number; sceneData: ProjectDetail['sceneData']; settings: ProjectDetail['settings'] }> {
  return api(`/projects/${id}/restore`, { method: 'POST', body: { versionNumber } });
}

export interface ProjectAIJob {
  jobId: string;
  status: 'queued' | 'processing' | 'succeeded' | 'failed';
  stage: 'queued' | 'preparing' | 'generating' | 'validating' | 'saving' | 'complete' | 'failed';
  message: string;
  progress: number;
  tokenCost: number;
  tokenBalance?: number;
  createdAt: string;
  finishedAt?: string;
  error?: string;
}

export function runProjectAI(id: string, prompt: string, operation: 'generate' | 'edit', requestId: string): Promise<ProjectAIJob> {
  return api(`/projects/${id}/ai`, { method: 'POST', body: { prompt, operation, confirmed: true, requestId } });
}

export function fetchProjectAIJob(id: string, jobId: string): Promise<ProjectAIJob> {
  return api(`/projects/${id}/ai/jobs/${encodeURIComponent(jobId)}`);
}

export function fetchAIHistory(id: string): Promise<{ items: Array<{ id: string; operationType: 'generate' | 'edit'; prompt: string; assistantMessage?: string; developmentPlan?: string[]; status: string; tokenCost: number; createdAt: string }> }> {
  return api(`/projects/${id}/ai/history`);
}

export interface AITokenOverview {
  balances: { free: number; purchased: number; promotional: number; total: number };
  pricing: Record<'generate' | 'edit', number>;
  packages: Array<{ packageId: string; name: string; description: string; tokenQuantity: number; bonusTokens: number; priceNGN: number }>;
  paymentsEnabled: boolean;
  transactions: Array<{ id: string; type: string; amount: number; balanceBefore: number; balanceAfter: number; reference: string; createdAt: string }>;
}

export function fetchAITokens(): Promise<AITokenOverview> {
  return api('/ai/tokens');
}

export function initializeAITokenPurchase(packageId: string, returnTo?: string): Promise<{ reference: string; authorizationUrl: string; amountNGN: number; tokenQuantity: number }> {
  return api('/ai/tokens/purchase', { method: 'POST', body: { packageId, returnTo } });
}

export function verifyAITokenPurchase(reference: string): Promise<AITokenOverview['balances'] & { duplicate: boolean }> {
  return api('/ai/tokens/verify', { method: 'POST', body: { reference } });
}

export interface AdminAITokenData {
  pricing: Array<{ operationType: 'generate' | 'edit'; tokenCost: number; enabled: boolean }>;
  packages: Array<{ packageId: string; name: string; description: string; tokenQuantity: number; bonusTokens: number; priceNGN: number; active: boolean; displayOrder: number }>;
  analytics: { generations: { total: number; succeeded: number; failed: number }; tokens: { prompt: number; output: number; consumed: number; freeDistributed: number }; revenue: { ngn: number; packages: number; tokensSold: number; estimatedGeminiCostNGN: number | null } };
}

export function fetchAdminAI(): Promise<AdminAITokenData> {
  return api('/admin/ai');
}
export function updateAdminAIPricing(body: { operationType: 'generate' | 'edit'; tokenCost: number; enabled: boolean }): Promise<AdminAITokenData['pricing'][number]> {
  return api('/admin/ai/pricing', { method: 'PATCH', body });
}
export function updateAdminAITokenPackage(packageId: string, body: Omit<AdminAITokenData['packages'][number], 'packageId'>): Promise<{ ok: boolean; packageId: string }> {
  return api(`/admin/ai/packages/${encodeURIComponent(packageId)}`, { method: 'PUT', body });
}
export function grantAdminAITokens(userId: string, amount: number, note: string): Promise<{ ok: boolean; total: number }> {
  return api(`/admin/ai/users/${userId}/grant`, { method: 'POST', body: { amount, note } });
}

export function fetchThemePreference(): Promise<{ selectedTheme: string; accentColor: string | null; appearanceMode: 'system' | 'manual' }> {
  return api('/users/me/theme');
}
export function updateThemePreference(body: { selectedTheme: string; accentColor: string | null }): Promise<{ selectedTheme: string; accentColor: string | null; appearanceMode: 'system' | 'manual' }> {
  return api('/users/me/theme', { method: 'PUT', body });
}

export function publishProject(
  id: string,
  body: {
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
    confirmedRights: boolean;
  },
): Promise<{ ok: boolean; gameId: string; slug: string; version: number }> {
  return api(`/projects/${id}/publish`, { method: 'POST', body });
}

export function fetchMyGames(): Promise<{
  items: Array<{
    id: string;
    title: string;
    slug: string;
    thumbnail?: string;
    status: string;
    category: string;
    activePlayers: number;
    totalVisits: number;
    likes: number;
    favorites: number;
    averageRating: number;
    ratingCount: number;
    updatedAt: string;
    publishedAt?: string;
  }>;
}> {
  return api('/games/mine');
}

/* ----------------------------- assets ----------------------------- */

export function fetchAssets(params: { q?: string; category?: string; type?: string; page?: number; pageSize?: number } = {}): Promise<{
  items: AssetEntry[];
  page: number;
  total: number;
  totalPages: number;
  categories: string[];
}> {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  return api(`/assets?${search.toString()}`);
}

export function uploadAsset(file: File, body: { name: string; assetType: string; category?: string }): Promise<{
  id: string;
  url: string;
  name: string;
  mimeType: string;
  assetType: string;
  size: number;
}> {
  const form = new FormData();
  form.append('file', file);
  form.append('name', body.name);
  form.append('assetType', body.assetType);
  if (body.category) form.append('category', body.category);
  return api('/assets/upload', { method: 'POST', body: form, formData: true });
}

export function uploadMarketplaceModel(file: File, name: string): Promise<{ id: string; url: string; name: string; mimeType: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  form.append('name', name);
  return api('/assets/marketplace-upload', { method: 'POST', body: form, formData: true });
}

/* ----------------------------- auth config ----------------------------- */

export function fetchAuthConfig(): Promise<AuthConfig> {
  return api('/auth/config');
}

export function createNativeHandoff(): Promise<{ code: string; expiresIn: number }> {
  return api('/auth/native-handoff', { method: 'POST' });
}

/* ----------------------------- admin ----------------------------- */

export function fetchAdminOverview(): Promise<AdminOverview> {
  return api('/admin/overview');
}

export function fetchAdminUsers(params: { q?: string; page?: number; role?: string; status?: string } = {}): Promise<{
  items: AdminUser[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  return api(`/admin/users?${search.toString()}`);
}

export function adminUserAction(id: string, body: { action: string; role?: string; reason?: string }): Promise<{ ok: boolean }> {
  return api(`/admin/users/${id}`, { method: 'PATCH', body });
}

export function grantAdminUserCoins(id: string, amount: number, note: string): Promise<{ ok: boolean; balance: number }> {
  return api(`/admin/users/${id}/coins`, { method: 'POST', body: { amount, note } });
}

export interface AdminPromo {
  id: string;
  title: string;
  description: string;
  goal: number;
  rewardBlox: number;
  active: boolean;
  createdAt: string;
  invites: Array<{ username: string; displayName: string; progress: number; rewarded: boolean; link: string }>;
}
export function fetchAdminPromos(): Promise<{ items: AdminPromo[] }> { return api('/admin/promos'); }
export function createAdminPromo(body: { title: string; description: string; goal: number; rewardBlox: number }): Promise<{ ok: boolean; id: string; linksGenerated: number }> {
  return api('/admin/promos', { method: 'POST', body });
}

export function fetchAdminGames(params: { page?: number; status?: string; q?: string } = {}): Promise<{
  items: AdminGame[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  return api(`/admin/games?${search.toString()}`);
}

export function adminGameAction(id: string, body: { action: string; note?: string }): Promise<{ ok: boolean }> {
  return api(`/admin/games/${id}`, { method: 'PATCH', body });
}

export function fetchAdminReports(status?: string): Promise<{
  items: AdminReport[];
  total: number;
  page: number;
  totalPages: number;
}> {
  return api(`/admin/reports${status ? `?status=${status}` : ''}`);
}

export function resolveReport(id: string, body: { status: string; resolutionNote?: string }): Promise<{ ok: boolean }> {
  return api(`/admin/reports/${id}`, { method: 'PATCH', body });
}

export function fetchAdminPayments(): Promise<Record<string, unknown>> {
  return api('/admin/payments');
}

export function fetchAdminPayouts(): Promise<{ items: AdminPayout[] }> {
  return api('/admin/payouts');
}

export function approvePayout(id: string, note?: string): Promise<{ ok: boolean; errors?: string[] }> {
  return api(`/admin/payouts/${id}/approve`, { method: 'POST', body: { note } });
}

export function rejectPayout(id: string, note?: string): Promise<{ ok: boolean }> {
  return api(`/admin/payouts/${id}/reject`, { method: 'POST', body: { note } });
}

export function fetchPlatformSettings(): Promise<PlatformSettings> {
  return api('/admin/settings');
}

export function updatePlatformSettings(body: Partial<PlatformSettings>): Promise<PlatformSettings> {
  return api('/admin/settings', { method: 'PATCH', body });
}

export function fetchActiveServers(): Promise<{ items: AdminServer[] }> {
  return api('/admin/servers');
}

export function fetchAdminCategories(): Promise<{ items: Array<{ id: string; name: string; slug: string; active: boolean; description?: string }> }> {
  return api('/admin/categories');
}

export function fetchAdminAuditLogs(): Promise<{ items: Array<{ _id: string; action: string; targetType?: string; targetId?: string; createdAt: string; actorId?: { username?: string; role?: string }; meta?: Record<string, unknown> }> }> {
  return api('/admin/audit-logs');
}
