import { useEffect, useState } from 'react';
import { ShoppingBag, Sparkles } from 'lucide-react';
import { buyMarketplaceItem, fetchMarketplace, type MarketplaceItemDTO } from '../lib/endpoints';
import { Button, Card, EmptyState } from '../components/ui';
import { toast } from '../store/ui';

export default function MarketplacePage() {
  const [items, setItems] = useState<Array<MarketplaceItemDTO & { id: string; owned?: boolean }>>([]);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const load = () => fetchMarketplace().then((result) => setItems(result.items)).catch((e: Error) => toast.error('Marketplace unavailable', e.message)).finally(() => setLoading(false));
  useEffect(() => { void load(); }, []);
  const buy = async (id: string) => {
    setBuying(id);
    try { await buyMarketplaceItem(id); toast.success('Cosmetic added to your inventory'); await load(); }
    catch (e) { toast.error('Purchase failed', e instanceof Error ? e.message : undefined); }
    finally { setBuying(null); }
  };
  return <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
    <header className="mb-5"><p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Bloxer economy</p><h1 className="page-title mt-1">Marketplace</h1><p className="mt-1 text-sm text-white/55">Cosmetics from Bloxer creators, reviewed before they appear here.</p></header>
    {loading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-60 rounded-2xl" />)}</div> : items.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((item) => <Card key={item.id} className="overflow-hidden p-0"><div className="flex h-40 items-center justify-center bg-white/[.03]">{item.asset?.thumbnail ? <img src={item.asset.thumbnail} className="h-full w-full object-contain" /> : <Sparkles className="h-10 w-10 text-white/20" />}</div><div className="p-4"><h2 className="font-semibold">{item.title}</h2><p className="mt-1 line-clamp-2 min-h-10 text-sm text-white/50">{item.description || `${item.slot} accessory`}</p><div className="mt-4 flex items-center justify-between"><span className="text-sm font-semibold">{item.priceBlox} Blox</span><Button size="sm" disabled={item.owned} loading={buying === item.id} onClick={() => void buy(item.id)} icon={<ShoppingBag className="h-4 w-4" />}>{item.owned ? 'Owned' : 'Buy'}</Button></div><p className="mt-2 text-xs text-white/35">By {item.creator?.displayName || item.creator?.username || 'Bloxer creator'} · {item.sales} sales</p></div></Card>)}</div> : <EmptyState icon={<ShoppingBag className="h-6 w-6" />} title="Marketplace is getting ready" description="Approved creator cosmetics will appear here." />}
  </div>;
}
