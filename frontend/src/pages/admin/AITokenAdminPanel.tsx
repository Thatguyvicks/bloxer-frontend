import { useEffect, useState } from 'react';
import { Activity, Coins, Sparkles } from 'lucide-react';
import { Button, Card, EmptyState, Field, Input, PageLoader, Toggle } from '../../components/ui';
import { fetchAdminAI, grantAdminAITokens, updateAdminAIPricing, updateAdminAITokenPackage, type AdminAITokenData } from '../../lib/endpoints';
import { formatNaira, formatNumber } from '../../lib/format';
import { toast } from '../../store/ui';

export default function AITokenAdminPanel() {
  const [data, setData] = useState<AdminAITokenData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [targetUser, setTargetUser] = useState('');
  const [grantAmount, setGrantAmount] = useState('');
  const [grantNote, setGrantNote] = useState('');
  const reload = () => fetchAdminAI().then(setData).catch((err: Error) => toast.error('Could not load AI management', err.message));
  useEffect(() => { void reload(); }, []);
  if (!data) return <PageLoader label="Loading AI controls…" />;

  const savePricing = async (operationType: 'generate' | 'edit', tokenCost: number, enabled: boolean) => {
    setBusy(operationType);
    try { await updateAdminAIPricing({ operationType, tokenCost, enabled }); await reload(); toast.success('AI pricing updated'); }
    catch (err) { toast.error('Could not update pricing', err instanceof Error ? err.message : undefined); }
    finally { setBusy(null); }
  };
  const savePackage = async (item: AdminAITokenData['packages'][number]) => {
    setBusy(item.packageId);
    const { packageId, ...body } = item;
    try { await updateAdminAITokenPackage(packageId, body); toast.success('Token package saved'); }
    catch (err) { toast.error('Could not save package', err instanceof Error ? err.message : undefined); }
    finally { setBusy(null); }
  };
  const grant = async () => {
    setBusy('grant');
    try {
      const result = await grantAdminAITokens(targetUser.trim(), Math.floor(Number(grantAmount)), grantNote.trim());
      toast.success('Promotional tokens granted', `${formatNumber(result.total)} total tokens for this user.`);
      setTargetUser(''); setGrantAmount(''); setGrantNote('');
    } catch (err) { toast.error('Could not grant tokens', err instanceof Error ? err.message : undefined); }
    finally { setBusy(null); }
  };

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card><div className="text-xs text-white/40">AI generations</div><div className="mt-1 text-2xl font-bold">{formatNumber(data.analytics.generations.total)}</div><div className="text-xs text-white/35">{data.analytics.generations.succeeded} succeeded · {data.analytics.generations.failed} failed</div></Card>
        <Card><div className="text-xs text-white/40">Token purchases</div><div className="mt-1 text-2xl font-bold">{formatNaira(data.analytics.revenue.ngn)}</div><div className="text-xs text-white/35">{data.analytics.revenue.packages} packages · {formatNumber(data.analytics.revenue.tokensSold)} tokens</div></Card>
        <Card><div className="text-xs text-white/40">Tokens consumed</div><div className="mt-1 text-2xl font-bold">{formatNumber(data.analytics.tokens.consumed)}</div><div className="text-xs text-white/35">{formatNumber(data.analytics.tokens.freeDistributed)} free tokens distributed</div></Card>
        <Card><div className="text-xs text-white/40">Gemini usage</div><div className="mt-1 text-2xl font-bold">{formatNumber(data.analytics.tokens.prompt + data.analytics.tokens.output)}</div><div className="text-xs text-white/35">prompt + output tokens; provider cost estimate unavailable</div></Card>
      </section>

      <Card>
        <div className="mb-4 flex items-center gap-2"><Activity className="h-4 w-4 text-accent-300" /><h2 className="font-semibold">AI operation pricing</h2></div>
        <div className="grid gap-3 sm:grid-cols-2">{data.pricing.map((price) => (
          <PricingEditor key={price.operationType} price={price} busy={busy === price.operationType} onSave={(cost, enabled) => void savePricing(price.operationType, cost, enabled)} />
        ))}</div>
      </Card>

      <section>
        <div className="mb-3 flex items-center gap-2"><Coins className="h-4 w-4 text-accent-300" /><h2 className="font-semibold">Token packages</h2></div>
        {data.packages.length ? <div className="grid gap-3 lg:grid-cols-2">{data.packages.map((item) => (
          <PackageEditor key={item.packageId} item={item} busy={busy === item.packageId} onChange={(next) => setData((current) => current ? { ...current, packages: current.packages.map((pkg) => pkg.packageId === item.packageId ? next : pkg) } : current)} onSave={() => void savePackage(item)} />
        ))}</div> : <EmptyState icon={<Sparkles className="h-5 w-5" />} title="No packages" />}
      </section>

      <Card>
        <h2 className="mb-3 font-semibold">Grant promotional tokens</h2>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
          <Field label="User account ID"><Input value={targetUser} onChange={(event) => setTargetUser(event.target.value)} placeholder="Mongo user ID" /></Field>
          <Field label="Token amount"><Input type="number" min="1" step="1" value={grantAmount} onChange={(event) => setGrantAmount(event.target.value)} /></Field>
          <Field label="Audit note"><Input value={grantNote} onChange={(event) => setGrantNote(event.target.value)} placeholder="Reason for grant" /></Field>
          <Button loading={busy === 'grant'} disabled={!targetUser.trim() || Number(grantAmount) < 1 || grantNote.trim().length < 3} onClick={() => void grant()}>Grant</Button>
        </div>
        <p className="mt-2 text-xs text-white/35">The adjustment is recorded in the AI token ledger and admin audit log.</p>
      </Card>
    </div>
  );
}

