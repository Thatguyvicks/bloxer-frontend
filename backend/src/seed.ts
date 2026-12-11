/**
 * Seeds clearly-labelled demo content. This is optional and never required for
 * core functionality. Demo accounts cannot sign in (no Google identity attached).
 */
import { connectDb } from './config/db.js';
import { getEnv } from './config/env.js';
import { disconnectDb } from './config/db.js';
import { User } from './models/User.js';
import { Game, Category } from './models/Game.js';
import { GameProject } from './models/Project.js';
import { PlatformSettings } from './models/Social.js';
import { CATEGORIES, DEFAULT_WALLET_PACKAGES, DEFAULT_WORLD, KENNEY_ASSETS, normalizeKenneyScene, type SceneData, type SceneObject } from '@bloxer/shared';

function thumb(title: string, c1: string, c2: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><circle cx="500" cy="90" r="120" fill="white" opacity="0.12"/><circle cx="120" cy="300" r="90" fill="white" opacity="0.08"/><text x="32" y="310" fill="white" font-family="sans-serif" font-size="36" font-weight="700">${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

const KENNEY_BY_ID = new Map(KENNEY_ASSETS.map((asset) => [asset.id, asset]));

function kenneyAsset(id: string) {
  const asset = KENNEY_BY_ID.get(id);
  if (!asset) throw new Error(`Seed references an unknown Kenney asset: ${id}`);
  return asset;
}

function fitScale(assetId: string, targetLongestSide: number) {
  const dimensions = kenneyAsset(assetId).dimensions;
  const longest = dimensions ? Math.max(dimensions.x, dimensions.y, dimensions.z) : 1;
  const scale = longest > 0 ? targetLongestSide / longest : 1;
  return { x: scale, y: scale, z: scale };
}

function kenneyObject(
  id: string,
  name: string,
  assetId: string,
  x: number,
  y: number,
  z: number,
  scale: number | { x: number; y: number; z: number },
  extra: Partial<SceneObject> = {},
): SceneObject {
  const asset = kenneyAsset(assetId);
  const character = asset.type === 'character';
  return {
    id,
    name,
    kind: character ? 'npc' : 'model',
    assetId,
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0 },
    scale: typeof scale === 'number' ? fitScale(assetId, scale) : scale,
    color: '#ffffff',
    material: 'plastic',
    transparency: 0,
    visible: true,
    physics: character ? 'none' : 'static',
    collidable: !character,
    ...extra,
  };
}

function groundTiles(prefix: string, assetId: string, tiles: number, tileSize: number, y = -0.02) {
  const objects: SceneObject[] = [];
  const offset = ((tiles - 1) / 2) * tileSize;
  for (let x = 0; x < tiles; x += 1) {
    for (let z = 0; z < tiles; z += 1) {
      objects.push(kenneyObject(
        `${prefix}-${x}-${z}`,
        'Ground',
        assetId,
        x * tileSize - offset,
        y,
        z * tileSize - offset,
        { x: tileSize, y: 0.04, z: tileSize },
        { tag: 'ground', collidable: true, physics: 'static' },
      ));
    }
  }
  return objects;
}

const KENNEY_IDS = new Set(KENNEY_ASSETS.map((asset) => asset.id));

function validateDemoScene(scene: SceneData, slug: string) {
  if (scene.world.gameMode !== '3d') throw new Error(`${slug}: demo scenes must be 3D`);
  if (!scene.objects.some((object) => object.kind === 'spawn' || object.tag === 'spawn')) throw new Error(`${slug}: demo scene needs a spawn`);
  for (const object of scene.objects) {
    if (object.visible && (!object.assetId || !KENNEY_IDS.has(object.assetId))) {
      throw new Error(`${slug}: object "${object.name}" is not backed by a bundled Kenney model`);
    }
  }
}

function demoScene(objects: SceneObject[], spawn: { x: number; y: number; z: number }, world: Partial<SceneData['world']>, rules: SceneData['rules'] = []): SceneData {
  return normalizeKenneyScene({
    version: 1,
    objects,
    spawn: { position: spawn, rotationY: 0 },
    world: { ...DEFAULT_WORLD, gameMode: '3d', ...world },
    rules,
    scripts: [],
  });
}

function skylineObbyScene(): SceneData {
  const objects: SceneObject[] = [
    kenneyObject('spawn', 'Spawn Totem', 'kenney:kenney-nature-kit:sign', 0, 0.6, 9, 3.2, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }),
  ];
  const platformAssets = [
    'kenney:kenney-space-kit:platform-large',
    'kenney:kenney-nature-kit:platform-stone',
    'kenney:kenney-space-kit:platform-center',
  ];
  let lastPlatform = { x: 0, y: 1, z: 7 };
  for (let index = 0; index < 9; index += 1) {
    const x = Math.sin(index * 0.9) * 9;
    const z = 6 - index * 4.8;
    const y = 0.9 + index * 1.25;
    lastPlatform = { x, y, z };
    objects.push(kenneyObject(`platform-${index}`, `Sky Platform ${index + 1}`, platformAssets[index % platformAssets.length]!, x, y, z, { x: 5.4, y: 0.35, z: 5.4 }, { tag: 'ground', collidable: true }));
    objects.push(kenneyObject(`crystal-${index}`, 'Sky Crystal', 'kenney:kenney-space-kit:rock-crystals', x, y + 1.15, z, 1.1, { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 10 }));
  }
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2;
    objects.push(kenneyObject(`cloud-tree-${index}`, 'Sky Pine', 'kenney:kenney-nature-kit:tree-pinedefaulta', Math.cos(angle) * 24, -2.5, Math.sin(angle) * 24 - 10, 5, { collidable: false }));
  }
  objects.push(kenneyObject('finish', 'Sky Beacon', 'kenney:kenney-fantasy-town-kit-2-0:banner-red', lastPlatform.x, lastPlatform.y + 2.2, lastPlatform.z, 3, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'finish', finish: true }));
  return demoScene(objects, { x: 0, y: 1.6, z: 9 }, {
    skyColor: '#17213d', fogColor: '#1b2748', fogNear: 30, fogFar: 160, gravity: 26, jumpVelocity: 11, roundSeconds: 240, maxPlayers: 16,
    gameplay: { genre: 'obby', objective: { kind: 'finish', label: 'Reach the sky beacon', target: 1, timeLimit: 240 }, startHealth: 100 },
  }, [
    { id: 'r-crystal', name: 'Crystal score', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 10 }, { type: 'play_sound', value: 'coin' }] },
    { id: 'r-finish', name: 'Reach the beacon', enabled: true, trigger: { type: 'checkpoint', objectId: 'finish' }, actions: [{ type: 'show_message', value: 'You reached the sky beacon!' }, { type: 'give_coins', value: 25 }] },
  ]);
}

