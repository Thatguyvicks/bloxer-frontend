import {
  DEFAULT_WORLD,
  KENNEY_ASSETS,
  normalizeKenneyScene,
  type SceneData,
  type SceneObject,
} from '@bloxer/shared';

const assetIds = new Set(KENNEY_ASSETS.map((asset) => asset.id));
const NATURE = 'kenney:kenney-nature-kit:';
const TOWN = 'kenney:kenney-fantasy-town-kit-2-0:';
const PEOPLE = 'kenney:kenney-mini-characters:';

function object(
  id: string,
  name: string,
  assetId: string,
  x: number,
  y: number,
  z: number,
  scale: { x: number; y: number; z: number },
  extra: Partial<SceneObject> = {},
): SceneObject {
  if (!assetIds.has(assetId)) throw new Error(`Asterfall references an unknown Kenney asset: ${assetId}`);
  return {
    id,
    name,
    kind: 'model',
    assetId,
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0 },
    scale,
    color: '#ffffff',
    material: 'plastic',
    transparency: 0,
    visible: true,
    physics: 'static',
    collidable: false,
    ...extra,
  };
}

function character(id: string, name: string, assetId: string, x: number, z: number, dialogue: string, motion?: SceneObject['motion3d']): SceneObject {
  return object(id, name, assetId, x, 0, z, { x: 1, y: 1, z: 1 }, {
    kind: 'npc', tag: 'npc', physics: 'none', collidable: false,
    ...(motion ? { motion3d: motion } : {}),
    interact: { type: 'button', label: 'Talk', dialogue, cooldown: 3 },
  });
}

function addHouse(objects: SceneObject[], id: string, name: string, x: number, z: number, trim = 'wood') {
  const wall = `${TOWN}wall-${trim}`;
  const roof = `${TOWN}roof-gable`;
  const wallScale = { x: 2.5, y: 1.4, z: 0.12 };
  const sideScale = { x: 4.5, y: 1.4, z: 0.12 };
  const addWall = (suffix: string, px: number, pz: number, scale: typeof wallScale, yaw = 0) => objects.push(object(
    `${id}-${suffix}`, `${name} wall`, wall, x + px, 1.4, z + pz, scale,
    { collidable: true, rotation: { x: 0, y: yaw, z: 0 }, tag: 'building' },
  ));

  addWall('back', 0, 5, { x: 5, y: 1.4, z: 0.12 });
  addWall('left', -5, 0, sideScale, Math.PI / 2);
  addWall('right', 5, 0, sideScale, Math.PI / 2);
  addWall('front-left', -3.5, -5, wallScale);
  addWall('front-right', 3.5, -5, wallScale);
  objects.push(object(`${id}-door-frame`, `${name} entrance`, `${TOWN}wall-doorway-square`, x, 1.4, z - 5, { x: 1, y: 1.4, z: 0.12 }));
  objects.push(object(`${id}-roof`, `${name} roof`, roof, x, 3.3, z, { x: 5.2, y: 1.1, z: 5.2 }, { physics: 'none' }));
  objects.push(object(`${id}-door`, `${name} door`, `${TOWN}wall-wood-door`, x, 1, z - 5.15, { x: 0.72, y: 0.9, z: 0.12 }, {
    kind: 'door', tag: 'door', physics: 'none', collidable: false,
    interact: { type: 'door', label: 'Open door', cooldown: 1 },
  }));
}

function addRoad(objects: SceneObject[], id: string, from: { x: number; z: number }, to: { x: number; z: number }) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const count = Math.ceil(distance / 16);
  const yaw = Math.atan2(to.x - from.x, to.z - from.z);
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    objects.push(object(`${id}-${i}`, 'Old stone road', `${TOWN}road`,
      from.x + (to.x - from.x) * t, 0.015, from.z + (to.z - from.z) * t,
      { x: 7.5, y: 0.015, z: 2.4 },
      { tag: 'surface:stone', physics: 'none', rotation: { x: 0, y: yaw, z: 0 } }));
  }
}

