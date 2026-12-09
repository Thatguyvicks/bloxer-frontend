import { KENNEY_ASSETS } from './kenneyAssets.js';
import type { SceneData, SceneObject } from './types.js';

const byId = new Map(KENNEY_ASSETS.map((asset) => [asset.id, asset]));

function chooseAsset(object: SceneObject) {
  const text = `${object.name} ${object.tag ?? ''}`.toLowerCase();
  if (object.assetId && byId.has(object.assetId)) return byId.get(object.assetId)!;
  let category = 'Props';
  if (object.kind === 'npc' || /character|player|enemy|zombie|npc/.test(text)) category = 'Characters';
  else if (/tree|forest|bush|plant|grass|rock|flower|nature/.test(text)) category = 'Nature';
  else if (/car|vehicle|race|truck|kart/.test(text)) category = 'Vehicles';
  else if (/chair|table|bed|furniture/.test(text)) category = 'Furniture';
  else if (/floor|ground|baseplate|platform|wall|house|building|door|checkpoint|spawn|bridge/.test(text)) category = 'Architecture';
  const pool = KENNEY_ASSETS.filter((asset) => asset.category === category);
  const ranked = pool.map((asset) => {
    const label = `${asset.name} ${asset.tags.join(' ')}`.toLowerCase();
    let score = 0;
    for (const word of text.split(/[^a-z0-9]+/).filter((part) => part.length > 2)) if (label.includes(word)) score += 3;
    if (/floor|ground|baseplate|platform/.test(text) && /floor|bridge|platform/.test(label)) score += 10;
    if (object.kind === 'collectible' && /crystal|rock/i.test(label)) score += 10;
    if ((object.kind === 'spawn' || object.kind === 'checkpoint') && /sign|banner|flag/i.test(label)) score += 10;
    return { asset, score };
  }).sort((a, b) => b.score - a.score || a.asset.id.localeCompare(b.asset.id));
  return ranked[0]?.asset ?? KENNEY_ASSETS[0]!;
}

/** Converts legacy 2D/primitive scenes into editable 3D scenes backed by real Kenney models. */
export function normalizeKenneyScene(input: SceneData): SceneData {
  const legacy2d = input.world.gameMode === '2d';
  const objects = input.objects.map((object) => {
    const asset = chooseAsset(object);
    const { sprite: _sprite, body2d: _body2d, animation2d: _animation2d, spriteSheet2d: _spriteSheet2d, motion2d: _motion2d, ...clean } = object;
    const isSpecial = ['spawn', 'collectible', 'checkpoint', 'npc', 'light', 'water', 'terrain'].includes(object.kind);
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
  return { ...scene, objects, spawn, world: { ...world, gameMode: '3d' } };
}