function cityScene(): SceneData {
  const objects: SceneObject[] = groundTiles('road', 'kenney:kenney-fantasy-town-kit-2-0:road', 7, 12);
  objects.push(kenneyObject('spawn', 'City Spawn', 'kenney:kenney-nature-kit:sign', 0, 0.6, 10, 3, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }));
  const buildings = [
    ['building-a', -26, -18, 'kenney:kenney-space-kit:hangar-largea', { x: 10, y: 8, z: 14 }],
    ['building-b', 27, -25, 'kenney:kenney-space-kit:structure-detailed', { x: 10, y: 12, z: 10 }],
    ['building-c', -32, 20, 'kenney:kenney-space-kit:structure', { x: 11, y: 14, z: 11 }],
    ['building-d', 32, 18, 'kenney:kenney-space-kit:hangar-largeb', { x: 12, y: 9, z: 16 }],
  ] as const;
  for (const [id, x, z, assetId, scale] of buildings) {
    objects.push(kenneyObject(id, 'City Building', assetId, x, scale.y / 2 - 0.1, z, scale, { collidable: false }));
  }
  const cars = [
    ['car-race', -7, 2, 'kenney:kenney-car-kit:race', 0],
    ['car-sedan', 7, 2, 'kenney:kenney-car-kit:sedan-sports', Math.PI],
    ['car-suv', -7, -8, 'kenney:kenney-car-kit:suv-luxury', 0],
    ['car-taxi', 7, -8, 'kenney:kenney-car-kit:taxi', Math.PI],
  ] as const;
  for (const [id, x, z, assetId, rotationY] of cars) {
    objects.push(kenneyObject(id, 'Street Car', assetId, x, 0.6, z, 4.2, { collidable: false, rotation: { x: 0, y: rotationY, z: 0 } }));
  }
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    objects.push(kenneyObject(`lamp-${index}`, 'Neon Lamp', 'kenney:kenney-furniture-kit:lamproundfloor', Math.cos(angle) * 18, 0.1, Math.sin(angle) * 18, 4.5, { kind: 'light', physics: 'none', collidable: false, intensity: 8 }));
    objects.push(kenneyObject(`tree-${index}`, 'City Tree', 'kenney:kenney-fantasy-town-kit-2-0:tree', Math.cos(angle) * 34, 0.1, Math.sin(angle) * 34, 6, { collidable: false }));
  }
  objects.push(kenneyObject('fountain', 'Central Fountain', 'kenney:kenney-fantasy-town-kit-2-0:fountain-round', 0, 0.2, -12, 5, { collidable: false }));
  objects.push(kenneyObject('npc-worker', 'City Vendor', 'kenney:kenney-mini-characters:character-worker', 5, 0.1, -5, 1.8, { kind: 'npc', tag: 'npc', physics: 'none', collidable: false }));
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    objects.push(kenneyObject(`city-crystal-${index}`, 'City Crystal', 'kenney:kenney-space-kit:rock-crystals', Math.cos(angle) * 9, 0.8, -12 + Math.sin(angle) * 9, 1.2, { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 15 }));
  }
  objects.push(kenneyObject('checkpoint-city', 'City Checkpoint', 'kenney:kenney-fantasy-town-kit-2-0:banner-green', -14, 1.8, 12, 3, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint' }));
  return demoScene(objects, { x: 0, y: 1.5, z: 10 }, {
    skyColor: '#11162b', fogColor: '#1a2140', fogNear: 45, fogFar: 190, sunPosition: { x: 20, y: 30, z: -20 }, ambientLight: 0.9, maxPlayers: 24, roundSeconds: 0,
    gameplay: { genre: 'adventure', objective: { kind: 'collect', label: 'Gather the city crystals', target: 6 }, startHealth: 100 },
  }, [
    { id: 'r-checkpoint', name: 'Visit the city banner', enabled: true, trigger: { type: 'checkpoint', objectId: 'checkpoint-city' }, actions: [{ type: 'show_message', value: 'Welcome to Neon Drift City!' }] },
  ]);
}

function cafeScene(): SceneData {
  const objects: SceneObject[] = groundTiles('cafe-floor', 'kenney:kenney-furniture-kit:floorfull', 7, 2.4, 0);
  const wallAsset = 'kenney:kenney-furniture-kit:wall';
  for (let index = 0; index < 7; index += 1) {
    const offset = (index - 3) * 2.4;
    objects.push(kenneyObject(`wall-back-${index}`, 'Cafe Wall', index === 3 ? 'kenney:kenney-furniture-kit:walldoorway' : wallAsset, offset, 1.3, -7.2, { x: 2.4, y: 2.1, z: 2.4 }));
    objects.push(kenneyObject(`wall-left-${index}`, 'Cafe Wall', wallAsset, -7.2, 1.3, offset, { x: 2.4, y: 2.1, z: 2.4 }, { rotation: { x: 0, y: Math.PI / 2, z: 0 } }));
    objects.push(kenneyObject(`wall-right-${index}`, 'Cafe Wall', wallAsset, 7.2, 1.3, offset, { x: 2.4, y: 2.1, z: 2.4 }, { rotation: { x: 0, y: -Math.PI / 2, z: 0 } }));
  }
  objects.push(kenneyObject('spawn', 'Cafe Spawn', 'kenney:kenney-nature-kit:sign', 0, 0.5, 6, 2.6, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }));
  for (let index = 0; index < 4; index += 1) {
    const x = -4.5 + index * 3;
    objects.push(kenneyObject(`table-${index}`, 'Cafe Table', 'kenney:kenney-furniture-kit:table', x, 0.1, -1.5, 2.6));
    objects.push(kenneyObject(`chair-a-${index}`, 'Cafe Chair', 'kenney:kenney-furniture-kit:chair', x, 0.1, -2.8, 1.4, { rotation: { x: 0, y: Math.PI, z: 0 } }));
    objects.push(kenneyObject(`chair-b-${index}`, 'Cafe Chair', 'kenney:kenney-furniture-kit:chair', x, 0.1, -0.2, 1.4));
  }
  objects.push(kenneyObject('counter', 'Cafe Counter', 'kenney:kenney-furniture-kit:kitchenbar', -3.5, 0.1, -5.4, { x: 5.5, y: 3.6, z: 3.4 }, { interact: { type: 'shop', label: 'Serve a customer (5 Blox)', cost: 5 } }));
  objects.push(kenneyObject('fridge', 'Cafe Fridge', 'kenney:kenney-furniture-kit:kitchenfridge', 4.8, 0.1, -5.7, { x: 3.2, y: 3.2, z: 3.2 }, { interact: { type: 'resource', label: 'Restock supplies', resource: 'supplies', amount: 1, cooldown: 3 } }));
  objects.push(kenneyObject('coffee', 'Coffee Machine', 'kenney:kenney-furniture-kit:kitchencoffeemachine', 0.8, 1.2, -5.4, 1.6, { collidable: false, interact: { type: 'button', label: 'Brew a coffee', cooldown: 2 } }));
  objects.push(kenneyObject('plant-a', 'Cafe Plant', 'kenney:kenney-furniture-kit:plantsmall1', -6, 0.1, 5, 2.2, { collidable: false }));
  objects.push(kenneyObject('plant-b', 'Cafe Plant', 'kenney:kenney-furniture-kit:plantsmall2', 6, 0.1, 5, 2.2, { collidable: false }));
  objects.push(kenneyObject('lamp-a', 'Cafe Lamp', 'kenney:kenney-furniture-kit:lamproundfloor', -5.8, 0.1, -4.8, 4, { kind: 'light', physics: 'none', collidable: false, intensity: 8 }));
  objects.push(kenneyObject('lamp-b', 'Cafe Lamp', 'kenney:kenney-furniture-kit:lamproundfloor', 5.8, 0.1, -4.8, 4, { kind: 'light', physics: 'none', collidable: false, intensity: 8 }));
  objects.push(kenneyObject('vendor', 'Cafe Vendor', 'kenney:kenney-mini-characters:character-worker', 0, 0.1, -4.6, 1.8, { kind: 'npc', tag: 'npc', physics: 'none', collidable: false }));
  objects.push(kenneyObject('checkpoint-cafe', 'Cafe Banner', 'kenney:kenney-fantasy-town-kit-2-0:banner-green', 0, 1.8, 7, 2.4, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint' }));
  return demoScene(objects, { x: 0, y: 1.4, z: 6 }, {
    skyColor: '#241a2b', fogColor: '#2c2033', fogNear: 18, fogFar: 70, ambientLight: 1.1, maxPlayers: 12, roundSeconds: 0,
    gameplay: { genre: 'simulator', objective: { kind: 'tasks', label: 'Run the cafe: serve, restock and brew', target: 5 }, startHealth: 100 },
  }, [
    { id: 'r-cafe', name: 'Meet the vendor', enabled: true, trigger: { type: 'enter_area', objectId: 'vendor' }, actions: [{ type: 'show_message', value: 'Welcome to Cozy Corner Cafe!' }] },
  ]);
}

function wildwoodScene(): SceneData {
  const objects: SceneObject[] = groundTiles('forest-ground', 'kenney:kenney-nature-kit:ground-grass', 7, 12, -0.03);
  objects.push(kenneyObject('spawn', 'Trail Sign', 'kenney:kenney-nature-kit:sign', 0, 0.5, 12, 2.8, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }));
  const treeAssets = [
    'kenney:kenney-nature-kit:tree-pinedefaulta',
    'kenney:kenney-nature-kit:tree-default',
    'kenney:kenney-nature-kit:tree-oak',
    'kenney:kenney-nature-kit:tree-detailed',
  ];
  for (let index = 0; index < 22; index += 1) {
    const angle = (index / 22) * Math.PI * 2;
    const radius = 16 + (index % 4) * 5;
    objects.push(kenneyObject(`tree-${index}`, 'Wildwood Tree', treeAssets[index % treeAssets.length]!, Math.cos(angle) * radius, 0, Math.sin(angle) * radius, 3.2 + (index % 3) * 0.6, { collidable: false }));
  }
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2 + 0.3;
    objects.push(kenneyObject(`rock-${index}`, 'Forest Rock', index % 2 ? 'kenney:kenney-nature-kit:rock-largea' : 'kenney:kenney-nature-kit:rock-smallb', Math.cos(angle) * 10, 0, Math.sin(angle) * 10, 2.4 + (index % 3) * 0.5, { collidable: false }));
  }
  objects.push(kenneyObject('bridge', 'Wooden Bridge', 'kenney:kenney-nature-kit:bridge-center-wood', 0, 0.2, -4, { x: 7, y: 1.2, z: 7 }, { tag: 'ground' }));
  objects.push(kenneyObject('campfire', 'Campfire', 'kenney:kenney-nature-kit:campfire-logs', -8, 0.1, 4, 4, { collidable: false, kind: 'light', intensity: 10 }));
  objects.push(kenneyObject('tent-a', 'Camp Tent', 'kenney:kenney-nature-kit:tent-detailedopen', -11, 0.1, 6, 5, { collidable: false }));
  objects.push(kenneyObject('tent-b', 'Camp Tent', 'kenney:kenney-nature-kit:tent-smallopen', -6, 0.1, 8, 4, { collidable: false }));
  for (let index = 0; index < 5; index += 1) {
    objects.push(kenneyObject(`crystal-${index}`, 'Forest Crystal', 'kenney:kenney-space-kit:rock-crystals', -10 + index * 5, 0.8, -2 + (index % 2) * 3, 1.2, { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 10 }));
  }
  objects.push(kenneyObject('npc-guide', 'Forest Guide', 'kenney:kenney-mini-characters:character-male-c', 3, 0.1, 7, 1.8, { kind: 'npc', tag: 'npc', physics: 'none', collidable: false }));
  for (const [index, assetId] of ['kenney:kenney-mini-characters:character-zombie', 'kenney:kenney-mini-characters:character-raider', 'kenney:kenney-mini-characters:character-knight'].entries()) {
    const angle = (index / 3) * Math.PI * 2 + 0.5;
    objects.push(kenneyObject(`forest-wolf-${index}`, 'Forest Wolf', assetId, Math.cos(angle) * 20, 0.1, Math.sin(angle) * 20, 1.8, { kind: 'npc', physics: 'none', collidable: false, tag: 'enemy', enemy: { speed: 2.3, damage: 7, health: 70, aggro: 24, attackRange: 1.8, respawnSeconds: 8 } }));
  }
  objects.push(kenneyObject('checkpoint-forest', 'Forest Checkpoint', 'kenney:kenney-fantasy-town-kit-2-0:banner-red', 0, 1.8, -14, 3, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint' }));
  return demoScene(objects, { x: 0, y: 1.4, z: 12 }, {
    skyColor: '#9bc8dd', fogColor: '#aec3a6', fogNear: 35, fogFar: 170, ambientLight: 1.15, maxPlayers: 20, roundSeconds: 0,
    gameplay: { genre: 'adventure', objective: { kind: 'collect', label: 'Gather the forest crystals', target: 5 }, startHealth: 100 },
  }, [
    { id: 'r-forest-crystal', name: 'Gather forest crystals', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 10 }, { type: 'give_coins', value: 1 }, { type: 'show_message', value: 'Crystal collected!' }] },
    { id: 'r-forest-checkpoint', name: 'Reach the forest checkpoint', enabled: true, trigger: { type: 'checkpoint', objectId: 'checkpoint-forest' }, actions: [{ type: 'show_message', value: 'Checkpoint reached!' }] },
  ]);
}

