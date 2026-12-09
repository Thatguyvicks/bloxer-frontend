import { Suspense, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { GameSettingsData, LogicRule, SceneData, SceneObject, ScriptModule } from '@bloxer/shared';
import { CATEGORIES, KENNEY_ASSETS, MATERIAL_COLORS } from '@bloxer/shared';
import { assetUrl } from '../lib/session';
import { toast } from '../store/ui';
import { useEditorStore, objectIcon, selectedObject } from './store';
import { Badge, Button, Field, Input, Modal, Select, Textarea, Toggle } from '../components/ui';
import { CHARACTER_LIBRARY, makeCharacterInstance, type CharacterPreset } from './library';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { KenneyModel } from '../assets/KenneyModel';

export function HierarchyPanel() {
  const scene = useEditorStore((state) => state.scene);
  const selectedId = useEditorStore((state) => state.selectedId);
  const select = useEditorStore((state) => state.select);
  const updateObject = useEditorStore((state) => state.updateObject);
  const removeObject = useEditorStore((state) => state.removeObject);
  const duplicateObject = useEditorStore((state) => state.duplicateObject);
  const [query, setQuery] = useState('');

  const filtered = useMemo(
    () => scene.objects.filter((object) => object.name.toLowerCase().includes(query.toLowerCase())),
    [scene.objects, query],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="relative p-2">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/30" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter objects…" className="input h-8 pl-8 text-xs" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3 thin-scroll">
        <div className="mb-1 flex items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/30">
          <span>World</span>
          <span>{scene.objects.length}</span>
        </div>
        <button
          onClick={() => {
            useEditorStore.getState().setTab('hierarchy');
            select(null);
          }}
          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${!selectedId ? 'bg-accent/15 text-white' : 'text-white/55 hover:bg-white/[0.05]'}`}
        >
          <span className="w-4 text-center text-white/35">▦</span>
          <span className="flex-1 truncate">World settings</span>
        </button>
        {filtered.map((object) => (
          <div
            key={object.id}
            className={`group flex items-center gap-1 rounded-lg px-1.5 py-1 ${selectedId === object.id ? 'bg-accent/15' : 'hover:bg-white/[0.04]'}`}
          >
            <button onClick={() => select(object.id)} className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left">
              <span className="w-4 shrink-0 text-center text-xs text-white/40">{objectIcon(object.kind)}</span>
              <span className={`truncate text-xs ${selectedId === object.id ? 'text-white' : 'text-white/60'}`}>{object.name}</span>
            </button>
            <button
              onClick={() => updateObject(object.id, { visible: !object.visible })}
              className="hidden shrink-0 rounded p-0.5 text-white/30 hover:text-white group-hover:block"
              aria-label={object.visible ? 'Hide object' : 'Show object'}
            >
              {object.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </button>
            <button
              onClick={() => updateObject(object.id, { locked: !object.locked })}
              className={`hidden shrink-0 rounded p-0.5 hover:text-white group-hover:block ${object.locked ? 'text-gold' : 'text-white/30'}`}
              aria-label={object.locked ? 'Unlock object' : 'Lock object'}
            >
              {object.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
          </div>
        ))}
        {filtered.length === 0 && <p className="px-2 py-6 text-center text-xs text-white/30">No objects match.</p>}
      </div>
      <div className="border-t border-white/[0.06] p-2">
        <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" className="flex-1" onClick={() => useEditorStore.getState().setTab('assets')} icon={<Plus className="h-3.5 w-3.5" />}>
            Add
          </Button>
          <Button size="sm" variant="ghost" disabled={!selectedId} onClick={() => selectedId && duplicateObject(selectedId)} aria-label="Duplicate">
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="ghost" disabled={!selectedId} onClick={() => selectedId && removeObject(selectedId)} aria-label="Delete">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AssetsPanel() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const addStockAsset = useEditorStore((state) => state.addStockAsset);
  const selectedId = useEditorStore((state) => state.selectedId);
  const updateObject = useEditorStore((state) => state.updateObject);
  const scene = useEditorStore((state) => state.scene);
  const setScene = useEditorStore((state) => state.setScene);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<(typeof KENNEY_ASSETS)[number] | null>(null);
  const [assetLimit, setAssetLimit] = useState(100);
  const favorites = scene.studio?.assetFavorites ?? [];
  const categories = useMemo(() => [...new Set(KENNEY_ASSETS.map((asset) => asset.category))].sort(), []);
  const visibleAssets = KENNEY_ASSETS.filter((asset) => (!favoritesOnly || favorites.includes(asset.id))
    && (!query || `${asset.name} ${asset.category} ${asset.pack} ${asset.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase()))
    && (!category || asset.category === category));
  useEffect(() => setAssetLimit(100), [query, category, favoritesOnly]);
  const useAsset = (asset: (typeof KENNEY_ASSETS)[number]) => {
    const id = addStockAsset(asset.id);
    if (id) toast.success('Added to scene', asset.name);
    else toast.error('Could not add asset');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-white/[0.06] p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/30" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search library…" className="input h-8 pl-8 text-xs" />
        </div>
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="input h-8 text-xs">
          <option value="">All categories</option>
          {categories.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1">
          {([['Forest','forest tree'],['Fantasy','fantasy magic dungeon'],['Racing','car track road'],['Survival','survival resource'],['Platformer','platform coin']] as const).map(([label, search]) => <button key={label} onClick={() => { setCategory(''); setQuery(search); setFavoritesOnly(false); }} className="rounded-full border border-white/[0.07] px-2 py-1 text-[9px] text-white/40 hover:border-accent/40 hover:text-white">{label} kit</button>)}
          <button onClick={() => setFavoritesOnly((value) => !value)} className={`rounded-full border px-2 py-1 text-[9px] ${favoritesOnly ? 'border-gold/40 text-gold' : 'border-white/[0.07] text-white/40'}`}>★ Favorites</button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 thin-scroll">
          <div className="grid grid-cols-2 gap-2">
            {visibleAssets.slice(0, assetLimit).map((asset) => (
              <div
                key={asset.id}
                className="group relative rounded-lg border border-white/[0.06] bg-white/[0.02] p-2 text-left transition hover:border-accent/40 hover:bg-accent/5"
                title={asset.description || asset.name}
              >
                <button aria-label={favorites.includes(asset.id) ? 'Remove favorite' : 'Add favorite'} onClick={() => setScene({ ...scene, studio: { ...(scene.studio ?? { characters: [], assetFavorites: [] }), assetFavorites: favorites.includes(asset.id) ? favorites.filter((id) => id !== asset.id) : [...favorites, asset.id] } })} className={`absolute right-2 top-2 z-10 rounded px-1 text-xs ${favorites.includes(asset.id) ? 'text-gold' : 'text-white/35 hover:text-gold'}`}>★</button>
                <button onClick={() => setPreviewAsset(asset)} aria-label={`Preview ${asset.name}`} className="absolute left-2 top-2 z-10 rounded bg-ink-950/70 px-1.5 py-0.5 text-[9px] text-white/65 hover:text-white">View</button>
                <button draggable onDragStart={(event) => { event.dataTransfer.setData('application/x-bloxer-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }} onClick={() => useAsset(asset)} className="w-full text-left">
                <div className="mb-1.5 flex h-12 items-center justify-center rounded-md bg-gradient-to-br from-accent/20 to-ink-800 text-lg text-accent-200">
                  {asset.thumbnail ? <img src={asset.thumbnail} alt="" loading="lazy" className="h-full w-full object-contain"/> : '3D'}
                </div>
                <div className="truncate text-[11px] font-medium text-white/75">{asset.name}</div>
                <div className="truncate text-[10px] text-white/30">{asset.category}</div>
                </button>
              </div>
            ))}
          </div>
        {visibleAssets.length > assetLimit && <Button variant="secondary" className="mt-3 w-full" onClick={() => setAssetLimit((limit) => limit + 100)}>Load more assets ({visibleAssets.length - assetLimit} remaining)</Button>}
        {visibleAssets.length === 0 && <p className="px-2 py-8 text-center text-xs text-white/30">{favoritesOnly ? 'No favorites in these results.' : 'No Kenney assets found.'}</p>}
      </div>
      <p className="border-t border-white/[0.06] px-2 py-2 text-[10px] leading-relaxed text-white/30">
        Kenney CC0 models only. Click to add, or drag into the 3D viewport.
      </p>
      {previewAsset && <Modal open onClose={() => setPreviewAsset(null)} title={previewAsset.name}>
        <div className="h-64 overflow-hidden rounded-xl bg-[#11151c]">
          <Canvas camera={{ position: [3, 2.5, 3], fov: 45 }} dpr={[1, 1.5]}>
            <ambientLight intensity={1.4}/><directionalLight position={[4, 7, 5]} intensity={2} castShadow/>
            <Suspense fallback={null}><KenneyModel assetId={previewAsset.id}/></Suspense><OrbitControls makeDefault autoRotate/>
          </Canvas>
        </div>
        <p className="mt-2 text-xs text-white/45">{previewAsset.category} · Kenney CC0 · {previewAsset.pack}</p>
        <div className="mt-3 flex gap-2"><Button onClick={() => { useAsset(previewAsset); setPreviewAsset(null); }}>Add to scene</Button>{selectedId && <Button variant="secondary" onClick={() => { const model = KENNEY_ASSETS.find((item) => item.id === previewAsset.id)!; const max = model.dimensions ? Math.max(model.dimensions.x,model.dimensions.y,model.dimensions.z) : 0; const fit = max > 0 ? (model.type === 'character' ? 1.7 : 2.5) / max : 1; updateObject(selectedId, { assetId: model.id, name: model.name, kind: model.kind as SceneObject['kind'], scale: {x:fit,y:fit,z:fit}, color:'#ffffff'}); setPreviewAsset(null); }}>Replace selected</Button>}</div>
      </Modal>}
    </div>
  );
}

export function CharactersPanel() {
  const scene = useEditorStore((state) => state.scene);
  const setScene = useEditorStore((state) => state.setScene);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const characters = scene.studio?.characters ?? [];
  const addCharacter = (preset: CharacterPreset) => {
    const instance = makeCharacterInstance(preset);
    const characterObject: SceneObject = { id: instance.id, name: instance.name, kind: 'npc', assetId: preset.assetId, position: {x:0,y:0,z:0}, rotation:{x:0,y:0,z:0}, scale:{x:instance.appearance.scale,y:instance.appearance.scale,z:instance.appearance.scale}, color:'#ffffff', material:'plastic', transparency:0, visible:true, physics:'none', collidable:false, tag:'player-character' };
    setScene({...scene,objects:[...scene.objects,characterObject],studio:{...(scene.studio ?? {characters:[],assetFavorites:[]}),characters:[...characters,instance]}});
    toast.success('Character added to project', `${preset.name} includes ${preset.animations.length} animation states and ${preset.abilities.length} abilities.`);
  };
  const updateCharacter = (id:string, mutate:(current:typeof characters[number])=>typeof characters[number]) => setScene({...scene,studio:{...(scene.studio ?? {characters:[],assetFavorites:[]}),characters:characters.map(item=>item.id===id?mutate(item):item)}});
  const availableGenres=Array.from(new Set(CHARACTER_LIBRARY.flatMap((item)=>item.genre))).sort();
  const filtered=CHARACTER_LIBRARY.filter(item=>(!genre||item.genre.includes(genre))&&`${item.name} ${item.category} ${item.genre.join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="flex h-full flex-col">
    <div className="space-y-2 border-b border-white/[0.06] p-2"><div className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Kenney Characters</div><Input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search characters…" className="h-8 text-xs"/><select value={genre} onChange={e=>setGenre(e.target.value)} className="input h-8 text-xs"><option value="">All character types</option>{availableGenres.map(item=><option key={item}>{item}</option>)}</select></div>
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2 thin-scroll">
      {filtered.map(preset=><div key={preset.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5"><div className="flex items-center gap-2"><div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg bg-ink-800 text-lg" style={preset.thumbnail?undefined:{background:`linear-gradient(140deg,${preset.color},${preset.accent})`}}>{preset.thumbnail?<img src={preset.thumbnail} alt="" loading="lazy" className="h-full w-full object-contain"/>:'♟'}</div><div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold">{preset.name}</div><div className="text-[10px] text-white/40">{preset.category.replace(/^kenney[_-]/i,'')} · {preset.style}</div></div><button onClick={()=>addCharacter(preset)} className="rounded-lg bg-accent/20 px-2 py-1 text-[10px] text-accent-100">Add</button></div><div className="mt-2 flex flex-wrap gap-1">{preset.genre.slice(0,3).map(item=><span key={item} className="rounded bg-white/[0.05] px-1 py-0.5 text-[9px] text-white/35">{item}</span>)}</div></div>)}
      <div className="border-t border-white/[0.07] pt-3"><div className="mb-2 text-[11px] font-semibold text-white/50">In this project · {characters.length}</div>{characters.map(character=><div key={character.id} className="mb-2 rounded-lg border border-accent/20 bg-accent/5 p-2"><div className="flex items-center gap-2"><input aria-label="Character name" value={character.name} onChange={e=>updateCharacter(character.id,c=>({...c,name:e.target.value.slice(0,80)}))} className="min-w-0 flex-1 bg-transparent text-xs font-medium outline-none"/><input aria-label="Character color" type="color" value={character.appearance.color} onChange={e=>{updateCharacter(character.id,c=>({...c,appearance:{...c.appearance,color:e.target.value}}));useEditorStore.getState().updateObject(character.id,{color:e.target.value});}} className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent"/></div><div className="mt-2 grid grid-cols-2 gap-2">{Object.entries(character.stats).slice(0,4).map(([stat,value])=><label key={stat} className="text-[9px] capitalize text-white/35">{stat}<input type="number" value={value} onChange={e=>updateCharacter(character.id,c=>({...c,stats:{...c.stats,[stat]:Math.max(0,Number(e.target.value)||0)}}))} className="input mt-1 h-7 w-full text-[10px]"/></label>)}</div><div className="mt-2 flex items-center gap-2 text-[10px] text-white/40"><span>Level {character.progression.at(-1)?.level ?? 1}</span><button onClick={()=>{const last=character.progression.at(-1)??{level:1,xp:0,upgrades:{}};const next={...last,level:last.level+1,xp:0,upgrades:{...last.upgrades,health:(last.upgrades.health??0)+1}};updateCharacter(character.id,c=>({...c,progression:[...c.progression,next]}));}} className="rounded bg-white/[0.06] px-2 py-1 text-white/65">+ Health upgrade</button><span className="ml-auto">{character.animations.join(' · ')}</span></div></div>)}</div>
      {filtered.length===0&&<p className="py-6 text-center text-xs text-white/35">No characters match.</p>}
    </div>
  </div>;
}

export function LogicPanel() {
  const scene = useEditorStore((state) => state.scene);
  const setScene = useEditorStore((state) => state.setScene);
  const selectedId = useEditorStore((state) => state.selectedId);

  const updateRule = (id: string, patch: Partial<LogicRule>) => {
    setScene({ ...scene, rules: scene.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) });
  };

  const addRule = () => {
    const rule: LogicRule = {
      id: `rule_${Date.now().toString(36)}`,
      name: 'New rule',
      enabled: true,
      trigger: { type: 'touch', objectId: selectedId ?? scene.objects[0]?.id },
      actions: [{ type: 'show_message', value: 'Hello!' }],
    };
    setScene({ ...scene, rules: [...scene.rules, rule] });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-2 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/35">Logic rules</span>
        <Button size="sm" variant="secondary" onClick={addRule} icon={<Plus className="h-3.5 w-3.5" />}>Rule</Button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2 thin-scroll">
        {scene.rules.map((rule) => (
          <div key={rule.id} className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
            <div className="flex items-center gap-1.5">
              <input
                value={rule.name}
                onChange={(event) => updateRule(rule.id, { name: event.target.value.slice(0, 60) })}
                className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white outline-none"
              />
              <button onClick={() => updateRule(rule.id, { enabled: !rule.enabled })} className={rule.enabled ? 'text-success' : 'text-white/25'} aria-label="Toggle rule">
                {rule.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
              <button onClick={() => setScene({ ...scene, rules: scene.rules.filter((item) => item.id !== rule.id) })} className="text-white/25 hover:text-danger" aria-label="Delete rule">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <select
                value={rule.trigger.type}
                onChange={(event) => updateRule(rule.id, { trigger: { ...rule.trigger, type: event.target.value as LogicRule['trigger']['type'] } })}
                className="input h-7 text-[11px]"
              >
                {['touch', 'enter_area', 'collect', 'checkpoint', 'timer', 'player_join', 'round_start'].map((type) => (
                  <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
                ))}
              </select>
              <select
                value={rule.trigger.objectId ?? ''}
                onChange={(event) => updateRule(rule.id, { trigger: { ...rule.trigger, objectId: event.target.value || undefined } })}
                className="input h-7 text-[11px]"
              >
                <option value="">Any object</option>
                {scene.objects.map((object) => (
                  <option key={object.id} value={object.id}>{object.name}</option>
                ))}
              </select>
            </div>
            <div className="mt-2 space-y-1.5">
              {rule.actions.map((action, index) => (
                <div key={index} className="flex items-center gap-1.5">
                  <select
                    value={action.type}
                    onChange={(event) => {
                      const actions = [...rule.actions];
                      actions[index] = { ...action, type: event.target.value as LogicRule['actions'][number]['type'] };
                      updateRule(rule.id, { actions });
                    }}
                    className="input h-7 min-w-0 flex-1 text-[11px]"
                  >
                    {['add_score', 'give_coins', 'open_door', 'teleport', 'play_sound', 'show_message', 'set_visible', 'end_round'].map((type) => (
                      <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                  <input
                    value={String(action.value ?? '')}
                    onChange={(event) => {
                      const actions = [...rule.actions];
                      const raw = event.target.value;
                      actions[index] = { ...action, value: /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw };
                      updateRule(rule.id, { actions });
                    }}
                    placeholder="value"
                    className="input h-7 w-16 text-[11px]"
                  />
                  <button
                    onClick={() => updateRule(rule.id, { actions: rule.actions.filter((_, i) => i !== index) })}
                    className="text-white/25 hover:text-danger"
                    aria-label="Remove action"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <button
                onClick={() => updateRule(rule.id, { actions: [...rule.actions, { type: 'show_message', value: '' }] })}
                className="text-[11px] text-accent-300 hover:text-accent-200"
              >
                + Add action
              </button>
            </div>
          </div>
        ))}
        {scene.rules.length === 0 && <p className="px-2 py-8 text-center text-xs text-white/30">No logic yet. Add a rule to make your world interactive.</p>}
      </div>
      <p className="border-t border-white/[0.06] px-2 py-2 text-[10px] leading-relaxed text-white/30">
        Rules run authoritatively on game servers. Visual triggers include touch, collect and checkpoint.
      </p>
    </div>
  );
}

const SCRIPT_TEMPLATE = `// Sandboxed script executed on the game server.
// Available: ctx.player, ctx.instance, ctx.emit(name, payload)
export function onPlayerJoin() {
  ctx.emit('message', { text: 'Welcome to the game!' });
}

export function onCollect(objectId) {
  ctx.emit('score', { amount: 5 });
}`;

export function ScriptsPanel() {
  const scene = useEditorStore((state) => state.scene);
  const setScene = useEditorStore((state) => state.setScene);
  const [editing, setEditing] = useState<string | null>(scene.scripts[0]?.id ?? null);
  const script = scene.scripts.find((item) => item.id === editing) ?? null;

  const addScript = () => {
    const module: ScriptModule = {
      id: `script_${Date.now().toString(36)}`,
      name: `Script ${scene.scripts.length + 1}`,
      code: SCRIPT_TEMPLATE,
      enabled: true,
    };
    setScene({ ...scene, scripts: [...scene.scripts, module] });
    setEditing(module.id);
  };

  const updateScript = (id: string, patch: Partial<ScriptModule>) => {
    setScene({ ...scene, scripts: scene.scripts.map((item) => (item.id === id ? { ...item, ...patch } : item)) });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-2 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/35">Scripts</span>
        <Button size="sm" variant="secondary" onClick={addScript} icon={<Plus className="h-3.5 w-3.5" />}>Script</Button>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-white/[0.06] px-2 py-1.5 hide-scrollbar">
        {scene.scripts.map((item) => (
          <button
            key={item.id}
            onClick={() => setEditing(item.id)}
            className={`shrink-0 rounded px-2 py-1 text-[11px] ${editing === item.id ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white'}`}
          >
            {item.name}
          </button>
        ))}
        {scene.scripts.length === 0 && <span className="px-2 text-[11px] text-white/30">No scripts</span>}
      </div>
      {script ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-1.5 px-2 py-2">
            <input
              value={script.name}
              onChange={(event) => updateScript(script.id, { name: event.target.value.slice(0, 40) })}
              className="input h-7 min-w-0 flex-1 text-[11px]"
            />
            <button
              onClick={() => updateScript(script.id, { enabled: !script.enabled })}
              className={`rounded px-2 py-1 text-[10px] font-semibold ${script.enabled ? 'bg-success/15 text-success' : 'bg-white/10 text-white/40'}`}
            >
              {script.enabled ? 'On' : 'Off'}
            </button>
            <button onClick={() => { setScene({ ...scene, scripts: scene.scripts.filter((item) => item.id !== script.id) }); setEditing(null); }} className="text-white/25 hover:text-danger" aria-label="Delete script">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <textarea
            value={script.code}
            onChange={(event) => updateScript(script.id, { code: event.target.value.slice(0, 20000) })}
            spellCheck={false}
            className="min-h-0 flex-1 resize-none border-0 bg-[#08080f] p-2.5 font-mono text-[11px] leading-relaxed text-emerald-200/90 outline-none"
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4 text-center">
          <Code2 className="h-7 w-7 text-white/20" />
          <p className="text-xs text-white/35">Add a script to extend gameplay beyond visual rules.</p>
        </div>
      )}
      <p className="border-t border-white/[0.06] px-2 py-2 text-[10px] leading-relaxed text-white/30">
        Scripts run in an isolated worker with a 50ms budget and no filesystem or network access. Syntax is validated when you save.
      </p>
    </div>
  );
}

function VectorField({
  label,
  value,
  onChange,
  step = 0.5,
  degrees = false,
}: {
  label: string;
  value: { x: number; y: number; z: number };
  onChange: (value: { x: number; y: number; z: number }) => void;
  step?: number;
  degrees?: boolean;
}) {
  const format = (n: number) => (degrees ? Math.round((n * 180) / Math.PI) : Math.round(n * 100) / 100);
  const parse = (n: number) => (degrees ? (n * Math.PI) / 180 : n);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="grid grid-cols-3 gap-1.5">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <div key={axis} className="relative">
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-white/25">{axis}</span>
            <input
              type="number"
              step={step}
              value={format(value[axis])}
              onChange={(event) => onChange({ ...value, [axis]: parse(Number(event.target.value) || 0) })}
              className="input h-8 pl-5 text-[11px]"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

const WORLD_FIELDS: Array<{ key: keyof SceneData['world']; label: string }> = [
  { key: 'gravity', label: 'Gravity' },
  { key: 'jumpVelocity', label: 'Jump velocity' },
  { key: 'walkSpeed', label: 'Walk speed' },
  { key: 'ambientLight', label: 'Ambient light' },
  { key: 'sunLight', label: 'Sun light' },
  { key: 'fogNear', label: 'Fog near' },
  { key: 'fogFar', label: 'Fog far' },
  { key: 'maxPlayers', label: 'Max players' },
  { key: 'roundSeconds', label: 'Round seconds' },
];

export function InspectorPanel() {
  const scene = useEditorStore((state) => state.scene);
  const object = useEditorStore((state) => selectedObject(state));
  const updateObject = useEditorStore((state) => state.updateObject);
  const removeObject = useEditorStore((state) => state.removeObject);
  const duplicateObject = useEditorStore((state) => state.duplicateObject);
  const setWorld = useEditorStore((state) => state.setWorld);
  const setSpawn = useEditorStore((state) => state.setSpawn);
  const settings = useEditorStore((state) => state.settings);
  const setSettings = useEditorStore((state) => state.setSettings);

  if (!object) {
    return (
      <div className="h-full overflow-y-auto p-3 thin-scroll">
        <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/40"><Sparkles className="h-3.5 w-3.5" /> World settings</h3>
        <div className="space-y-3">
          <div>
            <span className="label">Sky colour</span>
            <input type="color" value={scene.world.skyColor} onChange={(event) => setWorld({ skyColor: event.target.value })} className="h-8 w-full rounded-lg border border-white/10 bg-ink-900" />
          </div>
          <div><span className="label">Fog colour</span><input type="color" value={scene.world.fogColor} onChange={(event) => setWorld({ fogColor: event.target.value })} className="h-8 w-full rounded-lg border border-white/10 bg-ink-900" /></div>
          <label className="block"><span className="text-[10px] text-white/35">Weather</span><select value={scene.world.weather ?? 'clear'} onChange={(event) => setWorld({ weather: event.target.value as NonNullable<SceneData['world']['weather']> })} className="input h-8 text-[11px]">{(['clear', 'rain', 'snow', 'storm'] as const).map((weather) => <option key={weather} value={weather}>{weather}</option>)}</select></label>
          <label className="block"><span className="text-[10px] text-white/35">Time of day</span><input type="number" min={0} max={24} step={0.5} value={scene.world.timeOfDay ?? 12} onChange={(event) => setWorld({ timeOfDay: Number(event.target.value) })} className="input h-8 text-[11px]" /></label>
          <div className="grid grid-cols-2 gap-2">{WORLD_FIELDS.map((field) => <label key={field.key} className="block"><span className="text-[10px] text-white/35">{field.label}</span><input type="number" value={Number(scene.world[field.key])} onChange={(event) => setWorld({ [field.key]: Number(event.target.value) } as Partial<SceneData['world']>)} className="input h-8 text-[11px]" /></label>)}</div>
          <div className="space-y-2 border-t border-white/[0.06] pt-3"><Toggle checked={scene.world.showGrid} onChange={(grid) => { setWorld({ showGrid: grid }); useEditorStore.getState().setGrid(grid); }} label="Show grid"/><Toggle checked={scene.world.mobileControls} onChange={(mobileControls) => setWorld({ mobileControls })} label="Mobile controls"/><Toggle checked={scene.world.dayNightCycle ?? false} onChange={(dayNightCycle) => setWorld({ dayNightCycle })} label="Day / night cycle"/></div>
          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <span className="label">Spawn point</span>
            <VectorField label="" value={scene.spawn.position} onChange={(position) => setSpawn(position)} />
          </div>
          <div className="border-t border-white/[0.06] pt-3">
            <span className="label">Game defaults</span>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[10px] text-white/35">Max players</span>
                <input type="number" min={1} max={100} value={settings.maxPlayers} onChange={(event) => { setSettings({ maxPlayers: Number(event.target.value) }); setWorld({ maxPlayers: Number(event.target.value) }); }} className="input h-8 text-[11px]" />
              </label>
              <label className="block">
                <span className="text-[10px] text-white/35">Category</span>
                <select value={settings.category} onChange={(event) => setSettings({ category: event.target.value })} className="input h-8 text-[11px]">
                  {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                </select>
              </label>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-3 thin-scroll">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/40"><Layers className="h-3.5 w-3.5" /> Inspector</h3>
        <div className="flex gap-1">
          <button onClick={() => duplicateObject(object.id)} className="text-white/30 hover:text-white" aria-label="Duplicate object"><Copy className="h-3.5 w-3.5" /></button>
          <button onClick={() => removeObject(object.id)} className="text-white/30 hover:text-danger" aria-label="Delete object"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      <div className="space-y-3">
        <Field label="Name">
          <Input value={object.name} onChange={(event) => updateObject(object.id, { name: event.target.value.slice(0, 80) })} className="h-8 text-[11px]" />
        </Field>
        <div className="flex flex-wrap gap-1">
          <Badge tone="accent">{object.kind}</Badge>
          {object.assetId && <Badge>{object.assetId}</Badge>}
          {object.locked && <Badge tone="warning">Locked</Badge>}
        </div>
        <VectorField label="Position" value={object.position} onChange={(position) => updateObject(object.id, { position })} />
        <VectorField label="Rotation" value={object.rotation} onChange={(rotation) => updateObject(object.id, { rotation })} step={5} degrees />
        <VectorField label="Scale" value={object.scale} onChange={(scale) => updateObject(object.id, { scale })} step={0.25} />
        <div>
          <span className="label">Colour</span>
          <div className="flex gap-2">
            <input type="color" value={object.color} onChange={(event) => updateObject(object.id, { color: event.target.value })} className="h-8 w-12 rounded-lg border border-white/10 bg-ink-900" />
            <input value={object.color} onChange={(event) => updateObject(object.id, { color: event.target.value })} className="input h-8 flex-1 font-mono text-[11px]" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[10px] text-white/35">Material</span>
            <select value={object.material} onChange={(event) => updateObject(object.id, { material: event.target.value as SceneObject['material'], color: MATERIAL_COLORS[event.target.value as SceneObject['material']] ?? object.color })} className="input h-8 text-[11px]">
              {Object.keys(MATERIAL_COLORS).map((material) => <option key={material}>{material}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-[10px] text-white/35">Physics</span>
            <select value={object.physics} onChange={(event) => updateObject(object.id, { physics: event.target.value as SceneObject['physics'] })} className="input h-8 text-[11px]">
              <option value="static">Static</option>
              <option value="dynamic">Dynamic</option>
              <option value="none">None</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className="text-[10px] text-white/35">Transparency ({Math.round(object.transparency * 100)}%)</span>
          <input type="range" min={0} max={0.95} step={0.05} value={object.transparency} onChange={(event) => updateObject(object.id, { transparency: Number(event.target.value) })} className="w-full" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[10px] text-white/35">Tag</span>
            <input value={object.tag ?? ''} onChange={(event) => updateObject(object.id, { tag: event.target.value || undefined })} placeholder="e.g. finish" className="input h-8 text-[11px]" />
          </label>
          <label className="block">
            <span className="text-[10px] text-white/35">Points</span>
            <input type="number" value={object.points ?? 0} onChange={(event) => updateObject(object.id, { points: Number(event.target.value) })} className="input h-8 text-[11px]" />
          </label>
        </div>
        <div className="space-y-2 border-t border-white/[0.06] pt-3">
          <Toggle checked={object.collidable} onChange={(collidable) => updateObject(object.id, { collidable })} label="Collidable" />
          <Toggle checked={object.visible} onChange={(visible) => updateObject(object.id, { visible })} label="Visible" />
          <Toggle checked={Boolean(object.locked)} onChange={(locked) => updateObject(object.id, { locked })} label="Locked" />
        </div>
      </div>
    </div>
  );
}

const DECLARATIONS = [
  { id: 'violence', label: 'Fantasy violence' },
  { id: 'scary', label: 'Mild scary themes' },
  { id: 'chat', label: 'Player chat / social features' },
  { id: 'purchases', label: 'In-game purchases' },
  { id: 'user_content', label: 'User-generated content' },
];

export function PublishDialog({
  open,
  onClose,
  project,
  thumbnail,
  onUploadThumbnail,
  onPublish,
  publishing,
  publishedSlug,
}: {
  open: boolean;
  onClose: () => void;
  project: { title: string; description: string };
  thumbnail?: string;
  onUploadThumbnail: (file: File) => Promise<void>;
  onPublish: (body: {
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
  }) => Promise<void>;
  publishing: boolean;
  publishedSlug?: string | null;
}) {
  const settings = useEditorStore((state) => state.settings);
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description);
  const [category, setCategory] = useState(settings.category);
  const [maxPlayers, setMaxPlayers] = useState(settings.maxPlayers);
  const [visibility, setVisibility] = useState(settings.visibility);
  const [ageRating, setAgeRating] = useState(settings.ageRating);
  const [declarations, setDeclarations] = useState<string[]>(settings.contentDeclarations ?? []);
  const [allowPrivate, setAllowPrivate] = useState(settings.allowPrivateServers);
  const [region, setRegion] = useState(settings.region || 'auto');
  const [rights, setRights] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setTitle(project.title);
    setDescription(project.description);
  }, [project.title, project.description]);

  const thumb = assetUrl(thumbnail);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Publish your game"
      description="Your game goes live in the Bloxer directory and becomes playable on game servers."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            loading={publishing}
            disabled={!rights || !thumbnail || description.trim().length < 10 || title.trim().length < 3}
            onClick={() =>
              void onPublish({
                title: title.trim(),
                description: description.trim(),
                thumbnail: thumbnail ?? '',
                category,
                maxPlayers,
                visibility,
                ageRating,
                contentDeclarations: declarations,
                allowPrivateServers: allowPrivate,
                region,
                confirmedRights: true,
              })
            }
            icon={<Upload className="h-4 w-4" />}
          >
            Publish game
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <div>
          <span className="label">Thumbnail</span>
          <div className="relative aspect-video overflow-hidden rounded-xl border border-dashed border-white/15 bg-ink-900">
            {thumb ? (
              <img src={thumb} alt="Game thumbnail" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-white/30">
                <Wand2 className="h-6 w-6" />
                <span className="text-[11px]">No thumbnail</span>
              </div>
            )}
            {uploading && <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs">Uploading…</div>}
          </div>
          <label className="mt-2 block cursor-pointer">
            <span className="text-xs font-medium text-accent-300 hover:text-accent-200">Upload image</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              disabled={uploading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setUploading(true);
                void onUploadThumbnail(file).finally(() => setUploading(false));
              }}
            />
          </label>
          <p className="mt-1 text-[11px] leading-relaxed text-white/30">Use the camera button in the toolbar to capture the scene.</p>
        </div>
        <div className="space-y-3">
          <Field label="Title"><Input value={title} onChange={(event) => setTitle(event.target.value.slice(0, 80))} /></Field>
          <Field label="Description" hint={`${description.length}/2000 · minimum 10 characters`}>
            <Textarea value={description} onChange={(event) => setDescription(event.target.value.slice(0, 2000))} className="min-h-[80px]" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Category">
              <Select value={category} onChange={(event) => setCategory(event.target.value)}>
                {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
              </Select>
            </Field>
            <Field label="Max players">
              <Input type="number" min={1} max={100} value={maxPlayers} onChange={(event) => setMaxPlayers(Number(event.target.value))} />
            </Field>
            <Field label="Visibility">
              <Select value={visibility} onChange={(event) => setVisibility(event.target.value as typeof visibility)}>
                <option value="public">Public</option>
                <option value="friends">Friends only</option>
                <option value="private">Private</option>
              </Select>
            </Field>
            <Field label="Age rating">
              <Select value={ageRating} onChange={(event) => setAgeRating(event.target.value as typeof ageRating)}>
                <option value="all">All ages</option>
                <option value="13+">13+</option>
                <option value="18+">18+</option>
              </Select>
            </Field>
          </div>
          <Field label="Region">
            <Select value={region} onChange={(event) => setRegion(event.target.value)}>
              <option value="auto">Automatic</option>
              <option value="af-south">Africa</option>
              <option value="eu-west">Europe</option>
              <option value="us-east">US East</option>
              <option value="us-west">US West</option>
            </Select>
          </Field>
        </div>
      </div>

      <div className="mt-4">
        <span className="label">Content declarations</span>
        <div className="flex flex-wrap gap-2">
          {DECLARATIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDeclarations((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}
              className={`rounded-full border px-3 py-1 text-xs transition ${declarations.includes(item.id) ? 'border-accent bg-accent/15 text-accent-100' : 'border-white/10 text-white/45 hover:text-white'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
        <Toggle checked={allowPrivate} onChange={setAllowPrivate} label="Allow private servers" description="Players can create invite-only servers." />
        <label className="flex items-start gap-2 text-xs text-white/50">
          <input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} className="mt-0.5 accent-accent" />
          <span>I confirm I own or have the rights to all content in this game, and it follows the Bloxer community rules.</span>
        </label>
      </div>

      {publishedSlug && (
        <div className="mt-4 rounded-xl border border-success/25 bg-success/10 px-3 py-2 text-sm text-emerald-200">
          Published successfully. Play it at <a href={`/game/${publishedSlug}`} className="underline">/game/{publishedSlug}</a>.
        </div>
      )}
    </Modal>
  );
}

export function VersionsDialog({
  open,
  onClose,
  versions,
  current,
  onRestore,
  onCreate,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  versions: Array<{ id: string; versionNumber: number; label: string; createdAt: string }>;
  current: number;
  onRestore: (versionNumber: number) => Promise<void>;
  onCreate: (label: string) => Promise<void>;
  busy: boolean;
}) {
  const [label, setLabel] = useState('');
  return (
    <Modal open={open} onClose={onClose} title="Version history" description="Every save keeps a snapshot. Restore any version without losing the ability to undo in-session.">
      <div className="mb-4 flex gap-2">
        <Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Snapshot label (optional)" />
        <Button loading={busy} onClick={() => void onCreate(label).then(() => setLabel(''))}>Save version</Button>
      </div>
      <div className="space-y-1.5">
        {versions.map((version) => (
          <div key={version.id} className="flex items-center gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
            <Badge tone={version.versionNumber === current ? 'accent' : 'neutral'}>v{version.versionNumber}</Badge>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{version.label}</div>
              <div className="text-xs text-white/35">{new Date(version.createdAt).toLocaleString()}</div>
            </div>
            {version.versionNumber !== current && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void onRestore(version.versionNumber)}>Restore</Button>
            )}
          </div>
        ))}
        {versions.length === 0 && <p className="py-6 text-center text-sm text-white/35">No versions yet.</p>}
      </div>
    </Modal>
  );
}
