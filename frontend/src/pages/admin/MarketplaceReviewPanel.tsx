import { useEffect, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import { fetchMarketplaceReviewModel, fetchPendingMarketplaceListings, reviewMarketplaceListing, type PendingMarketplaceListing } from '../../lib/endpoints';
import { Button, Card, EmptyState, Textarea } from '../../components/ui';
import { toast } from '../../store/ui';
import MarketplaceModelViewer from './MarketplaceModelViewer';

export default function MarketplaceReviewPanel() {
  const [items, setItems] = useState<PendingMarketplaceListing[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ id: string; url: string } | null>(null);
  const load = () => fetchPendingMarketplaceListings().then((data) => setItems(data.items)).catch((e: Error) => toast.error('Could not load marketplace queue', e.message));
  useEffect(() => { void load(); }, []);
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview?.url]);
  const showPreview = async (item: PendingMarketplaceListing) => {
    try {
      const blob = await fetchMarketplaceReviewModel(item._id);
      setPreview({ id: item._id, url: URL.createObjectURL(blob) });
    } catch (e) { toast.error('Could not load submitted model', e instanceof Error ? e.message : undefined); }
  };
  const review = async (item: PendingMarketplaceListing, status: 'active' | 'rejected') => {
    setBusyId(item._id);
    try { await reviewMarketplaceListing(item._id, status, notes[item._id] ?? ''); toast.success(status === 'active' ? 'Cosmetic approved' : 'Cosmetic rejected'); await load(); }
    catch (e) { toast.error('Review failed', e instanceof Error ? e.message : undefined); }
    finally { setBusyId(null); }
  };
  return <div className="space-y-3">
    <div className="flex justify-end"><Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => void load()}>Refresh</Button></div>
    {items.length ? items.map((item) => <Card key={item._id}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{item.title}</h2><p className="mt-1 text-sm text-white/50">{item.description || 'No description'} · {item.slot} · {item.priceBlox} Blox</p><p className="mt-1 text-xs text-white/35">Uploaded by @{item.creatorId?.username ?? 'unknown'} · {item.assetId?.name} · {Math.ceil((item.assetId?.fileSize ?? 0) / 1024)} KB</p></div><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => void showPreview(item)}>Preview</Button><Button size="sm" loading={busyId === item._id} onClick={() => void review(item, 'active')} icon={<Check className="h-4 w-4" />}>Approve</Button><Button size="sm" variant="danger" disabled={busyId === item._id} onClick={() => void review(item, 'rejected')} icon={<X className="h-4 w-4" />}>Reject</Button></div></div>
      {preview?.id === item._id && <MarketplaceModelViewer url={preview.url} />}
      <Textarea className="mt-3" rows={2} placeholder="Optional review note" value={notes[item._id] ?? ''} onChange={(e) => setNotes((state) => ({ ...state, [item._id]: e.target.value }))} />
    </Card>) : <EmptyState icon={<Check className="h-6 w-6" />} title="Review queue is clear" description="New creator submissions will appear here." />}
  </div>;
}