function circuitScene(): SceneData {
  const objects: SceneObject[] = groundTiles('track', 'kenney:kenney-fantasy-town-kit-2-0:road', 8, 12);
  objects.push(kenneyObject('spawn', 'Pit Sign', 'kenney:kenney-nature-kit:sign', 0, 0.5, 16, 3, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }));
  const cars = [
    ['race-a', -4, 10, 'kenney:kenney-car-kit:race'],
    ['race-b', 4, 10, 'kenney:kenney-car-kit:race-future'],
    ['race-c', -4, 4, 'kenney:kenney-car-kit:kart-oopi'],
    ['race-d', 4, 4, 'kenney:kenney-car-kit:kart-oozi'],
    ['race-e', -4, -2, 'kenney:kenney-car-kit:sedan-sports'],
    ['race-f', 4, -2, 'kenney:kenney-car-kit:suv-luxury'],
  ] as const;
  cars.forEach(([id, x, z, assetId], index) => {
    objects.push(kenneyObject(id, 'Circuit Car', assetId, x, 0.5, z, 4, { collidable: false, aiVehicle: { speed: 7 + index * 0.7, radius: 20, phase: (index / cars.length) * Math.PI * 2 } }));
  });
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2;
    objects.push(kenneyObject(`tree-${index}`, 'Track Tree', 'kenney:kenney-fantasy-town-kit-2-0:tree-high', Math.cos(angle) * 36, 0, Math.sin(angle) * 36, 6, { collidable: false }));
    objects.push(kenneyObject(`barrier-${index}`, 'Track Barrier', 'kenney:kenney-nature-kit:fence-simple', Math.cos(angle) * 22, 0, Math.sin(angle) * 22, 3.2, { collidable: false, rotation: { x: 0, y: -angle, z: 0 } }));
  }
  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2;
    objects.push(kenneyObject(`checkpoint-${index}`, `Track Checkpoint ${index + 1}`, index % 2 ? 'kenney:kenney-fantasy-town-kit-2-0:banner-red' : 'kenney:kenney-fantasy-town-kit-2-0:banner-green', Math.cos(angle) * 20, 1.8, Math.sin(angle) * 20, 3, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint' }));
    objects.push(kenneyObject(`crystal-${index}`, 'Track Crystal', 'kenney:kenney-space-kit:rock-crystals', Math.cos(angle) * 14, 0.8, Math.sin(angle) * 14, 1.2, { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 10 }));
  }
  objects.push(kenneyObject('npc-racer', 'Racer', 'kenney:kenney-mini-characters:character-male-f', 8, 0.1, 12, 1.8, { kind: 'npc', tag: 'npc', physics: 'none', collidable: false }));
  return demoScene(objects, { x: 0, y: 1.4, z: 16 }, {
    skyColor: '#7ea6c9', fogColor: '#a8bfd0', fogNear: 45, fogFar: 190, ambientLight: 1.1, walkSpeed: 11, maxPlayers: 20, roundSeconds: 300,
    gameplay: { genre: 'racing', objective: { kind: 'race', label: 'Complete 2 laps of the circuit', target: 2, laps: 2, timeLimit: 300 }, startHealth: 100 },
  }, [
    { id: 'r-track-crystal', name: 'Collect track crystals', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 10 }, { type: 'give_coins', value: 1 }] },
    { id: 'r-track-checkpoint', name: 'Pass a checkpoint', enabled: true, trigger: { type: 'checkpoint' }, actions: [{ type: 'show_message', value: 'Checkpoint!' }] },
  ]);
}

