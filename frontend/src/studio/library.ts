import { DEFAULT_GAME_SETTINGS, INITIAL_SCENE, KENNEY_ASSETS } from '@bloxer/shared';
import type { GameSettingsData, SceneData, SceneObject } from '@bloxer/shared';

export interface StudioTemplate {
  id: string; name: string; genre: string; description: string; difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  platforms: string[]; mechanics: string[]; customization: string[]; characters: string[]; assets: string[]; rating: string; uses: string;
  color: string; icon: string; thumbnail?: string;
}

const TEMPLATE_PREVIEW_PATTERNS: Record<string, RegExp> = {
  'adventure-3d': /tree|forest|pine/i,
  'exploration-3d': /mountain|rock|hill/i,
  'survival-3d': /character|survivor|adventurer/i,
  'fps-3d': /corridor|dungeon|weapon/i,
  'racing-3d': /race|kart|car|vehicle/i,
  'simulation-3d': /house|building|town/i,
  'rpg-3d': /character|knight|village/i,
  'obby-3d': /platform|block|bridge/i,
  'sandbox-3d': /crate|box|tree/i,
  'horror-3d': /dungeon|door|corridor/i,
};

function pickTemplateThumbnail(id: string, categories: string[]): string | undefined {
  const withPreview = KENNEY_ASSETS.filter((asset) => asset.thumbnail);
  const pattern = TEMPLATE_PREVIEW_PATTERNS[id];
  return (
    (pattern ? withPreview.find((asset) => pattern.test(`${asset.name} ${asset.tags.join(' ')}`)) : undefined)
    ?? withPreview.find((asset) => categories.includes(asset.category))
    ?? withPreview[0]
  )?.thumbnail;
}

const threeDDefinitions: Array<[string,string,string,string,string[]]> = [
  ['adventure-3d','Wildwood Adventure','Adventure','Explore a Kenney forest with a character, ruins, landmarks, pickups and checkpoints.',['Nature','Buildings','Characters','Props']],
  ['exploration-3d','Open World Explorer','Open World','A broad walkable landscape populated with varied trees, rocks, structures and discoveries.',['Nature','Buildings','Props']],
  ['survival-3d','Last Light Survival','Survival','A forest survival starter with an animated character, shelters, vegetation and supplies.',['Characters','Nature','Buildings','Furniture']],
  ['fps-3d','Modular Strike','FPS','A first-person scale arena assembled from modular dungeon and environment models.',['Architecture','Weapons','Props','Characters']],
  ['racing-3d','Kenney Circuit','Racing','A drivable-scale circuit starter with Kenney vehicles, barriers and scenery.',['Vehicles','Buildings','Nature']],
  ['simulation-3d','Little Town Life','Simulation','Build a town scene with vehicles, furniture, buildings and decorative props.',['Buildings','Vehicles','Furniture','Props']],
  ['rpg-3d','Fantasy Quest','RPG','A fantasy village exploration starter with characters, buildings, trees and collectible rewards.',['Characters','Buildings','Nature','Props']],
  ['obby-3d','Skyline Obby','Obstacle Course','A 3D obstacle course with varied scene models, checkpoints and a playable route.',['Buildings','Nature','Props']],
  ['sandbox-3d','Creator Sandbox','Sandbox','A large 3D building canvas with real Kenney props ready to move and customize.',['Buildings','Furniture','Vehicles','Nature','Props']],
  ['horror-3d','The Dungeon Below','Horror','A moody modular dungeon with animated doors, character models and scattered props.',['Architecture','Characters','Props']],
];
export const STUDIO_TEMPLATES: StudioTemplate[] = threeDDefinitions.map(([id,name,genre,description,mechanics], index) => ({
  id,name,genre,description,difficulty: index < 2 ? 'Beginner' as const : 'Intermediate' as const,mechanics,platforms:['Web','Mobile','Desktop'],
  customization:['World atmosphere and lighting','Kenney model layout and transforms','Gameplay rules and pickups'],characters:['Kenney character models'],assets:mechanics,rating:'Not rated',uses:'Usage unavailable',
  color:['#5aa879','#6e9fd4','#799760','#606d9f','#d26f67'][index%5],icon:['🌲','◉','✦','⬟','▣'][index%5],thumbnail:pickTemplateThumbnail(id,mechanics),
}));

