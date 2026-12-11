import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Coins,
  Copy,
  Gift,
  Gamepad2,
  Gauge,
  RotateCcw,
  Search,
  Server,
  Settings2,
  Shield,
  Star,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  AdminGame,
  AdminOverview,
  AdminPayout,
  AdminReport,
  AdminServer,
  AdminUser,
  PlatformSettings,
} from '../lib/types';
import {
  adminGameAction,
  adminUserAction,
  grantAdminUserCoins,
  createAdminPromo,
  fetchAdminPromos,
  type AdminPromo,
  approvePayout,
  fetchActiveServers,
  fetchAdminGames,
  fetchAdminOverview,
  fetchAdminPayouts,
  fetchAdminReports,
  fetchAdminUsers,
  fetchPlatformSettings,
  rejectPayout,
  resolveReport,
  updatePlatformSettings,
} from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { assetUrl } from '../lib/session';
import AITokenAdminPanel from './admin/AITokenAdminPanel';
import MarketplaceReviewPanel from './admin/MarketplaceReviewPanel';
import { formatNaira, formatNumber, timeAgo } from '../lib/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageLoader,
  Select,
  Stat,
  Tabs,
  Textarea,
  Toggle,
} from '../components/ui';

type Tab = 'overview' | 'users' | 'games' | 'reports' | 'payouts' | 'servers' | 'settings' | 'ai' | 'promos' | 'marketplace';

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  withNote?: boolean;
  noteLabel?: string;
  amountInput?: boolean;
  onConfirm: (note: string) => Promise<void>;
}