function dungeonScene(): SceneData {
  const objects: SceneObject[] = groundTiles('dungeon-floor', 'kenney:kenney-furniture-kit:floorfull', 6, 4, 0);
  const wallAsset = 'kenney:kenney-modular-dungeon-kit-1-0:template-wall';
  for (let index = 0; index < 6; index += 1) {
    const offset = (index - 2.5) * 4;
    objects.push(kenneyObject(`dungeon-wall-back-${index}`, 'Dungeon Wall', wallAsset, offset, 1.5, -10, { x: 2.6, y: 2.4, z: 2.6 }));
    objects.push(kenneyObject(`dungeon-wall-left-${index}`, 'Dungeon Wall', wallAsset, -10, 1.5, offset, { x: 2.6, y: 2.4, z: 2.6 }, { rotation: { x: 0, y: Math.PI / 2, z: 0 } }));
    objects.push(kenneyObject(`dungeon-wall-right-${index}`, 'Dungeon Wall', wallAsset, 10, 1.5, offset, { x: 2.6, y: 2.4, z: 2.6 }, { rotation: { x: 0, y: -Math.PI / 2, z: 0 } }));
  }
  objects.push(kenneyObject('spawn', 'Dungeon Entrance', 'kenney:kenney-nature-kit:sign', 0, 0.5, 8, 2.8, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }));
  objects.push(kenneyObject('gate', 'Dungeon Gate', 'kenney:kenney-modular-dungeon-kit-1-0:gate-door', 0, 2, -9.5, { x: 3.2, y: 2.4, z: 3.2 }, { finish: true }));
  for (const [id, x, z] of [['torch-a', -8, -8], ['torch-b', 8, -8], ['torch-c', -8, 6], ['torch-d', 8, 6]] as const) {
    objects.push(kenneyObject(id, 'Dungeon Lantern', 'kenney:kenney-fantasy-town-kit-2-0:lantern', x, 1.2, z, 3, { kind: 'light', physics: 'none', collidable: false, intensity: 14 }));
  }
  const monsters = [
    ['monster-zombie', -4, -5, 'kenney:kenney-mini-characters:character-zombie'],
    ['monster-raider', 4, -5, 'kenney:kenney-mini-characters:character-raider'],
    ['monster-knight', 0, -8, 'kenney:kenney-mini-characters:character-knight'],
  ] as const;
  for (const [id, x, z, assetId] of monsters) {
    objects.push(kenneyObject(id, 'Dungeon Dweller', assetId, x, 0.1, z, 1.8, { kind: 'npc', tag: 'enemy', physics: 'none', collidable: false, enemy: { speed: 2.1, damage: 12, health: 120, aggro: 24, attackRange: 1.7, respawnSeconds: 10 } }));
  }
  for (let index = 0; index < 4; index += 1) {
    objects.push(kenneyObject(`relic-${index}`, 'Dungeon Relic', 'kenney:kenney-space-kit:rock-crystals', -6 + index * 4, 0.8, 0, 1.2, { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 10 }));
  }
  objects.push(kenneyObject('checkpoint-dungeon', 'Dungeon Banner', 'kenney:kenney-fantasy-town-kit-2-0:banner-red', 0, 1.8, -8.4, 2.8, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint' }));
  return demoScene(objects, { x: 0, y: 1.4, z: 8 }, {
    skyColor: '#100e18', fogColor: '#1b1726', fogNear: 10, fogFar: 48, ambientLight: 0.45, maxPlayers: 12, roundSeconds: 0,
    gameplay: { genre: 'horror', objective: { kind: 'collect', label: 'Recover the 4 relics and escape', target: 4 }, startHealth: 80 },
  }, [
    { id: 'r-dungeon-relic', name: 'Recover dungeon relics', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 15 }, { type: 'give_coins', value: 2 }] },
    { id: 'r-dungeon-gate', name: 'Reach the dungeon gate', enabled: true, trigger: { type: 'checkpoint', objectId: 'checkpoint-dungeon' }, actions: [{ type: 'show_message', value: 'The gate stirs...' }] },
  ]);
}