export interface CharacterPreset { id: string; assetId: string; name: string; category: string; genre: string[]; style: string; color: string; accent: string; animations: string[]; abilities: string[]; stats: Record<string, number>; thumbnail?: string; }
export const CHARACTER_LIBRARY: CharacterPreset[] = KENNEY_ASSETS.filter((asset) => asset.type === 'character').map((asset) => ({
  id:asset.id,assetId:asset.id,name:asset.name,category:asset.pack,genre:[asset.category],style:'Kenney GLB',color:'#ffffff',accent:'#ffffff',animations:asset.animations,abilities:[],stats:{health:100,speed:8},thumbnail:asset.thumbnail,
}));

export function makeTemplateScene(template: StudioTemplate): { sceneData: SceneData; settings: GameSettingsData } {
  const scene = structuredClone(INITIAL_SCENE);
  return makeKenney3dTemplate(template, scene);
}

function objectTemplate(
  id: string,
  name: string,
  assetId: string,
  positionOrX: { x: number; y: number; z: number } | number,
  scaleOrY: number | { x: number; y: number; z: number },
  extraOrZ: Partial<SceneObject> | number = {},
  scaleZ?: number | { x: number; y: number; z: number },
  extraTail: Partial<SceneObject> = {},
): SceneObject {
  // Supports both (position, scale, extra) and the compact (x, y, z, scale, extra) form.
  const positional = typeof positionOrX === 'number';
  const position = positional
    ? { x: positionOrX as number, y: scaleOrY as number, z: extraOrZ as number }
    : positionOrX;
  const scale = positional ? (scaleZ as number | { x: number; y: number; z: number }) : (scaleOrY as number | { x: number; y: number; z: number });
  const extra: Partial<SceneObject> = positional ? extraTail : (extraOrZ as Partial<SceneObject>);
  const asset = KENNEY_ASSETS.find((item) => item.id === assetId);
  const baseScale = typeof scale === 'number'
    ? (() => {
        const fit = asset?.dimensions ? Math.max(asset.dimensions.x, asset.dimensions.y, asset.dimensions.z) : 1;
        const factor = fit > 0 ? scale / fit : 1;
        return { x: factor, y: factor, z: factor };
      })()
    : scale;
  return {
    id,
    name,
    kind: extra.kind ?? 'model',
    assetId,
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale: baseScale,
    color: '#ffffff',
    material: 'plastic',
    transparency: 0,
    visible: true,
    physics: 'static',
    collidable: true,
    ...extra,
  };
}

function characterAsset(seed: number) {
  const pool = KENNEY_ASSETS.filter((asset) => asset.type === 'character');
  return pool[seed % Math.max(1, pool.length)]?.id ?? 'kenney:kenney-mini-characters:character-male-c';
}

function pickAsset(category: string, seed: number) {
  const pool = KENNEY_ASSETS.filter((asset) => asset.category === category && asset.type !== 'character');
  return pool[seed % Math.max(1, pool.length)]?.id ?? KENNEY_ASSETS[0]!.id;
}

function coin(id: string, x: number, y: number, z: number, points = 10): SceneObject {
  return objectTemplate(id, 'Collectible', 'kenney:kenney-space-kit:rock-crystals', { x, y, z }, 0.9, {
    kind: 'collectible', physics: 'none', collidable: false, tag: 'coin', points,
  });
}

function checkpoint(id: string, x: number, z: number, color = 'green'): SceneObject {
  return objectTemplate(id, 'Checkpoint', `kenney:kenney-fantasy-town-kit-2-0:banner-${color}`, { x, y: 1.7, z }, 2.8, {
    kind: 'checkpoint', physics: 'none', collidable: false, tag: 'checkpoint',
  });
}

function finish(id: string, x: number, y: number, z: number): SceneObject {
  return objectTemplate(id, 'Finish Beacon', 'kenney:kenney-fantasy-town-kit-2-0:banner-red', { x, y, z }, 3.2, {
    kind: 'checkpoint', physics: 'none', collidable: false, tag: 'finish', finish: true,
  });
}

