import type { ResourceManifestEntry } from '@bloxer/shared';
import { API_URL, isNative } from '../lib/session';
import {
  getPartial,
  getProgress,
  getResourceFile,
  getResourceObjectUrl,
  saveProgress,
  saveResourceFile,
  sha256Hex,
} from './storage';
import {
  appendNativeChunk,
  clearNativeInstalled,
  deleteNativeFile,
  markNativeInstalled,
  nativeFileUri,
  nativeInstalled,
  nativeProgress,
  readNativeBytes,
  removeNativeFile,
  setNativeProgress,
} from './native';

export interface DownloadCallbacks {
  onChunk: (bytes: number) => void;
  onFileStart: (entry: ResourceManifestEntry, fromByte: number) => void;
  signal?: AbortSignal;
}

const CHUNK_PERSIST_BYTES = 768 * 1024;

function resourceUrl(entry: ResourceManifestEntry): string {
  return new URL(entry.url ?? `/api/assets/file/${entry.path.split('/').map(encodeURIComponent).join('/')}`, API_URL).toString();
}

export async function isEntryInstalled(entry: ResourceManifestEntry): Promise<boolean> {
  if (isNative()) return nativeInstalled(entry.path, entry.sha256);
  const file = await getResourceFile(entry.path);
  if (!file || file.sha256 !== entry.sha256) return false;
  return (await sha256Hex(await file.blob.arrayBuffer())) === entry.sha256;
}

export async function installedUrl(path: string): Promise<string | null> {
  if (isNative()) return nativeFileUri(path);
  return getResourceObjectUrl(path);
}

async function downloadWeb(entry: ResourceManifestEntry, cb: DownloadCallbacks): Promise<'skipped' | 'downloaded'> {
  const existing = await getResourceFile(entry.path);
  if (existing && existing.sha256 === entry.sha256 && (await sha256Hex(await existing.blob.arrayBuffer())) === entry.sha256) return 'skipped';
  if (existing) {
    const { deleteResourceFiles } = await import('./storage');
    await deleteResourceFiles([entry.path]);
  }

  const progress = await getProgress(entry.path);
  let partial = await getPartial(entry.path);
  let received = progress?.received ?? 0;
  if (!partial || partial.size !== received || progress?.total !== entry.size) {
    received = 0;
    partial = undefined;
  }

  cb.onFileStart(entry, received);
  const headers: Record<string, string> = {};
  if (received > 0) headers.Range = `bytes=${received}-`;
  const response = await fetch(resourceUrl(entry), {
    headers,
    signal: cb.signal,
  });
  if (!response.ok) throw new Error(`Resource download failed (${response.status})`);
  if (received > 0 && response.status === 200) {
    received = 0;
    partial = undefined;
  }
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    cb.onChunk(buffer.byteLength);
    const combined = partial ? new Blob([partial, buffer]) : new Blob([buffer]);
    const bytes = await combined.arrayBuffer();
    const hash = await sha256Hex(bytes);
    if (hash !== entry.sha256) throw new Error(`Integrity check failed for ${entry.path}`);
    await saveResourceFile(entry, new Blob([bytes], { type: entry.mime }));
    return 'downloaded';
  }

  const reader = response.body.getReader();
  const parts: BlobPart[] = partial ? [partial] : [];
  let total = received;
  let sincePersist = 0;
  let pending: BlobPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      pending.push(value as BlobPart);
      sincePersist += value.byteLength;
      total += value.byteLength;
      cb.onChunk(value.byteLength);
      if (sincePersist >= CHUNK_PERSIST_BYTES) {
        parts.push(...pending);
        pending = [];
        const partialBlob = new Blob(parts, { type: entry.mime });
        await saveProgress(
          { path: entry.path, received: total, total: entry.size, mime: entry.mime, pack: entry.pack },
          partialBlob,
        );
        sincePersist = 0;
      }
    }
  }
  parts.push(...pending);
  if (total !== entry.size) {
    const partialBlob = new Blob(parts, { type: entry.mime });
    await saveProgress(
      { path: entry.path, received: total, total: entry.size, mime: entry.mime, pack: entry.pack },
      partialBlob,
    );
    throw new Error(`Incomplete download for ${entry.path}`);
  }
  const blob = new Blob(parts, { type: entry.mime });
  const hash = await sha256Hex(await blob.arrayBuffer());
  if (hash !== entry.sha256) {
    throw new Error(`Integrity check failed for ${entry.path}`);
  }
  await saveResourceFile(entry, blob);
  return 'downloaded';
}

async function downloadNative(entry: ResourceManifestEntry, cb: DownloadCallbacks): Promise<'skipped' | 'downloaded'> {
  if (await nativeInstalled(entry.path, entry.sha256)) return 'skipped';
  let received = await nativeProgress(entry.path);
  if (received >= entry.size || received < 0) {
    await removeNativeFile(entry.path);
    received = 0;
  }
  if (received === 0) await deleteNativeFile(entry.path);
  cb.onFileStart(entry, received);
  const headers: Record<string, string> = {};
  if (received > 0) headers.Range = `bytes=${received}-`;
  const response = await fetch(resourceUrl(entry), { headers, signal: cb.signal });
  if (!response.ok) throw new Error(`Resource download failed (${response.status})`);
  if (received > 0 && response.status === 200) {
    received = 0;
    await removeNativeFile(entry.path);
    await setNativeProgress(entry.path, 0);
  }
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    await appendNativeChunk(entry.path, buffer);
    cb.onChunk(buffer.byteLength);
  } else {
    let sincePersist = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        await appendNativeChunk(entry.path, value);
        received += value.byteLength;
        sincePersist += value.byteLength;
        cb.onChunk(value.byteLength);
        if (sincePersist >= CHUNK_PERSIST_BYTES) {
          await setNativeProgress(entry.path, received);
          sincePersist = 0;
        }
      }
    }
    await setNativeProgress(entry.path, received);
  }
  const bytes = await readNativeBytes(entry.path);
  if (!bytes) throw new Error('Downloaded resource could not be read back');
  const hash = await sha256Hex(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  if (hash !== entry.sha256) {
    await removeNativeFile(entry.path);
    throw new Error(`Integrity check failed for ${entry.path}`);
  }
  await markNativeInstalled(entry.path, entry.sha256);
  return 'downloaded';
}

export async function downloadEntry(entry: ResourceManifestEntry, cb: DownloadCallbacks): Promise<'skipped' | 'downloaded'> {
  return isNative() ? downloadNative(entry, cb) : downloadWeb(entry, cb);
}

export async function removeEntry(entry: ResourceManifestEntry): Promise<void> {
  if (isNative()) {
    await clearNativeInstalled(entry.path);
    await removeNativeFile(entry.path);
    return;
  }
  const { deleteResourceFiles } = await import('./storage');
  await deleteResourceFiles([entry.path]);
}