function orbitalScene(): SceneData {
  const objects: SceneObject[] = groundTiles('orbital-deck', 'kenney:kenney-space-kit:platform-large', 6, 10, -0.15);
  objects.push(kenneyObject('spawn', 'Outpost Spawn', 'kenney:kenney-nature-kit:sign', 0, 0.5, 10, 2.8, { kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 } }));
  objects.push(kenneyObject('hangar', 'Outpost Hangar', 'kenney:kenney-space-kit:hangar-largea', -18, 3, -16, { x: 14, y: 9, z: 18 }, { collidable: false }));
  objects.push(kenneyObject('rocket-base', 'Rocket Base', 'kenney:kenney-space-kit:rocket-basea', 16, 2, -16, 8, { collidable: false }));
  objects.push(kenneyObject('rocket-top', 'Rocket Top', 'kenney:kenney-space-kit:rocket-topa', 16, 7, -16, 5, { collidable: false }));
  objects.push(kenneyObject('dish', 'Comms Dish', 'kenney:kenney-space-kit:satellitedish-large', -16, 3, 12, 6, { collidable: false }));
  objects.push(kenneyObject('rover', 'Outpost Rover', 'kenney:kenney-space-kit:rover', 12, 1, 10, 4, { collidable: false }));
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    objects.push(kenneyObject(`pipe-${index}`, 'Deck Pipe', 'kenney:kenney-space-kit:pipe-straight', Math.cos(angle) * 22, 0.5, Math.sin(angle) * 22, 5, { collidable: false, rotation: { x: 0, y: -angle, z: 0 } }));
    objects.push(kenneyObject(`barrel-${index}`, 'Supply Barrel', 'kenney:kenney-space-kit:barrels', Math.cos(angle) * 14, 0.3, Math.sin(angle) * 14, 2.2, { collidable: false }));
  }
  objects.push(kenneyObject('alien', 'Friendly Alien', 'kenney:kenney-space-kit:alien', -8, 0.1, 4, 1.8, { kind: 'npc', tag: 'npc', physics: 'none', collidable: false }));
  objects.push(kenneyObject('astronaut', 'Outpost Engineer', 'kenney:kenney-space-kit:astronauta', 8, 0.1, 4, 1.8, { kind: 'npc', tag: 'npc', physics: 'none', collidable: false }));
  for (let index = 0; index < 4; index += 1) {
    objects.push(kenneyObject(`space-crystal-${index}`, 'Space Crystal', 'kenney:kenney-space-kit:rock-crystals', -6 + index * 4, 0.8, -4, 1.2, { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 10 }));
  }
  objects.push(kenneyObject('build-pad', 'Outpost Build Pad', 'kenney:kenney-space-kit:platform-center', 0, 0.2, 0, 4, { kind: 'model', physics: 'none', collidable: false, tag: 'interact', interact: { type: 'build', label: 'Contribute a block', amount: 1 } }));
  objects.push(kenneyObject('checkpoint-space', 'Outpost Banner', 'kenney:kenney-fantasy-town-kit-2-0:banner-green', 0, 1.8, 14, 2.8, { kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint' }));
  return demoScene(objects, { x: 0, y: 1.4, z: 10 }, {
    skyColor: '#0b1026', fogColor: '#121a38', fogNear: 30, fogFar: 120, ambientLight: 0.75, maxPlayers: 16, roundSeconds: 0,
    gameplay: { genre: 'sandbox', objective: { kind: 'build', label: 'Gather crystals and build the outpost', target: 6 }, startHealth: 100 },
  }, [
    { id: 'r-space-crystal', name: 'Collect space crystals', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 10 }, { type: 'give_coins', value: 1 }] },
  ]);
}

