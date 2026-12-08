import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Coins, CreditCard, Receipt, Sparkles } from 'lucide-react';
import { fetchAITokens, initializeAITokenPurchase, verifyAITokenPurchase, type AITokenOverview } from '../lib/endpoints';
import { Button, Card, EmptyState, PageLoader } from '../components/ui';
import { toast } from '../store/ui';
import { formatDate, formatNaira, formatNumber, timeAgo } from '../lib/format';

export default function AITokenWalletPage() {
  const [wallet, setWallet] = useState<AITokenOverview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [params, setParams] = useSearchParams();
  const load = () => fetchAITokens().then(setWallet).catch((err: Error) => toast.error('Could not load AI token wallet', err.message));

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const reference = params.get('ai_payment') ?? params.get('reference');
    if (!reference) return;
    setVerifying(true);
    verifyAITokenPurchase(reference).then(() => {
      toast.success('AI tokens added', 'Your payment was verified by Bloxer.');
      return load();
    }).catch((err: Error) => toast.error('Payment not confirmed', err.message)).finally(() => {
      setVerifying(false);
      setParams({}, { replace: true });
    });
  }, [params, setParams]);

  const buy = async (packageId: string) => {
    setBusy(packageId);
    try {
      const checkout = await initializeAITokenPurchase(packageId);
      window.location.assign(checkout.authorizationUrl);
    } catch (err) {
      toast.error('Could not start payment', err instanceof Error ? err.message : undefined);
      setBusy(null);
    }
  };

  if (!wallet) return <PageLoader label="Loading AI token wallet…" />;
  const { balances } = wallet;
  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Bloxer AI Tokens</h1><p className="mt-1 text-sm text-white/45">Tokens for generating and editing games with AI. Separate from your Blox wallet.</p></div>
        <div className="flex items-center gap-2 rounded-xl border border-accent/25 bg-accent/10 px-4 py-2.5"><Sparkles className="h-4 w-4 text-accent-300" /><strong>{formatNumber(balances.total)}</strong><span className="text-sm text-white/50">available</span></div>
      </div>

      {verifying && <Card className="mb-4 flex items-center gap-2 text-sm text-white/65"><span className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent-300" />Verifying Paystack payment…</Card>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card><div className="text-xs uppercase tracking-wide text-white/40">Free</div><div className="mt-1 text-2xl font-bold">{formatNumber(balances.free)}</div></Card>
        <Card><div className="text-xs uppercase tracking-wide text-white/40">Purchased</div><div className="mt-1 text-2xl font-bold">{formatNumber(balances.purchased)}</div></Card>
        <Card><div className="text-xs uppercase tracking-wide text-white/40">Promotional</div><div className="mt-1 text-2xl font-bold">{formatNumber(balances.promotional)}</div></Card>
      </div>

      <section className="mt-7">
        <div className="mb-3"><h2 className="text-lg font-semibold">Token packages</h2><p className="text-sm text-white/40">Payments are verified by the Bloxer backend before tokens are credited.</p></div>
        {!wallet.paymentsEnabled && <Card className="mb-3 border-gold/20 text-sm text-amber-100">Paystack is not configured on the backend; purchases are currently unavailable.</Card>}
        {wallet.packages.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{wallet.packages.map((pkg) => (
          <Card key={pkg.packageId} className="flex flex-col p-4"><Coins className="h-5 w-5 text-accent-300" /><h3 className="mt-3 font-semibold">{pkg.name}</h3><p className="mt-1 min-h-9 text-xs text-white/40">{pkg.description}</p><div className="mt-3 text-2xl font-black">{formatNumber(pkg.tokenQuantity + pkg.bonusTokens)}</div><div className="text-xs text-white/40">AI tokens {pkg.bonusTokens > 0 ? `(${pkg.bonusTokens} bonus)` : ''}</div><div className="mt-auto flex items-center justify-between pt-4"><span className="text-sm font-semibold">{formatNaira(pkg.priceNGN)}</span><Button size="sm" disabled={!wallet.paymentsEnabled} loading={busy === pkg.packageId} onClick={() => void buy(pkg.packageId)}>Buy</Button></div></Card>
        ))}</div> : <EmptyState title="No token packages" description="Token packages have not been configured yet." />}
      </section>

      <section className="mt-8"><div className="mb-3 flex items-center gap-2"><Receipt className="h-4 w-4 text-white/40" /><h2 className="text-lg font-semibold">Recent activity</h2></div>
        {wallet.transactions.length ? <Card className="divide-y divide-white/[0.05] p-0">{wallet.transactions.map((transaction) => <div key={transaction.id} className="flex items-center gap-3 px-4 py-3"><div className={`flex h-9 w-9 items-center justify-center rounded-xl ${transaction.amount >= 0 ? 'bg-success/15 text-success' : 'bg-danger/15 text-red-300'}`}>{transaction.amount >= 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</div><div className="min-w-0 flex-1"><div className="truncate text-sm font-medium capitalize">{transaction.type.replace(/_/g, ' ')}</div><div className="text-xs text-white/35">{timeAgo(transaction.createdAt)} · {formatDate(transaction.createdAt)}</div></div><div className={`text-sm font-semibold ${transaction.amount >= 0 ? 'text-success' : ''}`}>{transaction.amount > 0 ? '+' : ''}{formatNumber(transaction.amount)} tokens</div></div>)}</Card> : <EmptyState icon={<CreditCard className="h-5 w-5" />} title="No token activity" description="Purchases and AI use will show here." />}
      </section>
    </div>
  );
}
