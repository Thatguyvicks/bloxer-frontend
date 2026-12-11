import type { GameGenre, GameplayConfig, SceneData, SceneObject } from '@bloxer/shared';

export type ControlLayout = 'platformer' | 'shooter' | 'racing' | 'adventure' | 'builder';

export interface GenreDefinition {
  id: GameGenre;
  label: string;
  defaultCamera: 'first' | 'third';
  layout: ControlLayout;
  /** Short line shown on the loading / intro card. */
  summary: string;
  desktop: string[];
  mobile: string[];
}

export const GENRES: Record<GameGenre, GenreDefinition> = {
  obby: {
    id: 'obby',
    label: 'Obby',
    defaultCamera: 'third',
    layout: 'platformer',
    summary: 'Jump across platforms, dodge hazards and reach the finish.',
    desktop: ['WASD move', 'Space jump', 'Shift sprint', 'E interact', 'V camera'],
    mobile: ['Joystick move', 'Jump', 'Sprint', 'Interact', 'Swipe right side to look'],
  },
  fps: {
    id: 'fps',
    label: 'Shooter',
    defaultCamera: 'third',
    layout: 'shooter',
    summary: 'Clear the arena, manage ammunition and stay alive.',
    desktop: ['WASD move', 'Mouse aim', 'Click fire', 'R reload', '1-3 weapons', 'Space jump', 'Shift sprint', 'C crouch'],
    mobile: ['Joystick move', 'Swipe to aim', 'Fire', 'Aim', 'Reload', 'Weapons'],
  },
  racing: {
    id: 'racing',
    label: 'Racing',
    defaultCamera: 'third',
    layout: 'racing',
    summary: 'Hit every checkpoint, complete your laps and cross the line first.',
    desktop: ['W/S throttle', 'A/D steer', 'Space handbrake', 'Shift boost', 'V camera'],
    mobile: ['Steer joystick', 'Accelerate', 'Brake', 'Handbrake', 'Camera'],
  },
  survival: {
    id: 'survival',
    label: 'Survival',
    defaultCamera: 'third',
    layout: 'adventure',
    summary: 'Gather resources, craft a campfire and survive the night.',
    desktop: ['WASD move', 'Space jump', 'E interact', 'F attack', 'I inventory', 'Shift sprint'],
    mobile: ['Joystick move', 'Jump', 'Interact', 'Attack', 'Inventory'],
  },
  simulator: {
    id: 'simulator',
    label: 'Simulator',
    defaultCamera: 'third',
    layout: 'builder',
    summary: 'Complete jobs, earn coins and upgrade your operation.',
    desktop: ['WASD move', 'E interact', 'B shop', 'U upgrade', 'Space jump'],
    mobile: ['Joystick move', 'Interact', 'Shop', 'Upgrades', 'Jump'],
  },
  tycoon: {
    id: 'tycoon',
    label: 'Tycoon',
    defaultCamera: 'third',
    layout: 'builder',
    summary: 'Buy production stations, collect income and grow your base.',
    desktop: ['WASD move', 'E interact', 'B shop', 'U upgrade', 'Space jump'],
    mobile: ['Joystick move', 'Interact', 'Shop', 'Upgrades', 'Jump'],
  },
  adventure: {
    id: 'adventure',
    label: 'Adventure',
    defaultCamera: 'third',
    layout: 'adventure',
    summary: 'Explore the world, collect treasure and defeat hostile creatures.',
    desktop: ['WASD move', 'Space jump', 'E interact', 'F attack', 'V camera', 'Shift sprint'],
    mobile: ['Joystick move', 'Jump', 'Interact', 'Attack', 'Swipe to look'],
  },
  rpg: {
    id: 'rpg',
    label: 'RPG',
    defaultCamera: 'third',
    layout: 'adventure',
    summary: 'Complete the quest, recover relics and defeat the guardians.',
    desktop: ['WASD move', 'Space jump', 'E interact', 'F attack', 'I inventory', 'Shift sprint'],
    mobile: ['Joystick move', 'Jump', 'Interact', 'Attack', 'Inventory'],
  },
  exploration: {
    id: 'exploration',
    label: 'Exploration',
    defaultCamera: 'third',
    layout: 'adventure',
    summary: 'Discover landmarks, gather artifacts and chart the whole region.',
    desktop: ['WASD move', 'Space jump', 'E interact', 'V camera', 'Shift sprint'],
    mobile: ['Joystick move', 'Jump', 'Interact', 'Swipe to look'],
  },
  sandbox: {
    id: 'sandbox',
    label: 'Sandbox',
    defaultCamera: 'third',
    layout: 'builder',
    summary: 'Gather blocks, build at the pad and make the outpost your own.',
    desktop: ['WASD move', 'Space jump', 'E interact', 'B build menu', 'Shift sprint'],
    mobile: ['Joystick move', 'Jump', 'Interact', 'Build'],
  },
  horror: {
    id: 'horror',
    label: 'Horror',
    defaultCamera: 'third',
    layout: 'adventure',
    summary: 'Recover the lost keys, avoid the dwellers and escape the dungeon.',
    desktop: ['WASD move', 'Mouse look', 'E interact', 'F attack', 'Shift sprint'],
    mobile: ['Joystick move', 'Swipe to look', 'Interact', 'Attack', 'Sprint'],
  },
};

