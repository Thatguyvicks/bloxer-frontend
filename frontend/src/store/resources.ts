import { create } from 'zustand';
import { Preferences } from '@capacitor/preferences';
import type { ResourceManifest, ResourceManifestEntry } from '@bloxer/shared';
import { API_URL, isNative } from '../lib/session';
import { downloadEntry, isEntryInstalled, removeEntry } from '../pwa/download';
import { getProgress, storageEstimate } from '../pwa/storage';
import { nativeProgress, readNativeText, writeNativeText } from '../pwa/native';

export type ResourceStatus = 'loading' | 'needs-download' | 'downloading' | 'paused' | 'verifying' | 'ready' | 'error';

interface InstallMeta {
  version: string;
  completedAt: string;
  packs: string[];
}

interface PackDownload {
  status: 'idle' | 'downloading' | 'paused' | 'error';
  downloaded: number;
  total: number;
  speed: number;
  error?: string;
}

interface ResourcesState {
  manifest: ResourceManifest | null;
  status: ResourceStatus;
  initialized: boolean;
  updateAvailable: boolean;
  downloadedBytes: number;
  totalBytes: number;
  speed: number;
  currentFile: string;
  error: string | null;
  installedPacks: Record<string, boolean>;
  installedSizes: Record<string, number>;
  packDownloads: Record<string, PackDownload>;
  storage: { usage: number; quota: number } | null;
  initialize: () => Promise<void>;
  startEssential: () => Promise<void>;
  updateEssential: () => Promise<void>;
  pause: () => void;
  retry: () => Promise<void>;
  downloadPack: (packId: string) => Promise<void>;
  deletePack: (packId: string) => Promise<void>;
  refreshStorage: () => Promise<void>;
}

const META_KEY = 'bloxer.install';

let abortController: AbortController | null = null;

async function readMeta(): Promise<InstallMeta | null> {
  const { value } = await Preferences.get({ key: META_KEY });
  if (!value) return null;
  try {
    return JSON.parse(value) as InstallMeta;
  } catch {
    return null;
  }
}

async function writeMeta(meta: InstallMeta): Promise<void> {
  await Preferences.set({ key: META_KEY, value: JSON.stringify(meta) });
}

async function readCachedManifest(): Promise<ResourceManifest | null> {
  try {
    const value = isNative()
      ? await readNativeText('runtime-manifest.json')
      : await (await import('../pwa/storage')).getMeta<string>('runtime-manifest');
    if (!value) return null;
    const manifest = JSON.parse(value) as ResourceManifest;
    return typeof manifest.version === 'string' && Array.isArray(manifest.files) && Array.isArray(manifest.packs) ? manifest : null;
  } catch {
    return null;
  }
}

async function cacheManifest(manifest: ResourceManifest): Promise<void> {
  const serialized = JSON.stringify(manifest);
  if (isNative()) await writeNativeText('runtime-manifest.json', serialized);
  else await (await import('../pwa/storage')).setMeta('runtime-manifest', serialized);
}

async function entryPartial(entry: ResourceManifestEntry): Promise<number> {
  if (isNative()) return nativeProgress(entry.path);
  const progress = await getProgress(entry.path);
  return progress?.received ?? 0;
}

function formatSpeed(bytesPerSecond: number): number {
  return Math.round(bytesPerSecond);
}