function megaScene(): SceneData {
  const objects: SceneObject[] = groundTiles('mega-deck', 'kenney:kenney-space-kit:platform-large', 7, 10, -0.12);
  objects.push(kenneyObject('mega-spawn', 'MEGA Drop Point', 'kenney:kenney-nature-kit:sign', 0, 0.7, 22, 3, {
    kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 },
  }));
  // A different Kenney pack on each side of the arena makes MEGA a playable
  // showcase of the bundled library, while keeping the model count mobile-safe.
  const packs = new Map<string, typeof KENNEY_ASSETS[number]>();
  for (const asset of KENNEY_ASSETS) {
    if (asset.type !== 'model' || asset.category === 'Weapons' || asset.category === 'Characters') continue;
    if (!packs.has(asset.pack)) packs.set(asset.pack, asset);
  }
  const showcase = [...packs.values()];
  showcase.forEach((asset, index) => {
    const angle = (index / showcase.length) * Math.PI * 2;
    const radius = 25 + (index % 3) * 2;
    const longest = asset.dimensions ? Math.max(asset.dimensions.x, asset.dimensions.y, asset.dimensions.z) : 1;
    const scale = Math.min(4, Math.max(1.1, 4 / Math.max(1, longest)));
    objects.push(kenneyObject(`mega-showcase-${index}`, asset.name, asset.id,
      Math.cos(angle) * radius, 0.4, Math.sin(angle) * radius,
      scale, { collidable: false, physics: 'none', rotation: { x: 0, y: -angle, z: 0 } }));
  });
  const enemyAssets = [
    'kenney:kenney-mini-characters:character-zombie',
    'kenney:kenney-mini-characters:character-raider',
    'kenney:kenney-mini-characters:character-robot',
  ];
  for (let index = 0; index < 9; index += 1) {
    const angle = (index / 9) * Math.PI * 2;
    const x = Math.cos(angle) * (9 + (index % 2) * 5);
    const z = Math.sin(angle) * (9 + (index % 2) * 5);
    objects.push(kenneyObject(`mega-enemy-${index}`, `Arena Raider ${index + 1}`, enemyAssets[index % enemyAssets.length]!, x, 0, z, 1.8, {
      kind: 'npc', physics: 'none', collidable: false, tag: 'enemy', enemy: { kind: 'melee', health: 2, damage: 12, speed: 2.2, aggro: 30, attackRange: 2.2, respawnSeconds: 8 },
    }));
  }
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    objects.push(kenneyObject(`mega-cache-${index}`, 'Supply Cache', 'kenney:kenney-space-kit:barrels',
      Math.cos(angle) * 18, 0.25, Math.sin(angle) * 18, 1.6,
      { kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points: 20 }));
  }
  return demoScene(objects, { x: 0, y: 1.5, z: 22 }, {
    skyColor: '#090d1a', fogColor: '#15172b', fogNear: 38, fogFar: 150, ambientLight: 0.85,
    gravity: 24, jumpVelocity: 10, walkSpeed: 8, maxPlayers: 16, roundSeconds: 300,
    gameplay: { genre: 'fps', objective: { kind: 'kills', label: 'Clear the MEGA arena', target: 12, timeLimit: 300 }, startHealth: 150, startAmmo: 60,
      weapons: [{ name: 'MEGA Blaster', damage: 35, fireRate: 5, ammo: 60, auto: true }] },
  }, [
    { id: 'mega-kill-score', name: 'Arena eliminations', enabled: true, trigger: { type: 'touch', objectId: 'mega-enemy-0' }, actions: [{ type: 'add_score', value: 50 }, { type: 'give_coins', value: 2 }] },
    { id: 'mega-supplies', name: 'Collect arena supplies', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 20 }, { type: 'give_coins', value: 1 }] },
  ]);
}

