import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Box,
  Camera,
  CircleHelp,
  ChevronDown,
  Cloud,
  CloudOff,
  Code2,
  Cuboid,
  Eye,
  Layers,
  MousePointer2,
  Move3D,
  Play,
  Redo2,
  Rotate3D,
  Save,
  Scale3D,
  Settings2,
  Sparkles,
  Square,
  Undo2,
  Upload,
  History,
  PanelLeft,
  PanelRight,
  X,
} from 'lucide-react';
import type { SceneData } from '@bloxer/shared';
import {
  createVersion,
  fetchProject,
  fetchAIHistory,
  fetchVersions,
  publishProject,
  restoreVersion,
  runProjectAI,
  fetchAITokens,
  initializeAITokenPurchase,
  verifyAITokenPurchase,
  saveProject,
  uploadAsset,
} from '../lib/endpoints';
import { toast } from '../store/ui';
import { assetUrl } from '../lib/session';
import { formatNaira, formatNumber } from '../lib/format';
import { useEditorStore, type EditorTool } from '../studio/store';
import { SceneViewport } from '../studio/Viewport';
import { captureCanvas, projectDrop } from '../studio/capture';
import { AssetsPanel, HierarchyPanel, InspectorPanel, LogicPanel, PublishDialog, ScriptsPanel, VersionsDialog } from '../studio/panels';
import { Badge, Button, IconButton, Modal, Spinner, Textarea } from '../components/ui';

const STUDIO_TUTORIAL_KEY = 'bloxer-studio-tutorial-seen-v1';