function enemy(id: string, x: number, z: number, seed: number, config: SceneObject['enemy'] = {}): SceneObject {
  return objectTemplate(id, 'Hostile', characterAsset(seed), { x, y: 0.1, z }, 1.8, {
    kind: 'npc', physics: 'none', collidable: false, tag: 'enemy',
    enemy: { speed: 2.6, damage: 8, health: 70, aggro: 24, attackRange: 1.8, respawnSeconds: 6, ...config },
  });
}

function interactable(
  id: string,
  name: string,
  assetId: string,
  x: number,
  y: number,
  z: number,
  interact: NonNullable<SceneObject['interact']>,
  scale = 2,
): SceneObject {
  return objectTemplate(id, name, assetId, { x, y, z }, scale, {
    kind: 'model', physics: 'none', collidable: false, tag: 'interact', interact,
  });
}

function movingPlatform(id: string, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', distance: number, speed: number, phase = 0, disappear = false): SceneObject {
  return objectTemplate(id, 'Moving Platform', pickAsset('Architecture', id.length), { x, y, z }, { x: 4.4, y: 0.45, z: 4.4 }, {
    tag: 'ground', physics: 'static', collidable: true,
    motion3d: { axis, distance, speed, phase },
    ...(disappear ? { disappear3d: { period: 5.5, phase: Math.abs(phase) % 5.5, duty: 0.62 } } : {}),
  });
}

