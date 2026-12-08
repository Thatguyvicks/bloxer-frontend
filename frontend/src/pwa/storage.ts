import { openDB, type IDBPDatabase } from 'idb';
import type { ResourceManifestEntry } from '@bloxer/shared';

export interface StoredFile {
  path: string;
  blob: Blob;
  size: number;
  mime: string;
  sha256: string;
  pack: string;
  savedAt: number;
}

export interface FileProgress {
  path: string;
  received: number;
  total: number;
  mime: string;
  pack: string;
}

export interface InstallMeta {
  version: string;
  completedAt: string;
  packs: string[];
}

interface BloxerDB {
  files: StoredFile;
  partials: { path: string; blob: Blob; updatedAt: number };
  progress: FileProgress;
  meta: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<BloxerDB>> | null = null;

function db() {
  if (!dbPromise) {
    dbPromise = openDB<BloxerDB>('bloxer-resources', 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('files')) database.createObjectStore('files', { keyPath: 'path' });
        if (!database.objectStoreNames.contains('partials')) database.createObjectStore('partials', { keyPath: 'path' });
        if (!database.objectStoreNames.contains('progress')) database.createObjectStore('progress', { keyPath: 'path' });
        if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export async function saveResourceFile(entry: ResourceManifestEntry, blob: Blob): Promise<void> {
  const database = await db();
  const stored: StoredFile = {
    path: entry.path,
    blob,
    size: entry.size,
    mime: entry.mime,
    sha256: entry.sha256,
    pack: entry.pack,
    savedAt: Date.now(),
  };
  const tx = database.transaction(['files', 'progress', 'partials'], 'readwrite');
  await tx.objectStore('files').put(stored);
  await tx.objectStore('progress').delete(entry.path);
  await tx.objectStore('partials').delete(entry.path);
  await tx.done;
}

export async function getResourceFile(path: string): Promise<StoredFile | undefined> {
  return (await db()).get('files', path);
}

export async function listResourceFiles(): Promise<StoredFile[]> {
  return (await db()).getAll('files');
}

export async function deleteResourceFiles(paths: string[]): Promise<void> {
  const database = await db();
  const tx = database.transaction(['files', 'progress', 'partials'], 'readwrite');
  await Promise.all(paths.map((p) => tx.objectStore('files').delete(p)));
  await Promise.all(paths.map((p) => tx.objectStore('progress').delete(p)));
  await Promise.all(paths.map((p) => tx.objectStore('partials').delete(p)));
  await tx.done;
}

export async function getProgress(path: string): Promise<FileProgress | undefined> {
  return (await db()).get('progress', path);
}

export async function getPartial(path: string): Promise<Blob | undefined> {
  const row = await (await db()).get('partials', path);
  return row?.blob;
}

export async function saveProgress(progress: FileProgress, partial?: Blob): Promise<void> {
  const database = await db();
  const tx = database.transaction(['progress', 'partials'], 'readwrite');
  await tx.objectStore('progress').put(progress);
  if (partial) await tx.objectStore('partials').put({ path: progress.path, blob: partial, updatedAt: Date.now() });
  await tx.done;
}

export async function clearProgress(path: string): Promise<void> {
  const database = await db();
  const tx = database.transaction(['progress', 'partials'], 'readwrite');
  await tx.objectStore('progress').delete(path);
  await tx.objectStore('partials').delete(path);
  await tx.done;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await (await db()).get('meta', key);
  return row?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await (await db()).put('meta', { key, value });
}

export async function deleteMeta(key: string): Promise<void> {
  await (await db()).delete('meta', key);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
    }
  } catch {
    /* not supported */
  }
  return null;
}

const urlCache = new Map<string, string>();

export async function getResourceObjectUrl(path: string): Promise<string | null> {
  const cached = urlCache.get(path);
  if (cached) return cached;
  const file = await getResourceFile(path);
  if (!file) return null;
  const url = URL.createObjectURL(file.blob);
  urlCache.set(path, url);
  return url;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
