import { KENNEY_ASSETS, type KenneyAsset } from './kenneyAssets.js';
import type { SceneData, SceneObject } from './types.js';

const byId = new Map(KENNEY_ASSETS.map((asset) => [asset.id, asset]));

type AssetSubject = Pick<SceneObject, 'assetId' | 'kind' | 'name' | 'tag'>;

function chooseAsset(object: AssetSubject): KenneyAsset {
  const text = `${object.name} ${object.tag ?? ''}`.toLowerCase();
  if (object.assetId && byId.has(object.assetId)) return byId.get(object.assetId)!;
  let category = 'Props';
  if (object.kind === 'npc' || /character|player|enemy|zombie|npc/.test(text)) category = 'Characters';
  else if (/tree|forest|bush|plant|grass|rock|flower|nature|water|river|lake|ocean/.test(text)) category = 'Nature';
  else if (/lamp|lantern|light|candle|torch/.test(text)) category = 'Furniture';
  else if (/car|vehicle|race|truck|kart/.test(text)) category = 'Vehicles';
  else if (/chair|table|bed|furniture/.test(text)) category = 'Furniture';
  else if (/floor|ground|baseplate|platform|wall|house|building|door|checkpoint|spawn|bridge/.test(text)) category = 'Architecture';
  const pool = KENNEY_ASSETS.filter((asset) => asset.category === category);
  const ranked = pool.map((asset) => {
    const label = `${asset.name} ${asset.tags.join(' ')}`.toLowerCase();
    let score = 0;
    for (const word of text.split(/[^a-z0-9]+/).filter((part) => part.length > 2)) if (label.includes(word)) score += 3;
    if (/floor|ground|baseplate|platform/.test(text) && /floor|bridge|platform/.test(label)) score += 10;
    if (/water|river|lake|ocean/.test(text) && /water|river/.test(label)) score += 12;
    if (/light|lamp|lantern|torch/.test(text) && /lamp|lantern|torch/.test(label)) score += 12;
    if (object.kind === 'collectible' && /crystal|rock/i.test(label)) score += 10;
    if ((object.kind === 'spawn' || object.kind === 'checkpoint') && /sign|banner|flag/i.test(label)) score += 10;
    return { asset, score };
  }).sort((a, b) => b.score - a.score || a.asset.id.localeCompare(b.asset.id));
  return ranked[0]?.asset ?? KENNEY_ASSETS[0]!;
}

/**
 * Resolves the real Kenney model for an object, even when a saved scene still
 * contains primitives or an asset id from an older catalog. Both the Studio
 * viewport and the published game use this so every object renders as a real
 * Kenney asset instead of a procedural placeholder.
 */
export function resolveKenneyAsset(object: AssetSubject): KenneyAsset {
  return chooseAsset(object);
}

/**
 * World-space size of an object's rendered geometry.
 *
 * A Kenney GLB is drawn at its native dimensions multiplied by the object's
 * scale (characters are additionally normalised to a 1.7m height by
 * `KenneyModel`). Collision code must use the same numbers the renderer uses,
 * otherwise the ground people see and the ground they can stand on diverge.
 */
export function sceneObjectSize(
  object: Pick<SceneObject, 'assetId' | 'kind' | 'name' | 'tag' | 'scale'>,
): { x: number; y: number; z: number } {
  const asset = chooseAsset(object);
  if (asset.type === 'character') return { x: 0.55, y: 1.7, z: 0.45 };
  const dimensions = asset.dimensions;
  if (!dimensions) {
    return {
      x: Math.max(0.02, Math.abs(object.scale.x)),
      y: Math.max(0.02, Math.abs(object.scale.y)),
      z: Math.max(0.02, Math.abs(object.scale.z)),
    };
  }
  return {
    x: Math.max(0.02, Math.abs(dimensions.x * object.scale.x)),
    y: Math.max(0.02, Math.abs(dimensions.y * object.scale.y)),
    z: Math.max(0.02, Math.abs(dimensions.z * object.scale.z)),
  };
}

/** Half-extents including a Y-axis rotation (90° turns swap X/Z). */
export function sceneObjectHalfExtents(
  object: Pick<SceneObject, 'assetId' | 'kind' | 'name' | 'tag' | 'scale' | 'rotation'>,
): { x: number; y: number; z: number } {
  const size = sceneObjectSize(object);
  const quarter = Math.round((object.rotation?.y ?? 0) / (Math.PI / 2));
  const swapped = Math.abs(quarter) % 2 === 1;
  return {
    x: (swapped ? size.z : size.x) / 2,
    y: size.y / 2,
    z: (swapped ? size.x : size.z) / 2,
  };
}

/**
 * Drops null object properties. MongoDB stores `undefined` as `null`, so a scene
 * that was valid before saving can fail runtime validation once it is read back.
 */
function stripNulls<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripNulls(item)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== null)
        .map(([key, item]) => [key, stripNulls(item)]),
    ) as T;
  }
  return value;
}

/** Converts legacy 2D/primitive scenes into editable 3D scenes backed by real Kenney models. */
export function normalizeKenneyScene(input: SceneData): SceneData {
  const legacy2d = input.world.gameMode === '2d';
  const objects = input.objects.map((object) => {
    const asset = chooseAsset(object);
    const { sprite: _sprite, body2d: _body2d, animation2d: _animation2d, spriteSheet2d: _spriteSheet2d, motion2d: _motion2d, ...clean } = object;
    const isSpecial = ['spawn', 'collectible', 'checkpoint', 'npc', 'light', 'water', 'terrain', 'door'].includes(object.kind);
    const position = legacy2d
      ? { x: object.position.x, y: 0, z: object.position.y }
      : object.position;
    const rotation = legacy2d
      ? { x: 0, y: object.rotation.z, z: 0 }
      : object.rotation;
    const fit = asset.dimensions ? Math.max(asset.dimensions.x, asset.dimensions.y, asset.dimensions.z) : 1;
    const target = asset.type === 'character' ? 1.7 : object.kind === 'collectible' ? .65 : /floor|ground|baseplate|platform/.test(`${object.name} ${object.tag ?? ''}`.toLowerCase()) ? 8 : 2;
    const scaleFactor = fit > 0 ? target / fit : 1;
    return {
      ...clean,
      kind: isSpecial ? object.kind : 'model',
      assetId: asset.id,
      position,
      rotation,
      scale: legacy2d || !object.assetId || !byId.has(object.assetId)
        ? { x: scaleFactor, y: scaleFactor, z: scaleFactor }
        : object.scale,
      color: '#ffffff',
      ...(object.kind === 'collectible' ? { collidable: false, physics: 'none' as const, tag: object.tag || 'coin' } : {}),
    };
  });
  const { tilemaps: _tilemaps, ...scene } = input;
  const spawn = legacy2d
    ? { ...input.spawn, position: { x: input.spawn.position.x, y: 0, z: input.spawn.position.y } }
    : input.spawn;
  const { gameplayMode2d: _gameplayMode2d, sceneWidth2d: _sceneWidth2d, sceneHeight2d: _sceneHeight2d, pixelGrid2d: _pixelGrid2d, ...world } = input.world;
  return stripNulls({ ...scene, objects, spawn, world: { ...world, gameMode: '3d' } });
}