const TEMPLATE_GENRES: Record<string, GameGenre> = {
  'obby-3d': 'obby',
  'fps-3d': 'fps',
  'racing-3d': 'racing',
  'survival-3d': 'survival',
  'simulation-3d': 'simulator',
  'adventure-3d': 'adventure',
  'rpg-3d': 'rpg',
  'exploration-3d': 'exploration',
  'sandbox-3d': 'sandbox',
  'horror-3d': 'horror',
};

const CATEGORY_GENRES: Record<string, GameGenre> = {
  obby: 'obby',
  racing: 'racing',
  horror: 'horror',
  survival: 'survival',
  simulation: 'simulator',
  tycoon: 'tycoon',
  roleplay: 'adventure',
  adventure: 'adventure',
  'role-play': 'rpg',
  rpg: 'rpg',
  fighting: 'fps',
  shooter: 'fps',
  fps: 'fps',
  sandbox: 'sandbox',
  sports: 'racing',
  puzzle: 'obby',
};

const SLUG_GENRES: Array<[RegExp, GameGenre]> = [
  [/obby|parkour|jump|skyline/i, 'obby'],
  [/shoot|strike|arena|fps|battle/i, 'fps'],
  [/race|circuit|drift|kart|speed/i, 'racing'],
  [/surviv|last.?light|night/i, 'survival'],
  [/cafe|simulat|town|life|tycoon|build/i, 'simulator'],
  [/dungeon|horror|below|haunt/i, 'horror'],
  [/quest|rpg|fantasy/i, 'rpg'],
  [/explor|outpost|open.?world|orbital/i, 'exploration'],
  [/sandbox|creator/i, 'sandbox'],
  [/adventure|wildwood|forest/i, 'adventure'],
];

export function resolveGenre(scene: SceneData | undefined, category?: string, slug?: string): GameGenre {
  const configured = scene?.world.gameplay?.genre;
  if (configured) return configured;
  const templateId = scene?.studio?.templateId;
  if (templateId && TEMPLATE_GENRES[templateId]) return TEMPLATE_GENRES[templateId];
  const categoryKey = (category ?? '').trim().toLowerCase();
  if (CATEGORY_GENRES[categoryKey]) return CATEGORY_GENRES[categoryKey];
  const slugText = slug ?? scene?.studio?.templateName ?? '';
  for (const [pattern, genre] of SLUG_GENRES) if (pattern.test(slugText)) return genre;
  return 'adventure';
}

export function defaultGameplay(scene: SceneData | undefined, genre: GameGenre): GameplayConfig {
  const collectibles = scene?.objects.filter((object) => object.kind === 'collectible' || object.tag === 'coin').length ?? 0;
  switch (genre) {
    case 'obby':
      return { genre, objective: { kind: 'finish', label: 'Reach the finish beacon', target: 1, timeLimit: 300 }, startHealth: 100 };
    case 'fps':
      return {
        genre,
        objective: { kind: 'kills', label: 'Eliminate hostiles', target: 12, timeLimit: 300 },
        startHealth: 150,
        startAmmo: 30,
        weapons: [
          { name: 'Rifle', damage: 24, fireRate: 7, ammo: 30, auto: true },
          { name: 'Pistol', damage: 34, fireRate: 3, ammo: 12, auto: false },
          { name: 'SMG', damage: 14, fireRate: 12, ammo: 45, auto: true },
        ],
      };
    case 'racing':
      return { genre, objective: { kind: 'race', label: 'Complete the circuit', target: 2, laps: 2, timeLimit: 360 }, startHealth: 100 };
    case 'survival':
      return { genre, objective: { kind: 'survive', label: 'Survive and build a campfire', target: 120, timeLimit: 180 }, startHealth: 100 };
    case 'simulator':
    case 'tycoon':
      return { genre, objective: { kind: 'tasks', label: 'Complete jobs and upgrade your base', target: 8 }, startHealth: 100 };
    case 'sandbox':
      return { genre, objective: { kind: 'build', label: 'Gather blocks and build at the pad', target: 6 }, startHealth: 100 };
    case 'horror':
      return { genre, objective: { kind: 'collect', label: 'Recover the lost keys and escape', target: 3 }, startHealth: 80 };
    default:
      return {
        genre,
        objective: { kind: 'collect', label: 'Collect treasure and reach the waypoint', target: Math.max(5, collectibles) },
        startHealth: 100,
      };
  }
}

