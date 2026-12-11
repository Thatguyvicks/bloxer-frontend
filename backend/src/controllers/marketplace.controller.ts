import { Asset } from '../models/Asset.js';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { backendRootDir } from '../config/env.js';
import { MarketplaceListing } from '../models/Economy.js';
import { purchaseMarketplaceItem } from '../services/wallet.service.js';
import { ApiError, asyncHandler } from '../utils/http.js';
import { audit } from '../utils/audit.js';

export const listCatalog = asyncHandler(async (req, res) => {
  const listings = await MarketplaceListing.find({ status: 'active' }).sort({ sales: -1, createdAt: -1 }).limit(100)
    .populate('assetId', 'storageUrl thumbnail').populate('creatorId', 'username displayName').lean();
  res.json({ items: listings.map((item) => ({ id: String(item._id), title: item.title, description: item.description, slot: item.slot,
    priceBlox: item.priceBlox, sales: item.sales, owned: req.user?.ownedCosmetics.some((id) => String(id) === String(item._id)) ?? false,
    asset: item.assetId, creator: item.creatorId, createdAt: item.createdAt })) });
});

export const listMine = asyncHandler(async (req, res) => {
  const items = await MarketplaceListing.find({ creatorId: req.user!._id }).sort({ createdAt: -1 }).populate('assetId', 'storageUrl thumbnail').lean();
  res.json({ items });
});

export const createListing = asyncHandler(async (req, res) => {
  if (req.body.rightsConfirmed !== true) throw ApiError.badRequest('Confirm that you have rights to sell this model');
  const asset = await Asset.findOne({ _id: req.body.assetId, ownerId: req.user!._id, assetType: 'model', mimeType: 'model/gltf-binary' }).select('+privateStorageKey');
  if (!asset || !asset.privateStorageKey) throw ApiError.badRequest('Choose a private GLB model uploaded for the marketplace');
  if (asset.fileSize > 5 * 1024 * 1024) throw ApiError.badRequest('Marketplace models must be 5 MB or smaller');
  const listing = await MarketplaceListing.create({ creatorId: req.user!._id, assetId: asset._id, title: req.body.title,
    description: req.body.description ?? '', slot: req.body.slot, priceBlox: req.body.priceBlox, status: 'pending' });
  await audit(req, 'marketplace.listing.create', 'MarketplaceListing', String(listing._id));
  res.status(201).json({ listing });
});

export const serveApprovedModel = asyncHandler(async (req, res) => {
  const listing = await MarketplaceListing.findOne({ assetId: req.params.assetId, status: 'active' }).select('_id');
  if (!listing) throw ApiError.notFound('Marketplace model not found');
  const asset = await Asset.findById(req.params.assetId).select('+privateStorageKey').lean();
  if (!asset?.privateStorageKey || asset.mimeType !== 'model/gltf-binary') throw ApiError.notFound('Marketplace model not found');
  const safeKey = path.basename(asset.privateStorageKey);
  res.setHeader('Content-Type', 'model/gltf-binary');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=300');
  createReadStream(path.join(backendRootDir, 'storage', 'marketplace-private', safeKey)).on('error', () => {
    if (!res.headersSent) res.status(404).end();
  }).pipe(res);
});

export const serveReviewModel = asyncHandler(async (req, res) => {
  const listing = await MarketplaceListing.findOne({ _id: req.params.id, status: 'pending' }).select('assetId');
  if (!listing) throw ApiError.notFound('Pending marketplace listing not found');
  const asset = await Asset.findById(listing.assetId).select('+privateStorageKey');
  if (!asset || String(asset.ownerId) !== String(req.user!._id) && !['moderator', 'administrator'].includes(req.user!.role)) {
    throw ApiError.forbidden('You cannot review this model');
  }
  if (!asset.privateStorageKey) throw ApiError.notFound('Private model file not found');
  res.setHeader('Content-Type', 'model/gltf-binary');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  createReadStream(path.join(backendRootDir, 'storage', 'marketplace-private', path.basename(asset.privateStorageKey))).on('error', () => {
    if (!res.headersSent) res.status(404).end();
  }).pipe(res);
});

export const buy = asyncHandler(async (req, res) => {
  res.json(await purchaseMarketplaceItem({ userId: String(req.user!._id), listingId: req.params.id }));
});

export const listPending = asyncHandler(async (_req, res) => {
  const items = await MarketplaceListing.find({ status: 'pending' }).sort({ createdAt: 1 })
    .populate('creatorId', 'username').populate('assetId', 'name storageUrl thumbnail fileSize').lean();
  res.json({ items });
});

export const review = asyncHandler(async (req, res) => {
  const { status, reviewNote } = req.body as { status: 'active' | 'rejected'; reviewNote?: string };
  const listing = await MarketplaceListing.findOne({ _id: req.params.id, status: 'pending' });
  if (!listing) throw ApiError.notFound('Pending marketplace listing not found');
  listing.status = status;
  listing.reviewNote = reviewNote;
  listing.reviewedBy = req.user!._id;
  listing.reviewedAt = new Date();
  await listing.save();
  if (status === 'active') await Asset.updateOne({ _id: listing.assetId, ownerId: listing.creatorId }, { $set: { permissions: 'public' } });
  await audit(req, `marketplace.listing.${status}`, 'MarketplaceListing', String(listing._id), { reviewNote });
  res.json({ listing });
});
