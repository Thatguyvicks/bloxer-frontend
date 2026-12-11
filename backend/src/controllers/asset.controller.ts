import path from 'node:path';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import { Types } from 'mongoose';
import type { Request } from 'express';
import multer from 'multer';
import { STOCK_ASSETS } from '@bloxer/shared';
import { Asset } from '../models/Asset.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { buildResourceManifest, ensureDirs, resolvePackFile, uploadsRoot } from '../services/resources.service.js';
import { cloudinaryConfigured, getEnv, publicBaseUrl } from '../config/env.js';
import { getCloudinary } from '../config/cloudinary.js';
import { audit } from '../utils/audit.js';
import { backendRootDir } from '../config/env.js';

const MAX_UPLOAD = 15 * 1024 * 1024;

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp3', '.wav', '.ogg', '.glb', '.gltf'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(ext)) {
      cb(new ApiError(400, `Unsupported file type ${ext}. Allowed: ${allowed.join(', ')}`));
      return;
    }
    cb(null, true);
  },
});

function sniffMime(buffer: Buffer, ext: string): string | null {
  if (ext === '.png' && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if ((ext === '.jpg' || ext === '.jpeg') && buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg';
  if (ext === '.gif' && buffer.subarray(0, 4).toString() === 'GIF8') return 'image/gif';
  if (ext === '.webp' && buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (ext === '.wav' && buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WAVE') return 'audio/wav';
  if (ext === '.ogg' && buffer.subarray(0, 4).toString() === 'OggS') return 'audio/ogg';
  if (ext === '.mp3' && (buffer.subarray(0, 3).toString() === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0))) return 'audio/mpeg';
  if (ext === '.glb' && buffer.subarray(0, 4).toString() === 'glTF') return 'model/gltf-binary';
  if (ext === '.gltf' && buffer[0] === 0x7b) return 'model/gltf+json';
  return null;
}

export const listAssets = asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? '').toLowerCase().trim();
  const category = String(req.query.category ?? '').trim();
  const type = String(req.query.type ?? '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(60, Math.max(1, Number(req.query.pageSize) || 30));

  let stock = STOCK_ASSETS;
  if (q) stock = stock.filter((a) => `${a.name} ${a.description} ${a.tags.join(' ')}`.toLowerCase().includes(q));
  if (category) stock = stock.filter((a) => a.category === category);
  if (type) stock = stock.filter((a) => a.type === type);

  const dbFilter: Record<string, unknown> = { permissions: { $in: ['platform', 'public'] } };
  if (q) dbFilter.name = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  if (category) dbFilter.category = category;
  if (type) dbFilter.assetType = type;
  const uploaded = await Asset.find(dbFilter).sort({ createdAt: -1 }).limit(100).lean();

  const combined = [
    ...stock.map((a) => ({ ...a, source: 'stock' as const, fileSize: a.fileSize ?? 0 })),
    ...uploaded.map((a) => ({
      id: String(a._id),
      name: a.name,
      category: a.category,
      type: a.assetType,
      kind: 'model' as const,
      description: '',
      tags: a.tags,
      url: a.storageUrl,
      thumbnail: a.thumbnail,
      fileSize: a.fileSize,
      source: 'upload' as const,
      permissions: a.permissions,
      essential: a.essential,
    })),
  ];
  const total = combined.length;
  res.json({
    items: combined.slice((page - 1) * pageSize, page * pageSize),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    categories: Array.from(new Set(combined.map((a) => a.category))).sort(),
  });
});

export const getAsset = asyncHandler(async (req, res) => {
  const stock = STOCK_ASSETS.find((a) => a.id === req.params.id);
  if (stock) {
    res.json(stock);
    return;
  }
  const asset = await Asset.findById(req.params.id).lean();
  if (!asset || asset.permissions === 'private') throw ApiError.notFound('Asset not found');
  res.json(asset);
});

function safeFileName(original: string): string {
  const ext = path.extname(original).toLowerCase().slice(0, 6);
  return `${Date.now()}_${crypto.randomBytes(9).toString('hex')}${ext}`;
}

export const uploadAsset = asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) throw ApiError.badRequest('No file uploaded');
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = sniffMime(file.buffer, ext);
  if (!mime) throw ApiError.badRequest('File contents do not match a supported format');
  const assetType = (req.body.assetType as string) || (mime.startsWith('image/') ? 'thumbnail' : mime.startsWith('audio/') ? 'audio' : 'model');
  if (!['model', 'character', 'environment', 'material', 'audio', 'decal', 'thumbnail', 'other'].includes(assetType)) {
    throw ApiError.badRequest('Invalid asset type');
  }
  const name = String(req.body.name || path.basename(file.originalname)).slice(0, 120);
  const isThumbnail = assetType === 'thumbnail' || Boolean(req.body.thumbnail);
  const permissions = isThumbnail ? 'public' : 'private';

  let url: string;
  if (cloudinaryConfigured()) {
    const cloudinary = getCloudinary();
    url = await new Promise<string>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: isThumbnail ? 'bloxer/thumbnails' : 'bloxer/assets',
          resource_type: mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'video' : 'raw',
          timeout: 120_000,
        },
        (err, result) => {
          if (err || !result) reject(err ?? new Error('Cloudinary upload failed'));
          else resolve(result.secure_url);
        },
      );
      stream.end(file.buffer);
    }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'name' in error && error.name === 'TimeoutError') {
        throw ApiError.unavailable('File storage timed out while uploading. Please try again.');
      }
      throw error;
    });
  } else {
    await ensureDirs();
    const filename = safeFileName(file.originalname);
    await fsp.writeFile(path.join(uploadsRoot, filename), file.buffer);
    url = `${publicBaseUrl()}/uploads/${filename}`;
  }

  const asset = await Asset.create({
    name,
    category: String(req.body.category || 'Uploads').slice(0, 60),
    assetType,
    storageUrl: url,
    thumbnail: assetType === 'thumbnail' ? url : '',
    fileSize: file.size,
    permissions,
    ownerId: req.user!._id,
    mimeType: mime,
    tags: [],
    checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
  });
  await audit(req, 'asset.upload', 'Asset', String(asset._id), { size: file.size, type: assetType });
  res.status(201).json({ id: String(asset._id), url, name, mimeType: mime, assetType, size: file.size });
});