function PricingEditor({ price, busy, onSave }: { price: AdminAITokenData['pricing'][number]; busy: boolean; onSave: (cost: number, enabled: boolean) => void }) {
  const [cost, setCost] = useState(String(price.tokenCost));
  const [enabled, setEnabled] = useState(price.enabled);
  return <div className="rounded-xl border border-white/[0.06] p-3"><Field label={price.operationType === 'generate' ? 'Game generation cost' : 'AI edit cost'}><Input type="number" min="0" step="1" value={cost} onChange={(event) => setCost(event.target.value)} /></Field><div className="mt-3 flex items-center justify-between"><Toggle checked={enabled} onChange={setEnabled} label={enabled ? 'Enabled' : 'Disabled'} /><Button size="sm" loading={busy} onClick={() => onSave(Math.max(0, Math.floor(Number(cost) || 0)), enabled)}>Save</Button></div></div>;
}

function PackageEditor({ item, busy, onChange, onSave }: { item: AdminAITokenData['packages'][number]; busy: boolean; onChange: (item: AdminAITokenData['packages'][number]) => void; onSave: () => void }) {
  const set = (key: keyof AdminAITokenData['packages'][number], value: string | boolean) => onChange({ ...item, [key]: typeof value === 'boolean' ? value : key === 'name' || key === 'description' ? value : Number(value) });
  return <Card className="space-y-3 p-3">
    <div className="flex items-center justify-between"><div className="text-sm font-semibold">{item.name} <span className="font-normal text-white/35">({item.packageId})</span></div><Toggle checked={item.active} onChange={(active) => set('active', active)} label={item.active ? 'Active' : 'Inactive'} /></div>
    <div className="grid grid-cols-2 gap-2"><Field label="Name"><Input value={item.name} onChange={(event) => set('name', event.target.value)} /></Field><Field label="Description"><Input value={item.description} onChange={(event) => set('description', event.target.value)} /></Field><Field label="Tokens"><Input type="number" min="1" value={item.tokenQuantity} onChange={(event) => set('tokenQuantity', event.target.value)} /></Field><Field label="Bonus"><Input type="number" min="0" value={item.bonusTokens} onChange={(event) => set('bonusTokens', event.target.value)} /></Field><Field label="Price (NGN)"><Input type="number" min="1" value={item.priceNGN} onChange={(event) => set('priceNGN', event.target.value)} /></Field><Field label="Display order"><Input type="number" min="0" value={item.displayOrder} onChange={(event) => set('displayOrder', event.target.value)} /></Field></div>
    <div className="flex justify-end"><Button size="sm" loading={busy} onClick={onSave}>Save package</Button></div>
  </Card>;
}