function buildWorld(): SceneObject[] {
  const objects: SceneObject[] = [];
  objects.push(object('asterfall-spawn-marker', 'Asterfall arrival marker', `${NATURE}sign`, -150, 0.75, 19,
    { x: 1.2, y: 1.5, z: 1.2 }, { kind: 'spawn', tag: 'spawn', physics: 'none' }));

  // A 1 km square grassy basin with an open river channel for swimming.
  for (let x = -5; x < 5; x += 1) {
    for (let z = -5; z < 5; z += 1) {
      const minX = x * 100;
      const maxX = minX + 100;
      const minZ = z * 100;
      const maxZ = minZ + 100;
      const riverZOverlap = maxZ > -250 && minZ < 270;
      const addMeadow = (suffix: string, left: number, right: number) => {
        if (right - left < 1) return;
        objects.push(object(`meadow-${x + 5}-${z + 5}-${suffix}`, 'Asterfall meadow', `${NATURE}ground-grass`,
          (left + right) / 2, -0.02, minZ + 50, { x: right - left, y: 1, z: 100 },
          { tag: 'ground', collidable: true, physics: 'static' }));
      };
      if (x === 1 && z === 1) {
        const addPatch = (suffix: string, left: number, right: number, front: number, back: number) => {
          if (right - left < 1 || back - front < 1) return;
          objects.push(object(`meadow-lake-${suffix}`, 'Moon Lake shore', `${NATURE}ground-grass`,
            (left + right) / 2, -0.02, (front + back) / 2, { x: right - left, y: 1, z: back - front },
            { tag: 'ground', collidable: true, physics: 'static' }));
        };
        addPatch('north', minX, maxX, 180, maxZ);
        addPatch('east', 177, maxX, 90, 180);
      } else if (riverZOverlap && maxX > 28 && minX < 52) {
        addMeadow('west-bank', minX, 28);
        addMeadow('east-bank', 52, maxX);
      } else {
        addMeadow('full', minX, maxX);
      }
    }
  }

  const town = { x: -150, z: 5 };
  addRoad(objects, 'north-road', town, { x: -130, z: 390 });
  addRoad(objects, 'east-road', town, { x: 340, z: -80 });
  addRoad(objects, 'south-road', town, { x: 165, z: -345 });
  addRoad(objects, 'forest-trail', town, { x: -5, z: 180 });

  // Town square, homes, market stalls and street furniture.
  objects.push(object('town-square', 'Asterfall square', `${TOWN}fountain-round`, town.x, 0.05, town.z, { x: 4.4, y: 0.2, z: 4.4 }, { kind: 'light', intensity: 1.2 }));
  const townHomes = [
    ['north-home', -168, -18, 'wood'], ['bakery', -129, -22, 'wood'],
    ['river-home', -189, 32, 'wood'], ['inn', -151, 46, 'wood'],
    ['smithy', -112, 31, 'wood'], ['south-home', -170, 66, 'wood'],
  ] as const;
  for (const [id, x, z, trim] of townHomes) addHouse(objects, id, id.replace('-', ' '), x, z, trim);
  for (let index = 0; index < 5; index += 1) {
    const x = town.x - 22 + index * 11;
    objects.push(object(`market-stall-${index}`, 'Market stall', `${TOWN}${index % 2 ? 'stall-green' : 'stall-red'}`,
      x, 0.2, town.z - 23, { x: 3, y: 2.2, z: 2.5 }, { physics: 'none' }));
  }
  for (let index = 0; index < 8; index += 1) {
    const x = town.x + (index % 4) * 18 - 26;
    const z = town.z + (index < 4 ? -34 : 78);
    objects.push(object(`town-lantern-${index}`, 'Town lantern', `${TOWN}lantern`, x, 1.3, z, { x: 1, y: 1.2, z: 1 }, { kind: 'light', physics: 'none', intensity: 0.7 }));
  }
  objects.push(character('npc-mara', 'Mara the trail guide', `${PEOPLE}character-female-a`, -152, -7,
    'The old north trail crosses the river at Reed Bridge. Follow the blue flags to the lookout, then bring back the Aster Shards.'));
  objects.push(character('npc-oren', 'Oren the ferryman', `${PEOPLE}character-male-c`, 32, -22,
    'The bridge is safer than the river. The current is strong beyond the falls.'));
  objects.push(character('npc-market', 'Market keeper', `${PEOPLE}character-worker`, -130, -30,
    'The market is quiet today. If you find a shard, keep it safe; the archive has been waiting for them.'));

  // River, lake and crossing. Water volumes are invisible data; the player view draws animated surfaces.
  objects.push(object('asterfall-river', 'Aster River', `${NATURE}ground-riverstraight`, 40, 0.45, 10,
    { x: 12, y: 80, z: 520 }, { kind: 'water', tag: 'water', visible: false, physics: 'none', collidable: false, rotation: { x: 0, y: Math.PI / 2, z: 0 } }));
  objects.push(object('moonlake', 'Moon Lake', `${NATURE}ground-riveropen`, 138, 0, 140,
    { x: 100, y: 80, z: 100 }, { kind: 'water', tag: 'water', visible: false, physics: 'none', collidable: false }));
  for (const [index, z] of [-105, 8, 145].entries()) {
    objects.push(object(`reed-bridge-${index}`, 'Reed Bridge', `${NATURE}bridge-center-wood`, 40, 0.35, z,
      { x: 9, y: 2.2, z: 12 }, { tag: 'ground', collidable: true }));
    objects.push(object(`bridge-rail-a-${index}`, 'Bridge rail', `${NATURE}fence-simple`, 34.8, 1.2, z,
      { x: 1, y: 1.4, z: 12 }, { collidable: true }));
    objects.push(object(`bridge-rail-b-${index}`, 'Bridge rail', `${NATURE}fence-simple`, 45.2, 1.2, z,
      { x: 1, y: 1.4, z: 12 }, { collidable: true }));
  }
  objects.push(object('waterfall-cliff', 'Silverfall', `${NATURE}cliff-waterfall-stone`, 47, 0.4, 170,
    { x: 12, y: 7, z: 14 }, { collidable: true }));

  // A long shaded forest belt with several tree silhouettes and clear paths between them.
  const treeAssets = ['tree-oak', 'tree-default-fall', 'tree-pinedefaulta', 'tree-pinetalla', 'tree-fat'];
  const bushAssets = ['plant-bush', 'plant-bushdetailed', 'plant-bushsmall'];
  for (let index = 0; index < 150; index += 1) {
    const angle = index * 2.399963;
    const radius = 28 + (index % 13) * 9;
    const x = 18 + Math.cos(angle) * radius;
    const z = 150 + Math.sin(angle) * radius * 1.45;
    if (Math.abs(x - 40) < 20 || Math.hypot(x + 10, z - 15) < 25) continue;
    objects.push(object(`forest-tree-${index}`, 'Forest tree', `${NATURE}${treeAssets[index % treeAssets.length]}`,
      x, 0, z, { x: 2.1 + (index % 3) * 0.35, y: 2.1 + (index % 3) * 0.35, z: 2.1 + (index % 3) * 0.35 },
      { physics: 'none', collidable: false, motion3d: index % 11 === 0 ? { axis: 'x', distance: 0.08, speed: 0.5, phase: index } : undefined }));
  }
  for (let index = 0; index < 70; index += 1) {
    const angle = index * 2.17;
    const radius = 24 + (index % 8) * 8;
    const x = 5 + Math.cos(angle) * radius;
    const z = 145 + Math.sin(angle) * radius * 1.3;
    if (Math.abs(x - 40) < 14) continue;
    objects.push(object(`forest-bush-${index}`, 'Forest undergrowth', `${NATURE}${bushAssets[index % bushAssets.length]}`,
      x, 0, z, { x: 1.6, y: 1.6, z: 1.6 }, { physics: 'none' }));
  }
  for (let index = 0; index < 42; index += 1) {
    const angle = index * 2.4;
    const radius = 34 + (index % 6) * 7;
    const x = Math.cos(angle) * radius - 10;
    const z = 145 + Math.sin(angle) * radius;
    objects.push(object(`forest-rock-${index}`, 'Mossy boulder', `${NATURE}${index % 2 ? 'rock-largea' : 'rock-smallb'}`,
      x, 0, z, { x: 2.8, y: 2.8, z: 2.8 }, { collidable: index % 3 === 0 }));
  }
  objects.push(character('npc-warden', 'Warden Elian', `${PEOPLE}character-male-f`, -10, 104,
    'The north ridge is steep. Keep to the stone steps; the high lookout catches the last light of the day.',
    { axis: 'x', distance: 2.5, speed: 0.28, phase: 0.7 }));

  // Farmland and a small riverside settlement.
  for (let index = 0; index < 5; index += 1) {
    addHouse(objects, `willowstead-${index}`, 'Willowstead cottage', 216 + (index % 3) * 22, -180 + Math.floor(index / 3) * 24, 'wood');
  }
  objects.push(object('willowstead-mill', 'Willowstead watermill', `${TOWN}watermill-wide`, 270, 0.3, -190,
    { x: 5, y: 5, z: 5 }, { physics: 'none' }));
  for (let row = 0; row < 4; row += 1) {
    objects.push(object(`farm-row-${row}`, 'Tilled field', `${NATURE}crops-dirtdoublerow`,
      132 + row * 7, 0.02, -216, { x: 5, y: 0.1, z: 24 }, { tag: 'surface:earth', physics: 'none' }));
    for (let crop = 0; crop < 4; crop += 1) {
      objects.push(object(`farm-crop-${row}-${crop}`, 'Wheat crop', `${NATURE}crops-wheatstageb`,
        132 + row * 7, 0, -226 + crop * 7, { x: 1.7, y: 1.7, z: 1.7 }, { physics: 'none' }));
    }
  }
  objects.push(character('npc-farmer', 'Farmer Sela', `${PEOPLE}character-female-b`, 208, -153,
    'When the weather turns, the river rises first. The old footpath to the fields stays dry.'));

  // Rising terraces create a walkable mountain route; each rise remains within the controller step height.
  for (let index = 0; index < 28; index += 1) {
    const x = 88 + index * 7.4;
    const z = 234 + index * 3.5;
    const rise = index * 0.12;
    objects.push(object(`ridge-step-${index}`, 'Ridge trail terrace', `${NATURE}ground-grass`, x, rise - 0.02, z,
      { x: 15, y: 1, z: 18 }, { tag: 'ground', collidable: true }));
    if (index % 3 === 0) {
      objects.push(object(`ridge-cliff-${index}`, 'Ridge stone', `${NATURE}cliff-large-rock`, x + 4, rise + 1.2, z + 6,
        { x: 4.5, y: 4.5, z: 4.5 }, { collidable: true }));
    }
  }
  for (let index = 0; index < 36; index += 1) {
    const angle = index * 2.4;
    const radius = 35 + (index % 5) * 7;
    objects.push(object(`highland-rock-${index}`, 'Highland rock', `${NATURE}${index % 2 ? 'rock-largeb' : 'rock-largec'}`,
      274 + Math.cos(angle) * radius, 4 + (index % 4) * 1.1, 284 + Math.sin(angle) * radius,
      { x: 5.3, y: 4.4, z: 5.3 }, { collidable: true }));
  }
  objects.push(object('lookout', 'Eaglewatch lookout', `${TOWN}banner-green`, 278, 8, 283,
    { x: 3, y: 4, z: 3 }, { kind: 'checkpoint', tag: 'checkpoint', physics: 'none', collidable: false }));
  objects.push(character('npc-climber', 'Lookout keeper', `${PEOPLE}character-knight`, 256, 279,
    'You made it to Eaglewatch. From here you can see the whole valley.'));

  // The fallen archive is a small ruin tucked into the southern forest edge.
  for (let index = 0; index < 8; index += 1) {
    const angle = index * Math.PI / 4;
    const x = 166 + Math.cos(angle) * 15;
    const z = -42 + Math.sin(angle) * 15;
    objects.push(object(`archive-wall-${index}`, 'Archive ruin', `${TOWN}${index % 2 ? 'wall-broken' : 'wall-block'}`,
      x, 1.5 + (index % 3) * 0.25, z, { x: 2.5, y: 1.5, z: 0.7 },
      { collidable: true, rotation: { x: 0, y: -angle, z: 0 } }));
  }
  objects.push(object('archive-door', 'Archive gate', 'kenney:kenney-modular-dungeon-kit-1-0:gate-door', 166, 1.5, -27,
    { x: 1.8, y: 1.5, z: 0.3 }, { kind: 'door', tag: 'door', interact: { type: 'door', label: 'Open archive gate' } }));
  objects.push(character('npc-historian', 'Historian Pell', `${PEOPLE}character-male-a`, 145, -56,
    'The archive was built around a spring. Open the gate and look for the blue stones inside.'));

  // Discoveries are distributed between the town, river, forest, farm, ruin and summit.
  const shards = [
    [-124, 0, -42], [-188, 0, 48], [-72, 0, 87], [2, 0, 31], [73, 0, -91], [112, 0, 185],
    [-32, 0, 194], [22, 0, 266], [115, 0, -204], [171, 0, -32], [204, 1.3, 285], [278, 9, 283],
    [246, 0, -244], [-265, 0, 197], [-286, 0, -96], [332, 0, 44], [84, 0, -310], [-38, 0, -183],
  ] as const;
  shards.forEach(([x, y, z], index) => {
    const id = `aster-shard-${index + 1}`;
    objects.push(object(id, `Aster Shard ${index + 1}`, 'kenney:kenney-space-kit:rock-crystals', x, y + 0.75, z,
      { x: 1.15, y: 1.15, z: 1.15 }, {
        kind: 'collectible', tag: 'quest', points: 50, physics: 'none', collidable: false,
        motion3d: { axis: 'y', distance: 0.22, speed: 1.2, phase: index * 0.73 },
        spin3d: { axis: 'y', speed: 0.55 },
      }));
  });

  const landmarks = [
    ['town-banner', 'Asterfall town', -150, 2, 5],
    ['river-banner', 'Reed Bridge', 40, 2, -105],
    ['forest-banner', 'Whispering Pines', -16, 2, 166],
    ['lake-banner', 'Moon Lake', 138, 2, 140],
    ['farm-banner', 'Willowstead', 220, 2, -180],
    ['ruin-banner', 'Fallen Archive', 166, 2, -42],
    ['summit-banner', 'Eaglewatch', 278, 10, 283],
  ] as const;
  landmarks.forEach(([id, name, x, y, z]) => objects.push(object(id, name, `${TOWN}banner-red`, x, y, z,
    { x: 1.8, y: 2, z: 1.8 }, { kind: 'checkpoint', tag: 'checkpoint', physics: 'none', collidable: false })));

  objects.push(character('forest-raider', 'Lost raider', `${PEOPLE}character-raider`, 176, -74, 'They guard nothing; give them room.', undefined));
  const raider = objects.at(-1)!;
  raider.tag = 'enemy';
  raider.interact = undefined;
  raider.enemy = { kind: 'melee', speed: 1.7, damage: 6, health: 35, aggro: 13, attackRange: 1.7, respawnSeconds: 12 };

  return objects;
}