export default function StudioEditorPage() {
  const { projectId = '' } = useParams();
  const navigate = useNavigate();
  const load = useEditorStore((state) => state.load);
  const reset = useEditorStore((state) => state.reset);
  const title = useEditorStore((state) => state.title);
  const description = useEditorStore((state) => state.description);
  const thumbnail = useEditorStore((state) => state.thumbnail);
  const setMeta = useEditorStore((state) => state.setMeta);
  const dirty = useEditorStore((state) => state.dirty);
  const saving = useEditorStore((state) => state.saving);
  const lastSavedAt = useEditorStore((state) => state.lastSavedAt);
  const scene = useEditorStore((state) => state.scene);
  const settings = useEditorStore((state) => state.settings);
  const tool = useEditorStore((state) => state.tool);
  const setTool = useEditorStore((state) => state.setTool);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const canUndo = useEditorStore((state) => state.history.length > 0);
  const canRedo = useEditorStore((state) => state.future.length > 0);
  const select = useEditorStore((state) => state.select);
  const addStockAsset = useEditorStore((state) => state.addStockAsset);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'hierarchy' | 'assets' | 'logic' | 'scripts'>('hierarchy');
  const [preview, setPreview] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<Array<{ id: string; versionNumber: number; label: string; createdAt: string }>>([]);
  const [currentVersion, setCurrentVersion] = useState(1);
  const [publishing, setPublishing] = useState(false);
  const [versionBusy, setVersionBusy] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(() => new URLSearchParams(window.location.search).get('ai') === '1');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiTokens, setAiTokens] = useState<Awaited<ReturnType<typeof fetchAITokens>> | null>(null);
  const [tokenBusy, setTokenBusy] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [aiHistory, setAiHistory] = useState<Awaited<ReturnType<typeof fetchAIHistory>>['items']>([]);
  const [aiOperation, setAiOperation] = useState<'generate' | 'edit'>(() => new URLSearchParams(window.location.search).get('ai') === '1' ? 'generate' : 'edit');
  const [mobilePanel, setMobilePanel] = useState<'left' | 'right' | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(() => {
    try { return localStorage.getItem(STUDIO_TUTORIAL_KEY) !== 'true'; } catch { return true; }
  });
  const savingRef = useRef(false);

  const closeTutorial = () => {
    try { localStorage.setItem(STUDIO_TUTORIAL_KEY, 'true'); } catch { /* Keep the tutorial usable when storage is unavailable. */ }
    setTutorialOpen(false);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchProject(projectId)
      .then((project) => {
        if (cancelled) return;
        load({
          scene: project.sceneData,
          settings: project.settings,
          title: project.title,
          description: project.description,
          thumbnail: project.thumbnail,
        });
        setCurrentVersion(project.version);
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      reset();
    };
  }, [projectId, load, reset]);

  useEffect(() => {
    if (!aiOpen) return;
    void fetchAITokens().then(setAiTokens).catch((err: Error) => setTokenError(err.message));
    void fetchAIHistory(projectId).then((result) => setAiHistory(result.items)).catch(() => undefined);
  }, [aiOpen, projectId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get('ai_payment');
    if (!reference) return;
    const draft = sessionStorage.getItem(`bloxer-ai-draft:${projectId}`) ?? '';
    const draftOperation = sessionStorage.getItem(`bloxer-ai-operation:${projectId}`);
    if (draft) setAiPrompt(draft);
    void verifyAITokenPurchase(reference).then(async () => {
      const overview = await fetchAITokens();
      setAiTokens(overview);
      setAiOperation(draftOperation === 'edit' ? 'edit' : 'generate');
      setAiOpen(true);
      toast.success('AI tokens added', `${overview.balances.total} tokens available. Confirm the AI action to continue.`);
      sessionStorage.removeItem(`bloxer-ai-draft:${projectId}`);
      sessionStorage.removeItem(`bloxer-ai-operation:${projectId}`);
    }).catch((err: Error) => {
      setTokenError(err.message);
      setAiOpen(true);
    }).finally(() => {
      params.delete('ai_payment');
      const query = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    });
  }, [projectId]);

  const save = useCallback(
    async (autosave = false) => {
      if (savingRef.current) return;
      savingRef.current = true;
      useEditorStore.getState().setSaving(true);
      try {
        const result = await saveProject(projectId, {
          title: useEditorStore.getState().title,
          description: useEditorStore.getState().description,
          thumbnail: useEditorStore.getState().thumbnail,
          sceneData: useEditorStore.getState().scene,
          settings: useEditorStore.getState().settings,
          autosave,
        });
        useEditorStore.getState().markSaved(result.lastSavedAt);
        setCurrentVersion(result.version);
        if (!autosave) toast.success('Project saved', `Version ${result.version}`);
      } catch (err) {
        useEditorStore.getState().setSaving(false);
        if (!autosave) toast.error('Could not save', err instanceof Error ? err.message : undefined);
      } finally {
        savingRef.current = false;
      }
    },
    [projectId],
  );

  useEffect(() => {
    const handle = window.setInterval(() => {
      if (useEditorStore.getState().dirty) void save(true);
    }, 25_000);
    return () => window.clearInterval(handle);
  }, [save]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!useEditorStore.getState().dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      } else if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        const selected = useEditorStore.getState().selectedId;
        if (selected) useEditorStore.getState().duplicateObject(selected);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        const selected = useEditorStore.getState().selectedId;
        if (selected) {
          event.preventDefault();
          useEditorStore.getState().removeObject(selected);
        }
      } else if (event.key === 'w') setTool('translate');
      else if (event.key === 'e') setTool('rotate');
      else if (event.key === 'r') setTool('scale');
      else if (event.key === 'Escape') select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [redo, save, select, setTool, undo]);

  const uploadThumbnail = async (file: File) => {
    try {
      const result = await uploadAsset(file, { name: `${title}-thumbnail`, assetType: 'thumbnail', category: 'Thumbnails' });
      setMeta({ thumbnail: result.url });
      toast.success('Thumbnail updated');
    } catch (err) {
      toast.error('Could not upload thumbnail', err instanceof Error ? err.message : undefined);
      throw err;
    }
  };

  const captureThumbnail = async () => {
    const dataUrl = captureCanvas();
    if (!dataUrl) {
      toast.error('Could not capture the viewport');
      return;
    }
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    await uploadThumbnail(new File([blob], 'thumbnail.png', { type: 'image/png' }));
  };

  const openVersions = async () => {
    setVersionsOpen(true);
    try {
      const data = await fetchVersions(projectId);
      setVersions(data.items);
      setCurrentVersion(data.current);
    } catch (err) {
      toast.error('Could not load versions', err instanceof Error ? err.message : undefined);
    }
  };

  const restore = async (versionNumber: number) => {
    setVersionBusy(true);
    try {
      const result = await restoreVersion(projectId, versionNumber);
      useEditorStore.getState().setScene(result.sceneData as SceneData);
      useEditorStore.getState().setSettings(result.settings);
      setCurrentVersion(result.version);
      setVersionsOpen(false);
      toast.success('Version restored', `Restored v${versionNumber}`);
    } catch (err) {
      toast.error('Could not restore version', err instanceof Error ? err.message : undefined);
    } finally {
      setVersionBusy(false);
    }
  };

  const createSnapshot = async (label: string) => {
    setVersionBusy(true);
    try {
      await save();
      const result = await createVersion(projectId, label || undefined);
      setCurrentVersion(result.versionNumber);
      const data = await fetchVersions(projectId);
      setVersions(data.items);
      toast.success('Version saved', `v${result.versionNumber}`);
    } catch (err) {
      toast.error('Could not save version', err instanceof Error ? err.message : undefined);
    } finally {
      setVersionBusy(false);
    }
  };

  const publish = async (body: Parameters<typeof publishProject>[1]) => {
    setPublishing(true);
    try {
      await save();
      const result = await publishProject(projectId, body);
      setPublishedSlug(result.slug);
      toast.success('Game published', 'Your world is now live.');
      setCurrentVersion(result.version);
    } catch (err) {
      toast.error('Could not publish', err instanceof Error ? err.message : undefined);
    } finally {
      setPublishing(false);
    }
  };

  const runAI = async () => {
    const prompt = aiPrompt.trim();
    if (prompt.length < 8) {
      toast.error('Add a little more detail', 'Describe the game or the change you want.');
      return;
    }
    let overview = aiTokens;
    if (!overview) {
      try {
        overview = await fetchAITokens();
        setAiTokens(overview);
      } catch (err) {
        toast.error('AI token wallet unavailable', err instanceof Error ? err.message : undefined);
        return;
      }
    }
    const cost = overview.pricing[aiOperation];
    if (overview.balances.total < cost) {
      setTokenError(`This action costs ${cost} tokens; you have ${overview.balances.total}. Choose a package to continue.`);
      return;
    }
    setAiBusy(true);
    try {
      const result = await runProjectAI(projectId, prompt, aiOperation);
      const editor = useEditorStore.getState();
      editor.setScene(result.sceneData);
      editor.setSettings(result.settings);
      editor.setMeta({ title: result.title, description: result.description, thumbnail });
      editor.markSaved();
      setCurrentVersion(result.version);
      const updatedTokens = await fetchAITokens().catch(() => null);
      if (updatedTokens) setAiTokens(updatedTokens);
      const updatedHistory = await fetchAIHistory(projectId).catch(() => null);
      if (updatedHistory) setAiHistory(updatedHistory.items);
      setAiPrompt('');
      setAiOperation('edit');
      setAiOpen(false);
      toast.success(aiOperation === 'generate' ? 'Game generated' : 'Game updated', result.assistantMessage);
    } catch (err) {
      toast.error('AI could not update this game', err instanceof Error ? err.message : 'Check your connection and try again.');
    } finally {
      setAiBusy(false);
    }
  };

  const buyAITokens = async (packageId: string) => {
    setTokenBusy(packageId);
    setTokenError(null);
    try {
      sessionStorage.setItem(`bloxer-ai-draft:${projectId}`, aiPrompt);
      sessionStorage.setItem(`bloxer-ai-operation:${projectId}`, aiOperation);
      const result = await initializeAITokenPurchase(packageId, `${window.location.pathname}?ai=1`);
      window.location.href = result.authorizationUrl;
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Could not initialize payment.');
      setTokenBusy(null);
    }
  };

  const drop = (event: React.DragEvent) => {
    event.preventDefault();
    const assetId = event.dataTransfer.getData('application/x-bloxer-asset');
    if (!assetId) return;
    const point = projectDrop(event.clientX, event.clientY) ?? { x: 0, y: 1.5, z: 0 };
    const id = addStockAsset(assetId, point);
    if (id) toast.success('Added to scene');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 bg-ink-950 text-white/50">
        <Spinner className="h-6 w-6" /> Loading Studio…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-ink-950 px-6 text-center">
        <Box className="h-8 w-8 text-white/30" />
        <h1 className="text-xl font-semibold">Could not open project</h1>
        <p className="max-w-sm text-sm text-white/45">{error}</p>
        <Link to="/studio"><Button>Back to Studio</Button></Link>
      </div>
    );
  }

  const tools: Array<{ value: EditorTool; icon: typeof Move3D; label: string; key: string }> = [
    { value: 'select', icon: MousePointer2, label: 'Select', key: 'Q' },
    { value: 'translate', icon: Move3D, label: 'Move', key: 'W' },
    { value: 'rotate', icon: Rotate3D, label: 'Rotate', key: 'E' },
    { value: 'scale', icon: Scale3D, label: 'Scale', key: 'R' },
  ];

  const leftPanel =
    tab === 'hierarchy' ? <HierarchyPanel /> : tab === 'assets' ? <AssetsPanel /> : tab === 'logic' ? <LogicPanel /> : <ScriptsPanel />;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-ink-950">
      <header className="z-20 border-b border-white/[0.07] bg-ink-900/95 backdrop-blur">
        <div className="flex h-12 items-center gap-1.5 px-2 sm:h-14 sm:px-3">
          <Link to="/studio" className="mr-1 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-white/50 hover:bg-white/[0.06] hover:text-white">
            <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Studio</span>
          </Link>
          <input
            value={title}
            onChange={(event) => setMeta({ title: event.target.value.slice(0, 80) })}
            className="min-w-0 max-w-[180px] flex-1 rounded-lg bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-white/[0.05] focus:bg-white/[0.06] sm:max-w-xs"
            aria-label="Project title"
          />
          <div className="hidden items-center gap-1.5 text-xs text-white/35 sm:flex">
            {saving ? (
              <>
                <Cloud className="h-3.5 w-3.5 animate-pulse" /> Saving…
              </>
            ) : dirty ? (
              <>
                <CloudOff className="h-3.5 w-3.5 text-gold" /> Unsaved changes
              </>
            ) : lastSavedAt ? (
              <>
                <Cloud className="h-3.5 w-3.5 text-success" /> Saved
              </>
            ) : null}
          </div>

          <div className="ml-auto flex items-center gap-1">
            <div className="hidden rounded-lg border border-white/[0.08] bg-white/[0.03] p-0.5 sm:flex">
              {tools.map((item) => (
                <button
                  key={item.value}
                  onClick={() => setTool(item.value)}
                  title={`${item.label} (${item.key})`}
                  className={`rounded-md p-1.5 transition ${tool === item.value ? 'bg-accent text-white' : 'text-white/45 hover:bg-white/[0.06] hover:text-white'}`}
                >
                  <item.icon className="h-4 w-4" />
                </button>
              ))}
            </div>
            <IconButton label="Undo" size="sm" onClick={undo} disabled={!canUndo}><Undo2 className="h-4 w-4" /></IconButton>
            <IconButton label="Redo" size="sm" onClick={redo} disabled={!canRedo}><Redo2 className="h-4 w-4" /></IconButton>
            <IconButton label="Capture thumbnail" size="sm" onClick={() => void captureThumbnail()}><Camera className="h-4 w-4" /></IconButton>
            <IconButton label="Version history" size="sm" onClick={() => void openVersions()}><History className="h-4 w-4" /></IconButton>
            <IconButton label="Studio tutorial" size="sm" onClick={() => setTutorialOpen(true)}><CircleHelp className="h-4 w-4" /></IconButton>
            <Button size="sm" variant="secondary" onClick={() => { setAiOperation(scene.objects.length <= 3 && new URLSearchParams(window.location.search).get('ai') === '1' ? 'generate' : 'edit'); setAiOpen(true); }} icon={<Sparkles className="h-3.5 w-3.5" />}>
              <span className="hidden sm:inline">{aiOperation === 'generate' ? 'Create with AI' : 'Edit with AI'}</span><span className="sm:hidden">AI</span>
            </Button>
            <div className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />
            <Button size="sm" variant="secondary" onClick={() => void save()} loading={saving} icon={<Save className="h-3.5 w-3.5" />} className="hidden sm:inline-flex">
              Save
            </Button>
            <Button size="sm" variant={preview ? 'primary' : 'secondary'} onClick={() => setPreview((value) => !value)} icon={preview ? <Eye className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}>
              {preview ? 'Exit test' : 'Test'}
            </Button>
            <Button size="sm" onClick={() => setPublishOpen(true)} icon={<Upload className="h-3.5 w-3.5" />}>
              Publish
            </Button>
          </div>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* Left panel */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-white/[0.07] bg-ink-900/70 md:flex">
          <div className="grid grid-cols-4 border-b border-white/[0.07]">
            {([
              { id: 'hierarchy', icon: Layers, label: 'Scene' },
              { id: 'assets', icon: Cuboid, label: 'Assets' },
              { id: 'logic', icon: Sparkles, label: 'Logic' },
              { id: 'scripts', icon: Code2, label: 'Scripts' },
            ] as const).map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition ${tab === item.id ? 'bg-accent/15 text-accent-200' : 'text-white/40 hover:text-white'}`}
              >
                <item.icon className="h-4 w-4" /> {item.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">{leftPanel}</div>
        </aside>

        {/* Viewport */}
        <div className="relative min-w-0 flex-1" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
          <SceneViewport preview={preview} />
          {preview && (
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
              <div className="rounded-full border border-white/10 bg-black/60 px-4 py-1.5 text-center text-xs text-white/70 backdrop-blur">
                Scene test · WASD to move · Shift to sprint · Space to jump · Drag to look
              </div>
            </div>
          )}
          {preview && (
            <div className="absolute left-3 top-14 max-w-xs rounded-xl border border-gold/25 bg-black/60 p-3 text-[11px] leading-relaxed text-amber-100/80 backdrop-blur">
              Visual preview only. Multiplayer, logic rules and scripts execute on the game server after publishing.
            </div>
          )}
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/50 px-2 py-1 text-[10px] text-white/40 backdrop-blur md:hidden">
            <button onClick={() => setMobilePanel('left')} className="flex items-center gap-1 px-2 py-1"><PanelLeft className="h-3.5 w-3.5" /> Scene</button>
            <span className="h-3 w-px bg-white/15" />
            <button onClick={() => setMobilePanel('right')} className="flex items-center gap-1 px-2 py-1"><PanelRight className="h-3.5 w-3.5" /> Inspect</button>
          </div>
        </div>

        {/* Right inspector */}
        <aside className="hidden w-64 shrink-0 border-l border-white/[0.07] bg-ink-900/70 lg:block">
          <InspectorPanel />
        </aside>

        {/* Mobile panels */}
        {mobilePanel && (
          <div className="absolute inset-0 z-30 flex bg-black/50 md:hidden" onClick={() => setMobilePanel(null)}>
            <div
              className={`flex h-full w-[85%] max-w-sm flex-col border-white/10 bg-ink-900 ${mobilePanel === 'right' ? 'ml-auto border-l' : 'border-r'}`}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-2">
                <div className="flex gap-1">
                  {(['hierarchy', 'assets', 'logic', 'scripts'] as const).map((item) => (
                    <button key={item} onClick={() => { setTab(item); setMobilePanel('left'); }} className={`rounded px-2 py-1 text-[11px] capitalize ${tab === item && mobilePanel === 'left' ? 'bg-accent/20 text-white' : 'text-white/40'}`}>{item}</button>
                  ))}
                </div>
                <IconButton label="Close panel" size="sm" onClick={() => setMobilePanel(null)}><X className="h-4 w-4" /></IconButton>
              </div>
              <div className="min-h-0 flex-1">
                {mobilePanel === 'left' ? leftPanel : <InspectorPanel />}
              </div>
            </div>
          </div>
        )}
      </div>

      <footer className="flex h-7 items-center justify-between border-t border-white/[0.07] bg-ink-900 px-3 text-[10px] text-white/30">
        <div className="flex items-center gap-3">
          <span>{scene.objects.length} objects</span>
          <span>{scene.rules.length} rules</span>
          <span>{scene.scripts.length} scripts</span>
          <span className="hidden sm:inline">{settings.category}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline">v{currentVersion}</span>
          <span>W/E/R tools · Ctrl+S save · Del delete</span>
        </div>
      </footer>

      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        project={{ title, description }}
        thumbnail={thumbnail}
        onUploadThumbnail={uploadThumbnail}
        onPublish={publish}
        publishing={publishing}
        publishedSlug={publishedSlug}
      />

      <VersionsDialog
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        versions={versions}
        current={currentVersion}
        onRestore={restore}
        onCreate={createSnapshot}
        busy={versionBusy}
      />

      <Modal
        open={aiOpen}
        onClose={() => { if (!aiBusy) setAiOpen(false); }}
        title={aiOperation === 'generate' ? 'Create a game with AI' : 'Edit this game with AI'}
        description="Gemini will create a Bloxer scene using supported objects and game logic. The result is saved as a project version."
        size="lg"
        footer={<>
          <Button variant="ghost" disabled={aiBusy} onClick={() => setAiOpen(false)}>Close</Button>
          <Button loading={aiBusy} onClick={() => void runAI()} icon={<Sparkles className="h-4 w-4" />}>
            {aiBusy ? 'Generating…' : `Confirm & ${aiOperation === 'generate' ? 'generate' : 'edit'} · ${formatNumber(aiTokens?.pricing[aiOperation] ?? 0)} tokens`}
          </Button>
        </>}
      >
        <div className="space-y-4">
          {aiHistory.length > 0 && (
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/10 p-3">
              {aiHistory.slice(-5).map((item) => (
                <div key={item.id} className="space-y-1.5">
                  <div className="ml-auto max-w-[90%] rounded-xl bg-accent/15 px-3 py-2 text-sm text-white/80">{item.prompt}</div>
                  {item.assistantMessage && <div className="max-w-[90%] rounded-xl bg-white/[0.05] px-3 py-2 text-sm text-white/55">{item.assistantMessage}</div>}
                </div>
              ))}
            </div>
          )}
          {aiTokens && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-sm">
              <span className="text-white/55">AI token balance <strong className="ml-1 text-white">{formatNumber(aiTokens.balances.total)}</strong></span>
              <span className="rounded-lg bg-accent/15 px-2.5 py-1 text-accent-100">This action: {formatNumber(aiTokens.pricing[aiOperation] ?? 0)} tokens</span>
            </div>
          )}
          <Textarea
            autoFocus
            rows={6}
            maxLength={3000}
            value={aiPrompt}
            onChange={(event) => setAiPrompt(event.target.value)}
            placeholder="Describe the game you want to create… For example: Build an obby with 12 stages, checkpoints and lava hazards."
            disabled={aiBusy}
          />
          <div className="flex flex-wrap gap-2">
            {['Create an obby with 12 stages and checkpoints', 'Make the world a snowy mountain', 'Add a collectible coin trail and a finish goal'].map((example) => (
              <button key={example} type="button" disabled={aiBusy} onClick={() => setAiPrompt(example)} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-left text-xs text-white/60 hover:border-accent/40 hover:text-white">
                {example}
              </button>
            ))}
          </div>
          {tokenError && (
            <div className="space-y-3 rounded-xl border border-gold/25 bg-gold/5 p-3.5">
              <div className="text-sm text-amber-100">{tokenError}</div>
              {aiTokens?.paymentsEnabled ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {aiTokens.packages.map((pkg) => (
                    <div key={pkg.packageId} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/10 p-2.5">
                      <div className="min-w-0"><div className="text-sm font-medium">{pkg.name}</div><div className="text-xs text-white/45">{formatNumber(pkg.tokenQuantity + pkg.bonusTokens)} tokens · {formatNaira(pkg.priceNGN)}</div></div>
                      <Button size="sm" loading={tokenBusy === pkg.packageId} onClick={() => void buyAITokens(pkg.packageId)}>Buy</Button>
                    </div>
                  ))}
                </div>
              ) : <div className="text-xs text-white/45">Token purchases need Paystack credentials configured on the backend.</div>}
            </div>
          )}
          {aiBusy && <div className="flex items-center gap-2 rounded-xl border border-accent/20 bg-accent/5 p-3 text-sm text-white/70"><Spinner /> Gemini is designing and validating your Bloxer scene. This can take up to a minute.</div>}
        </div>
      </Modal>

      <Modal
        open={tutorialOpen}
        onClose={closeTutorial}
        title="Welcome to Game Studio"
        description="A quick guide to building, testing, and publishing your game."
        size="lg"
        footer={<Button onClick={closeTutorial}>Start creating</Button>}
      >
        <div className="space-y-3 text-sm text-white/65">
          <section className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
            <h3 className="font-semibold text-white">1. Build your scene</h3>
            <p className="mt-1">Use the Scene tab to select and organize objects. Open Assets to add objects to the level. Drag in the viewport to look around, then select an object to edit its position, rotation, scale, and appearance in the Inspector.</p>
          </section>
          <section className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
            <h3 className="font-semibold text-white">2. Add gameplay</h3>
            <p className="mt-1">Use Logic to connect triggers such as collecting an item or touching a checkpoint to supported actions like adding score, opening a door, or showing a message. Scripts are for advanced custom behavior.</p>
          </section>
          <section className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
            <h3 className="font-semibold text-white">3. Test and save</h3>
            <p className="mt-1">Choose Test to preview movement and jumping. Save or press Ctrl+S to keep your changes; Studio also saves automatically. Use undo and redo if you want to step back.</p>
          </section>
          <section className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3.5">
            <h3 className="font-semibold text-white">4. Publish and invite players</h3>
            <p className="mt-1">Choose Publish when your game is ready and follow the prompts to set its details. Use Create with AI in the toolbar to generate a scene from a description, or Edit with AI to change the current game. Open this guide again any time with the question mark button.</p>
          </section>
          <p className="text-xs text-white/40">Keyboard shortcuts: Q select, W move, E rotate, R scale, Ctrl+S save, Ctrl+Z undo, and Delete remove the selected object.</p>
        </div>
      </Modal>
    </div>
  );
}