function makeKenney3dTemplate(template: StudioTemplate, scene: SceneData): { sceneData: SceneData; settings: GameSettingsData } {
  const id = template.id.replace(/-3d$/, '');
  const objects: SceneObject[] = [];
  const floorAsset = id === 'horror' ? 'kenney:kenney-furniture-kit:floorfull' : 'kenney:kenney-nature-kit:ground-grass';
  const spawnY = 0.7;
  const spawnZ = id === 'racing' ? 28 : 10;
  objects.push(objectTemplate('spawn', 'Player Spawn', 'kenney:kenney-nature-kit:sign', { x: 0, y: spawnY, z: spawnZ }, 2.8, {
    kind: 'spawn', physics: 'none', collidable: false, tag: 'spawn', rotation: { x: 0, y: Math.PI, z: 0 },
  }));

  const addGround = (size: number, asset = floorAsset) => {
    objects.push(objectTemplate('world-floor', 'Walkable World', asset, { x: 0, y: -0.15, z: 0 }, { x: size, y: 0.1, z: size }, {
      kind: 'terrain', tag: 'ground', collidable: true, material: id === 'horror' ? 'stone' : 'grass',
    }));
  };

  let gameplay: NonNullable<SceneData['world']['gameplay']>;
  let skyColor = '#9bc8dd';
  let fogColor = '#aec3a6';
  let fogNear = 30;
  let fogFar = 160;
  let roundSeconds = 0;

  switch (id) {
    case 'obby': {
      addGround(18, 'kenney:kenney-space-kit:platform-large');
      for (let index = 0; index < 11; index += 1) {
        const x = Math.sin(index * 0.85) * 5.5;
        const z = 6 - index * 4.2;
        const y = 0.8 + index * 1.05;
        const platform = index === 3 || index === 7
          ? movingPlatform(`platform-${index}`, x, y, z, index === 3 ? 'x' : 'y', index === 3 ? 2.2 : 1.1, 1.1, index)
          : movingPlatform(`platform-${index}`, x, y, z, 'y', 0, 0, 0, index === 5 || index === 9);
        objects.push(platform);
        if (index % 2 === 0) objects.push(coin(`obby-coin-${index}`, x, y + 1.2, z));
        if (index === 3 || index === 7) objects.push(checkpoint(`obby-checkpoint-${index}`, x, z));
      }
      for (const [hazardIndex, z] of [[2, -1.5], [6, -16]] as const) {
        objects.push(objectTemplate(`spinner-${hazardIndex}`, 'Rotating Hazard', pickAsset('Architecture', 4), { x: 0, y: 2.1, z }, { x: 7, y: 0.3, z: 0.3 }, {
          physics: 'none', collidable: false, tag: 'hazard', damage: 35, spin3d: { axis: 'y', speed: 1.6 },
        }));
      }
      objects.push(finish('obby-finish', 0, 12.2, -36));
      gameplay = { genre: 'obby', objective: { kind: 'finish', label: 'Reach the sky beacon', target: 1, timeLimit: 240 }, startHealth: 100 };
      skyColor = '#17213d'; fogColor = '#1b2748'; fogNear = 25; fogFar = 150; roundSeconds = 240;
      break;
    }
    case 'fps': {
      addGround(70, 'kenney:kenney-modular-dungeon-kit-1-0:template-floor-big');
      for (let index = 0; index < 9; index += 1) {
        const angle = (index / 9) * Math.PI * 2;
        objects.push(enemy(`fps-enemy-${index}`, Math.cos(angle) * (12 + (index % 3) * 5), Math.sin(angle) * (12 + (index % 3) * 5), index, { health: 80, damage: 7, speed: 3.4, aggro: 30 }));
      }
      for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * Math.PI * 2;
        objects.push(objectTemplate(`cover-${index}`, 'Arena Cover', pickAsset('Architecture', index), { x: Math.cos(angle) * 18, y: 0.8, z: Math.sin(angle) * 18 }, { x: 4, y: 1.6, z: 4 }, { collidable: true, tag: 'cover' }));
      }
      objects.push(interactable('ammo-crate', 'Ammo Crate', 'kenney:kenney-space-kit:barrels', 0, 0.6, -8, { type: 'resource', label: 'Restock ammunition', resource: 'ammo', amount: 30, cooldown: 20 }));
      gameplay = { genre: 'fps', objective: { kind: 'kills', label: 'Eliminate all hostiles', target: 9, timeLimit: 300 }, startHealth: 150, startAmmo: 30, weapons: [
        { name: 'Rifle', damage: 26, fireRate: 7, ammo: 30, auto: true },
        { name: 'Pistol', damage: 38, fireRate: 3, ammo: 12, auto: false },
        { name: 'SMG', damage: 15, fireRate: 12, ammo: 45, auto: true },
      ] };
      skyColor = '#191c2b'; fogColor = '#22263a'; fogNear = 25; fogFar = 110; roundSeconds = 300;
      break;
    }
    case 'racing': {
      addGround(110, 'kenney:kenney-fantasy-town-kit-2-0:road');
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2;
        objects.push(checkpoint(`race-checkpoint-${index}`, Math.cos(angle) * 24, Math.sin(angle) * 24));
      }
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2 + 0.45;
        objects.push(objectTemplate(`ai-car-${index}`, 'AI Racer', `kenney:kenney-car-kit:${['race', 'race-future', 'kart-oopi', 'kart-oozi', 'sedan-sports'][index]}`, { x: 0, y: 0.3, z: 0 }, 4.2, {
          physics: 'none', collidable: false, aiVehicle: { speed: 8.5 + index * 0.8, radius: 24, phase: angle },
        }));
      }
      for (let index = 0; index < 12; index += 1) {
        const angle = (index / 12) * Math.PI * 2;
        objects.push(objectTemplate(`track-tree-${index}`, 'Trackside Tree', 'kenney:kenney-fantasy-town-kit-2-0:tree-high', { x: Math.cos(angle) * 46, y: 0, z: Math.sin(angle) * 46 }, 6, { collidable: false }));
      }
      gameplay = { genre: 'racing', objective: { kind: 'race', label: 'Complete 2 laps', target: 2, laps: 2, timeLimit: 360 }, startHealth: 100 };
      skyColor = '#7ea6c9'; fogColor = '#a8bfd0'; fogNear = 50; fogFar = 220; roundSeconds = 360;
      break;
    }
    case 'survival': {
      addGround(70);
      for (let index = 0; index < 7; index += 1) {
        const angle = (index / 7) * Math.PI * 2;
        objects.push(interactable(`wood-node-${index}`, 'Wood Pile', pickAsset('Nature', index), Math.cos(angle) * 17, 0, Math.sin(angle) * 17, { type: 'resource', label: 'Gather wood', resource: 'wood', amount: 1, cooldown: 3 }, 2.4));
      }
      objects.push(interactable('campfire', 'Campfire Build Site', 'kenney:kenney-nature-kit:campfire-logs', 0, 0.2, 0, { type: 'craft', label: 'Build campfire (5 wood)', resource: 'campfire', amount: 5 }, 3.2));
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2 + 0.4;
        objects.push(enemy(`survival-enemy-${index}`, Math.cos(angle) * 26, Math.sin(angle) * 26, index + 2, { health: 90, damage: 9, speed: 2.4, aggro: 28 }));
      }
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2;
        objects.push(coin(`survival-coin-${index}`, Math.cos(angle) * 10, 1, Math.sin(angle) * 10));
      }
      objects.push(objectTemplate('tent', 'Shelter Tent', 'kenney:kenney-nature-kit:tent-detailedopen', -8, 0, 6, 5, { collidable: false }));
      gameplay = { genre: 'survival', objective: { kind: 'tasks', label: 'Gather wood and build a campfire', target: 8, timeLimit: 180 }, startHealth: 100 };
      skyColor = '#718b9c'; fogColor = '#899a89'; fogNear = 22; fogFar = 120; roundSeconds = 180;
      break;
    }
    case 'simulation': {
      addGround(70, 'kenney:kenney-fantasy-town-kit-2-0:road');
      const stations = [
        ['sim-shop', 'Supply Shop', 'kenney:kenney-furniture-kit:kitchenbar', { type: 'shop' as const, label: 'Buy supplies (5 Blox)', cost: 5, resource: 'supplies', amount: 2, cooldown: 2 }],
        ['sim-farm', 'Garden Plot', pickAsset('Nature', 5), { type: 'resource' as const, label: 'Harvest produce', resource: 'produce', amount: 2, cooldown: 2 }],
        ['sim-upgrade', 'Upgrade Bench', 'kenney:kenney-furniture-kit:kitchencoffeemachine', { type: 'upgrade' as const, label: 'Upgrade tools (25 Blox)', cost: 25 }],
        ['sim-delivery', 'Delivery Pad', 'kenney:kenney-space-kit:platform-center', { type: 'button' as const, label: 'Complete delivery job', cooldown: 1 }],
      ] as const;
      stations.forEach(([stationId, name, assetId, interact], index) => {
        const angle = (index / stations.length) * Math.PI * 2;
        objects.push(interactable(stationId, name, assetId, Math.cos(angle) * 16, 0.2, Math.sin(angle) * 16, interact));
      });
      for (const [buildingIndex, angle] of [[0, 0], [1, 2.1], [2, 4.2]] as const) {
        objects.push(objectTemplate(`shop-building-${buildingIndex}`, 'Town Building', 'kenney:kenney-space-kit:structure', Math.cos(angle) * 28, 1, Math.sin(angle) * 28, { x: 8, y: 7, z: 7 }, { collidable: false }));
      }
      for (let index = 0; index < 5; index += 1) objects.push(coin(`sim-coin-${index}`, -8 + index * 4, 1, -12));
      gameplay = { genre: 'simulator', objective: { kind: 'tasks', label: 'Complete jobs and upgrade your operation', target: 8 }, startHealth: 100 };
      skyColor = '#8bb7d1'; fogColor = '#b3c8d2'; fogNear = 35; fogFar = 170;
      break;
    }
    case 'adventure': {
      addGround(80);
      for (let index = 0; index < 22; index += 1) {
        const angle = (index / 22) * Math.PI * 2;
        objects.push(objectTemplate(`tree-${index}`, 'Forest Tree', pickAsset('Nature', index), Math.cos(angle) * (16 + index % 4 * 5), 0, Math.sin(angle) * (16 + index % 4 * 5), 4, { collidable: false }));
      }
      for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * Math.PI * 2;
        objects.push(coin(`adventure-coin-${index}`, Math.cos(angle) * 12, 1.1, Math.sin(angle) * 12));
      }
      for (let index = 0; index < 4; index += 1) {
        const angle = (index / 4) * Math.PI * 2 + 0.3;
        objects.push(enemy(`adventure-enemy-${index}`, Math.cos(angle) * 20, Math.sin(angle) * 20, index + 4, { health: 70, damage: 8, speed: 2.3 }));
      }
      objects.push(checkpoint('adventure-checkpoint-0', -16, 4));
      objects.push(checkpoint('adventure-checkpoint-1', 16, -4));
      objects.push(finish('adventure-finish', 0, 2, -30));
      objects.push(interactable('adventure-chest', 'Supply Chest', 'kenney:kenney-furniture-kit:kitchenfridge', 8, 0.6, 6, { type: 'resource', label: 'Open supply chest', resource: 'supplies', amount: 1 }, 2));
      gameplay = { genre: 'adventure', objective: { kind: 'collect', label: 'Collect the forest treasure', target: 8 }, startHealth: 100 };
      skyColor = '#9bc8dd'; fogColor = '#aec3a6'; fogNear = 35; fogFar = 170;
      break;
    }
    case 'rpg': {
      addGround(70);
      for (let index = 0; index < 6; index += 1) {
        const angle = (index / 6) * Math.PI * 2;
        objects.push(objectTemplate(`rpg-house-${index}`, 'Village House', 'kenney:kenney-space-kit:structure', Math.cos(angle) * 22, 1, Math.sin(angle) * 22, { x: 7, y: 6, z: 7 }, { collidable: false }));
      }
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2 + 0.5;
        objects.push(enemy(`rpg-enemy-${index}`, Math.cos(angle) * 14, Math.sin(angle) * 14, index + 7, { health: 100, damage: 10, speed: 2.5, aggro: 26 }));
      }
      for (let index = 0; index < 3; index += 1) objects.push(coin(`relic-${index}`, -8 + index * 8, 1.1, 0, 25));
      objects.push(interactable('rpg-vendor', 'Village Merchant', characterAsset(3), 0, 0.1, 8, { type: 'shop', label: 'Buy health potion (10 Blox)', cost: 10 }, 1.8));
      gameplay = { genre: 'rpg', objective: { kind: 'kills', label: 'Defeat the guardians', target: 5 }, startHealth: 120 };
      skyColor = '#b9c9dd'; fogColor = '#c6c0a8'; fogNear = 35; fogFar = 150;
      break;
    }
    case 'exploration': {
      addGround(90, 'kenney:kenney-space-kit:platform-large');
      for (let index = 0; index < 4; index += 1) {
        const angle = (index / 4) * Math.PI * 2;
        objects.push(checkpoint(`landmark-${index}`, Math.cos(angle) * 26, Math.sin(angle) * 26, index % 2 ? 'red' : 'green'));
        objects.push(objectTemplate(`landmark-rock-${index}`, 'Landmark Rock', pickAsset('Nature', index + 9), Math.cos(angle) * 30, 1, Math.sin(angle) * 30, 7, { collidable: false }));
      }
      for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * Math.PI * 2 + 0.2;
        objects.push(coin(`artifact-${index}`, Math.cos(angle) * 14, 1.1, Math.sin(angle) * 14, 15));
      }
      objects.push(objectTemplate('rover', 'Exploration Rover', 'kenney:kenney-space-kit:rover', 6, 0.4, 4, 4, { collidable: false }));
      gameplay = { genre: 'exploration', objective: { kind: 'collect', label: 'Chart the region and gather artifacts', target: 8 }, startHealth: 100 };
      skyColor = '#17213d'; fogColor = '#1b2748'; fogNear = 35; fogFar = 190;
      break;
    }
    case 'sandbox': {
      addGround(80, 'kenney:kenney-space-kit:platform-large');
      objects.push(interactable('build-pad', 'Build Pad', 'kenney:kenney-space-kit:platform-center', 0, 0.2, 0, { type: 'build', label: 'Contribute a block (2 blocks)', amount: 2 }, 4));
      for (let index = 0; index < 8; index += 1) {
        const angle = (index / 8) * Math.PI * 2;
        objects.push(objectTemplate(`block-${index}`, 'Build Block', pickAsset('Props', index), Math.cos(angle) * 12, 0.3, Math.sin(angle) * 12, 1.4, { collidable: false, tag: 'build-block' }));
      }
      objects.push(objectTemplate('hangar', 'Outpost Hangar', 'kenney:kenney-space-kit:hangar-largea', -18, 2, -16, { x: 14, y: 9, z: 18 }, { collidable: false }));
      objects.push(objectTemplate('rocket', 'Rocket', 'kenney:kenney-space-kit:rocket-basea', 16, 2, -16, 8, { collidable: false }));
      for (let index = 0; index < 4; index += 1) objects.push(coin(`sandbox-coin-${index}`, -6 + index * 4, 1, -4));
      gameplay = { genre: 'sandbox', objective: { kind: 'build', label: 'Gather blocks and build at the pad', target: 6 }, startHealth: 100 };
      skyColor = '#0b1026'; fogColor = '#121a38'; fogNear = 35; fogFar = 170;
      break;
    }
    case 'horror':
    default: {
      addGround(50, 'kenney:kenney-furniture-kit:floorfull');
      for (let index = 0; index < 7; index += 1) {
        const z = 6 - index * 4;
        objects.push(objectTemplate(`wall-left-${index}`, 'Dungeon Wall', 'kenney:kenney-modular-dungeon-kit-1-0:template-wall', -8, 1.5, z, { x: 2.4, y: 2.4, z: 2.4 }, { collidable: true }));
        objects.push(objectTemplate(`wall-right-${index}`, 'Dungeon Wall', 'kenney:kenney-modular-dungeon-kit-1-0:template-wall', 8, 1.5, z, { x: 2.4, y: 2.4, z: 2.4 }, { collidable: true }));
      }
      objects.push(objectTemplate('dungeon-gate', 'Exit Gate', 'kenney:kenney-modular-dungeon-kit-1-0:gate-door', 0, 2, -20, { x: 3.2, y: 2.4, z: 3.2 }, { collidable: false, tag: 'exit' }));
      for (let index = 0; index < 3; index += 1) {
        objects.push(objectTemplate(`key-${index}`, 'Dungeon Key', 'kenney:kenney-space-kit:rock-crystals', { x: -5 + index * 5, y: 1, z: 2 - index * 7 }, 1.2, { kind: 'collectible', physics: 'none', collidable: false, tag: 'key', points: 50 }));
      }
      for (let index = 0; index < 4; index += 1) {
        objects.push(enemy(`horror-enemy-${index}`, -3 + index * 2, -4 - index * 4, index + 11, { health: 130, damage: 14, speed: 2.1, aggro: 24, attackRange: 1.7 }));
      }
      objects.push(finish('horror-exit', 0, 2, -20));
      gameplay = { genre: 'horror', objective: { kind: 'collect', label: 'Recover the 3 lost keys and escape', target: 3 }, startHealth: 80 };
      skyColor = '#100e18'; fogColor = '#1b1726'; fogNear = 10; fogFar = 48;
      break;
    }
  }

  scene.world = {
    ...scene.world,
    gameMode: '3d',
    skyColor,
    fogColor,
    fogNear,
    fogFar,
    gravity: id === 'obby' ? 26 : 24,
    jumpVelocity: id === 'obby' ? 11 : 9,
    walkSpeed: id === 'racing' ? 12 : 8,
    roundSeconds,
    maxPlayers: 20,
    gameplay,
  };
  scene.spawn.position = { x: 0, y: spawnY + 1.1, z: spawnZ };
  scene.objects = objects;
  scene.rules = [
    { id: 'collect-pickups', name: 'Collect rewards', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'add_score', value: 10 }, { type: 'give_coins', value: 1 }, { type: 'show_message', value: 'Collected!' }] },
    { id: 'checkpoint-reached', name: 'Reach a checkpoint', enabled: true, trigger: { type: 'checkpoint' }, actions: [{ type: 'show_message', value: 'Checkpoint reached' }] },
    { id: 'round-begin', name: 'Begin game', enabled: true, trigger: { type: 'round_start' }, actions: [{ type: 'show_message', value: `Welcome to ${template.name}` }] },
  ];
  scene.studio = { templateId: template.id, templateName: template.name, characters: [], assetFavorites: [] };
  return { sceneData: scene, settings: { ...DEFAULT_GAME_SETTINGS, category: template.genre } };
}

export function makeCharacterInstance(preset: CharacterPreset) {
  return {id:`char-${preset.id}-${Date.now().toString(36)}`,catalogId:preset.id,name:preset.name,genre:preset.genre.join(', '),style:preset.style,appearance:{color:preset.color,accent:preset.accent,scale:1,outfit:'Default'},animations:[...preset.animations],abilities:[...preset.abilities],stats:{...preset.stats},progression:[{level:1,xp:0,upgrades:{}}]};
}