export default function AdminPage() {
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'administrator';
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<AdminOverview | null>(null);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [userRole, setUserRole] = useState('');
  const [userStatus, setUserStatus] = useState('');

  const [games, setGames] = useState<AdminGame[]>([]);
  const [gameQuery, setGameQuery] = useState('');
  const [gameStatus, setGameStatus] = useState('');

  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportStatus, setReportStatus] = useState('open');

  const [payouts, setPayouts] = useState<AdminPayout[]>([]);
  const [servers, setServers] = useState<AdminServer[]>([]);
  const [promos, setPromos] = useState<AdminPromo[]>([]);
  const [promoTitle, setPromoTitle] = useState('');
  const [promoDescription, setPromoDescription] = useState('');
  const [promoGoal, setPromoGoal] = useState(3);
  const [promoReward, setPromoReward] = useState(100);
  const [promoBusy, setPromoBusy] = useState(false);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmNote, setConfirmNote] = useState('');

  const loadOverview = () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    fetchAdminOverview()
      .then(setOverview)
      .catch((err: Error) => toast.error('Could not load overview', err.message))
      .finally(() => setLoading(false));
  };

  const loadUsers = () => {
    fetchAdminUsers({ q: userQuery, role: userRole || undefined, status: userStatus || undefined })
      .then((data) => setUsers(data.items))
      .catch((err: Error) => toast.error('Could not load users', err.message));
  };

  const loadGames = () => {
    fetchAdminGames({ q: gameQuery, status: gameStatus || undefined })
      .then((data) => setGames(data.items))
      .catch((err: Error) => toast.error('Could not load games', err.message));
  };

  const loadReports = () => {
    fetchAdminReports(reportStatus || undefined)
      .then((data) => setReports(data.items))
      .catch((err: Error) => toast.error('Could not load reports', err.message));
  };

  const loadPayouts = () => {
    if (!isAdmin) return;
    fetchAdminPayouts()
      .then((data) => setPayouts(data.items))
      .catch((err: Error) => toast.error('Could not load payouts', err.message));
  };

  const loadServers = () => {
    fetchActiveServers()
      .then((data) => setServers(data.items))
      .catch((err: Error) => toast.error('Could not load servers', err.message));
  };

  const loadSettings = () => {
    if (!isAdmin) return;
    fetchPlatformSettings()
      .then(setSettings)
      .catch((err: Error) => toast.error('Could not load settings', err.message));
  };

  useEffect(() => {
    loadOverview();
    if (!isAdmin) setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    if (tab === 'users') loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, userQuery, userRole, userStatus]);

  useEffect(() => {
    if (tab === 'games') loadGames();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, gameQuery, gameStatus]);

  useEffect(() => {
    if (tab === 'reports') loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, reportStatus]);

  useEffect(() => {
    if (tab === 'payouts') loadPayouts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === 'servers') loadServers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab !== 'promos') return;
    fetchAdminPromos().then((data) => setPromos(data.items)).catch((err: Error) => toast.error('Could not load promotions', err.message));
  }, [tab]);

  useEffect(() => {
    if (tab === 'settings') loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const runConfirm = async () => {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      await confirm.onConfirm(confirmNote.trim());
      setConfirm(null);
      setConfirmNote('');
    } catch (err) {
      toast.error('Action failed', err instanceof Error ? err.message : undefined);
    } finally {
      setConfirmBusy(false);
    }
  };

  const userAction = async (target: AdminUser, action: 'suspend' | 'ban' | 'restore') => {
    const label = action === 'restore' ? 'restore' : action;
    setConfirmNote('');
    setConfirm({
      title: `${label[0].toUpperCase()}${label.slice(1)} ${target.displayName}?`,
      message:
        action === 'restore'
          ? 'This restores the account and lets the user sign in again.'
          : action === 'suspend'
            ? 'The user will be signed out and blocked from signing in until restored.'
            : 'The user will be signed out, blocked, and their published games will be unpublished.',
      confirmLabel: action === 'restore' ? 'Restore account' : action === 'suspend' ? 'Suspend account' : 'Ban account',
      tone: action === 'restore' ? 'primary' : 'danger',
      withNote: action !== 'restore',
      noteLabel: 'Reason (shown in the audit log)',
      onConfirm: async (note) => {
        await adminUserAction(target.id, { action, reason: note || undefined });
        toast.success(`Account ${action === 'restore' ? 'restored' : `${action}ned`}`);
        loadUsers();
      },
    });
  };

  const changeRole = async (target: AdminUser, role: string) => {
    try {
      await adminUserAction(target.id, { action: 'role', role });
      toast.success('Role updated', `${target.displayName} is now ${role}.`);
      loadUsers();
    } catch (err) {
      toast.error('Could not update role', err instanceof Error ? err.message : undefined);
    }
  };

  const grantCoins = (target: AdminUser) => {
    setConfirmNote('');
    setConfirm({
      title: `Add Blox to ${target.displayName}`,
      message: 'Grant a wallet balance adjustment. This is recorded in the audit log.',
      confirmLabel: 'Add Blox',
      withNote: true,
      amountInput: true,
      noteLabel: 'Amount of Blox',
      onConfirm: async (value) => {
        const amount = Number(value);
        if (!Number.isSafeInteger(amount) || amount < 1) throw new Error('Enter a positive whole number of Blox.');
        await grantAdminUserCoins(target.id, amount, 'Admin wallet grant');
        toast.success(`${formatNumber(amount)} Blox added`, target.displayName);
        loadUsers();
      },
    });
  };

  const gameAction = async (target: AdminGame, action: 'unpublish' | 'remove' | 'restore' | 'feature' | 'unfeature') => {
    if (action === 'feature' || action === 'unfeature') {
      try {
        await adminGameAction(target.id, { action });
        toast.success(action === 'feature' ? 'Game featured' : 'Game unfeatured');
        loadGames();
      } catch (err) {
        toast.error('Could not update game', err instanceof Error ? err.message : undefined);
      }
      return;
    }
    setConfirmNote('');
    setConfirm({
      title: `${action === 'unpublish' ? 'Unpublish' : action === 'remove' ? 'Remove' : 'Restore'} ${target.title}?`,
      message:
        action === 'remove'
          ? 'The game will be removed from the platform and made private. This notifies the creator.'
          : action === 'unpublish'
            ? 'The game will be hidden from players. The creator is notified and can resolve the issue.'
            : 'The game will be published again and visible in the directory.',
      confirmLabel: action === 'remove' ? 'Remove game' : action === 'unpublish' ? 'Unpublish game' : 'Restore game',
      tone: action === 'restore' ? 'primary' : 'danger',
      withNote: true,
      noteLabel: 'Moderator note (shared with the creator)',
      onConfirm: async (note) => {
        await adminGameAction(target.id, { action, note: note || undefined });
        toast.success('Game updated');
        loadGames();
      },
    });
  };

  const resolve = async (report: AdminReport, status: 'resolved' | 'dismissed' | 'reviewing') => {
    try {
      await resolveReport(report._id, { status, resolutionNote: status === 'resolved' ? 'Action taken by moderation team' : undefined });
      toast.success(status === 'reviewing' ? 'Report marked as reviewing' : `Report ${status}`);
      loadReports();
    } catch (err) {
      toast.error('Could not update report', err instanceof Error ? err.message : undefined);
    }
  };

  const payoutAction = async (payout: AdminPayout, approve: boolean) => {
    setConfirmNote('');
    setConfirm({
      title: `${approve ? 'Approve' : 'Reject'} ${formatNaira(payout.amountNgn)} payout?`,
      message: approve
        ? `This will ${payout.method === 'paystack' ? 'send a Paystack transfer to' : 'mark as paid for'} ${payout.creatorId?.displayName ?? 'this creator'}. Only approve after verifying the bank details.`
        : 'The request will be rejected and the earnings released back to the creator.',
      confirmLabel: approve ? 'Approve payout' : 'Reject payout',
      tone: approve ? 'primary' : 'danger',
      withNote: true,
      noteLabel: 'Note',
      onConfirm: async (note) => {
        if (approve) {
          const result = await approvePayout(payout._id, note || undefined);
          if (result.errors?.length) toast.info('Payout approved with warnings', result.errors.join(' · '));
          else toast.success('Payout approved');
        } else {
          await rejectPayout(payout._id, note || undefined);
          toast.success('Payout rejected');
        }
        loadPayouts();
        loadOverview();
      },
    });
  };

  const saveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const updated = await updatePlatformSettings(settings);
      setSettings(updated);
      toast.success('Platform settings saved');
    } catch (err) {
      toast.error('Could not save settings', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingSettings(false);
    }
  };

  const sendPromo = async (event: React.FormEvent) => {
    event.preventDefault();
    setPromoBusy(true);
    try {
      const result = await createAdminPromo({ title: promoTitle.trim(), description: promoDescription.trim(), goal: promoGoal, rewardBlox: promoReward });
      const data = await fetchAdminPromos();
      setPromos(data.items);
      setPromoTitle(''); setPromoDescription('');
      toast.success('Promotion sent', `${formatNumber(result.linksGenerated)} personal invite links generated.`);
    } catch (err) {
      toast.error('Could not send promotion', err instanceof Error ? err.message : undefined);
    } finally { setPromoBusy(false); }
  };

  const tabs: Array<{ id: Tab; label: string }> = [
    ...(isAdmin ? [{ id: 'overview' as Tab, label: 'Overview' }] : []),
    { id: 'users', label: 'Users' },
    { id: 'games', label: 'Games' },
    { id: 'reports', label: `Reports${overview?.openReports ? ` (${overview.openReports})` : ''}` },
    ...(isAdmin ? [{ id: 'payouts' as Tab, label: `Payouts${overview?.pendingPayouts ? ` (${overview.pendingPayouts})` : ''}` }] : []),
    { id: 'servers', label: 'Servers' },
    ...(isAdmin ? [{ id: 'settings' as Tab, label: 'Settings' }] : []),
    ...(isAdmin ? [{ id: 'ai' as Tab, label: 'AI & Tokens' }] : []),
    ...(isAdmin ? [{ id: 'promos' as Tab, label: 'Events' }] : []),
    ...(isAdmin ? [{ id: 'marketplace' as Tab, label: 'Marketplace review' }] : []),
  ];

  if (loading) return <PageLoader label="Loading admin dashboard…" />;

  return (
    <div className="px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 page-title">
          <Shield className="h-6 w-6 text-accent-300" /> Admin
        </h1>
        <p className="mt-1 text-sm text-white/45">
          {isAdmin ? 'Platform operations, moderation and economy controls.' : 'Moderation tools for reports and user-generated content.'}
        </p>
      </div>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={tabs.map((item) => ({ value: item.id, label: item.label }))} />

      <div className="mt-4">
        {tab === 'overview' && (
          <div className="space-y-4">
            {!overview ? (
              <PageLoader label="Loading platform overview…" />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat label="Users" value={formatNumber(overview.users.total)} icon={<Users className="h-4 w-4" />} hint={`${formatNumber(overview.users.active24h)} active 24h · ${formatNumber(overview.users.newThisWeek)} new this week`} />
                  <Stat label="Games" value={formatNumber(overview.games.total)} icon={<Gamepad2 className="h-4 w-4" />} hint={`${formatNumber(overview.games.published)} published`} />
                  <Stat label="Live players" value={formatNumber(overview.sessions.activePlayers)} icon={<Gauge className="h-4 w-4" />} hint={`${formatNumber(overview.sessions.activeServers)} servers online`} />
                  <Stat label="Top-ups (NGN)" value={formatNaira(overview.revenue.topupsNgn)} icon={<Coins className="h-4 w-4" />} hint={`${formatNumber(overview.revenue.bloxSold)} Blox sold`} />
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <Card>
                    <h2 className="text-sm font-semibold">Creator economy</h2>
                    <div className="mt-3 space-y-2.5 text-sm">
                      <div className="flex justify-between"><span className="text-white/40">Gross creator sales</span><span className="font-medium">{formatNaira(overview.revenue.grossCreatorSalesNgn)}</span></div>
                      <div className="flex justify-between"><span className="text-white/40">Platform commission</span><span className="font-medium text-success">{formatNaira(overview.revenue.commissionNgn)}</span></div>
                      <div className="flex justify-between"><span className="text-white/40">Pending payouts</span><span className="font-medium text-gold">{formatNumber(overview.pendingPayouts)}</span></div>
                    </div>
                  </Card>
                  <Card>
                    <h2 className="text-sm font-semibold">Moderation queue</h2>
                    <div className="mt-3 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-4">
                      <div>
                        <div className="text-2xl font-bold">{formatNumber(overview.openReports)}</div>
                        <div className="text-xs text-white/40">open reports</div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => setTab('reports')}>Review</Button>
                    </div>
                  </Card>
                  <Card>
                    <h2 className="text-sm font-semibold">Quick actions</h2>
                    <div className="mt-3 flex flex-col gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setTab('users')}>Manage users</Button>
                      <Button variant="secondary" size="sm" onClick={() => setTab('games')}>Moderate games</Button>
                      <Button variant="secondary" size="sm" onClick={() => setTab('settings')}>Platform settings</Button>
                    </div>
                  </Card>
                </div>
                <Card className="border-danger/20 bg-danger/5">
                  <p className="flex items-start gap-2 text-xs leading-relaxed text-white/50">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                    Destructive moderation actions (bans, removals, payout approvals) are written to the audit log with the acting moderator.
                    Verify evidence before acting. Maintenance mode is available in Settings.
                  </p>
                </Card>
              </>
            )}
          </div>
        )}

        {tab === 'ai' && isAdmin && <AITokenAdminPanel />}
        {tab === 'marketplace' && isAdmin && <MarketplaceReviewPanel />}

        {tab === 'users' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                <input value={userQuery} onChange={(event) => setUserQuery(event.target.value)} placeholder="Search username, email or display name…" className="input h-9 pl-9 text-sm" />
              </div>
              <Select value={userRole} onChange={(event) => setUserRole(event.target.value)} className="h-9 w-auto text-sm">
                <option value="">All roles</option>
                {['player', 'creator', 'moderator', 'administrator'].map((role) => <option key={role} value={role}>{role}</option>)}
              </Select>
              <Select value={userStatus} onChange={(event) => setUserStatus(event.target.value)} className="h-9 w-auto text-sm">
                <option value="">All statuses</option>
                {['active', 'suspended', 'banned'].map((status) => <option key={status} value={status}>{status}</option>)}
              </Select>
            </div>
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-white/[0.02] text-xs uppercase tracking-wider text-white/30">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">User</th>
                    <th className="px-4 py-2.5 font-medium">Role</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Balance</th>
                    <th className="px-4 py-2.5 font-medium">Joined</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id} className="border-t border-white/[0.05]">
                      <td className="px-4 py-2.5">
                        <Link to={`/profile/${item.username}`} className="font-medium hover:text-accent-300">{item.displayName}</Link>
                        <div className="text-xs text-white/35">@{item.username} · {item.email}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <Select value={item.role} onChange={(event) => void changeRole(item, event.target.value)} className="h-7 w-auto text-xs" disabled={item.id === user?.id}>
                          {['player', 'creator', 'moderator', 'administrator'].map((role) => <option key={role} value={role}>{role}</option>)}
                        </Select>
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={item.status === 'active' ? 'success' : item.status === 'suspended' ? 'warning' : 'danger'}>{item.status}</Badge></td>
                      <td className="px-4 py-2.5 text-right font-medium text-gold">{formatNumber(item.walletBalance)}</td>
                      <td className="px-4 py-2.5 text-xs text-white/40">{timeAgo(item.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => grantCoins(item)} title="Add Blox" aria-label={`Add Blox to ${item.displayName}`}><Coins className="h-3.5 w-3.5 text-gold" /></Button>
                          {item.status === 'active' ? (
                            <>
                              <Button size="sm" variant="ghost" onClick={() => void userAction(item, 'suspend')} title="Suspend"><Ban className="h-3.5 w-3.5" /></Button>
                              <Button size="sm" variant="ghost" onClick={() => void userAction(item, 'ban')} title="Ban"><XCircle className="h-3.5 w-3.5 text-red-300" /></Button>
                            </>
                          ) : (
                            <Button size="sm" variant="secondary" onClick={() => void userAction(item, 'restore')} icon={<RotateCcw className="h-3.5 w-3.5" />}>Restore</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr><td colSpan={6}><div className="py-8"><EmptyState title="No users found" description="Try a different search or filter." /></div></td></tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {tab === 'games' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                <input value={gameQuery} onChange={(event) => setGameQuery(event.target.value)} placeholder="Search title or creator…" className="input h-9 pl-9 text-sm" />
              </div>
              <Select value={gameStatus} onChange={(event) => setGameStatus(event.target.value)} className="h-9 w-auto text-sm">
                <option value="">All statuses</option>
                {['published', 'unpublished', 'removed', 'draft'].map((status) => <option key={status} value={status}>{status}</option>)}
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {games.map((item) => {
                const creatorName = typeof item.creator === 'string' ? item.creator : item.creator?.username;
                return (
                  <Card key={item.id} className="p-3">
                    <div className="flex gap-3">
                      <Link to={`/game/${item.slug}`} className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-ink-800">
                        {item.thumbnail ? <img src={assetUrl(item.thumbnail)} alt="" className="h-full w-full object-cover" /> : null}
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <Link to={`/game/${item.slug}`} className="truncate text-sm font-semibold hover:text-accent-300">{item.title}</Link>
                          <Badge tone={item.status === 'published' ? 'success' : item.status === 'removed' ? 'danger' : 'warning'}>{item.status}</Badge>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-white/35">by {creatorName ?? 'unknown'} · {item.category}</div>
                        <div className="mt-1 flex items-center gap-3 text-[11px] text-white/40">
                          <span>{formatNumber(item.activePlayers)} playing</span>
                          <span>{formatNumber(item.totalVisits)} visits</span>
                          <span>{formatNumber(item.likes)} likes</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => void gameAction(item, item.featured ? 'unfeature' : 'feature')} icon={<Star className={`h-3.5 w-3.5 ${item.featured ? 'fill-gold text-gold' : ''}`} />}>{item.featured ? 'Unfeature' : 'Feature'}</Button>
                      {item.status === 'published' ? (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => void gameAction(item, 'unpublish')}>Unpublish</Button>
                          <Button size="sm" variant="ghost" className="text-red-300" onClick={() => void gameAction(item, 'remove')}>Remove</Button>
                        </>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => void gameAction(item, 'restore')}>Restore</Button>
                      )}
                    </div>
                  </Card>
                );
              })}
              {games.length === 0 && <div className="sm:col-span-2 xl:col-span-3"><EmptyState title="No games found" description="Try a different search or filter." /></div>}
            </div>
          </div>
        )}

        {tab === 'reports' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Select value={reportStatus} onChange={(event) => setReportStatus(event.target.value)} className="h-9 w-auto text-sm">
                <option value="">All reports</option>
                {['open', 'reviewing', 'resolved', 'dismissed'].map((status) => <option key={status} value={status}>{status}</option>)}
              </Select>
            </div>
            {reports.length === 0 ? (
              <EmptyState icon={<CheckCircle2 className="h-6 w-6" />} title="Queue is clear" description="No reports match this filter." />
            ) : (
              <div className="space-y-2">
                {reports.map((report) => (
                  <Card key={report._id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={report.status === 'open' ? 'warning' : report.status === 'resolved' ? 'success' : report.status === 'dismissed' ? 'neutral' : 'info'}>{report.status}</Badge>
                          <span className="text-sm font-semibold capitalize">{report.reason}</span>
                          {report.gameId && <Link to={`/game/${report.gameId.slug}`} className="truncate text-xs text-accent-300 hover:text-accent-200">{report.gameId.title}</Link>}
                        </div>
                        <p className="mt-1 text-sm text-white/55">{report.description || 'No additional details provided.'}</p>
                        <div className="mt-1 text-xs text-white/30">
                          Reported by {report.reporterId?.displayName ?? report.reporterId?.username ?? 'unknown'} · {timeAgo(report.createdAt)}
                          {report.reportedUserId && ` · against ${report.reportedUserId.displayName ?? report.reportedUserId.username}`}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {report.gameId && <Link to={`/game/${report.gameId.slug}`}><Button size="sm" variant="secondary">Open game</Button></Link>}
                        {report.status !== 'reviewing' && report.status !== 'resolved' && report.status !== 'dismissed' && (
                          <Button size="sm" variant="secondary" onClick={() => void resolve(report, 'reviewing')}>Reviewing</Button>
                        )}
                        {report.status !== 'resolved' && <Button size="sm" onClick={() => void resolve(report, 'resolved')}>Resolve</Button>}
                        {report.status !== 'dismissed' && <Button size="sm" variant="ghost" onClick={() => void resolve(report, 'dismissed')}>Dismiss</Button>}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'payouts' && (
          <Card className="overflow-x-auto p-0">
            {payouts.length === 0 ? (
              <div className="p-4"><EmptyState icon={<Wallet className="h-6 w-6" />} title="No payout requests" description="Creator payout requests will appear here." /></div>
            ) : (
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-white/[0.02] text-xs uppercase tracking-wider text-white/30">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Creator</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Method</th>
                    <th className="px-4 py-2.5 font-medium">Bank details</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((payout) => (
                    <tr key={payout._id} className="border-t border-white/[0.05]">
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{payout.creatorId?.displayName ?? 'Unknown'}</div>
                        <div className="text-xs text-white/35">{payout.creatorId?.email}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-gold">{formatNaira(payout.amountNgn)}</td>
                      <td className="px-4 py-2.5 capitalize">{payout.method}</td>
                      <td className="px-4 py-2.5 text-xs text-white/45">
                        {payout.payoutDetails?.bankName ?? '—'}<br />
                        {payout.payoutDetails?.accountNumber ?? ''} {payout.payoutDetails?.accountName ?? ''}
                      </td>
                      <td className="px-4 py-2.5"><Badge tone={payout.status === 'paid' ? 'success' : payout.status === 'pending' ? 'warning' : payout.status === 'rejected' ? 'danger' : 'info'}>{payout.status}</Badge></td>
                      <td className="px-4 py-2.5">
                        {payout.status === 'pending' && (
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" onClick={() => void payoutAction(payout, true)}>Approve</Button>
                            <Button size="sm" variant="ghost" className="text-red-300" onClick={() => void payoutAction(payout, false)}>Reject</Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        )}

        {tab === 'servers' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-white/40">{servers.length} active game server{servers.length === 1 ? '' : 's'} reporting heartbeats.</p>
              <Button size="sm" variant="secondary" onClick={loadServers}>Refresh</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {servers.map((server) => (
                <Card key={server._id} className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold"><Server className="h-4 w-4 text-aqua" /> {typeof server.gameId === 'object' ? server.gameId?.title : 'Game server'}</span>
                    <Badge tone={server.status === 'online' ? 'success' : 'warning'}>{server.status}</Badge>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-white/35">{server.instanceId}</div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded bg-white/[0.03] px-2 py-1"><div className="text-white/35">Players</div><div className="font-medium">{server.currentPlayers}/{server.maxPlayers}</div></div>
                    <div className="rounded bg-white/[0.03] px-2 py-1"><div className="text-white/35">Region</div><div className="font-medium">{server.region}</div></div>
                  </div>
                  <div className="mt-2 truncate text-[10px] text-white/25">{server.serverUrl}</div>
                  <div className="mt-1 text-[10px] text-white/25">Heartbeat {timeAgo(server.lastHeartbeat)}</div>
                </Card>
              ))}
              {servers.length === 0 && <div className="sm:col-span-2 xl:col-span-3"><EmptyState icon={<Server className="h-6 w-6" />} title="No active servers" description="Game servers register themselves when they start. Players create instances by joining games." /></div>}
            </div>
          </div>
        )}

        {tab === 'settings' && settings && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Coins className="h-4 w-4 text-gold" /> Economy</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Field label="Currency name">
                  <Input value={settings.currencyName} onChange={(event) => setSettings({ ...settings, currencyName: event.target.value.slice(0, 20) })} />
                </Field>
                <Field label="Blox → NGN rate" hint="Naira per Blox">
                  <Input type="number" step="0.01" value={settings.bloxNgnRate} onChange={(event) => setSettings({ ...settings, bloxNgnRate: Number(event.target.value) })} />
                </Field>
                <Field label="Commission rate" hint="0–1, e.g. 0.3 = 30%">
                  <Input type="number" step="0.01" min={0} max={1} value={settings.commissionRate} onChange={(event) => setSettings({ ...settings, commissionRate: Number(event.target.value) })} />
                </Field>
                <Field label="Minimum payout (NGN)">
                  <Input type="number" min={0} value={settings.payoutMinNgn} onChange={(event) => setSettings({ ...settings, payoutMinNgn: Number(event.target.value) })} />
                </Field>
                <Field label="Earning hold (days)">
                  <Input type="number" min={0} value={settings.earningHoldDays} onChange={(event) => setSettings({ ...settings, earningHoldDays: Number(event.target.value) })} />
                </Field>
              </div>
            </Card>

            <Card>
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Gauge className="h-4 w-4 text-accent-300" /> Runtime</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Field label="Default max players">
                  <Input type="number" min={1} max={100} value={settings.maxPlayersDefault} onChange={(event) => setSettings({ ...settings, maxPlayersDefault: Number(event.target.value) })} />
                </Field>
                <Field label="Server capacity">
                  <Input type="number" min={1} value={settings.serverCapacity} onChange={(event) => setSettings({ ...settings, serverCapacity: Number(event.target.value) })} />
                </Field>
              </div>
              <div className="mt-4 space-y-3 border-t border-white/[0.06] pt-3">
                <Toggle checked={settings.maintenanceMode} onChange={(maintenanceMode) => setSettings({ ...settings, maintenanceMode })} label="Maintenance mode" description="Blocks new game sessions and shows a banner to players." />
                <Field label="Maintenance message">
                  <Textarea value={settings.maintenanceMessage} onChange={(event) => setSettings({ ...settings, maintenanceMessage: event.target.value.slice(0, 300) })} className="min-h-[70px]" />
                </Field>
              </div>
            </Card>

            <Card className="lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold"><Settings2 className="h-4 w-4" /> Blox packages</h2>
                  <p className="mt-0.5 text-xs text-white/35">Price in kobo is converted by the backend. Prices are shown to players in Naira.</p>
                </div>
                <Button loading={savingSettings} onClick={() => void saveSettings()}>Save settings</Button>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {settings.packages.map((pack, index) => (
                  <div key={pack.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="text-xs font-semibold text-white/60">{pack.id}</div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <Field label="Blox">
                        <Input type="number" value={pack.currencyAmount} onChange={(event) => {
                          const packages = [...settings.packages];
                          packages[index] = { ...pack, currencyAmount: Number(event.target.value) };
                          setSettings({ ...settings, packages });
                        }} className="h-8 text-xs" />
                      </Field>
                      <Field label="Price NGN">
                        <Input type="number" value={pack.priceNgn} onChange={(event) => {
                          const packages = [...settings.packages];
                          packages[index] = { ...pack, priceNgn: Number(event.target.value) };
                          setSettings({ ...settings, packages });
                        }} className="h-8 text-xs" />
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
        {tab === 'promos' && (
          <div className="grid items-start gap-4 lg:grid-cols-[340px_1fr]">
            <Card>
              <h2 className="flex items-center gap-2 font-semibold"><Gift className="h-4 w-4" /> Create invite event</h2>
              <p className="mt-1 text-xs text-white/45">Each current user gets a unique link as soon as the event is sent. Rewards are credited when their referral goal is met.</p>
              <form onSubmit={(event) => void sendPromo(event)} className="mt-4 space-y-3">
                <Field label="Event name"><Input required minLength={3} maxLength={80} value={promoTitle} onChange={(event) => setPromoTitle(event.target.value)} /></Field>
                <Field label="Task details"><Textarea maxLength={300} value={promoDescription} onChange={(event) => setPromoDescription(event.target.value)} placeholder="Invite friends to join Bloxer" /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Successful invites"><Input required type="number" min={1} max={1000} value={promoGoal} onChange={(event) => setPromoGoal(Number(event.target.value))} /></Field>
                  <Field label="Reward (Blox)"><Input required type="number" min={1} max={1000000} value={promoReward} onChange={(event) => setPromoReward(Number(event.target.value))} /></Field>
                </div>
                <Button type="submit" loading={promoBusy} icon={<Gift className="h-4 w-4" />}>Send promo & create links</Button>
              </form>
            </Card>
            <div className="space-y-3">
              {promos.map((promo) => (
                <Card key={promo.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><h3 className="font-semibold">{promo.title}</h3><p className="mt-1 text-xs text-white/45">{promo.description || 'Invite friends to join Bloxer'} · {promo.goal} invites · {formatNumber(promo.rewardBlox)} Blox reward</p></div>
                    <Badge tone={promo.active ? 'success' : 'neutral'}>{promo.active ? 'Active' : 'Ended'}</Badge>
                  </div>
                  <details className="mt-3 border-t border-white/10 pt-3">
                    <summary className="cursor-pointer text-xs font-medium text-white/65">Personal invite links ({promo.invites.length})</summary>
                    <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
                      {promo.invites.map((invite) => (
                        <div key={invite.link} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2 text-xs">
                          <span className="min-w-0 flex-1 truncate">{invite.displayName} (@{invite.username})</span>
                          <span className="shrink-0 text-white/45">{invite.progress}/{promo.goal}</span>
                          {invite.rewarded && <Badge tone="success">Paid</Badge>}
                          <button className="rounded-md p-1.5 text-white/50 hover:bg-white/10 hover:text-white" title="Copy invite link" aria-label={`Copy invite link for ${invite.username}`} onClick={() => void navigator.clipboard.writeText(invite.link).then(() => toast.success('Invite link copied')).catch(() => toast.error('Could not copy invite link'))}><Copy className="h-3.5 w-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  </details>
                </Card>
              ))}
              {promos.length === 0 && <EmptyState icon={<Gift className="h-6 w-6" />} title="No events yet" description="Create an invite event to send each user a unique referral link." />}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(confirm)}
        onClose={() => !confirmBusy && setConfirm(null)}
        title={confirm?.title ?? ''}
        description={confirm?.message}
        footer={
          <>
            <Button variant="ghost" disabled={confirmBusy} onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant={confirm?.tone === 'danger' ? 'danger' : 'primary'} loading={confirmBusy} onClick={() => void runConfirm()}>
              {confirm?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        {confirm?.withNote && (
          <Field label={confirm.noteLabel ?? 'Note'}>
            {confirm.amountInput
              ? <Input type="number" min={1} step={1} value={confirmNote} onChange={(event) => setConfirmNote(event.target.value)} placeholder="Enter whole Blox amount" />
              : <Textarea value={confirmNote} onChange={(event) => setConfirmNote(event.target.value.slice(0, 500))} placeholder="Optional context for the audit log…" />}
          </Field>
        )}
      </Modal>
    </div>
  );
}