const demoGames = [
  {
    title: 'Skyline Obby',
    slug: 'skyline-obby',
    description: 'Leap across floating Kenney platforms, grab sky crystals and reach the beacon. A fast-paced obby built with the Bloxer studio.',
    category: 'Obby',
    players: 16,
    scene: skylineObbyScene,
    thumb: thumb('Skyline Obby', '#0a0a0a', '#5a5a5a'),
    visits: 18420,
  },
  {
    title: 'Neon Drift City',
    slug: 'neon-drift-city',
    description: 'Cruise a neon city block made from Kenney cars and buildings, meet other players and invent your own roleplay stories.',
    category: 'Roleplay',
    players: 24,
    scene: cityScene,
    thumb: thumb('Neon Drift City', '#0d0d0d', '#7a7a7a'),
    visits: 27310,
  },
  {
    title: 'Cozy Corner Cafe',
    slug: 'cozy-corner-cafe',
    description: 'Run a little Kenney-furnished cafe with friends. Take orders, chat with the vendor and decorate your corner.',
    category: 'Simulation',
    players: 12,
    scene: cafeScene,
    thumb: thumb('Cozy Corner Cafe', '#141414', '#6b6b6b'),
    visits: 9130,
  },
  {
    title: 'Wildwood Adventure',
    slug: 'wildwood-adventure',
    description: 'Explore a walkable Kenney forest full of pines, rocks, a bridge, camp tents and hidden crystals.',
    category: 'Adventure',
    players: 20,
    scene: wildwoodScene,
    thumb: thumb('Wildwood Adventure', '#16351f', '#5aa879'),
    visits: 12480,
  },
  {
    title: 'Kenney Circuit',
    slug: 'kenney-circuit',
    description: 'A Kenney car showroom and circuit starter with race cars, karts, checkpoints and trackside scenery.',
    category: 'Racing',
    players: 20,
    scene: circuitScene,
    thumb: thumb('Kenney Circuit', '#2b1a1a', '#d26f67'),
    visits: 15640,
  },
  {
    title: 'The Dungeon Below',
    slug: 'the-dungeon-below',
    description: 'Descend into a moody Kenney dungeon with stone walls, lanterns, monsters, gates and lost relics.',
    category: 'Horror',
    players: 12,
    scene: dungeonScene,
    thumb: thumb('The Dungeon Below', '#11101a', '#606d9f'),
    visits: 7380,
  },
  {
    title: 'Orbital Outpost',
    slug: 'orbital-outpost',
    description: 'Explore a Kenney space outpost with a hangar, rocket, rover, comms dish and friendly alien crew.',
    category: 'Sandbox',
    players: 16,
    scene: orbitalScene,
    thumb: thumb('Orbital Outpost', '#080808', '#8a8a8a'),
    visits: 10210,
  },
  {
    title: 'MEGA',
    slug: 'mega',
    description: 'Drop into a third-person shooter arena built as a showcase of Kenney asset packs. Fight raiders, grab supplies and clear the arena with the MEGA Blaster.',
    category: 'Fighting',
    players: 16,
    scene: megaScene,
    thumb: thumb('MEGA', '#10152d', '#ee496d'),
    visits: 0,
  },
];

