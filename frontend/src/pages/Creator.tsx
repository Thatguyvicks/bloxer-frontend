import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeDollarSign,
  BarChart3,
  Calendar,
  Coins,
  Gamepad2,
  Globe,
  LineChart,
  Plus,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { CreatorAnalytics, CreatorEarnings } from '../lib/types';
import { createMarketplaceListing, fetchBanks, fetchCreatorAnalytics, fetchCreatorEarnings, fetchMyMarketplaceListings, requestPayout, uploadMarketplaceModel } from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { gameThumbnail, generatedThumbnail } from '../lib/thumbnail';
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
  Progress,
  Select,
  Stat,
  Tabs,
} from '../components/ui';

type Tab = 'overview' | 'earnings' | 'payouts' | 'marketplace';

const STATUS_TONES: Record<string, 'success' | 'warning' | 'info' | 'neutral' | 'danger'> = {
  available: 'success',
  pending: 'warning',
  paid: 'info',
  approved: 'info',
  rejected: 'danger',
};

export default function CreatorPage() {
  const user = useAuthStore((state) => state.user);
  const becomeCreator = useAuthStore((state) => state.becomeCreator);
  const [earnings, setEarnings] = useState<CreatorEarnings | null>(null);
  const [analytics, setAnalytics] = useState<CreatorAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [payoutOpen, setPayoutOpen] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [cosmeticTitle, setCosmeticTitle] = useState('');
  const [cosmeticDescription, setCosmeticDescription] = useState('');
  const [cosmeticSlot, setCosmeticSlot] = useState<'eyewear' | 'face' | 'back'>('eyewear');
  const [cosmeticPrice, setCosmeticPrice] = useState(25);
  const [cosmeticFile, setCosmeticFile] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [cosmeticBusy, setCosmeticBusy] = useState(false);
  const [myListings, setMyListings] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchCreatorEarnings(), fetchCreatorAnalytics()])
      .then(([earningsData, analyticsData]) => {
        if (cancelled) return;
        setEarnings(earningsData);
        setAnalytics(analyticsData);
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = () => {
    setLoading(true);
    Promise.all([fetchCreatorEarnings(), fetchCreatorAnalytics()])
      .then(([earningsData, analyticsData]) => {
        setEarnings(earningsData);
        setAnalytics(analyticsData);
      })
      .catch((err: Error) => toast.error('Could not refresh dashboard', err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (tab === 'marketplace') fetchMyMarketplaceListings().then((data) => setMyListings(data.items)).catch((err: Error) => toast.error('Could not load submissions', err.message));
  }, [tab]);

  const submitCosmetic = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cosmeticFile || !rightsConfirmed || !cosmeticTitle.trim()) return;
    setCosmeticBusy(true);
    try {
      const uploaded = await uploadMarketplaceModel(cosmeticFile, cosmeticTitle.trim());
      await createMarketplaceListing({ assetId: uploaded.id, title: cosmeticTitle.trim(), description: cosmeticDescription.trim(), slot: cosmeticSlot, priceBlox: cosmeticPrice, rightsConfirmed: true });
      setCosmeticTitle(''); setCosmeticDescription(''); setCosmeticFile(null); setRightsConfirmed(false);
      const result = await fetchMyMarketplaceListings(); setMyListings(result.items);
      toast.success('Cosmetic submitted for review');
    } catch (err) { toast.error('Could not submit cosmetic', err instanceof Error ? err.message : undefined); }
    finally { setCosmeticBusy(false); }
  };

  const upgrade = async () => {
    setUpgrading(true);
    try {
      await becomeCreator();
      toast.success('Creator account enabled', 'You can now request payouts.');
    } catch (err) {
      toast.error('Could not enable creator account', err instanceof Error ? err.message : undefined);
    } finally {
      setUpgrading(false);
    }
  };

  if (loading) return <PageLoader label="Loading creator dashboard…" />;

  if (error) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="Creator dashboard unavailable"
          description={error}
          action={<Button onClick={reload}>Try again</Button>}
        />
      </div>
    );
  }

  const totals = earnings?.totals;
  const trend = analytics?.daily ?? [];
  const maxSessions = Math.max(1, ...trend.map((point) => point.sessions));
  const revenueTrend = analytics?.dailyRevenue ?? [];
  const maxRevenue = Math.max(1, ...revenueTrend.map((point) => point.revenueNgn));

  return (
    <div className="px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Creator Hub</h1>
          <p className="mt-1 text-sm text-white/45">Track performance, sales and payouts across your published games.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/studio"><Button variant="secondary" icon={<Plus className="h-4 w-4" />}>New game</Button></Link>
          <Button onClick={() => setPayoutOpen(true)} icon={<Wallet className="h-4 w-4" />}>Request payout</Button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Available" value={formatNaira(totals?.availableNgn)} icon={<Wallet className="h-4 w-4" />} hint="Ready to withdraw" />
        <Stat label="Pending" value={formatNaira(totals?.pendingNgn)} icon={<Calendar className="h-4 w-4" />} hint="In earning hold period" />
        <Stat label="Lifetime paid" value={formatNaira(totals?.paidNgn)} icon={<BadgeDollarSign className="h-4 w-4" />} hint={`${formatNumber(totals?.sales)} sales`} />
        <Stat label="Players (30d)" value={formatNumber(analytics?.totals.uniquePlayersLast30)} icon={<Users className="h-4 w-4" />} hint={`${formatNumber(analytics?.totals.sessionsLast30)} sessions`} />
      </div>

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'earnings', label: 'Earnings' },
          { value: 'payouts', label: 'Payouts' },
          { value: 'marketplace', label: 'Marketplace' },
        ]}
      />

      <div className="mt-4">
        {tab === 'overview' && (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold"><LineChart className="h-4 w-4 text-accent-300" /> Sessions (30 days)</h2>
                    <p className="mt-0.5 text-xs text-white/35">{formatNumber(analytics?.totals.sessionsLast30)} total joins</p>
                  </div>
                  <Badge tone="accent">30d</Badge>
                </div>
                <div className="mt-4 flex h-36 items-end gap-1">
                  {trend.length === 0 ? (
                    <p className="w-full text-center text-sm text-white/30">No sessions recorded yet.</p>
                  ) : (
                    trend.map((point) => (
                      <div key={point.date} className="group relative flex flex-1 flex-col items-center justify-end" title={`${point.date}: ${point.sessions}`}>
                        <div className="w-full rounded-t bg-accent/60 transition group-hover:bg-accent" style={{ height: `${Math.max(4, (point.sessions / maxSessions) * 100)}%` }} />
                      </div>
                    ))
                  )}
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-white/25">
                  <span>{trend[0]?.date}</span>
                  <span>{trend[trend.length - 1]?.date}</span>
                </div>
              </Card>

              <Card>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold"><TrendingUp className="h-4 w-4 text-gold" /> Revenue (30 days)</h2>
                    <p className="mt-0.5 text-xs text-white/35">{formatNaira(analytics?.totals.revenueLast30Ngn)} from {formatNumber(analytics?.totals.purchasesLast30)} purchases</p>
                  </div>
                  <Badge tone="success">NGN</Badge>
                </div>
                <div className="mt-4 flex h-36 items-end gap-1">
                  {revenueTrend.length === 0 ? (
                    <p className="w-full text-center text-sm text-white/30">No sales yet.</p>
                  ) : (
                    revenueTrend.map((point) => (
                      <div key={point.date} className="group relative flex flex-1 flex-col items-center justify-end" title={`${point.date}: ₦${point.revenueNgn}`}>
                        <div className="w-full rounded-t bg-gold/60 transition group-hover:bg-gold" style={{ height: `${Math.max(4, (point.revenueNgn / maxRevenue) * 100)}%` }} />
                      </div>
                    ))
                  )}
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-white/25">
                  <span>{revenueTrend[0]?.date}</span>
                  <span>{revenueTrend[revenueTrend.length - 1]?.date}</span>
                </div>
              </Card>
            </div>

            <Card>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Your games</h2>
                <Link to="/studio" className="text-xs text-accent-300 hover:text-accent-200">Open Studio</Link>
              </div>
              {analytics?.games.length ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wider text-white/30">
                      <tr>
                        <th className="pb-2 font-medium">Game</th>
                        <th className="pb-2 font-medium">Status</th>
                        <th className="pb-2 text-right font-medium">Playing</th>
                        <th className="pb-2 text-right font-medium">Visits</th>
                        <th className="pb-2 text-right font-medium">Sessions 30d</th>
                        <th className="pb-2 text-right font-medium">Revenue 30d</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.games.map((game) => (
                        <tr key={game.id} className="border-t border-white/[0.05]">
                          <td className="py-2.5">
                            <Link to={`/game/${game.slug}`} className="flex items-center gap-2 hover:text-accent-300">
                              <span className="h-8 w-12 shrink-0 overflow-hidden rounded bg-ink-800">
                                <img
                                  src={gameThumbnail(game.thumbnail, game.title)}
                                  alt=""
                                  onError={(event) => {
                                    const fallback = generatedThumbnail(game.title);
                                    if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
                                  }}
                                  className="h-full w-full object-cover"
                                />
                              </span>
                              <span className="truncate font-medium">{game.title}</span>
                            </Link>
                          </td>
                          <td className="py-2.5"><Badge tone={game.status === 'published' ? 'success' : 'neutral'}>{game.status}</Badge></td>
                          <td className="py-2.5 text-right">{formatNumber(game.activePlayers)}</td>
                          <td className="py-2.5 text-right">{formatNumber(game.totalVisits)}</td>
                          <td className="py-2.5 text-right">{formatNumber(game.sessionsLast30)}</td>
                          <td className="py-2.5 text-right font-medium text-gold">{formatNaira(game.revenueLast30Ngn)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-4"><EmptyState
                  icon={<Gamepad2 className="h-6 w-6" />}
                  title="No games yet"
                  description="Create a project in Studio and publish it to see analytics here."
                  action={<Link to="/studio"><Button size="sm">Open Studio</Button></Link>}
                /></div>
              )}
            </Card>
          </div>
        )}

        {tab === 'earnings' && (
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card>
              <h2 className="text-sm font-semibold">Earning history</h2>
              <p className="mt-0.5 text-xs text-white/35">Platform commission {Math.round((earnings?.commissionRate ?? 0) * 100)}% · 1 Blox = {formatNaira(earnings?.bloxNgnRate)}</p>
              {earnings?.earnings.length ? (
                <div className="mt-3 divide-y divide-white/[0.05]">
                  {earnings.earnings.map((entry) => (
                    <div key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{formatNumber(entry.grossAmount)} Blox</span>
                          <Badge tone={STATUS_TONES[entry.status] ?? 'neutral'}>{entry.status}</Badge>
                        </div>
                        <div className="text-xs text-white/35">{timeAgo(entry.createdAt)} · commission {formatNaira(entry.platformCommission)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-gold">{formatNaira(entry.netAmount)}</div>
                        <div className="text-[11px] text-white/30">gross {formatNaira(entry.grossNgn)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-6 text-center text-sm text-white/35">No earnings yet. Sell game passes and items to start earning.</p>
              )}
            </Card>

            <Card>
              <h2 className="text-sm font-semibold">Recent sales</h2>
              {earnings?.purchases.length ? (
                <div className="mt-3 space-y-2.5">
                  {earnings.purchases.map((purchase) => (
                    <div key={purchase.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{purchase.itemName}</span>
                        <span className="shrink-0 font-semibold text-gold">{formatNaira(purchase.ngnValue)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[11px] text-white/35">
                        <span className="truncate">{purchase.game?.title ?? purchase.listing?.title ?? 'Marketplace item'}</span>
                        <span>{formatNumber(purchase.amount)} Blox</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-6 text-center text-sm text-white/35">No purchases yet.</p>
              )}
            </Card>
          </div>
        )}

        {tab === 'payouts' && (
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card>
              <h2 className="text-sm font-semibold">Payout requests</h2>
              {earnings?.payouts.length ? (
                <div className="mt-3 divide-y divide-white/[0.05]">
                  {earnings.payouts.map((payout) => (
                    <div key={payout.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-medium">{formatNaira(payout.amountNgn)}</div>
                        <div className="text-xs text-white/35">{timeAgo(payout.createdAt)} · {payout.method}</div>
                      </div>
                      <Badge tone={STATUS_TONES[payout.status] ?? 'neutral'}>{payout.status}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-6 text-center text-sm text-white/35">No payout requests yet.</p>
              )}
            </Card>
            <Card>
              <h2 className="text-sm font-semibold">Payout summary</h2>
              <div className="mt-4 space-y-3 text-sm">
                <Row label="Available now" value={formatNaira(totals?.availableNgn)} highlight />
                <Row label="Pending hold" value={formatNaira(totals?.pendingNgn)} />
                <Row label="Paid out" value={formatNaira(totals?.paidNgn)} />
                <Row label="Minimum payout" value={formatNaira(earnings?.payoutMinNgn)} />
              </div>
              <p className="mt-4 text-xs leading-relaxed text-white/35">
                Earnings become available after the platform hold period. Paystack transfers are processed after administrator approval.
              </p>
              {user?.role === 'player' && (
                <Button className="mt-4 w-full" variant="secondary" loading={upgrading} onClick={() => void upgrade()}>
                  Enable creator account
                </Button>
              )}
              <Button className="mt-2 w-full" onClick={() => setPayoutOpen(true)} disabled={!totals?.availableNgn}>
                Request payout
              </Button>
            </Card>
          </div>
        )}

        {tab === 'marketplace' && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.75fr)]">
            <Card><h2 className="text-sm font-semibold">Submit an avatar accessory</h2><p className="mt-1 text-xs text-white/40">Upload a GLB model up to 5 MB. Approved items become public marketplace assets. Keep attachment orientation facing forward.</p>
              <form className="mt-4 space-y-3" onSubmit={(event) => void submitCosmetic(event)}>
                <Field label="Item name"><Input required minLength={2} maxLength={60} value={cosmeticTitle} onChange={(event) => setCosmeticTitle(event.target.value)} /></Field>
                <Field label="Description"><Input maxLength={300} value={cosmeticDescription} onChange={(event) => setCosmeticDescription(event.target.value)} /></Field>
                <Field label="Attachment slot"><Select value={cosmeticSlot} onChange={(event) => setCosmeticSlot(event.target.value as typeof cosmeticSlot)}><option value="eyewear">Eyewear</option><option value="face">Face</option><option value="back">Back</option></Select></Field>
                <Field label="Price in Blox"><Input type="number" min={1} max={100000} step={1} value={cosmeticPrice} onChange={(event) => setCosmeticPrice(Number(event.target.value))} /></Field>
                <Field label="GLB model (max 5 MB)"><Input type="file" accept=".glb,model/gltf-binary" required onChange={(event) => setCosmeticFile(event.target.files?.[0] ?? null)} /></Field>
                <label className="flex items-start gap-2 text-xs text-white/55"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>I own this model or have permission to sell it, and it contains no abusive or infringing content.</span></label>
                <Button type="submit" loading={cosmeticBusy} disabled={!cosmeticFile || !rightsConfirmed}>Submit for review</Button>
              </form>
            </Card>
            <Card><h2 className="text-sm font-semibold">Your submissions</h2>{myListings.length ? <div className="mt-3 space-y-2">{myListings.map((item, index) => <div key={String(item._id ?? index)} className="rounded-lg border border-white/10 p-3"><div className="font-medium">{String(item.title ?? 'Cosmetic')}</div><div className="mt-1 text-xs text-white/45">{String(item.status ?? 'pending')} · {String(item.priceBlox ?? 0)} Blox</div>{item.reviewNote ? <div className="mt-2 text-xs text-rose-300">{String(item.reviewNote)}</div> : null}</div>)}</div> : <p className="mt-4 text-sm text-white/40">No submitted cosmetics yet.</p>}</Card>
          </div>
        )}
      </div>

      <PayoutDialog
        open={payoutOpen}
        onClose={() => setPayoutOpen(false)}
        available={totals?.availableNgn ?? 0}
        minimum={earnings?.payoutMinNgn ?? 5000}
        onDone={reload}
      />
    </div>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-white/40">{label}</span>
      <span className={highlight ? 'font-semibold text-success' : 'text-white/75'}>{value}</span>
    </div>
  );
}

function PayoutDialog({
  open,
  onClose,
  available,
  minimum,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  available: number;
  minimum: number;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'paystack' | 'manual'>('paystack');
  const [banks, setBanks] = useState<Array<{ name: string; code: string }>>([]);
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [paystackEnabled, setPaystackEnabled] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetchBanks()
      .then((data) => {
        setBanks(data.items);
        setPaystackEnabled(data.paystackEnabled);
        if (!data.paystackEnabled) setMethod('manual');
        else if (data.items[0]) setBankName(data.items[0].name);
      })
      .catch(() => setPaystackEnabled(false));
  }, [open]);

  const numericAmount = Math.floor(Number(amount) || 0);
  const max = Math.max(0, Math.floor(available));
  const valid = numericAmount >= minimum && numericAmount <= max && (method === 'manual' || (bankName && accountNumber && accountName));

  const submit = async () => {
    setBusy(true);
    try {
      await requestPayout({
        amountNgn: numericAmount,
        method,
        ...(method === 'paystack' ? { bankName, accountNumber, accountName } : {}),
      });
      toast.success('Payout requested', 'An administrator will review your request.');
      onClose();
      setAmount('');
      onDone();
    } catch (err) {
      toast.error('Could not request payout', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const progress = useMemo(() => (available > 0 ? Math.min(100, (numericAmount / available) * 100) : 0), [numericAmount, available]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request a payout"
      description="Withdraw available creator earnings to your bank account."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={busy} disabled={!valid} onClick={() => void submit()}>Request {numericAmount > 0 ? formatNaira(numericAmount) : 'payout'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-white/45">Available</span>
            <span className="font-semibold text-success">{formatNaira(available)}</span>
          </div>
          <Progress className="mt-2" value={progress} tone="success" />
          <p className="mt-2 text-[11px] text-white/30">Minimum payout {formatNaira(minimum)}. Amounts are in Nigerian Naira.</p>
        </div>

        <Field label="Amount (NGN)" hint={`You can withdraw up to ${formatNaira(max)}`}>
          <Input type="number" min={minimum} max={max} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={String(minimum)} />
        </Field>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAmount(String(max))}>Max</Button>
          <Button size="sm" variant="secondary" onClick={() => setAmount(String(minimum))}>Minimum</Button>
        </div>

        <Field label="Payout method" hint={paystackEnabled ? 'Paystack transfers are automatic after approval.' : 'Paystack is not configured. An administrator will settle this manually.'}>
          <Select value={method} onChange={(event) => setMethod(event.target.value as 'paystack' | 'manual')}>
            <option value="paystack" disabled={!paystackEnabled}>Bank transfer via Paystack</option>
            <option value="manual">Manual bank transfer</option>
          </Select>
        </Field>

        {method === 'paystack' && (
          <div className="space-y-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <Field label="Bank">
              <Select value={bankName} onChange={(event) => setBankName(event.target.value)}>
                <option value="">Select a bank</option>
                {banks.map((bank) => (
                  <option key={bank.code} value={bank.name}>{bank.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Account number">
              <Input value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="0123456789" inputMode="numeric" />
            </Field>
            <Field label="Account name">
              <Input value={accountName} onChange={(event) => setAccountName(event.target.value.slice(0, 80))} placeholder="Name on the account" />
            </Field>
          </div>
        )}

        {method === 'manual' && (
          <div className="rounded-xl border border-gold/20 bg-gold/10 px-3 py-2 text-xs leading-relaxed text-amber-200/80">
            Manual payouts are reviewed and settled by an administrator. Add a support note with your bank details if needed.
          </div>
        )}
      </div>
    </Modal>
  );
}