/** Upload creator marketplace models outside the public static uploads tree until they pass review. */
export const uploadMarketplaceModel = asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) throw ApiError.badRequest('No GLB model was uploaded');
  if (path.extname(file.originalname).toLowerCase() !== '.glb' || sniffMime(file.buffer, '.glb') !== 'model/gltf-binary') {
    throw ApiError.badRequest('Marketplace accessories must be valid binary GLB models');
  }
  if (file.size > 5 * 1024 * 1024) throw ApiError.badRequest('Marketplace models must be 5 MB or smaller');
  const id = new Types.ObjectId();
  const key = `${id.toString()}.glb`;
  const privateRoot = path.join(backendRootDir, 'storage', 'marketplace-private');
  await fsp.mkdir(privateRoot, { recursive: true });
  await fsp.writeFile(path.join(privateRoot, key), file.buffer, { flag: 'wx', mode: 0o600 });
  const name = String(req.body.name || path.basename(file.originalname, '.glb')).trim().slice(0, 120);
  const url = `${publicBaseUrl()}/api/marketplace/models/${id}`;
  try {
    const asset = await Asset.create({
      _id: id, name, category: 'marketplace', assetType: 'model', storageUrl: url, fileSize: file.size,
      permissions: 'private', ownerId: req.user!._id, privateStorageKey: key, mimeType: 'model/gltf-binary',
      checksum: crypto.createHash('sha256').update(file.buffer).digest('hex'),
    });
    await audit(req, 'marketplace.asset.upload', 'Asset', String(asset._id), { size: file.size });
    res.status(201).json({ id: String(asset._id), url, name, mimeType: asset.mimeType, assetType: asset.assetType, size: file.size });
  } catch (error) {
    await fsp.unlink(path.join(privateRoot, key)).catch(() => undefined);
    throw error;
  }
});

export const getResourceManifest = asyncHandler(async (_req, res) => {
  const manifest = await buildResourceManifest();
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(manifest);
});

export const downloadResource = asyncHandler(async (req: Request, res) => {
  const relative = Array.isArray(req.params[0]) ? req.params[0].join('/') : req.params[0];
  let full: string;
  try {
    full = await resolvePackFile(relative);
  } catch {
    throw ApiError.notFound('Resource not found');
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(full);
});

export const listResourcePacks = asyncHandler(async (_req, res) => {
  const manifest = await buildResourceManifest();
  res.json({ version: manifest.version, packs: manifest.packs, totalSize: manifest.totalSize });
});