export function asterfallScene(): SceneData {
  const scene: SceneData = {
    version: 1,
    objects: buildWorld(),
    spawn: { position: { x: -150, y: 0.1, z: 19 }, rotationY: Math.PI },
    world: {
      ...DEFAULT_WORLD,
      gameMode: '3d',
      gameplayMode2d: undefined,
      skyColor: '#9bc8dd',
      fogColor: '#aec3a6',
      fogNear: 100,
      fogFar: 460,
      gravity: 22,
      jumpVelocity: 8.8,
      walkSpeed: 7.8,
      ambientLight: 0.85,
      sunLight: 2.1,
      sunPosition: { x: 30, y: 45, z: -24 },
      timeOfDay: 9.5,
      dayNightCycle: true,
      weather: 'clear',
      showGrid: false,
      mobileControls: true,
      maxPlayers: 20,
      roundSeconds: 0,
      gameplay: {
        genre: 'adventure',
        objective: { kind: 'collect', label: 'Find the 12 Aster Shards and explore the valley', target: 12 },
        startHealth: 100,
      },
    },
    rules: [
      { id: 'asterfall-shard', name: 'Aster Shard discovery', enabled: true, trigger: { type: 'collect' }, actions: [{ type: 'show_message', value: 'Aster Shard recovered. The archive map marks another trail.' }, { type: 'play_sound', value: 'coin' }] },
      { id: 'asterfall-summit', name: 'Reach Eaglewatch', enabled: true, trigger: { type: 'checkpoint', objectId: 'summit-banner' }, actions: [{ type: 'show_message', value: 'Eaglewatch discovered — the whole valley opens below you.' }, { type: 'give_coins', value: 5 }] },
      { id: 'asterfall-archive', name: 'Find the fallen archive', enabled: true, trigger: { type: 'checkpoint', objectId: 'ruin-banner' }, actions: [{ type: 'show_message', value: 'The Fallen Archive is now on your map. Speak with Pell at the gate.' }] },
      { id: 'asterfall-lake', name: 'Discover Moon Lake', enabled: true, trigger: { type: 'checkpoint', objectId: 'lake-banner' }, actions: [{ type: 'show_message', value: 'Moon Lake discovered. The northern shore leads to Silverfall.' }] },
    ],
    scripts: [],
    studio: {
      templateId: 'adventure-3d',
      templateName: 'Asterfall Open World',
      characters: [],
      assetFavorites: [],
    },
  };
  return normalizeKenneyScene(scene);
}

