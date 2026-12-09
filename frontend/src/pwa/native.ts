import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';

const ROOT = 'BloxerResources';

function safeName(path: string): string {
  return path.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function nativePath(path: string): string {
  return `${ROOT}/${safeName(path)}`;
}

export function nativeAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export async function ensureNativeDir(): Promise<void> {
  try {
    await Filesystem.mkdir({ path: ROOT, directory: Directory.Data, recursive: true });
  } catch {
    /* exists */
  }
}

export async function readNativeText(path: string): Promise<string | null> {
  try {
    const result = await Filesystem.readFile({ path: nativePath(path), directory: Directory.Data, encoding: Encoding.UTF8 });
    return typeof result.data === 'string' ? result.data : null;
  } catch {
    return null;
  }
}

export async function writeNativeText(path: string, value: string): Promise<void> {
  await Filesystem.writeFile({ path: nativePath(path), data: value, directory: Directory.Data, encoding: Encoding.UTF8, recursive: true });
}

export async function nativeProgress(path: string): Promise<number> {
  const { value } = await Preferences.get({ key: `res.progress.${path}` });
  return value ? Number(value) || 0 : 0;
}

export async function setNativeProgress(path: string, received: number): Promise<void> {
  await Preferences.set({ key: `res.progress.${path}`, value: String(received) });
}

export async function clearNativeProgress(path: string): Promise<void> {
  await Preferences.remove({ key: `res.progress.${path}` });
}

export async function appendNativeChunk(path: string, data: Uint8Array): Promise<void> {
  const base64 = uint8ToBase64(data);
  try {
    await Filesystem.appendFile({
      path: nativePath(path),
      data: base64,
      directory: Directory.Data,
    });
  } catch {
    // File does not exist yet (or append failed on an old WebView): create it.
    await Filesystem.writeFile({
      path: nativePath(path),
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
  }
}

export async function writeNativeFile(path: string, data: Uint8Array): Promise<void> {
  await Filesystem.writeFile({
    path: nativePath(path),
    data: uint8ToBase64(data),
    directory: Directory.Data,
    recursive: true,
  });
}

export async function readNativeBytes(path: string): Promise<Uint8Array | null> {
  try {
    const result = await Filesystem.readFile({ path: nativePath(path), directory: Directory.Data });
    const base64 = typeof result.data === 'string' ? result.data : await blobToBase64(result.data);
    return base64ToUint8(base64);
  } catch {
    return null;
  }
}

export async function nativeFileExists(path: string): Promise<boolean> {
  try {
    await Filesystem.stat({ path: nativePath(path), directory: Directory.Data });
    return true;
  } catch {
    return false;
  }
}

export async function deleteNativeFile(path: string): Promise<void> {
  try {
    await Filesystem.deleteFile({ path: nativePath(path), directory: Directory.Data });
  } catch {
    /* ignore */
  }
}

export async function nativeFileUri(path: string): Promise<string | null> {
  try {
    const { uri } = await Filesystem.getUri({ path: nativePath(path), directory: Directory.Data });
    return Capacitor.convertFileSrc(uri);
  } catch {
    return null;
  }
}

export async function nativeInstalled(path: string, sha256: string): Promise<boolean> {
  const { value } = await Preferences.get({ key: `res.done.${path}` });
  if (value !== sha256) return false;
  const bytes = await readNativeBytes(path);
  if (!bytes) return false;
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const actual = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return actual === sha256;
}

export async function markNativeInstalled(path: string, sha256: string): Promise<void> {
  await Preferences.set({ key: `res.done.${path}`, value: sha256 });
}

export async function clearNativeInstalled(path: string): Promise<void> {
  await Preferences.remove({ key: `res.done.${path}` });
}

export async function removeNativeFile(path: string): Promise<void> {
  await deleteNativeFile(path);
  await clearNativeProgress(path);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