export function getGameplay(scene: SceneData | undefined, category?: string, slug?: string): GameplayConfig {
  const genre = resolveGenre(scene, category, slug);
  const configured = scene?.world.gameplay;
  if (configured) return configured;
  const config = defaultGameplay(scene, genre);
  const objects = scene?.objects ?? [];
  const collectibles = objects.filter(isCollectible).length;
  const interactables = objects.filter(isInteractable).length;
  const hasFinish = objects.some(isFinish);
  // Legacy demo scenes may predate the new metadata. Keep them winnable by
  // adapting the objective to the objects that actually exist.
  if (!hasFinish && config.objective.kind === 'finish' && genre !== 'obby') {
    if (collectibles > 0) {
      return { ...config, objective: { ...config.objective, kind: 'collect', label: 'Collect treasure and reach the beacon', target: collectibles } };
    }
    return config;
  }
  if ((genre === 'simulator' || genre === 'tycoon' || genre === 'sandbox') && interactables === 0) {
    if (collectibles > 0) {
      return { ...config, objective: { kind: 'collect', label: 'Explore and collect supplies', target: collectibles } };
    }
    return { ...config, objective: { kind: 'finish', label: 'Reach the waypoint', target: 1 } };
  }
  // Never ask for more pickups than the scene actually contains.
  if (config.objective.kind === 'collect' && collectibles < config.objective.target) {
    if (collectibles > 0) {
      return { ...config, objective: { ...config.objective, target: collectibles } };
    }
    const checkpoints = objects.filter(isCheckpoint).length;
    if (checkpoints > 0) {
      return { ...config, objective: { kind: 'finish', label: 'Reach the waypoint', target: 1 } };
    }
  }
  return config;
}

export function objectPosition3D(object: SceneObject, time: number) {
  const motion = object.motion3d;
  if (!motion) return object.position;
  const offset = Math.sin(time * motion.speed + motion.phase) * motion.distance;
  return {
    x: object.position.x + (motion.axis === 'x' ? offset : 0),
    y: object.position.y + (motion.axis === 'y' ? offset : 0),
    z: object.position.z + (motion.axis === 'z' ? offset : 0),
  };
}

export function objectRotation3D(object: SceneObject, time: number) {
  const spin = object.spin3d;
  if (!spin) return object.rotation;
  const angle = time * spin.speed;
  return {
    x: object.rotation.x + (spin.axis === 'x' ? angle : 0),
    y: object.rotation.y + (spin.axis === 'y' ? angle : 0),
    z: object.rotation.z + (spin.axis === 'z' ? angle : 0),
  };
}

export function objectVisibleAt(object: SceneObject, time: number) {
  const phase = object.disappear3d;
  if (!phase) return true;
  const cycle = ((time + phase.phase) % phase.period + phase.period) % phase.period;
  return cycle < phase.period * phase.duty;
}

export function isEnemyObject(object: SceneObject) {
  return Boolean(object.enemy) || object.tag === 'enemy' || object.tag === 'monster';
}

export function isCollectible(object: SceneObject) {
  return object.kind === 'collectible' || object.tag === 'coin' || object.tag === 'key' || object.tag === 'artifact' || object.tag === 'quest';
}

export function isCheckpoint(object: SceneObject) {
  return object.kind === 'checkpoint' || object.tag === 'checkpoint';
}

export function isFinish(object: SceneObject) {
  return Boolean(object.finish) || object.tag === 'finish';
}

export function isInteractable(object: SceneObject) {
  return Boolean(object.interact) || object.tag === 'interact' || object.tag === 'shop' || object.tag === 'resource';
}

export function distanceToPlayer(object: SceneObject, position: { x: number; y: number; z: number }) {
  return Math.hypot(position.x - object.position.x, position.y - object.position.y, position.z - object.position.z);
}

export function controlLayoutFor(genre: GameGenre): ControlLayout {
  return GENRES[genre].layout;
}
