import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { backendRootDir } from '../config/env.js';
import type { ResourceManifest, ResourceManifestEntry } from '@bloxer/shared';

export const assetsRoot = path.join(backendRootDir, 'assets');
export const uploadsRoot = path.join(backendRootDir, 'storage', 'uploads');
export const packsRoot = path.join(assetsRoot, 'packs');

const MIME: Record<string, string> = {
  '.json': 'application/json',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.txt': 'text/plain',
  '.webp': 'image/webp',
};

let cachedManifest: ResourceManifest | null = null;
let cachedAt = 0;

async function walk(dir: string, base = ''): Promise<Array<{ rel: string; size: number }>> {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const result: Array<{ rel: string; size: number }> = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...(await walk(full, rel)));
    else {
      const stat = await fsp.stat(full);
      result.push({ rel, size: stat.size });
    }
  }
  return result;
}

async function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function buildResourceManifest(force = false): Promise<ResourceManifest> {
  const now = Date.now();
  if (!force && cachedManifest && now - cachedAt < 30_000) return cachedManifest;
  if (!fs.existsSync(packsRoot)) {
    cachedManifest = { version: '0.0.0', generatedAt: new Date().toISOString(), totalSize: 0, packs: [], files: [] };
    cachedAt = now;
    return cachedManifest;
  }
  const files: ResourceManifestEntry[] = [];
  const packs: ResourceManifest['packs'] = [];
  const packDirs = await fsp.readdir(packsRoot, { withFileTypes: true });
  for (const packDir of packDirs.filter((d) => d.isDirectory())) {
    const packPath = path.join(packsRoot, packDir.name);
    const packMetaPath = path.join(packPath, 'pack.json');
    let meta: { name?: string; description?: string; essential?: boolean; version?: string; source?: string; license?: string; dependencies?: Record<string, string[]> } = {};
    if (fs.existsSync(packMetaPath)) {
      try {
        meta = JSON.parse(await fsp.readFile(packMetaPath, 'utf8'));
      } catch {
        meta = {};
      }
    }
    const entries = await walk(packPath);
    let packSize = 0;
    for (const entry of entries) {
      if (entry.rel === 'pack.json') continue;
      const full = path.join(packPath, entry.rel);
      const sha256 = await sha256File(full);
      const mime = MIME[path.extname(entry.rel).toLowerCase()] ?? 'application/octet-stream';
      const filePath = `${packDir.name}/${entry.rel}`;
      const category = entry.rel.startsWith('models/') ? 'models'
        : entry.rel.startsWith('textures/') ? 'textures'
          : entry.rel.startsWith('audio/') ? 'audio'
            : entry.rel.startsWith('config/') ? 'runtime' : 'other';
      files.push({
        id: filePath,
        path: filePath,
        name: path.basename(entry.rel, path.extname(entry.rel)).replace(/[-_]+/g, ' '),
        category,
        url: `/api/assets/file/${filePath.split('/').map(encodeURIComponent).join('/')}`,
        size: entry.size,
        sha256,
        mime,
        pack: packDir.name,
        optional: !meta.essential,
        version: meta.version ?? '1',
        source: meta.source ?? 'Bloxer',
        license: meta.license ?? 'Bloxer stock resource license',
        dependencies: meta.dependencies?.[entry.rel] ?? [],
      });
      packSize += entry.size;
    }
    packs.push({
      id: packDir.name,
      name: meta.name ?? packDir.name,
      description: meta.description ?? '',
      size: packSize,
      essential: Boolean(meta.essential),
    });
  }
  const hash = crypto
    .createHash('sha256')
    .update(files.map((f) => `${f.path}:${f.size}:${f.sha256.slice(0, 12)}`).sort().join('|'))
    .digest('hex')
    .slice(0, 12);
  cachedManifest = {
    version: hash,
    generatedAt: new Date().toISOString(),
    totalSize: files.reduce((a, f) => a + f.size, 0),
    packs,
    files,
  };
  cachedAt = now;
  return cachedManifest;
}

export async function resolvePackFile(relative: string): Promise<string> {
  const normalized = relative.replace(/\\/g, '/');
  if (normalized.includes('..') || normalized.startsWith('/')) throw new Error('Invalid resource path');
  const full = path.resolve(packsRoot, normalized);
  if (!full.startsWith(path.resolve(packsRoot) + path.sep)) throw new Error('Invalid resource path');
  await fsp.access(full, fs.constants.R_OK);
  return full;
}

export async function ensureDirs(): Promise<void> {
  await fsp.mkdir(uploadsRoot, { recursive: true });
}
