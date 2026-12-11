import { useEffect, useMemo, useState } from 'react';
import { Dices, RotateCcw, Save } from 'lucide-react';
import { DEFAULT_AVATAR_CONFIG, DEFAULT_EQUIPPED_EMOTES, EMOTE_IDS, EMOTE_LABELS, KENNEY_ASSETS, AVATAR_SKIN_TONES, AVATAR_OUTFIT_COLORS, type AvatarConfig, type EmoteId } from '@bloxer/shared';
import { AvatarPreview } from '../avatar/AvatarPreview';
import { Button, Card } from '../components/ui';
import { fetchMarketplace, fetchMyAvatar, updateMyAvatar, updateMyEmotes, type MarketplaceItemDTO } from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';

const characters = KENNEY_ASSETS.filter((asset) => asset.type === 'character');

export default function AvatarPage() {
  const saved = useAuthStore((state) => state.user?.avatarConfig);
  const savedEmotes = useAuthStore((state) => state.user?.equippedEmotes);
  const patchUser = useAuthStore((state) => state.patchUser);
  const [avatar, setAvatar] = useState<AvatarConfig>(saved ?? DEFAULT_AVATAR_CONFIG);
  const [equippedEmotes, setEquippedEmotes] = useState<EmoteId[]>(savedEmotes ?? DEFAULT_EQUIPPED_EMOTES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cosmetics, setCosmetics] = useState<Array<MarketplaceItemDTO & { id: string }>>([]);

  useEffect(() => {
    let live = true;
    void fetchMyAvatar().then((config) => { if (live) setAvatar(config); }).catch((error) => {
      if (live) toast.error('Could not load avatar', error instanceof Error ? error.message : undefined);
    }).finally(() => { if (live) setLoading(false); });
    void fetchMarketplace().then((data) => { if (live) setCosmetics(data.items); }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  const selectedName = useMemo(() => characters.find((item) => item.id === avatar.characterAssetId)?.name ?? 'Bloxer avatar', [avatar.characterAssetId]);
  const save = async () => {
    setSaving(true);
    try {
      const result = await updateMyAvatar(avatar);
      setAvatar(result.avatarConfig);
      patchUser({ avatarConfig: result.avatarConfig });
      toast.success('Avatar saved');
    } catch (error) {
      toast.error('Could not save avatar', error instanceof Error ? error.message : undefined);
    } finally { setSaving(false); }
  };
  const saveEmotes = async () => {
    setSaving(true);
    try {
      const result = await updateMyEmotes(equippedEmotes);
      setEquippedEmotes(result.equippedEmotes);
      patchUser({ equippedEmotes: result.equippedEmotes });
      toast.success('Emote loadout saved');
    } catch (error) {
      toast.error('Could not save emotes', error instanceof Error ? error.message : undefined);
    } finally { setSaving(false); }
  };
  const randomize = () => setAvatar({ ...avatar,
    characterAssetId: characters[Math.floor(Math.random() * characters.length)]?.id ?? DEFAULT_AVATAR_CONFIG.characterAssetId,
    skinColor: AVATAR_SKIN_TONES[Math.floor(Math.random() * AVATAR_SKIN_TONES.length)]!,
    outfitColor: AVATAR_OUTFIT_COLORS[Math.floor(Math.random() * AVATAR_OUTFIT_COLORS.length)]!,
  });

  if (loading) return <div className="mx-auto grid max-w-6xl gap-4 p-4 md:grid-cols-2"><div className="skeleton h-[28rem] rounded-2xl" /><div className="skeleton h-[28rem] rounded-2xl" /></div>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Universal identity</p><h1 className="page-title mt-1">Avatar</h1><p className="mt-1 text-sm text-white/55">One saved character follows you across Bloxer games.</p></div><div className="flex gap-2"><Button variant="secondary" onClick={randomize} icon={<Dices className="h-4 w-4" />}>Randomize</Button><Button variant="secondary" onClick={() => setAvatar(DEFAULT_AVATAR_CONFIG)} icon={<RotateCcw className="h-4 w-4" />}>Reset</Button><Button onClick={() => void save()} loading={saving} icon={<Save className="h-4 w-4" />}>Save avatar</Button></div></header>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,.9fr)]">
        <Card className="overflow-hidden p-0"><AvatarPreview avatar={avatar} className="h-[28rem]" /><div className="border-t border-white/10 px-4 py-3"><p className="font-semibold">{selectedName}</p><p className="mt-0.5 text-xs text-white/50">Drag to rotate · scroll or pinch to zoom</p></div></Card>
        <div className="space-y-4">
          <Card><h2 className="text-base font-semibold">Character</h2><div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">{characters.map((item) => <button key={item.id} onClick={() => setAvatar({ ...avatar, characterAssetId: item.id })} className={`rounded-xl border p-2 text-left text-xs transition ${avatar.characterAssetId === item.id ? 'border-accent bg-accent/10' : 'border-white/10 hover:border-white/25'}`}><span className="block truncate font-medium">{item.name}</span><span className="mt-1 block text-white/40">Select</span></button>)}</div></Card>
          <Card><h2 className="text-base font-semibold">Skin tone</h2><div className="mt-3 flex flex-wrap gap-3">{AVATAR_SKIN_TONES.map((color) => <ColorOption key={color} color={color} selected={avatar.skinColor === color} label="Skin tone" onClick={() => setAvatar({ ...avatar, skinColor: color })} />)}</div><h2 className="mt-5 text-base font-semibold">Outfit color</h2><div className="mt-3 flex flex-wrap gap-3">{AVATAR_OUTFIT_COLORS.map((color) => <ColorOption key={color} color={color} selected={avatar.outfitColor === color} label="Outfit color" onClick={() => setAvatar({ ...avatar, outfitColor: color })} />)}</div><h2 className="mt-5 text-base font-semibold">Owned accessories</h2>{cosmetics.filter((item) => item.owned).length ? <div className="mt-2 space-y-2">{cosmetics.filter((item) => item.owned).map((item) => { const equipped = avatar.accessories?.some((accessory) => accessory.listingId === item.id); return <button key={item.id} onClick={() => setAvatar({ ...avatar, accessories: equipped ? avatar.accessories?.filter((accessory) => accessory.listingId !== item.id) : [...(avatar.accessories ?? []).filter((accessory) => accessory.slot !== item.slot), { listingId: item.id, slot: item.slot, assetUrl: item.asset?.storageUrl ?? '' }] })} className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${equipped ? 'border-accent bg-accent/10' : 'border-white/10'}`}>{item.title}<span className="float-right">{equipped ? 'Equipped' : 'Equip'}</span></button>; })}</div> : <p className="mt-2 text-sm text-white/45">Buy creator cosmetics in the <a href="/marketplace" className="text-accent">Marketplace</a>.</p>}</Card>
          <Card><div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-semibold">Equipped emotes</h2><p className="mt-1 text-xs text-white/45">Choose up to eight for the in-game emote wheel.</p></div><Button size="sm" variant="secondary" loading={saving} onClick={() => void saveEmotes()}>Save emotes</Button></div><div className="mt-3 grid grid-cols-2 gap-2">{EMOTE_IDS.map((emote) => { const selected = equippedEmotes.includes(emote); return <button key={emote} type="button" aria-pressed={selected} onClick={() => setEquippedEmotes((current) => selected ? current.filter((item) => item !== emote) : current.length < 8 ? [...current, emote] : current)} className={`rounded-lg border px-3 py-2 text-left text-sm transition ${selected ? 'border-accent bg-accent/10 text-white' : 'border-white/10 text-white/55 hover:border-white/25'}`}>{EMOTE_LABELS[emote]}{selected && <span className="float-right text-accent">✓</span>}</button>; })}</div></Card>
        </div>
      </div>
    </div>
  );
}

function ColorOption({ color, selected, label, onClick }: { color: string; selected: boolean; label: string; onClick: () => void }) {
  return <button aria-label={`${label} ${color}`} aria-pressed={selected} onClick={onClick} className={`h-9 w-9 rounded-full border-2 ${selected ? 'border-accent ring-2 ring-accent/30' : 'border-white/15'}`} style={{ backgroundColor: color }} />;
}
