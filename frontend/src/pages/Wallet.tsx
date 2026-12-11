import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Coins, CreditCard, History, Package, Plus, Receipt, ShieldCheck, Sparkles, Wallet } from 'lucide-react';
import type { WalletOverview } from '../lib/types';
import { fetchWallet, initializePayment, verifyPayment } from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { formatDate, formatNaira, formatNumber, timeAgo } from '../lib/format';
import { Badge, Button, Card, EmptyState, Modal, PageLoader, Tabs } from '../components/ui';

export default function WalletPage() {
  const [params, setParams] = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const setBalance = useAuthStore((state) => state.setBalance);
  const [wallet, setWallet] = useState<WalletOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'history'>('overview');
  const [buyOpen, setBuyOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    fetchWallet()
      .then((data) => {
        setWallet(data);
        setBalance(data.balance);
      })
      .catch((err: Error) => toast.error('Could not load wallet', err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  useEffect(() => {
    const reference = params.get('reference');
    if (!reference) return;
    setVerifying(true);
    verifyPayment(reference)
      .then((result) => {
        setBalance(result.balance);
        toast.success('Payment successful', `${formatNumber(result.balance)} Blox is now in your wallet.`);
        setParams({}, { replace: true });
        load();
      })
      .catch((err: Error) => {
        toast.error('Payment not completed', err.message);
        setParams({}, { replace: true });
      })
      .finally(() => setVerifying(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  if (loading && !wallet) return <PageLoader label="Loading wallet…" />;
  if (!wallet) return <div className="p-6"><EmptyState icon={<Wallet className="h-6 w-6" />} title="Wallet unavailable" action={<Button onClick={load}>Retry</Button>} /></div>;

  const packages = wallet.packages.length ? wallet.packages : [];
  const paymentsEnabled = wallet.paymentsEnabled && packages.length > 0;

  const startPurchase = async (packageId: string) => {
    setBusy(packageId);
    try {
      const result = await initializePayment(packageId);
      if (result.authorizationUrl) {
        window.location.href = result.authorizationUrl;
      } else {
        toast.error('Could not start checkout', 'Paystack did not return a checkout URL.');
      }
    } catch (err) {
      toast.error('Could not start payment', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const earned = wallet.transactions.filter((t) => t.amount > 0 && t.status === 'completed').reduce((sum, t) => sum + t.amount, 0);
  const spent = wallet.transactions.filter((t) => t.amount < 0 && t.status === 'completed').reduce((sum, t) => sum + Math.abs(t.amount), 0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Wallet</h1>
          <p className="mt-1 text-sm text-white/45">Buy Blox, track spending and manage purchases.</p>
        </div>
        <Button onClick={() => setBuyOpen(true)} icon={<Plus className="h-4 w-4" />}>Add Blox</Button>
      </div>

      {verifying && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-aqua/25 bg-aqua/5 px-4 py-3 text-sm text-cyan-200">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-200/30 border-t-cyan-200" />
          Verifying your Paystack payment…
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr]">
        <div className="relative overflow-hidden rounded-lg border border-accent/25 bg-gradient-to-br from-accent-700 via-accent-800 to-ink-900 p-6 shadow-glow">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <div className="flex items-center gap-2 text-sm text-white/70">
              <Coins className="h-4 w-4" /> {wallet.currencyName} balance
            </div>
            <div className="mt-2 text-4xl font-black tracking-tight">{formatNumber(wallet.balance)}</div>
            <div className="mt-1 text-xs text-white/55">Available for game passes, items and cosmetics.</div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setBuyOpen(true)} icon={<Plus className="h-4 w-4" />}>Top up</Button>
              <Button variant="ghost" onClick={() => setTab('history')} icon={<History className="h-4 w-4" />}>History</Button>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Card className="p-4">
            <div className="text-xs uppercase tracking-wide text-white/40">Earned</div>
            <div className="mt-1 text-xl font-semibold text-success">+{formatNumber(earned)}</div>
            <div className="text-xs text-white/30">Blox from refunds & credit</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs uppercase tracking-wide text-white/40">Spent</div>
            <div className="mt-1 text-xl font-semibold text-white">-{formatNumber(spent)}</div>
            <div className="text-xs text-white/30">On game items</div>
          </Card>
          <Card className="col-span-2 p-4">
            <div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="h-4 w-4 text-success" /> Secure payments</div>
            <p className="mt-1 text-xs text-white/40">Payments are processed by Paystack. Your balance is credited only after the server verifies the transaction.</p>
          </Card>
        </div>
      </div>

      {wallet.pendingPayments.length > 0 && (
        <Card className="mt-4 border-gold/20">
          <h2 className="text-sm font-semibold">Pending payments</h2>
          <div className="mt-2 space-y-2">
            {wallet.pendingPayments.map((payment) => (
              <div key={payment.reference} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-sm">
                <span className="text-white/60">{formatNaira(payment.amountNgn)} for {formatNumber(payment.currencyAmount)} Blox</span>
                <div className="flex items-center gap-2">
                  <Badge tone="warning">{payment.status}</Badge>
                  <Button size="sm" variant="secondary" loading={verifying} onClick={() => { setVerifying(true); verifyPayment(payment.reference).then((r) => { toast.success('Payment confirmed'); setBalance(r.balance); load(); }).catch((err: Error) => toast.error('Not completed', err.message)).finally(() => setVerifying(false)); }}>
                    Check
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-6">
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Packages' }, { value: 'history', label: 'Transactions', count: wallet.transactions.length }]} />

        {tab === 'overview' && (
          <div className="mt-4">
            {!paymentsEnabled ? (
              <Card className="border-gold/20 bg-gold/5">
                <div className="flex items-start gap-3">
                  <CreditCard className="mt-0.5 h-5 w-5 text-amber-300" />
                  <div>
                    <h2 className="text-sm font-semibold text-amber-200">Top-ups are not enabled yet</h2>
                    <p className="mt-1 text-sm text-white/50">Configure Paystack on the backend and enable Google Pay in your Paystack dashboard. Google Pay appears at checkout on supported devices.</p>
                  </div>
                </div>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {packages.map((pkg) => (
                  <Card key={pkg.id} className={`relative overflow-hidden p-4 ${pkg.popular ? 'border-accent/40' : ''}`}>
                    {pkg.popular && <div className="absolute right-3 top-3"><Badge tone="accent">Popular</Badge></div>}
                    <Package className="h-5 w-5 text-accent-300" />
                    <div className="mt-3 text-lg font-semibold">{pkg.name}</div>
                    <div className="mt-1 flex items-end gap-2">
                      <span className="text-3xl font-black text-gold">{formatNumber(pkg.currencyAmount)}</span>
                      <span className="pb-1 text-xs text-white/40">Blox</span>
                    </div>
                    {pkg.bonus ? <div className="mt-1 text-xs text-success">+{formatNumber(pkg.bonus)} bonus</div> : <div className="mt-1 text-xs text-white/30">One-time purchase</div>}
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-sm font-semibold text-white/70">{formatNaira(pkg.priceNgn)}</span>
                      <Button size="sm" loading={busy === pkg.id} onClick={() => void startPurchase(pkg.id)}>Buy</Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="mt-4">
            {wallet.transactions.length === 0 ? (
              <EmptyState icon={<Receipt className="h-6 w-6" />} title="No transactions yet" description="Your top-ups, purchases and creator earnings will appear here." />
            ) : (
              <Card className="divide-y divide-white/[0.05] p-0">
                {wallet.transactions.map((transaction) => (
                  <div key={transaction.id} className="flex items-center gap-3 px-4 py-3">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${transaction.amount >= 0 ? 'bg-success/15 text-success' : 'bg-danger/15 text-red-300'}`}>
                      {transaction.amount >= 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{transaction.description}</div>
                      <div className="text-xs text-white/35">{timeAgo(transaction.createdAt)} · {transaction.type.replace(/_/g, ' ')}</div>
                    </div>
                    <div className="text-right">
                      <div className={`text-sm font-semibold ${transaction.amount >= 0 ? 'text-success' : 'text-white'}`}>
                        {transaction.amount >= 0 ? '+' : ''}{formatNumber(transaction.amount)} Blox
                      </div>
                      <div className="text-xs text-white/30">Balance {formatNumber(transaction.balanceAfter)}</div>
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </div>
        )}
      </div>

      <Modal
        open={buyOpen}
        onClose={() => setBuyOpen(false)}
        title="Add Blox to your wallet"
        description="Choose a package. You will be redirected to Paystack to complete payment securely."
        size="lg"
      >
        {!paymentsEnabled ? (
          <div className="rounded-xl border border-gold/25 bg-gold/5 px-4 py-3 text-sm text-amber-200">
            Wallet top-ups require Paystack configuration on the backend. Add <code>PAYSTACK_SECRET_KEY</code> and restart the API.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {packages.map((pkg) => (
              <button
                key={pkg.id}
                onClick={() => setSelected(pkg.id)}
                className={`rounded-xl border p-4 text-left transition ${selected === pkg.id ? 'border-accent bg-accent/10' : 'border-white/10 bg-white/[0.02] hover:border-white/20'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{pkg.name}</span>
                  {pkg.popular && <Badge tone="accent">Popular</Badge>}
                </div>
                <div className="mt-2 text-2xl font-black text-gold">{formatNumber(pkg.currencyAmount)} <span className="text-sm font-medium text-white/40">Blox</span></div>
                <div className="mt-1 text-sm text-white/50">{formatNaira(pkg.priceNgn)}</div>
              </button>
            ))}
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setBuyOpen(false)}>Cancel</Button>
          <Button
            disabled={!selected || !paymentsEnabled}
            loading={Boolean(selected && busy === selected)}
            onClick={() => selected && void startPurchase(selected)}
            icon={<CreditCard className="h-4 w-4" />}
          >
            Continue to Paystack
          </Button>
        </div>
      </Modal>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-white/[0.02] px-4 py-3 text-xs text-white/30">
        <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-success" /> Payments verified server-side</span>
        <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-accent-300" /> Instant balance updates</span>
      </div>
    </div>
  );
}