export const useResourcesStore = create<ResourcesState>((set, get) => ({
  manifest: null,
  status: 'loading',
  initialized: false,
  updateAvailable: false,
  downloadedBytes: 0,
  totalBytes: 0,
  speed: 0,
  currentFile: '',
  error: null,
  installedPacks: {},
  installedSizes: {},
  packDownloads: {},
  storage: null,

  initialize: async () => {
    set({ status: 'loading', error: null });
    try {
      let manifest: ResourceManifest;
      let usingCachedManifest = false;
      try {
        const res = await fetch(`${API_URL}/api/assets/manifest`);
        if (!res.ok) throw new Error(`Could not load resource manifest (${res.status})`);
        manifest = (await res.json()) as ResourceManifest;
        if (!manifest.files?.length || !Array.isArray(manifest.packs)) throw new Error('Resource manifest is invalid or empty.');
        await cacheManifest(manifest);
      } catch (networkError) {
        const cached = await readCachedManifest();
        if (!cached) throw networkError;
        manifest = cached;
        usingCachedManifest = true;
      }
      if (!manifest.files?.length) throw new Error('Optional resource packs are not available right now. Bundled Kenney models are still ready to use.');
      const meta = await readMeta();
      const installedPacks: Record<string, boolean> = {};
      const installedSizes: Record<string, number> = {};
      for (const pack of manifest.packs) {
        const entries = manifest.files.filter((f) => f.pack === pack.id);
        let installedSize = 0;
        let all = true;
        for (const entry of entries) {
          const ok = await isEntryInstalled(entry);
          if (ok) installedSize += entry.size;
          else all = false;
        }
        installedPacks[pack.id] = all && entries.length > 0;
        installedSizes[pack.id] = installedSize;
      }
      const essentialPacks = manifest.packs.filter((p) => p.essential).map((p) => p.id);
      const essentialReady = essentialPacks.length > 0 && essentialPacks.every((id) => installedPacks[id]);
      const essentialBytes = manifest.files.filter((f) => !f.optional).reduce((a, f) => a + f.size, 0);
      const updateAvailable = !usingCachedManifest && Boolean(meta && meta.version !== manifest.version && essentialReady);
      const storage = await storageEstimate();
      if (essentialReady && !usingCachedManifest && meta?.version !== manifest.version) {
        await writeMeta({ version: manifest.version, completedAt: new Date().toISOString(), packs: Object.keys(installedPacks).filter((id) => installedPacks[id]) });
      }
      set({
        manifest,
        installedPacks,
        installedSizes,
        storage,
        totalBytes: essentialBytes,
        downloadedBytes: essentialBytes,
        status: essentialReady ? 'ready' : meta ? 'needs-download' : 'needs-download',
        initialized: essentialReady,
        updateAvailable,
        error: null,
      });
    } catch (err) {
      set({
        status: 'error',
        error: err instanceof Error ? err.message : 'Could not prepare resources',
      });
    }
  },

  startEssential: async () => {
    const { manifest } = get();
    if (!manifest) return;
    if (abortController) abortController.abort();
    abortController = new AbortController();
    const controller = abortController;
    const entries = manifest.files.filter((f) => !f.optional);
    const totalBytes = entries.reduce((a, f) => a + f.size, 0);
    let downloaded = 0;
    for (const entry of entries) {
      if (await isEntryInstalled(entry)) downloaded += entry.size;
      else downloaded += await entryPartial(entry);
    }
    set({ status: 'downloading', downloadedBytes: downloaded, totalBytes, error: null, speed: 0, currentFile: '' });

    let windowTime = Date.now();
    let windowBytes = 0;
    const updateSpeed = (bytes: number) => {
      windowBytes += bytes;
      const now = Date.now();
      if (now - windowTime > 600) {
        set({ speed: formatSpeed((windowBytes * 1000) / (now - windowTime)) });
        windowTime = now;
        windowBytes = 0;
      }
    };

    try {
      const storage = await storageEstimate();
      if (storage?.quota && storage.quota - storage.usage < totalBytes - downloaded) {
        throw new Error(`Not enough storage space. Free up at least ${formatBytes(totalBytes - downloaded - (storage.quota - storage.usage))} and retry.`);
      }
      for (const entry of entries) {
        if (controller.signal.aborted) throw new DOMException('Paused', 'AbortError');
        const wasInstalled = await isEntryInstalled(entry);
        const partial = wasInstalled ? 0 : await entryPartial(entry);
        await downloadEntry(entry, {
          signal: controller.signal,
          onChunk: (bytes) => {
            downloaded += bytes;
            updateSpeed(bytes);
            set({ downloadedBytes: downloaded });
          },
          onFileStart: (file, from) => {
            set({ currentFile: file.path });
            if (!wasInstalled && from === 0 && partial > 0) {
              // partial was counted above; nothing to do
            }
          },
        });
      }
      set({ status: 'verifying', currentFile: 'Verifying resources…' });
      for (const entry of entries) {
        if (!(await isEntryInstalled(entry))) {
          throw new Error(`Resource ${entry.path} failed verification. Please retry.`);
        }
      }
      const existingMeta = await readMeta();
      await writeMeta({
        version: manifest.version,
        completedAt: new Date().toISOString(),
        packs: Array.from(new Set([...(existingMeta?.packs ?? []), 'essential'])),
      });
      const installedSizes = { ...get().installedSizes };
      installedSizes.essential = totalBytes;
      set({
        status: 'ready',
        initialized: true,
        downloadedBytes: totalBytes,
        speed: 0,
        currentFile: '',
        error: null,
        updateAvailable: false,
        installedPacks: { ...get().installedPacks, essential: true },
        installedSizes,
      });
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      set({
        status: aborted ? 'paused' : 'error',
        speed: 0,
        error: aborted ? null : err instanceof Error ? err.message : 'Download failed. You can retry without losing progress.',
      });
    } finally {
      abortController = null;
    }
  },

  updateEssential: async () => {
    const state = get();
    if (!state.manifest || state.status === 'downloading') return;
    await get().startEssential();
  },

  pause: () => {
    abortController?.abort();
    set({ status: 'paused', speed: 0 });
  },

  retry: async () => {
    if (!get().manifest) {
      await get().initialize();
      return;
    }
    await get().startEssential();
  },

  downloadPack: async (packId) => {
    const { manifest } = get();
    if (!manifest) return;
    if (packId === 'essential') {
      await get().updateEssential();
      return;
    }
    const entries = manifest.files.filter((f) => f.pack === packId);
    const total = entries.reduce((a, f) => a + f.size, 0);
    let downloaded = 0;
    for (const entry of entries) {
      if (await isEntryInstalled(entry)) downloaded += entry.size;
      else downloaded += await entryPartial(entry);
    }
    const controller = new AbortController();
    abortController = controller;
    set((state) => ({
      packDownloads: { ...state.packDownloads, [packId]: { status: 'downloading', downloaded, total, speed: 0 } },
    }));
    let lastTime = Date.now();
    let lastBytes = 0;
    try {
      for (const entry of entries) {
        await downloadEntry(entry, {
          signal: controller.signal,
          onChunk: (bytes) => {
            downloaded += bytes;
            const now = Date.now();
            if (now - lastTime > 600) {
              set((state) => ({
                packDownloads: {
                  ...state.packDownloads,
                  [packId]: {
                    ...state.packDownloads[packId],
                    downloaded,
                    speed: Math.round(((downloaded - lastBytes) * 1000) / (now - lastTime)),
                  },
                },
              }));
              lastTime = now;
              lastBytes = downloaded;
            }
          },
          onFileStart: () => undefined,
        });
      }
      const meta = (await readMeta()) ?? { version: manifest.version, completedAt: new Date().toISOString(), packs: [] };
      meta.packs = Array.from(new Set([...meta.packs, packId]));
      await writeMeta(meta);
      set((state) => ({
        installedPacks: { ...state.installedPacks, [packId]: true },
        installedSizes: { ...state.installedSizes, [packId]: total },
        packDownloads: {
          ...state.packDownloads,
          [packId]: { status: 'idle', downloaded: total, total, speed: 0 },
        },
      }));
    } catch (err) {
      set((state) => ({
        packDownloads: {
          ...state.packDownloads,
          [packId]: {
            ...state.packDownloads[packId],
            status: 'error',
            error: err instanceof Error ? err.message : 'Download failed',
            speed: 0,
          },
        },
      }));
    } finally {
      abortController = null;
    }
  },

  deletePack: async (packId) => {
    const { manifest } = get();
    if (!manifest) return;
    const pack = manifest.packs.find((p) => p.id === packId);
    if (!pack || pack.essential) return;
    const entries = manifest.files.filter((f) => f.pack === packId);
    for (const entry of entries) await removeEntry(entry);
    const meta = await readMeta();
    if (meta) {
      meta.packs = meta.packs.filter((p) => p !== packId);
      await writeMeta(meta);
    }
    set((state) => ({
      installedPacks: { ...state.installedPacks, [packId]: false },
      installedSizes: { ...state.installedSizes, [packId]: 0 },
      packDownloads: {
        ...state.packDownloads,
        [packId]: { status: 'idle', downloaded: 0, total: 0, speed: 0 },
      },
    }));
  },

  refreshStorage: async () => {
    set({ storage: await storageEstimate() });
  },
}));

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