async function seed() {
  getEnv();
  await connectDb();
  console.log('[seed] connected');

  for (const [i, name] of CATEGORIES.entries()) {
    await Category.updateOne(
      { name },
      {
        $setOnInsert: {
          name,
          slug: name.toLowerCase().replace(/\s+/g, '-'),
          description: `${name} games on Bloxer`,
          icon: 'Gamepad2',
          color: ['#ffffff', '#d4d4d4', '#a3a3a3', '#737373', '#404040'][i % 5],
          order: i,
          active: true,
        },
      },
      { upsert: true },
    );
  }

  const creator = await User.findOneAndUpdate(
    { googleId: 'demo:bloxer-studio' },
    {
      $setOnInsert: {
        googleId: 'demo:bloxer-studio',
        username: 'bloxerstudio',
        usernameLower: 'bloxerstudio',
        displayName: 'Bloxer Studio',
        email: 'studio@demo.bloxer.local',
        emailLower: 'studio@demo.bloxer.local',
        bio: 'Official demo content created by the Bloxer team. Clearly marked demo account.',
        role: 'creator',
        badges: ['verified', 'first_game'],
        onboarded: true,
        creatorSince: new Date(),
        status: 'active',
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  const settings = await PlatformSettings.findOneAndUpdate(
    { key: 'platform' },
    { $setOnInsert: { packages: DEFAULT_WALLET_PACKAGES } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  for (const demo of demoGames) {
    const scene = normalizeKenneyScene(demo.scene());
    validateDemoScene(scene, demo.slug);
    const project = await GameProject.findOneAndUpdate(
      { ownerId: creator!._id, title: demo.title },
      { $set: { ownerId: creator!._id, title: demo.title, description: demo.description, thumbnail: demo.thumb, sceneData: scene, settings: { category: demo.category, maxPlayers: demo.players, visibility: 'public', ageRating: 'all', contentDeclarations: [], allowPrivateServers: true, region: 'auto' }, lastSavedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    const game = await Game.findOneAndUpdate(
      { slug: demo.slug },
      {
        $set: {
          title: demo.title,
          slug: demo.slug,
          description: demo.description,
          creatorId: creator!._id,
          creatorUsername: creator!.username,
          thumbnail: demo.thumb,
          category: demo.category,
          status: 'published',
          visibility: 'public',
          maxPlayers: demo.players,
          activePlayers: 0,
          totalVisits: demo.visits,
          scene,
          projectId: project._id,
          projectVersion: 1,
          publishedAt: new Date(),
          settings: { category: demo.category, maxPlayers: demo.players, visibility: 'public', ageRating: 'all', contentDeclarations: [], allowPrivateServers: true, region: 'auto', thumbnail: demo.thumb },
          tags: [demo.category.toLowerCase(), 'demo'],
          moderation: { status: 'clean' },
          items: demo.slug === 'neon-drift-city' ? [
            { id: 'vip-pass', name: 'VIP Pass', description: 'Exclusive VIP tag and neon trail', price: 150, type: 'vip', active: true, grant: 'vip' },
            { id: 'drift-skin', name: 'Drift Skin Pack', description: 'Three original car paint jobs', price: 80, type: 'cosmetic', active: true, grant: 'drift-skin' },
          ] : [],
        },
        $setOnInsert: { likes: [], favorites: [], ratingSum: 0, ratingCount: 0, averageRating: 0, featured: false },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    project.publishedGameId = game._id;
    project.version = project.version || 1;
    await project.save();
    if (demo.slug === 'skyline-obby') {
      await Game.updateOne({ _id: game._id }, { $set: { featured: true } });
      if (!settings!.featuredGames.some((id) => String(id) === String(game._id))) {
        settings!.featuredGames.push(game._id);
        await settings!.save();
      }
    }
    console.log(`[seed] game ${demo.slug}`);
  }

  await User.updateOne(
    { _id: creator!._id },
    { $set: { 'stats.games': demoGames.length, 'stats.totalVisits': demoGames.reduce((a, d) => a + d.visits, 0) } },
  );
  console.log('[seed] done. Demo content is clearly marked and optional.');
  await disconnectDb();
}

seed().catch(async (err) => {
  console.error('[seed] failed:', err);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
